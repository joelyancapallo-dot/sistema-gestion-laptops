const express = require('express');
const router = express.Router();
const db = require('../db');
const CommissionService = require('../services/commissionService');
const PeriodService = require('../services/periodService');

// Consultar periodo comercial activo y lista de periodos cerrados
router.get('/active-period', async (req, res) => {
  try {
    const [activePeriod, closedPeriods] = await Promise.all([
      PeriodService.getActivePeriod(),
      PeriodService.getAllClosedPeriods()
    ]);
    const currentCalendarMonth = PeriodService.getCurrentCalendarMonth();
    res.json({
      activePeriod,
      currentCalendarMonth,
      isProrroga: activePeriod < currentCalendarMonth,
      closedPeriods
    });
  } catch (err) {
    console.error('Error consultando periodo activo:', err);
    res.status(500).json({ error: 'Error al consultar el periodo activo.' });
  }
});

// Consultar escala de comisiones activa
router.get('/rules', async (req, res) => {
  try {
    const rules = await CommissionService.getActiveRules();
    res.json(rules);
  } catch (err) {
    console.error('Error consultando reglas de comisión:', err);
    res.status(500).json({ error: 'Error al consultar reglas de comisión.' });
  }
});

// Actualizar o crear escala de comisiones (Solo Admin)
router.post('/rules', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const tiers = req.body.tiers || req.body.rules; // Soporta tiers o rules

    if (!Array.isArray(tiers) || tiers.length === 0) {
      return res.status(400).json({ error: 'Se debe proporcionar al menos un nivel en la escala de comisiones.' });
    }

    // Desactivar reglas anteriores (para mantener historial)
    await client.query(`UPDATE reglas_comision SET activo = FALSE;`);

    // Insertar nuevas reglas
    let order = 1;
    for (const t of tiers) {
      const amount = parseFloat(t.monto_por_unidad || t.monto_comision || 0);
      const maxRange = t.rango_max ? parseInt(t.rango_max, 10) : 9999;
      await client.query(`
        INSERT INTO reglas_comision (nombre_escala, rango_min, rango_max, monto_por_unidad, es_retroactivo, orden, activo)
        VALUES ($1, $2, $3, $4, $5, $6, TRUE);
      `, [
        t.nombre_escala || `Nivel ${order}`,
        parseInt(t.rango_min, 10),
        maxRange,
        amount,
        Boolean(t.es_retroactivo),
        order++
      ]);
    }

    // Registrar en auditoría
    await client.query(`
      INSERT INTO auditoria (usuario_id, accion, entidad, detalles_json)
      VALUES ($1, 'ACTUALIZAR_ESCALA_COMISIONES', 'reglas_comision', $2);
    `, [req.user.id, JSON.stringify(tiers)]);

    // Sincronizar únicamente el periodo activo abierto (jamás altera periodos cerrados e inmutables)
    const activePeriod = await PeriodService.getActivePeriod(client);
    const activeClosed = await PeriodService.isPeriodClosed(activePeriod, client);
    if (!activeClosed) {
      const vendorsRes = await client.query(`SELECT id FROM usuarios WHERE rol = 'vendedor'`);
      for (const v of vendorsRes.rows) {
        await CommissionService.syncMonthlyVendorCommissions(v.id, activePeriod, client);
      }
    }

    await client.query('COMMIT');

    const updatedRules = await CommissionService.getActiveRules();
    res.json({ success: true, message: 'Escala de comisiones actualizada exitosamente.', rules: updatedRules });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error guardando reglas de comisión:', err);
    res.status(500).json({ error: 'Error al guardar la nueva escala de comisiones.' });
  } finally {
    client.release();
  }
});

// Obtener métricas y progreso individual de un vendedor
router.get('/vendor/:vendorId', async (req, res) => {
  try {
    const { vendorId } = req.params;
    const monthYear = req.query.monthYear || req.query.periodo || await PeriodService.getActivePeriod();

    // Un vendedor solo ve sus propias comisiones; el admin, las de todos
    if (req.user.rol !== 'admin' && String(req.user.id) !== String(vendorId)) {
      return res.status(403).json({ error: 'Solo puedes consultar tus propias comisiones.' });
    }

    const vendorRes = await db.query('SELECT id, nombre, email, telefono FROM usuarios WHERE id = $1', [vendorId]);
    if (vendorRes.rows.length === 0) {
      return res.status(404).json({ error: 'Vendedor no encontrado.' });
    }

    const metrics = await CommissionService.getVendorMonthlyMetrics(vendorId, monthYear);
    res.json({
      vendedor: vendorRes.rows[0],
      ...metrics
    });
  } catch (err) {
    console.error('Error consultando métricas de vendedor:', err);
    res.status(500).json({ error: 'Error al consultar métricas del vendedor.' });
  }
});

// Cerrar y liquidar periodo mensual (Congelamiento contable inmutable y avance manual al siguiente periodo)
router.post('/close-period', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const currentActive = await PeriodService.getActivePeriod(client);
    const requestedPeriod = req.body.monthYear || req.body.periodo;
    const targetMonth = (requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod))
      ? requestedPeriod
      : currentActive;
    const reiniciarMismoMes = Boolean(req.body.reiniciarMismoMes);
    const notas = req.body.notas ? String(req.body.notas).trim() : null;
    const cerrado_por = req.user.id;
    const cerrado_por_nombre = req.user.nombre || 'Administrador';

    let storagePeriodKey = targetMonth;
    if (reiniciarMismoMes) {
      // Un mes con cierre definitivo está sellado: reiniciarlo movería sus
      // ventas fuera del cierre y devolvería el periodo activo a un mes cerrado.
      const selladoRes = await client.query('SELECT id FROM periodos_cierre WHERE mes_anio = $1', [targetMonth]);
      if (selladoRes.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `El periodo ${targetMonth} ya fue cerrado y sellado definitivamente: no se puede reiniciar.` });
      }

      const cutsRes = await client.query(
        'SELECT mes_anio FROM periodos_cierre WHERE mes_anio = $1 OR mes_anio LIKE $2',
        [targetMonth, `${targetMonth}#%`]
      );
      let maxCut = 0;
      for (const r of cutsRes.rows) {
        const match = String(r.mes_anio).match(/#(\d+)$/);
        if (match) {
          maxCut = Math.max(maxCut, parseInt(match[1], 10));
        } else if (r.mes_anio === targetMonth) {
          maxCut = Math.max(maxCut, 1);
        }
      }
      storagePeriodKey = `${targetMonth}#${maxCut + 1}`;
    } else {
      // Verificar si ya está cerrado definitivamente
      const checkRes = await client.query('SELECT id FROM periodos_cierre WHERE mes_anio = $1', [targetMonth]);
      if (checkRes.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `El periodo ${targetMonth} ya ha sido cerrado y sellado previamente.` });
      }
    }

    // Con el periodo sellado ya no se puede confirmar ni rechazar una venta
    // pendiente, y su laptop quedaría bloqueada: se resuelven antes de cerrar.
    const pendientesRes = await client.query(`
      SELECT codigo_venta FROM ventas
      WHERE COALESCE(periodo_contable, TO_CHAR(fecha_venta, 'YYYY-MM')) = $1
        AND estado = 'pendiente'
      ORDER BY id;
    `, [targetMonth]);
    if (pendientesRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `No se puede cerrar ${targetMonth}: hay ${pendientesRes.rows.length} venta(s) pendiente(s) (${pendientesRes.rows.map((v) => v.codigo_venta).join(', ')}). Confírmalas o recházalas en Registro de Ventas y vuelve a cerrar.`
      });
    }

    // Obtener reglas activas actuales para el snapshot histórico inmutable
    const activeRules = await CommissionService.getActiveRules(client);

    // Obtener todos los vendedores (activos y cualquiera con ventas en este periodo)
    const vendorsRes = await client.query(`
      SELECT DISTINCT u.id, u.nombre, u.email, u.meta_mensual_unidades
      FROM usuarios u
      LEFT JOIN ventas v ON v.vendedor_id = u.id 
        AND COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
        AND v.estado IN ('pagada', 'entregada')
      WHERE u.rol = 'vendedor' OR v.id IS NOT NULL
      ORDER BY u.id ASC;
    `, [targetMonth]);

    const liquidaciones = [];
    let totalLaptops = 0;
    let totalVentas = 0;
    let totalComisiones = 0;
    let totalDiferencias = 0;
    let totalGananciaBase = 0;

    for (const v of vendorsRes.rows) {
      // Sellar comisiones unitarias finales en la tabla ventas antes de congelar
      const vMetrics = await CommissionService.syncMonthlyVendorCommissions(v.id, targetMonth, client, true);
      const gananciaBaseVend = vMetrics.totalBusinessBaseProfit || 0;
      const gananciaNetaAportada = Math.round((gananciaBaseVend - vMetrics.totalCommission) * 100) / 100;
      const ticketPromedio = vMetrics.totalUnits > 0
        ? Math.round(vMetrics.totalSalesAmount / vMetrics.totalUnits)
        : 0;

      liquidaciones.push({
        vendedorId: v.id,
        nombre: v.nombre,
        email: v.email,
        meta: v.meta_mensual_unidades || 25,
        laptopsVendidas: vMetrics.totalUnits,
        totalVendido: vMetrics.totalSalesAmount,
        comisionLiquidada: vMetrics.totalCommission,
        diferenciasNegociacion: vMetrics.totalNegotiationDiff,
        totalLiquidado: vMetrics.totalVendorIncome,
        tarifaAplicada: vMetrics.currentRatePerUnit,
        esRetroactivo: vMetrics.isRetroactiveActive,
        nivelComision: vMetrics.currentTierName,
        gananciaBaseAportada: gananciaBaseVend,
        gananciaNetaAportada,
        ticketPromedio
      });

      totalLaptops += vMetrics.totalUnits;
      totalVentas += vMetrics.totalSalesAmount;
      totalComisiones += vMetrics.totalCommission;
      totalDiferencias += vMetrics.totalNegotiationDiff;
      totalGananciaBase += gananciaBaseVend;
    }

    // Costos históricos totales de equipos del periodo
    const costsRes = await client.query(`
      SELECT 
        COALESCE(SUM(COALESCE(v.costo_adquisicion_hist, l.costo_adquisicion)), 0) as total_costo_adq,
        COALESCE(SUM(COALESCE(v.gastos_adquisicion_hist, l.gastos_adquisicion)), 0) as total_gastos_adq
      FROM ventas v
      JOIN laptops l ON v.laptop_id = l.id
      WHERE COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
        AND v.estado IN ('pagada', 'entregada');
    `, [targetMonth]);

    const totalCostoAdquisicion = parseFloat(costsRes.rows[0].total_costo_adq || 0);
    const totalGastosAdquisicion = parseFloat(costsRes.rows[0].total_gastos_adq || 0);

    // Gastos operativos del periodo
    const gastosRes = await client.query(`
      SELECT COALESCE(SUM(monto), 0) as total_gastos 
      FROM gastos_operativos 
      WHERE COALESCE(periodo_contable, TO_CHAR(fecha, 'YYYY-MM')) = $1;
    `, [targetMonth]);

    const gastosOperativos = parseFloat(gastosRes.rows[0].total_gastos || 0);
    const gananciaNeta = Math.round((totalGananciaBase - totalComisiones - gastosOperativos) * 100) / 100;

    // Top productos vendidos del periodo (snapshot inmutable)
    const topProdRes = await client.query(`
      SELECT 
        l.marca,
        l.modelo,
        l.condicion,
        COUNT(v.id)::int as cantidad_vendida,
        COUNT(v.id)::int as unidades_vendidas,
        SUM(v.precio_venta_final) as total_recaudado,
        SUM(v.precio_venta_final) as ingreso_total,
        SUM(v.ganancia_base_negocio) as ganancia_generada,
        SUM(v.ganancia_base_negocio) as ganancia_base_total
      FROM ventas v
      JOIN laptops l ON v.laptop_id = l.id
      WHERE COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
        AND v.estado IN ('pagada', 'entregada')
      GROUP BY l.marca, l.modelo, l.condicion
      ORDER BY cantidad_vendida DESC, total_recaudado DESC
      LIMIT 10;
    `, [targetMonth]);

    const resumenSnapshot = {
      totalCostoAdquisicion: Math.round(totalCostoAdquisicion * 100) / 100,
      totalGastosAdquisicion: Math.round(totalGastosAdquisicion * 100) / 100,
      totalGananciaBase: Math.round(totalGananciaBase * 100) / 100,
      costoTotalEquipos: Math.round((totalCostoAdquisicion + totalGastosAdquisicion) * 100) / 100,
      cerradoManualmente: true,
      reinicioMismoMes: reiniciarMismoMes,
      periodoComercialBase: targetMonth,
      fueProrroga: targetMonth < PeriodService.getCurrentCalendarMonth()
    };

    // Si es corte de caja dentro del mismo mes, reasignar ventas y gastos actuales al código del corte (ej. 2026-12#1)
    // para que permanezcan inmutables y el mes abierto quede inmediatamente reiniciado en cero.
    if (reiniciarMismoMes) {
      await client.query(`
        UPDATE ventas
        SET periodo_contable = $1, updated_at = CURRENT_TIMESTAMP
        WHERE COALESCE(periodo_contable, TO_CHAR(fecha_venta, 'YYYY-MM')) = $2;
      `, [storagePeriodKey, targetMonth]);

      await client.query(`
        UPDATE gastos_operativos
        SET periodo_contable = $1
        WHERE COALESCE(periodo_contable, TO_CHAR(fecha, 'YYYY-MM')) = $2;
      `, [storagePeriodKey, targetMonth]);
    }

    // Guardar cierre con snapshot JSON inmutable
    const insertRes = await client.query(`
      INSERT INTO periodos_cierre (
        mes_anio, total_laptops, total_ventas, total_comisiones,
        total_diferencias, ganancia_neta, gastos_operativos,
        reglas_snapshot_json, liquidaciones_vendedores_json,
        notas, resumen_json, top_productos_json,
        cerrado_por, cerrado_por_nombre, estado
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'cerrado')
      RETURNING *;
    `, [
      storagePeriodKey,
      totalLaptops,
      Math.round(totalVentas * 100) / 100,
      Math.round(totalComisiones * 100) / 100,
      Math.round(totalDiferencias * 100) / 100,
      gananciaNeta,
      Math.round(gastosOperativos * 100) / 100,
      JSON.stringify(activeRules),
      JSON.stringify(liquidaciones),
      notas,
      JSON.stringify(resumenSnapshot),
      JSON.stringify(topProdRes.rows),
      cerrado_por || 1,
      cerrado_por_nombre
    ]);

    // Si se reinició el mismo mes, mantener targetMonth como periodo activo (ahora vacío en 0).
    // Si es cierre definitivo del mes, avanzar manualmente al siguiente mes disponible.
    let nextActivePeriod = currentActive;
    if (reiniciarMismoMes) {
      nextActivePeriod = await PeriodService.setActivePeriod(targetMonth, client);
    } else {
      const closedRowsRes = await client.query('SELECT mes_anio FROM periodos_cierre');
      const closedSet = new Set(closedRowsRes.rows.map(r => r.mes_anio));
      if (targetMonth === currentActive || nextActivePeriod <= targetMonth) {
        let candidate = PeriodService.getNextMonth(targetMonth);
        while (closedSet.has(candidate)) {
          candidate = PeriodService.getNextMonth(candidate);
        }
        nextActivePeriod = await PeriodService.setActivePeriod(candidate, client);
      }
    }

    // Auditoría
    await client.query(`
      INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
      VALUES ($1, 'CIERRE_PERIODO_MENSUAL', 'periodos_cierre', $2, $3);
    `, [
      cerrado_por || 1,
      insertRes.rows[0].id,
      JSON.stringify({
        mes: storagePeriodKey,
        periodoBase: targetMonth,
        reiniciarMismoMes,
        nextActivePeriod,
        totalLaptops,
        totalComisiones,
        gastosOperativos,
        gananciaNeta,
        notas
      })
    ]);

    await client.query('COMMIT');
    res.json({
      success: true,
      message: reiniciarMismoMes
        ? `Caja cerrada (${storagePeriodKey}) de forma inmutable. El mes ${targetMonth} ha sido reiniciado en cero.`
        : `Periodo ${targetMonth} cerrado y sellado de forma inmutable. El nuevo periodo activo es ${nextActivePeriod}.`,
      periodo: insertRes.rows[0],
      nextActivePeriod,
      reiniciarMismoMes
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error cerrando periodo:', err);
    res.status(500).json({ error: 'Error al liquidar periodo mensual.' });
  } finally {
    client.release();
  }
});

// Listar periodos cerrados históricamente
router.get('/periods', async (req, res) => {
  try {
    const periods = await PeriodService.getAllClosedPeriods();
    res.json(periods);
  } catch (err) {
    console.error('Error consultando periodos cerrados:', err);
    res.status(500).json({ error: 'Error al consultar periodos históricos.' });
  }
});

module.exports = router;

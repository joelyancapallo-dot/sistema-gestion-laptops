const db = require('../db');
const CommissionService = require('./commissionService');
const PeriodService = require('./periodService');

class ReportService {
  /**
   * Métricas en tiempo real (o congeladas si el periodo ya fue cerrado) para el Panel Principal
   */
  static async getDashboardMetrics(monthYear) {
    const activePeriod = await PeriodService.getActivePeriod();
    const targetMonth = monthYear || activePeriod;
    const closedPeriod = await PeriodService.getClosedPeriod(targetMonth);
    const isProrroga = !closedPeriod && targetMonth < PeriodService.getCurrentCalendarMonth();

    // 1. Obtener todas las ventas válidas del periodo contable
    const salesRes = await db.query(`
      SELECT 
        v.*,
        l.costo_adquisicion,
        l.gastos_adquisicion,
        u.nombre as vendedor_nombre
      FROM ventas v
      JOIN laptops l ON v.laptop_id = l.id
      JOIN usuarios u ON v.vendedor_id = u.id
      WHERE COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
        AND v.estado IN ('pagada', 'entregada')
      ORDER BY v.fecha_venta ASC, v.id ASC;
    `, [targetMonth]);

    const sales = salesRes.rows;
    let totalLaptops = sales.length;

    let totalVentasSoles = 0;
    let totalCostoAdquisicion = 0;
    let totalGastosAdquisicion = 0;
    let totalDiferenciasVendedores = 0;
    let totalGananciaBaseNegocio = 0;

    for (const s of sales) {
      totalVentasSoles += parseFloat(s.precio_venta_final || 0);
      totalCostoAdquisicion += parseFloat(s.costo_adquisicion_hist || s.costo_adquisicion || 0);
      totalGastosAdquisicion += parseFloat(s.gastos_adquisicion_hist || s.gastos_adquisicion || 0);
      totalDiferenciasVendedores += parseFloat(s.diferencia_vendedor || 0);
      totalGananciaBaseNegocio += parseFloat(s.ganancia_base_negocio || 0);
    }

    // 2. Comisiones y desempeño por vendedor (congelado si cerrado; vivo si abierto)
    let totalComisionesAcumuladas = 0;
    let vendorPerformances = [];
    let otrosGastosOperativos = 0;
    let gananciaRestanteNegocio = 0;

    if (closedPeriod) {
      totalLaptops = parseInt(closedPeriod.total_laptops ?? totalLaptops, 10);
      totalVentasSoles = parseFloat(closedPeriod.total_ventas ?? totalVentasSoles);
      totalComisionesAcumuladas = parseFloat(closedPeriod.total_comisiones ?? 0);
      totalDiferenciasVendedores = parseFloat(closedPeriod.total_diferencias ?? totalDiferenciasVendedores);
      otrosGastosOperativos = parseFloat(closedPeriod.gastos_operativos ?? 0);
      gananciaRestanteNegocio = parseFloat(closedPeriod.ganancia_neta ?? 0);

      const resumenJson = closedPeriod.resumen_json || {};
      if (resumenJson.totalCostoAdquisicion !== undefined) {
        totalCostoAdquisicion = parseFloat(resumenJson.totalCostoAdquisicion);
      }
      if (resumenJson.totalGastosAdquisicion !== undefined) {
        totalGastosAdquisicion = parseFloat(resumenJson.totalGastosAdquisicion);
      }
      if (resumenJson.totalGananciaBase !== undefined) {
        totalGananciaBaseNegocio = parseFloat(resumenJson.totalGananciaBase);
      }

      const frozenVendors = Array.isArray(closedPeriod.liquidaciones_vendedores_json)
        ? closedPeriod.liquidaciones_vendedores_json
        : [];
      vendorPerformances = frozenVendors.map(v => ({
        id: v.vendedorId,
        nombre: v.nombre,
        unidades: parseInt(v.laptopsVendidas || 0, 10),
        totalVentas: parseFloat(v.totalVendido || 0),
        comisiones: parseFloat(v.comisionLiquidada || 0),
        diferencias: parseFloat(v.diferenciasNegociacion || 0),
        ingresoTotal: parseFloat(v.totalLiquidado || 0),
        meta: v.meta || 25,
        cumplimiento: Math.min(100, Math.round(((parseInt(v.laptopsVendidas || 0, 10)) / (v.meta || 25)) * 100))
      }));
    } else {
      const vendorsRes = await db.query(`
        SELECT id, nombre, email, meta_mensual_unidades 
        FROM usuarios 
        WHERE rol = 'vendedor' AND activo = TRUE;
      `);

      for (const vendor of vendorsRes.rows) {
        const vendorMetrics = await CommissionService.getVendorMonthlyMetrics(vendor.id, targetMonth);
        totalComisionesAcumuladas += vendorMetrics.totalCommission;
        vendorPerformances.push({
          id: vendor.id,
          nombre: vendor.nombre,
          unidades: vendorMetrics.totalUnits,
          totalVentas: vendorMetrics.totalSalesAmount,
          comisiones: vendorMetrics.totalCommission,
          diferencias: vendorMetrics.totalNegotiationDiff,
          ingresoTotal: vendorMetrics.totalVendorIncome,
          meta: vendor.meta_mensual_unidades || 25,
          cumplimiento: Math.min(100, Math.round((vendorMetrics.totalUnits / (vendor.meta_mensual_unidades || 25)) * 100))
        });
      }

      // 3. Gastos operativos del periodo (alquiler, luz, etc.)
      const gastosRes = await db.query(`
        SELECT COALESCE(SUM(monto), 0) as total_gastos 
        FROM gastos_operativos 
        WHERE COALESCE(periodo_contable, TO_CHAR(fecha, 'YYYY-MM')) = $1;
      `, [targetMonth]);

      otrosGastosOperativos = parseFloat(gastosRes.rows[0].total_gastos || 0);

      // 4. Utilidad restante real del negocio
      gananciaRestanteNegocio = Math.round((totalGananciaBaseNegocio - totalComisionesAcumuladas - otrosGastosOperativos) * 100) / 100;
    }

    // Ordenar vendedores por unidades vendidas para determinar el Top Vendedor
    vendorPerformances.sort((a, b) => b.unidades - a.unidades || b.totalVentas - a.totalVentas);
    const topVendedor = vendorPerformances.length > 0 && vendorPerformances[0].unidades > 0 
      ? vendorPerformances[0] 
      : null;

    // 5. Promedio diario de ventas (días transcurridos o días del mes)
    const baseMonthPrefix = targetMonth.slice(0, 7);
    const [yearStr, monthStr] = baseMonthPrefix.split('-');
    const daysInMonth = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10), 0).getDate();
    const currentCalMonth = PeriodService.getCurrentCalendarMonth();
    const now = new Date();
    const isCurrentMonth = baseMonthPrefix === currentCalMonth;
    const daysToCount = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
    const promedioDiarioVentas = totalLaptops > 0 ? (totalLaptops / daysToCount).toFixed(2) : '0.00';

    // 6. Porcentaje de cumplimiento de meta global (ej: 50 laptops al mes)
    const metaGlobalLaptops = 50;
    const porcentajeCumplimientoMeta = Math.min(100, Math.round((totalLaptops / metaGlobalLaptops) * 100));

    // 7. Gráfico: Evolución diaria de ventas en el periodo (incluye días de prórroga si los hay)
    const dailyMap = {};
    for (let d = 1; d <= daysToCount; d++) {
      const dayKey = `${baseMonthPrefix}-${String(d).padStart(2, '0')}`;
      dailyMap[dayKey] = { fecha: dayKey, dia: d, unidades: 0, totalSoles: 0, ganancia: 0 };
    }

    for (const s of sales) {
      const dKey = typeof s.fecha_venta === 'string'
        ? s.fecha_venta.slice(0, 10)
        : new Date(s.fecha_venta).toISOString().slice(0, 10);
      if (!dailyMap[dKey]) {
        dailyMap[dKey] = {
          fecha: dKey,
          dia: `${dKey.slice(8, 10)}/${dKey.slice(5, 7)}`,
          unidades: 0,
          totalSoles: 0,
          ganancia: 0
        };
      }
      dailyMap[dKey].unidades += 1;
      dailyMap[dKey].totalSoles += parseFloat(s.precio_venta_final || 0);
      dailyMap[dKey].ganancia += parseFloat(s.ganancia_base_negocio || 0);
    }

    const evolucionDiaria = Object.values(dailyMap).sort((a, b) => a.fecha.localeCompare(b.fecha));

    // 8. Capital invertido en inventario actual (tiempo real sobre toda la tabla laptops)
    const invCapRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE estado IN ('disponible', 'reservada'))::int AS unidades_en_stock,
        COUNT(*) FILTER (WHERE estado = 'disponible')::int AS unidades_disponibles,
        COUNT(*) FILTER (WHERE estado = 'reservada')::int AS unidades_reservadas,
        COUNT(*) FILTER (WHERE estado = 'vendida')::int AS unidades_vendidas,
        COUNT(*)::int AS total_unidades_historicas,
        COUNT(*) FILTER (WHERE estado IN ('disponible', 'reservada') AND COALESCE(visible_vendedores, TRUE) = FALSE)::int AS unidades_ocultas_admin,
        COUNT(*) FILTER (WHERE estado IN ('disponible', 'reservada') AND costo_adquisicion IS NULL)::int AS unidades_sin_costo,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0) + COALESCE(gastos_adquisicion, 0)) FILTER (WHERE estado IN ('disponible', 'reservada')), 0) AS capital_invertido_stock,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0)) FILTER (WHERE estado IN ('disponible', 'reservada')), 0) AS costo_adquisicion_stock,
        COALESCE(SUM(COALESCE(gastos_adquisicion, 0)) FILTER (WHERE estado IN ('disponible', 'reservada')), 0) AS gastos_adquisicion_stock,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0) + COALESCE(gastos_adquisicion, 0)) FILTER (WHERE estado IN ('disponible', 'reservada') AND COALESCE(visible_vendedores, TRUE) = FALSE), 0) AS capital_solo_admin_stock,
        COALESCE(SUM(COALESCE(precio_minimo, 0)) FILTER (WHERE estado IN ('disponible', 'reservada')), 0) AS valor_minimo_stock,
        COALESCE(SUM(COALESCE(precio_sugerido, 0)) FILTER (WHERE estado IN ('disponible', 'reservada')), 0) AS valor_sugerido_stock,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0) + COALESCE(gastos_adquisicion, 0)) FILTER (WHERE estado = 'vendida'), 0) AS capital_en_vendidas,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0)), 0) AS costo_adquisicion_historico,
        COALESCE(SUM(COALESCE(gastos_adquisicion, 0)), 0) AS gastos_adquisicion_historico,
        COALESCE(SUM(COALESCE(costo_adquisicion, 0) + COALESCE(gastos_adquisicion, 0)), 0) AS inversion_historica_total
      FROM laptops;
    `);
    const invRow = invCapRes.rows[0] || {};
    const costoAdquisicionStock = Math.round(parseFloat(invRow.costo_adquisicion_stock || 0) * 100) / 100;
    const gastosAdquisicionStock = Math.round(parseFloat(invRow.gastos_adquisicion_stock || 0) * 100) / 100;
    const capitalInvertidoStock = Math.round(parseFloat(invRow.capital_invertido_stock || 0) * 100) / 100;
    const valorMinimoStock = Math.round(parseFloat(invRow.valor_minimo_stock || 0) * 100) / 100;
    const valorSugeridoStock = Math.round(parseFloat(invRow.valor_sugerido_stock || 0) * 100) / 100;
    const gananciaBaseProyectadaStock = Math.round((valorMinimoStock - capitalInvertidoStock) * 100) / 100;

    const inventarioCapital = {
      unidadesEnStock: parseInt(invRow.unidades_en_stock || 0, 10),
      unidadesDisponibles: parseInt(invRow.unidades_disponibles || 0, 10),
      unidadesReservadas: parseInt(invRow.unidades_reservadas || 0, 10),
      unidadesVendidas: parseInt(invRow.unidades_vendidas || 0, 10),
      totalUnidadesHistoricas: parseInt(invRow.total_unidades_historicas || 0, 10),
      unidadesOcultasAdmin: parseInt(invRow.unidades_ocultas_admin || 0, 10),
      unidadesSinCosto: parseInt(invRow.unidades_sin_costo || 0, 10),
      capitalInvertidoStock,
      costoAdquisicionStock,
      gastosAdquisicionStock,
      capitalSoloAdminStock: Math.round(parseFloat(invRow.capital_solo_admin_stock || 0) * 100) / 100,
      valorMinimoStock,
      valorSugeridoStock,
      gananciaBaseProyectadaStock,
      capitalEnVendidas: Math.round(parseFloat(invRow.capital_en_vendidas || 0) * 100) / 100,
      costoAdquisicionHistorico: Math.round(parseFloat(invRow.costo_adquisicion_historico || 0) * 100) / 100,
      gastosAdquisicionHistorico: Math.round(parseFloat(invRow.gastos_adquisicion_historico || 0) * 100) / 100,
      inversionHistoricaTotal: Math.round(parseFloat(invRow.inversion_historica_total || 0) * 100) / 100
    };

    return {
      monthYear: targetMonth,
      activePeriod,
      isClosed: Boolean(closedPeriod),
      isProrroga,
      fechaCierre: closedPeriod ? closedPeriod.fecha_cierre : null,
      cerradoPorNombre: closedPeriod ? closedPeriod.cerrado_por_nombre : null,
      notasCierre: closedPeriod ? closedPeriod.notas : null,
      totalLaptops,
      totalVentasSoles: Math.round(totalVentasSoles * 100) / 100,
      totalCostoAdquisicion: Math.round(totalCostoAdquisicion * 100) / 100,
      totalGastosAdquisicion: Math.round(totalGastosAdquisicion * 100) / 100,
      costoTotalEquipos: Math.round((totalCostoAdquisicion + totalGastosAdquisicion) * 100) / 100,
      gananciaBrutaBaseNegocio: Math.round(totalGananciaBaseNegocio * 100) / 100,
      totalComisionesAcumuladas: Math.round(totalComisionesAcumuladas * 100) / 100,
      totalDiferenciasVendedores: Math.round(totalDiferenciasVendedores * 100) / 100,
      totalEntregadoVendedores: Math.round((totalComisionesAcumuladas + totalDiferenciasVendedores) * 100) / 100,
      otrosGastosOperativos: Math.round(otrosGastosOperativos * 100) / 100,
      gananciaRestanteNegocio,
      topVendedor,
      promedioDiarioVentas,
      metaGlobalLaptops,
      porcentajeCumplimientoMeta,
      evolucionDiaria,
      vendorPerformances,
      inventarioCapital
    };
  }

  /**
   * Ranking Oficial de Vendedores con Podio (usa snapshot congelado si el periodo está cerrado)
   */
  static async getVendorRanking(monthYear) {
    const activePeriod = await PeriodService.getActivePeriod();
    const targetMonth = monthYear || activePeriod;
    const closedPeriod = await PeriodService.getClosedPeriod(targetMonth);

    const ranking = [];

    if (closedPeriod && Array.isArray(closedPeriod.liquidaciones_vendedores_json) && closedPeriod.liquidaciones_vendedores_json.length > 0) {
      for (const v of closedPeriod.liquidaciones_vendedores_json) {
        const units = parseInt(v.laptopsVendidas || 0, 10);
        const milestones = [21, 25, 30, 40, 50];
        const hitos = milestones.map(target => ({
          target,
          reached: units >= target,
          percent: Math.min(100, Math.round((units / target) * 100)),
          remaining: Math.max(0, target - units)
        }));

        ranking.push({
          vendedorId: v.vendedorId,
          nombre: v.nombre,
          email: v.email || '',
          telefono: v.telefono || '',
          laptopsVendidas: units,
          totalVendidoSoles: parseFloat(v.totalVendido || 0),
          comisionesAcumuladas: parseFloat(v.comisionLiquidada || 0),
          diferenciasNegociacion: parseFloat(v.diferenciasNegociacion || 0),
          totalIngresosAdicionales: parseFloat(v.totalLiquidado || 0),
          tarifaUnitaria: parseFloat(v.tarifaAplicada || 0),
          esRetroactivo: Boolean(v.esRetroactivo),
          nivelComision: v.nivelComision || (units >= 21 ? 'Escala Alta' : 'Escala Base'),
          hitos,
          alerta: null
        });
      }
    } else {
      const vendorsRes = await db.query(`
        SELECT id, nombre, email, telefono, meta_mensual_unidades 
        FROM usuarios 
        WHERE rol = 'vendedor' AND activo = TRUE;
      `);

      for (const v of vendorsRes.rows) {
        const metrics = await CommissionService.getVendorMonthlyMetrics(v.id, targetMonth);
        ranking.push({
          vendedorId: v.id,
          nombre: v.nombre,
          email: v.email,
          telefono: v.telefono,
          laptopsVendidas: metrics.totalUnits,
          totalVendidoSoles: metrics.totalSalesAmount,
          comisionesAcumuladas: metrics.totalCommission,
          diferenciasNegociacion: metrics.totalNegotiationDiff,
          totalIngresosAdicionales: metrics.totalVendorIncome,
          tarifaUnitaria: metrics.currentRatePerUnit,
          esRetroactivo: metrics.isRetroactiveActive,
          nivelComision: metrics.currentTierName,
          hitos: metrics.milestoneProgress,
          alerta: metrics.motivationAlert
        });
      }
    }

    // Ordenar por unidades vendidas, luego por monto total vendido
    ranking.sort((a, b) => b.laptopsVendidas - a.laptopsVendidas || b.totalVendidoSoles - a.totalVendidoSoles);

    // Asignar posición y medalla
    const rankedWithPosition = ranking.map((item, index) => ({
      posicion: index + 1,
      esPodio: index < 3,
      medalla: index === 0 ? 'oro' : (index === 1 ? 'plata' : (index === 2 ? 'bronce' : null)),
      ...item
    }));

    return {
      monthYear: targetMonth,
      activePeriod,
      isClosed: Boolean(closedPeriod),
      fechaCierre: closedPeriod ? closedPeriod.fecha_cierre : null,
      ranking: rankedWithPosition,
      primerLugar: rankedWithPosition[0] || null,
      segundoLugar: rankedWithPosition[1] || null,
      tercerLugar: rankedWithPosition[2] || null
    };
  }

  /**
   * Estado de Resultados Comercial & Simulador de Compra a Distribuidores (+S/ 100 margen)
   */
  static async getProfitabilityAnalysis(monthYear) {
    const metrics = await this.getDashboardMetrics(monthYear);
    const closedPeriod = await PeriodService.getClosedPeriod(metrics.monthYear);

    // Simulación: Compra directa a distribuidores con ahorro de S/ 100 por laptop
    const ahorroPorLaptop = 100.00;
    const ahorroTotalSimulado = metrics.totalLaptops * ahorroPorLaptop;
    const gananciaSimuladaRestante = metrics.gananciaRestanteNegocio + ahorroTotalSimulado;
    const incrementoPorcentual = metrics.gananciaRestanteNegocio > 0 
      ? Math.round((ahorroTotalSimulado / metrics.gananciaRestanteNegocio) * 100) 
      : 0;

    // Comparativa con periodos anteriores (usando datos sellados cuando el periodo está cerrado)
    const monthlyHistoryRes = await db.query(`
      SELECT 
        COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) as mes,
        COUNT(v.id) as total_unidades,
        COALESCE(SUM(v.precio_venta_final), 0) as total_ventas,
        COALESCE(SUM(v.diferencia_vendedor), 0) as total_diferencias,
        COALESCE(SUM(v.ganancia_base_negocio), 0) as ganancia_base,
        pc.total_comisiones as comisiones_cerradas,
        pc.ganancia_neta as ganancia_neta_cerrada,
        (pc.id IS NOT NULL) as cerrado
      FROM ventas v
      LEFT JOIN periodos_cierre pc ON pc.mes_anio = COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM'))
      WHERE v.estado IN ('pagada', 'entregada')
      GROUP BY COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')), pc.id, pc.total_comisiones, pc.ganancia_neta
      ORDER BY mes DESC
      LIMIT 6;
    `);

    // Laptops más vendidas por marca y modelo (congeladas si el periodo está cerrado)
    let productosMasVendidos = [];
    if (closedPeriod && Array.isArray(closedPeriod.top_productos_json) && closedPeriod.top_productos_json.length > 0) {
      productosMasVendidos = closedPeriod.top_productos_json;
    } else {
      const bestSellersRes = await db.query(`
        SELECT 
          l.marca,
          l.modelo,
          l.condicion,
          COUNT(v.id) as cantidad_vendida,
          SUM(v.precio_venta_final) as total_recaudado,
          SUM(v.ganancia_base_negocio) as ganancia_generada
        FROM ventas v
        JOIN laptops l ON v.laptop_id = l.id
        WHERE COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
          AND v.estado IN ('pagada', 'entregada')
        GROUP BY l.marca, l.modelo, l.condicion
        ORDER BY cantidad_vendida DESC, total_recaudado DESC
        LIMIT 10;
      `, [metrics.monthYear]);
      productosMasVendidos = bestSellersRes.rows;
    }

    return {
      periodo: metrics.monthYear,
      activePeriod: metrics.activePeriod,
      isClosed: metrics.isClosed,
      isProrroga: metrics.isProrroga,
      fechaCierre: metrics.fechaCierre,
      cerradoPorNombre: metrics.cerradoPorNombre,
      resumenFinanciero: {
        ingresoTotalVentas: metrics.totalVentasSoles,
        costoTotalEquipos: metrics.costoTotalEquipos,
        margenBrutoComercial: Math.round((metrics.totalVentasSoles - metrics.costoTotalEquipos) * 100) / 100,
        diferenciasEntregadasVendedores: metrics.totalDiferenciasVendedores,
        gananciaBaseNegocio: metrics.gananciaBrutaBaseNegocio,
        comisionesVolumenPagadas: metrics.totalComisionesAcumuladas,
        gastosOperativos: metrics.otrosGastosOperativos,
        gananciaNetaRestante: metrics.gananciaRestanteNegocio,
        margenNetoPorcentual: metrics.totalVentasSoles > 0 
          ? ((metrics.gananciaRestanteNegocio / metrics.totalVentasSoles) * 100).toFixed(1) + '%' 
          : '0.0%'
      },
      simuladorDistribuidor: {
        ahorroUnitarioProyectado: ahorroPorLaptop,
        unidadesVendidas: metrics.totalLaptops,
        ahorroTotalProyectado: ahorroTotalSimulado,
        gananciaNetaActual: metrics.gananciaRestanteNegocio,
        gananciaNetaSimulada: gananciaSimuladaRestante,
        incrementoPorcentual: `${incrementoPorcentual}%`,
        mensajeImpacto: `Comprando directamente a distribuidores con S/ 100 menos de costo por laptop, tu ganancia neta en este periodo aumentaría en S/ ${ahorroTotalSimulado.toFixed(2)} (+${incrementoPorcentual}% de utilidad extra).`
      },
      historialMeses: monthlyHistoryRes.rows,
      productosMasVendidos
    };
  }

  /**
   * Genera el informe mensual consolidado para exportación Excel y PDF
   * Usa los datos congelados e inmutables si el periodo ya fue cerrado.
   */
  static async getMonthlyExecutiveReport(periodo) {
    const activePeriod = await PeriodService.getActivePeriod();
    const targetPeriod = periodo || activePeriod;
    const closedPeriod = await PeriodService.getClosedPeriod(targetPeriod);

    const metrics = await this.getDashboardMetrics(targetPeriod);
    const rankingResult = await this.getVendorRanking(targetPeriod);
    const vendorRankingList = rankingResult.ranking || [];

    // Comparativa histórica usando periodos_cierre cuando están cerrados
    const historyRes = await db.query(`
      SELECT 
        COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) as mes,
        COUNT(v.id) as total_unidades,
        COALESCE(SUM(v.precio_venta_final), 0) as total_ventas,
        COALESCE(SUM(v.diferencia_vendedor), 0) as total_diferencias,
        COALESCE(SUM(v.ganancia_base_negocio), 0) as ganancia_base,
        COALESCE(SUM(v.comision_volumen), 0) as comisiones_sum,
        pc.total_comisiones as comisiones_cerradas,
        pc.ganancia_neta as ganancia_neta_cerrada,
        (pc.id IS NOT NULL) as cerrado
      FROM ventas v
      LEFT JOIN periodos_cierre pc ON pc.mes_anio = COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM'))
      WHERE v.estado IN ('pagada', 'entregada')
      GROUP BY COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')), pc.id, pc.total_comisiones, pc.ganancia_neta
      ORDER BY mes ASC;
    `);

    // Calcular mes anterior para crecimiento MoM
    const [year, month] = targetPeriod.slice(0, 7).split('-').map(Number);
    const prevDate = new Date(year, month - 2, 1);
    const prevPeriod = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevMetrics = await this.getDashboardMetrics(prevPeriod);

    const crecimientoVentasPercent = prevMetrics.totalVentasSoles > 0
      ? ((metrics.totalVentasSoles - prevMetrics.totalVentasSoles) / prevMetrics.totalVentasSoles) * 100
      : 0;

    const crecimientoUnidadesPercent = prevMetrics.totalLaptops > 0
      ? ((metrics.totalLaptops - prevMetrics.totalLaptops) / prevMetrics.totalLaptops) * 100
      : 0;

    // Productos top (congelados si cerrado)
    let topProductos = [];
    if (closedPeriod && Array.isArray(closedPeriod.top_productos_json) && closedPeriod.top_productos_json.length > 0) {
      topProductos = closedPeriod.top_productos_json.map(p => ({
        marca: p.marca,
        modelo: p.modelo,
        condicion: p.condicion,
        unidades_vendidas: p.unidades_vendidas ?? p.cantidad_vendida,
        ingreso_total: p.ingreso_total ?? p.total_recaudado,
        ganancia_base_total: p.ganancia_base_total ?? p.ganancia_generada
      }));
    } else {
      const topProdRes = await db.query(`
        SELECT 
          l.marca,
          l.modelo,
          l.condicion,
          COUNT(v.id) as unidades_vendidas,
          SUM(v.precio_venta_final) as ingreso_total,
          SUM(v.ganancia_base_negocio) as ganancia_base_total
        FROM ventas v
        JOIN laptops l ON v.laptop_id = l.id
        WHERE COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $1
          AND v.estado IN ('pagada', 'entregada')
        GROUP BY l.marca, l.modelo, l.condicion
        ORDER BY unidades_vendidas DESC, ingreso_total DESC
        LIMIT 10;
      `, [targetPeriod]);
      topProductos = topProdRes.rows;
    }

    // Formatear comparativa histórica con crecimiento MoM y valores exactos cerrados
    let prevVentas = 0;
    const comparativaHistorica = historyRes.rows.map((row) => {
      const vtas = parseFloat(row.total_ventas || 0);
      const units = parseInt(row.total_unidades || 0, 10);
      const comisionesExact = row.cerrado
        ? parseFloat(row.comisiones_cerradas || 0)
        : parseFloat(row.comisiones_sum || (units >= 21 ? units * 50 : units * 25));
      const utilidadExact = row.cerrado
        ? parseFloat(row.ganancia_neta_cerrada || 0)
        : (parseFloat(row.ganancia_base || 0) - comisionesExact);
      const mom = prevVentas > 0 ? ((vtas - prevVentas) / prevVentas) * 100 : null;
      prevVentas = vtas;

      return {
        periodo: row.mes,
        cerrado: Boolean(row.cerrado),
        laptops: units,
        ventas: vtas,
        comisiones: comisionesExact,
        utilidadNeta: utilidadExact,
        crecimientoPercent: mom
      };
    });

    // Desglose por vendedor con cálculo de ganancia real para el negocio
    const frozenVendorsMap = new Map();
    if (closedPeriod && Array.isArray(closedPeriod.liquidaciones_vendedores_json)) {
      for (const fv of closedPeriod.liquidaciones_vendedores_json) {
        frozenVendorsMap.set(String(fv.vendedorId), fv);
      }
    }

    const porVendedor = [];
    for (const v of vendorRankingList) {
      const ticketPromedio = v.laptopsVendidas > 0 ? Math.round(v.totalVendidoSoles / v.laptopsVendidas) : 0;
      const frozen = frozenVendorsMap.get(String(v.vendedorId));

      let gananciaAportada = 0;
      if (frozen && frozen.gananciaNetaAportada !== undefined) {
        gananciaAportada = parseFloat(frozen.gananciaNetaAportada);
      } else {
        const vtaGainRes = await db.query(`
          SELECT COALESCE(SUM(ganancia_base_negocio), 0) as total_ganancia_base
          FROM ventas
          WHERE vendedor_id = $1
            AND COALESCE(periodo_contable, TO_CHAR(fecha_venta, 'YYYY-MM')) = $2
            AND estado IN ('pagada', 'entregada');
        `, [v.vendedorId, targetPeriod]);
        const gananciaBaseVend = parseFloat(vtaGainRes.rows[0].total_ganancia_base || 0);
        gananciaAportada = Math.round(gananciaBaseVend - v.comisionesAcumuladas);
      }

      porVendedor.push({
        vendedor_id: v.vendedorId,
        vendedor_nombre: v.nombre,
        laptops_vendidas: v.laptopsVendidas,
        total_ventas: v.totalVendidoSoles,
        comisiones: v.comisionesAcumuladas,
        diferencias: v.diferenciasNegociacion,
        ingreso_total_vendedor: v.totalIngresosAdicionales,
        ganancia_para_negocio: gananciaAportada,
        ticket_promedio: ticketPromedio
      });
    }

    return {
      periodo: targetPeriod,
      activePeriod,
      isClosed: Boolean(closedPeriod),
      isProrroga: metrics.isProrroga,
      fechaCierre: closedPeriod ? closedPeriod.fecha_cierre : null,
      cerradoPorNombre: closedPeriod ? closedPeriod.cerrado_por_nombre : null,
      notasCierre: closedPeriod ? closedPeriod.notas : null,
      reglasAplicadas: closedPeriod ? closedPeriod.reglas_snapshot_json : null,
      resumen: {
        laptopsVendidas: metrics.totalLaptops,
        totalVentas: metrics.totalVentasSoles,
        costoTotal: metrics.totalCostoAdquisicion,
        gastosAdquisicionTotal: metrics.totalGastosAdquisicion,
        gananciaBrutaBase: metrics.gananciaBrutaBaseNegocio,
        comisionesTotal: metrics.totalComisionesAcumuladas,
        diferenciasTotal: metrics.totalDiferenciasVendedores,
        gastosOperativos: metrics.otrosGastosOperativos,
        gananciaNeta: metrics.gananciaRestanteNegocio,
        margenNetoPercent: metrics.totalVentasSoles > 0 
          ? (metrics.gananciaRestanteNegocio / metrics.totalVentasSoles) * 100 
          : 0,
        crecimientoVentasPercent,
        crecimientoUnidadesPercent
      },
      porVendedor,
      comparativaHistorica,
      topProductos
    };
  }
}

module.exports = ReportService;

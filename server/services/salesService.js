const db = require('../db');
const CommissionService = require('./commissionService');
const PeriodService = require('./periodService');
const LiquidationService = require('./liquidationService');

class SalesService {
  /**
   * Genera el siguiente código de venta: VTA-YYYYMM-0001
   */
  static async generateSaleCode(client, saleDate = new Date()) {
    let yearMonth;
    if (typeof saleDate === 'string' && /^\d{4}-\d{2}/.test(saleDate)) {
      yearMonth = saleDate.slice(0, 7).replace('-', '');
    } else {
      const d = saleDate instanceof Date ? saleDate : new Date(saleDate);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      yearMonth = `${y}${m}`;
    }
    const prefix = `VTA-${yearMonth}-`;

    const res = await client.query(`
      SELECT codigo_venta 
      FROM ventas 
      WHERE codigo_venta LIKE $1
      ORDER BY codigo_venta DESC 
      LIMIT 1;
    `, [`${prefix}%`]);

    let nextNum = 1;
    if (res.rows.length > 0) {
      const lastCode = res.rows[0].codigo_venta;
      const parts = lastCode.split('-');
      if (parts.length === 3) {
        nextNum = parseInt(parts[2], 10) + 1;
      }
    }

    return `${prefix}${String(nextNum).padStart(4, '0')}`;
  }

  /**
   * Registra una nueva venta con validación de precios mínimos, cálculo de diferencias y comisiones
   */
  static async registerSale(data, currentUser) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const {
        laptop_id,
        vendedor_id,
        precio_venta_final,
        metodo_pago,
        fecha_venta,
        periodo_contable,
        periodo,
        estado = 'pagada',
        es_excepcion_precio = false,
        motivo_excepcion = null,
        notas = null
      } = data;

      let finalFechaVenta = fecha_venta;
      if (!finalFechaVenta || typeof finalFechaVenta !== 'string') {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        finalFechaVenta = `${y}-${m}-${d}`;
      } else {
        finalFechaVenta = finalFechaVenta.slice(0, 10);
      }

      // El periodo contable lo determina el periodo activo abierto (soporta prórrogas) y NUNCA se cierra automáticamente
      const activePeriod = await PeriodService.getActivePeriod(client);
      const requestedPeriod = periodo_contable || periodo;
      const monthYear = (requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod))
        ? requestedPeriod
        : activePeriod;

      // Bloqueo inmutable: impedir registrar ventas en periodos ya cerrados/sellados
      await PeriodService.assertPeriodOpen(monthYear, 'registrar nuevas ventas', client);

      const isAdmin = currentUser && currentUser.rol === 'admin';
      // Seguridad en flujo de 2 pasos:
      // - Un vendedor solo puede registrar ventas a su propio nombre y SIEMPRE en estado 'pendiente'.
      // - El administrador puede registrar en el estado elegido (por defecto 'pagada').
      const finalVendedorId = isAdmin ? parseInt(vendedor_id, 10) : parseInt(currentUser.id, 10);
      if (!finalVendedorId || isNaN(finalVendedorId)) {
        throw new Error('Debes indicar un vendedor válido para la operación.');
      }

      const allowedStates = ['pendiente', 'pagada', 'entregada'];
      const finalEstado = isAdmin
        ? (allowedStates.includes(estado) ? estado : 'pagada')
        : 'pendiente';

      // 1. Obtener y validar el equipo
      const laptopRes = await client.query(`
        SELECT l.*, u_resp.nombre as responsable_nombre, u_res.nombre as reservado_por_nombre
        FROM laptops l 
        LEFT JOIN usuarios u_resp ON l.responsable_id = u_resp.id
        LEFT JOIN usuarios u_res ON l.reservado_por = u_res.id
        WHERE l.id = $1 FOR UPDATE OF l;
      `, [laptop_id]);

      if (laptopRes.rows.length === 0) {
        throw new Error('La laptop seleccionada no existe.');
      }

      const laptop = laptopRes.rows[0];
      if (!isAdmin && laptop.visible_vendedores === false) {
        throw new Error('La laptop seleccionada no está disponible para vendedores.');
      }
      if (laptop.estado === 'vendida') {
        throw new Error(`La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) ya fue vendida.`);
      }
      if (laptop.estado !== 'disponible' && laptop.estado !== 'reservada') {
        throw new Error(`La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) no está disponible para venta (Estado: ${laptop.estado}).`);
      }

      // Evitar doble venta sobre una laptop que ya tiene una venta pendiente de validación
      const pendingSaleCheck = await client.query(`
        SELECT id, codigo_venta
        FROM ventas
        WHERE laptop_id = $1 AND estado = 'pendiente'
        LIMIT 1;
      `, [laptop_id]);

      if (pendingSaleCheck.rows.length > 0) {
        throw new Error(
          `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) ya tiene una venta pendiente de confirmación (${pendingSaleCheck.rows[0].codigo_venta}). Debe ser confirmada o rechazada por el administrador antes de registrar otra operación.`
        );
      }

      // Si la laptop tiene una reserva activa de otro vendedor, impedir que otro vendedor la tome
      if (
        laptop.estado === 'reservada' &&
        laptop.reservado_por &&
        !isAdmin &&
        String(laptop.reservado_por) !== String(finalVendedorId)
      ) {
        throw new Error(
          `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) se encuentra reservada por ${laptop.reservado_por_nombre || 'otro vendedor'}.`
        );
      }

      // Regla de custodia física:
      // "La responsabilidad física de cada laptop pertenece al vendedor que la recibe y la registra a su cargo,
      // independientemente de quién concrete la venta."
      const responsableLaptopId = data.responsable_laptop_id 
        ? parseInt(data.responsable_laptop_id, 10) 
        : (laptop.responsable_id || finalVendedorId);

      const costoAdq = parseFloat(laptop.costo_adquisicion);
      const gastosAdq = parseFloat(laptop.gastos_adquisicion || 0);
      const precioMin = parseFloat(laptop.precio_minimo);
      const precioFinal = parseFloat(precio_venta_final);

      if (isNaN(precioFinal) || precioFinal <= 0) {
        throw new Error('El precio final de venta debe ser un monto positivo válido.');
      }

      // 2. Verificar en el servidor si la unidad tiene una liquidación vigente (hora Perú)
      const activeOffer = await LiquidationService.getActiveOfferForLaptop(laptop, client);
      const precioAutorizado = activeOffer ? activeOffer.precio_liquidacion : precioMin;

      // 3. Control estricto de precios y excepciones
      let diferenciaVendedor = 0;
      let autorizadoPor = null;
      const esVentaBajoAutorizado = precioFinal < precioAutorizado;

      if (esVentaBajoAutorizado) {
        // Bloqueo: menor al precio autorizado (mínimo normal o precio publicado de oferta vigente)
        // En flujo de 2 pasos, el vendedor puede enviar la solicitud como 'pendiente' indicando el motivo obligatorio,
        // pero queda sin autorización (autorizado_por = NULL) hasta que el Administrador la confirme explícitamente.
        if (!motivo_excepcion || motivo_excepcion.trim().length === 0) {
          throw new Error(
            activeOffer
              ? 'Para registrar una venta por debajo del precio de oferta vigente se debe indicar obligatoriamente el motivo de la excepción.'
              : 'Para registrar una venta por debajo del precio mínimo se debe indicar obligatoriamente el motivo de la excepción.'
          );
        }

        autorizadoPor = isAdmin ? currentUser.id : null;
        diferenciaVendedor = 0.00; // No genera diferencia positiva
      } else {
        // 100% de la diferencia sobre el precio mínimo habitual va para el vendedor que concreta la venta
        diferenciaVendedor = precioFinal > precioMin
          ? Math.round((precioFinal - precioMin) * 100) / 100
          : 0;
      }

      // 4. Ganancia base del negocio
      // Base: Precio mínimo (o precio final de liquidación/excepción) menos costos totales del equipo
      const costoTotalEquipo = costoAdq + gastosAdq;
      const basePriceForProfit = Math.min(precioMin, precioFinal);
      const gananciaBaseNegocio = Math.round((basePriceForProfit - costoTotalEquipo) * 100) / 100;

      // 5. Generar código de venta
      const codigoVenta = await this.generateSaleCode(client, finalFechaVenta);
      const isImmediatelyConfirmed = isAdmin && ['pagada', 'entregada'].includes(finalEstado);

      // 6. Insertar la venta
      const insertRes = await client.query(`
        INSERT INTO ventas (
          codigo_venta, fecha_venta, periodo_contable, vendedor_id, laptop_id,
          responsable_laptop_id,
          costo_adquisicion_hist, gastos_adquisicion_hist, precio_minimo_hist,
          precio_venta_final, diferencia_vendedor, comision_volumen,
          ganancia_base_negocio, ganancia_neta_negocio, metodo_pago,
          estado, es_excepcion_precio, motivo_excepcion, autorizado_por, notas,
          confirmado_por, fecha_confirmacion
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0.00, $12, $12, $13, $14, $15, $16, $17, $18,
          $19, CASE WHEN $19::int IS NOT NULL THEN CURRENT_TIMESTAMP ELSE NULL END
        ) RETURNING *;
      `, [
        codigoVenta,
        finalFechaVenta,
        monthYear,
        finalVendedorId,      // Vendedor que concreta la venta (recibe comisión y diferencia)
        laptop_id,
        responsableLaptopId,  // Vendedor que tenía la custodia física del equipo
        costoAdq,
        gastosAdq,
        precioMin,
        precioFinal,
        diferenciaVendedor,
        gananciaBaseNegocio,
        metodo_pago,
        finalEstado,
        esVentaBajoAutorizado,
        esVentaBajoAutorizado ? motivo_excepcion.trim() : null,
        autorizadoPor,
        notas,
        isImmediatelyConfirmed ? currentUser.id : null
      ]);

      const nuevaVenta = insertRes.rows[0];

      // 7. Actualizar estado de la laptop en inventario
      // - Si la venta queda 'pendiente', se reserva temporalmente sin fecha de expiración automática (reserva_expira_at = NULL)
      //   para evitar que otro vendedor la venda mientras espera confirmación del administrador.
      // - Si la venta es 'pagada' o 'entregada' (registrada directamente por Admin), se descuenta definitivamente ('vendida').
      if (finalEstado === 'pendiente') {
        await client.query(`
          UPDATE laptops
          SET estado = 'reservada',
              reservado_por = $1,
              fecha_reserva = CURRENT_TIMESTAMP,
              reserva_expira_at = NULL,
              cliente_reserva = $2,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $3;
        `, [finalVendedorId, `Venta pendiente ${codigoVenta}`, laptop_id]);
      } else {
        const nuevoEstadoLaptop = ['pagada', 'entregada'].includes(finalEstado) ? 'vendida' : 'disponible';
        await client.query(`
          UPDATE laptops 
          SET estado = $1,
              reservado_por = NULL,
              fecha_reserva = NULL,
              reserva_expira_at = NULL,
              cliente_reserva = NULL,
              updated_at = CURRENT_TIMESTAMP 
          WHERE id = $2;
        `, [nuevoEstadoLaptop, laptop_id]);
      }

      // 8. Sincronizar comisiones retroactivas y liquidaciones SOLO si la venta está confirmada
      if (['pagada', 'entregada'].includes(finalEstado)) {
        await CommissionService.syncMonthlyVendorCommissions(finalVendedorId, monthYear, client);
        await LiquidationService.markLaptopSoldInLiquidations(laptop_id, client);
      }

      // 9. Registro de auditoría
      const auditAction = (finalEstado === 'pendiente' && !isAdmin)
        ? 'SOLICITAR_VENTA_PENDIENTE'
        : 'CREAR_VENTA';

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, $2, 'ventas', $3, $4);
      `, [
        currentUser ? currentUser.id : null,
        auditAction,
        nuevaVenta.id,
        JSON.stringify({
          codigo: codigoVenta,
          estado: finalEstado,
          fecha_venta: finalFechaVenta,
          periodo_contable: monthYear,
          laptop: `${laptop.marca} ${laptop.modelo} (${laptop.numero_serie})`,
          vendedor_concreta_venta_id: finalVendedorId,
          responsable_custodia_laptop_id: responsableLaptopId,
          es_venta_cruzada: parseInt(finalVendedorId, 10) !== parseInt(responsableLaptopId, 10),
          precioMin,
          precioAutorizado,
          enLiquidacion: Boolean(activeOffer),
          liquidacionId: activeOffer ? activeOffer.liquidacion_id : null,
          precioFinal,
          diferenciaVendedor,
          esExcepcion: esVentaBajoAutorizado,
          pendienteConfirmacionAdmin: finalEstado === 'pendiente'
        })
      ]);

      await client.query('COMMIT');
      return nuevaVenta;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Cambia el estado de una operación (pagada, entregada, anulada, devuelta, pendiente)
   */
  static async updateSaleStatus(saleId, newStatus, reason = null, currentUser = null) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const saleRes = await client.query(`
        SELECT v.*, l.id as laptop_id, l.marca, l.modelo, l.numero_serie, l.estado as laptop_estado
        FROM ventas v
        JOIN laptops l ON v.laptop_id = l.id
        WHERE v.id = $1 FOR UPDATE OF v, l;
      `, [saleId]);

      if (saleRes.rows.length === 0) {
        throw new Error('Venta no encontrada.');
      }

      const sale = saleRes.rows[0];
      const oldStatus = sale.estado;
      const monthYear = sale.periodo_contable || (typeof sale.fecha_venta === 'string'
        ? sale.fecha_venta.slice(0, 7)
        : new Date(sale.fecha_venta).toISOString().slice(0, 7));

      // Bloqueo inmutable: no se puede alterar el estado de ventas en periodos ya cerrados
      await PeriodService.assertPeriodOpen(monthYear, 'modificar el estado de ventas', client);

      if (oldStatus === newStatus) {
        await client.query('COMMIT');
        return sale;
      }

      const isConfirmingPending = oldStatus === 'pendiente' && ['pagada', 'entregada'].includes(newStatus);
      const isRejectingPending = oldStatus === 'pendiente' && newStatus === 'anulada';

      // Evitar confirmar una venta si la laptop ya fue vendida en otra operación activa
      if (['pagada', 'entregada'].includes(newStatus) && !['pagada', 'entregada'].includes(oldStatus)) {
        if (sale.laptop_estado === 'vendida') {
          throw new Error(`La laptop ${sale.marca} ${sale.modelo} (${sale.numero_serie}) ya figura como vendida en el inventario.`);
        }
        const otherConfirmed = await client.query(`
          SELECT codigo_venta FROM ventas
          WHERE laptop_id = $1 AND id <> $2 AND estado IN ('pagada', 'entregada')
          LIMIT 1;
        `, [sale.laptop_id, saleId]);
        if (otherConfirmed.rows.length > 0) {
          throw new Error(`Esta laptop ya tiene otra venta confirmada (${otherConfirmed.rows[0].codigo_venta}).`);
        }
      }

      // Actualizar venta (registrar quién confirmó y autorizar excepción si corresponde)
      const noteText = reason
        ? `[${new Date().toLocaleDateString('es-PE')}] ${
            isConfirmingPending ? 'Confirmada por Admin' : isRejectingPending ? 'Rechazada por Admin' : `Cambio a ${newStatus}`
          }: ${reason}`
        : null;

      await client.query(`
        UPDATE ventas 
        SET estado = $1, 
            notas = CASE WHEN $2::text IS NOT NULL THEN COALESCE(notas || E'\\n', '') || $2::text ELSE notas END,
            confirmado_por = CASE WHEN $3::boolean THEN $4::int ELSE confirmado_por END,
            fecha_confirmacion = CASE WHEN $3::boolean THEN CURRENT_TIMESTAMP ELSE fecha_confirmacion END,
            autorizado_por = CASE WHEN $3::boolean AND es_excepcion_precio = TRUE AND autorizado_por IS NULL THEN $4::int ELSE autorizado_por END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $5;
      `, [newStatus, noteText, isConfirmingPending, currentUser?.id || null, saleId]);

      // Actualizar inventario según nuevo estado
      let nuevoEstadoLaptop = 'disponible';
      if (['pagada', 'entregada'].includes(newStatus)) {
        nuevoEstadoLaptop = 'vendida';
      } else if (newStatus === 'pendiente') {
        nuevoEstadoLaptop = 'reservada';
      } else if (['anulada', 'devuelta'].includes(newStatus)) {
        // Al rechazar, anular o devolver, la laptop VUELVE A ESTAR DISPONIBLE para venderse
        nuevoEstadoLaptop = 'disponible';
      }

      if (nuevoEstadoLaptop === 'reservada') {
        await client.query(`
          UPDATE laptops
          SET estado = 'reservada',
              reservado_por = $1,
              fecha_reserva = CURRENT_TIMESTAMP,
              reserva_expira_at = NULL,
              cliente_reserva = $2,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $3;
        `, [sale.vendedor_id, `Venta pendiente ${sale.codigo_venta}`, sale.laptop_id]);
      } else {
        await client.query(`
          UPDATE laptops
          SET estado = $1,
              reservado_por = NULL,
              fecha_reserva = NULL,
              reserva_expira_at = NULL,
              cliente_reserva = NULL,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $2;
        `, [nuevoEstadoLaptop, sale.laptop_id]);
      }

      // Sincronizar comisiones retroactivas del vendedor
      await CommissionService.syncMonthlyVendorCommissions(sale.vendedor_id, monthYear, client);

      if (nuevoEstadoLaptop === 'vendida') {
        await LiquidationService.markLaptopSoldInLiquidations(sale.laptop_id, client);
      }

      // Registrar auditoría con acción específica para confirmación/rechazo
      const auditAction = isConfirmingPending
        ? 'CONFIRMAR_VENTA'
        : isRejectingPending
          ? 'RECHAZAR_VENTA_PENDIENTE'
          : 'CAMBIO_ESTADO_VENTA';

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, $2, 'ventas', $3, $4);
      `, [
        currentUser ? currentUser.id : null,
        auditAction,
        saleId,
        JSON.stringify({
          codigo: sale.codigo_venta,
          laptop: `${sale.marca} ${sale.modelo} (${sale.numero_serie})`,
          estadoAnterior: oldStatus,
          estadoNuevo: newStatus,
          motivo: reason
        })
      ]);

      await client.query('COMMIT');
      return { success: true, saleId, oldStatus, newStatus };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Elimina permanentemente una venta del sistema:
   * 1. Obtiene los datos de la venta y laptop asociada.
   * 2. Elimina el registro de la venta en la base de datos.
   * 3. Retorna la laptop a estado 'disponible' en el inventario.
   * 4. Recalcula y sincroniza retroactivamente las comisiones del vendedor para el mes.
   * 5. Registra la auditoría de eliminación.
   */
  static async deleteSale(saleId, currentUser = null) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const saleRes = await client.query(`
        SELECT v.*, l.id as laptop_id, l.marca, l.modelo, l.numero_serie
        FROM ventas v
        JOIN laptops l ON v.laptop_id = l.id
        WHERE v.id = $1 FOR UPDATE OF v;
      `, [saleId]);

      if (saleRes.rows.length === 0) {
        throw new Error('Venta no encontrada.');
      }

      const sale = saleRes.rows[0];
      const monthYear = sale.periodo_contable || (typeof sale.fecha_venta === 'string'
        ? sale.fecha_venta.slice(0, 7)
        : new Date(sale.fecha_venta).toISOString().slice(0, 7));

      // Bloqueo inmutable: no se pueden eliminar ventas de un periodo ya cerrado
      await PeriodService.assertPeriodOpen(monthYear, 'eliminar ventas', client);

      // 1. Eliminar registro de venta
      await client.query('DELETE FROM ventas WHERE id = $1;', [saleId]);

      // 2. Regresar laptop a estado disponible en el catálogo y limpiar metadatos de reserva
      await client.query(`
        UPDATE laptops 
        SET estado = 'disponible',
            reservado_por = NULL,
            fecha_reserva = NULL,
            reserva_expira_at = NULL,
            cliente_reserva = NULL,
            updated_at = CURRENT_TIMESTAMP 
        WHERE id = $1;
      `, [sale.laptop_id]);

      // 3. Sincronizar comisiones mensuales del vendedor de forma retroactiva
      await CommissionService.syncMonthlyVendorCommissions(sale.vendedor_id, monthYear, client);

      // 4. Registro de auditoría
      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'ELIMINAR_VENTA', 'ventas', $2, $3);
      `, [
        currentUser ? currentUser.id : null,
        saleId,
        JSON.stringify({
          codigo: sale.codigo_venta,
          laptop: `${sale.marca} ${sale.modelo} (${sale.numero_serie})`,
          precioVentaFinal: sale.precio_venta_final,
          vendedor_id: sale.vendedor_id,
          fecha_venta: sale.fecha_venta
        })
      ]);

      await client.query('COMMIT');
      return { success: true, message: `Venta ${sale.codigo_venta} eliminada con éxito y laptop restaurada a disponible.` };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Consulta avanzada de ventas con filtros de fecha, vendedor, condición y búsqueda
   */
  static async getSales(filters = {}) {
    const {
      vendedor_id,
      responsable_id,
      monthYear,
      estado,
      condicion,
      search,
      limit = 100,
      offset = 0
    } = filters;

    const conditions = [];
    const params = [];
    let paramIndex = 1;

    if (vendedor_id) {
      conditions.push(`v.vendedor_id = $${paramIndex++}`);
      params.push(vendedor_id);
    }

    if (responsable_id) {
      conditions.push(`COALESCE(v.responsable_laptop_id, l.responsable_id) = $${paramIndex++}`);
      params.push(responsable_id);
    }

    if (monthYear) {
      conditions.push(`COALESCE(v.periodo_contable, TO_CHAR(v.fecha_venta, 'YYYY-MM')) = $${paramIndex++}`);
      params.push(monthYear);
    }

    if (estado) {
      conditions.push(`v.estado = $${paramIndex++}`);
      params.push(estado);
    }

    if (condicion) {
      conditions.push(`l.condicion = $${paramIndex++}`);
      params.push(condicion);
    }

    if (search) {
      conditions.push(`(
        v.codigo_venta ILIKE $${paramIndex} OR 
        l.numero_serie ILIKE $${paramIndex} OR 
        l.marca ILIKE $${paramIndex} OR 
        l.modelo ILIKE $${paramIndex} OR 
        u.nombre ILIKE $${paramIndex} OR
        u_resp.nombre ILIKE $${paramIndex}
      )`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const queryText = `
      SELECT 
        v.*,
        l.marca,
        l.modelo,
        l.numero_serie,
        l.condicion,
        l.procesador,
        l.ram,
        l.almacenamiento,
        u.nombre as vendedor_nombre,
        u.email as vendedor_email,
        COALESCE(v.responsable_laptop_id, l.responsable_id) as responsable_laptop_id,
        u_resp.nombre as responsable_nombre,
        u_resp.email as responsable_email,
        admin_u.nombre as autorizado_por_nombre,
        conf_u.nombre as confirmado_por_nombre
      FROM ventas v
      JOIN laptops l ON v.laptop_id = l.id
      JOIN usuarios u ON v.vendedor_id = u.id
      LEFT JOIN usuarios u_resp ON COALESCE(v.responsable_laptop_id, l.responsable_id) = u_resp.id
      LEFT JOIN usuarios admin_u ON v.autorizado_por = admin_u.id
      LEFT JOIN usuarios conf_u ON v.confirmado_por = conf_u.id
      ${whereClause}
      ORDER BY CASE WHEN v.estado = 'pendiente' THEN 0 ELSE 1 END, v.fecha_venta DESC, v.id DESC
      LIMIT $${paramIndex++} OFFSET $${paramIndex};
    `;

    params.push(limit, offset);

    const res = await db.query(queryText, params);
    return res.rows;
  }
}

module.exports = SalesService;

const db = require('../db');

const LIQUIDATION_MARGIN = 50.00;

/**
 * Servicio de Liquidaciones Manuales por Lote o por Equipo.
 * Reglas clave:
 * - Solo aplica a las unidades específicas seleccionadas (por ID / número de serie).
 * - Calcula en el servidor el precio de liquidación = costo_adquisicion + S/ 50.00 (sin gastos adicionales).
 * - Solo publica oferta si (costo_adquisicion + 50) < precio_sugerido.
 * - Conserva intacto el precio_sugerido habitual en inventario.
 * - Evalúa vigencias usando la fecha oficial de Perú (America/Lima).
 */
class LiquidationService {
  /**
   * Valida si la laptop tiene un costo de adquisición numérico válido (distingue 0 real de dato faltante)
   */
  static hasValidAcquisitionCost(laptop) {
    if (!laptop) return false;
    const raw = laptop.costo_adquisicion;
    if (raw === null || raw === undefined || String(raw).trim() === '') return false;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0;
  }

  /**
   * Consulta en el servidor si una laptop tiene una liquidación vigente en este momento (hora Perú)
   * y devuelve el precio publicado autorizado (costo_adquisicion + S/ 50.00).
   */
  static async getActiveOfferForLaptop(laptop, clientOrDb = db) {
    if (!laptop || !this.hasValidAcquisitionCost(laptop)) return null;

    await this.syncStates(clientOrDb);
    const peruToday = this.getPeruToday();

    const costoAdquisicion = Number(laptop.costo_adquisicion);
    const precioHabitual = parseFloat(laptop.precio_sugerido || 0);
    const precioLiquidacion = Math.round((costoAdquisicion + LIQUIDATION_MARGIN) * 100) / 100;

    if (!(precioLiquidacion < precioHabitual)) {
      return null;
    }

    const res = await clientOrDb.query(`
      SELECT 
        liq.id AS liquidacion_id,
        liq.nombre AS liquidacion_nombre,
        liq.modalidad,
        liq.fecha_inicio,
        liq.fecha_fin
      FROM liquidacion_items li
      JOIN liquidaciones liq ON li.liquidacion_id = liq.id
      WHERE li.laptop_id = $1
        AND li.activo = TRUE
        AND liq.estado = 'activa'
        AND $2::date >= liq.fecha_inicio
        AND (
          liq.modalidad = 'hasta_vender'
          OR (liq.modalidad = 'por_fechas' AND liq.fecha_fin IS NOT NULL AND $2::date <= liq.fecha_fin)
        )
      ORDER BY liq.id DESC
      LIMIT 1;
    `, [laptop.id, peruToday]);

    if (res.rows.length === 0) return null;

    return {
      ...res.rows[0],
      costo_adquisicion: costoAdquisicion,
      precio_habitual: precioHabitual,
      precio_liquidacion: precioLiquidacion
    };
  }

  /**
   * Fecha actual en zona horaria America/Lima en formato YYYY-MM-DD
   */
  static getPeruToday(date = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  }

  /**
   * Sincroniza liquidaciones vencidas por fecha (America/Lima) o ya completadas
   */
  static async syncStates(clientOrDb = db) {
    const peruToday = this.getPeruToday();

    // 1. Marcar como finalizadas las campañas 'por_fechas' cuya fecha_fin ya pasó en horario de Perú
    await clientOrDb.query(`
      UPDATE liquidaciones
      SET estado = 'finalizada',
          fecha_fin_real = COALESCE(fecha_fin_real, CURRENT_TIMESTAMP),
          updated_at = CURRENT_TIMESTAMP
      WHERE estado = 'activa'
        AND modalidad = 'por_fechas'
        AND fecha_fin IS NOT NULL
        AND fecha_fin < $1::date;
    `, [peruToday]);

    // 2. Desactivar ítems de liquidaciones ya finalizadas/completadas que sigan marcados activos
    await clientOrDb.query(`
      UPDATE liquidacion_items li
      SET activo = FALSE,
          estado_item = CASE WHEN l.estado = 'vendida' THEN 'vendida' ELSE 'finalizada' END,
          fecha_salida = COALESCE(li.fecha_salida, CURRENT_TIMESTAMP)
      FROM liquidaciones liq, laptops l
      WHERE li.liquidacion_id = liq.id
        AND li.laptop_id = l.id
        AND li.activo = TRUE
        AND liq.estado IN ('finalizada', 'completada');
    `);

    // 3. Para campañas 'hasta_vender' activas, si todas sus unidades ya se vendieron -> 'completada'
    await clientOrDb.query(`
      UPDATE liquidaciones liq
      SET estado = 'completada',
          fecha_fin_real = COALESCE(liq.fecha_fin_real, CURRENT_TIMESTAMP),
          updated_at = CURRENT_TIMESTAMP
      WHERE liq.estado = 'activa'
        AND liq.modalidad = 'hasta_vender'
        AND NOT EXISTS (
          SELECT 1
          FROM liquidacion_items li
          JOIN laptops l ON li.laptop_id = l.id
          WHERE li.liquidacion_id = liq.id
            AND li.activo = TRUE
            AND l.estado IN ('disponible', 'reservada')
        );
    `);
  }

  /**
   * Crea una nueva campaña de liquidación manual (Solo Propietario/Administrador)
   */
  static async createLiquidation(data, currentUser) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await this.syncStates(client);

      const {
        nombre,
        modalidad,
        fecha_inicio,
        fecha_fin = null,
        laptop_ids = [],
        notas = null
      } = data;

      if (!modalidad || !['por_fechas', 'hasta_vender'].includes(modalidad)) {
        throw new Error('Modalidad inválida. Elige "Por fechas" o "Hasta vender cada equipo".');
      }

      if (!fecha_inicio || !/^\d{4}-\d{2}-\d{2}$/.test(fecha_inicio)) {
        throw new Error('La fecha de inicio es obligatoria (formato YYYY-MM-DD).');
      }

      let finalFechaFin = null;
      if (modalidad === 'por_fechas') {
        if (!fecha_fin || !/^\d{4}-\d{2}-\d{2}$/.test(fecha_fin)) {
          throw new Error('Para la modalidad "Por fechas" debes indicar la fecha de fin.');
        }
        if (fecha_fin < fecha_inicio) {
          throw new Error('La fecha de fin no puede ser anterior a la fecha de inicio.');
        }
        finalFechaFin = fecha_fin;
      }

      const uniqueLaptopIds = Array.from(
        new Set((Array.isArray(laptop_ids) ? laptop_ids : []).map(id => parseInt(id, 10)).filter(id => !isNaN(id)))
      );

      if (uniqueLaptopIds.length === 0) {
        throw new Error('Debes seleccionar al menos una laptop del inventario para crear la liquidación.');
      }

      // Bloquear y validar cada unidad seleccionada
      const laptopsRes = await client.query(`
        SELECT l.*,
          (
            SELECT liq.nombre
            FROM liquidacion_items li
            JOIN liquidaciones liq ON li.liquidacion_id = liq.id
            WHERE li.laptop_id = l.id
              AND li.activo = TRUE
              AND liq.estado = 'activa'
            LIMIT 1
          ) as liquidacion_activa_nombre
        FROM laptops l
        WHERE l.id = ANY($1::int[])
        FOR UPDATE OF l;
      `, [uniqueLaptopIds]);

      if (laptopsRes.rows.length !== uniqueLaptopIds.length) {
        throw new Error('Una o más laptops seleccionadas no existen en el inventario.');
      }

      const itemsToInsert = [];
      for (const laptop of laptopsRes.rows) {
        if (!['disponible', 'reservada'].includes(laptop.estado)) {
          throw new Error(
            `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) no está disponible (Estado actual: ${laptop.estado}).`
          );
        }
        if (laptop.liquidacion_activa_nombre) {
          throw new Error(
            `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) ya pertenece a una liquidación activa ("${laptop.liquidacion_activa_nombre}").`
          );
        }

        if (!this.hasValidAcquisitionCost(laptop)) {
          throw new Error(
            `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) no tiene costo de adquisición registrado. Corrígelo en el Catálogo de laptops antes de publicarla en liquidación.`
          );
        }

        const costoAdquisicion = Number(laptop.costo_adquisicion);
        const precioMinimo = parseFloat(laptop.precio_minimo || 0);
        const precioHabitual = parseFloat(laptop.precio_sugerido || 0);
        const precioLiquidacion = Math.round((costoAdquisicion + LIQUIDATION_MARGIN) * 100) / 100;

        if (!(precioLiquidacion < precioHabitual)) {
          throw new Error(
            `La laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) no es elegible: costo de adquisición (S/ ${costoAdquisicion.toFixed(2)}) + S/ 50.00 = S/ ${precioLiquidacion.toFixed(2)}, que no es menor a su precio habitual (S/ ${precioHabitual.toFixed(2)}).`
          );
        }

        itemsToInsert.push({
          laptop_id: laptop.id,
          numero_serie: laptop.numero_serie,
          marca: laptop.marca,
          modelo: laptop.modelo,
          precio_minimo_snapshot: precioMinimo,
          precio_habitual_snapshot: precioHabitual,
          precio_liquidacion: precioLiquidacion
        });
      }

      const defaultTitle = modalidad === 'por_fechas'
        ? `Liquidación del ${fecha_inicio} al ${finalFechaFin}`
        : `Liquidación hasta agotar (${itemsToInsert.length} uds.)`;

      const liqInsert = await client.query(`
        INSERT INTO liquidaciones (
          nombre, modalidad, fecha_inicio, fecha_fin, estado, creado_por, notas
        ) VALUES ($1, $2, $3::date, $4::date, 'activa', $5, $6)
        RETURNING *;
      `, [
        (nombre && nombre.trim()) ? nombre.trim() : defaultTitle,
        modalidad,
        fecha_inicio,
        finalFechaFin,
        currentUser?.id || null,
        notas ? String(notas).trim() : null
      ]);

      const liquidacion = liqInsert.rows[0];

      for (const item of itemsToInsert) {
        await client.query(`
          INSERT INTO liquidacion_items (
            liquidacion_id, laptop_id, precio_minimo_snapshot,
            precio_habitual_snapshot, precio_liquidacion, estado_item, activo
          ) VALUES ($1, $2, $3, $4, $5, 'activa', TRUE);
        `, [
          liquidacion.id,
          item.laptop_id,
          item.precio_minimo_snapshot,
          item.precio_habitual_snapshot,
          item.precio_liquidacion
        ]);
      }

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'CREAR_LIQUIDACION', 'liquidaciones', $2, $3);
      `, [
        currentUser?.id || null,
        liquidacion.id,
        JSON.stringify({
          nombre: liquidacion.nombre,
          modalidad,
          fecha_inicio,
          fecha_fin: finalFechaFin,
          cantidad_equipos: itemsToInsert.length,
          series: itemsToInsert.map(i => i.numero_serie)
        })
      ]);

      await client.query('COMMIT');
      return {
        success: true,
        liquidacion,
        itemsCount: itemsToInsert.length
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Lista todas las campañas de liquidación con el detalle completo de sus unidades por número de serie (Solo Admin)
   */
  static async listLiquidations() {
    await this.syncStates(db);
    const peruToday = this.getPeruToday();

    const res = await db.query(`
      SELECT 
        liq.*,
        u_c.nombre as creado_por_nombre,
        u_f.nombre as finalizada_por_nombre,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', li.id,
                'laptop_id', l.id,
                'marca', l.marca,
                'modelo', l.modelo,
                'numero_serie', l.numero_serie,
                'condicion', l.condicion,
                'procesador', l.procesador,
                'ram', l.ram,
                'almacenamiento', l.almacenamiento,
                'pantalla', l.pantalla,
                'foto_portada', l.foto_portada,
                'estado_laptop', l.estado,
                'costo_adquisicion', l.costo_adquisicion,
                'falta_costo_adquisicion', (l.costo_adquisicion IS NULL),
                'precio_minimo', l.precio_minimo,
                'precio_habitual', CASE
                  WHEN liq.estado = 'activa' AND li.activo = TRUE THEN l.precio_sugerido
                  ELSE COALESCE(li.precio_habitual_snapshot, l.precio_sugerido)
                END,
                'precio_liquidacion', CASE
                  WHEN liq.estado = 'activa' AND li.activo = TRUE THEN
                    CASE
                      WHEN l.costo_adquisicion IS NOT NULL THEN ROUND((l.costo_adquisicion + 50.00)::numeric, 2)
                      ELSE NULL
                    END
                  ELSE li.precio_liquidacion
                END,
                'elegible', CASE
                  WHEN liq.estado = 'activa' AND li.activo = TRUE THEN
                    (l.costo_adquisicion IS NOT NULL AND (l.costo_adquisicion + 50.00) < l.precio_sugerido)
                  ELSE (li.precio_liquidacion < COALESCE(li.precio_habitual_snapshot, l.precio_sugerido))
                END,
                'estado_item', li.estado_item,
                'activo', li.activo,
                'fecha_salida', li.fecha_salida
              ) ORDER BY li.activo DESC, l.id DESC
            )
            FROM liquidacion_items li
            JOIN laptops l ON li.laptop_id = l.id
            WHERE li.liquidacion_id = liq.id
          ),
          '[]'::json
        ) as items
      FROM liquidaciones liq
      LEFT JOIN usuarios u_c ON liq.creado_por = u_c.id
      LEFT JOIN usuarios u_f ON liq.finalizada_por = u_f.id
      ORDER BY 
        CASE WHEN liq.estado = 'activa' THEN 0 ELSE 1 END,
        liq.id DESC;
    `);

    return res.rows.map(row => {
      const items = Array.isArray(row.items) ? row.items : [];
      const activeItems = items.filter(i => i.activo && ['disponible', 'reservada'].includes(i.estado_laptop));
      const soldItems = items.filter(i => i.estado_item === 'vendida' || i.estado_laptop === 'vendida');
      const isLiveNow = row.estado === 'activa' &&
        peruToday >= row.fecha_inicio &&
        (row.modalidad === 'hasta_vender' || (row.fecha_fin && peruToday <= row.fecha_fin));
      const isScheduled = row.estado === 'activa' && peruToday < row.fecha_inicio;

      return {
        ...row,
        peruToday,
        isLiveNow,
        isScheduled,
        total_items: items.length,
        active_items_count: activeItems.length,
        sold_items_count: soldItems.length,
        items
      };
    });
  }

  /**
   * Lista las laptops elegibles del inventario actual para el modal "Crear liquidación" (Solo Admin)
   */
  static async getEligibleLaptops() {
    await this.syncStates(db);

    const res = await db.query(`
      SELECT 
        l.id, l.marca, l.modelo, l.numero_serie, l.condicion,
        l.procesador, l.ram, l.almacenamiento, l.pantalla,
        l.estado, l.foto_portada,
        l.costo_adquisicion, l.gastos_adquisicion, l.precio_minimo, l.precio_sugerido,
        (l.costo_adquisicion IS NULL) as falta_costo_adquisicion,
        CASE
          WHEN l.costo_adquisicion IS NOT NULL THEN ROUND((l.costo_adquisicion + 50.00)::numeric, 2)
          ELSE NULL
        END as precio_liquidacion,
        CASE
          WHEN l.costo_adquisicion IS NOT NULL AND (l.costo_adquisicion + 50.00) < l.precio_sugerido THEN TRUE
          ELSE FALSE
        END as es_elegible_precio,
        (
          SELECT liq.nombre
          FROM liquidacion_items li
          JOIN liquidaciones liq ON li.liquidacion_id = liq.id
          WHERE li.laptop_id = l.id
            AND li.activo = TRUE
            AND liq.estado = 'activa'
          LIMIT 1
        ) as liquidacion_activa_nombre,
        l.created_at
      FROM laptops l
      WHERE l.estado IN ('disponible', 'reservada')
      ORDER BY l.id ASC;
    `);

    return res.rows.map(r => {
      const faltaCosto = !this.hasValidAcquisitionCost(r);
      const costoAdquisicion = faltaCosto ? null : Number(r.costo_adquisicion);
      const precioSugerido = parseFloat(r.precio_sugerido || 0);
      const precioLiquidacion = faltaCosto
        ? null
        : Math.round((costoAdquisicion + LIQUIDATION_MARGIN) * 100) / 100;
      const esElegiblePrecio = !faltaCosto && precioLiquidacion < precioSugerido;

      return {
        ...r,
        costo_adquisicion: costoAdquisicion,
        gastos_adquisicion: r.gastos_adquisicion !== null && r.gastos_adquisicion !== undefined ? parseFloat(r.gastos_adquisicion) : null,
        falta_costo_adquisicion: faltaCosto,
        precio_minimo: parseFloat(r.precio_minimo || 0),
        precio_sugerido: precioSugerido,
        precio_liquidacion: precioLiquidacion,
        es_elegible_precio: esElegiblePrecio,
        ahorro: !faltaCosto ? Math.round((precioSugerido - precioLiquidacion) * 100) / 100 : null,
        disponible_para_liquidar: esElegiblePrecio && !r.liquidacion_activa_nombre
      };
    });
  }

  /**
   * Retira una unidad específica de la liquidación (recupera su precio habitual en el catálogo público)
   */
  static async removeLaptopFromLiquidation(liquidationId, laptopId, currentUser) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const liqRes = await client.query('SELECT * FROM liquidaciones WHERE id = $1 FOR UPDATE;', [liquidationId]);
      if (liqRes.rows.length === 0) {
        throw new Error('Campaña de liquidación no encontrada.');
      }

      const liq = liqRes.rows[0];
      const updRes = await client.query(`
        UPDATE liquidacion_items
        SET activo = FALSE,
            estado_item = 'retirada',
            fecha_salida = CURRENT_TIMESTAMP
        WHERE liquidacion_id = $1 AND laptop_id = $2 AND activo = TRUE
        RETURNING *;
      `, [liquidationId, laptopId]);

      if (updRes.rows.length === 0) {
        throw new Error('La unidad no se encuentra activa en esta liquidación.');
      }

      // Verificar si quedan más unidades activas sin vender en la campaña
      const remRes = await client.query(`
        SELECT COUNT(*)::int as remaining
        FROM liquidacion_items li
        JOIN laptops l ON li.laptop_id = l.id
        WHERE li.liquidacion_id = $1
          AND li.activo = TRUE
          AND l.estado IN ('disponible', 'reservada');
      `, [liquidationId]);

      let campaignUpdated = false;
      if (remRes.rows[0].remaining === 0 && liq.estado === 'activa') {
        const soldRes = await client.query(
          "SELECT COUNT(*)::int as sold FROM liquidacion_items WHERE liquidacion_id = $1 AND estado_item = 'vendida';",
          [liquidationId]
        );
        const nextEstado = (liq.modalidad === 'hasta_vender' && soldRes.rows[0].sold > 0)
          ? 'completada'
          : 'finalizada';

        await client.query(`
          UPDATE liquidaciones
          SET estado = $1,
              finalizada_por = $2,
              fecha_fin_real = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $3;
        `, [nextEstado, currentUser?.id || null, liquidationId]);
        campaignUpdated = true;
      }

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'RETIRAR_EQUIPO_LIQUIDACION', 'liquidaciones', $2, $3);
      `, [
        currentUser?.id || null,
        liquidationId,
        JSON.stringify({ laptop_id: parseInt(laptopId, 10), campaignUpdated })
      ]);

      await client.query('COMMIT');
      return {
        success: true,
        message: 'Equipo retirado de la liquidación. Recuperó su precio habitual en el catálogo público.',
        campaignUpdated
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Finaliza toda una campaña de liquidación manualmente
   */
  static async finalizeLiquidation(liquidationId, currentUser) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const liqRes = await client.query('SELECT * FROM liquidaciones WHERE id = $1 FOR UPDATE;', [liquidationId]);
      if (liqRes.rows.length === 0) {
        throw new Error('Campaña de liquidación no encontrada.');
      }

      const liq = liqRes.rows[0];
      if (liq.estado !== 'activa') {
        throw new Error(`Esta liquidación ya se encuentra en estado "${liq.estado}".`);
      }

      await client.query(`
        UPDATE liquidaciones
        SET estado = 'finalizada',
            finalizada_por = $1,
            fecha_fin_real = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2;
      `, [currentUser?.id || null, liquidationId]);

      await client.query(`
        UPDATE liquidacion_items
        SET activo = FALSE,
            estado_item = 'finalizada',
            fecha_salida = CURRENT_TIMESTAMP
        WHERE liquidacion_id = $1 AND activo = TRUE;
      `, [liquidationId]);

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'FINALIZAR_LIQUIDACION', 'liquidaciones', $2, $3);
      `, [
        currentUser?.id || null,
        liquidationId,
        JSON.stringify({ nombre: liq.nombre })
      ]);

      await client.query('COMMIT');
      return {
        success: true,
        message: `Liquidación "${liq.nombre}" finalizada. Los equipos disponibles recuperaron su precio habitual.`
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Llamado al venderse una laptop:
   * - Saca esa unidad vendida de cualquier liquidación activa ('vendida').
   * - Si la campaña es 'hasta_vender' y ya no quedan unidades sin vender, la marca como 'completada'.
   */
  static async markLaptopSoldInLiquidations(laptopId, clientOrDb = db) {
    const updatedItemsRes = await clientOrDb.query(`
      UPDATE liquidacion_items li
      SET activo = FALSE,
          estado_item = 'vendida',
          fecha_salida = CURRENT_TIMESTAMP
      FROM liquidaciones liq
      WHERE li.liquidacion_id = liq.id
        AND li.laptop_id = $1
        AND li.activo = TRUE
        AND liq.estado = 'activa'
      RETURNING li.liquidacion_id, liq.modalidad;
    `, [laptopId]);

    for (const row of updatedItemsRes.rows) {
      if (row.modalidad === 'hasta_vender') {
        const remRes = await clientOrDb.query(`
          SELECT COUNT(*)::int as remaining
          FROM liquidacion_items li
          JOIN laptops l ON li.laptop_id = l.id
          WHERE li.liquidacion_id = $1
            AND li.activo = TRUE
            AND l.estado IN ('disponible', 'reservada');
        `, [row.liquidacion_id]);

        if (remRes.rows[0].remaining === 0) {
          await clientOrDb.query(`
            UPDATE liquidaciones
            SET estado = 'completada',
                fecha_fin_real = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1 AND estado = 'activa';
          `, [row.liquidacion_id]);
        }
      }
    }
  }
}

module.exports = LiquidationService;

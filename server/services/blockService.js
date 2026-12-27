const db = require('../db');

/**
 * Servicio de Bloques de Compra y Seguimiento por Distribuidor.
 * Permite agrupar laptops ya ingresadas en bloques o envíos (ej. 5 o 10 unidades),
 * identificar qué distribuidor las envió (ej. "jose laptops") y monitorear
 * en tiempo real cuántas unidades se han vendido y cuáles siguen en stock.
 */
class BlockService {
  static getPeruToday(date = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  }

  /**
   * Genera el siguiente código correlativo BLQ-0001, BLQ-0002, etc.
   */
  static async generateBlockCode(clientOrDb = db) {
    const res = await clientOrDb.query(`
      SELECT COALESCE(MAX(SUBSTRING(codigo FROM '[0-9]+')::bigint), 0) + 1 AS next_num
      FROM bloques_compra;
    `);
    const nextNum = parseInt(res.rows[0]?.next_num || 1, 10);
    return `BLQ-${String(nextNum).padStart(4, '0')}`;
  }

  /**
   * Lista todos los bloques de compra con el detalle vivo de sus laptops y ventas asociadas
   */
  static async listBlocks() {
    const blocksRes = await db.query(`
      SELECT
        b.id,
        b.codigo,
        b.nombre,
        b.distribuidor,
        TO_CHAR(b.fecha_llegada, 'YYYY-MM-DD') AS fecha_llegada,
        b.notas,
        b.creado_por,
        u_c.nombre AS creado_por_nombre,
        b.created_at,
        b.updated_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', l.id,
                'numero_serie', l.numero_serie,
                'marca', l.marca,
                'modelo', l.modelo,
                'condicion', l.condicion,
                'procesador', l.procesador,
                'ram', l.ram,
                'almacenamiento', l.almacenamiento,
                'pantalla', l.pantalla,
                'estado', l.estado,
                'foto_portada', l.foto_portada,
                'costo_adquisicion', l.costo_adquisicion,
                'gastos_adquisicion', l.gastos_adquisicion,
                'precio_minimo', l.precio_minimo,
                'precio_sugerido', l.precio_sugerido,
                'responsable_nombre', u_resp.nombre,
                'venta_id', sale.id,
                'codigo_venta', sale.codigo_venta,
                'fecha_venta', sale.fecha_venta,
                'precio_venta_final', sale.precio_venta_final,
                'venta_estado', sale.estado,
                'vendedor_nombre', sale.vendedor_nombre
              ) ORDER BY
                CASE l.estado WHEN 'disponible' THEN 0 WHEN 'reservada' THEN 1 ELSE 2 END,
                l.id ASC
            )
            FROM laptops l
            LEFT JOIN usuarios u_resp ON l.responsable_id = u_resp.id
            LEFT JOIN LATERAL (
              SELECT
                v.id,
                v.codigo_venta,
                TO_CHAR(v.fecha_venta, 'YYYY-MM-DD') AS fecha_venta,
                v.precio_venta_final,
                v.estado,
                u_ven.nombre AS vendedor_nombre
              FROM ventas v
              LEFT JOIN usuarios u_ven ON v.vendedor_id = u_ven.id
              WHERE v.laptop_id = l.id
                AND v.estado IN ('pagada', 'entregada')
              ORDER BY v.id DESC
              LIMIT 1
            ) sale ON TRUE
            WHERE l.bloque_id = b.id
          ),
          '[]'::json
        ) AS unidades
      FROM bloques_compra b
      LEFT JOIN usuarios u_c ON b.creado_por = u_c.id
      ORDER BY b.fecha_llegada DESC, b.id DESC;
    `);

    const unassignedRes = await db.query(`
      SELECT COUNT(*)::int AS total_sin_bloque
      FROM laptops
      WHERE bloque_id IS NULL;
    `);

    const distRes = await db.query(`
      SELECT DISTINCT TRIM(distribuidor) AS distribuidor
      FROM bloques_compra
      WHERE TRIM(distribuidor) <> ''
      ORDER BY distribuidor ASC;
    `);

    const blocks = blocksRes.rows.map((b) => {
      const unidades = Array.isArray(b.unidades) ? b.unidades : [];
      const totalUnidades = unidades.length;
      const vendidasCount = unidades.filter((u) => u.estado === 'vendida' || Boolean(u.venta_id)).length;
      const reservadasCount = unidades.filter((u) => u.estado === 'reservada').length;
      const disponiblesCount = unidades.filter((u) => u.estado === 'disponible').length;
      const porcentajeVendido = totalUnidades > 0 ? Math.round((vendidasCount / totalUnidades) * 100) : 0;

      const inversionTotal = Math.round(
        unidades.reduce(
          (acc, u) => acc + parseFloat(u.costo_adquisicion || 0) + parseFloat(u.gastos_adquisicion || 0),
          0
        ) * 100
      ) / 100;

      const totalRecaudado = Math.round(
        unidades.reduce((acc, u) => acc + (u.venta_id ? parseFloat(u.precio_venta_final || 0) : 0), 0) * 100
      ) / 100;

      let estadoBloque = 'vacio';
      if (totalUnidades > 0) {
        if (vendidasCount === totalUnidades) estadoBloque = 'vendido_completo';
        else if (vendidasCount > 0) estadoBloque = 'en_venta';
        else estadoBloque = 'en_stock';
      }

      return {
        ...b,
        unidades,
        total_unidades: totalUnidades,
        disponibles_count: disponiblesCount,
        reservadas_count: reservadasCount,
        vendidas_count: vendidasCount,
        porcentaje_vendido: porcentajeVendido,
        inversion_total: inversionTotal,
        total_recaudado: totalRecaudado,
        estado_bloque: estadoBloque
      };
    });

    return {
      blocks,
      unassignedCount: parseInt(unassignedRes.rows[0]?.total_sin_bloque || 0, 10),
      distribuidores: distRes.rows.map((r) => r.distribuidor)
    };
  }

  /**
   * Lista todas las laptops ingresadas para seleccionar y agrupar en un bloque
   */
  static async getAssignableLaptops() {
    const res = await db.query(`
      SELECT
        l.id,
        l.marca,
        l.modelo,
        l.numero_serie,
        l.condicion,
        l.procesador,
        l.ram,
        l.almacenamiento,
        l.pantalla,
        l.estado,
        l.foto_portada,
        l.costo_adquisicion,
        l.gastos_adquisicion,
        l.precio_minimo,
        l.precio_sugerido,
        l.bloque_id,
        b.codigo AS bloque_codigo,
        b.nombre AS bloque_nombre,
        b.distribuidor AS bloque_distribuidor,
        TO_CHAR(l.created_at, 'YYYY-MM-DD') AS fecha_ingreso
      FROM laptops l
      LEFT JOIN bloques_compra b ON l.bloque_id = b.id
      ORDER BY l.id DESC;
    `);
    return res.rows;
  }

  /**
   * Crea un nuevo bloque de compra y agrupa las laptops seleccionadas
   */
  static async createBlock(data, currentUser) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const distribuidor = String(data.distribuidor || '').trim();
      if (!distribuidor) {
        throw new Error('Debes indicar el nombre del distribuidor (ej. "jose laptops").');
      }

      const fechaLlegada = data.fecha_llegada && /^\d{4}-\d{2}-\d{2}$/.test(data.fecha_llegada)
        ? data.fecha_llegada
        : this.getPeruToday();

      const uniqueLaptopIds = Array.from(
        new Set((Array.isArray(data.laptop_ids) ? data.laptop_ids : []).map((id) => parseInt(id, 10)).filter((id) => !isNaN(id)))
      );

      if (uniqueLaptopIds.length === 0) {
        throw new Error('Selecciona al menos una laptop ingresada para crear el bloque.');
      }

      const reasignarExistentes = Boolean(data.reasignar_existentes);

      const laptopsRes = await client.query(`
        SELECT l.id, l.marca, l.modelo, l.numero_serie, l.bloque_id,
               b.codigo AS bloque_codigo, b.nombre AS bloque_nombre
        FROM laptops l
        LEFT JOIN bloques_compra b ON l.bloque_id = b.id
        WHERE l.id = ANY($1::int[])
        FOR UPDATE OF l;
      `, [uniqueLaptopIds]);

      if (laptopsRes.rows.length !== uniqueLaptopIds.length) {
        throw new Error('Una o más laptops seleccionadas no existen en el inventario.');
      }

      if (!reasignarExistentes) {
        const yaAsignadas = laptopsRes.rows.filter((r) => r.bloque_id !== null);
        if (yaAsignadas.length > 0) {
          const detalle = yaAsignadas
            .slice(0, 3)
            .map((r) => `${r.numero_serie} (en ${r.bloque_codigo || r.bloque_nombre})`)
            .join(', ');
          throw new Error(
            `Hay unidades que ya pertenecen a otro bloque: ${detalle}. Desmárcalas o activa "Permitir mover desde otro bloque".`
          );
        }
      }

      const codigo = await this.generateBlockCode(client);
      const nombre = String(data.nombre || '').trim() || `Envío ${distribuidor} (${uniqueLaptopIds.length} uds.)`;
      const notas = data.notas ? String(data.notas).trim() : null;

      const insertRes = await client.query(`
        INSERT INTO bloques_compra (codigo, nombre, distribuidor, fecha_llegada, notas, creado_por)
        VALUES ($1, $2, $3, $4::date, $5, $6)
        RETURNING *, TO_CHAR(fecha_llegada, 'YYYY-MM-DD') AS fecha_llegada;
      `, [codigo, nombre, distribuidor, fechaLlegada, notas, currentUser?.id || null]);

      const block = insertRes.rows[0];

      await client.query(`
        UPDATE laptops
        SET bloque_id = $1,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ANY($2::int[]);
      `, [block.id, uniqueLaptopIds]);

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'CREAR_BLOQUE_COMPRA', 'bloques_compra', $2, $3);
      `, [
        currentUser?.id || null,
        block.id,
        JSON.stringify({
          codigo: block.codigo,
          nombre: block.nombre,
          distribuidor: block.distribuidor,
          cantidad_laptops: uniqueLaptopIds.length,
          series: laptopsRes.rows.map((r) => r.numero_serie)
        })
      ]);

      await client.query('COMMIT');
      return {
        success: true,
        block,
        assignedCount: uniqueLaptopIds.length
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Actualiza los datos descriptivos del bloque (nombre, distribuidor, fecha, notas)
   */
  static async updateBlock(blockId, data, currentUser) {
    const distribuidor = String(data.distribuidor || '').trim();
    const nombre = String(data.nombre || '').trim();
    if (!distribuidor || !nombre) {
      throw new Error('El nombre del bloque y el distribuidor son obligatorios.');
    }

    const fechaLlegada = data.fecha_llegada && /^\d{4}-\d{2}-\d{2}$/.test(data.fecha_llegada)
      ? data.fecha_llegada
      : null;
    const notas = data.notas !== undefined ? (data.notas ? String(data.notas).trim() : null) : undefined;

    const updRes = await db.query(`
      UPDATE bloques_compra
      SET nombre = $1,
          distribuidor = $2,
          fecha_llegada = COALESCE($3::date, fecha_llegada),
          notas = CASE WHEN $4::boolean THEN $5 ELSE notas END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $6
      RETURNING *, TO_CHAR(fecha_llegada, 'YYYY-MM-DD') AS fecha_llegada;
    `, [nombre, distribuidor, fechaLlegada, notas !== undefined, notas ?? null, blockId]);

    if (updRes.rows.length === 0) {
      throw new Error('Bloque no encontrado.');
    }

    await db.query(`
      INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
      VALUES ($1, 'EDITAR_BLOQUE_COMPRA', 'bloques_compra', $2, $3);
    `, [
      currentUser?.id || null,
      blockId,
      JSON.stringify({ nombre, distribuidor, fecha_llegada: fechaLlegada })
    ]);

    return {
      success: true,
      block: updRes.rows[0]
    };
  }

  /**
   * Agrega laptops ya ingresadas a un bloque existente
   */
  static async addLaptopsToBlock(blockId, laptopIds = [], reasignarExistentes = false, currentUser = null) {
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const blockRes = await client.query('SELECT * FROM bloques_compra WHERE id = $1 FOR UPDATE;', [blockId]);
      if (blockRes.rows.length === 0) {
        throw new Error('Bloque no encontrado.');
      }
      const block = blockRes.rows[0];

      const uniqueLaptopIds = Array.from(
        new Set((Array.isArray(laptopIds) ? laptopIds : []).map((id) => parseInt(id, 10)).filter((id) => !isNaN(id)))
      );
      if (uniqueLaptopIds.length === 0) {
        throw new Error('Selecciona al menos una laptop para agregar al bloque.');
      }

      const laptopsRes = await client.query(`
        SELECT l.id, l.numero_serie, l.bloque_id, b.codigo AS bloque_codigo, b.nombre AS bloque_nombre
        FROM laptops l
        LEFT JOIN bloques_compra b ON l.bloque_id = b.id
        WHERE l.id = ANY($1::int[])
        FOR UPDATE OF l;
      `, [uniqueLaptopIds]);

      if (laptopsRes.rows.length !== uniqueLaptopIds.length) {
        throw new Error('Una o más laptops seleccionadas no existen.');
      }

      if (!reasignarExistentes) {
        const conflict = laptopsRes.rows.filter((r) => r.bloque_id !== null && String(r.bloque_id) !== String(blockId));
        if (conflict.length > 0) {
          const detalle = conflict
            .slice(0, 3)
            .map((r) => `${r.numero_serie} (en ${r.bloque_codigo || r.bloque_nombre})`)
            .join(', ');
          throw new Error(`Algunas laptops ya pertenecen a otro bloque: ${detalle}.`);
        }
      }

      await client.query(`
        UPDATE laptops
        SET bloque_id = $1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ANY($2::int[]);
      `, [blockId, uniqueLaptopIds]);

      await client.query(`
        UPDATE bloques_compra SET updated_at = CURRENT_TIMESTAMP WHERE id = $1;
      `, [blockId]);

      await client.query(`
        INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
        VALUES ($1, 'AGREGAR_LAPTOPS_BLOQUE', 'bloques_compra', $2, $3);
      `, [
        currentUser?.id || null,
        blockId,
        JSON.stringify({
          codigo: block.codigo,
          agregadas: uniqueLaptopIds.length,
          series: laptopsRes.rows.map((r) => r.numero_serie)
        })
      ]);

      await client.query('COMMIT');
      return {
        success: true,
        message: `Se agruparon ${uniqueLaptopIds.length} laptop(s) en ${block.codigo} (${block.distribuidor}).`
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Retira una laptop del bloque sin eliminarla del inventario
   */
  static async removeLaptopFromBlock(blockId, laptopId, currentUser) {
    const res = await db.query(`
      UPDATE laptops
      SET bloque_id = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND bloque_id = $2
      RETURNING id, numero_serie;
    `, [laptopId, blockId]);

    if (res.rows.length === 0) {
      throw new Error('La laptop no pertenece a este bloque.');
    }

    await db.query('UPDATE bloques_compra SET updated_at = CURRENT_TIMESTAMP WHERE id = $1;', [blockId]);

    await db.query(`
      INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
      VALUES ($1, 'QUITAR_LAPTOP_BLOQUE', 'bloques_compra', $2, $3);
    `, [
      currentUser?.id || null,
      blockId,
      JSON.stringify({ laptop_id: parseInt(laptopId, 10), numero_serie: res.rows[0].numero_serie })
    ]);

    return {
      success: true,
      message: `Unidad ${res.rows[0].numero_serie} desagrupada del bloque.`
    };
  }

  /**
   * Elimina el bloque y libera sus laptops (sin borrar equipos ni ventas)
   */
  static async deleteBlock(blockId, currentUser) {
    const res = await db.query(`
      DELETE FROM bloques_compra
      WHERE id = $1
      RETURNING id, codigo, nombre, distribuidor;
    `, [blockId]);

    if (res.rows.length === 0) {
      throw new Error('Bloque no encontrado.');
    }

    await db.query(`
      INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalles_json)
      VALUES ($1, 'ELIMINAR_BLOQUE_COMPRA', 'bloques_compra', $2, $3);
    `, [
      currentUser?.id || null,
      blockId,
      JSON.stringify(res.rows[0])
    ]);

    return {
      success: true,
      message: `Bloque "${res.rows[0].nombre}" eliminado. Sus laptops siguen intactas en el inventario.`
    };
  }
}

module.exports = BlockService;

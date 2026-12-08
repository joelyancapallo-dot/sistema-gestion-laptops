const express = require('express');
const router = express.Router();
const db = require('../db');
const LiquidationService = require('../services/liquidationService');

/**
 * Formatea una fila pública garantizando que NUNCA se expongan datos confidenciales
 * (precio_minimo, costos, custodia, vendedores, comisiones, notas o IDs internos de campaña).
 */
function sanitizePublicLaptop(row) {
  const precioHabitual = parseFloat(row.precio_sugerido || 0);
  const precioOfertaRaw = row.precio_oferta !== null && row.precio_oferta !== undefined
    ? parseFloat(row.precio_oferta)
    : null;
  const enOferta = Boolean(row.en_oferta) && precioOfertaRaw !== null && precioOfertaRaw < precioHabitual;
  const precioVigente = enOferta ? precioOfertaRaw : precioHabitual;

  return {
    id: row.id,
    marca: row.marca,
    modelo: row.modelo,
    condicion: row.condicion,
    procesador: row.procesador,
    ram: row.ram,
    almacenamiento: row.almacenamiento,
    pantalla: row.pantalla,
    precio_sugerido: precioHabitual,
    precio_vigente: precioVigente,
    precio_oferta: enOferta ? precioOfertaRaw : null,
    en_oferta: enOferta,
    estado: row.estado,
    foto_portada: row.foto_portada,
    imagenes: Array.isArray(row.imagenes) ? row.imagenes : [],
    created_at: row.created_at
  };
}

/**
 * Endpoint Público: Listado de Laptops Disponibles para Clientes
 * Seguridad: Solo devuelve campos estrictamente comerciales y públicos.
 * NUNCA devuelve precio_minimo, costos, responsables, comisiones ni datos internos.
 */
router.get('/catalog', async (req, res) => {
  try {
    await LiquidationService.syncStates(db);
    const peruToday = LiquidationService.getPeruToday();
    const { marca, condicion, search } = req.query;

    let query = `
      SELECT 
        l.id,
        l.marca,
        l.modelo,
        l.condicion,
        l.procesador,
        l.ram,
        l.almacenamiento,
        l.pantalla,
        l.precio_sugerido,
        l.estado,
        l.foto_portada,
        l.created_at,
        (active_liq.precio_liquidacion IS NOT NULL) AS en_oferta,
        active_liq.precio_liquidacion AS precio_oferta,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', li.id,
                'url', li.url,
                'es_portada', li.es_portada,
                'orden', li.orden
              ) ORDER BY li.es_portada DESC, li.orden ASC, li.id ASC
            )
            FROM laptop_imagenes li
            WHERE li.laptop_id = l.id
          ),
          '[]'::json
        ) AS imagenes
      FROM laptops l
      LEFT JOIN LATERAL (
        SELECT ROUND((l.costo_adquisicion + 50.00)::numeric, 2) AS precio_liquidacion
        FROM liquidacion_items li
        JOIN liquidaciones liq ON li.liquidacion_id = liq.id
        WHERE li.laptop_id = l.id
          AND li.activo = TRUE
          AND liq.estado = 'activa'
          AND l.costo_adquisicion IS NOT NULL
          AND $1::date >= liq.fecha_inicio
          AND (
            liq.modalidad = 'hasta_vender'
            OR (liq.modalidad = 'por_fechas' AND liq.fecha_fin IS NOT NULL AND $1::date <= liq.fecha_fin)
          )
          AND (l.costo_adquisicion + 50.00) < l.precio_sugerido
        ORDER BY liq.id DESC
        LIMIT 1
      ) active_liq ON TRUE
      WHERE l.estado IN ('disponible', 'reservada')
        AND COALESCE(l.publicado, TRUE) = TRUE
    `;

    const params = [peruToday];

    if (marca && marca.trim()) {
      params.push(marca.trim());
      query += ` AND LOWER(l.marca) = LOWER($${params.length})`;
    }

    if (condicion && (condicion === 'nueva' || condicion === 'seminueva')) {
      params.push(condicion);
      query += ` AND l.condicion = $${params.length}`;
    }

    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      query += ` AND (
        LOWER(l.marca) LIKE $${params.length} OR
        LOWER(l.modelo) LIKE $${params.length} OR
        LOWER(COALESCE(l.procesador, '')) LIKE $${params.length} OR
        LOWER(COALESCE(l.ram, '')) LIKE $${params.length} OR
        LOWER(COALESCE(l.almacenamiento, '')) LIKE $${params.length}
      )`;
    }

    query += ` ORDER BY l.id DESC;`;

    const result = await db.query(query, params);
    const sanitizedLaptops = result.rows.map(sanitizePublicLaptop);

    res.json({
      success: true,
      total: sanitizedLaptops.length,
      laptops: sanitizedLaptops
    });
  } catch (err) {
    console.error('Error al consultar catálogo público:', err);
    res.status(500).json({ error: 'Error al consultar catálogo de laptops.' });
  }
});

/**
 * Endpoint Público: Detalle individual de una laptop para visualización o compartir
 */
router.get('/catalog/:id', async (req, res) => {
  try {
    await LiquidationService.syncStates(db);
    const peruToday = LiquidationService.getPeruToday();
    const { id } = req.params;

    const result = await db.query(`
      SELECT 
        l.id,
        l.marca,
        l.modelo,
        l.condicion,
        l.procesador,
        l.ram,
        l.almacenamiento,
        l.pantalla,
        l.precio_sugerido,
        l.estado,
        l.foto_portada,
        l.created_at,
        (active_liq.precio_liquidacion IS NOT NULL) AS en_oferta,
        active_liq.precio_liquidacion AS precio_oferta,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', li.id,
                'url', li.url,
                'es_portada', li.es_portada,
                'orden', li.orden
              ) ORDER BY li.es_portada DESC, li.orden ASC, li.id ASC
            )
            FROM laptop_imagenes li
            WHERE li.laptop_id = l.id
          ),
          '[]'::json
        ) AS imagenes
      FROM laptops l
      LEFT JOIN LATERAL (
        SELECT ROUND((l.costo_adquisicion + 50.00)::numeric, 2) AS precio_liquidacion
        FROM liquidacion_items li
        JOIN liquidaciones liq ON li.liquidacion_id = liq.id
        WHERE li.laptop_id = l.id
          AND li.activo = TRUE
          AND liq.estado = 'activa'
          AND l.costo_adquisicion IS NOT NULL
          AND $2::date >= liq.fecha_inicio
          AND (
            liq.modalidad = 'hasta_vender'
            OR (liq.modalidad = 'por_fechas' AND liq.fecha_fin IS NOT NULL AND $2::date <= liq.fecha_fin)
          )
          AND (l.costo_adquisicion + 50.00) < l.precio_sugerido
        ORDER BY liq.id DESC
        LIMIT 1
      ) active_liq ON TRUE
      WHERE l.id = $1
        AND l.estado IN ('disponible', 'reservada')
        AND COALESCE(l.publicado, TRUE) = TRUE
      LIMIT 1;
    `, [id, peruToday]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Equipo no disponible en el catálogo público.' });
    }

    res.json({
      success: true,
      laptop: sanitizePublicLaptop(result.rows[0])
    });
  } catch (err) {
    console.error('Error obteniendo detalle de laptop pública:', err);
    res.status(500).json({ error: 'Error al consultar equipo.' });
  }
});

module.exports = router;

require('dotenv').config();
const { pool } = require('./db');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

// Asegurar que la base de datos exista antes de conectar el pool principal
async function ensureDatabaseExists() {
  const targetDb = process.env.DB_NAME || 'tienda_laptops';
  const defaultClient = new Client({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: 'postgres' // Base de datos por defecto siempre presente en PostgreSQL
  });

  try {
    await defaultClient.connect();
    const res = await defaultClient.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [targetDb]
    );
    if (res.rowCount === 0) {
      console.log(`[DB] Base de datos "${targetDb}" no encontrada. Creándola automáticamente...`);
      await defaultClient.query(`CREATE DATABASE "${targetDb}"`);
      console.log(`[DB] ¡Base de datos "${targetDb}" creada con éxito!`);
    }
  } catch (err) {
    console.error('[DB] Aviso en verificación de base de datos:', err.message);
  } finally {
    try {
      await defaultClient.end();
    } catch (_) {}
  }
}

async function initDb() {
  await ensureDatabaseExists();
  const client = await pool.connect();
  try {
    console.log('[DB] Iniciando creación de esquema PostgreSQL...');
    await client.query('BEGIN');

    // 1. Tabla de Usuarios
    await client.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(120) NOT NULL,
        email VARCHAR(120) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        rol VARCHAR(20) NOT NULL CHECK (rol IN ('admin', 'vendedor')),
        telefono VARCHAR(30),
        activo BOOLEAN DEFAULT TRUE,
        meta_mensual_unidades INT DEFAULT 25,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2. Tabla de Laptops (Inventario y Catálogo)
    await client.query(`
      CREATE TABLE IF NOT EXISTS laptops (
        id SERIAL PRIMARY KEY,
        marca VARCHAR(60) NOT NULL,
        modelo VARCHAR(120) NOT NULL,
        numero_serie VARCHAR(100) UNIQUE NOT NULL,
        condicion VARCHAR(20) NOT NULL CHECK (condicion IN ('nueva', 'seminueva')),
        procesador VARCHAR(80),
        ram VARCHAR(30),
        almacenamiento VARCHAR(50),
        pantalla VARCHAR(30),
        costo_adquisicion NUMERIC(10, 2) NOT NULL,
        gastos_adquisicion NUMERIC(10, 2) DEFAULT 0.00,
        precio_minimo NUMERIC(10, 2) NOT NULL,
        precio_sugerido NUMERIC(10, 2) NOT NULL,
        estado VARCHAR(20) DEFAULT 'disponible' CHECK (estado IN ('disponible', 'vendida', 'reservada')),
        responsable_id INT REFERENCES usuarios(id),
        fecha_asignacion_responsable TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        foto_portada VARCHAR(500),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2.1. Asegurar columna foto_portada y tabla de fotografías
    await client.query(`
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS foto_portada VARCHAR(500);
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS publicado BOOLEAN DEFAULT TRUE;
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS descripcion_publica TEXT;
      
      CREATE TABLE IF NOT EXISTS laptop_imagenes (
        id SERIAL PRIMARY KEY,
        laptop_id INT REFERENCES laptops(id) ON DELETE CASCADE,
        url VARCHAR(500) NOT NULL,
        nombre_archivo VARCHAR(255) NOT NULL,
        es_portada BOOLEAN DEFAULT FALSE,
        orden INT DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 3. Tabla de Reglas de Comisión Retroactiva
    await client.query(`
      CREATE TABLE IF NOT EXISTS reglas_comision (
        id SERIAL PRIMARY KEY,
        nombre_escala VARCHAR(100) NOT NULL,
        rango_min INT NOT NULL,
        rango_max INT NOT NULL,
        monto_por_unidad NUMERIC(10, 2) NOT NULL,
        es_retroactivo BOOLEAN DEFAULT FALSE,
        orden INT DEFAULT 1,
        activo BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 4. Tabla de Ventas
    await client.query(`
      CREATE TABLE IF NOT EXISTS ventas (
        id SERIAL PRIMARY KEY,
        codigo_venta VARCHAR(40) UNIQUE NOT NULL,
        fecha_venta DATE NOT NULL DEFAULT CURRENT_DATE,
        vendedor_id INT NOT NULL REFERENCES usuarios(id),
        laptop_id INT NOT NULL REFERENCES laptops(id),
        responsable_laptop_id INT REFERENCES usuarios(id),
        costo_adquisicion_hist NUMERIC(10, 2) NOT NULL,
        gastos_adquisicion_hist NUMERIC(10, 2) NOT NULL,
        precio_minimo_hist NUMERIC(10, 2) NOT NULL,
        precio_venta_final NUMERIC(10, 2) NOT NULL,
        diferencia_vendedor NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        comision_volumen NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        ganancia_base_negocio NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        ganancia_neta_negocio NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        metodo_pago VARCHAR(40) NOT NULL DEFAULT 'efectivo' CHECK (metodo_pago IN ('efectivo', 'yape_plin', 'transferencia', 'tarjeta_credito', 'tarjeta_debito')),
        estado VARCHAR(25) NOT NULL DEFAULT 'pagada' CHECK (estado IN ('pendiente', 'pagada', 'entregada', 'anulada', 'devuelta')),
        es_excepcion_precio BOOLEAN DEFAULT FALSE,
        motivo_excepcion TEXT,
        autorizado_por INT REFERENCES usuarios(id),
        notas TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 5. Tabla de Cierres de Periodo Mensual (Liquidaciones Congeladas)
    await client.query(`
      CREATE TABLE IF NOT EXISTS periodos_cierre (
        id SERIAL PRIMARY KEY,
        mes_anio VARCHAR(7) UNIQUE NOT NULL, -- Ej: '2026-11'
        fecha_cierre TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        total_laptops INT NOT NULL,
        total_ventas NUMERIC(12, 2) NOT NULL,
        total_comisiones NUMERIC(12, 2) NOT NULL,
        total_diferencias NUMERIC(12, 2) NOT NULL,
        ganancia_neta NUMERIC(12, 2) NOT NULL,
        gastos_operativos NUMERIC(12, 2) DEFAULT 0.00,
        reglas_snapshot_json JSONB NOT NULL,
        liquidaciones_vendedores_json JSONB NOT NULL,
        cerrado_por INT REFERENCES usuarios(id),
        estado VARCHAR(20) DEFAULT 'cerrado'
      );
    `);

    // 6. Tabla de Gastos Operativos del Negocio (Control de Rentabilidad Real)
    await client.query(`
      CREATE TABLE IF NOT EXISTS gastos_operativos (
        id SERIAL PRIMARY KEY,
        fecha DATE NOT NULL DEFAULT CURRENT_DATE,
        concepto VARCHAR(150) NOT NULL,
        categoria VARCHAR(60) NOT NULL, -- 'alquiler', 'servicios', 'publicidad', 'mantenimiento', 'otros'
        monto NUMERIC(10, 2) NOT NULL,
        registrado_por INT REFERENCES usuarios(id),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 7. Tabla de Auditoría
    await client.query(`
      CREATE TABLE IF NOT EXISTS auditoria (
        id SERIAL PRIMARY KEY,
        usuario_id INT REFERENCES usuarios(id),
        accion VARCHAR(60) NOT NULL,
        entidad VARCHAR(50) NOT NULL,
        entidad_id INT,
        detalles_json JSONB,
        ip VARCHAR(45),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 8. Tabla de Configuración del Sistema (Periodo Comercial Activo)
    await client.query(`
      CREATE TABLE IF NOT EXISTS sistema_config (
        clave VARCHAR(60) PRIMARY KEY,
        valor TEXT NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 9. Tabla de Liquidaciones Manuales por Lote o Equipo
    await client.query(`
      CREATE TABLE IF NOT EXISTS liquidaciones (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        modalidad VARCHAR(30) NOT NULL CHECK (modalidad IN ('por_fechas', 'hasta_vender')),
        fecha_inicio DATE NOT NULL,
        fecha_fin DATE,
        estado VARCHAR(20) NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'completada', 'finalizada')),
        creado_por INT REFERENCES usuarios(id),
        finalizada_por INT REFERENCES usuarios(id),
        fecha_fin_real TIMESTAMP WITH TIME ZONE,
        notas TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 10. Unidades específicas incluidas en cada liquidación (por ID / Número de Serie)
    await client.query(`
      CREATE TABLE IF NOT EXISTS liquidacion_items (
        id SERIAL PRIMARY KEY,
        liquidacion_id INT NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
        laptop_id INT NOT NULL REFERENCES laptops(id) ON DELETE CASCADE,
        precio_minimo_snapshot NUMERIC(10, 2) NOT NULL,
        precio_habitual_snapshot NUMERIC(10, 2) NOT NULL,
        precio_liquidacion NUMERIC(10, 2) NOT NULL,
        estado_item VARCHAR(20) NOT NULL DEFAULT 'activa' CHECK (estado_item IN ('activa', 'vendida', 'retirada', 'finalizada')),
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_salida TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(liquidacion_id, laptop_id)
      );

      CREATE INDEX IF NOT EXISTS idx_liquidaciones_estado ON liquidaciones(estado, modalidad, fecha_inicio, fecha_fin);
      CREATE INDEX IF NOT EXISTS idx_liq_items_laptop ON liquidacion_items(laptop_id, activo);
    `);

    // Índices para alto rendimiento
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha_venta);
      CREATE INDEX IF NOT EXISTS idx_ventas_vendedor ON ventas(vendedor_id);
      CREATE INDEX IF NOT EXISTS idx_ventas_estado ON ventas(estado);
      CREATE INDEX IF NOT EXISTS idx_laptops_estado ON laptops(estado);
      CREATE INDEX IF NOT EXISTS idx_laptops_serie ON laptops(numero_serie);
    `);

    // Migraciones automáticas: Responsabilidad y custodia física de laptops
    await client.query(`
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS responsable_id INT REFERENCES usuarios(id);
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS fecha_asignacion_responsable TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE ventas ADD COLUMN IF NOT EXISTS responsable_laptop_id INT REFERENCES usuarios(id);

      CREATE INDEX IF NOT EXISTS idx_laptops_responsable ON laptops(responsable_id);
      CREATE INDEX IF NOT EXISTS idx_ventas_responsable ON ventas(responsable_laptop_id);

      -- Migraciones para sistema de Reserva temporal (24h)
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS reservado_por INT REFERENCES usuarios(id);
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS fecha_reserva TIMESTAMP WITH TIME ZONE;
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS reserva_expira_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS cliente_reserva VARCHAR(150);

      CREATE INDEX IF NOT EXISTS idx_laptops_reservado_por ON laptops(reservado_por);
      CREATE INDEX IF NOT EXISTS idx_laptops_reserva_expira ON laptops(reserva_expira_at);

      -- Migraciones para Control Manual de Periodo (Prórroga) y Congelamiento Contable Inmutable
      ALTER TABLE ventas ADD COLUMN IF NOT EXISTS periodo_contable VARCHAR(25);
      ALTER TABLE ventas ALTER COLUMN periodo_contable TYPE VARCHAR(25);
      UPDATE ventas SET periodo_contable = TO_CHAR(fecha_venta, 'YYYY-MM') WHERE periodo_contable IS NULL;
      CREATE INDEX IF NOT EXISTS idx_ventas_periodo ON ventas(periodo_contable);

      ALTER TABLE gastos_operativos ADD COLUMN IF NOT EXISTS periodo_contable VARCHAR(25);
      ALTER TABLE gastos_operativos ALTER COLUMN periodo_contable TYPE VARCHAR(25);
      UPDATE gastos_operativos SET periodo_contable = TO_CHAR(fecha, 'YYYY-MM') WHERE periodo_contable IS NULL;
      CREATE INDEX IF NOT EXISTS idx_gastos_periodo ON gastos_operativos(periodo_contable);

      ALTER TABLE periodos_cierre ALTER COLUMN mes_anio TYPE VARCHAR(25);
      ALTER TABLE periodos_cierre ADD COLUMN IF NOT EXISTS notas TEXT;
      ALTER TABLE periodos_cierre ADD COLUMN IF NOT EXISTS resumen_json JSONB;
      ALTER TABLE periodos_cierre ADD COLUMN IF NOT EXISTS top_productos_json JSONB;
      ALTER TABLE periodos_cierre ADD COLUMN IF NOT EXISTS cerrado_por_nombre VARCHAR(120);

      -- 11. Bloques de Compra por Distribuidor (lotes de envío de 5, 10 o más laptops)
      CREATE TABLE IF NOT EXISTS bloques_compra (
        id SERIAL PRIMARY KEY,
        codigo VARCHAR(40) UNIQUE NOT NULL,
        nombre VARCHAR(150) NOT NULL,
        distribuidor VARCHAR(150) NOT NULL,
        fecha_llegada DATE NOT NULL DEFAULT CURRENT_DATE,
        notas TEXT,
        creado_por INT REFERENCES usuarios(id),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS bloque_id INT REFERENCES bloques_compra(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_laptops_bloque ON laptops(bloque_id);
      CREATE INDEX IF NOT EXISTS idx_bloques_distribuidor ON bloques_compra(distribuidor);

      -- 12. Validación de ventas en dos pasos (Vendedor solicita -> Administrador confirma)
      ALTER TABLE ventas ADD COLUMN IF NOT EXISTS confirmado_por INT REFERENCES usuarios(id);
      ALTER TABLE ventas ADD COLUMN IF NOT EXISTS fecha_confirmacion TIMESTAMP WITH TIME ZONE;

      -- 13. Control de visibilidad de inventario (Solo Administrador vs Visible para Vendedores)
      ALTER TABLE laptops ADD COLUMN IF NOT EXISTS visible_vendedores BOOLEAN DEFAULT TRUE;
      CREATE INDEX IF NOT EXISTS idx_laptops_visible_vendedores ON laptops(visible_vendedores);
    `);

    // Inicializar periodo_activo si no existe aún en sistema_config
    const cfgRes = await client.query("SELECT valor FROM sistema_config WHERE clave = 'periodo_activo' LIMIT 1;");
    if (cfgRes.rows.length === 0) {
      const closedRes = await client.query('SELECT mes_anio FROM periodos_cierre ORDER BY mes_anio DESC;');
      const closedSet = new Set(closedRes.rows.map(r => r.mes_anio));
      const openSalesRes = await client.query(`
        SELECT DISTINCT COALESCE(periodo_contable, TO_CHAR(fecha_venta, 'YYYY-MM')) as mes
        FROM ventas
        ORDER BY mes ASC;
      `);
      const firstOpenSale = openSalesRes.rows.find(r => r.mes && !closedSet.has(r.mes));

      let initialPeriod;
      if (firstOpenSale) {
        initialPeriod = firstOpenSale.mes;
      } else if (closedRes.rows.length > 0) {
        const [yStr, mStr] = closedRes.rows[0].mes_anio.split('-');
        let y = parseInt(yStr, 10);
        let m = parseInt(mStr, 10) + 1;
        if (m > 12) { m = 1; y += 1; }
        initialPeriod = `${y}-${String(m).padStart(2, '0')}`;
      } else {
        const now = new Date();
        initialPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      }

      await client.query(
        "INSERT INTO sistema_config (clave, valor) VALUES ('periodo_activo', $1) ON CONFLICT (clave) DO NOTHING;",
        [initialPeriod]
      );
      console.log(`[DB] Periodo comercial activo inicializado en: ${initialPeriod}`);
    }

    // Secuencia para números de serie automáticos y correlativos (SN-00001, SN-00002, etc.)
    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS laptops_sn_seq;
    `);
    await client.query(`
      DO $$
      DECLARE
        max_val bigint;
        seq_val bigint;
        seq_called boolean;
      BEGIN
        SELECT COALESCE(MAX(SUBSTRING(numero_serie FROM '[0-9]+')::bigint), 0) INTO max_val FROM laptops;
        SELECT last_value, is_called INTO seq_val, seq_called FROM laptops_sn_seq;
        IF max_val > 0 THEN
          IF seq_val < max_val OR NOT seq_called THEN
            PERFORM setval('laptops_sn_seq', max_val, true);
          END IF;
        END IF;
      END $$;
    `);

    // Insertar Reglas de Comisión oficiales (si no existen)
    const { rows: reglasExistentes } = await client.query('SELECT COUNT(*) FROM reglas_comision');
    if (parseInt(reglasExistentes[0].count, 10) === 0) {
      console.log('[DB] Insertando reglas de comisiones retroactivas oficiales...');
      await client.query(`
        INSERT INTO reglas_comision (nombre_escala, rango_min, rango_max, monto_por_unidad, es_retroactivo, orden, activo)
        VALUES 
          ('Escala Base (1 a 20 laptops)', 1, 20, 25.00, FALSE, 1, TRUE),
          ('Escala Alta (21 a más laptops - Retroactiva)', 21, 9999, 50.00, TRUE, 2, TRUE);
      `);
    }

    // Insertar Usuario Administrador inicial (si no existe)
    const { rows: adminExistente } = await client.query("SELECT COUNT(*) FROM usuarios WHERE rol = 'admin'");
    if (parseInt(adminExistente[0].count, 10) === 0) {
      console.log('[DB] Creando usuario Propietario / Administrador inicial...');
      const passAdmin = await bcrypt.hash('admin123', 10);
      await client.query(`
        INSERT INTO usuarios (nombre, email, password_hash, rol, telefono, meta_mensual_unidades)
        VALUES ('Propietario / Administrador', 'admin@tiendalaptops.pe', $1, 'admin', '987654321', 50);
      `, [passAdmin]);
    }

    await client.query('COMMIT');
    console.log('[DB] ¡Inicialización de PostgreSQL completada con éxito!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[DB Error en inicialización]:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  initDb().then(() => {
    console.log('[DB] Proceso terminado.');
    process.exit(0);
  }).catch((err) => {
    console.error('[DB] Falló la inicialización:', err);
    process.exit(1);
  });
}

module.exports = { initDb };

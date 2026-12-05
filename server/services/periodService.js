const db = require('../db');

/**
 * Gestión del Periodo Comercial Activo y Congelamiento Contable Inmutable.
 * El fin de mes NO es automático por calendario: permanece abierto (incluyendo prórrogas)
 * hasta que el Administrador presione "Cerrar Periodo".
 */
class PeriodService {
  /**
   * Retorna el mes calendario local actual en formato YYYY-MM (ej: '2026-12')
   */
  static getCurrentCalendarMonth() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  /**
   * Calcula el siguiente mes calendario a partir de YYYY-MM (ej: '2026-12' -> '2027-01')
   */
  static getNextMonth(monthYear) {
    if (!monthYear || !/^\d{4}-\d{2}$/.test(monthYear)) {
      return this.getCurrentCalendarMonth();
    }
    const [yStr, mStr] = monthYear.split('-');
    let year = parseInt(yStr, 10);
    let month = parseInt(mStr, 10) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    return `${year}-${String(month).padStart(2, '0')}`;
  }

  /**
   * Obtiene el periodo comercial actualmente abierto en el sistema
   */
  static async getActivePeriod(clientOrDb = db) {
    try {
      const res = await clientOrDb.query(
        "SELECT valor FROM sistema_config WHERE clave = 'periodo_activo' LIMIT 1;"
      );
      if (res.rows.length > 0 && /^\d{4}-\d{2}$/.test(res.rows[0].valor)) {
        return res.rows[0].valor;
      }
    } catch (_) {
      // Fallback seguro si aún se está inicializando
    }

    // Si no está configurado, inferir el periodo abierto más antiguo con ventas no cerradas o el siguiente al último cierre
    const closedRes = await clientOrDb.query('SELECT mes_anio FROM periodos_cierre ORDER BY mes_anio DESC;');
    const closedSet = new Set(closedRes.rows.map(r => r.mes_anio));

    const openSalesRes = await clientOrDb.query(`
      SELECT DISTINCT COALESCE(periodo_contable, TO_CHAR(fecha_venta, 'YYYY-MM')) as mes
      FROM ventas
      ORDER BY mes ASC;
    `);
    const firstOpenSaleMonth = openSalesRes.rows.find(r => r.mes && !closedSet.has(r.mes));
    if (firstOpenSaleMonth) {
      return firstOpenSaleMonth.mes;
    }

    if (closedRes.rows.length > 0) {
      let candidate = this.getNextMonth(closedRes.rows[0].mes_anio);
      while (closedSet.has(candidate)) {
        candidate = this.getNextMonth(candidate);
      }
      return candidate;
    }

    return this.getCurrentCalendarMonth();
  }

  /**
   * Actualiza el periodo activo en la base de datos
   */
  static async setActivePeriod(nextPeriod, clientOrDb = db) {
    if (!nextPeriod || !/^\d{4}-\d{2}$/.test(nextPeriod)) {
      throw new Error('Formato de periodo inválido. Debe ser YYYY-MM.');
    }
    await clientOrDb.query(`
      INSERT INTO sistema_config (clave, valor, updated_at)
      VALUES ('periodo_activo', $1, CURRENT_TIMESTAMP)
      ON CONFLICT (clave) DO UPDATE
      SET valor = EXCLUDED.valor, updated_at = CURRENT_TIMESTAMP;
    `, [nextPeriod]);
    return nextPeriod;
  }

  /**
   * Verifica si un periodo específico está cerrado y devuelve su registro inmutable (o null)
   */
  static async getClosedPeriod(monthYear, clientOrDb = db) {
    if (!monthYear) return null;
    const res = await clientOrDb.query(`
      SELECT p.*, COALESCE(p.cerrado_por_nombre, u.nombre) as cerrado_por_nombre
      FROM periodos_cierre p
      LEFT JOIN usuarios u ON p.cerrado_por = u.id
      WHERE p.mes_anio = $1
      LIMIT 1;
    `, [monthYear]);
    return res.rows.length > 0 ? res.rows[0] : null;
  }

  /**
   * Indica booleano si el periodo ya fue cerrado/sellado
   */
  static async isPeriodClosed(monthYear, clientOrDb = db) {
    const closed = await this.getClosedPeriod(monthYear, clientOrDb);
    return Boolean(closed);
  }

  /**
   * Lanza un error bloqueante si el periodo está cerrado e inmutable
   */
  static async assertPeriodOpen(monthYear, actionDesc = 'modificar operaciones', clientOrDb = db) {
    const closed = await this.getClosedPeriod(monthYear, clientOrDb);
    if (closed) {
      throw new Error(
        `El periodo ${monthYear} ya fue cerrado y sellado (congelamiento contable inmutable). No se permite ${actionDesc} en un periodo cerrado.`
      );
    }
  }

  /**
   * Obtiene todos los periodos cerrados ordenados del más reciente al más antiguo
   */
  static async getAllClosedPeriods(clientOrDb = db) {
    const res = await clientOrDb.query(`
      SELECT p.*, COALESCE(p.cerrado_por_nombre, u.nombre) as cerrado_por_nombre
      FROM periodos_cierre p
      LEFT JOIN usuarios u ON p.cerrado_por = u.id
      ORDER BY p.mes_anio DESC;
    `);
    return res.rows;
  }
}

module.exports = PeriodService;

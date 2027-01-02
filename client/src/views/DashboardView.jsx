import React from 'react';
import { 
  Laptop, 
  DollarSign, 
  TrendingUp, 
  Award, 
  Gift, 
  PiggyBank, 
  ArrowUpRight, 
  Users, 
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Tag,
  Wallet
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid 
} from 'recharts';
import { formatCurrency, formatPercent, getMonthName } from '../utils/formatters';

export default function DashboardView({ metrics, pendingSalesCount = 0, onGoToTab }) {
  if (!metrics) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-400">
        Cargando indicadores comerciales en tiempo real...
      </div>
    );
  }

  const {
    monthYear,
    isClosed,
    isProrroga,
    totalLaptops,
    totalVentasSoles,
    gananciaBrutaBaseNegocio,
    totalComisionesAcumuladas,
    totalDiferenciasVendedores,
    totalEntregadoVendedores,
    otrosGastosOperativos,
    gananciaRestanteNegocio,
    topVendedor,
    promedioDiarioVentas,
    metaGlobalLaptops,
    porcentajeCumplimientoMeta,
    evolucionDiaria = [],
    vendorPerformances = [],
    inventarioCapital = null
  } = metrics;

  return (
    <div className="space-y-6">
      
      {/* Encabezado del Dashboard */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Panel de Control Comercial
            </h1>
            {isClosed ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-900 text-emerald-300 border border-slate-700">
                🔒 Sellado (Inmutable)
              </span>
            ) : isProrroga ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                🟠 Abierto en Prórroga
              </span>
            ) : null}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Métricas de ventas, comisiones retroactivas y rentabilidad real de <span className="font-semibold text-blue-600">{getMonthName(monthYear)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onGoToTab('ventas')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5 cursor-pointer"
          >
            <Laptop className="w-4 h-4" />
            <span>Nueva Venta</span>
          </button>
          <button
            onClick={() => onGoToTab('liquidaciones-crear')}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors flex items-center space-x-1.5 cursor-pointer"
          >
            <Tag className="w-4 h-4" />
            <span>Crear liquidación</span>
          </button>
          <button
            onClick={() => onGoToTab('rentabilidad')}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer"
          >
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span>Ver Rentabilidad</span>
          </button>
        </div>
      </div>

      {/* Alerta de Ventas Pendientes de Confirmación (Flujo 2 Pasos) */}
      {pendingSalesCount > 0 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-amber-50/90 to-orange-50/80 border border-amber-300 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div className="p-2 rounded-xl bg-amber-500 text-white shadow-xs shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-amber-950">
                {pendingSalesCount} {pendingSalesCount === 1 ? 'venta pendiente' : 'ventas pendientes'} de confirmación
              </h3>
              <p className="text-xs text-amber-900/90 mt-0.5">
                Tus vendedores han registrado operaciones que esperan tu aprobación para descontar definitivamente el inventario y computar comisiones.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onGoToTab('ventas-pendientes')}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors shrink-0 cursor-pointer"
          >
            Revisar y Confirmar ({pendingSalesCount})
          </button>
        </div>
      )}

      {/* Grid Principal de Tarjetas de Indicadores (KPIs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Laptops Vendidas */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Laptops Vendidas</span>
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <Laptop className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900">{totalLaptops} <span className="text-sm font-semibold text-slate-400">unidades</span></div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
              <span>Meta: {metaGlobalLaptops} uds.</span>
              <span className="font-semibold text-blue-600">{porcentajeCumplimientoMeta}% cumplido</span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
              <div 
                className="bg-blue-600 h-full rounded-full" 
                style={{ width: `${Math.min(100, porcentajeCumplimientoMeta)}%` }} 
              />
            </div>
          </div>
        </div>

        {/* Total Ventas en Soles */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Facturado</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900">{formatCurrency(totalVentasSoles)}</div>
            <div className="mt-1 text-xs text-slate-500">
              Promedio diario: <span className="font-semibold text-slate-700">{promedioDiarioVentas} laptops/día</span>
            </div>
          </div>
        </div>

        {/* Ganancia Base del Negocio */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Ganancia Base</span>
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold text-indigo-950">{formatCurrency(gananciaBrutaBaseNegocio)}</div>
            <div className="mt-1 text-xs text-slate-500">
              Margen base del catálogo antes de incentivos
            </div>
          </div>
        </div>

        {/* Utilidad Neta Restante del Negocio (Real) */}
        <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 rounded-2xl shadow-md shadow-emerald-600/10 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">Ganancia Neta Restante</span>
            <div className="p-2 rounded-xl bg-white/20 text-white">
              <PiggyBank className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-extrabold">{formatCurrency(gananciaRestanteNegocio)}</div>
            <div className="mt-1 text-xs text-emerald-100">
              Utilidad libre para ti tras pagar comisiones y gastos
            </div>
          </div>
        </div>

      </div>

      {/* Bloque Exclusivo Admin: Capital Invertido en Inventario Actual (Desglosado en 3 Indicadores) */}
      {inventarioCapital && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-slate-900 text-emerald-400">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Capital Invertido en Laptops (Inventario Actual)
                </h2>
                <p className="text-xs text-slate-500">
                  Desglose separado entre precio pagado al distribuidor, gastos adicionales y costo total invertido en {inventarioCapital.unidadesEnStock} {inventarioCapital.unidadesEnStock === 1 ? 'laptop' : 'laptops'} en stock.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToTab('catalogo')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors self-start sm:self-auto cursor-pointer"
            >
              Ver Inventario ({inventarioCapital.unidadesEnStock} uds.) →
            </button>
          </div>

          {/* 3 Indicadores Financieros Separados */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* 1. Capital Base (Precio de compra) */}
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
                  1. Capital Base
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">
                  Precio de compra
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-blue-950 mt-2">
                {formatCurrency(inventarioCapital.costoAdquisicionStock)}
              </div>
              <p className="text-[11px] text-blue-900/80 mt-1.5 leading-snug">
                Únicamente dinero pagado al distribuidor por las {inventarioCapital.unidadesEnStock} laptops en stock (sin fletes, envíos ni costos extra).
              </p>
            </div>

            {/* 2. Gastos de Adquisición (Costos extra) */}
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/90 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                  2. Gastos de Adquisición
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                  Costos extra
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-amber-950 mt-2">
                {formatCurrency(inventarioCapital.gastosAdquisicionStock)}
              </div>
              <p className="text-[11px] text-amber-900/85 mt-1.5 leading-snug">
                Suma de gastos adicionales asociados al stock (envíos, logística, embalaje, repuestos o mejoras).
              </p>
            </div>

            {/* 3. Capital Total Invertido (Costo total) */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                  3. Capital Total Invertido
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/15 text-white">
                  Costo total
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black mt-2">
                {formatCurrency(inventarioCapital.capitalInvertidoStock)}
              </div>
              <div className="text-[11px] text-slate-300 mt-1.5 space-y-0.5">
                <div>
                  Capital Base + Gastos ({inventarioCapital.unidadesDisponibles} disp. · {inventarioCapital.unidadesReservadas} reserv.)
                </div>
                {inventarioCapital.unidadesOcultasAdmin > 0 && (
                  <div className="text-violet-300 font-semibold">
                    🔒 {inventarioCapital.unidadesOcultasAdmin} Solo Admin: {formatCurrency(inventarioCapital.capitalSoloAdminStock)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Fila Complementaria: Proyección de Venta e Inversión Histórica */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Valor de Venta del Stock</span>
                <span className="font-extrabold text-sm text-blue-700">{formatCurrency(inventarioCapital.valorMinimoStock)}</span>
                <span className="block text-[10px] text-slate-500">
                  Mínimo · Sugerido: <strong>{formatCurrency(inventarioCapital.valorSugeridoStock)}</strong>
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Ganancia Base en Stock</span>
                <span className="font-extrabold text-sm text-emerald-800">+{formatCurrency(inventarioCapital.gananciaBaseProyectadaStock)}</span>
                <span className="block text-[10px] text-emerald-800/80">
                  Margen estimado sobre costo total
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Inversión Histórica Total ({inventarioCapital.totalUnidadesHistoricas} uds.)</span>
                <span className="font-extrabold text-sm text-slate-900">{formatCurrency(inventarioCapital.inversionHistoricaTotal)}</span>
                <span className="block text-[10px] text-slate-500">
                  Base: {formatCurrency(inventarioCapital.costoAdquisicionHistorico)} + Gastos: {formatCurrency(inventarioCapital.gastosAdquisicionHistorico)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fila Secundaria: Desglose de Pagos a Vendedores & Top Vendedor */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        
        {/* Comisiones Retroactivas Pagadas */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-bold uppercase">
            <Gift className="w-4 h-4 text-purple-600" />
            <span>Comisiones Retroactivas</span>
          </div>
          <div className="text-xl font-bold text-slate-900 mt-2">{formatCurrency(totalComisionesAcumuladas)}</div>
          <p className="text-xs text-slate-500 mt-1">
            Por escala mensual acumulada (S/ 25 o S/ 50 por unidad).
          </p>
        </div>

        {/* Diferencias por Negociación (100% Vendedor) */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-bold uppercase">
            <ArrowUpRight className="w-4 h-4 text-amber-600" />
            <span>Diferencias de Negociación</span>
          </div>
          <div className="text-xl font-bold text-slate-900 mt-2">{formatCurrency(totalDiferenciasVendedores)}</div>
          <p className="text-xs text-slate-500 mt-1">
            100% entregado a vendedores por vender por encima del mínimo.
          </p>
        </div>

        {/* Top Vendedor Destacado */}
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 p-4 rounded-2xl shadow-sm flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-amber-700">
              <Award className="w-4 h-4 text-amber-500" />
              <span>Líder de Ventas (1° Lugar)</span>
            </div>
            {topVendedor ? (
              <div className="mt-2">
                <p className="font-extrabold text-base text-slate-900">{topVendedor.nombre}</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  <span className="font-bold text-amber-800">{topVendedor.unidades} laptops</span> • {formatCurrency(topVendedor.totalVentas)}
                </p>
                <p className="text-[11px] font-semibold text-emerald-700 mt-1">
                  Ganó: {formatCurrency(topVendedor.ingresoTotal)} en incentivos
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-2">Aún no hay ventas registradas este mes.</p>
            )}
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-600 text-2xl font-black">
            👑
          </div>
        </div>

      </div>

      {/* Gráfico de Evolución de Ventas en el Mes */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">Evolución de Ventas por Día</h2>
            <p className="text-xs text-slate-500">Comportamiento diario de laptops vendidas y facturación en soles</p>
          </div>
          <div className="flex items-center space-x-4 text-xs">
            <span className="flex items-center space-x-1.5">
              <span className="w-3 h-3 rounded-full bg-blue-600"></span>
              <span className="text-slate-600 font-medium">Laptops (Unidades)</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
              <span className="text-slate-600 font-medium">Facturación (S/)</span>
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {evolucionDiaria.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={evolucionDiaria} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorVentas" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="dia" tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip 
                  formatter={(val, name) => [
                    name === 'unidades' ? `${val} unidades` : formatCurrency(val), 
                    name === 'unidades' ? 'Laptops' : 'Total Venta'
                  ]}
                  labelFormatter={(dia) => `Día ${dia} de ${getMonthName(monthYear)}`}
                />
                <Area type="monotone" dataKey="unidades" stroke="#2563eb" strokeWidth={2.5} fillOpacity={1} fill="url(#colorVentas)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-full text-xs text-slate-400">
              No hay datos para graficar en este periodo.
            </div>
          )}
        </div>
      </div>

      {/* Resumen de Desempeño por Vendedor */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Rendimiento de Vendedores este Mes</h2>
            <p className="text-xs text-slate-500">Seguimiento de cumplimiento de metas y comisiones generadas</p>
          </div>
          <button
            onClick={() => onGoToTab('ranking')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
          >
            Ver Ranking Completo →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <th className="py-3 px-4">Vendedor</th>
                <th className="py-3 px-4 text-center">Laptops</th>
                <th className="py-3 px-4 text-right">Total Vendido</th>
                <th className="py-3 px-4 text-right">Comisión Vol.</th>
                <th className="py-3 px-4 text-right">Diferencia Neg.</th>
                <th className="py-3 px-4 text-right">Ingreso Extra Vendedor</th>
                <th className="py-3 px-4 text-center">Meta (25 uds)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendorPerformances.length > 0 ? (
                vendorPerformances.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{v.nombre}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-xs ${v.unidades >= 21 ? 'bg-purple-100 text-purple-700' : 'bg-blue-50 text-blue-700'}`}>
                        {v.unidades} uds
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-slate-700">
                      {formatCurrency(v.totalVentas)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-purple-700">
                      {formatCurrency(v.comisiones)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-amber-700">
                      {formatCurrency(v.diferencias)}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-emerald-600 bg-emerald-50/30">
                      {formatCurrency(v.ingresoTotal)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <div className="w-16 bg-slate-200 h-2 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full ${v.cumplimiento >= 100 ? 'bg-emerald-500' : 'bg-blue-600'}`}
                            style={{ width: `${Math.min(100, v.cumplimiento)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600">{v.cumplimiento}%</span>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Aún no hay vendedores registrados en el sistema. Puedes registrarlos en <span className="font-semibold text-blue-600">Gestión de Vendedores</span>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

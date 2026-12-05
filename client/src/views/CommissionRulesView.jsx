import React, { useState, useEffect } from 'react';
import { 
  Percent, Settings, CheckCircle2, AlertTriangle, Lock, Unlock, History, 
  HelpCircle, DollarSign, Calculator, RefreshCw, Plus, Trash2, ArrowRight, Eye, ShieldCheck, Clock
} from 'lucide-react';
import { formatCurrency, formatNumber, formatDateTime, getMonthName, getLocalMonthString } from '../utils/formatters';

export function CommissionRulesView({
  currentMonth,
  activeOpenPeriod,
  isCurrentPeriodClosed,
  closedPeriodRecord,
  onChangeMonth,
  onPeriodClosed,
  currentUser
}) {
  const [rules, setRules] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Simulador de prueba interactivo
  const [testUnits, setTestUnits] = useState(21);
  const [testResult, setTestResult] = useState(null);

  // Formulario para cierre de periodo
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closeNotes, setCloseNotes] = useState('');
  const [closeSummary, setCloseSummary] = useState(null);
  const [resetSameMonth, setResetSameMonth] = useState(true);

  // Detalle inmutable de un periodo histórico cerrado
  const [selectedHistoryPeriod, setSelectedHistoryPeriod] = useState(null);

  const realCalendarMonth = getLocalMonthString();
  const periodIsClosed = Boolean(isCurrentPeriodClosed || periods.some(p => p.mes_anio === currentMonth));
  const isProrroga = !periodIsClosed && currentMonth < realCalendarMonth;

  const fetchData = async () => {
    try {
      setLoading(true);
      const [resRules, resPeriods] = await Promise.all([
        fetch('/api/commissions/rules'),
        fetch('/api/commissions/periods')
      ]);
      const dataRules = await resRules.json();
      const dataPeriods = await resPeriods.json();
      const normalizedRules = (Array.isArray(dataRules) ? dataRules : []).map(r => ({
        ...r,
        monto_comision: r.monto_comision || r.monto_por_unidad,
        rango_max: r.rango_max === 9999 ? null : r.rango_max
      }));
      setRules(normalizedRules);
      setPeriods(Array.isArray(dataPeriods) ? dataPeriods : []);
    } catch (err) {
      console.error('Error cargando reglas:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Calcular simulación local con las reglas actuales
  useEffect(() => {
    if (!rules || rules.length === 0) return;
    
    const count = parseInt(testUnits) || 0;
    if (count <= 0) {
      setTestResult({ commissionTotal: 0, rateApplied: 0, isRetroactive: false });
      return;
    }

    // Ordenar reglas por rango_min asc
    const sorted = [...rules].sort((a, b) => a.rango_min - b.rango_min);
    let matchedTier = sorted[0];
    for (const r of sorted) {
      if (count >= r.rango_min && (r.rango_max === null || count <= r.rango_max)) {
        matchedTier = r;
      }
    }

    if (matchedTier) {
      const isRetro = matchedTier.es_retroactivo;
      let total = 0;
      if (isRetro) {
        total = count * parseFloat(matchedTier.monto_comision);
      } else {
        // En caso de que no fuera retroactivo
        total = count * parseFloat(matchedTier.monto_comision);
      }
      setTestResult({
        commissionTotal: total,
        rateApplied: parseFloat(matchedTier.monto_comision),
        isRetroactive: isRetro,
        tierName: matchedTier.nombre_escala || `Rango ${matchedTier.rango_min} - ${matchedTier.rango_max || 'más'}`
      });
    }
  }, [testUnits, rules]);

  // Manejar edición de tramos en memoria
  const handleRuleChange = (index, field, value) => {
    const updated = [...rules];
    updated[index] = {
      ...updated[index],
      [field]: field === 'es_retroactivo' ? value : (field === 'rango_max' && value === '' ? null : value)
    };
    setRules(updated);
  };

  const handleAddRule = () => {
    const lastRule = rules[rules.length - 1];
    const newMin = lastRule ? (parseInt(lastRule.rango_max) || 21) + 1 : 1;
    setRules([
      ...rules,
      {
        id: `temp_${Date.now()}`,
        nombre_escala: `Escala Especial`,
        rango_min: newMin,
        rango_max: null,
        monto_comision: 60.00,
        es_retroactivo: true,
        descripcion: 'Nuevo tramo configurable'
      }
    ]);
  };

  const handleRemoveRule = (index) => {
    if (rules.length <= 1) {
      alert('Debe existir al menos un tramo de comisiones.');
      return;
    }
    const updated = rules.filter((_, i) => i !== index);
    setRules(updated);
  };

  const handleSaveRules = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const payload = rules.map(r => ({
        ...r,
        rango_min: parseInt(r.rango_min),
        rango_max: r.rango_max ? parseInt(r.rango_max) : null,
        monto_comision: parseFloat(r.monto_comision),
        es_retroactivo: !!r.es_retroactivo
      }));

      const res = await fetch('/api/commissions/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rules: payload,
          usuario_id: currentUser?.id
        })
      });

      const data = await res.json();
      if (res.ok) {
        setFeedback({ type: 'success', message: '¡Escala de comisiones actualizada exitosamente!' });
        fetchData();
      } else {
        setFeedback({ type: 'error', message: data.error || 'Error al guardar reglas' });
      }
    } catch (err) {
      setFeedback({ type: 'error', message: 'Error de conexión con el servidor.' });
    } finally {
      setSaving(false);
    }
  };

  // Cargar resumen completo del periodo antes de cerrar
  const handleOpenCloseModal = async () => {
    if (periodIsClosed) {
      alert(`El periodo ${currentMonth} ya fue cerrado y sellado de forma inmutable.`);
      return;
    }
    try {
      const res = await fetch(`/api/reports/monthly?periodo=${currentMonth}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error obteniendo resumen del periodo');
      setCloseSummary(data);
      setResetSameMonth(currentMonth >= realCalendarMonth);
      setCloseNotes('');
      setShowCloseModal(true);
    } catch (err) {
      alert('Error obteniendo resumen del periodo: ' + err.message);
    }
  };

  const handleConfirmClosePeriod = async () => {
    const confirmMsg = resetSameMonth
      ? `¿Estás 100% seguro de cerrar caja y reiniciar ${getMonthName(currentMonth)} (${currentMonth}) desde cero?\n\n• Las ventas, comisiones y gastos acumulados hasta hoy se congelarán como un corte histórico inmutable.\n• Nadie podrá editar ni borrar esas ventas selladas.\n• ${getMonthName(currentMonth)} volverá a 0 unidades y S/ 0.00 en el Panel Principal, Ranking y Vendedores.`
      : `¿Estás 100% seguro de cerrar definitivamente el periodo ${getMonthName(currentMonth)} (${currentMonth})?\n\n• Se realizará un congelamiento contable inmutable.\n• No se podrán agregar, editar ni eliminar ventas o gastos de este periodo.\n• El sistema avanzará al siguiente mes comercial con las metas reiniciadas en cero.`;

    if (!confirm(confirmMsg)) {
      return;
    }

    setClosing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/commissions/close-period', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthYear: currentMonth,
          periodo: currentMonth,
          reiniciarMismoMes: resetSameMonth,
          usuario_id: currentUser?.id,
          notas: closeNotes || (resetSameMonth
            ? `Cierre de caja y reinicio mensual ejecutado por ${currentUser?.nombre || 'Administrador'}`
            : `Cierre mensual ejecutado por ${currentUser?.nombre || 'Administrador'}`)
        })
      });

      const data = await res.json();
      if (res.ok) {
        setShowCloseModal(false);
        setFeedback({
          type: 'success',
          message: data.message || `¡Periodo ${currentMonth} cerrado y sellado exitosamente!`
        });
        await fetchData();
        if (onPeriodClosed) {
          await onPeriodClosed(data.nextActivePeriod);
        }
      } else {
        alert(data.error || 'Error cerrando periodo');
      }
    } catch (err) {
      alert('Error de conexión al cerrar periodo');
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-2">
            <Percent className="w-3.5 h-3.5" />
            Control Comercial & Cierre Manual de Periodos
          </div>
          <h1 className="text-2xl font-bold text-slate-800">Escalas de Comisiones y Cierre Mensual</h1>
          <p className="text-sm text-slate-500 mt-1">
            El fin de mes lo decides tú manualmente con <strong>«Cerrar Periodo»</strong> (permite otorgar prórrogas y realiza un sellado contable inmutable).
          </p>
        </div>
        <div className="flex items-center gap-3">
          {periodIsClosed ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-sm font-bold">
                <Lock className="w-4 h-4 text-rose-600" />
                Periodo Sellado ({currentMonth})
              </span>
              {activeOpenPeriod && activeOpenPeriod !== currentMonth && onChangeMonth && (
                <button
                  onClick={() => onChangeMonth(activeOpenPeriod)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
                >
                  <Unlock className="w-4 h-4" />
                  Ir al Activo ({activeOpenPeriod})
                </button>
              )}
            </div>
          ) : (
            <button
              onClick={handleOpenCloseModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Cerrar Periodo ({currentMonth})
            </button>
          )}
        </div>
      </div>

      {/* Banner de Estado del Periodo (Prórroga / Abierto / Sellado) */}
      {periodIsClosed ? (
        <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 flex items-start gap-3 text-xs">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-sm block text-white">
              Periodo {getMonthName(currentMonth)} ({currentMonth}) — Congelamiento Contable Inmutable Activo
            </strong>
            <p className="text-slate-300 mt-1 leading-relaxed">
              Este periodo fue sellado definitivamente{closedPeriodRecord?.fecha_cierre ? ` el ${formatDateTime(closedPeriodRecord.fecha_cierre)}` : ''}. Las comisiones liquidadas, diferencias, gastos operativos y reglas aplicadas permanecen congeladas y protegidas ante cualquier edición futura.
            </p>
          </div>
        </div>
      ) : isProrroga ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3 text-xs">
          <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-sm block text-amber-900">
              Periodo {getMonthName(currentMonth)} ({currentMonth}) — Abierto en Prórroga
            </strong>
            <p className="text-amber-800 mt-1 leading-relaxed">
              Aunque la fecha actual corresponde a un nuevo mes calendario, este periodo sigue <strong>ABIERTO</strong> porque aún no se ha presionado «Cerrar Periodo». Todas las ventas y gastos nuevos que registres hoy se acumularán en este periodo para que tus vendedores alcancen sus metas. Cuando termines la prórroga, presiona <strong>Cerrar Periodo ({currentMonth})</strong> para sellarlo e iniciar el nuevo mes.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 text-blue-950 flex items-start gap-3 text-xs">
          <Unlock className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-sm block text-blue-900">
              Periodo {getMonthName(currentMonth)} ({currentMonth}) — Abierto y Vigente
            </strong>
            <p className="text-blue-800 mt-0.5 leading-relaxed">
              El cierre de mes no es automático. Las ventas continuarán sumándose a este periodo (incluso si otorgas días adicionales de prórroga) hasta que presiones <strong>Cerrar Periodo</strong>.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div className={`p-4 rounded-xl flex items-center gap-3 ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertTriangle className="w-5 h-5 text-rose-600" />}
          <span className="text-sm font-medium">{feedback.message}</span>
        </div>
      )}

      {/* Grid: Editor de Reglas vs Simulador Interactivo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Editor de Tramos (2 columnas) */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Settings className="w-5 h-5 text-blue-600" />
                Reglas y Tramos de Comisión Activos
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Modifica los límites y montos sin alterar el código fuente. Aplica a ventas activas del mes.
              </p>
            </div>
            <button
              onClick={handleAddRule}
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Añadir Tramo
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs font-semibold uppercase">
                <tr>
                  <th className="p-3">Nombre Escala</th>
                  <th className="p-3">Rango Mín</th>
                  <th className="p-3">Rango Máx</th>
                  <th className="p-3">Comisión / Und</th>
                  <th className="p-3 text-center">¿Retroactivo?</th>
                  <th className="p-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.map((rule, idx) => (
                  <tr key={rule.id || idx} className="hover:bg-slate-50/75 transition-colors">
                    <td className="p-3">
                      <input
                        type="text"
                        value={rule.nombre_escala || ''}
                        onChange={(e) => handleRuleChange(idx, 'nombre_escala', e.target.value)}
                        className="w-full text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          value={rule.rango_min}
                          onChange={(e) => handleRuleChange(idx, 'rango_min', e.target.value)}
                          className="w-16 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none text-center"
                        />
                        <span className="text-xs text-slate-400">laptops</span>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          placeholder="Sin límite"
                          value={rule.rango_max === null ? '' : rule.rango_max}
                          onChange={(e) => handleRuleChange(idx, 'rango_max', e.target.value)}
                          className="w-16 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none text-center"
                        />
                        <span className="text-xs text-slate-400">laptops</span>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-medium">S/</span>
                        <input
                          type="number"
                          step="1"
                          value={rule.monto_comision}
                          onChange={(e) => handleRuleChange(idx, 'monto_comision', e.target.value)}
                          className="w-24 pl-7 pr-2 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-right"
                        />
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <label className="inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!rule.es_retroactivo}
                          onChange={(e) => handleRuleChange(idx, 'es_retroactivo', e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                        />
                      </label>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => handleRemoveRule(idx)}
                        disabled={rules.length <= 1}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30"
                        title="Eliminar tramo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <HelpCircle className="w-4 h-4 text-amber-500 flex-shrink-0" />
              <span>
                <strong>Importante:</strong> Al marcar <em>Retroactivo</em>, todas las unidades del mes se recalcularán a esa tarifa una vez alcanzado el rango.
              </span>
            </div>
            <button
              onClick={handleSaveRules}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {saving ? 'Guardando...' : 'Guardar Cambios de Escala'}
            </button>
          </div>
        </div>

        {/* Simulador Interactivo de Comisiones (1 columna) */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-850 to-indigo-950 text-white rounded-2xl p-6 shadow-xl border border-slate-800 space-y-5">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-semibold mb-2">
              <Calculator className="w-3.5 h-3.5" />
              Simulador en Tiempo Real
            </div>
            <h2 className="text-lg font-bold">Comprobador de Reglas</h2>
            <p className="text-xs text-slate-400 mt-1">
              Prueba cómo responderá el sistema con cualquier volumen de ventas.
            </p>
          </div>

          <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60 space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium text-slate-300">Laptops Vendidas en el Mes:</label>
              <span className="text-xl font-extrabold text-amber-400">{testUnits} und.</span>
            </div>
            <input
              type="range"
              min="1"
              max="60"
              value={testUnits}
              onChange={(e) => setTestUnits(e.target.value)}
              className="w-full accent-amber-400 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>1 und</span>
              <span className="text-amber-300 font-bold">20 und</span>
              <span className="text-emerald-400 font-bold">21 und (Salto)</span>
              <span>50 und</span>
            </div>
          </div>

          {testResult && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-slate-800/90 border border-slate-700 space-y-2">
                <div className="text-xs text-slate-400">Escala Aplicada:</div>
                <div className="text-sm font-bold text-white">{testResult.tierName}</div>
                <div className="flex justify-between text-xs text-slate-300 pt-1 border-t border-slate-700">
                  <span>Tarifa por unidad:</span>
                  <span className="font-bold text-white">{formatCurrency(testResult.rateApplied)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Modo de cálculo:</span>
                  <span className={`font-semibold ${testResult.isRetroactive ? 'text-emerald-400' : 'text-blue-400'}`}>
                    {testResult.isRetroactive ? 'Retroactivo a todas las und.' : 'Escalonado tradicional'}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/80 to-teal-950/80 border border-emerald-500/40 text-center">
                <div className="text-xs uppercase tracking-wider text-emerald-400 font-bold">
                  Comisión Total a Pagar
                </div>
                <div className="text-3xl font-extrabold text-emerald-300 mt-1">
                  {formatCurrency(testResult.commissionTotal)}
                </div>
                <div className="text-[11px] text-emerald-200/80 mt-1">
                  {testUnits} laptops × {formatCurrency(testResult.rateApplied)} / und
                </div>
              </div>

              {/* Casos emblemáticos del prompt */}
              <div className="text-xs text-slate-400 pt-2 border-t border-slate-800 space-y-1">
                <div className="font-semibold text-slate-300">Hitos del Negocio:</div>
                <div className="flex justify-between text-[11px]">
                  <span>20 laptops (Base S/ 25):</span>
                  <span className="text-slate-200 font-mono">S/ 500</span>
                </div>
                <div className="flex justify-between text-[11px] text-emerald-300 font-bold">
                  <span>21 laptops (Salto S/ 50 Retro):</span>
                  <span className="font-mono">S/ 1,050 (+S/ 550)</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>30 laptops:</span>
                  <span className="text-slate-200 font-mono">S/ 1,500</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Historial de Periodos Cerrados */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              Historial de Periodos Cerrados & Sellos de Liquidación
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Los meses cerrados quedan inmutables. Cambios en la configuración no alteran periodos pasados.
            </p>
          </div>
        </div>

        {periods.length === 0 ? (
          <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <Lock className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-medium">Aún no se han ejecutado cierres formales de periodos.</p>
            <p className="text-xs text-slate-400 mt-1">
              Al finalizar cada mes calendario, haz clic en "Cerrar Periodo" para sellar las liquidaciones.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs font-semibold uppercase">
                <tr>
                  <th className="p-3">Periodo</th>
                  <th className="p-3">Fecha y Responsable de Cierre</th>
                  <th className="p-3 text-right">Laptops</th>
                  <th className="p-3 text-right">Venta Total</th>
                  <th className="p-3 text-right">Comisiones Liq.</th>
                  <th className="p-3 text-right">Diferencias Negoc.</th>
                  <th className="p-3 text-right">Gastos Op.</th>
                  <th className="p-3 text-right">Utilidad Neta</th>
                  <th className="p-3 text-center">Estado</th>
                  <th className="p-3 text-center">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.map((p) => {
                  const periodoCode = p.mes_anio || p.periodo;
                  const totalUnits = p.total_laptops ?? p.total_laptops_vendidas ?? 0;
                  const totalSales = p.total_ventas ?? p.total_ventas_monto ?? 0;
                  const netProfit = p.ganancia_neta ?? p.ganancia_neta_negocio ?? 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/75">
                      <td className="p-3 font-bold text-slate-800">
                        <div>{getMonthName(periodoCode)}</div>
                        <span className="text-[11px] font-mono text-slate-400">{periodoCode}</span>
                      </td>
                      <td className="p-3 text-xs text-slate-500">
                        <div className="font-medium text-slate-700">{formatDateTime(p.fecha_cierre)}</div>
                        <div className="text-[11px] text-slate-400">Por: {p.cerrado_por_nombre || 'Administrador'}</div>
                      </td>
                      <td className="p-3 text-right font-medium text-slate-700">{formatNumber(totalUnits)} und.</td>
                      <td className="p-3 text-right font-bold text-slate-800">{formatCurrency(totalSales)}</td>
                      <td className="p-3 text-right font-semibold text-rose-600">{formatCurrency(p.total_comisiones)}</td>
                      <td className="p-3 text-right font-semibold text-amber-600">{formatCurrency(p.total_diferencias)}</td>
                      <td className="p-3 text-right font-medium text-slate-600">{formatCurrency(p.gastos_operativos)}</td>
                      <td className="p-3 text-right font-bold text-indigo-600">{formatCurrency(netProfit)}</td>
                      <td className="p-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                          <Lock className="w-3 h-3 text-rose-500" />
                          Inmutable
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setSelectedHistoryPeriod(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer"
                          title="Ver liquidación congelada por vendedor y reglas aplicadas"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Ver Acta</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Cierre de Periodo */}
      {showCloseModal && closeSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-100 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base">Cierre y Congelamiento Contable</h3>
                  <p className="text-xs text-slate-400">
                    Periodo a sellar: <strong className="text-slate-700">{getMonthName(currentMonth)} ({currentMonth})</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCloseModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            {/* Resumen financiero del cierre */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Laptops Válidas Vendidas:</span>
                <span className="font-bold text-slate-800">{closeSummary.resumen?.laptopsVendidas || 0} unidades</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Ingreso Total Facturado:</span>
                <span className="font-bold text-slate-800">{formatCurrency(closeSummary.resumen?.totalVentas || 0)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Ganancia Bruta Base del Negocio:</span>
                <span className="font-bold text-slate-800">{formatCurrency(closeSummary.resumen?.gananciaBrutaBase || 0)}</span>
              </div>
              <div className="flex justify-between text-rose-600 font-medium">
                <span>(-) Comisiones por Volumen a Liquidar:</span>
                <span className="font-bold">{formatCurrency(closeSummary.resumen?.comisionesTotal || 0)}</span>
              </div>
              <div className="flex justify-between text-amber-700 font-medium">
                <span>(+) Diferencias por Sobreprecio (100% Vendedores):</span>
                <span className="font-bold">{formatCurrency(closeSummary.resumen?.diferenciasTotal || 0)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>(-) Gastos Operativos del Periodo:</span>
                <span className="font-bold text-slate-800">{formatCurrency(closeSummary.resumen?.gastosOperativos || 0)}</span>
              </div>
              <div className="flex justify-between text-indigo-700 font-bold pt-2 border-t border-slate-200 text-sm">
                <span>(=) Utilidad Neta Real del Negocio:</span>
                <span>{formatCurrency(closeSummary.resumen?.gananciaNeta || 0)}</span>
              </div>
            </div>

            {/* Desglose previo de liquidación por vendedor */}
            {Array.isArray(closeSummary.porVendedor) && closeSummary.porVendedor.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 text-[11px] font-bold uppercase text-slate-600">
                  Liquidación Final por Vendedor a Congelar
                </div>
                <div className="max-h-40 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-2">Vendedor</th>
                        <th className="p-2 text-center">Unds.</th>
                        <th className="p-2 text-right">Comisión</th>
                        <th className="p-2 text-right">Diferencias</th>
                        <th className="p-2 text-right">Total a Pagar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {closeSummary.porVendedor.map((v) => (
                        <tr key={v.vendedor_id}>
                          <td className="p-2 font-semibold text-slate-800">{v.vendedor_nombre}</td>
                          <td className="p-2 text-center font-bold">{v.laptops_vendidas}</td>
                          <td className="p-2 text-right text-purple-700 font-semibold">{formatCurrency(v.comisiones)}</td>
                          <td className="p-2 text-right text-amber-700">{formatCurrency(v.diferencias)}</td>
                          <td className="p-2 text-right font-bold text-emerald-700">{formatCurrency(v.ingreso_total_vendedor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Modalidad de cierre */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                ¿Qué deseas hacer al sellar estas ventas?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setResetSameMonth(true)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    resetSameMonth
                      ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                    <span>Cerrar caja y reiniciar este mes</span>
                    {resetSameMonth && <CheckCircle2 className="w-4 h-4 text-blue-600 flex-shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Congela lo vendido hasta hoy en el historial como un corte de caja y reinicia <strong>{getMonthName(currentMonth)}</strong> en <strong>0</strong>.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setResetSameMonth(false)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    !resetSameMonth
                      ? 'border-rose-600 bg-rose-50/80 ring-2 ring-rose-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="font-bold text-slate-800 flex items-center justify-between gap-2">
                    <span>Cerrar mes y pasar al siguiente</span>
                    {!resetSameMonth && <CheckCircle2 className="w-4 h-4 text-rose-600 flex-shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Cierra <strong>{getMonthName(currentMonth)}</strong> de forma definitiva y avanza el periodo activo al mes siguiente.
                  </p>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notas u Observaciones del Cierre (Opcional):
              </label>
              <textarea
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Ejemplo: Se otorgaron 2 días de prórroga. Comisiones liquidadas y pagadas el 02/12."
                rows="2"
                className="w-full text-xs text-slate-800 bg-white border border-slate-200 rounded-xl p-3 focus:ring-2 focus:ring-rose-500 outline-none"
              />
            </div>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-start gap-2 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>
                {resetSameMonth ? (
                  <>
                    Esta acción es <strong>irreversible e inmutable</strong>: sella las ventas, gastos y comisiones actuales de <strong>{currentMonth}</strong> como corte de caja y deja <strong>{getMonthName(currentMonth)}</strong> reiniciado en cero.
                  </>
                ) : (
                  <>
                    Esta acción es <strong>irreversible e inmutable</strong>: sella las ventas, gastos y comisiones de <strong>{currentMonth}</strong> para que nadie pueda alterarlos y da inicio al siguiente periodo comercial.
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-xl text-sm font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmClosePeriod}
                disabled={closing}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold shadow-md transition-colors disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                {closing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                {closing ? 'Sellando periodo...' : 'Confirmar y Sellar Periodo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Acta Inmutable de Periodo Cerrado */}
      {selectedHistoryPeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-slate-900 text-emerald-400 rounded-xl">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Acta Oficial de Cierre — {getMonthName(selectedHistoryPeriod.mes_anio)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sellado el {formatDateTime(selectedHistoryPeriod.fecha_cierre)} por {selectedHistoryPeriod.cerrado_por_nombre || 'Administrador'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedHistoryPeriod(null)}
                className="text-slate-400 hover:text-slate-700 text-xl font-bold px-2"
              >
                &times;
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-400 block">Laptops</span>
                <strong className="text-base text-slate-900">{selectedHistoryPeriod.total_laptops} und.</strong>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-400 block">Ventas Totales</span>
                <strong className="text-base text-slate-900">{formatCurrency(selectedHistoryPeriod.total_ventas)}</strong>
              </div>
              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200">
                <span className="text-rose-500 block">Comisiones + Gastos</span>
                <strong className="text-base text-rose-700">
                  {formatCurrency(parseFloat(selectedHistoryPeriod.total_comisiones || 0) + parseFloat(selectedHistoryPeriod.gastos_operativos || 0))}
                </strong>
              </div>
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <span className="text-emerald-600 block">Utilidad Neta Final</span>
                <strong className="text-base text-emerald-700">{formatCurrency(selectedHistoryPeriod.ganancia_neta)}</strong>
              </div>
            </div>

            {selectedHistoryPeriod.notas && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-amber-900">
                <strong>Observaciones del cierre:</strong> {selectedHistoryPeriod.notas}
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">
                Liquidación Congelada por Vendedor
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Vendedor</th>
                      <th className="p-2.5 text-center">Laptops</th>
                      <th className="p-2.5 text-right">Tarifa Aplicada</th>
                      <th className="p-2.5 text-right">Comisión Vol.</th>
                      <th className="p-2.5 text-right">Diferencias</th>
                      <th className="p-2.5 text-right">Total Liquidado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedHistoryPeriod.liquidaciones_vendedores_json || []).map((v, idx) => (
                      <tr key={v.vendedorId || idx}>
                        <td className="p-2.5 font-bold text-slate-800">{v.nombre}</td>
                        <td className="p-2.5 text-center font-semibold">{v.laptopsVendidas}</td>
                        <td className="p-2.5 text-right text-slate-600">{formatCurrency(v.tarifaAplicada)}/u</td>
                        <td className="p-2.5 text-right text-purple-700 font-semibold">{formatCurrency(v.comisionLiquidada)}</td>
                        <td className="p-2.5 text-right text-amber-700">{formatCurrency(v.diferenciasNegociacion)}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-700">{formatCurrency(v.totalLiquidado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">
                Reglas de Comisión Congeladas en ese Periodo
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {(selectedHistoryPeriod.reglas_snapshot_json || []).map((r, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-800 block">{r.nombre_escala}</span>
                      <span className="text-[11px] text-slate-500">
                        {r.rango_min} a {r.rango_max >= 9999 ? 'más' : r.rango_max} uds {r.es_retroactivo ? '(Retroactivo)' : ''}
                      </span>
                    </div>
                    <span className="font-bold text-blue-700">{formatCurrency(r.monto_por_unidad)}/u</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                onClick={() => setSelectedHistoryPeriod(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
              >
                Cerrar Acta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

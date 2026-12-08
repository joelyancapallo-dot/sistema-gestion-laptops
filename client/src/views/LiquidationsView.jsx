import React, { useState, useEffect, useMemo } from 'react';
import {
  Tag,
  Plus,
  Calendar,
  Infinity as InfinityIcon,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Trash2,
  Lock,
  Clock,
  RefreshCw,
  Flame,
  Laptop,
  X,
  Check
} from 'lucide-react';
import { formatCurrency, formatDate, formatDateTime } from '../utils/formatters';

function getPeruTodayString() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

export default function LiquidationsView({
  currentUser,
  onRefresh,
  initialOpenModal = false,
  onResetOpenModal
}) {
  const [liquidations, setLiquidations] = useState([]);
  const [eligibleLaptops, setEligibleLaptops] = useState([]);
  const [peruToday, setPeruToday] = useState(getPeruTodayString());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Modal de creación
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [formData, setFormData] = useState({
    nombre: '',
    modalidad: 'hasta_vender',
    fecha_inicio: getPeruTodayString(),
    fecha_fin: getPeruTodayString(),
    notas: ''
  });
  const [selectedLaptopIds, setSelectedLaptopIds] = useState([]);

  const fetchLiquidations = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/liquidations');
      if (res.ok) {
        const data = await res.json();
        setLiquidations(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error cargando liquidaciones:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchEligible = async () => {
    try {
      const res = await fetch('/api/liquidations/eligible');
      if (res.ok) {
        const data = await res.json();
        if (data.peruToday) setPeruToday(data.peruToday);
        setEligibleLaptops(Array.isArray(data.laptops) ? data.laptops : []);
      }
    } catch (err) {
      console.error('Error cargando laptops elegibles:', err);
    }
  };

  const loadAll = async () => {
    await Promise.all([fetchLiquidations(), fetchEligible()]);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreateModal = async () => {
    await fetchEligible();
    const today = getPeruTodayString();
    setFormData({
      nombre: '',
      modalidad: 'hasta_vender',
      fecha_inicio: today,
      fecha_fin: today,
      notas: ''
    });
    setSelectedLaptopIds([]);
    setModalSearch('');
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (initialOpenModal) {
      openCreateModal();
      if (onResetOpenModal) onResetOpenModal();
    }
  }, [initialOpenModal, onResetOpenModal]);

  const filteredEligible = useMemo(() => {
    if (!modalSearch.trim()) return eligibleLaptops;
    const term = modalSearch.toLowerCase();
    return eligibleLaptops.filter(l =>
      l.numero_serie?.toLowerCase().includes(term) ||
      l.marca?.toLowerCase().includes(term) ||
      l.modelo?.toLowerCase().includes(term) ||
      l.procesador?.toLowerCase().includes(term)
    );
  }, [eligibleLaptops, modalSearch]);

  const toggleLaptopSelection = (laptop) => {
    if (!laptop.disponible_para_liquidar) return;
    setSelectedLaptopIds(prev =>
      prev.includes(laptop.id)
        ? prev.filter(id => id !== laptop.id)
        : [...prev, laptop.id]
    );
  };

  const selectAllVisibleEligible = () => {
    const visibleIds = filteredEligible
      .filter(l => l.disponible_para_liquidar)
      .map(l => l.id);
    setSelectedLaptopIds(prev => Array.from(new Set([...prev, ...visibleIds])));
  };

  const clearSelection = () => {
    setSelectedLaptopIds([]);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (selectedLaptopIds.length === 0) {
      alert('Selecciona al menos una laptop elegible para crear la liquidación.');
      return;
    }
    if (formData.modalidad === 'por_fechas' && (!formData.fecha_fin || formData.fecha_fin < formData.fecha_inicio)) {
      alert('En la modalidad "Por fechas", la fecha de fin es obligatoria y no puede ser anterior al inicio.');
      return;
    }

    try {
      setSubmitting(true);
      setFeedback(null);
      const res = await fetch('/api/liquidations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: formData.nombre,
          modalidad: formData.modalidad,
          fecha_inicio: formData.fecha_inicio,
          fecha_fin: formData.modalidad === 'por_fechas' ? formData.fecha_fin : null,
          laptop_ids: selectedLaptopIds,
          notas: formData.notas
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo crear la liquidación.');
      }

      setIsModalOpen(false);
      setFeedback({
        type: 'success',
        text: `Liquidación "${data.liquidacion.nombre}" creada con ${data.itemsCount} equipo(s).`
      });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveUnit = async (liquidationId, laptop) => {
    if (!confirm(`¿Retirar la laptop ${laptop.marca} ${laptop.modelo} (${laptop.numero_serie}) de esta liquidación?\n\nRecuperará inmediatamente su precio habitual (S/ ${parseFloat(laptop.precio_habitual || 0).toFixed(2)}) en el catálogo público.`)) {
      return;
    }

    try {
      setActionBusyId(`item-${liquidationId}-${laptop.laptop_id}`);
      const res = await fetch(`/api/liquidations/${liquidationId}/items/${laptop.laptop_id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo retirar la unidad.');

      setFeedback({ type: 'success', text: data.message });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleFinalizeCampaign = async (liq) => {
    if (!confirm(`¿Finalizar toda la campaña "${liq.nombre}"?\n\nTodos los equipos que sigan disponibles volverán a mostrarse con su precio habitual y la etiqueta «Precio».`)) {
      return;
    }

    try {
      setActionBusyId(`liq-${liq.id}`);
      const res = await fetch(`/api/liquidations/${liq.id}/finalize`, {
        method: 'POST'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al finalizar campaña.');

      setFeedback({ type: 'success', text: data.message });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setActionBusyId(null);
    }
  };

  const activeCampaigns = liquidations.filter(l => l.estado === 'activa');
  const historyCampaigns = liquidations.filter(l => l.estado !== 'activa');

  return (
    <div className="space-y-6">
      {/* Header del Módulo */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200 mb-2">
            <Flame className="w-3.5 h-3.5" />
            Remate de Stock Sobrante • Hora Perú ({peruToday})
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Liquidaciones Manuales por Lote o Equipo
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Selecciona unidades específicas por número de serie. El precio de liquidación se calcula en servidor (Costo de adquisición + S/ 50.00, sin incluir gastos adicionales) sin alterar tu inventario ni exponer costos al cliente.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold shadow-md shadow-rose-600/20 transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Crear liquidación</span>
        </button>
      </div>

      {feedback && (
        <div className={`p-4 rounded-2xl flex items-center gap-2.5 text-xs font-bold border ${
          feedback.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Campañas Activas / Programadas */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
            <Tag className="w-4 h-4 text-rose-600" />
            <span>Campañas Activas ({activeCampaigns.length})</span>
          </h2>
          <button
            onClick={loadAll}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
            Cargando campañas de liquidación...
          </div>
        ) : activeCampaigns.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
            <Tag className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-600">No hay liquidaciones activas en este momento.</p>
            <p className="text-xs text-slate-400">
              Pulsa «Crear liquidación» para rematar equipos sobrantes seleccionados por número de serie.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {activeCampaigns.map(liq => (
              <div key={liq.id} className="bg-white rounded-2xl border border-rose-200/80 shadow-sm overflow-hidden">
                <div className="p-5 bg-gradient-to-r from-rose-50/70 to-amber-50/40 border-b border-rose-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-black text-base text-slate-900">{liq.nombre}</h3>
                      {liq.isLiveNow ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-600 text-white">
                          En Vivo Ahora
                        </span>
                      ) : liq.isScheduled ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-500 text-white">
                          Programada (Inicia {formatDate(liq.fecha_inicio)})
                        </span>
                      ) : null}
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-slate-200 inline-flex items-center gap-1">
                        {liq.modalidad === 'por_fechas' ? (
                          <>
                            <Calendar className="w-3 h-3 text-blue-600" />
                            <span>Por fechas: {formatDate(liq.fecha_inicio)} al {formatDate(liq.fecha_fin)}</span>
                          </>
                        ) : (
                          <>
                            <InfinityIcon className="w-3 h-3 text-purple-600" />
                            <span>Hasta vender cada equipo (Desde {formatDate(liq.fecha_inicio)})</span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      <strong>{liq.active_items_count}</strong> en oferta actualmente · <strong>{liq.sold_items_count}</strong> vendidas · <strong>{liq.total_items}</strong> seleccionadas originalmente
                    </p>
                  </div>

                  <button
                    onClick={() => handleFinalizeCampaign(liq)}
                    disabled={actionBusyId === `liq-${liq.id}`}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <span>Finalizar toda la campaña</span>
                  </button>
                </div>

                {/* Tabla de unidades en la campaña */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">N° Serie</th>
                        <th className="py-2.5 px-4">Laptop & Specs</th>
                        <th className="py-2.5 px-4 text-right">Precio Habitual</th>
                        <th className="py-2.5 px-4 text-right">Costo Adquisición</th>
                        <th className="py-2.5 px-4 text-right text-rose-700">Precio Liquidación (Costo + S/ 50)</th>
                        <th className="py-2.5 px-4 text-center">Estado</th>
                        <th className="py-2.5 px-4 text-right">Control</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {liq.items.map(item => {
                        const isItemActive = item.activo && ['disponible', 'reservada'].includes(item.estado_laptop);
                        const isSold = item.estado_item === 'vendida' || item.estado_laptop === 'vendida';
                        const faltaCosto = Boolean(item.falta_costo_adquisicion) || item.costo_adquisicion === null || item.costo_adquisicion === undefined;
                        return (
                          <tr key={item.id} className={!isItemActive ? 'bg-slate-50/70 opacity-65' : 'hover:bg-slate-50'}>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-800">{item.numero_serie}</td>
                            <td className="py-2.5 px-4">
                              <div className="font-bold text-slate-900">{item.marca} {item.modelo}</div>
                              <div className="text-[11px] text-slate-500">
                                {item.procesador || '-'} · {item.ram || '-'} · {item.almacenamiento || '-'}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-500 line-through">
                              {formatCurrency(item.precio_habitual)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-600 font-medium">
                              {faltaCosto ? (
                                <span className="text-amber-700 font-bold">Falta costo</span>
                              ) : (
                                formatCurrency(item.costo_adquisicion)
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right font-black text-rose-600 text-sm">
                              {item.precio_liquidacion !== null && item.precio_liquidacion !== undefined
                                ? formatCurrency(item.precio_liquidacion)
                                : <span className="text-amber-700 text-xs font-bold">Pendiente</span>}
                              {faltaCosto ? (
                                <span className="block text-[10px] text-amber-700 font-semibold">
                                  Falta costo de adquisición (corrígelo en Catálogo)
                                </span>
                              ) : !item.elegible && (
                                <span className="block text-[10px] text-amber-600 font-semibold">
                                  No publicada (no menor al habitual)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              {isSold ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                                  Vendida
                                </span>
                              ) : isItemActive ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 uppercase">
                                  En Oferta
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600 uppercase">
                                  {item.estado_item}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              {isItemActive ? (
                                <button
                                  onClick={() => handleRemoveUnit(liq.id, item)}
                                  disabled={actionBusyId === `item-${liq.id}-${item.laptop_id}`}
                                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] transition-colors cursor-pointer"
                                  title="Retirar solo esta unidad y devolverle su precio habitual"
                                >
                                  Retirar unidad
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Historial de Liquidaciones Completadas / Finalizadas */}
      {historyCampaigns.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h2 className="text-sm font-extrabold text-slate-800">
              Historial de Liquidaciones Anteriores ({historyCampaigns.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Campaña</th>
                  <th className="py-3 px-4">Modalidad</th>
                  <th className="py-3 px-4">Vigencia</th>
                  <th className="py-3 px-4 text-center">Equipos</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4">Cierre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyCampaigns.map(liq => (
                  <tr key={liq.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-slate-900">{liq.nombre}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {liq.modalidad === 'por_fechas' ? 'Por fechas' : 'Hasta vender cada equipo'}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {formatDate(liq.fecha_inicio)}{liq.fecha_fin ? ` al ${formatDate(liq.fecha_fin)}` : ' (Sin fin)'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="font-bold text-emerald-700">{liq.sold_items_count} vendidas</span>
                      <span className="text-slate-400"> / {liq.total_items}</span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        liq.estado === 'completada'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}>
                        {liq.estado}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {liq.fecha_fin_real ? formatDateTime(liq.fecha_fin_real) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL CREAR LIQUIDACIÓN */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            {/* Header Modal */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-100 text-rose-600 rounded-xl">
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-base text-slate-900">Crear liquidación</h2>
                  <p className="text-xs text-slate-500">
                    Marca las unidades sobrantes por número de serie. El precio de oferta se calculará automáticamente en el servidor (Costo de adquisición + S/ 50.00, sin incluir gastos adicionales).
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Nombre y Modalidad */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="font-bold text-slate-700 block mb-1">Nombre de la campaña (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej: Remate Lote Noviembre para hacer espacio"
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-none font-medium"
                  />
                </div>

                {/* Modalidad 1: Por fechas */}
                <label className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                  formData.modalidad === 'por_fechas'
                    ? 'border-rose-500 bg-rose-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="radio"
                    name="modalidad"
                    value="por_fechas"
                    checked={formData.modalidad === 'por_fechas'}
                    onChange={() => setFormData({ ...formData, modalidad: 'por_fechas' })}
                    className="mt-1 accent-rose-600"
                  />
                  <div>
                    <span className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-rose-600" />
                      Por fechas
                    </span>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Eliges fecha de inicio y fin (hora de Perú, America/Lima). Al terminar, las disponibles recuperan su precio habitual.
                    </p>
                  </div>
                </label>

                {/* Modalidad 2: Hasta vender cada equipo */}
                <label className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex items-start gap-2.5 ${
                  formData.modalidad === 'hasta_vender'
                    ? 'border-rose-500 bg-rose-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="radio"
                    name="modalidad"
                    value="hasta_vender"
                    checked={formData.modalidad === 'hasta_vender'}
                    onChange={() => setFormData({ ...formData, modalidad: 'hasta_vender' })}
                    className="mt-1 accent-rose-600"
                  />
                  <div>
                    <span className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                      <InfinityIcon className="w-4 h-4 text-purple-600" />
                      Hasta vender cada equipo
                    </span>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Sin fecha de fin. Al venderse una unidad sale de oferta; las demás siguen rematándose hasta venderse todas o retirarlas.
                    </p>
                  </div>
                </label>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Fecha de inicio (Hora Perú) *</label>
                  <input
                    type="date"
                    required
                    value={formData.fecha_inicio}
                    onChange={(e) => setFormData({ ...formData, fecha_inicio: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  />
                </div>

                {formData.modalidad === 'por_fechas' && (
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Fecha de fin (Hora Perú) *</label>
                    <input
                      type="date"
                      required
                      min={formData.fecha_inicio}
                      value={formData.fecha_fin}
                      onChange={(e) => setFormData({ ...formData, fecha_fin: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                    />
                  </div>
                )}
              </div>

              {/* Selección de Unidades por Número de Serie */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Buscar por N° de serie, marca, modelo..."
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={selectAllVisibleEligible}
                      className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg transition-colors"
                    >
                      Marcar elegibles
                    </button>
                    {selectedLaptopIds.length > 0 && (
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg transition-colors"
                      >
                        Limpiar ({selectedLaptopIds.length})
                      </button>
                    )}
                  </div>
                </div>

                {eligibleLaptops.some(l => l.falta_costo_adquisicion) && (
                  <div className="p-3 bg-amber-50 border-b border-amber-200 flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Unidades sin costo de adquisición:</strong>{' '}
                      {eligibleLaptops
                        .filter(l => l.falta_costo_adquisicion)
                        .map(l => `${l.numero_serie} (${l.marca} ${l.modelo})`)
                        .join(', ')}
                      . Registra su costo en <strong>Catálogo de laptops → Editar</strong> antes de publicarlas en liquidación.
                    </div>
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {filteredEligible.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      No hay equipos disponibles que coincidan con la búsqueda.
                    </div>
                  ) : (
                    filteredEligible.map(l => {
                      const isChecked = selectedLaptopIds.includes(l.id);
                      const disabled = !l.disponible_para_liquidar;
                      const faltaCosto = Boolean(l.falta_costo_adquisicion);
                      return (
                        <label
                          key={l.id}
                          className={`flex items-center justify-between p-3 gap-3 transition-colors ${
                            disabled
                              ? 'bg-slate-50 opacity-70 cursor-not-allowed'
                              : isChecked
                                ? 'bg-rose-50/70 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={disabled}
                              onChange={() => toggleLaptopSelection(l)}
                              className="w-4 h-4 rounded accent-rose-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-extrabold text-[11px] bg-slate-900 text-white px-2 py-0.5 rounded">
                                  {l.numero_serie}
                                </span>
                                <span className="font-bold text-slate-900 truncate">
                                  {l.marca} {l.modelo}
                                </span>
                                <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  {l.condicion}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                {l.procesador || '-'} · {l.ram || '-'} · {l.almacenamiento || '-'}
                              </div>
                              {l.liquidacion_activa_nombre && (
                                <span className="inline-block text-[10px] font-bold text-amber-700 mt-0.5">
                                  Ya en campaña activa: {l.liquidacion_activa_nombre}
                                </span>
                              )}
                              {faltaCosto ? (
                                <span className="inline-block text-[10px] font-bold text-amber-700 mt-0.5">
                                  ⚠ Falta costo de adquisición: corrígelo en Catálogo de laptops antes de publicar
                                </span>
                              ) : !l.es_elegible_precio && (
                                <span className="inline-block text-[10px] font-bold text-rose-600 mt-0.5">
                                  No elegible: Costo Adq. + S/ 50 ({formatCurrency(l.precio_liquidacion)}) no es menor al precio habitual ({formatCurrency(l.precio_sugerido)})
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-[10px] text-slate-400">
                              Habitual: <span className="line-through">{formatCurrency(l.precio_sugerido)}</span> · Costo Adq.:{' '}
                              {faltaCosto ? <strong className="text-amber-700">Sin registrar</strong> : formatCurrency(l.costo_adquisicion)}
                            </div>
                            <div className={`font-black text-sm ${!faltaCosto && l.es_elegible_precio ? 'text-rose-600' : 'text-slate-400'}`}>
                              {faltaCosto
                                ? 'Liquidación: Requiere costo'
                                : `Liquidación: ${formatCurrency(l.precio_liquidacion)}`}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Footer Modal */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <span className="font-bold text-slate-700">
                  Equipos seleccionados: <strong className="text-rose-600 text-sm">{selectedLaptopIds.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || selectedLaptopIds.length === 0}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-md shadow-rose-600/20 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>{submitting ? 'Publicando...' : `Publicar liquidación (${selectedLaptopIds.length})`}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

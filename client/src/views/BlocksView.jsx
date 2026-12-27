import React, { useState, useEffect, useMemo } from 'react';
import {
  Package,
  Truck,
  Plus,
  Search,
  Edit,
  Trash2,
  X,
  Check,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
  ShoppingCart,
  Calendar,
  Layers
} from 'lucide-react';
import { formatCurrency, formatDate } from '../utils/formatters';

function getPeruTodayString() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

export default function BlocksView({ onRefresh }) {
  const [blocks, setBlocks] = useState([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [distribuidores, setDistribuidores] = useState([]);
  const [assignableLaptops, setAssignableLaptops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Filtros del listado
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDist, setSelectedDist] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [collapsedBlocks, setCollapsedBlocks] = useState({});

  // Modal de creación o añadir laptops a un bloque existente
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [targetBlockForAdd, setTargetBlockForAdd] = useState(null);
  const [modalSearch, setModalSearch] = useState('');
  const [onlyUnassigned, setOnlyUnassigned] = useState(true);
  const [allowReassign, setAllowReassign] = useState(false);
  const [selectedLaptopIds, setSelectedLaptopIds] = useState([]);
  const [formData, setFormData] = useState({
    nombre: '',
    distribuidor: '',
    fecha_llegada: getPeruTodayString(),
    notas: ''
  });

  // Modal de edición rápida de metadatos del bloque
  const [editingBlock, setEditingBlock] = useState(null);
  const [editForm, setEditForm] = useState({
    nombre: '',
    distribuidor: '',
    fecha_llegada: '',
    notas: ''
  });

  const fetchBlocks = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/blocks');
      if (res.ok) {
        const data = await res.json();
        setBlocks(Array.isArray(data.blocks) ? data.blocks : []);
        setUnassignedCount(data.unassignedCount || 0);
        setDistribuidores(Array.isArray(data.distribuidores) ? data.distribuidores : []);
      }
    } catch (err) {
      console.error('Error cargando bloques:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAssignableLaptops = async () => {
    try {
      const res = await fetch('/api/blocks/laptops');
      if (res.ok) {
        const data = await res.json();
        setAssignableLaptops(Array.isArray(data.laptops) ? data.laptops : []);
      }
    } catch (err) {
      console.error('Error cargando laptops asignables:', err);
    }
  };

  const loadAll = async () => {
    await Promise.all([fetchBlocks(), fetchAssignableLaptops()]);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreateModal = async () => {
    await fetchAssignableLaptops();
    setTargetBlockForAdd(null);
    setFormData({
      nombre: '',
      distribuidor: '',
      fecha_llegada: getPeruTodayString(),
      notas: ''
    });
    setSelectedLaptopIds([]);
    setModalSearch('');
    setOnlyUnassigned(true);
    setAllowReassign(false);
    setPickerModalOpen(true);
  };

  const openAddToBlockModal = async (block) => {
    await fetchAssignableLaptops();
    setTargetBlockForAdd(block);
    setSelectedLaptopIds([]);
    setModalSearch('');
    setOnlyUnassigned(true);
    setAllowReassign(false);
    setPickerModalOpen(true);
  };

  const openEditModal = (block) => {
    setEditingBlock(block);
    setEditForm({
      nombre: block.nombre || '',
      distribuidor: block.distribuidor || '',
      fecha_llegada: block.fecha_llegada ? String(block.fecha_llegada).slice(0, 10) : getPeruTodayString(),
      notas: block.notas || ''
    });
  };

  const filteredModalLaptops = useMemo(() => {
    return assignableLaptops.filter((l) => {
      if (targetBlockForAdd && String(l.bloque_id) === String(targetBlockForAdd.id)) {
        return false;
      }
      if (onlyUnassigned && l.bloque_id !== null) {
        return false;
      }
      if (modalSearch.trim()) {
        const t = modalSearch.toLowerCase();
        const matches =
          l.numero_serie?.toLowerCase().includes(t) ||
          l.marca?.toLowerCase().includes(t) ||
          l.modelo?.toLowerCase().includes(t) ||
          l.procesador?.toLowerCase().includes(t) ||
          l.bloque_distribuidor?.toLowerCase().includes(t);
        if (!matches) return false;
      }
      return true;
    });
  }, [assignableLaptops, targetBlockForAdd, onlyUnassigned, modalSearch]);

  const canSelectLaptop = (l) => {
    if (l.bloque_id === null) return true;
    if (targetBlockForAdd && String(l.bloque_id) === String(targetBlockForAdd.id)) return false;
    return allowReassign;
  };

  const toggleLaptopSelection = (laptop) => {
    if (!canSelectLaptop(laptop)) return;
    setSelectedLaptopIds((prev) =>
      prev.includes(laptop.id)
        ? prev.filter((id) => id !== laptop.id)
        : [...prev, laptop.id]
    );
  };

  const selectLatestBatch = (count) => {
    const eligible = filteredModalLaptops.filter((l) => canSelectLaptop(l));
    const sliceIds = eligible.slice(0, count).map((l) => l.id);
    setSelectedLaptopIds(sliceIds);
  };

  const selectAllVisible = () => {
    const ids = filteredModalLaptops.filter((l) => canSelectLaptop(l)).map((l) => l.id);
    setSelectedLaptopIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const handlePickerSubmit = async (e) => {
    e.preventDefault();
    if (selectedLaptopIds.length === 0) {
      alert('Selecciona al menos una laptop ingresada para agrupar.');
      return;
    }

    try {
      setSubmitting(true);
      setFeedback(null);

      if (targetBlockForAdd) {
        const res = await fetch(`/api/blocks/${targetBlockForAdd.id}/laptops`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            laptop_ids: selectedLaptopIds,
            reasignar_existentes: allowReassign
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudieron agregar las laptops.');
        setFeedback({ type: 'success', text: data.message });
      } else {
        if (!formData.distribuidor.trim()) {
          alert('Ingresa el nombre del distribuidor (ej. "jose laptops").');
          setSubmitting(false);
          return;
        }
        const res = await fetch('/api/blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...formData,
            laptop_ids: selectedLaptopIds,
            reasignar_existentes: allowReassign
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo crear el bloque.');
        setFeedback({
          type: 'success',
          text: `Bloque ${data.block.codigo} (${data.block.distribuidor}) creado con ${data.assignedCount} laptop(s).`
        });
      }

      setPickerModalOpen(false);
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingBlock) return;
    try {
      setSubmitting(true);
      const res = await fetch(`/api/blocks/${editingBlock.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al actualizar el bloque.');
      setEditingBlock(null);
      setFeedback({ type: 'success', text: `Bloque ${data.block.codigo} actualizado correctamente.` });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveUnit = async (block, unit) => {
    if (!confirm(`¿Quitar la laptop ${unit.marca} ${unit.modelo} (${unit.numero_serie}) del bloque ${block.codigo}?\n\nLa laptop seguirá intacta en tu inventario, solo quedará sin bloque asignado.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/blocks/${block.id}/laptops/${unit.id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al quitar unidad.');
      setFeedback({ type: 'success', text: data.message });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteBlock = async (block) => {
    if (!confirm(`¿Eliminar el bloque ${block.codigo} ("${block.nombre}" - ${block.distribuidor})?\n\nLas ${block.total_unidades} laptops NO se borrarán, únicamente quedarán desagrupadas.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/blocks/${block.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error eliminando bloque.');
      setFeedback({ type: 'success', text: data.message });
      await loadAll();
      if (onRefresh) await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const filteredBlocks = useMemo(() => {
    return blocks.filter((b) => {
      if (selectedDist && b.distribuidor !== selectedDist) return false;
      if (statusFilter === 'con_stock' && (b.disponibles_count + b.reservadas_count) === 0) return false;
      if (statusFilter === 'vendidos' && b.estado_bloque !== 'vendido_completo') return false;

      if (searchTerm.trim()) {
        const t = searchTerm.toLowerCase();
        const matchesHeader =
          b.codigo?.toLowerCase().includes(t) ||
          b.nombre?.toLowerCase().includes(t) ||
          b.distribuidor?.toLowerCase().includes(t) ||
          b.notas?.toLowerCase().includes(t);
        const matchesUnit = (b.unidades || []).some(
          (u) =>
            u.numero_serie?.toLowerCase().includes(t) ||
            u.marca?.toLowerCase().includes(t) ||
            u.modelo?.toLowerCase().includes(t) ||
            u.codigo_venta?.toLowerCase().includes(t)
        );
        if (!matchesHeader && !matchesUnit) return false;
      }
      return true;
    });
  }, [blocks, selectedDist, statusFilter, searchTerm]);

  const totalAgrupadas = blocks.reduce((acc, b) => acc + (b.total_unidades || 0), 0);
  const totalVendidasBloques = blocks.reduce((acc, b) => acc + (b.vendidas_count || 0), 0);
  const totalEnStockBloques = blocks.reduce((acc, b) => acc + (b.disponibles_count || 0) + (b.reservadas_count || 0), 0);
  const sinBloqueCount = assignableLaptops.filter((l) => l.bloque_id === null).length || unassignedCount;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-200 mb-2">
            <Truck className="w-3.5 h-3.5" />
            <span>Control de Envíos y Compras por Lote</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Bloques de Laptops y Distribuidores
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Agrupa las laptops ingresadas según el envío o bloque en que llegaron, identifica al distribuidor (ej. «jose laptops») y sigue en vivo cómo se va vendiendo cada unidad.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-600/20 transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Agrupar laptops en bloque</span>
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

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Bloques Registrados</span>
          <div className="text-2xl font-black text-slate-900 mt-1">{blocks.length}</div>
          <span className="text-[11px] text-slate-500">{distribuidores.length} distribuidor(es)</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Unidades Agrupadas</span>
          <div className="text-2xl font-black text-indigo-700 mt-1">{totalAgrupadas}</div>
          <span className="text-[11px] text-slate-500">{totalEnStockBloques} aún en inventario</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Vendidas en Bloques</span>
          <div className="text-2xl font-black text-emerald-600 mt-1">{totalVendidasBloques}</div>
          <span className="text-[11px] text-slate-500">
            {totalAgrupadas > 0 ? `${Math.round((totalVendidasBloques / totalAgrupadas) * 100)}%` : '0%'} de avance total
          </span>
        </div>
        <div className={`p-4 rounded-2xl border shadow-xs flex flex-col justify-between ${
          sinBloqueCount > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-white border-slate-200'
        }`}>
          <div>
            <span className="text-[11px] font-bold uppercase text-slate-500 block">Sin Bloque Asignado</span>
            <div className={`text-2xl font-black mt-1 ${sinBloqueCount > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
              {sinBloqueCount}
            </div>
          </div>
          {sinBloqueCount > 0 ? (
            <button
              onClick={openCreateModal}
              className="mt-1 text-left text-[11px] font-extrabold text-amber-800 hover:underline cursor-pointer"
            >
              Agrupar unidades ahora →
            </button>
          ) : (
            <span className="text-[11px] text-emerald-600 font-semibold">Todo el inventario agrupado</span>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar distribuidor, bloque, N° de serie o modelo..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 outline-none"
          />
        </div>

        <select
          value={selectedDist}
          onChange={(e) => setSelectedDist(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
        >
          <option value="">Todos los distribuidores</option>
          {distribuidores.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
        >
          <option value="">Todos los bloques</option>
          <option value="con_stock">Con unidades en stock</option>
          <option value="vendidos">Vendidos al 100%</option>
        </select>

        <button
          onClick={loadAll}
          className="px-3 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Lista de Bloques */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          Cargando bloques de compra...
        </div>
      ) : filteredBlocks.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <Package className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            {blocks.length === 0
              ? 'Todavía no has agrupado ningún bloque de compra.'
              : 'No se encontraron bloques con los filtros seleccionados.'}
          </p>
          <p className="text-xs text-slate-400">
            Pulsa «Agrupar laptops en bloque» para seleccionar las 5, 10 o más unidades de un envío y registrar su distribuidor.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBlocks.map((b) => {
            const isCollapsed = Boolean(collapsedBlocks[b.id]);
            const isComplete = b.estado_bloque === 'vendido_completo';
            return (
              <div
                key={b.id}
                className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${
                  isComplete ? 'border-emerald-200' : 'border-slate-200'
                }`}
              >
                {/* Cabecera del Bloque */}
                <div className={`p-5 border-b ${isComplete ? 'bg-emerald-50/40 border-emerald-100' : 'bg-slate-50/70 border-slate-100'}`}>
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-[11px] bg-slate-900 text-white px-2.5 py-0.5 rounded-lg">
                          {b.codigo}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          <Truck className="w-3.5 h-3.5" />
                          <span>{b.distribuidor}</span>
                        </span>
                        <h3 className="font-black text-base text-slate-900">{b.nombre}</h3>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          isComplete
                            ? 'bg-emerald-600 text-white'
                            : b.vendidas_count > 0
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-200 text-slate-700'
                        }`}>
                          {isComplete ? 'Lote vendido 100%' : b.vendidas_count > 0 ? 'Vendiendo' : 'En stock completo'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          Llegada: <strong className="text-slate-700">{formatDate(b.fecha_llegada)}</strong>
                        </span>
                        <span>
                          Inversión total: <strong className="text-slate-800">{formatCurrency(b.inversion_total)}</strong>
                        </span>
                        <span>
                          Vendido hasta hoy: <strong className="text-emerald-700">{formatCurrency(b.total_recaudado)}</strong>
                        </span>
                        {b.notas && (
                          <span className="text-slate-500 italic">Nota: {b.notas}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => openAddToBlockModal(b)}
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar laptops</span>
                      </button>
                      <button
                        onClick={() => openEditModal(b)}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        onClick={() => handleDeleteBlock(b)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-xl border border-transparent hover:border-rose-200 cursor-pointer"
                        title="Eliminar bloque (las laptops no se eliminan)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setCollapsedBlocks((prev) => ({ ...prev, [b.id]: !prev[b.id] }))}
                        className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                        <span>{isCollapsed ? `Ver ${b.total_unidades}` : 'Ocultar'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Barra de Progreso de Ventas del Bloque */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-700">
                        Avance de ventas: <span className="text-emerald-700">{b.vendidas_count} de {b.total_unidades} vendidas ({b.porcentaje_vendido}%)</span>
                      </span>
                      <div className="flex items-center gap-2 text-[11px] font-bold">
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          {b.vendidas_count} vendidas
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                          {b.disponibles_count} disponibles
                        </span>
                        {b.reservadas_count > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            {b.reservadas_count} reservadas
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-300"
                        style={{ width: `${b.porcentaje_vendido}%` }}
                      />
                      {b.reservadas_count > 0 && b.total_unidades > 0 && (
                        <div
                          className="bg-amber-400 h-full transition-all duration-300"
                          style={{ width: `${Math.round((b.reservadas_count / b.total_unidades) * 100)}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Tabla de Unidades del Bloque */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    {b.unidades.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Este bloque aún no tiene laptops asignadas. Usa «Agregar laptops» para incluirlas.
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-4">N° Serie</th>
                            <th className="py-2.5 px-4">Equipo & Specs</th>
                            <th className="py-2.5 px-4 text-right">Costo Adq.</th>
                            <th className="py-2.5 px-4 text-center">Estado Actual</th>
                            <th className="py-2.5 px-4">Seguimiento de Venta</th>
                            <th className="py-2.5 px-4 text-right">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {b.unidades.map((u) => {
                            const isSold = u.estado === 'vendida' || Boolean(u.venta_id);
                            const isReserved = u.estado === 'reservada';
                            return (
                              <tr key={u.id} className={isSold ? 'bg-emerald-50/25' : 'hover:bg-slate-50'}>
                                <td className="py-2.5 px-4 font-mono font-bold text-slate-800">{u.numero_serie}</td>
                                <td className="py-2.5 px-4">
                                  <div className="font-bold text-slate-900">{u.marca} {u.modelo}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {u.procesador || '-'} · {u.ram || '-'} · {u.almacenamiento || '-'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right font-semibold text-slate-700">
                                  {formatCurrency(u.costo_adquisicion)}
                                </td>
                                <td className="py-2.5 px-4 text-center">
                                  {isSold ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 uppercase">
                                      <ShoppingCart className="w-3 h-3" />
                                      Vendida
                                    </span>
                                  ) : isReserved ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 uppercase">
                                      <Clock className="w-3 h-3" />
                                      Reservada
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800 uppercase">
                                      Disponible
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4">
                                  {u.venta_id ? (
                                    <div className="text-[11px]">
                                      <span className="font-mono font-bold text-emerald-700">{u.codigo_venta}</span>
                                      <span className="text-slate-400"> · </span>
                                      <span className="font-bold text-slate-900">{formatCurrency(u.precio_venta_final)}</span>
                                      <div className="text-[10px] text-slate-500">
                                        {formatDate(u.fecha_venta)} · Vendió: {u.vendedor_nombre || '-'}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">
                                      En custodia de: {u.responsable_nombre || 'Sin asignar'}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    onClick={() => handleRemoveUnit(b, u)}
                                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Quitar
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL AGRUPAR / AGREGAR LAPTOPS EN BLOQUE */}
      {pickerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-100 text-indigo-700 rounded-xl">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-base text-slate-900">
                    {targetBlockForAdd
                      ? `Agregar laptops a ${targetBlockForAdd.codigo} (${targetBlockForAdd.distribuidor})`
                      : 'Agrupar laptops en un nuevo bloque'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Selecciona las laptops ingresadas (ej. 5 o 10 unidades de un envío) para vincularlas a este bloque y distribuidor.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPickerModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePickerSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {!targetBlockForAdd && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Distribuidor que envió el bloque *</label>
                    <input
                      type="text"
                      required
                      list="distribuidores-sugeridos"
                      placeholder="Ej: jose laptops"
                      value={formData.distribuidor}
                      onChange={(e) => setFormData({ ...formData, distribuidor: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Fecha de llegada</label>
                    <input
                      type="date"
                      value={formData.fecha_llegada}
                      onChange={(e) => setFormData({ ...formData, fecha_llegada: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Nombre del bloque (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej: Bloque #1 - 5 ThinkPad / Lote Diciembre"
                      value={formData.nombre}
                      onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Notas / Guía / Detalle de envío (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej: Llegó en caja sellada por Shalom"
                      value={formData.notas}
                      onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    />
                  </div>
                </div>
              )}

              {/* Selector de Laptops */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        placeholder="Buscar por N° serie, marca, modelo..."
                        value={modalSearch}
                        onChange={(e) => setModalSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => selectLatestBatch(5)}
                        className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg cursor-pointer"
                      >
                        Últimas 5
                      </button>
                      <button
                        type="button"
                        onClick={() => selectLatestBatch(10)}
                        className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg cursor-pointer"
                      >
                        Últimas 10
                      </button>
                      <button
                        type="button"
                        onClick={selectAllVisible}
                        className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg cursor-pointer"
                      >
                        Marcar visibles
                      </button>
                      {selectedLaptopIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedLaptopIds([])}
                          className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-lg cursor-pointer"
                        >
                          Limpiar ({selectedLaptopIds.length})
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOnlyUnassigned(true)}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          onlyUnassigned ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        Solo sin bloque ({assignableLaptops.filter((l) => l.bloque_id === null).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlyUnassigned(false)}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          !onlyUnassigned ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        Todas las ingresadas ({assignableLaptops.length})
                      </button>
                    </div>

                    {!onlyUnassigned && (
                      <label className="inline-flex items-center gap-1.5 text-slate-600 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowReassign}
                          onChange={(e) => setAllowReassign(e.target.checked)}
                          className="rounded accent-indigo-600"
                        />
                        <span>Permitir mover unidades que ya están en otro bloque</span>
                      </label>
                    )}
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {filteredModalLaptops.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      {onlyUnassigned
                        ? 'No hay laptops sin bloque que coincidan con la búsqueda. Cambia a "Todas las ingresadas" para revisar las ya asignadas.'
                        : 'No hay laptops ingresadas que coincidan con la búsqueda.'}
                    </div>
                  ) : (
                    filteredModalLaptops.map((l) => {
                      const isChecked = selectedLaptopIds.includes(l.id);
                      const disabled = !canSelectLaptop(l);
                      return (
                        <label
                          key={l.id}
                          className={`flex items-center justify-between p-3 gap-3 transition-colors ${
                            disabled
                              ? 'bg-slate-50 opacity-65 cursor-not-allowed'
                              : isChecked
                                ? 'bg-indigo-50/70 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={disabled}
                              onChange={() => toggleLaptopSelection(l)}
                              className="w-4 h-4 rounded accent-indigo-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-extrabold text-[11px] bg-slate-900 text-white px-2 py-0.5 rounded">
                                  {l.numero_serie}
                                </span>
                                <span className="font-bold text-slate-900 truncate">
                                  {l.marca} {l.modelo}
                                </span>
                                <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                                  l.estado === 'vendida'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : l.estado === 'reservada'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-blue-100 text-blue-800'
                                }`}>
                                  {l.estado}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                {l.procesador || '-'} · {l.ram || '-'} · {l.almacenamiento || '-'} · Ingreso: {formatDate(l.fecha_ingreso)}
                              </div>
                              {l.bloque_id !== null && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 mt-0.5">
                                  <AlertTriangle className="w-3 h-3 text-amber-500" />
                                  Ya agrupada en {l.bloque_codigo} ({l.bloque_distribuidor})
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-[10px] text-slate-400">Costo Adq.</div>
                            <div className="font-bold text-slate-800">
                              {l.costo_adquisicion !== null && l.costo_adquisicion !== undefined
                                ? formatCurrency(l.costo_adquisicion)
                                : 'Sin costo'}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <span className="font-bold text-slate-700">
                  Laptops seleccionadas: <strong className="text-indigo-700 text-sm">{selectedLaptopIds.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPickerModalOpen(false)}
                    className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || selectedLaptopIds.length === 0}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md shadow-indigo-600/20 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>
                      {submitting
                        ? 'Guardando...'
                        : targetBlockForAdd
                          ? `Agregar ${selectedLaptopIds.length} al bloque`
                          : `Crear bloque (${selectedLaptopIds.length} uds.)`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR METADATOS DE BLOQUE */}
      {editingBlock && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-black text-base text-slate-900">
                Editar Bloque {editingBlock.codigo}
              </h3>
              <button onClick={() => setEditingBlock(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Distribuidor *</label>
                <input
                  type="text"
                  required
                  list="distribuidores-sugeridos"
                  value={editForm.distribuidor}
                  onChange={(e) => setEditForm({ ...editForm, distribuidor: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nombre del bloque *</label>
                <input
                  type="text"
                  required
                  value={editForm.nombre}
                  onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Fecha de llegada</label>
                <input
                  type="date"
                  value={editForm.fecha_llegada}
                  onChange={(e) => setEditForm({ ...editForm, fecha_llegada: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Notas</label>
                <textarea
                  rows="2"
                  value={editForm.notas}
                  onChange={(e) => setEditForm({ ...editForm, notas: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBlock(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  {submitting ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <datalist id="distribuidores-sugeridos">
        {distribuidores.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </div>
  );
}

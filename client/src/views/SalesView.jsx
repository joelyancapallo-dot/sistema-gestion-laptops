import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Filter, 
  Download, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  RotateCcw, 
  Trash2,
  Laptop, 
  ShieldAlert,
  ArrowRight,
  Info,
  UserCheck,
  Lock,
  Clock
} from 'lucide-react';
import { formatCurrency, formatDate, getLocalDateString, getLocalMonthString, getMonthName } from '../utils/formatters';
import { exportToExcel } from '../utils/exportExcel';

export default function SalesView({ 
  sales = [], 
  laptops = [], 
  vendors = [], 
  currentUser, 
  currentMonth,
  activeOpenPeriod,
  isCurrentPeriodClosed = false,
  onGoToActivePeriod,
  onRegisterSale, 
  onUpdateStatus, 
  onDeleteSale,
  onRefresh,
  initialOpenModal = false,
  onResetOpenModal,
  initialEstadoFilter = '',
  onResetEstadoFilter
}) {
  const isAdmin = currentUser?.rol === 'admin';
  const isProrroga = !isCurrentPeriodClosed && currentMonth && currentMonth < getLocalMonthString();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEstado, setSelectedEstado] = useState('');
  const [selectedCondicion, setSelectedCondicion] = useState('');
  const [selectedVendedor, setSelectedVendedor] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(initialOpenModal);
  const [submissionBanner, setSubmissionBanner] = useState(null);

  // Modal de Confirmación de Venta Pendiente (Exclusivo Administrador)
  const [confirmingSale, setConfirmingSale] = useState(null);
  const [confirmTargetStatus, setConfirmTargetStatus] = useState('pagada');
  const [confirmNote, setConfirmNote] = useState('');
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);

  // Aplicar filtro de estado inicial cuando se llega desde alertas del Dashboard (ej. 'pendiente')
  useEffect(() => {
    if (initialEstadoFilter) {
      setSelectedEstado(initialEstadoFilter);
      if (onResetEstadoFilter) onResetEstadoFilter();
    }
  }, [initialEstadoFilter, onResetEstadoFilter]);

  // Sincronizar apertura del modal cuando se invoca desde Dashboard o Portal de Vendedor
  useEffect(() => {
    if (initialOpenModal && !isCurrentPeriodClosed) {
      setFormData({
        laptop_id: '',
        vendedor_id: currentUser?.rol === 'vendedor' ? currentUser.id : (vendors[0]?.id || ''),
        precio_venta_final: '',
        metodo_pago: 'efectivo',
        fecha_venta: getLocalDateString(),
        estado: isAdmin ? 'pagada' : 'pendiente',
        es_excepcion_precio: false,
        motivo_excepcion: '',
        notas: ''
      });
      setIsModalOpen(true);
      if (onResetOpenModal) onResetOpenModal();
    } else if (initialOpenModal && onResetOpenModal) {
      onResetOpenModal();
    }
  }, [initialOpenModal, onResetOpenModal, isAdmin, isCurrentPeriodClosed, currentUser, vendors]);

  // Estado del formulario de nueva venta
  const [formData, setFormData] = useState({
    laptop_id: '',
    vendedor_id: currentUser?.rol === 'vendedor' ? currentUser.id : (vendors[0]?.id || ''),
    precio_venta_final: '',
    metodo_pago: 'efectivo',
    fecha_venta: getLocalDateString(),
    estado: isAdmin ? 'pagada' : 'pendiente',
    es_excepcion_precio: false,
    motivo_excepcion: '',
    notas: ''
  });

  // Laptops elegibles para vender (excluye vendidas, excluye bloqueadas por otra venta pendiente y reservas 24h ajenas para vendedores)
  const selectableLaptops = laptops.filter(l => {
    if (l.estado === 'disponible') return true;
    if (l.estado === 'reservada') {
      // Si no tiene fecha de expiración, está bloqueada por una venta pendiente de confirmación
      if (!l.reserva_expira_at) return false;
      if (isAdmin) return true;
      return String(l.reservado_por) === String(currentUser?.id);
    }
    return false;
  });

  // Ventas pendientes visibles para este usuario
  const pendingSalesList = sales.filter(
    s => s.estado === 'pendiente' && (isAdmin || String(s.vendedor_id) === String(currentUser?.id))
  );

  // Laptop seleccionada en el formulario
  const selectedLaptop = laptops.find(l => l.id === parseInt(formData.laptop_id, 10)) || null;
  const precioMin = selectedLaptop ? parseFloat(selectedLaptop.precio_minimo) : 0;
  const hasActiveOffer = Boolean(selectedLaptop?.en_oferta && selectedLaptop?.precio_oferta != null);
  const precioOferta = hasActiveOffer ? parseFloat(selectedLaptop.precio_oferta) : null;
  const precioAutorizadoMin = hasActiveOffer ? precioOferta : precioMin;
  const precioFinalNum = parseFloat(formData.precio_venta_final || 0);

  // Cálculos en vivo en el modal
  const esMenorAlAutorizado = selectedLaptop && precioFinalNum > 0 && precioFinalNum < precioAutorizadoMin;
  const diferenciaVendedorCalculada = selectedLaptop && precioFinalNum > precioMin 
    ? Math.round((precioFinalNum - precioMin) * 100) / 100 
    : 0;

  // Filtrado de la tabla de ventas
  const filteredSales = sales.filter(s => {
    // Si el usuario tiene rol de vendedor, mostrar estrictamente SOLO las ventas que él mismo concretó
    if (!isAdmin && String(s.vendedor_id) !== String(currentUser?.id)) {
      return false;
    }

    const matchesSearch = 
      (s.codigo_venta?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.numero_serie?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.marca?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.modelo?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.vendedor_nombre?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (s.responsable_nombre?.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesEstado = !selectedEstado || s.estado === selectedEstado;
    const matchesCondicion = !selectedCondicion || s.condicion === selectedCondicion;

    let matchesVendor = true;
    if (isAdmin && selectedVendedor) {
      matchesVendor = String(s.vendedor_id) === String(selectedVendedor);
    }

    return matchesSearch && matchesEstado && matchesCondicion && matchesVendor;
  });

  // Manejador de registro
  const handleSubmitSale = async (e) => {
    e.preventDefault();
    if (!formData.laptop_id) {
      alert('Por favor selecciona una laptop del catálogo disponible.');
      return;
    }
    if (!formData.precio_venta_final || precioFinalNum <= 0) {
      alert('Por favor ingresa un precio final de venta válido.');
      return;
    }

    if (esMenorAlAutorizado && (!formData.motivo_excepcion || formData.motivo_excepcion.trim().length === 0)) {
      alert(
        hasActiveOffer
          ? 'Para registrar una venta por debajo del precio de oferta vigente es obligatorio indicar el motivo de la excepción.'
          : 'Para registrar una venta por debajo del precio mínimo es obligatorio indicar el motivo de la excepción.'
      );
      return;
    }

    try {
      const targetEstado = isAdmin ? formData.estado : 'pendiente';
      const targetVendorId = isAdmin ? parseInt(formData.vendedor_id, 10) : parseInt(currentUser.id, 10);
      const result = await onRegisterSale({
        ...formData,
        estado: targetEstado,
        laptop_id: parseInt(formData.laptop_id, 10),
        vendedor_id: targetVendorId,
        responsable_laptop_id: selectedLaptop ? selectedLaptop.responsable_id : null,
        precio_venta_final: precioFinalNum,
        es_excepcion_precio: esMenorAlAutorizado
      });
      if (result && result.success === false) {
        alert(result.error || 'No se pudo registrar la venta.');
        return;
      }
      setIsModalOpen(false);
      if (!isAdmin) {
        setSubmissionBanner({
          type: 'pending',
          text: `Venta ${result?.data?.codigo_venta || ''} enviada para validación del Administrador. El equipo quedó reservado temporalmente y tu comisión se acreditará una vez confirmada.`
        });
      } else if (targetEstado === 'pendiente') {
        setSubmissionBanner({
          type: 'pending',
          text: `Venta ${result?.data?.codigo_venta || ''} registrada en estado Pendiente de Confirmación.`
        });
      }
      // Reset form
      setFormData({
        laptop_id: '',
        vendedor_id: currentUser.rol === 'vendedor' ? currentUser.id : (vendors[0]?.id || ''),
        precio_venta_final: '',
        metodo_pago: 'efectivo',
        fecha_venta: getLocalDateString(),
        estado: isAdmin ? 'pagada' : 'pendiente',
        es_excepcion_precio: false,
        motivo_excepcion: '',
        notas: ''
      });
    } catch (err) {
      alert('Error al registrar venta: ' + err.message);
    }
  };

  // Abrir modal de confirmación de venta pendiente (Solo Admin)
  const openConfirmModal = (sale) => {
    setConfirmingSale(sale);
    setConfirmTargetStatus('pagada');
    setConfirmNote('');
  };

  // Ejecutar confirmación definitiva de una venta pendiente
  const handleConfirmPendingSale = async (e) => {
    e.preventDefault();
    if (!confirmingSale) return;
    try {
      setConfirmSubmitting(true);
      const res = await onUpdateStatus(
        confirmingSale.id,
        confirmTargetStatus,
        confirmNote.trim() || `Venta confirmada definitivamente (${confirmTargetStatus})`
      );
      if (res && res.success) {
        setSubmissionBanner({
          type: 'confirmed',
          text: `Venta ${confirmingSale.codigo_venta} confirmada como ${confirmTargetStatus.toUpperCase()}. El equipo fue descontado del inventario y las comisiones fueron actualizadas.`
        });
        setConfirmingSale(null);
        setConfirmNote('');
      }
    } finally {
      setConfirmSubmitting(false);
    }
  };

  // Rechazar una venta pendiente (libera la laptop de inmediato a 'disponible')
  const handleRejectPendingSale = async (sale) => {
    const reason = prompt(`Motivo del rechazo para la venta pendiente ${sale.codigo_venta} (${sale.marca} ${sale.modelo}):\n\nLa laptop volverá inmediatamente a estado DISPONIBLE en el inventario.`);
    if (reason === null) return;
    const cleanReason = reason.trim() || 'Rechazada por el Administrador';
    const res = await onUpdateStatus(sale.id, 'anulada', cleanReason);
    if (res && res.success) {
      setSubmissionBanner({
        type: 'rejected',
        text: `Venta pendiente ${sale.codigo_venta} rechazada. La laptop ${sale.marca} ${sale.modelo} (${sale.numero_serie}) volvió a estar disponible.`
      });
    }
  };

  // Exportar a Excel
  const handleExportExcel = () => {
    const exportData = filteredSales.map(s => {
      const isCrossSale = s.responsable_laptop_id && String(s.responsable_laptop_id) !== String(s.vendedor_id);
      return {
        'Código': s.codigo_venta,
        'Fecha': s.fecha_venta?.slice(0, 10),
        'Vendedor (Cierre Venta)': s.vendedor_nombre,
        'Responsable Físico (Custodia)': s.responsable_nombre || s.vendedor_nombre,
        'Tipo Operación': isCrossSale ? 'Venta Cruzada (Custodia de otro vendedor)' : 'Venta Regular',
        'Marca': s.marca,
        'Modelo': s.modelo,
        'N° Serie': s.numero_serie,
        'Condición': s.condicion,
        ...(isAdmin ? {
          'Costo Adquisición': parseFloat(s.costo_adquisicion_hist || 0),
          'Gastos Adquisición': parseFloat(s.gastos_adquisicion_hist || 0),
        } : {}),
        'Precio Mínimo Catálogo': parseFloat(s.precio_minimo_hist || 0),
        'Precio Final Venta': parseFloat(s.precio_venta_final || 0),
        'Diferencia Vendedor (100%)': parseFloat(s.diferencia_vendedor || 0),
        'Comisión Volumen': parseFloat(s.comision_volumen || 0),
        ...(isAdmin ? {
          'Ganancia Base Negocio': parseFloat(s.ganancia_base_negocio || 0),
          'Ganancia Neta Negocio': parseFloat(s.ganancia_neta_negocio || 0),
        } : {}),
        'Método de Pago': s.metodo_pago,
        'Estado': s.estado,
        'Excepción Precio': s.es_excepcion_precio ? 'SÍ' : 'NO'
      };
    });

    exportToExcel(exportData, `Ventas_Laptops_${getLocalDateString()}`);
  };

  return (
    <div className="space-y-6">
      
      {/* Barra Superior con Acciones y Filtros */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Registro de Operaciones y Ventas
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Control detallado de cada laptop vendida, diferencias de negociación y estado
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors flex items-center space-x-1.5"
            title="Exportar a Excel"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span className="hidden sm:inline">Exportar Excel</span>
          </button>

          <button
            onClick={() => {
              if (isCurrentPeriodClosed) {
                alert(`El periodo ${currentMonth} está cerrado e inmutable. Vuelve al periodo abierto (${activeOpenPeriod}) para registrar nuevas ventas.`);
                return;
              }
              setFormData({
                laptop_id: '',
                vendedor_id: currentUser.rol === 'vendedor' ? currentUser.id : (vendors[0]?.id || ''),
                precio_venta_final: '',
                metodo_pago: 'efectivo',
                fecha_venta: getLocalDateString(),
                estado: isAdmin ? 'pagada' : 'pendiente',
                es_excepcion_precio: false,
                motivo_excepcion: '',
                notas: ''
              });
              setIsModalOpen(true);
            }}
            disabled={isCurrentPeriodClosed}
            className={`px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors flex items-center space-x-1.5 ${
              isCurrentPeriodClosed
                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
            title={
              isCurrentPeriodClosed
                ? 'Periodo cerrado e inmutable'
                : isAdmin
                  ? 'Registrar una nueva venta'
                  : 'Registrar venta y enviarla para confirmación del Administrador'
            }
          >
            {isCurrentPeriodClosed ? <Lock className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isCurrentPeriodClosed ? 'Periodo Sellado' : 'Registrar Venta'}</span>
          </button>
        </div>
      </div>

      {/* Aviso de Periodo Sellado o Prórroga */}
      {isCurrentPeriodClosed && (
        <div className="p-3.5 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-2.5">
            <Lock className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>Periodo {getMonthName(currentMonth)} Sellado (Inmutable):</strong> Las ventas, montos y comisiones de este mes están congelados y no pueden registrarse, editarse ni eliminarse.
            </span>
          </div>
          {activeOpenPeriod && onGoToActivePeriod && (
            <button
              onClick={onGoToActivePeriod}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-colors shrink-0"
            >
              Ir al Periodo Abierto ({activeOpenPeriod})
            </button>
          )}
        </div>
      )}

      {isProrroga && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-center space-x-2.5 text-xs">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Prórroga Activa para {getMonthName(currentMonth)}:</strong> Las ventas que registres hoy conservarán su fecha real de emisión, pero contarán para las metas y liquidaciones de <strong>{getMonthName(currentMonth)}</strong> hasta que presiones «Cerrar Periodo».
          </span>
        </div>
      )}

      {/* Aviso de resultado tras enviar / confirmar / rechazar */}
      {submissionBanner && (
        <div className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-semibold shadow-xs ${
          submissionBanner.type === 'confirmed'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : submissionBanner.type === 'rejected'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
        }`}>
          <div className="flex items-center space-x-2">
            {submissionBanner.type === 'confirmed' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : submissionBanner.type === 'rejected' ? (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{submissionBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmissionBanner(null)}
            className="text-slate-500 hover:text-slate-800 font-bold px-1.5"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bandeja / Alerta de Ventas Pendientes de Confirmación (2 pasos) */}
      {pendingSalesList.length > 0 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-amber-50/80 to-orange-50/70 border border-amber-300 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
          <div className="flex items-start space-x-2.5">
            <div className="p-2 rounded-xl bg-amber-500 text-white shrink-0 shadow-xs">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <strong className="text-amber-950 text-sm">
                  {isAdmin
                    ? `${pendingSalesList.length} ${pendingSalesList.length === 1 ? 'venta pendiente' : 'ventas pendientes'} de confirmación`
                    : `Tienes ${pendingSalesList.length} ${pendingSalesList.length === 1 ? 'venta esperando' : 'ventas esperando'} confirmación del Administrador`}
                </strong>
                <span className="px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 font-extrabold text-[10px] uppercase">
                  Validación 2 Pasos
                </span>
              </div>
              <p className="text-amber-900/90 mt-0.5 leading-relaxed">
                {isAdmin
                  ? 'Estas operaciones tienen la laptop reservada temporalmente y aún no se descuentan del inventario ni computan comisiones. Usa los botones Confirmar o Rechazar en la tabla.'
                  : 'Las laptops quedan reservadas temporalmente mientras el Administrador valida el pago/operación. Tus comisiones se sumarán automáticamente al confirmarse.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedEstado(selectedEstado === 'pendiente' ? '' : 'pendiente')}
            className={`px-3.5 py-2 rounded-xl font-bold text-xs transition-colors shrink-0 ${
              selectedEstado === 'pendiente'
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs'
            }`}
          >
            {selectedEstado === 'pendiente'
              ? 'Mostrar Todas las Ventas'
              : `Ver Solo Pendientes (${pendingSalesList.length})`}
          </button>
        </div>
      )}

      {/* Filtros de Búsqueda */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
        {/* Buscador */}
        <div className="relative col-span-1 sm:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input 
            type="text"
            placeholder="Buscar por código de venta, serie, marca, modelo o vendedor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Filtro Vendedor / Alcance */}
        {isAdmin ? (
          <div>
            <select 
              value={selectedVendedor} 
              onChange={(e) => setSelectedVendedor(e.target.value)}
              className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
            >
              <option value="">Todos los Vendedores</option>
              {vendors.map(v => (
                <option key={v.id} value={v.id}>Ventas de: {v.nombre}</option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl text-emerald-900 font-bold truncate">
            <UserCheck className="w-4 h-4 text-emerald-600 mr-2 shrink-0" />
            <span className="truncate">Vendedor: {currentUser?.nombre}</span>
          </div>
        )}

        {/* Filtro Estado */}
        <div>
          <select 
            value={selectedEstado} 
            onChange={(e) => setSelectedEstado(e.target.value)}
            className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="">Todos los Estados</option>
            <option value="pagada">Pagada (Válida)</option>
            <option value="entregada">Entregada (Válida)</option>
            <option value="pendiente">Pendiente de Confirmación</option>
            <option value="anulada">Anulada (Excluida)</option>
            <option value="devuelta">Devuelta (Excluida)</option>
          </select>
        </div>

        {/* Filtro Condición */}
        <div>
          <select 
            value={selectedCondicion} 
            onChange={(e) => setSelectedCondicion(e.target.value)}
            className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="">Todas las Condiciones</option>
            <option value="nueva">Nueva</option>
            <option value="seminueva">Seminueva</option>
          </select>
        </div>
      </div>

      {/* Tabla Interactiva de Ventas */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-3">Código</th>
                <th className="py-3 px-3">Fecha</th>
                <th className="py-3 px-3">Vendedor & Custodia</th>
                <th className="py-3 px-3">Laptop & Serie</th>
                <th className="py-3 px-3 text-center">Condición</th>
                {isAdmin && <th className="py-3 px-3 text-right">Costo Total</th>}
                <th className="py-3 px-3 text-right">Precio Mínimo</th>
                <th className="py-3 px-3 text-right">Precio Final</th>
                <th className="py-3 px-3 text-right text-amber-700 bg-amber-50/50">Diferencia Vendedor</th>
                <th className="py-3 px-3 text-right text-purple-700">Comisión Vol.</th>
                {isAdmin && <th className="py-3 px-3 text-right text-emerald-700">Ganancia Neta</th>}
                <th className="py-3 px-3 text-center">Método</th>
                <th className="py-3 px-3 text-center">Estado</th>
                <th className="py-3 px-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.length > 0 ? (
                filteredSales.map((sale) => {
                  const isPendiente = sale.estado === 'pendiente';
                  const isAnuladaOrDevuelta = ['anulada', 'devuelta'].includes(sale.estado);
                  const costoTotal = parseFloat(sale.costo_adquisicion_hist || 0) + parseFloat(sale.gastos_adquisicion_hist || 0);
                  const isCrossSale = sale.responsable_laptop_id && String(sale.responsable_laptop_id) !== String(sale.vendedor_id);
                  return (
                    <tr 
                      key={sale.id} 
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isPendiente
                          ? 'bg-amber-50/55 hover:bg-amber-50/90'
                          : isAnuladaOrDevuelta
                            ? 'opacity-50 bg-slate-50/50 line-through-items'
                            : ''
                      }`}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        {sale.codigo_venta}
                        {sale.es_excepcion_precio && (
                          <span className="block text-[9px] font-bold text-red-600 uppercase" title={sale.motivo_excepcion}>
                            ⚠️ Excepción
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        <div>{formatDate(sale.fecha_venta)}</div>
                        {sale.periodo_contable && sale.periodo_contable !== sale.fecha_venta?.slice(0, 7) && (
                          <span className="inline-block text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded mt-0.5">
                            Prórroga {sale.periodo_contable}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 flex items-center space-x-1">
                          <span>{sale.vendedor_nombre}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 flex items-center space-x-1">
                          <span className="text-slate-400">Custodia:</span>
                          <span className={`font-semibold ${isCrossSale ? 'text-indigo-700 bg-indigo-50 px-1 rounded' : 'text-slate-600'}`}>
                            {sale.responsable_nombre || 'No asignado'}
                          </span>
                        </div>
                        {isCrossSale && (
                          <span className="inline-block text-[9px] font-extrabold text-amber-700 bg-amber-50 border border-amber-200/80 px-1.5 py-0.2 rounded mt-0.5 shadow-xs" title={`Venta cerrada por ${sale.vendedor_nombre}, laptop bajo custodia de ${sale.responsable_nombre}`}>
                            ⚡ Venta Cruzada
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{sale.marca} {sale.modelo}</div>
                        <div className="text-[10px] font-mono text-slate-400">{sale.numero_serie}</div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          sale.condicion === 'nueva' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {sale.condicion}
                        </span>
                      </td>

                      {/* Costo solo para Admin */}
                      {isAdmin && (
                        <td className="py-3 px-3 text-right text-slate-500">
                          {formatCurrency(costoTotal)}
                        </td>
                      )}

                      <td className="py-3 px-3 text-right font-medium text-slate-600">
                        {formatCurrency(sale.precio_minimo_hist)}
                      </td>
                      <td className="py-3 px-3 text-right font-extrabold text-slate-900">
                        {formatCurrency(sale.precio_venta_final)}
                      </td>

                      {/* Diferencia Vendedor (100% sobreprecio) */}
                      <td className="py-3 px-3 text-right font-bold text-amber-700 bg-amber-50/30">
                        {formatCurrency(sale.diferencia_vendedor)}
                      </td>

                      {/* Comisión por volumen */}
                      <td className="py-3 px-3 text-right font-semibold text-purple-700">
                        {formatCurrency(sale.comision_volumen)}
                      </td>

                      {/* Ganancia Neta Negocio solo para Admin */}
                      {isAdmin && (
                        <td className="py-3 px-3 text-right font-bold text-emerald-700">
                          {formatCurrency(sale.ganancia_neta_negocio)}
                        </td>
                      )}

                      <td className="py-3 px-3 text-center uppercase text-[10px] font-semibold text-slate-500">
                        {sale.metodo_pago?.replace('_', ' ')}
                      </td>

                      {/* Estado */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            sale.estado === 'pagada' ? 'bg-emerald-100 text-emerald-700' :
                            sale.estado === 'entregada' ? 'bg-teal-100 text-teal-700' :
                            sale.estado === 'pendiente' ? 'bg-amber-500 text-white shadow-xs' :
                            sale.estado === 'anulada' ? 'bg-red-100 text-red-700' :
                            'bg-slate-200 text-slate-700'
                          }`}
                          title={sale.confirmado_por_nombre ? `Confirmada por ${sale.confirmado_por_nombre}` : undefined}
                        >
                          {sale.estado === 'pendiente' ? '⏳ PENDIENTE' : sale.estado.toUpperCase()}
                        </span>
                        {sale.estado === 'pendiente' && (
                          <span className="block text-[9px] font-bold text-amber-800 mt-0.5">
                            Por confirmar
                          </span>
                        )}
                      </td>

                      {/* Acciones de confirmación, cambio de estado y eliminación */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {isAdmin && !isCurrentPeriodClosed && (
                          <div className="flex items-center justify-center space-x-1">
                            {isPendiente ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openConfirmModal(sale)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shadow-xs inline-flex items-center space-x-1 transition-colors"
                                  title="Confirmar venta definitivamente, descontar laptop del inventario y acreditar comisiones"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Confirmar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectPendingSale(sale)}
                                  className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-300 text-[10px] font-bold inline-flex items-center space-x-1 transition-colors"
                                  title="Rechazar venta pendiente y liberar laptop al inventario disponible"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Rechazar</span>
                                </button>
                              </>
                            ) : !isAnuladaOrDevuelta ? (
                              <>
                                <button
                                  onClick={() => {
                                    const reason = prompt('Motivo de anulación (la laptop volverá a estar disponible):');
                                    if (reason && reason.trim()) onUpdateStatus(sale.id, 'anulada', reason.trim());
                                  }}
                                  className="p-1 rounded text-red-500 hover:bg-red-50"
                                  title="Anular Venta (Libera Laptop al inventario)"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    const reason = prompt('Motivo de devolución (la laptop volverá a estar disponible):');
                                    if (reason && reason.trim()) onUpdateStatus(sale.id, 'devuelta', reason.trim());
                                  }}
                                  className="p-1 rounded text-amber-600 hover:bg-amber-50"
                                  title="Registrar Devolución (Libera Laptop al inventario)"
                                >
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              </>
                            ) : null}
                            <button
                              onClick={() => {
                                if (confirm(`¿Estás seguro de ELIMINAR permanentemente la venta ${sale.codigo_venta}?\n\n• La laptop (${sale.marca} ${sale.modelo}) volverá al inventario 'disponible'.\n• Las comisiones del vendedor se recalcularán automáticamente.`)) {
                                  if (onDeleteSale) onDeleteSale(sale.id);
                                }
                              }}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              title="Eliminar venta permanentemente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        {isAdmin && isCurrentPeriodClosed && (
                          <span className="inline-flex items-center space-x-1 text-[10px] text-slate-400 font-semibold" title="Periodo sellado e inmutable">
                            <Lock className="w-3 h-3 text-rose-400" />
                            <span>Sellado</span>
                          </span>
                        )}
                        {!isAdmin && (
                          isPendiente ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-bold">
                              <Clock className="w-3 h-3" />
                              <span>En revisión</span>
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">
                              {['pagada', 'entregada'].includes(sale.estado) ? 'Confirmada' : 'Cerrada'}
                            </span>
                          )
                        )}
                      </td>

                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={isAdmin ? 14 : 12} className="py-12 text-center text-slate-400">
                    {!isAdmin ? (
                      <div className="space-y-1">
                        <p className="font-bold text-slate-600 text-sm">
                          No tienes ventas registradas a tu nombre en este periodo.
                        </p>
                        <p className="text-xs text-slate-400">
                          Aquí se mostrarán únicamente las operaciones que hayas concretado como vendedor.
                        </p>
                      </div>
                    ) : (
                      'No se encontraron ventas que coincidan con los filtros.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL DE NUEVA VENTA */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6">
            
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-blue-100 text-blue-600 rounded-xl">
                  <Laptop className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-base text-slate-900">
                    {isAdmin ? 'Registrar Nueva Venta' : 'Registrar Venta (Enviar a Validación)'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isAdmin
                      ? 'Cálculo en vivo de diferencia e impacto comercial'
                      : 'Quedará en estado pendiente hasta que el Administrador la confirme'}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitSale} className="mt-4 space-y-4 text-xs">
              
              {/* Aviso del flujo en 2 pasos para Vendedores */}
              {!isAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start space-x-2 text-[11px]">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Validación en dos pasos:</strong> Al enviar esta venta, la laptop quedará reservada temporalmente y pasará a revisión del Administrador. No se descontará del inventario ni sumará a tu comisión hasta ser confirmada.
                  </span>
                </div>
              )}

              {/* Selección de Laptop Disponible */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  1. Seleccionar Laptop Disponible del Catálogo *
                </label>
                <select
                  required
                  value={formData.laptop_id}
                  onChange={(e) => {
                    const lId = e.target.value;
                    const found = selectableLaptops.find(l => l.id === parseInt(lId, 10));
                    const defaultPrice = found
                      ? (found.en_oferta && found.precio_oferta != null
                          ? parseFloat(found.precio_oferta).toFixed(2)
                          : (found.precio_minimo != null ? parseFloat(found.precio_minimo).toFixed(2) : ''))
                      : '';
                    setFormData({
                      ...formData,
                      laptop_id: lId,
                      precio_venta_final: defaultPrice,
                      es_excepcion_precio: false,
                      motivo_excepcion: ''
                    });
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Elige una laptop en stock --</option>
                  {selectableLaptops.map(l => (
                    <option key={l.id} value={l.id}>
                      {l.marca} {l.modelo} ({l.condicion}) - Serie: {l.numero_serie} | {l.en_oferta && l.precio_oferta != null ? `OFERTA: S/ ${parseFloat(l.precio_oferta).toFixed(2)} (Mín: S/ ${parseFloat(l.precio_minimo).toFixed(2)})` : `Mínimo: S/ ${parseFloat(l.precio_minimo).toFixed(2)}`}{l.estado === 'reservada' ? ` [RESERVADA por ${l.reservado_por_nombre || 'Vendedor'}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Ficha rápida de la laptop seleccionada */}
              {selectedLaptop && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Equipo:</span>
                    <span className="font-bold text-slate-900">{selectedLaptop.marca} {selectedLaptop.modelo} ({selectedLaptop.condicion})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Número de Serie:</span>
                    <span className="font-mono text-slate-800">{selectedLaptop.numero_serie}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Especificaciones:</span>
                    <span className="text-slate-700">{selectedLaptop.procesador} / {selectedLaptop.ram} / {selectedLaptop.almacenamiento}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 px-2.5 rounded-lg bg-indigo-50/80 border border-indigo-200">
                    <span className="text-indigo-900 font-bold text-[11px] flex items-center space-x-1">
                      <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Custodia Física (Stand / Responsable):</span>
                    </span>
                    <span className="font-extrabold text-indigo-950 text-xs">
                      {selectedLaptop.responsable_nombre || 'No asignado'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-semibold">
                    <span className="text-blue-700">Precio Mínimo Autorizado:</span>
                    <span className="text-blue-800 font-extrabold">{formatCurrency(selectedLaptop.precio_minimo)}</span>
                  </div>
                  {hasActiveOffer && (
                    <div className="flex justify-between items-center py-1 px-2 rounded-lg bg-rose-50 border border-rose-200 font-bold">
                      <span className="text-rose-700">🔥 Oferta Liquidación Vigente Autorizada:</span>
                      <span className="text-rose-700 font-black">{formatCurrency(precioOferta)}</span>
                    </div>
                  )}
                  {isAdmin && (
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Costo Total Negocio (Adq. + Gastos):</span>
                      <span>{formatCurrency(parseFloat(selectedLaptop.costo_adquisicion) + parseFloat(selectedLaptop.gastos_adquisicion || 0))}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Vendedor que Concreta la Venta */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-800 block">
                    2. Vendedor que Concreta la Venta * (Gana la comisión y sobreprecio)
                  </label>
                  {currentUser?.rol === 'vendedor' && !isAdmin && (
                    <span className="text-[10px] text-slate-400">Tu usuario activo</span>
                  )}
                </div>

                <select
                  disabled={!isAdmin}
                  value={formData.vendedor_id}
                  onChange={(e) => setFormData({ ...formData, vendedor_id: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 disabled:opacity-85"
                >
                  {vendors.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.nombre} ({v.email})
                    </option>
                  ))}
                </select>

                {/* Banner explicativo de la regla de custodia física */}
                {selectedLaptop && (
                  <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                    <div className="flex items-center space-x-1.5 font-bold text-slate-800">
                      <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>Regla de Custodia Física Confirmada:</span>
                    </div>
                    <p className="leading-tight text-slate-600">
                      La responsabilidad física de este equipo pertenece a <strong>{selectedLaptop.responsable_nombre || 'quien la recibió en su stand'}</strong>.
                      {selectedLaptop.responsable_id && String(selectedLaptop.responsable_id) !== String(formData.vendedor_id) ? (
                        <span className="block mt-1 font-semibold text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200">
                          ⚡ <strong>Venta Cruzada:</strong> La venta y comisiones se computarán a favor de <strong>{vendors.find(v => String(v.id) === String(formData.vendedor_id))?.nombre || 'el vendedor que cerró la venta'}</strong>, manteniendo a {selectedLaptop.responsable_nombre} como responsable histórico de la custodia hasta el momento de la venta.
                        </span>
                      ) : (
                        <span className="block mt-1 text-slate-500">
                          El vendedor que concreta la venta coincide con el custodio del equipo.
                        </span>
                      )}
                    </p>
                  </div>
                )}
              </div>

              {/* Precio Final de Venta */}
              <div>
                <label className="font-bold text-slate-700 flex items-center justify-between mb-1">
                  <span>3. Precio Final Negociado con el Cliente (S/) *</span>
                  {selectedLaptop && (
                    <span className={`text-[11px] font-semibold ${hasActiveOffer ? 'text-rose-600' : 'text-blue-600'}`}>
                      {hasActiveOffer
                        ? `Oferta autorizada: S/ ${precioAutorizadoMin.toFixed(2)}`
                        : `Sugerido (Mínimo): S/ ${parseFloat(selectedLaptop.precio_minimo).toFixed(2)}`}
                    </span>
                  )}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 font-bold text-slate-400">S/</span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder={selectedLaptop ? precioAutorizadoMin.toFixed(2) : "Ej: 950.00"}
                    value={formData.precio_venta_final}
                    onChange={(e) => setFormData({ ...formData, precio_venta_final: e.target.value })}
                    onBlur={() => {
                      const num = parseFloat(formData.precio_venta_final);
                      if (!isNaN(num) && num > 0) {
                        setFormData(prev => ({
                          ...prev,
                          precio_venta_final: num.toFixed(2)
                        }));
                      }
                    }}
                    className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl font-bold text-sm text-slate-900 focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Panel de Cálculo en Vivo de Diferencia de Negociación */}
              {selectedLaptop && precioFinalNum > 0 && (
                <div>
                  {hasActiveOffer && !esMenorAlAutorizado && precioFinalNum <= precioMin && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 mb-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center space-x-1.5">
                          <CheckCircle2 className="w-4 h-4 text-rose-600" />
                          <span>Precio de Oferta en Liquidación Autorizado</span>
                        </span>
                        <span className="text-sm font-black text-rose-700">
                          {formatCurrency(precioFinalNum)}
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-800/90 mt-1">
                        El precio publicado de la campaña ({formatCurrency(precioOferta)}) está autorizado por el administrador y no requiere excepción de precio.
                      </p>
                    </div>
                  )}

                  {precioFinalNum > precioMin && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center space-x-1.5">
                          <CheckCircle2 className="w-4 h-4 text-amber-600" />
                          <span>¡Diferencia para el Vendedor (100%)!</span>
                        </span>
                        <span className="text-sm font-black text-amber-800">
                          +{formatCurrency(diferenciaVendedorCalculada)}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800/80 mt-1">
                        Vendiste por encima del mínimo (S/ {precioMin.toFixed(2)}). Este excedente ingresará directamente a tus incentivos adicionales.
                      </p>
                    </div>
                  )}

                  {esMenorAlAutorizado && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-950 space-y-2">
                      <div className="flex items-start space-x-2">
                        <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-red-700">
                            {hasActiveOffer
                              ? 'Precio por debajo de la oferta de liquidación'
                              : 'Precio por debajo del mínimo autorizado'}
                          </p>
                          <p className="text-[11px] text-red-800/90">
                            {hasActiveOffer
                              ? `El precio autorizado por la liquidación vigente es S/ ${precioAutorizadoMin.toFixed(2)}. No se permite cobrar menos que la oferta sin autorización administrativa.`
                              : `El precio mínimo es S/ ${precioMin.toFixed(2)}. No se permite registrar ventas inferiores sin autorización del administrador.`}
                          </p>
                        </div>
                      </div>

                      <div>
                        <label className="font-bold text-red-900 block mb-1">
                          Motivo obligatorio de la excepción de precio:
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Cliente compra en efectivo al por mayor / Autorizado por el dueño"
                          value={formData.motivo_excepcion}
                          onChange={(e) => setFormData({ ...formData, motivo_excepcion: e.target.value, es_excepcion_precio: true })}
                          className="w-full p-2 bg-white border border-red-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Método de Pago y Fecha */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Método de Pago</label>
                  <select
                    value={formData.metodo_pago}
                    onChange={(e) => setFormData({ ...formData, metodo_pago: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="yape_plin">Yape / Plin</option>
                    <option value="transferencia">Transferencia BCP/BBVA</option>
                    <option value="tarjeta_credito">Tarjeta de Crédito</option>
                    <option value="tarjeta_debito">Tarjeta de Débito</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Fecha de Operación</label>
                  <input
                    type="date"
                    value={formData.fecha_venta}
                    onChange={(e) => setFormData({ ...formData, fecha_venta: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                  />
                </div>
              </div>

              {/* Estado de la Venta */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Estado de la Operación</label>
                {isAdmin ? (
                  <select
                    value={formData.estado}
                    onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  >
                    <option value="pagada">Pagada (Confirmada · Descuenta Inventario)</option>
                    <option value="entregada">Entregada (Confirmada · Descuenta Inventario)</option>
                    <option value="pendiente">Pendiente de Confirmación (Reserva Temporal)</option>
                  </select>
                ) : (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-bold flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Pendiente de Confirmación del Administrador (Reserva Temporal)</span>
                  </div>
                )}
              </div>

              {/* Notas opcionales */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Notas u Observaciones (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej: Incluye funda y mouse de regalo"
                  value={formData.notas}
                  onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              {/* Botones de acción */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-white rounded-xl font-bold shadow-md ${
                    !isAdmin
                      ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
                      : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
                  }`}
                >
                  {!isAdmin
                    ? 'Enviar Venta a Validación'
                    : formData.estado === 'pendiente'
                      ? 'Guardar como Pendiente'
                      : 'Confirmar y Registrar Venta'}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN DE VENTA PENDIENTE (Exclusivo Administrador) */}
      {isAdmin && confirmingSale && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-base text-slate-900">Confirmar Venta Pendiente</h2>
                  <p className="text-[11px] text-slate-500 font-mono">{confirmingSale.codigo_venta}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingSale(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmPendingSale} className="mt-4 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Vendedor:</span>
                  <span className="font-bold text-slate-900">{confirmingSale.vendedor_nombre}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Equipo:</span>
                  <span className="font-bold text-slate-900">{confirmingSale.marca} {confirmingSale.modelo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Serie:</span>
                  <span className="font-mono text-slate-700">{confirmingSale.numero_serie}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Custodia Física:</span>
                  <span className="font-semibold text-indigo-700">{confirmingSale.responsable_nombre || 'Sin asignar'}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200">
                  <span className="text-slate-500">Precio Mínimo:</span>
                  <span className="font-semibold text-slate-700">{formatCurrency(confirmingSale.precio_minimo_hist)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Precio Final Venta:</span>
                  <span className="font-black text-sm text-emerald-700">{formatCurrency(confirmingSale.precio_venta_final)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Diferencia Vendedor:</span>
                  <span className="font-bold text-amber-700">{formatCurrency(confirmingSale.diferencia_vendedor)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Método de Pago:</span>
                  <span className="uppercase font-bold text-slate-700">{confirmingSale.metodo_pago?.replace('_', ' ')}</span>
                </div>
                {confirmingSale.notas && (
                  <div className="pt-1.5 border-t border-slate-200 text-[11px] text-slate-600">
                    <span className="font-bold text-slate-700">Notas:</span> {confirmingSale.notas}
                  </div>
                )}
              </div>

              {confirmingSale.es_excepcion_precio && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 space-y-1">
                  <div className="flex items-center space-x-1.5 font-extrabold text-rose-700">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Excepción de Precio por Autorizar</span>
                  </div>
                  <p className="text-[11px] text-rose-900">
                    <strong>Motivo indicado:</strong> {confirmingSale.motivo_excepcion || 'Sin motivo especificado'}
                  </p>
                  <p className="text-[10px] text-rose-700">
                    Al confirmar esta operación quedarás registrado como autorizador de la excepción.
                  </p>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Estado Final al Confirmar:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmTargetStatus('pagada')}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs transition-all ${
                      confirmTargetStatus === 'pagada'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ✓ Pagada
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmTargetStatus('entregada')}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs transition-all ${
                      confirmTargetStatus === 'entregada'
                        ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ✓ Entregada
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Observación de Confirmación (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej: Pago verificado en Yape / Boleta emitida"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                Al confirmar, la laptop pasará a estado <strong>VENDIDA</strong> (descontada definitivamente del inventario y catálogo público) y se actualizarán las comisiones del vendedor.
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setConfirmingSale(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={confirmSubmitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50"
                >
                  {confirmSubmitting ? 'Confirmando...' : 'Confirmar y Descontar Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

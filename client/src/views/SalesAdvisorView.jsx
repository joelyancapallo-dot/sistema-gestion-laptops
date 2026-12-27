import React, { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Wallet,
  GraduationCap,
  BarChart3,
  Bot,
  FileDown,
  Maximize2,
  Minimize2,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Award,
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  Scale,
  Copy,
  Check,
  ExternalLink,
  PlusCircle,
  RotateCcw,
  Store,
  SlidersHorizontal,
  Loader2,
  Info
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { formatCurrency } from '../utils/formatters';
import {
  USE_PROFILES,
  DEMO_LAPTOPS,
  evaluateLaptop,
  generateComparisonVerdict,
  buildExternalAIPrompt
} from '../utils/hardwareAnalyzer';
import ComponentEducationDeck from '../components/ComponentEducationDeck';
import CustomerTakeawaySheet from '../components/CustomerTakeawaySheet';

const STEPS = [
  { id: 1, title: 'Presupuesto', subtitle: 'Mejor calidad-precio', icon: Wallet },
  { id: 2, title: 'Aprende', subtitle: 'Componentes y pizarra', icon: GraduationCap },
  { id: 3, title: 'Comparar Datos', subtitle: 'CPU, RAM y SSD', icon: BarChart3 },
  { id: 4, title: 'Respaldo IA', subtitle: 'Veredicto objetivo', icon: Bot },
  { id: 5, title: 'Tu Hoja', subtitle: 'Llevar PDF / WhatsApp', icon: FileDown }
];

const QUICK_BUDGETS = [1200, 1600, 2000, 2500, 3200, 4200];

const DEFAULT_COMPETITOR = {
  id: 'competitor-custom',
  marca: 'Otra Tienda',
  modelo: 'Laptop Referencia (Ej. Mall)',
  condicion: 'nueva',
  procesador: 'Intel Core i3-1215U (12va Gen)',
  ram: '8GB DDR4 2666MHz',
  almacenamiento: '256GB SSD',
  pantalla: '15.6" HD',
  precio_sugerido: 1899,
  isCompetitor: true
};

export default function SalesAdvisorView({
  laptops = [],
  currentUser,
  initialLaptopId = null
}) {
  // Estado del asistente paso a paso
  const [step, setStep] = useState(1);
  const [presentationMode, setPresentationMode] = useState(false);

  // Paso 1: Datos del cliente y presupuesto
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [budget, setBudget] = useState(2000);
  const [profileId, setProfileId] = useState('estudio');
  const [includeReserved, setIncludeReserved] = useState(false);

  // Selección de laptops (Opción A = Recomendada, Opción B = Comparación)
  const [selectedIdA, setSelectedIdA] = useState(initialLaptopId || null);
  const [compareModeB, setCompareModeB] = useState('stock'); // 'stock' | 'competitor'
  const [selectedIdB, setSelectedIdB] = useState(null);
  const [competitorLaptop, setCompetitorLaptop] = useState(DEFAULT_COMPETITOR);

  // Ajustes finos de ficha técnica (ej. especificar DDR4/DDR5, MHz o precio cotizado al cliente)
  const [overridesA, setOverridesA] = useState({ ramType: '', ramMhz: '', storageType: '', customPrice: '' });
  const [overridesB, setOverridesB] = useState({ ramType: '', ramMhz: '', storageType: '', customPrice: '' });
  const [showFineTune, setShowFineTune] = useState(false);

  // Paso 2: Dibujo de la "Hoja en Blanco"
  const [whiteboardImage, setWhiteboardImage] = useState(null);

  // Paso 4: Respaldo IA
  const [promptCopied, setPromptCopied] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiVerdictText, setAiVerdictText] = useState('');
  const [aiStatusMsg, setAiStatusMsg] = useState('');

  // Paso 5: Nota personalizada para la hoja
  const [advisorNotes, setAdvisorNotes] = useState(
    'Equipo verificado frente a ti. Incluye cargador original y asesoría post-venta.'
  );

  // Filtrar inventario seguro para mostrar al cliente (jamás se usan campos de costo)
  const availableStock = useMemo(() => {
    const validStates = includeReserved ? ['disponible', 'reservada'] : ['disponible'];
    const filtered = (laptops || []).filter((l) => validStates.includes(l.estado));
    return filtered.length > 0 ? filtered : DEMO_LAPTOPS;
  }, [laptops, includeReserved]);

  const usingDemoData = useMemo(() => {
    const validStates = includeReserved ? ['disponible', 'reservada'] : ['disponible'];
    return !(laptops || []).some((l) => validStates.includes(l.estado));
  }, [laptops, includeReserved]);

  // Evaluar y ordenar todas las laptops del stock según presupuesto y uso del cliente
  const rankedEvaluations = useMemo(() => {
    return availableStock
      .map((laptop) => evaluateLaptop(laptop, budget, profileId))
      .sort((a, b) => b.recommendationScore - a.recommendationScore);
  }, [availableStock, budget, profileId]);

  // Sincronizar selección inicial cuando cambie inventario o initialLaptopId
  useEffect(() => {
    if (initialLaptopId && availableStock.some((l) => String(l.id) === String(initialLaptopId))) {
      setSelectedIdA(initialLaptopId);
      return;
    }
    if (!selectedIdA && rankedEvaluations.length > 0) {
      setSelectedIdA(rankedEvaluations[0].laptop.id);
    } else if (selectedIdA && !availableStock.some((l) => String(l.id) === String(selectedIdA))) {
      setSelectedIdA(rankedEvaluations[0]?.laptop?.id || null);
    }
  }, [availableStock, rankedEvaluations, selectedIdA, initialLaptopId]);

  useEffect(() => {
    if (compareModeB === 'stock') {
      if (!selectedIdB || String(selectedIdB) === String(selectedIdA)) {
        const second = rankedEvaluations.find((ev) => String(ev.laptop.id) !== String(selectedIdA));
        if (second) setSelectedIdB(second.laptop.id);
      }
    }
  }, [compareModeB, selectedIdA, selectedIdB, rankedEvaluations]);

  // Evaluaciones vivas de Opción A y Opción B (con overrides opcionales)
  const evalA = useMemo(() => {
    const raw = availableStock.find((l) => String(l.id) === String(selectedIdA)) || rankedEvaluations[0]?.laptop;
    if (!raw) return null;
    const laptopWithPrice = overridesA.customPrice
      ? { ...raw, customClientPrice: overridesA.customPrice }
      : raw;
    return evaluateLaptop(laptopWithPrice, budget, profileId, {
      ramType: overridesA.ramType || undefined,
      ramMhz: overridesA.ramMhz ? Number(overridesA.ramMhz) : undefined,
      storageType: overridesA.storageType || undefined
    });
  }, [availableStock, selectedIdA, rankedEvaluations, budget, profileId, overridesA]);

  const evalB = useMemo(() => {
    if (compareModeB === 'competitor') {
      return evaluateLaptop(competitorLaptop, budget, profileId, {
        ramType: overridesB.ramType || undefined,
        ramMhz: overridesB.ramMhz ? Number(overridesB.ramMhz) : undefined,
        storageType: overridesB.storageType || undefined
      });
    }
    const raw = availableStock.find((l) => String(l.id) === String(selectedIdB));
    if (!raw) return null;
    const laptopWithPrice = overridesB.customPrice
      ? { ...raw, customClientPrice: overridesB.customPrice }
      : raw;
    return evaluateLaptop(laptopWithPrice, budget, profileId, {
      ramType: overridesB.ramType || undefined,
      ramMhz: overridesB.ramMhz ? Number(overridesB.ramMhz) : undefined,
      storageType: overridesB.storageType || undefined
    });
  }, [compareModeB, competitorLaptop, availableStock, selectedIdB, budget, profileId, overridesB]);

  // Veredicto objetivo de comparación
  const verdict = useMemo(() => {
    if (!evalA || !evalB) return null;
    return generateComparisonVerdict(evalA, evalB, budget, profileId);
  }, [evalA, evalB, budget, profileId]);

  // Prompt objetivo para IA externa
  const externalPrompt = useMemo(() => {
    if (!evalA) return '';
    return buildExternalAIPrompt({
      clientName,
      budget,
      profileId,
      evalA,
      evalB
    });
  }, [clientName, budget, profileId, evalA, evalB]);

  // Datos para el gráfico comparativo de Recharts
  const comparisonChartData = useMemo(() => {
    if (!evalA || !evalB) return [];
    const nameA = `${evalA.laptop.marca} ${evalA.laptop.modelo}`.slice(0, 22);
    const nameB = `${evalB.laptop.marca} ${evalB.laptop.modelo}`.slice(0, 22);
    return [
      { metric: 'Procesador', [nameA]: evalA.cpu.score, [nameB]: evalB.cpu.score },
      { metric: 'Memoria RAM', [nameA]: evalA.ram.score, [nameB]: evalB.ram.score },
      { metric: 'Disco SSD', [nameA]: evalA.storage.score, [nameB]: evalB.storage.score },
      { metric: 'Pantalla', [nameA]: evalA.screen.score, [nameB]: evalB.screen.score },
      { metric: 'Calidad-Precio', [nameA]: evalA.valueScore, [nameB]: evalB.valueScore }
    ];
  }, [evalA, evalB]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(externalPrompt);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    } catch {
      alert('Copia el texto manualmente desde el cuadro de abajo.');
    }
  };

  const handleOpenExternalAI = async (provider) => {
    try {
      await navigator.clipboard.writeText(externalPrompt);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 3000);
    } catch (_) {}

    if (provider === 'chatgpt') {
      const q = encodeURIComponent(externalPrompt);
      window.open(`https://chatgpt.com/?q=${q}`, '_blank', 'noopener,noreferrer');
    } else {
      window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
    }
  };

  const handleConsultBuiltInAI = async () => {
    if (!externalPrompt) return;
    try {
      setAiLoading(true);
      setAiStatusMsg('');
      const res = await fetch('/api/advisor/ai-verdict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: externalPrompt })
      });
      const data = await res.json();
      if (res.ok && data.configured && data.verdict) {
        setAiVerdictText(data.verdict);
        setAiStatusMsg(`Respuesta generada en vivo por ${data.provider || 'IA'}.`);
      } else {
        setAiStatusMsg(
          data.message ||
            'La clave API directa no está configurada en el servidor. Usa los botones "Abrir en ChatGPT" o "Abrir en Gemini" (el prompt ya está listo y copiado) para consultarlo en vivo frente al cliente.'
        );
      }
    } catch (err) {
      setAiStatusMsg('No se pudo conectar al servicio directo de IA. Usa los botones de ChatGPT o Gemini de abajo.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleResetSession = () => {
    setClientName('');
    setClientPhone('');
    setBudget(2000);
    setProfileId('estudio');
    setOverridesA({ ramType: '', ramMhz: '', storageType: '', customPrice: '' });
    setOverridesB({ ramType: '', ramMhz: '', storageType: '', customPrice: '' });
    setWhiteboardImage(null);
    setAiVerdictText('');
    setAiStatusMsg('');
    setStep(1);
  };

  const activeProfile = USE_PROFILES.find((p) => p.id === profileId) || USE_PROFILES[0];

  const containerClasses = presentationMode
    ? 'fixed inset-0 z-50 bg-slate-100 overflow-y-auto p-4 sm:p-6 lg:p-8'
    : 'space-y-5';

  return (
    <div className={containerClasses}>
      <div className={presentationMode ? 'max-w-6xl mx-auto space-y-5' : 'space-y-5'}>
        {/* ==================== BARRA SUPERIOR DEL ASESOR ==================== */}
        <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                    Asesor Interactivo de Ventas
                  </h1>
                  <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold uppercase">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Modo Cliente Seguro (Costos Ocultos)</span>
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Presenta paso a paso, enseña los componentes con claridad y entrega al cliente su hoja resumen personalizada.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetSession}
                className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                title="Empezar nueva asesoría para otro cliente"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Nuevo Cliente</span>
              </button>

              <button
                type="button"
                onClick={() => setPresentationMode(!presentationMode)}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shadow-sm ${
                  presentationMode
                    ? 'bg-slate-900 hover:bg-slate-800 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {presentationMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{presentationMode ? 'Salir de Pantalla Completa' : 'Modo Cliente (Pantalla Completa)'}</span>
              </button>
            </div>
          </div>

          {/* Stepper interactivo de 5 pasos */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isCurrent = step === s.id;
              const isDone = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center space-x-2.5 px-3 py-2.5 rounded-xl border text-left transition-all ${
                    isCurrent
                      ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                      : isDone
                      ? 'bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-black ${
                      isCurrent
                        ? 'bg-blue-500 text-white'
                        : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-500 border border-slate-200'
                    }`}
                  >
                    {isDone ? <Check className="w-4 h-4" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <p className={`text-xs font-extrabold truncate ${isCurrent ? 'text-white' : 'text-slate-800'}`}>
                      {s.id}. {s.title}
                    </p>
                    <p className={`text-[10px] truncate ${isCurrent ? 'text-slate-300' : 'text-slate-500'}`}>
                      {s.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ==================== PASO 1: PRESUPUESTO Y RECOMENDACIÓN ==================== */}
        {step === 1 && (
          <div className="space-y-5">
            {/* Panel de Preguntas al Cliente */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Presupuesto */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-blue-600" />
                      1. ¿Cuál es el presupuesto aproximado del cliente?
                    </label>
                    <div className="flex items-center space-x-1.5 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-xl">
                      <span className="text-xs font-bold text-blue-700">S/</span>
                      <input
                        type="number"
                        min={500}
                        max={15000}
                        step={50}
                        value={budget}
                        onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))}
                        className="w-24 bg-transparent text-lg font-black text-blue-900 outline-none text-right"
                      />
                    </div>
                  </div>

                  <input
                    type="range"
                    min={800}
                    max={6000}
                    step={50}
                    value={Math.min(6000, Math.max(800, budget))}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_BUDGETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setBudget(amt)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          budget === amt
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50'
                        }`}
                      >
                        S/ {amt.toLocaleString('es-PE')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Nombre del cliente */}
                <div className="lg:col-span-5 space-y-3 bg-slate-50 rounded-xl p-4 border border-slate-200">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      Nombre del cliente (para personalizar su hoja)
                    </label>
                    <input
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Ej: Carlos Mendoza"
                      className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none"
                    />
                  </div>
                  <label className="flex items-center space-x-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeReserved}
                      onChange={(e) => setIncludeReserved(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Incluir también equipos reservados temporalmente</span>
                  </label>
                </div>
              </div>

              {/* Perfil de Uso */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <label className="text-sm font-extrabold text-slate-900 block">
                  2. ¿Para qué la va a usar principalmente?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {USE_PROFILES.map((p) => {
                    const active = profileId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setProfileId(p.id)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
                            : 'bg-white border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <p className={`text-xs font-extrabold ${active ? 'text-blue-900' : 'text-slate-800'}`}>
                          {p.shortLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{p.description}</p>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-600 bg-blue-50/60 border border-blue-100 rounded-xl px-3.5 py-2 flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    <strong>Recomendación técnica para {activeProfile.label}:</strong> {activeProfile.idealSpecs}
                  </span>
                </p>
              </div>
            </div>

            {/* Banner si usa datos demo */}
            {usingDemoData && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-center justify-between gap-2">
                <span>
                  ℹ️ No hay laptops con estado <strong>"disponible"</strong> en el inventario ahora mismo. Mostrando equipos de demostración para que puedas usar la presentación igualmente.
                </span>
              </div>
            )}

            {/* Resultados: Mejores Laptops Calidad-Precio del Inventario */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-blue-600" />
                  Mejores Opciones Calidad-Precio para {formatCurrency(budget)}
                </h2>
                <span className="text-xs text-slate-500 font-semibold">
                  Mostrando {Math.min(6, rankedEvaluations.length)} de {rankedEvaluations.length} equipos en stock
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {rankedEvaluations.slice(0, 6).map((ev, index) => {
                  const isTopPick = index === 0;
                  const isSelectedA = evalA && String(evalA.laptop.id) === String(ev.laptop.id);
                  const isSelectedB = compareModeB === 'stock' && evalB && String(evalB.laptop.id) === String(ev.laptop.id);
                  const photo =
                    ev.laptop.foto_portada ||
                    (Array.isArray(ev.laptop.imagenes) && ev.laptop.imagenes[0]?.url) ||
                    null;

                  return (
                    <div
                      key={ev.laptop.id}
                      className={`bg-white rounded-2xl border-2 p-4 flex flex-col justify-between transition-all shadow-sm ${
                        isSelectedA
                          ? 'border-blue-600 ring-4 ring-blue-100'
                          : isTopPick
                          ? 'border-emerald-400'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Etiquetas superiores */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          {isTopPick ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase">
                              <Award className="w-3 h-3" />
                              <span>#1 Mejor Calidad-Precio</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                              Opción #{index + 1}
                            </span>
                          )}

                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              ev.budgetFit === 'en_presupuesto'
                                ? 'bg-blue-100 text-blue-700'
                                : ev.budgetFit === 'economica'
                                ? 'bg-emerald-100 text-emerald-700'
                                : ev.budgetFit === 'estirando'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {ev.budgetFit === 'en_presupuesto'
                              ? 'Calza perfecto'
                              : ev.budgetFit === 'economica'
                              ? `Ahorras ${formatCurrency(Math.abs(ev.budgetDiff))}`
                              : ev.budgetFit === 'estirando'
                              ? `+${formatCurrency(ev.budgetDiff)} extra`
                              : 'Mayor gama'}
                          </span>
                        </div>

                        {/* Foto + Título + Precio */}
                        <div className="flex items-start gap-3">
                          {photo ? (
                            <img
                              src={photo}
                              alt={ev.laptop.modelo}
                              className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-50"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <Monitor className="w-7 h-7" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold uppercase text-slate-400">
                              {ev.laptop.marca} • {ev.laptop.condicion === 'nueva' ? 'Nueva' : 'Seminueva'}
                            </p>
                            <h3 className="text-sm font-black text-slate-900 leading-tight truncate">
                              {ev.laptop.modelo}
                            </h3>
                            <p className="text-xl font-black text-blue-700 mt-1">
                              {formatCurrency(ev.price)}
                            </p>
                          </div>
                        </div>

                        {/* Especificaciones resumidas */}
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                          <div className="truncate">
                            <span className="text-slate-400 font-semibold">CPU:</span>{' '}
                            <strong className="text-slate-800">{ev.cpu.tier}</strong>
                          </div>
                          <div className="truncate">
                            <span className="text-slate-400 font-semibold">RAM:</span>{' '}
                            <strong className="text-slate-800">{ev.ram.gb}GB</strong>
                          </div>
                          <div className="truncate">
                            <span className="text-slate-400 font-semibold">Disco:</span>{' '}
                            <strong className="text-slate-800">{ev.storage.capacityLabel}</strong>
                          </div>
                          <div className="truncate">
                            <span className="text-slate-400 font-semibold">Gen:</span>{' '}
                            <strong className="text-slate-800">{ev.cpu.genLabel}</strong>
                          </div>
                        </div>

                        {/* Barras rápidas */}
                        <div className="space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-semibold">Rendimiento ({activeProfile.shortLabel})</span>
                            <span className="font-black text-slate-800">{ev.performanceScore}/100</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="bg-blue-600 h-full rounded-full" style={{ width: `${ev.performanceScore}%` }} />
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <span className="text-slate-500 font-semibold">Índice Calidad-Precio</span>
                            <span className="font-black text-emerald-700">{ev.valueScore}/100</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${ev.valueScore}%` }} />
                          </div>
                        </div>
                      </div>

                      {/* Botones de selección */}
                      <div className="grid grid-cols-2 gap-2 pt-4 mt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setSelectedIdA(ev.laptop.id)}
                          className={`py-2 px-2.5 rounded-xl text-xs font-extrabold transition-colors ${
                            isSelectedA
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                          }`}
                        >
                          {isSelectedA ? '✓ Recomendada (A)' : 'Recomendar (A)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCompareModeB('stock');
                            setSelectedIdB(ev.laptop.id);
                          }}
                          disabled={isSelectedA}
                          className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-colors ${
                            isSelectedB
                              ? 'bg-slate-800 text-white'
                              : isSelectedA
                              ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {isSelectedB ? '✓ Comparando (B)' : 'Comparar (B)'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== PASO 2: ENSEÑAR COMPONENTES Y PIZARRA ==================== */}
        {step === 2 && (
          <ComponentEducationDeck
            selectedEval={evalA}
            whiteboardImage={whiteboardImage}
            onSaveWhiteboard={setWhiteboardImage}
          />
        )}

        {/* ==================== PASO 3: COMPARAR CON DATOS REALES ==================== */}
        {step === 3 && evalA && (
          <div className="space-y-5">
            {/* Selector de qué comparar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Scale className="w-5 h-5 text-blue-600" />
                    Comparativa Técnica con Datos Reales
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Compara tu recomendación contra otro equipo de tu stock o contra una laptop que el cliente vio en otra tienda.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCompareModeB('stock')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        compareModeB === 'stock' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Otra de mi Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareModeB('competitor')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${
                        compareModeB === 'competitor' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Laptop de Otra Tienda</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFineTune(!showFineTune)}
                    className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      showFineTune
                        ? 'bg-blue-50 border-blue-300 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Ajustar MHz / DDR / Precio</span>
                  </button>
                </div>
              </div>

              {/* Selectores A y B */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-2">
                  <label className="text-[11px] font-extrabold uppercase text-blue-800 block">
                    Opción A — Tu Recomendación Principal
                  </label>
                  <select
                    value={evalA.laptop.id}
                    onChange={(e) => setSelectedIdA(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-blue-200 text-xs font-bold text-slate-900 outline-none"
                  >
                    {rankedEvaluations.map((ev) => (
                      <option key={ev.laptop.id} value={ev.laptop.id}>
                        {ev.laptop.marca} {ev.laptop.modelo} — {formatCurrency(ev.price)} ({ev.cpu.tier}, {ev.ram.gb}GB)
                      </option>
                    ))}
                  </select>

                  {showFineTune && (
                    <div className="grid grid-cols-3 gap-2 pt-2">
                      <select
                        value={overridesA.ramType}
                        onChange={(e) => setOverridesA((p) => ({ ...p, ramType: e.target.value }))}
                        className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                      >
                        <option value="">RAM Auto</option>
                        <option value="DDR4">DDR4</option>
                        <option value="DDR5">DDR5</option>
                      </select>
                      <select
                        value={overridesA.ramMhz}
                        onChange={(e) => setOverridesA((p) => ({ ...p, ramMhz: e.target.value }))}
                        className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                      >
                        <option value="">MHz Auto</option>
                        <option value="2666">2666 MHz</option>
                        <option value="3200">3200 MHz</option>
                        <option value="4800">4800 MHz</option>
                        <option value="5600">5600 MHz</option>
                      </select>
                      <input
                        type="number"
                        placeholder="Precio S/"
                        value={overridesA.customPrice}
                        onChange={(e) => setOverridesA((p) => ({ ...p, customPrice: e.target.value }))}
                        className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                      />
                    </div>
                  )}
                </div>

                {/* Selector Opción B */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <label className="text-[11px] font-extrabold uppercase text-slate-700 block">
                    {compareModeB === 'competitor'
                      ? 'Opción B — Laptop de Competencia / Referencia'
                      : 'Opción B — Segundo Equipo para Comparar'}
                  </label>

                  {compareModeB === 'stock' ? (
                    <>
                      <select
                        value={evalB?.laptop?.id || ''}
                        onChange={(e) => setSelectedIdB(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-900 outline-none"
                      >
                        {rankedEvaluations
                          .filter((ev) => String(ev.laptop.id) !== String(evalA.laptop.id))
                          .map((ev) => (
                            <option key={ev.laptop.id} value={ev.laptop.id}>
                              {ev.laptop.marca} {ev.laptop.modelo} — {formatCurrency(ev.price)} ({ev.cpu.tier}, {ev.ram.gb}GB)
                            </option>
                          ))}
                      </select>
                      {showFineTune && (
                        <div className="grid grid-cols-3 gap-2 pt-2">
                          <select
                            value={overridesB.ramType}
                            onChange={(e) => setOverridesB((p) => ({ ...p, ramType: e.target.value }))}
                            className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                          >
                            <option value="">RAM Auto</option>
                            <option value="DDR4">DDR4</option>
                            <option value="DDR5">DDR5</option>
                          </select>
                          <select
                            value={overridesB.ramMhz}
                            onChange={(e) => setOverridesB((p) => ({ ...p, ramMhz: e.target.value }))}
                            className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                          >
                            <option value="">MHz Auto</option>
                            <option value="2400">2400 MHz</option>
                            <option value="2666">2666 MHz</option>
                            <option value="3200">3200 MHz</option>
                            <option value="4800">4800 MHz</option>
                          </select>
                          <input
                            type="number"
                            placeholder="Precio S/"
                            value={overridesB.customPrice}
                            onChange={(e) => setOverridesB((p) => ({ ...p, customPrice: e.target.value }))}
                            className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Marca / Tienda"
                        value={competitorLaptop.marca}
                        onChange={(e) => setCompetitorLaptop((p) => ({ ...p, marca: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                      />
                      <input
                        type="text"
                        placeholder="Modelo"
                        value={competitorLaptop.modelo}
                        onChange={(e) => setCompetitorLaptop((p) => ({ ...p, modelo: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold"
                      />
                      <input
                        type="number"
                        placeholder="Precio S/"
                        value={competitorLaptop.precio_sugerido}
                        onChange={(e) =>
                          setCompetitorLaptop((p) => ({ ...p, precio_sugerido: Number(e.target.value) || 0 }))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-rose-700"
                      />
                      <input
                        type="text"
                        placeholder="Procesador (ej: Core i3-1215U)"
                        value={competitorLaptop.procesador}
                        onChange={(e) => setCompetitorLaptop((p) => ({ ...p, procesador: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="RAM (ej: 8GB DDR4 2666MHz)"
                        value={competitorLaptop.ram}
                        onChange={(e) => setCompetitorLaptop((p) => ({ ...p, ram: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Disco (ej: 256GB SSD / 1TB HDD)"
                        value={competitorLaptop.almacenamiento}
                        onChange={(e) => setCompetitorLaptop((p) => ({ ...p, almacenamiento: e.target.value }))}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Gráfico de Barras + Tabla Cara a Cara */}
            {evalB && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Gráfico visual Recharts */}
                <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h4 className="text-sm font-extrabold text-slate-900 mb-1">
                    Comparación Visual de Rendimiento (0 a 100 pts)
                  </h4>
                  <p className="text-xs text-slate-500 mb-4">
                    Puntuación objetiva por componente y relación calidad-precio para {activeProfile.label}.
                  </p>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonChartData} margin={{ top: 10, right: 12, left: -15, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#475569', fontWeight: 700 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '12px',
                            border: '1px solid #e2e8f0',
                            fontSize: '12px',
                            fontWeight: 600
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700 }} />
                        <Bar
                          dataKey={`${evalA.laptop.marca} ${evalA.laptop.modelo}`.slice(0, 22)}
                          fill="#2563eb"
                          radius={[6, 6, 0, 0]}
                        />
                        <Bar
                          dataKey={`${evalB.laptop.marca} ${evalB.laptop.modelo}`.slice(0, 22)}
                          fill="#94a3b8"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Tabla técnica detallada fácil de leer */}
                <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
                  <h4 className="text-sm font-extrabold text-slate-900 mb-3">
                    Datos Exactos Frente a Frente
                  </h4>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left">
                        <th className="py-2 pr-2 text-slate-400 font-bold uppercase text-[10px]">Componente</th>
                        <th className="py-2 px-2 text-blue-700 font-black">
                          {evalA.laptop.marca} {evalA.laptop.modelo}
                        </th>
                        <th className="py-2 pl-2 text-slate-600 font-bold">
                          {evalB.laptop.marca} {evalB.laptop.modelo}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2.5 pr-2 font-bold text-slate-500">Precio</td>
                        <td className="py-2.5 px-2 font-black text-blue-700 text-sm">{formatCurrency(evalA.price)}</td>
                        <td className="py-2.5 pl-2 font-bold text-slate-700 text-sm">{formatCurrency(evalB.price)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-2 font-bold text-slate-500">Procesador</td>
                        <td className="py-2.5 px-2">
                          <span className="font-bold text-slate-900 block">{evalA.cpu.raw}</span>
                          <span className="text-[10px] text-blue-600 font-bold">
                            {evalA.cpu.genLabel} • ~{evalA.cpu.estimatedCores} núcleos ({evalA.cpu.score} pts)
                          </span>
                        </td>
                        <td className="py-2.5 pl-2">
                          <span className="font-semibold text-slate-700 block">{evalB.cpu.raw}</span>
                          <span className="text-[10px] text-slate-500">
                            {evalB.cpu.genLabel} • ~{evalB.cpu.estimatedCores} núcleos ({evalB.cpu.score} pts)
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-2 font-bold text-slate-500">RAM y Velocidad</td>
                        <td className="py-2.5 px-2">
                          <span className="font-bold text-slate-900 block">
                            {evalA.ram.gb}GB {evalA.ram.ddr}
                          </span>
                          <span className="text-[10px] text-emerald-700 font-bold">
                            {evalA.ram.mhz} MHz {evalA.ram.dualChannel ? '• Dual Channel' : ''}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2">
                          <span className="font-semibold text-slate-700 block">
                            {evalB.ram.gb}GB {evalB.ram.ddr}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {evalB.ram.mhz} MHz {evalB.ram.dualChannel ? '• Dual Channel' : ''}
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-2 font-bold text-slate-500">Almacenamiento</td>
                        <td className="py-2.5 px-2">
                          <span className="font-bold text-slate-900 block">
                            {evalA.storage.capacityLabel} {evalA.storage.type}
                          </span>
                          <span className="text-[10px] text-violet-700 font-bold">
                            ~{evalA.storage.readSpeedMBs} MB/s • Enciende en ~{evalA.storage.bootSeconds}s
                          </span>
                        </td>
                        <td className="py-2.5 pl-2">
                          <span className="font-semibold text-slate-700 block">
                            {evalB.storage.capacityLabel} {evalB.storage.type}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            ~{evalB.storage.readSpeedMBs} MB/s • Enciende en ~{evalB.storage.bootSeconds}s
                          </span>
                        </td>
                      </tr>
                      <tr className="bg-emerald-50/50">
                        <td className="py-2.5 pr-2 font-extrabold text-emerald-900">Calidad-Precio</td>
                        <td className="py-2.5 px-2 font-black text-emerald-700 text-sm">
                          {evalA.valueScore}/100{' '}
                          <span className="text-[10px] font-semibold block">
                            ({evalA.ptsPer100Soles} pts por cada S/ 100)
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 font-bold text-slate-700 text-sm">
                          {evalB.valueScore}/100{' '}
                          <span className="text-[10px] font-normal block">
                            ({evalB.ptsPer100Soles} pts por cada S/ 100)
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== PASO 4: RESPALDO DE INTELIGENCIA ARTIFICIAL ==================== */}
        {step === 4 && evalA && (
          <div className="space-y-5">
            {/* Veredicto Técnico Automático */}
            {verdict && (
              <div className="bg-white rounded-2xl border-2 border-emerald-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold uppercase">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Análisis Objetivo Basado en Datos</span>
                    </span>
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 mt-2">
                      {verdict.headline}
                    </h3>
                  </div>
                  <div className="bg-emerald-600 text-white px-4 py-2.5 rounded-2xl text-center shrink-0">
                    <p className="text-[10px] font-bold uppercase text-emerald-100">Puntaje Ganador</p>
                    <p className="text-2xl font-black">{verdict.winner.valueScore}/100</p>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
                  {verdict.summary}
                </p>

                <div className="space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Por qué los números respaldan esta recomendación:
                  </p>
                  <ul className="space-y-2">
                    {verdict.reasons.map((r, i) => (
                      <li
                        key={i}
                        className="flex items-start space-x-2.5 text-xs sm:text-sm text-slate-800 bg-emerald-50/50 border border-emerald-100 p-3 rounded-xl"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950">
                  <strong>🤝 Nota de transparencia total:</strong> {verdict.honestNote}
                </div>
              </div>
            )}

            {/* Segunda Opinión con IA Externa (ChatGPT / Gemini) en vivo frente al cliente */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Bot className="w-5 h-5 text-indigo-600" />
                    ¿Quieres una "Segunda Opinión" de la IA frente al cliente?
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Generamos automáticamente una consulta 100% imparcial con los datos reales para que el cliente vea que la IA confirma tu recomendación sin trucos.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConsultBuiltInAI}
                    disabled={aiLoading}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-60"
                  >
                    {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>Consultar IA Integrada</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenExternalAI('chatgpt')}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir en ChatGPT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenExternalAI('gemini')}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Copiar y Abrir Gemini</span>
                  </button>
                </div>
              </div>

              {/* Prompt Imparcial Visible (Transparencia frente al cliente) */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase text-slate-500">
                    Pregunta Imparcial Generada (puedes leerla con el cliente):
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="inline-flex items-center space-x-1 text-xs font-bold text-blue-600 hover:text-blue-800"
                  >
                    {promptCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{promptCopied ? '¡Copiado al portapapeles!' : 'Copiar pregunta'}</span>
                  </button>
                </div>
                <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto bg-white p-3 rounded-lg border border-slate-200">
                  {externalPrompt}
                </pre>
              </div>

              {aiStatusMsg && (
                <div className="text-xs bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-xl px-4 py-2.5 font-medium">
                  {aiStatusMsg}
                </div>
              )}

              {/* Área de conclusión IA (se llena sola con IA integrada o pegando la respuesta de Gemini/ChatGPT) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  Conclusión de la IA (opcional — si la completas, aparecerá impresa en la Hoja del Cliente):
                </label>
                <textarea
                  rows={3}
                  value={aiVerdictText}
                  onChange={(e) => setAiVerdictText(e.target.value)}
                  placeholder="Si consultaste en ChatGPT o Gemini frente al cliente, puedes pegar aquí el resumen de 3 líneas para que el cliente se lo lleve en su hoja..."
                  className="w-full p-3 text-xs rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* ==================== PASO 5: HOJA PARA LLEVAR ==================== */}
        {step === 5 && (
          <CustomerTakeawaySheet
            clientName={clientName}
            clientPhone={clientPhone}
            onChangeClientPhone={setClientPhone}
            budget={budget}
            profileId={profileId}
            evalA={evalA}
            evalB={evalB}
            verdict={verdict}
            aiVerdictText={aiVerdictText}
            advisorNotes={advisorNotes}
            onChangeAdvisorNotes={setAdvisorNotes}
            whiteboardImage={whiteboardImage}
            currentUser={currentUser}
          />
        )}

        {/* ==================== BARRA DE NAVEGACIÓN INFERIOR ==================== */}
        <div className="no-print flex items-center justify-between bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className={`inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              step === 1
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Paso Anterior</span>
          </button>

          <div className="hidden sm:flex items-center space-x-2 text-xs text-slate-500 font-semibold">
            <span>Paso {step} de {STEPS.length}:</span>
            <strong className="text-slate-900">{STEPS[step - 1]?.title}</strong>
          </div>

          {step < STEPS.length ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
              className="inline-flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition-colors"
            >
              <span>Siguiente: {STEPS[step]?.title}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition-colors"
            >
              <FileDown className="w-4 h-4" />
              <span>Imprimir / Guardar PDF</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

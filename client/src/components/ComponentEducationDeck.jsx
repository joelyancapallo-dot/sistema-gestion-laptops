import React, { useState, useEffect } from 'react';
import {
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  PenTool,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Zap,
  Layers,
  Info
} from 'lucide-react';
import InteractiveWhiteboard from './InteractiveWhiteboard';

const LESSONS = [
  { id: 'cpu', label: '1. Procesador', subtitle: 'El Cerebro', icon: Cpu, color: 'blue' },
  { id: 'ram', label: '2. Memoria RAM', subtitle: 'Mesa de Trabajo', icon: MemoryStick, color: 'emerald' },
  { id: 'ssd', label: '3. Disco SSD', subtitle: 'Velocidad Real', icon: HardDrive, color: 'violet' },
  { id: 'screen', label: '4. Pantalla y Video', subtitle: 'Tus Ojos', icon: Monitor, color: 'amber' },
  { id: 'board', label: '5. Hoja en Blanco', subtitle: 'Pizarra Libre', icon: PenTool, color: 'rose' }
];

const RAM_SIM_OPTIONS = [
  {
    gb: 4,
    verdict: 'Saturada rápidamente',
    status: 'danger',
    usedPct: 96,
    apps: ['Windows 11 (3.2 GB)', 'Chrome 3 pestañas (Lento)'],
    blockedApps: ['Zoom + Excel', 'Photoshop / Diseño', 'Multitarea fluida'],
    tip: 'Hoy en día 4GB se llena solo con encender Windows. Evítala si buscas tranquilidad.'
  },
  {
    gb: 8,
    verdict: 'Buena para tareas básicas',
    status: 'amber',
    usedPct: 72,
    apps: ['Windows 11', 'Word / Excel normal', 'Chrome (8–10 pestañas)', 'Zoom / Clases'],
    blockedApps: ['Edición pesada / AutoCAD', '25+ pestañas + varios programas'],
    tip: 'Sirve bien para oficina o colegio, pero en 1–2 años puede quedar justa si abres muchas cosas.'
  },
  {
    gb: 16,
    verdict: 'El punto dulce Calidad-Precio ⭐',
    status: 'emerald',
    usedPct: 48,
    apps: ['Windows 11 fluido', 'Chrome 25+ pestañas', 'Excel pesado + Zoom', 'Photoshop / Programación', 'Spotify + WhatsApp Web'],
    blockedApps: ['Render 4K extremo / VMs masivas'],
    tip: 'Es la capacidad más inteligente hoy: te da fluidez real por años y protege tu inversión.'
  },
  {
    gb: 32,
    verdict: 'Nivel Profesional / Sin límites',
    status: 'blue',
    usedPct: 28,
    apps: ['Todo lo de 16GB', 'AutoCAD / Revit / Premiere 4K', 'Máquinas Virtuales / Docker', 'Streaming + Gaming'],
    blockedApps: [],
    tip: 'Ideal para arquitectura, ingeniería avanzada, edición de video o trabajo profesional exigente.'
  }
];

export default function ComponentEducationDeck({
  selectedEval,
  whiteboardImage,
  onSaveWhiteboard
}) {
  const [activeLesson, setActiveLesson] = useState('cpu');
  const [simRamGb, setSimRamGb] = useState(selectedEval?.ram?.gb >= 16 ? 16 : 8);
  const [showMythReality, setShowMythReality] = useState(true);

  // Simulador interactivo de carrera HDD vs SSD SATA vs SSD NVMe
  const [raceRunning, setRaceRunning] = useState(false);
  const [raceTick, setRaceTick] = useState(0); // 0 a 100

  useEffect(() => {
    if (selectedEval?.ram?.gb) {
      const nearest = [4, 8, 16, 32].reduce((prev, curr) =>
        Math.abs(curr - selectedEval.ram.gb) < Math.abs(prev - selectedEval.ram.gb) ? curr : prev
      );
      setSimRamGb(nearest);
    }
  }, [selectedEval?.laptop?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!raceRunning) return;
    const interval = setInterval(() => {
      setRaceTick((prev) => {
        if (prev >= 100) {
          setRaceRunning(false);
          return 100;
        }
        return prev + 2;
      });
    }, 60);
    return () => clearInterval(interval);
  }, [raceRunning]);

  const startRace = () => {
    setRaceTick(0);
    setRaceRunning(true);
  };

  // Progreso de cada tipo de disco durante la carrera simulada (en 3 segundos reales)
  const nvmePct = Math.min(100, Math.round(raceTick * 3.8));
  const sataPct = Math.min(100, Math.round(raceTick * 1.9));
  const hddPct = Math.min(100, Math.round(raceTick * 0.42));

  const currentRamSim = RAM_SIM_OPTIONS.find(r => r.gb === simRamGb) || RAM_SIM_OPTIONS[2];

  return (
    <div className="space-y-5">
      {/* Encabezado educativo */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-2xl p-5 text-white shadow-md">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <span className="inline-flex items-center space-x-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/30 mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Guía Visual Interactiva — Aprende en 3 minutos</span>
            </span>
            <h3 className="text-xl font-extrabold tracking-tight">
              Entiende qué hay dentro de tu laptop antes de invertir
            </h3>
            <p className="text-sm text-slate-300 mt-1">
              Cuando sabes leer estos 4 componentes, nadie te puede vender un equipo lento a precio caro.
            </p>
          </div>
          {selectedEval && (
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl px-4 py-2.5 shrink-0">
              <p className="text-[10px] uppercase tracking-wider text-blue-200 font-bold">
                Ejemplo aplicado a tu equipo elegido
              </p>
              <p className="text-sm font-extrabold text-white">
                {selectedEval.laptop.marca} {selectedEval.laptop.modelo}
              </p>
              <p className="text-xs text-slate-200">
                {selectedEval.cpu.tier} • {selectedEval.ram.gb}GB RAM • {selectedEval.storage.capacityLabel}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Selector de Lecciones */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {LESSONS.map((item) => {
          const Icon = item.icon;
          const isActive = activeLesson === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveLesson(item.id)}
              className={`p-3 rounded-xl border text-left transition-all flex items-center space-x-2.5 ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20 scale-[1.01]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/40'
              }`}
            >
              <div className={`p-2 rounded-lg shrink-0 ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className={`text-xs font-extrabold truncate ${isActive ? 'text-white' : 'text-slate-800'}`}>
                  {item.label}
                </p>
                <p className={`text-[11px] truncate ${isActive ? 'text-blue-100' : 'text-slate-500'}`}>
                  {item.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* ==================== LECCIÓN 1: PROCESADOR (CPU) ==================== */}
      {activeLesson === 'cpu' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Decodificador de Procesador */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Cpu className="w-5 h-5 text-blue-600" />
                  El Procesador = El Cerebro y Motor
                </h4>
                <p className="text-sm text-slate-600 mt-1">
                  Es quien piensa y ejecuta cada clic. Pero <strong>no mires solo si dice i5 o i7</strong>: la clave secreta está en la <strong>generación</strong> y la <strong>letra final</strong>.
                </p>
              </div>
            </div>

            {/* Decodificador visual interactivo */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
                Cómo leer cualquier procesador en 10 segundos:
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 py-2">
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-800 text-white text-center shadow-sm">
                  <span className="block text-base sm:text-lg font-black">Intel / AMD</span>
                  <span className="text-[10px] text-slate-300 font-semibold">Marca</span>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-blue-600 text-white text-center shadow-sm">
                  <span className="block text-base sm:text-lg font-black">i5 / Ryzen 5</span>
                  <span className="text-[10px] text-blue-100 font-semibold">Gama (Fuerza)</span>
                </div>
                <span className="text-xl font-black text-slate-400">-</span>
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-center shadow-sm ring-4 ring-emerald-100">
                  <span className="block text-base sm:text-lg font-black">13ª / 7000</span>
                  <span className="text-[10px] text-emerald-100 font-semibold">¡Generación!</span>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-500 text-white text-center shadow-sm">
                  <span className="block text-base sm:text-lg font-black">U / P / H</span>
                  <span className="text-[10px] text-amber-50 font-semibold">Tipo de uso</span>
                </div>
              </div>

              {/* Explicación de letras */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-black mb-1">
                    Letra U / G
                  </span>
                  <p className="text-xs text-slate-600">
                    <strong>Ahorro y batería:</strong> fría, silenciosa y ligera. Ideal para oficina, universidad y llevarla todo el día.
                  </p>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <span className="inline-block px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-black mb-1">
                    Letra P
                  </span>
                  <p className="text-xs text-slate-600">
                    <strong>Equilibrada:</strong> más potencia que la U sin perder portabilidad. Excelente multitarea.
                  </p>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-black mb-1">
                    Letra H / HS / HX
                  </span>
                  <p className="text-xs text-slate-600">
                    <strong>Máxima potencia:</strong> diseñada para diseño, AutoCAD, edición de video y gaming.
                  </p>
                </div>
              </div>
            </div>

            {/* Aplicación a la laptop elegida */}
            {selectedEval && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase text-blue-700">
                    En el equipo que estamos viendo ({selectedEval.laptop.marca} {selectedEval.laptop.modelo}):
                  </p>
                  <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {selectedEval.cpu.raw} — {selectedEval.cpu.genLabel} (~{selectedEval.cpu.estimatedCores} núcleos)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{selectedEval.cpu.suffixMeaning}</p>
                </div>
                <div className="bg-white px-4 py-2 rounded-xl border border-blue-200 text-center shrink-0">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Potencia CPU</p>
                  <p className="text-2xl font-black text-blue-600">{selectedEval.cpu.score}<span className="text-xs text-slate-400">/100</span></p>
                </div>
              </div>
            )}
          </div>

          {/* Tarjeta "Mito vs Realidad" que SIEMPRE sorprende al cliente */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-extrabold">
                  <Zap className="w-3.5 h-3.5" />
                  <span>¡DATO QUE POCOS SABEN!</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowMythReality(!showMythReality)}
                  className="text-xs font-bold text-blue-600 hover:underline"
                >
                  {showMythReality ? 'Ver explicación simple' : 'Ver comparativa'}
                </button>
              </div>

              <h4 className="text-base font-extrabold text-slate-900">
                ¿Un Core i7 antiguo es mejor que un Core i5 moderno?
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                <strong>¡NO!</strong> Muchas tiendas venden equipos con "i7" de hace 6 años más caros que un "i5" moderno que es el doble de rápido.
              </p>

              {/* Barras visuales comparativas */}
              <div className="mt-4 space-y-3.5 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-slate-600">Core i7-8550U (8ª Gen - 4 núcleos)</span>
                    <span className="text-rose-600">~48 pts</span>
                  </div>
                  <div className="w-full bg-slate-200 h-3 rounded-full overflow-hidden">
                    <div className="bg-rose-400 h-full rounded-full" style={{ width: '48%' }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-slate-900">Core i5-1245U / 13420H (12ª–13ª Gen - 10 núcleos)</span>
                    <span className="text-emerald-600">~85 pts (+77% más rápido)</span>
                  </div>
                  <div className="w-full bg-slate-200 h-3 rounded-full overflow-hidden">
                    <div className="bg-emerald-500 h-full rounded-full" style={{ width: '85%' }} />
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900">
              <p className="font-extrabold mb-1">🚗 Analogía fácil de recordar:</p>
              <p>
                Es como comparar un auto deportivo del año <strong>2017</strong> con un sedán moderno del <strong>2024</strong>: el nuevo tiene mejor motor, gasta menos energía, calienta menos y te durará muchos más años actualizado.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LECCIÓN 2: MEMORIA RAM ==================== */}
      {activeLesson === 'ram' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Simulador Interactivo de Mesa de Trabajo */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div>
              <h4 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <MemoryStick className="w-5 h-5 text-emerald-600" />
                Memoria RAM = El Tamaño de tu Mesa de Trabajo
              </h4>
              <p className="text-sm text-slate-600 mt-1">
                No es donde se guardan tus fotos (eso es el disco). La RAM es el espacio donde abres tus programas <strong>al mismo tiempo</strong>. Toca los botones para probar cómo responde cada capacidad:
              </p>
            </div>

            {/* Botones interactivos 4 / 8 / 16 / 32 GB */}
            <div className="grid grid-cols-4 gap-2">
              {RAM_SIM_OPTIONS.map((opt) => (
                <button
                  key={opt.gb}
                  type="button"
                  onClick={() => setSimRamGb(opt.gb)}
                  className={`py-2.5 px-3 rounded-xl font-black text-sm border transition-all ${
                    simRamGb === opt.gb
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                  }`}
                >
                  {opt.gb} GB
                </button>
              ))}
            </div>

            {/* Visualización de la mesa */}
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Simulación con {currentRamSim.gb} GB de RAM:
                </span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                  currentRamSim.status === 'danger' ? 'bg-rose-100 text-rose-700' :
                  currentRamSim.status === 'amber' ? 'bg-amber-100 text-amber-800' :
                  currentRamSim.status === 'emerald' ? 'bg-emerald-100 text-emerald-800' :
                  'bg-blue-100 text-blue-800'
                }`}>
                  {currentRamSim.verdict}
                </span>
              </div>

              {/* Barra de ocupación */}
              <div>
                <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                  <span>Espacio ocupado con trabajo normal</span>
                  <span>{currentRamSim.usedPct}% usado ({100 - currentRamSim.usedPct}% libre para fluidez)</span>
                </div>
                <div className="w-full h-4 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      currentRamSim.status === 'danger' ? 'bg-rose-500' :
                      currentRamSim.status === 'amber' ? 'bg-amber-500' :
                      currentRamSim.status === 'emerald' ? 'bg-emerald-500' :
                      'bg-blue-600'
                    }`}
                    style={{ width: `${currentRamSim.usedPct}%` }}
                  />
                </div>
              </div>

              {/* Programas que corren fluidos vs los que se traban */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="bg-white rounded-xl p-3 border border-emerald-200/80">
                  <p className="text-[11px] font-extrabold text-emerald-700 uppercase mb-2 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Corre fluido al mismo tiempo
                  </p>
                  <ul className="space-y-1">
                    {currentRamSim.apps.map((app) => (
                      <li key={app} className="text-xs text-slate-700 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>{app}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white rounded-xl p-3 border border-slate-200">
                  <p className="text-[11px] font-extrabold text-slate-500 uppercase mb-2 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    {currentRamSim.blockedApps.length > 0 ? 'Aquí empieza a ponerse lenta' : '¡Sin cuellos de botella!'}
                  </p>
                  {currentRamSim.blockedApps.length > 0 ? (
                    <ul className="space-y-1">
                      {currentRamSim.blockedApps.map((app) => (
                        <li key={app} className="text-xs text-slate-500 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                          <span>{app}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-blue-700 font-medium">
                      Sobra espacio para trabajar, editar y proyectar a futuro por muchos años.
                    </p>
                  )}
                </div>
              </div>

              <p className="text-xs font-medium text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-200">
                💡 {currentRamSim.tip}
              </p>
            </div>
          </div>

          {/* Velocidad MHz + DDR4 vs DDR5 + Dual Channel */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-600" />
              No solo importa los GB: también la Velocidad (MHz)
            </h4>
            <p className="text-xs text-slate-600">
              Dos laptops pueden decir "16GB de RAM", pero una puede ser mucho más ágil por su tecnología <strong>DDR4 vs DDR5</strong> y su <strong>Dual Channel</strong>.
            </p>

            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-slate-600">DDR4 — 2400 MHz (Antigua)</span>
                  <span className="text-slate-500">Estándar</span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div className="bg-slate-400 h-full rounded-full" style={{ width: '48%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-blue-800">DDR4 — 3200 MHz (Muy buena)</span>
                  <span className="text-blue-600">+33% más veloz</span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div className="bg-blue-500 h-full rounded-full" style={{ width: '68%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-emerald-800">DDR5 — 4800 / 5600 MHz (Última Gen)</span>
                  <span className="text-emerald-600">Hasta 2x velocidad</span>
                </div>
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: '96%' }} />
                </div>
              </div>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 text-xs text-indigo-950 space-y-1">
              <p className="font-extrabold">🛣️ ¿Qué es Dual Channel?</p>
              <p>
                Tener 2 módulos de RAM trabajando en paralelo es como pasar de una avenida de <strong>1 carril a 2 carriles</strong>: los datos fluyen al doble de ancho, mejorando incluso los gráficos integrados hasta en un 20–30%.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LECCIÓN 3: DISCO SSD NVMe ==================== */}
      {activeLesson === 'ssd' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-violet-600" />
                Almacenamiento = La Autopista donde viven tus archivos
              </h4>
              <p className="text-sm text-slate-600 mt-1">
                Presiona <strong>"Simular Encendido"</strong> para que el cliente vea en vivo la diferencia entre un disco antiguo (HDD) y un <strong>SSD NVMe moderno</strong>.
              </p>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={startRace}
                className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs shadow-sm transition-colors"
              >
                <Play className="w-4 h-4" />
                <span>{raceRunning ? 'Corriendo...' : 'Simular Encendido'}</span>
              </button>
              {raceTick > 0 && (
                <button
                  type="button"
                  onClick={() => { setRaceRunning(false); setRaceTick(0); }}
                  className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                  title="Reiniciar"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Pista de carrera de velocidad */}
          <div className="space-y-4 bg-slate-50 p-5 rounded-2xl border border-slate-200">
            {/* NVMe */}
            <div>
              <div className="flex justify-between items-center text-xs font-bold mb-1.5">
                <span className="text-violet-900 flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-violet-600 text-white text-[10px]">RECOMENDADO</span>
                  SSD NVMe M.2 (~3,500 a 5,000 MB/s)
                </span>
                <span className="text-violet-700 font-black">
                  {nvmePct >= 100 ? '✅ ¡Lista en 6 segundos!' : `${nvmePct}%`}
                </span>
              </div>
              <div className="w-full h-5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-violet-500 to-indigo-600 h-full rounded-full transition-all duration-100"
                  style={{ width: `${Math.max(4, nvmePct)}%` }}
                />
              </div>
            </div>

            {/* SSD SATA */}
            <div>
              <div className="flex justify-between items-center text-xs font-bold mb-1.5">
                <span className="text-blue-900">SSD SATA Clásico (~550 MB/s)</span>
                <span className="text-blue-700 font-bold">
                  {sataPct >= 100 ? '✅ Lista en ~14 segundos' : `${sataPct}%`}
                </span>
              </div>
              <div className="w-full h-5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="bg-blue-500 h-full rounded-full transition-all duration-100"
                  style={{ width: `${Math.max(4, sataPct)}%` }}
                />
              </div>
            </div>

            {/* HDD Mecánico */}
            <div>
              <div className="flex justify-between items-center text-xs font-bold mb-1.5">
                <span className="text-slate-600">Disco Duro Mecánico HDD (~110 MB/s — Tecnología antigua)</span>
                <span className="text-rose-600 font-bold">
                  {hddPct >= 100 ? 'Terminó (~45–60 seg)' : `${hddPct}% (Todavía cargando...)`}
                </span>
              </div>
              <div className="w-full h-5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="bg-rose-400 h-full rounded-full transition-all duration-100"
                  style={{ width: `${Math.max(4, hddPct)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-950">
              <p className="font-extrabold mb-1">⚡ Hasta 30 veces más rápido</p>
              <p>Un SSD NVMe no tiene partes móviles: no se daña fácil con golpes y abre Excel, Chrome o Photoshop al instante.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
              <p className="font-extrabold mb-1">📦 256GB vs 512GB vs 1TB</p>
              <p>256GB alcanza para documentos y nube; <strong>512GB es lo ideal</strong> para fotos, programas y varios años sin borrar archivos.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950">
              <p className="font-extrabold mb-1">🔧 Dato de confianza</p>
              <p>En muchos equipos empresariales (ThinkPad, Latitude, ProBook) puedes ampliar el SSD o la RAM en el futuro.</p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LECCIÓN 4: PANTALLA Y VIDEO ==================== */}
      {activeLesson === 'screen' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Monitor className="w-5 h-5 text-amber-500" />
              Pantalla: Donde pasarás horas cada día
            </h4>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="font-extrabold text-slate-800">1. Resolución: Full HD (1080p) vs HD (768p)</p>
                <p className="text-slate-600 mt-0.5">
                  Full HD tiene el <strong>doble de nitidez</strong>: el texto no cansa la vista y te caben más columnas en Excel o dos ventanas lado a lado.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="font-extrabold text-slate-800">2. Panel IPS vs TN</p>
                <p className="text-slate-600 mt-0.5">
                  Un panel <strong>IPS</strong> mantiene colores reales aunque muevas la pantalla; un panel básico TN se ve lavado si la inclinas.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="font-extrabold text-slate-800">3. Tamaño: 14" vs 15.6"</p>
                <p className="text-slate-600 mt-0.5">
                  <strong>14"</strong> es ideal si la llevas en mochila todos los días; <strong>15.6"</strong> suele incluir teclado numérico para contabilidad/Excel.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Info className="w-5 h-5 text-blue-600" />
              Tarjeta Gráfica: ¿Integrada o Dedicada?
            </h4>
            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-950">
                <p className="font-extrabold">Gráficos Integrados (Intel Iris Xe / AMD Radeon)</p>
                <p className="mt-1">
                  Perfectos para estudios, oficina, programación, Canva, Photoshop ligero y videos 4K. <strong>Ventaja:</strong> laptop más liviana, fresca y batería más larga.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                <p className="font-extrabold">Gráficos Dedicados (NVIDIA RTX / GTX)</p>
                <p className="mt-1">
                  Tiene su propia memoria de video (VRAM). Indispensable para <strong>juegos exigentes, arquitectura 3D (Revit/Lumion) o edición de video profesional</strong>.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
                ✅ Regla honesta: No pagues de más por una tarjeta gamer si solo harás oficina o estudios; mejor invierte ese presupuesto en un mejor procesador y 16GB RAM.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LECCIÓN 5: PIZARRA HOJA EN BLANCO ==================== */}
      {activeLesson === 'board' && (
        <InteractiveWhiteboard
          initialImage={whiteboardImage}
          onSaveSketch={onSaveWhiteboard}
          selectedEval={selectedEval}
        />
      )}
    </div>
  );
}

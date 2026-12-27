import React, { useState } from 'react';
import {
  Printer,
  MessageCircle,
  Copy,
  Check,
  Award,
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  ShieldCheck,
  Sparkles,
  Phone,
  User,
  Calendar,
  BookOpen
} from 'lucide-react';
import { formatCurrency } from '../utils/formatters';
import { USE_PROFILES } from '../utils/hardwareAnalyzer';

/**
 * Paso 5: "Llévate tu Hoja" — Ficha de Asesoría Personalizada
 * Reemplaza la hoja en blanco dibujada a mano con una hoja profesional que el cliente
 * puede imprimir, llevarse en PDF o recibir al instante por WhatsApp.
 * JAMÁS incluye costos internos ni precios mínimos.
 */
export default function CustomerTakeawaySheet({
  clientName,
  clientPhone,
  onChangeClientPhone,
  budget,
  profileId,
  evalA,
  evalB,
  verdict,
  aiVerdictText,
  advisorNotes,
  onChangeAdvisorNotes,
  whiteboardImage,
  currentUser
}) {
  const [copied, setCopied] = useState(false);

  const profile = USE_PROFILES.find((p) => p.id === profileId) || USE_PROFILES[0];
  const todayStr = new Date().toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const buildWhatsAppMessage = () => {
    const lines = [];
    lines.push(`✨ *Tu Hoja de Asesoría Personalizada — LaptopPRO*`);
    if (clientName) lines.push(`👤 Cliente: *${clientName}*`);
    lines.push(`🎯 Uso: *${profile.label}* | 💰 Presupuesto: *${formatCurrency(budget)}*`);
    lines.push('');

    if (evalA) {
      lines.push(`🏆 *MEJOR RECOMENDACIÓN CALIDAD-PRECIO:*`);
      lines.push(`💻 *${evalA.laptop.marca} ${evalA.laptop.modelo}* (${evalA.laptop.condicion || 'Garantizada'})`);
      lines.push(`💵 Precio: *${formatCurrency(evalA.price)}*`);
      lines.push(`• Procesador: ${evalA.cpu.raw} (${evalA.cpu.genLabel})`);
      lines.push(`• Memoria RAM: ${evalA.ram.gb}GB ${evalA.ram.ddr} (${evalA.ram.mhz} MHz)`);
      lines.push(`• Disco: ${evalA.storage.capacityLabel} ${evalA.storage.type}`);
      lines.push(`• Pantalla: ${evalA.screen.raw}`);
      lines.push(`⭐ Puntaje Calidad-Precio: *${evalA.valueScore}/100*`);
      lines.push('');
    }

    if (evalB && verdict) {
      lines.push(`📊 *Comparada frente a:* ${evalB.laptop.marca} ${evalB.laptop.modelo} (${formatCurrency(evalB.price)})`);
      lines.push(`✅ *Veredicto:* ${verdict.headline}`);
      lines.push('');
    }

    lines.push(`📘 *3 Reglas de Oro que aprendimos hoy:*`);
    lines.push(`1. *Procesador (Cerebro):* La generación importa más que solo decir i5 o i7.`);
    lines.push(`2. *RAM (Mesa de trabajo):* 16GB y mayor velocidad MHz evitan que se trabe.`);
    lines.push(`3. *SSD NVMe (Autopista):* Enciende en segundos y multiplica la agilidad real.`);

    if (advisorNotes && advisorNotes.trim()) {
      lines.push('');
      lines.push(`📝 *Nota de tu asesor:* ${advisorNotes.trim()}`);
    }

    lines.push('');
    lines.push(`🤝 Te asesoró: *${currentUser?.nombre || 'Tu Asesor Comercial'}*`);
    lines.push(`Cualquier duda o si deseas separar tu equipo, respóndeme por aquí con total confianza.`);
    return lines.join('\n');
  };

  const handleWhatsAppSend = () => {
    const text = encodeURIComponent(buildWhatsAppMessage());
    const cleanPhone = String(clientPhone || '').replace(/\D/g, '');
    const fullPhone = cleanPhone
      ? (cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`)
      : '';
    const url = fullPhone
      ? `https://wa.me/${fullPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppMessage());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      alert('No se pudo copiar automáticamente.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (!evalA) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
        <p className="text-slate-600 font-bold">
          Primero selecciona una laptop recomendada en el Paso 1 para generar la hoja personalizada del cliente.
        </p>
      </div>
    );
  }

  const coverPhoto =
    evalA.laptop.foto_portada ||
    (Array.isArray(evalA.laptop.imagenes) && evalA.laptop.imagenes[0]?.url) ||
    null;

  return (
    <div className="space-y-5">
      {/* Barra de Acciones y Personalización Rápida (No se imprime) */}
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-blue-600" />
              Hoja Lista para Entregar al Cliente
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Imprímela, guárdala como PDF o envíasela directo a su WhatsApp para que se lleve todo lo aprendido (y vuelva contigo).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir / Guardar PDF</span>
            </button>

            <button
              type="button"
              onClick={handleWhatsAppSend}
              className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Enviar por WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copiado' : 'Copiar Texto'}</span>
            </button>
          </div>
        </div>

        {/* Campos rápidos para personalizar la entrega */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-100">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              WhatsApp del Cliente (opcional)
            </label>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={clientPhone}
                onChange={(e) => onChangeClientPhone(e.target.value)}
                placeholder="Ej: 987654321"
                className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-8">
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              Nota personalizada del asesor (aparece en la hoja)
            </label>
            <input
              type="text"
              value={advisorNotes}
              onChange={(e) => onChangeAdvisorNotes(e.target.value)}
              placeholder="Ej: Incluye cargador original, garantía 6 meses, mantenimiento preventivo y mouse de regalo."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none"
            />
          </div>
        </div>
      </div>

      {/* ==================== HOJA IMPRIMIBLE DEL CLIENTE ==================== */}
      <div className="takeaway-print-root bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-4xl mx-auto">
        {/* Cabecera de la Hoja */}
        <div className="bg-slate-900 text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xl font-black tracking-tight">
                Laptop<span className="text-blue-400">PRO</span>
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-500/20 text-blue-200 border border-blue-400/30">
                Asesoría Transparente
              </span>
            </div>
            <h2 className="text-lg font-extrabold mt-1">
              Tu Hoja de Recomendación y Guía de Compra
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Resumen personalizado con datos técnicos reales para que inviertas con total seguridad.
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-3 text-xs space-y-1 shrink-0">
            <div className="flex items-center space-x-2">
              <User className="w-3.5 h-3.5 text-blue-300" />
              <span className="text-slate-300">Cliente:</span>
              <strong className="text-white">{clientName || 'Visitante'}</strong>
            </div>
            <div className="flex items-center space-x-2">
              <Calendar className="w-3.5 h-3.5 text-blue-300" />
              <span className="text-slate-300">Fecha:</span>
              <strong className="text-white">{todayStr}</strong>
            </div>
            <div className="flex items-center space-x-2">
              <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
              <span className="text-slate-300">Objetivo:</span>
              <strong className="text-emerald-300">{profile.shortLabel}</strong>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Bloque 1: Laptop Recomendada */}
          <div className="rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50/70 to-white p-5">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              {coverPhoto && (
                <img
                  src={coverPhoto}
                  alt={`${evalA.laptop.marca} ${evalA.laptop.modelo}`}
                  className="w-32 h-24 object-cover rounded-xl border border-slate-200 shadow-sm shrink-0 bg-white"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-extrabold uppercase">
                      <Award className="w-3 h-3" />
                      <span>Mejor Calidad-Precio para tu Presupuesto ({formatCurrency(budget)})</span>
                    </span>
                    <h3 className="text-xl font-black text-slate-900 mt-1.5">
                      {evalA.laptop.marca} {evalA.laptop.modelo}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Precio Referencial</p>
                    <p className="text-2xl font-black text-blue-700">{formatCurrency(evalA.price)}</p>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      Calidad-Precio: {evalA.valueScore}/100
                    </span>
                  </div>
                </div>

                {/* Grid de specs claros */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <Cpu className="w-3 h-3 text-blue-600" /> Procesador
                    </p>
                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">{evalA.cpu.raw}</p>
                    <p className="text-[10px] text-blue-700 font-semibold">{evalA.cpu.genLabel}</p>
                  </div>
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <MemoryStick className="w-3 h-3 text-emerald-600" /> Memoria RAM
                    </p>
                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">{evalA.ram.gb}GB {evalA.ram.ddr}</p>
                    <p className="text-[10px] text-emerald-700 font-semibold">{evalA.ram.mhz} MHz</p>
                  </div>
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <HardDrive className="w-3 h-3 text-violet-600" /> Almacenamiento
                    </p>
                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">{evalA.storage.capacityLabel}</p>
                    <p className="text-[10px] text-violet-700 font-semibold">{evalA.storage.type}</p>
                  </div>
                  <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                      <Monitor className="w-3 h-3 text-amber-600" /> Pantalla
                    </p>
                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">{evalA.screen.raw}</p>
                    <p className="text-[10px] text-amber-700 font-semibold">{evalA.screen.resolution}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bloque 2: Resumen Comparativo (si se comparó con otra opción) */}
          {evalB && verdict && (
            <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Comparativa con Datos Reales
                </h4>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                  Ganadora: {verdict.winner.laptop.marca} {verdict.winner.laptop.modelo}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  { label: 'Opción A (Recomendada)', ev: evalA, accent: 'bg-blue-600' },
                  { label: 'Opción B (Comparada)', ev: evalB, accent: 'bg-slate-500' }
                ].map(({ label, ev, accent }) => (
                  <div key={label} className="bg-white rounded-xl p-3 border border-slate-200 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-extrabold text-slate-900">
                        {ev.laptop.marca} {ev.laptop.modelo}
                      </span>
                      <span className="font-black text-blue-700">{formatCurrency(ev.price)}</span>
                    </div>
                    {[
                      { k: 'CPU', v: ev.cpu.score },
                      { k: 'RAM', v: ev.ram.score },
                      { k: 'SSD', v: ev.storage.score },
                      { k: 'Calidad-Precio', v: ev.valueScore }
                    ].map((row) => (
                      <div key={row.k} className="flex items-center gap-2 text-[11px]">
                        <span className="w-24 text-slate-500 font-semibold">{row.k}</span>
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`${accent} h-full rounded-full`} style={{ width: `${row.v}%` }} />
                        </div>
                        <span className="w-8 text-right font-extrabold text-slate-800">{row.v}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <p className="text-xs text-slate-700 bg-white p-3 rounded-xl border border-slate-200">
                <strong>Conclusión objetiva:</strong> {verdict.summary}
              </p>
            </div>
          )}

          {/* Bloque 3: Mini-Guía "Lo que aprendiste hoy" (para que conserve la hoja!) */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-blue-600" />
              Guía Rápida: Lo que aprendiste hoy para elegir bien cualquier laptop
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                <p className="font-extrabold text-blue-900">1. Procesador (El Cerebro)</p>
                <p className="text-slate-700 mt-0.5">
                  Revisa siempre la <strong>generación</strong> (12ª, 13ª, Ryzen 5000/7000) y la letra final (U = batería, H = potencia). Un i5 moderno vence a un i7 antiguo.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <p className="font-extrabold text-emerald-900">2. RAM (Tu Mesa de Trabajo)</p>
                <p className="text-slate-700 mt-0.5">
                  Define cuántas pestañas y programas corren sin congelarse. <strong>16GB</strong> con alta velocidad (3200–4800 MHz) te da tranquilidad por años.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-100">
                <p className="font-extrabold text-violet-900">3. Disco SSD NVMe (Velocidad)</p>
                <p className="text-slate-700 mt-0.5">
                  Evita discos mecánicos antiguos. Un <strong>SSD NVMe</strong> enciende Windows en ~6 segundos y hace que todo abra al instante.
                </p>
              </div>
            </div>
          </div>

          {/* Bloque 4: Respaldo IA (si el vendedor lo generó) */}
          {aiVerdictText && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-slate-800 space-y-1">
              <p className="font-extrabold text-indigo-900 uppercase text-[11px]">
                🤖 Validación Adicional con Inteligencia Artificial:
              </p>
              <p className="whitespace-pre-line leading-relaxed">{aiVerdictText}</p>
            </div>
          )}

          {/* Bloque 5: Dibujo de la "Hoja en Blanco" (si el vendedor dibujó algo) */}
          {whiteboardImage && (
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                ✏️ Esquema y Apuntes de tu Asesoría
              </p>
              <img
                src={whiteboardImage}
                alt="Esquema dibujado durante la asesoría"
                className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-white"
              />
            </div>
          )}

          {/* Bloque 6: Notas + Firma del Asesor */}
          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              {advisorNotes && advisorNotes.trim() && (
                <p className="text-slate-800 font-semibold">
                  📝 <strong>Nota especial:</strong> {advisorNotes}
                </p>
              )}
              <p className="text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Equipos verificados y probados frente al cliente. Transparencia total en componentes.</span>
              </p>
            </div>
            <div className="bg-slate-100 rounded-xl px-4 py-2.5 text-right shrink-0">
              <p className="text-[10px] font-bold uppercase text-slate-400">Te asesoró</p>
              <p className="text-sm font-black text-slate-900">{currentUser?.nombre || 'Asesor LaptopPRO'}</p>
              {currentUser?.telefono && (
                <p className="text-[11px] font-semibold text-blue-700">WhatsApp: {currentUser.telefono}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

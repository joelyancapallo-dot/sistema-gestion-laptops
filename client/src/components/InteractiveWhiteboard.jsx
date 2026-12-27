import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  PenTool,
  Eraser,
  Undo2,
  Trash2,
  Download,
  CheckCircle2,
  LayoutTemplate,
  Sparkles
} from 'lucide-react';

const COLORS = [
  { id: 'slate', value: '#0f172a', label: 'Negro' },
  { id: 'blue', value: '#2563eb', label: 'Azul' },
  { id: 'emerald', value: '#059669', label: 'Verde' },
  { id: 'rose', value: '#e11d48', label: 'Rojo' },
  { id: 'amber', value: '#d97706', label: 'Ámbar' }
];

const SIZES = [
  { id: 'sm', value: 2.5, label: 'Fino' },
  { id: 'md', value: 5, label: 'Medio' },
  { id: 'lg', value: 9, label: 'Resaltar' }
];

/**
 * Pizarra interactiva "Hoja en Blanco" con plantillas didácticas listas para dibujar encima
 * y exportar automáticamente a la hoja que se lleva el cliente.
 */
export default function InteractiveWhiteboard({ initialImage, onSaveSketch, selectedEval }) {
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const historyRef = useRef([]);

  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser'
  const [color, setColor] = useState('#2563eb');
  const [lineWidth, setLineWidth] = useState(5);
  const [hasContent, setHasContent] = useState(Boolean(initialImage));
  const [savedNotice, setSavedNotice] = useState(false);

  const CANVAS_W = 900;
  const CANVAS_H = 440;

  const paintPaperBackground = useCallback((ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    // Cuadrícula sutil estilo libreta de asesoría
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let x = 30; x < CANVAS_W; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    }
    for (let y = 30; y < CANVAS_H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }
  }, []);

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    historyRef.current = [...historyRef.current.slice(-14), dataUrl];
    if (onSaveSketch) {
      onSaveSketch(dataUrl);
    }
  }, [onSaveSketch]);

  // Inicializar lienzo
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    paintPaperBackground(ctx);

    if (initialImage) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
        historyRef.current = [canvas.toDataURL('image/png')];
      };
      img.src = initialImage;
    } else {
      historyRef.current = [canvas.toDataURL('image/png')];
    }
  }, [paintPaperBackground]); // eslint-disable-line react-hooks/exhaustive-deps

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const pos = getCoords(e);
    isDrawingRef.current = true;
    lastPosRef.current = pos;

    const ctx = canvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, (tool === 'eraser' ? 18 : lineWidth) / 2, 0, Math.PI * 2);
    ctx.fillStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.fill();
  };

  const draw = (e) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const pos = getCoords(e);
    const ctx = canvasRef.current.getContext('2d');

    ctx.beginPath();
    ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = tool === 'eraser' ? 22 : lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    lastPosRef.current = pos;
    setHasContent(true);
  };

  const endDraw = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    pushHistory();
  };

  const handleUndo = () => {
    if (historyRef.current.length <= 1) return;
    historyRef.current.pop();
    const prevUrl = historyRef.current[historyRef.current.length - 1];
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
      if (onSaveSketch) onSaveSketch(prevUrl);
    };
    img.src = prevUrl;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    paintPaperBackground(ctx);
    setHasContent(false);
    const blank = canvas.toDataURL('image/png');
    historyRef.current = [blank];
    if (onSaveSketch) onSaveSketch(null);
  };

  // Plantilla 1: Esquema CPU + RAM + SSD (El dibujo clásico que todo cliente entiende al instante)
  const applyArchitectureTemplate = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    paintPaperBackground(ctx);

    const drawBox = (x, y, w, h, stroke, fill, title, subtitle, spec) => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = stroke;
      ctx.font = 'bold 19px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(title, x + 18, y + 36);

      ctx.fillStyle = '#475569';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(subtitle, x + 18, y + 60);

      if (spec) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(spec.slice(0, 26), x + 18, y + 92);
      }
    };

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('¿Cómo trabaja tu laptop por dentro? (Los 3 pilares)', 28, 42);

    const cpuSpec = selectedEval ? `${selectedEval.cpu.tier} (${selectedEval.cpu.genLabel})` : 'Ej: Core i5 / Ryzen 5';
    const ramSpec = selectedEval ? `${selectedEval.ram.gb}GB ${selectedEval.ram.ddr} (${selectedEval.ram.mhz}MHz)` : 'Ej: 16GB RAM Rápida';
    const ssdSpec = selectedEval ? `${selectedEval.storage.capacityLabel} ${selectedEval.storage.type}` : 'Ej: 512GB SSD NVMe';

    drawBox(30, 80, 250, 120, '#2563eb', '#eff6ff', '1. PROCESADOR', 'El Cerebro / Motor', cpuSpec);
    drawBox(325, 80, 250, 120, '#059669', '#ecfdf5', '2. MEMORIA RAM', 'La Mesa de Trabajo', ramSpec);
    drawBox(620, 80, 250, 120, '#7c3aed', '#f5f3ff', '3. DISCO SSD', 'El Archivador Rápido', ssdSpec);

    // Flechas conectoras
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    const drawArrow = (x1, y1, x2, y2) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2 - 8, y2 - 6);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - 8, y2 + 6);
      ctx.stroke();
    };
    drawArrow(285, 140, 320, 140);
    drawArrow(580, 140, 615, 140);

    // Área inferior libre para anotaciones del vendedor
    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(30, 230, 840, 180, 14);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Espacio libre para tus notas, números o flechas mientras explicas al cliente:', 48, 256);

    setHasContent(true);
    pushHistory();
  };

  // Plantilla 2: Por qué importa la Generación (Mito i7 antiguo vs i5 moderno)
  const applyGenTemplate = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    paintPaperBackground(ctx);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Regla de Oro: Cómo leer un procesador sin que te engañen', 28, 42);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('Intel Core  i5  -  13  420  H', 110, 118);

    // Subrayados explicativos
    const drawTag = (x, y, w, colorHex, text) => {
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, 130);
      ctx.lineTo(x + w, 130);
      ctx.stroke();

      ctx.fillStyle = colorHex;
      ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(text, x, y);
    };

    drawTag(322, 162, 48, '#2563eb', 'Gama (i3/i5/i7)');
    drawTag(425, 192, 52, '#059669', 'GENERACIÓN (¡Lo más clave!)');
    drawTag(568, 162, 34, '#d97706', 'H=Potencia / U=Batería');

    ctx.strokeStyle = '#cbd5e1';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(30, 225, 840, 185, 14);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Anota aquí la comparación con el equipo que vio el cliente:', 48, 250);

    setHasContent(true);
    pushHistory();
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'hoja-explicacion-laptop.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleConfirmAttach = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (onSaveSketch) {
      onSaveSketch(canvas.toDataURL('image/png'));
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Barra de herramientas */}
      <div className="p-3 sm:p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Lápiz / Borrador */}
          <div className="flex bg-white rounded-xl border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setTool('pen')}
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                tool === 'pen' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Lápiz</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                tool === 'eraser' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Borrar</span>
            </button>
          </div>

          {/* Colores */}
          <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setColor(c.value);
                  setTool('pen');
                }}
                title={c.label}
                className={`w-5 h-5 rounded-full transition-transform ${
                  color === c.value && tool === 'pen' ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : 'hover:scale-110'
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          {/* Grosor */}
          <div className="flex items-center space-x-1 bg-white p-1 rounded-xl border border-slate-200">
            {SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setLineWidth(s.value);
                  setTool('pen');
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  lineWidth === s.value && tool === 'pen'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Plantillas + Acciones */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={applyArchitectureTemplate}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors"
            title="Dibuja automáticamente el diagrama CPU + RAM + SSD para anotar encima"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Plantilla 3 Pilares</span>
          </button>
          <button
            type="button"
            onClick={applyGenTemplate}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors"
            title="Dibuja cómo leer el código de un procesador"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Plantilla CPU</span>
          </button>

          <button
            type="button"
            onClick={handleUndo}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
            title="Deshacer último trazo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="p-2 rounded-xl bg-white border border-slate-200 text-rose-600 hover:bg-rose-50"
            title="Limpiar hoja en blanco"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            title="Descargar dibujo como imagen PNG"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Lienzo de dibujo */}
      <div className="relative bg-white p-2 sm:p-3">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={endDraw}
          className="w-full h-auto rounded-xl border-2 border-dashed border-slate-200 cursor-crosshair touch-none shadow-inner"
        />
        {!hasContent && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="bg-white/90 px-4 py-2 rounded-xl border border-slate-200 shadow-sm text-center">
              <p className="text-xs font-bold text-slate-600">
                Tu Hoja en Blanco Digital — dibuja libremente o elige una plantilla arriba
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Todo lo que dibujes aquí se incluirá automáticamente en la hoja imprimible del cliente.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Pie informativo */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">
          💡 Tip: Dibuja flechas, compara precios o usa una plantilla para que el cliente recuerde tu explicación al volver a casa.
        </span>
        <button
          type="button"
          onClick={handleConfirmAttach}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{savedNotice ? '¡Guardado en la Hoja del Cliente!' : 'Incluir en la Hoja del Cliente'}</span>
        </button>
      </div>
    </div>
  );
}

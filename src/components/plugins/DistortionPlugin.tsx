import React, { useRef, useEffect, useState } from 'react';
import { Flame, ToggleLeft, ToggleRight } from 'lucide-react';

export interface DistortionSettings {
  enabled: boolean;
  drive: number;    // 0–400
  tone: number;     // 200–8000 Hz
  mode: 'soft' | 'hard' | 'fuzz';
}

interface DistortionPluginProps {
  settings: DistortionSettings;
  onChange: (s: DistortionSettings) => void;
}

function Knob({
  value, min, max, label, unit = '', decimals = 0, color = '#f43f5e',
  onChange,
}: {
  value: number; min: number; max: number; label: string;
  unit?: string; decimals?: number; color?: string;
  onChange: (v: number) => void;
}) {
  const isDragging = useRef(false);
  const lastY = useRef(0);
  const angle = ((value - min) / (max - min)) * 270 - 135;

  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    lastY.current = e.clientY;
    e.preventDefault();
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      const delta = (lastY.current - e.clientY) * ((max - min) / 150);
      lastY.current = e.clientY;
      onChange(Math.min(max, Math.max(min, value + delta)));
    };
    const onUp = () => { isDragging.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [value, min, max, onChange]);

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        className="w-12 h-12 rounded-full border-2 flex items-center justify-center cursor-ns-resize relative"
        style={{ borderColor: color, background: 'rgba(0,0,0,0.4)' }}
        onMouseDown={handleMouseDown}
      >
        <div
          className="w-1 h-4 rounded-full absolute bottom-1.5 left-1/2 -translate-x-1/2 origin-bottom"
          style={{ background: color, transform: `translateX(-50%) rotate(${angle}deg)` }}
        />
      </div>
      <span className="text-[10px] font-mono text-neutral-300 tabular-nums">
        {value.toFixed(decimals)}{unit}
      </span>
      <span className="text-[9px] text-neutral-500 uppercase tracking-widest">{label}</span>
    </div>
  );
}

// ── Wave visualiser (transfer curve preview) ──────────────────────────────────
function WaveCurve({ drive, mode }: { drive: number; mode: DistortionSettings['mode'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);

    // Draw grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Draw curve
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const k = drive / 100;
    for (let i = 0; i < w; i++) {
      const x = (i / w) * 2 - 1; // -1 to 1
      let y: number;
      if (mode === 'soft') {
        y = ((3 + k) * x * 20 * Math.PI) / 180 / (Math.PI + k * Math.abs(x));
        y = Math.tanh(y * (1 + k * 0.5));
      } else if (mode === 'hard') {
        y = Math.max(-1, Math.min(1, x * (1 + k)));
      } else {
        // fuzz
        y = x > 0 ? 1 - Math.exp(-x * (1 + k)) : -(1 - Math.exp(x * (1 + k)));
      }
      const py = h / 2 - (y * h) / 2;
      i === 0 ? ctx.moveTo(i, py) : ctx.lineTo(i, py);
    }
    ctx.stroke();
  }, [drive, mode]);

  return (
    <canvas
      ref={canvasRef}
      width={200}
      height={80}
      className="rounded-lg bg-neutral-950 border border-neutral-800 w-full"
    />
  );
}

export const DistortionPlugin: React.FC<DistortionPluginProps> = ({ settings, onChange }) => {
  const set = (patch: Partial<DistortionSettings>) => onChange({ ...settings, ...patch });

  const MODES: { id: DistortionSettings['mode']; label: string }[] = [
    { id: 'soft', label: 'Soft Clip' },
    { id: 'hard', label: 'Hard Clip' },
    { id: 'fuzz', label: 'Fuzz' },
  ];

  // Saturation color based on drive
  const satColor = settings.drive > 300 ? '#ff0040' : settings.drive > 150 ? '#f97316' : '#f43f5e';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4" style={{ color: satColor }} />
          <span className="text-sm font-bold text-neutral-200">Distorção / Saturador</span>
          {settings.enabled && settings.drive > 200 && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-900/60 text-red-300 animate-pulse">
              CLIP
            </span>
          )}
        </div>
        <button
          onClick={() => set({ enabled: !settings.enabled })}
          className={`transition-colors ${settings.enabled ? 'text-rose-400' : 'text-neutral-600'}`}
        >
          {settings.enabled ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
        </button>
      </div>

      <div className={`space-y-4 transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
        {/* Mode selector */}
        <div className="flex gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => set({ mode: m.id })}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                settings.mode === m.id
                  ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                  : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:border-rose-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Wave curve */}
        <WaveCurve drive={settings.drive} mode={settings.mode} />

        {/* Knobs */}
        <div className="flex items-end justify-around">
          <Knob
            value={settings.drive} min={0} max={400} label="Drive"
            color={satColor}
            onChange={(v) => set({ drive: v })}
          />
          <Knob
            value={settings.tone} min={200} max={8000} label="Tone" unit="Hz"
            color={satColor}
            onChange={(v) => set({ tone: v })}
          />
          {/* Saturation bar */}
          <div className="flex flex-col items-center gap-1">
            <div className="w-4 h-20 bg-neutral-900 rounded-full border border-neutral-700 overflow-hidden flex flex-col-reverse">
              <div
                className="w-full rounded-full transition-all duration-100"
                style={{
                  height: `${Math.min(100, (settings.drive / 400) * 100)}%`,
                  background: `linear-gradient(to top, #f43f5e, ${satColor})`,
                }}
              />
            </div>
            <span className="text-[9px] text-neutral-500 uppercase tracking-widest">SAT</span>
          </div>
        </div>
      </div>
    </div>
  );
};

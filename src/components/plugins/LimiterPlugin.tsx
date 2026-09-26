import React, { useRef, useEffect, useState, useCallback } from 'react';
import { ShieldAlert } from 'lucide-react';

export interface LimiterSettings {
  enabled: boolean;
  ceiling: number;   // -12 to 0 dB
  release: number;   // 0.01 to 1s
}

interface LimiterPluginProps {
  settings: LimiterSettings;
  onChange: (s: LimiterSettings) => void;
}

function Knob({
  value, min, max, label, unit = '', decimals = 2, color = '#10b981',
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
        className="w-11 h-11 rounded-full border border-zinc-800 bg-zinc-900/60 flex items-center justify-center cursor-ns-resize relative hover:border-zinc-700 transition-colors"
        onMouseDown={handleMouseDown}
      >
        <div
          className="w-0.5 h-3 rounded-full absolute bottom-1.5 left-1/2 -translate-x-1/2 origin-bottom bg-zinc-300"
          style={{ transform: `translateX(-50%) rotate(${angle}deg)` }}
        />
      </div>
      <span className="text-[10px] font-mono text-zinc-300 tabular-nums">
        {value.toFixed(decimals)}{unit}
      </span>
      <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider">{label}</span>
    </div>
  );
}

// ── Peak Meter ─────────────────────────────────────────────────────────────────
function PeakMeter({ ceiling }: { ceiling: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const peakHoldRef = useRef(0);
  const peakTimerRef = useRef(0);
  const levelRef = useRef(0);
  const [isClipping, setIsClipping] = useState(false);
  const clipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerClip = useCallback(() => {
    setIsClipping(true);
    if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
    clipTimerRef.current = setTimeout(() => setIsClipping(false), 2000);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;

    const draw = () => {
      // Simulate audio level
      const target = Math.random() * 0.8 + 0.1;
      levelRef.current += (target - levelRef.current) * 0.15;
      const lvl = levelRef.current;

      const lvlDb = lvl > 0 ? 20 * Math.log10(lvl) : -48;
      if (lvlDb > ceiling) triggerClip();

      if (lvl > peakHoldRef.current) {
        peakHoldRef.current = lvl;
        peakTimerRef.current = 60;
      } else {
        if (peakTimerRef.current > 0) peakTimerRef.current--;
        else peakHoldRef.current *= 0.96;
      }

      ctx.clearRect(0, 0, w, h);

      // Background
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, w, h);

      const chW = w / 2 - 2;

      // Draw two channels (L / R)
      [0, 1].forEach((ch) => {
        const x = ch * (chW + 2) + 1;
        const barH = Math.min(h, lvl * h * (ch === 1 ? 0.95 : 1));
        const y = h - barH;

        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, '#10b981');
        grad.addColorStop(0.7, '#10b981');
        grad.addColorStop(0.85, '#f59e0b');
        grad.addColorStop(1, '#ef4444');

        ctx.fillStyle = grad;
        ctx.fillRect(x, y, chW, barH);

        // Peak line
        const peakY = h - Math.min(h, peakHoldRef.current * h);
        ctx.fillStyle = '#f4f4f5';
        ctx.fillRect(x, peakY - 1, chW, 2);
      });

      // Ceiling line
      const ceilY = ((0 - ceiling) / 48) * h;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(0, ceilY);
      ctx.lineTo(w, ceilY);
      ctx.stroke();
      ctx.setLineDash([]);

      rafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [ceiling, triggerClip]);

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex gap-1 text-[9px] font-mono text-zinc-500 w-full justify-between px-1">
        <span>L</span><span>R</span>
      </div>
      <canvas
        ref={canvasRef}
        width={70}
        height={120}
        className="rounded-lg bg-zinc-900 border border-zinc-800"
      />
      <div className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold transition-colors ${
        isClipping ? 'bg-red-600 text-white animate-pulse' : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
      }`}>
        {isClipping ? '⚠ CLIP' : 'PEAK'}
      </div>
    </div>
  );
}

// ── dBFS scale labels ────────────────────────────────────────────────────────
const DB_MARKS = [0, -3, -6, -12, -18, -24, -36, -48];

export const LimiterPlugin: React.FC<LimiterPluginProps> = ({ settings, onChange }) => {
  const set = (patch: Partial<LimiterSettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-zinc-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">Limiter de Pico</span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
            MASTER OUT
          </span>
        </div>
        {/* Switch de Console Padronizado com LED */}
        <button
          type="button"
          onClick={() => set({ enabled: !settings.enabled })}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer"
          title={settings.enabled ? 'Clique para Bypass' : 'Clique para Ativar'}
        >
          <div
            className={`w-2 h-2 rounded-full transition-all ${
              settings.enabled
                ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400'
                : 'bg-zinc-700/60 border border-zinc-600'
            }`}
          />
          <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
            {settings.enabled ? 'POWER' : 'BYPASS'}
          </span>
        </button>
      </div>

      <div
        className={`flex flex-col gap-4 transition-all duration-200 ${
          settings.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        <div className="flex items-start gap-6">
          {/* Peak Meter */}
          <div className="flex-shrink-0">
            <PeakMeter ceiling={settings.ceiling} />
          </div>

          {/* Controls */}
          <div className="flex-1 space-y-4">
            {/* dB scale */}
            <div className="flex items-center gap-2">
              <div className="flex flex-col justify-between text-[9px] font-mono text-zinc-500 h-28 text-right pr-1">
                {DB_MARKS.map((db) => <span key={db}>{db}</span>)}
              </div>
              <div className="flex-1 h-28 bg-zinc-900/40 rounded-xl border border-zinc-900 relative overflow-hidden">
                {/* Ceiling indicator */}
                <div
                  className="absolute left-0 right-0 border-b border-dashed border-red-500/80"
                  style={{ top: `${((0 - settings.ceiling) / 48) * 100}%` }}
                />
                <div
                  className="absolute right-2 text-[9px] font-bold font-mono text-zinc-300"
                  style={{ top: `${Math.max(0, ((0 - settings.ceiling) / 48) * 100) - 1}%` }}
                >
                  {settings.ceiling.toFixed(1)}dB
                </div>
              </div>
            </div>

            {/* Knobs */}
            <div className="flex justify-around bg-zinc-900/10 p-3 rounded-xl border border-zinc-900/40">
              <Knob
                value={settings.ceiling} min={-12} max={0} label="Ceiling" unit="dB"
                color="#6366f1"
                onChange={(v) => set({ ceiling: v })}
              />
              <Knob
                value={settings.release} min={0.01} max={1} label="Release" unit="s"
                color="#6366f1"
                onChange={(v) => set({ release: v })}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

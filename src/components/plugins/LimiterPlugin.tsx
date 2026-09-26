import React, { useRef, useEffect, useState, useCallback } from 'react';
import { ShieldAlert, ToggleLeft, ToggleRight } from 'lucide-react';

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

// ── Peak Meter ─────────────────────────────────────────────────────────────────
function PeakMeter({ ceiling }: { ceiling: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const peakHoldRef = useRef(0);
  const peakTimerRef = useRef(0);
  // Simulate random peak levels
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
      // Simulate audio level (in a real implementation, plug into AnalyserNode)
      levelRef.current = Math.max(0, levelRef.current + (Math.random() * 0.15 - 0.06));
      levelRef.current = Math.min(1, levelRef.current);
      const level = levelRef.current;

      // Peak hold
      if (level > peakHoldRef.current) {
        peakHoldRef.current = level;
        peakTimerRef.current = Date.now();
      } else if (Date.now() - peakTimerRef.current > 1500) {
        peakHoldRef.current = Math.max(0, peakHoldRef.current - 0.005);
      }

      // Check clipping (above ceiling)
      const ceilingLinear = Math.pow(10, ceiling / 20);
      if (level > ceilingLinear) triggerClip();

      ctx.clearRect(0, 0, w, h);

      // Draw bars (stereo simulation — just mirror L/R)
      const drawBar = (x: number, bw: number, lvl: number) => {
        const barH = lvl * h;
        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, '#10b981');
        grad.addColorStop(0.6, '#f59e0b');
        grad.addColorStop(0.85, '#f97316');
        grad.addColorStop(1, '#ef4444');
        ctx.fillStyle = grad;
        ctx.fillRect(x, h - barH, bw, barH);

        // Peak hold line
        const peakY = h - peakHoldRef.current * h;
        ctx.fillStyle = peakHoldRef.current > 0.9 ? '#ef4444' : '#fff';
        ctx.fillRect(x, peakY - 1, bw, 2);

        // Ceiling line
        const ceilingY = h - ceilingLinear * h;
        ctx.strokeStyle = 'rgba(16,185,129,0.6)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, ceilingY);
        ctx.lineTo(x + bw, ceilingY);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      const slightVariation = Math.random() * 0.05;
      drawBar(4, w / 2 - 8, Math.max(0, level - slightVariation));
      drawBar(w / 2 + 4, w / 2 - 8, Math.max(0, level));

      rafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      cancelAnimationFrame(rafRef.current);
      if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
    };
  }, [ceiling, triggerClip]);

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex gap-1 text-[9px] text-neutral-500 w-full justify-between px-1">
        <span>L</span><span>R</span>
      </div>
      <canvas
        ref={canvasRef}
        width={80}
        height={120}
        className="rounded bg-neutral-950 border border-neutral-800"
      />
      <div className={`px-2 py-0.5 rounded text-[9px] font-bold transition-colors ${
        isClipping ? 'bg-red-600 text-white animate-pulse' : 'bg-neutral-800 text-neutral-500'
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
    <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-md space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">Limiter de Pico</span>
          <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-400 font-bold border border-emerald-800/50">
            MASTER OUT
          </span>
        </div>
        <button
          type="button"
          onClick={() => set({ enabled: !settings.enabled })}
          className={`transition-colors cursor-pointer ${settings.enabled ? 'text-emerald-400' : 'text-zinc-600'}`}
        >
          {settings.enabled ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
        </button>
      </div>

      <div className={`transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'}`}>
        <div className="flex items-start gap-8">
          {/* Peak Meter */}
          <div className="flex-shrink-0">
            <PeakMeter ceiling={settings.ceiling} />
          </div>

          {/* Controls */}
          <div className="flex-1 space-y-5">
            {/* dB scale */}
            <div className="flex items-center gap-2">
              <div className="flex flex-col justify-between text-[9px] text-zinc-500 h-28 text-right pr-1">
                {DB_MARKS.map((db) => <span key={db}>{db}</span>)}
              </div>
              <div className="flex-1 h-28 bg-zinc-950 rounded-xl border border-zinc-800/80 relative overflow-hidden">
                {/* Ceiling indicator */}
                <div
                  className="absolute left-0 right-0 border-b-2 border-emerald-500/70 border-dashed"
                  style={{ top: `${((0 - settings.ceiling) / 48) * 100}%` }}
                />
                <div
                  className="absolute right-2 text-[9px] font-bold font-mono text-emerald-400"
                  style={{ top: `${Math.max(0, ((0 - settings.ceiling) / 48) * 100) - 1}%` }}
                >
                  {settings.ceiling.toFixed(1)}dB
                </div>
              </div>
            </div>

            {/* Knobs */}
            <div className="flex justify-around bg-zinc-950/40 p-3 rounded-xl border border-zinc-800/60">
              <Knob
                value={settings.ceiling} min={-12} max={0} label="Ceiling" unit="dB"
                color="#10b981"
                onChange={(v) => set({ ceiling: v })}
              />
              <Knob
                value={settings.release} min={0.01} max={1} label="Release" unit="s"
                color="#10b981"
                onChange={(v) => set({ release: v })}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

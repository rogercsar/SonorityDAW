import React, { useRef, useEffect } from 'react';
import { Wind, ToggleLeft, ToggleRight } from 'lucide-react';

export interface FlangerSettings {
  enabled: boolean;
  rate: number;       // 0.1–10 Hz (LFO speed)
  depth: number;      // 0–1
  feedback: number;   // 0–0.9
  mix: number;        // 0–1
}

interface FlangerPluginProps {
  settings: FlangerSettings;
  onChange: (s: FlangerSettings) => void;
}

function Knob({
  value, min, max, label, unit = '', decimals = 2, color = '#06b6d4',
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

// ── Animated LFO wave display ─────────────────────────────────────────────────
function LfoDisplay({ rate, depth }: { rate: number; depth: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const tRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(6,182,212,0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.stroke();

      // LFO sine
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 6;
      ctx.shadowColor = '#06b6d4';
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const t = tRef.current + (x / w) * 4;
        const y = h / 2 - (Math.sin(t * rate * 0.5) * depth * (h / 2 - 4));
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      tRef.current += 0.04;
      rafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [rate, depth]);

  return (
    <canvas
      ref={canvasRef}
      width={300}
      height={60}
      className="rounded-lg bg-neutral-950 border border-neutral-800 w-full"
    />
  );
}

export const FlangerPlugin: React.FC<FlangerPluginProps> = ({ settings, onChange }) => {
  const set = (patch: Partial<FlangerSettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wind className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-bold text-neutral-200">Flanger</span>
        </div>
        <button
          onClick={() => set({ enabled: !settings.enabled })}
          className={`transition-colors ${settings.enabled ? 'text-cyan-400' : 'text-neutral-600'}`}
        >
          {settings.enabled ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
        </button>
      </div>

      <div className={`space-y-4 transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
        {/* Animated LFO */}
        <LfoDisplay rate={settings.rate} depth={settings.depth} />

        {/* Knobs */}
        <div className="flex items-end justify-around">
          <Knob
            value={settings.rate} min={0.1} max={10} label="Rate" unit="Hz"
            color="#06b6d4"
            onChange={(v) => set({ rate: v })}
          />
          <Knob
            value={settings.depth} min={0} max={1} label="Depth"
            color="#06b6d4"
            onChange={(v) => set({ depth: v })}
          />
          <Knob
            value={settings.feedback} min={0} max={0.9} label="Feedback"
            color="#06b6d4"
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            value={settings.mix} min={0} max={1} label="Mix"
            color="#06b6d4"
            onChange={(v) => set({ mix: v })}
          />
        </div>

        {/* Rate indicator */}
        <div className="flex items-center gap-2">
          <p className="text-[10px] text-neutral-500">LFO Rate:</p>
          <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-500 rounded-full transition-all"
              style={{ width: `${((settings.rate - 0.1) / 9.9) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-cyan-400 w-14 text-right">
            {settings.rate.toFixed(2)} Hz
          </span>
        </div>
      </div>
    </div>
  );
};

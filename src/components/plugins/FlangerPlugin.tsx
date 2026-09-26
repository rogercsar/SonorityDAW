import React, { useRef, useEffect } from 'react';
import { Wind, Power } from 'lucide-react';
import { Knob } from './common/Knob';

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

// ── Animated LFO wave display ──────────────────────────────────────────────────
function LfoDisplay({ rate, depth, enabled }: { rate: number; depth: number; enabled: boolean }) {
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

      // Grid
      ctx.strokeStyle = 'rgba(6,182,212,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.stroke();

      // LFO fill
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, 'rgba(6,182,212,0.25)');
      gradient.addColorStop(1, 'rgba(6,182,212,0)');

      const points: [number, number][] = [];
      for (let x = 0; x < w; x++) {
        const t = tRef.current + (x / w) * 4;
        const y = h / 2 - (Math.sin(t * rate * 0.5) * depth * (h / 2 - 6));
        points.push([x, y]);
      }

      // Fill area
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.lineTo(w, h / 2);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();

      // Line
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#06b6d4';
      ctx.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
      ctx.shadowBlur = 0;

      tRef.current += 0.04;
      rafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [rate, depth, enabled]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={70}
      className="rounded-lg bg-neutral-950 border border-neutral-800 w-full"
    />
  );
}

export const FlangerPlugin: React.FC<FlangerPluginProps> = ({ settings, onChange }) => {
  const set = (patch: Partial<FlangerSettings>) => onChange({ ...settings, ...patch });

  // Flanger character descriptor
  const character =
    settings.rate < 1 ? 'Slow Sweep (Chorus)'
    : settings.rate < 4 ? 'Classic Flanger'
    : 'Fast Vibrato';

  return (
    <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80 mb-4">
        <div className="flex items-center gap-2">
          <Wind className="w-4 h-4 text-cyan-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Flanger com LFO
          </h4>
          <span className="text-[10px] text-cyan-400 font-mono bg-cyan-950/50 px-2 py-0.5 rounded border border-cyan-800/40">{character}</span>
        </div>
        <button
          type="button"
          onClick={() => set({ enabled: !settings.enabled })}
          className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
            settings.enabled
              ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_10px_rgba(6,182,212,0.2)]'
              : 'bg-zinc-800 text-zinc-500 border border-zinc-700'
          }`}
        >
          <Power className="w-3 h-3" />
          {settings.enabled ? 'ATIVO' : 'BYPASS'}
        </button>
      </div>

      <div className={`space-y-4 transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'}`}>
        {/* LFO visualizer */}
        <LfoDisplay rate={settings.rate} depth={settings.depth} enabled={settings.enabled} />

        {/* LFO rate indicator bar */}
        <div className="flex items-center gap-3 bg-zinc-950 border border-zinc-800/80 rounded-xl px-3 py-2">
          <span className="text-[9px] uppercase font-bold text-zinc-500 w-16 flex-shrink-0">LFO Rate</span>
          <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-600 to-sky-400 rounded-full transition-all"
              style={{ width: `${((settings.rate - 0.1) / 9.9) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-mono font-bold text-cyan-400 w-14 text-right tabular-nums">
            {settings.rate.toFixed(2)} Hz
          </span>
        </div>

        {/* Knobs */}
        <div className="grid grid-cols-4 gap-2 bg-zinc-950/40 p-3 rounded-xl border border-zinc-800/60">
          <Knob
            label="Rate"
            value={Number(settings.rate.toFixed(2))}
            min={0.1}
            max={10}
            step={0.1}
            unit="Hz"
            color="#06b6d4"
            size={52}
            onChange={(v) => set({ rate: v })}
          />
          <Knob
            label="Depth"
            value={Number(settings.depth.toFixed(2))}
            min={0}
            max={1}
            step={0.01}
            color="#06b6d4"
            size={52}
            onChange={(v) => set({ depth: v })}
          />
          <Knob
            label="Feedback"
            value={Number(settings.feedback.toFixed(2))}
            min={0}
            max={0.9}
            step={0.01}
            color="#06b6d4"
            size={52}
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            label="Mix"
            value={Number(settings.mix.toFixed(2))}
            min={0}
            max={1}
            step={0.01}
            color="#06b6d4"
            size={52}
            onChange={(v) => set({ mix: v })}
          />
        </div>
      </div>
    </div>
  );
};

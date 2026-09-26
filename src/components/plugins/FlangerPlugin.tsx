import React, { useRef, useEffect } from 'react';
import { Wind } from 'lucide-react';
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
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.stroke();

      // LFO fill
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, 'rgba(99, 102, 241, 0.2)');
      gradient.addColorStop(1, 'rgba(99, 102, 241, 0)');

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
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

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
      className="rounded-xl bg-zinc-900/40 border border-zinc-900 w-full"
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
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Wind className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Flanger com LFO
          </h4>
          <span className="text-[10px] text-zinc-400 font-mono bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
            {character}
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
        {/* LFO visualizer */}
        <LfoDisplay rate={settings.rate} depth={settings.depth} enabled={settings.enabled} />

        {/* LFO rate indicator bar */}
        <div className="flex items-center gap-3 bg-zinc-900/40 border border-zinc-900 rounded-xl px-3 py-2">
          <span className="text-[9px] font-mono uppercase font-bold text-zinc-500 w-16 flex-shrink-0">LFO Rate</span>
          <div className="flex-1 h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
            <div
              className="h-full bg-zinc-400 rounded-full transition-all"
              style={{ width: `${((settings.rate - 0.1) / 9.9) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-zinc-300 w-14 text-right tabular-nums">
            {settings.rate.toFixed(2)} Hz
          </span>
        </div>

        {/* Knobs */}
        <div className="flex flex-wrap gap-6 p-3 bg-zinc-900/10 border border-zinc-900/40 rounded-xl justify-around items-center">
          <Knob
            label="Rate"
            value={Number(settings.rate.toFixed(2))}
            min={0.1}
            max={10}
            step={0.1}
            unit="Hz"
            color="#6366f1"
            size={50}
            onChange={(v) => set({ rate: v })}
          />
          <Knob
            label="Depth"
            value={Number(settings.depth.toFixed(2))}
            min={0}
            max={1}
            step={0.01}
            color="#6366f1"
            size={50}
            onChange={(v) => set({ depth: v })}
          />
          <Knob
            label="Feedback"
            value={Number(settings.feedback.toFixed(2))}
            min={0}
            max={0.9}
            step={0.01}
            color="#6366f1"
            size={50}
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            label="Mix"
            value={Number(settings.mix.toFixed(2))}
            min={0}
            max={1}
            step={0.01}
            color="#6366f1"
            size={50}
            onChange={(v) => set({ mix: v })}
          />
        </div>
      </div>
    </div>
  );
};

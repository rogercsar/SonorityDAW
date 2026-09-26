import React, { useRef, useEffect } from 'react';
import { Flame } from 'lucide-react';
import { Knob } from './common/Knob';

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

// ── Transfer curve preview ─────────────────────────────────────────────────────
function WaveCurve({ drive, mode }: { drive: number; mode: DistortionSettings['mode'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Diagonal linear reference
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h); ctx.lineTo(w, 0);
    ctx.stroke();

    // Saturation curve
    const satColor = drive > 300 ? '#ef4444' : drive > 150 ? '#f59e0b' : '#6366f1';
    ctx.strokeStyle = satColor;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 4;
    ctx.shadowColor = satColor;
    ctx.beginPath();
    const k = drive / 100;
    for (let i = 0; i < w; i++) {
      const x = (i / w) * 2 - 1;
      let y: number;
      if (drive === 0) {
        y = x;
      } else if (mode === 'soft') {
        y = Math.tanh(x * (1 + k * 3));
      } else if (mode === 'hard') {
        y = Math.max(-1, Math.min(1, x * (1 + k * 4)));
      } else {
        y = x > 0 ? 1 - Math.exp(-x * (1 + k * 3)) : -(1 - Math.exp(x * (1 + k * 3)));
      }
      const py = h / 2 - (y * h) / 2;
      i === 0 ? ctx.moveTo(i, py) : ctx.lineTo(i, py);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }, [drive, mode]);

  return (
    <canvas
      ref={canvasRef}
      width={300}
      height={90}
      className="rounded-xl bg-zinc-900/40 border border-zinc-900 w-full"
    />
  );
}

export const DistortionPlugin: React.FC<DistortionPluginProps> = ({ settings, onChange }) => {
  const set = (patch: Partial<DistortionSettings>) => onChange({ ...settings, ...patch });

  const MODES: { id: DistortionSettings['mode']; label: string; desc: string }[] = [
    { id: 'soft', label: 'Soft Clip', desc: 'Harmônico suave analógico' },
    { id: 'hard', label: 'Hard Clip', desc: 'Saturação digital agressiva' },
    { id: 'fuzz', label: 'Fuzz',      desc: 'Fuzz com assimetria extrema' },
  ];

  const satColor = settings.drive > 300 ? '#ef4444' : settings.drive > 150 ? '#f59e0b' : '#6366f1';
  const satPct = (settings.drive / 400) * 100;

  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Distorção / Saturador Drive
          </h4>
          {settings.enabled && settings.drive > 200 && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-rose-950/50 text-rose-400 border border-rose-800/60">
              CLIP
            </span>
          )}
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
        {/* Mode selector */}
        <div>
          <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider mb-2">Modo de Saturação</p>
          <div className="flex gap-2">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => set({ mode: m.id })}
                title={m.desc}
                className={`flex-1 py-1.5 rounded-lg text-[10px] font-mono font-medium border transition-all cursor-pointer ${
                  settings.mode === m.id
                    ? 'bg-zinc-900 border-indigo-500/60 text-zinc-200 shadow-sm'
                    : 'bg-zinc-900/40 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Transfer curve */}
        <WaveCurve drive={settings.drive} mode={settings.mode} />

        {/* Saturation bar + Knobs */}
        <div className="flex items-center gap-4 bg-zinc-900/10 p-3 rounded-xl border border-zinc-900/40">
          {/* Saturation VU bar */}
          <div className="flex flex-col items-center gap-1 flex-shrink-0">
            <p className="text-[9px] font-mono uppercase font-bold text-zinc-500 tracking-wider">SAT</p>
            <div className="w-4 h-20 bg-zinc-900 rounded-full border border-zinc-800 overflow-hidden flex flex-col-reverse">
              <div
                className="w-full rounded-full transition-all duration-100"
                style={{
                  height: `${satPct}%`,
                  background: satColor,
                }}
              />
            </div>
            <span className="text-[9px] font-mono text-zinc-500">{Math.round(satPct)}%</span>
          </div>

          {/* Knobs */}
          <div className="flex-1 flex flex-wrap gap-6 justify-around items-center">
            <Knob
              label="Drive"
              value={Math.round(settings.drive)}
              min={0}
              max={400}
              step={1}
              color={satColor}
              size={52}
              onChange={(v) => set({ drive: v })}
            />
            <Knob
              label="Tone"
              value={Math.round(settings.tone)}
              min={200}
              max={8000}
              step={50}
              unit="Hz"
              color={satColor}
              size={52}
              onChange={(v) => set({ tone: v })}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

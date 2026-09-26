import React, { useState } from 'react';
import { Clock, Power } from 'lucide-react';
import { Knob } from './common/Knob';

interface DelaySettings {
  enabled: boolean;
  delayMs: number;      // 0–1000ms
  feedback: number;     // 0–0.95
  cutoff: number;       // 200–8000 Hz
  mix: number;          // 0–1
  syncToBpm: boolean;
}

interface DelayPluginProps {
  settings: DelaySettings;
  bpm?: number;
  onChange: (s: DelaySettings) => void;
}

// ── Sync options (fractions of a beat) ───────────────────────────────────────
const SYNC_OPTIONS: { label: string; beats: number }[] = [
  { label: '1/8',   beats: 0.5 },
  { label: '1/4',   beats: 1   },
  { label: '3/8',   beats: 1.5 },
  { label: '1/2',   beats: 2   },
  { label: '3/4',   beats: 3   },
  { label: '1 bar', beats: 4   },
];

export const DelayPlugin: React.FC<DelayPluginProps> = ({ settings, bpm = 120, onChange }) => {
  const [syncIdx, setSyncIdx] = useState(1); // default 1/4 beat

  const set = (patch: Partial<DelaySettings>) => onChange({ ...settings, ...patch });

  const syncDelay = (idx: number) => {
    setSyncIdx(idx);
    const beatMs = (60 / bpm) * 1000;
    const ms = beatMs * SYNC_OPTIONS[idx].beats;
    set({ delayMs: Math.min(1000, ms), syncToBpm: true });
  };

  // Visual echo tap dots
  const tapCount = Math.min(6, Math.max(1, Math.round(1000 / Math.max(settings.delayMs, 1))));
  const echoOpacities = Array.from({ length: 6 }, (_, i) =>
    i < tapCount ? Math.pow(settings.feedback, i + 1) : 0
  );

  return (
    <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80 mb-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Delay Estéreo Sincronizado
          </h4>
        </div>
        <button
          type="button"
          onClick={() => set({ enabled: !settings.enabled })}
          className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
            settings.enabled
              ? 'bg-amber-600/20 text-amber-300 border border-amber-500/40 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
              : 'bg-zinc-800 text-zinc-500 border border-zinc-700'
          }`}
        >
          <Power className="w-3 h-3" />
          {settings.enabled ? 'ATIVO' : 'BYPASS'}
        </button>
      </div>

      <div className={`space-y-4 transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'}`}>
        {/* BPM Sync grid */}
        <div>
          <p className="text-[10px] text-zinc-500 uppercase tracking-widest mb-2 font-semibold">
            Sincronizar ao BPM ({bpm} BPM)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SYNC_OPTIONS.map((opt, i) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => syncDelay(i)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                  settings.syncToBpm && syncIdx === i
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-sm shadow-amber-900/40'
                    : 'bg-zinc-900 border-zinc-750 text-zinc-400 hover:border-amber-600 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Echo visualizer */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-3">
          <p className="text-[9px] text-zinc-500 uppercase tracking-widest mb-2 font-semibold">Eco Repetições</p>
          <div className="flex items-end gap-2 h-10">
            {/* Original hit */}
            <div className="w-3 bg-amber-500 rounded-t h-full" />
            {echoOpacities.map((op, i) => (
              <div
                key={i}
                className="w-3 bg-amber-500 rounded-t transition-all duration-150"
                style={{ height: `${Math.max(4, op * 100)}%`, opacity: Math.max(0.08, op) }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 mt-2">
            <div className="flex-1 h-1 bg-zinc-850 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full transition-all"
                style={{ width: `${(settings.delayMs / 1000) * 100}%` }}
              />
            </div>
            <span className="text-[10px] font-mono font-bold text-amber-400 w-14 text-right tabular-nums">
              {settings.delayMs.toFixed(0)} ms
            </span>
          </div>
        </div>

        {/* Knobs */}
        <div className="grid grid-cols-4 gap-2 bg-zinc-950/40 p-3 rounded-xl border border-zinc-800/60">
          <Knob
            label="Delay"
            value={Math.round(settings.delayMs)}
            min={0}
            max={1000}
            step={1}
            unit="ms"
            color="#f59e0b"
            size={52}
            onChange={(v) => set({ delayMs: v, syncToBpm: false })}
          />
          <Knob
            label="Feedback"
            value={Number(settings.feedback.toFixed(2))}
            min={0}
            max={0.95}
            step={0.01}
            color="#f59e0b"
            size={52}
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            label="Cutoff"
            value={Math.round(settings.cutoff)}
            min={200}
            max={8000}
            step={50}
            unit="Hz"
            color="#f59e0b"
            size={52}
            onChange={(v) => set({ cutoff: v })}
          />
          <Knob
            label="Mix"
            value={Number(settings.mix.toFixed(2))}
            min={0}
            max={1}
            step={0.01}
            color="#f59e0b"
            size={52}
            onChange={(v) => set({ mix: v })}
          />
        </div>
      </div>
    </div>
  );
};

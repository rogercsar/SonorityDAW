import React, { useState } from 'react';
import { Clock } from 'lucide-react';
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
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Delay Estéreo Sincronizado
          </h4>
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
        {/* BPM Sync grid */}
        <div>
          <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider mb-2">
            Sincronizar ao BPM ({bpm} BPM)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SYNC_OPTIONS.map((opt, i) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => syncDelay(i)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium border transition-all cursor-pointer ${
                  settings.syncToBpm && syncIdx === i
                    ? 'bg-zinc-900 border-indigo-500/60 text-zinc-200 shadow-sm'
                    : 'bg-zinc-900/40 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Echo visualizer */}
        <div className="bg-zinc-900/40 border border-zinc-900 rounded-xl p-3">
          <p className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider mb-2">Eco Repetições</p>
          <div className="flex items-end gap-2 h-10">
            {/* Original hit */}
            <div className="w-2.5 bg-zinc-400 rounded-t h-full" />
            {echoOpacities.map((op, i) => (
              <div
                key={i}
                className="w-2.5 bg-zinc-500 rounded-t transition-all duration-150"
                style={{ height: `${Math.max(4, op * 100)}%`, opacity: Math.max(0.12, op) }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 mt-2">
            <div className="flex-1 h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
              <div
                className="h-full bg-zinc-400 rounded-full transition-all"
                style={{ width: `${(settings.delayMs / 1000) * 100}%` }}
              />
            </div>
            <span className="text-[10px] font-mono text-zinc-300 w-14 text-right tabular-nums">
              {settings.delayMs.toFixed(0)} ms
            </span>
          </div>
        </div>

        {/* Knobs */}
        <div className="flex flex-wrap gap-6 p-3 bg-zinc-900/10 border border-zinc-900/40 rounded-xl justify-around items-center">
          <Knob
            label="Delay"
            value={Math.round(settings.delayMs)}
            min={0}
            max={1000}
            step={1}
            unit="ms"
            color="#6366f1"
            size={50}
            onChange={(v) => set({ delayMs: v, syncToBpm: false })}
          />
          <Knob
            label="Feedback"
            value={Number(settings.feedback.toFixed(2))}
            min={0}
            max={0.95}
            step={0.01}
            color="#6366f1"
            size={50}
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            label="Cutoff"
            value={Math.round(settings.cutoff)}
            min={200}
            max={8000}
            step={50}
            unit="Hz"
            color="#6366f1"
            size={50}
            onChange={(v) => set({ cutoff: v })}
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

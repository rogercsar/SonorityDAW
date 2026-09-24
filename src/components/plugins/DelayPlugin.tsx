import React, { useRef, useEffect, useState } from 'react';
import { Clock, ToggleLeft, ToggleRight } from 'lucide-react';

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

// ── Knob ────────────────────────────────────────────────────────────────────
function Knob({
  value, min, max, label, unit = '', decimals = 0,
  color = '#6366f1',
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

// ── Sync options (fractions of a beat) ───────────────────────────────────────
const SYNC_OPTIONS: { label: string; beats: number }[] = [
  { label: '1/8', beats: 0.5 },
  { label: '1/4', beats: 1 },
  { label: '1/2', beats: 2 },
  { label: '1 bar', beats: 4 },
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

  return (
    <div className="space-y-4">
      {/* Enable toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-bold text-neutral-200">Delay / Eco</span>
        </div>
        <button
          onClick={() => set({ enabled: !settings.enabled })}
          className={`transition-colors ${settings.enabled ? 'text-amber-400' : 'text-neutral-600'}`}
        >
          {settings.enabled ? <ToggleRight className="w-6 h-6" /> : <ToggleLeft className="w-6 h-6" />}
        </button>
      </div>

      <div className={`transition-opacity ${settings.enabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
        {/* BPM Sync buttons */}
        <div className="mb-4">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-1.5">Sincronizar ao BPM</p>
          <div className="flex gap-1.5">
            {SYNC_OPTIONS.map((opt, i) => (
              <button
                key={opt.label}
                onClick={() => syncDelay(i)}
                className={`px-2.5 py-1 rounded-md text-[10px] font-bold border transition-all ${
                  settings.syncToBpm && syncIdx === i
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:border-amber-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Knobs */}
        <div className="flex items-end justify-around">
          <Knob
            value={settings.delayMs} min={0} max={1000} label="Delay" unit="ms"
            color="#f59e0b"
            onChange={(v) => set({ delayMs: v, syncToBpm: false })}
          />
          <Knob
            value={settings.feedback} min={0} max={0.95} label="Feedback" decimals={2}
            color="#f59e0b"
            onChange={(v) => set({ feedback: v })}
          />
          <Knob
            value={settings.cutoff} min={200} max={8000} label="Cutoff" unit="Hz"
            color="#f59e0b"
            onChange={(v) => set({ cutoff: v })}
          />
          <Knob
            value={settings.mix} min={0} max={1} label="Mix" decimals={2}
            color="#f59e0b"
            onChange={(v) => set({ mix: v })}
          />
        </div>

        {/* Visual tap indicator */}
        <div className="mt-4 flex items-center gap-2">
          <p className="text-[10px] text-neutral-500">Tempo:</p>
          <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all"
              style={{ width: `${(settings.delayMs / 1000) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-amber-400 w-12 text-right">
            {settings.delayMs.toFixed(0)}ms
          </span>
        </div>
      </div>
    </div>
  );
};

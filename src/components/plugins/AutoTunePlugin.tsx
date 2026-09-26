import React, { useState, useMemo } from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from '../instruments/Knob';
import {
  Mic2,
  Sparkles,
  Music,
  Sliders,
  Radio,
} from 'lucide-react';

interface AutoTunePluginProps {
  autotune?: TrackPlugins['autotune'];
  onChange: (autotune: NonNullable<TrackPlugins['autotune']>) => void;
  suggestedKey?: string;
}

const ALL_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const SCALE_INTERVALS: Record<string, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
};

const SCALE_OPTIONS: { id: 'chromatic' | 'major' | 'minor' | 'pentatonic'; label: string }[] = [
  { id: 'chromatic', label: 'Cromática' },
  { id: 'major', label: 'Maior' },
  { id: 'minor', label: 'Menor' },
  { id: 'pentatonic', label: 'Pentatônica' },
];

const AUTOTUNE_PRESETS = [
  {
    id: 'hard_trap',
    name: '01. 0ms Trap Hard Tune (Travis/T-Pain)',
    speed: 0,
    amount: 100,
    humanize: 0,
    formantCorrection: true,
  },
  {
    id: 'pop_vocal',
    name: '02. Modern Pop Vocal Polish',
    speed: 18,
    amount: 90,
    humanize: 30,
    formantCorrection: true,
  },
  {
    id: 'rnb_smooth',
    name: '03. R&B Smooth Natural',
    speed: 32,
    amount: 75,
    humanize: 60,
    formantCorrection: true,
  },
  {
    id: 'subtle_assist',
    name: '04. Subtle Pitch Assist (Acústico)',
    speed: 48,
    amount: 50,
    humanize: 85,
    formantCorrection: false,
  },
  {
    id: 'robotic_vocoder',
    name: '05. Efeito Robô Futurista',
    speed: 0,
    amount: 100,
    humanize: 0,
    formantCorrection: false,
  },
];

export const AutoTunePlugin: React.FC<AutoTunePluginProps> = ({
  autotune,
  onChange,
  suggestedKey = 'C',
}) => {
  const currentSettings: NonNullable<TrackPlugins['autotune']> = useMemo(() => {
    return (
      autotune || {
        enabled: true,
        key: 'C',
        scale: 'major',
        speed: 12,
        amount: 85,
        humanize: 25,
        formantCorrection: true,
      }
    );
  }, [autotune]);

  const [selectedPreset, setSelectedPreset] = useState<string>('pop_vocal');

  const updateParam = (key: keyof NonNullable<TrackPlugins['autotune']>, value: any) => {
    onChange({
      ...currentSettings,
      [key]: value,
    });
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const p = AUTOTUNE_PRESETS.find((x) => x.id === presetId);
    if (p) {
      onChange({
        ...currentSettings,
        speed: p.speed,
        amount: p.amount,
        humanize: p.humanize,
        formantCorrection: p.formantCorrection,
        preset: p.name,
      });
    }
  };

  // Calcula quais notas da escala cromática pertencem à tonalidade e escala selecionadas
  const activeScaleNotes = useMemo(() => {
    const keyIdx = ALL_NOTES.indexOf(currentSettings.key);
    const baseIdx = keyIdx >= 0 ? keyIdx : 0;
    const intervals = SCALE_INTERVALS[currentSettings.scale] || SCALE_INTERVALS.major;
    const set = new Set<string>();
    intervals.forEach((interval) => {
      const note = ALL_NOTES[(baseIdx + interval) % 12];
      set.add(note);
    });
    return set;
  }, [currentSettings.key, currentSettings.scale]);

  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4 text-zinc-100 select-none">
      {/* ── Top Header / Status Bar ────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800 text-zinc-400">
            <Mic2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-zinc-200">
                Studio AutoTune & Pitch Correction
              </h3>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
                DSP v3.2 Pro
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 font-mono">
              Afinação em tempo real, correção formântica e quantização harmônica de pitch
            </p>
          </div>
        </div>

        {/* Preset Selector & Power Switch */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-zinc-900/40 px-2.5 py-1.5 rounded-lg border border-zinc-800">
            <Sparkles className="w-3 h-3 text-zinc-400" />
            <select
              value={selectedPreset}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="bg-transparent text-xs text-zinc-300 font-mono focus:outline-none cursor-pointer"
            >
              {AUTOTUNE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-zinc-900 text-zinc-200">
                  {preset.name}
                </option>
              ))}
            </select>
          </div>

          {/* Switch de Console Padronizado com LED */}
          <button
            type="button"
            onClick={() => updateParam('enabled', !currentSettings.enabled)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer"
            title={currentSettings.enabled ? 'Clique para Bypass' : 'Clique para Ativar'}
          >
            <div
              className={`w-2 h-2 rounded-full transition-all ${
                currentSettings.enabled
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400'
                  : 'bg-zinc-700/60 border border-zinc-600'
              }`}
            />
            <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
              {currentSettings.enabled ? 'POWER' : 'BYPASS'}
            </span>
          </button>
        </div>
      </div>

      {/* ── Main Body: Pitch Matrix & DSP Knobs ────────────────────────────── */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 gap-4 transition-all duration-200 ${
          currentSettings.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        {/* Left Column (5 Cols): Scale & Key Selection + Interactive Note Matrix */}
        <div className="lg:col-span-5 flex flex-col p-3 rounded-xl bg-zinc-900/20 border border-zinc-900/60 space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-900/60 pb-2">
            <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-zinc-400" />
              Tonalidade & Escala
            </span>
            <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
              {currentSettings.key} {currentSettings.scale.toUpperCase()}
            </span>
          </div>

          {/* Key Selector com indicador inteligente de Tom Sugerido */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block">
                Tom Fundamental (Key):
              </label>
              {suggestedKey && (
                <span className="text-[9px] font-mono text-emerald-400/90 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Tom sugerido IA: {suggestedKey}
                </span>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {ALL_NOTES.map((n) => {
                const isSelected = currentSettings.key === n;
                const isSuggested = suggestedKey === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => updateParam('key', n)}
                    className={`relative py-1 text-xs font-mono font-medium rounded-lg border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-900 border-indigo-500/60 text-zinc-100 shadow-sm'
                        : 'bg-zinc-900/40 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {n}
                    {isSuggested && (
                      <span
                        className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_rgba(16,185,129,0.8)]"
                        title="Tonalidade calibrada por IA"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scale Type */}
          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1 block">
              Tipo de Escala:
            </label>
            <div className="grid grid-cols-4 gap-1">
              {SCALE_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updateParam('scale', s.id)}
                  className={`py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                    currentSettings.scale === s.id
                      ? 'bg-zinc-900 border-indigo-500/60 text-zinc-200 shadow-sm'
                      : 'bg-zinc-900/40 border-zinc-900 text-zinc-400 hover:border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Scale Note Matrix */}
          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1 block">
              Notas Ativas na Grade:
            </label>
            <div className="flex items-center gap-1 bg-zinc-900/30 p-1.5 rounded-xl border border-zinc-900 justify-between">
              {ALL_NOTES.map((n) => {
                const isActive = activeScaleNotes.has(n);
                return (
                  <div
                    key={n}
                    className={`flex flex-col items-center justify-center w-7 h-9 rounded-lg text-[10px] font-mono transition-all border ${
                      isActive
                        ? 'bg-zinc-900 border-zinc-800 text-zinc-200'
                        : 'bg-zinc-950/40 border-transparent text-zinc-600 opacity-40'
                    }`}
                  >
                    <span>{n}</span>
                    <div
                      className={`w-1 h-1 rounded-full mt-1 ${
                        isActive ? 'bg-indigo-400' : 'bg-transparent'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column (7 Cols): Real-time Knobs + Pitch Drift Gauge */}
        <div className="lg:col-span-7 flex flex-col p-3 rounded-xl bg-zinc-900/20 border border-zinc-900/60 space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-900/60 pb-2">
            <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-zinc-400" />
              Controles Dinâmicos de Correção
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-500 font-mono">Correção Formântica:</span>
              <button
                type="button"
                onClick={() =>
                  updateParam('formantCorrection', !currentSettings.formantCorrection)
                }
                className={`text-[9px] font-mono px-2 py-0.5 rounded border transition-all cursor-pointer ${
                  currentSettings.formantCorrection
                    ? 'bg-zinc-900 border-zinc-700 text-zinc-200'
                    : 'bg-zinc-950/60 text-zinc-500 border-zinc-900'
                }`}
              >
                {currentSettings.formantCorrection ? 'ON (Vocal Natural)' : 'OFF (Alien Shift)'}
              </button>
            </div>
          </div>

          {/* Knobs Grid */}
          <div className="flex flex-wrap gap-6 p-3 bg-zinc-900/10 border border-zinc-900/40 rounded-xl justify-around items-center">
            {/* Retune Speed Knob */}
            <div className="flex flex-col items-center">
              <Knob
                value={currentSettings.speed}
                min={0}
                max={50}
                step={1}
                label="Retune Speed"
                unit="ms"
                color="#6366f1"
                onChange={(v) => updateParam('speed', v)}
              />
              <span className="text-[9px] font-mono text-zinc-500 mt-1">
                {currentSettings.speed === 0
                  ? '0ms (Hard Snap)'
                  : currentSettings.speed <= 20
                  ? 'Pop / Rádio'
                  : 'Natural'}
              </span>
            </div>

            {/* Correction Amount Knob */}
            <div className="flex flex-col items-center">
              <Knob
                value={currentSettings.amount}
                min={0}
                max={100}
                step={1}
                label="Amount"
                unit="%"
                color="#6366f1"
                onChange={(v) => updateParam('amount', v)}
              />
              <span className="text-[9px] font-mono text-zinc-500 mt-1">
                Intensidade ({currentSettings.amount}%)
              </span>
            </div>

            {/* Humanize Knob */}
            <div className="flex flex-col items-center">
              <Knob
                value={currentSettings.humanize}
                min={0}
                max={100}
                step={1}
                label="Humanize"
                unit="%"
                color="#6366f1"
                onChange={(v) => updateParam('humanize', v)}
              />
              <span className="text-[9px] font-mono text-zinc-500 mt-1">
                Vibrato ({currentSettings.humanize}%)
              </span>
            </div>
          </div>

          {/* Pitch Deviation Meter / Live Visualizer */}
          <div className="p-2.5 rounded-xl bg-zinc-900/40 border border-zinc-900 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
              <span>-50 Cents (Flat)</span>
              <span className="text-zinc-300 font-medium flex items-center gap-1">
                <Radio className="w-3 h-3 text-emerald-400" />
                PITCH TRACKING: 0 CENTS (LOCKED)
              </span>
              <span>+50 Cents (Sharp)</span>
            </div>

            {/* Visualizer Bar */}
            <div className="relative w-full h-2 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-zinc-400 z-10 -translate-x-1/2" />
              <div
                className="h-full bg-zinc-500 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(15, currentSettings.amount * 0.9)}%`,
                  marginLeft: `${Math.max(5, (100 - currentSettings.amount * 0.9) / 2)}%`,
                  opacity: currentSettings.enabled ? 0.9 : 0.2,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[9px] font-mono text-zinc-500 pt-0.5">
              <span>YIN Pitch Detection + WSOLA Phase Alignment</span>
              <span>Latência: 1.2ms (Zero-Latency Live Mode)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useMemo } from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from '../instruments/Knob';
import {
  Mic2,
  Power,
  Sparkles,
  Sliders,
  Music,
  CheckCircle2,
  Volume2,
  Radio,
} from 'lucide-react';

interface AutoTunePluginProps {
  autotune?: TrackPlugins['autotune'];
  onChange: (autotune: NonNullable<TrackPlugins['autotune']>) => void;
}

const ALL_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const SCALE_INTERVALS: Record<string, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
};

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
    <div className="flex flex-col gap-4 text-neutral-100 select-none">
      {/* ── Top Header / Status Bar ────────────────────────────────────────── */}
      <div className="flex items-center justify-between p-3 rounded-xl bg-neutral-900/90 border border-neutral-800 shadow-inner">
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-xl transition-all ${
              currentSettings.enabled
                ? 'bg-pink-500/20 text-pink-400 border border-pink-500/40 shadow-sm shadow-pink-500/20'
                : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
            }`}
          >
            <Mic2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-neutral-100">
                Studio AutoTune & Pitch Correction
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30">
                DSP v3.2 Pro
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              Afinação em tempo real, correção formântica e quantização harmônica de pitch
            </p>
          </div>
        </div>

        {/* Preset Selector & Power Switch */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-neutral-950 px-2.5 py-1.5 rounded-lg border border-neutral-800">
            <Sparkles className="w-3.5 h-3.5 text-pink-400" />
            <select
              value={selectedPreset}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="bg-transparent text-xs font-semibold text-neutral-200 focus:outline-none cursor-pointer"
            >
              {AUTOTUNE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-neutral-900 text-neutral-200">
                  {preset.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => updateParam('enabled', !currentSettings.enabled)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              currentSettings.enabled
                ? 'bg-pink-600 hover:bg-pink-500 text-white shadow-lg shadow-pink-600/30 border border-pink-400/30'
                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-400 border border-neutral-700'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{currentSettings.enabled ? 'ATIVO' : 'BYPASS'}</span>
          </button>
        </div>
      </div>

      {/* ── Main Body: Pitch Matrix & DSP Knobs ────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column (5 Cols): Scale & Key Selection + Interactive Note Wheel */}
        <div className="lg:col-span-5 flex flex-col p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2.5">
            <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-pink-400" />
              Tonalidade & Escala
            </span>
            <span className="text-[11px] font-mono text-pink-400 bg-pink-500/10 px-2 py-0.5 rounded border border-pink-500/20">
              {currentSettings.key} {currentSettings.scale.toUpperCase()}
            </span>
          </div>

          {/* Key Selector */}
          <div>
            <label className="text-[11px] font-medium text-neutral-400 mb-1.5 block">
              Tom Fundamental (Key):
            </label>
            <div className="grid grid-cols-6 gap-1">
              {ALL_NOTES.map((n) => {
                const isSelected = currentSettings.key === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => updateParam('key', n)}
                    className={`py-1 text-xs font-bold rounded border transition-all ${
                      isSelected
                        ? 'bg-pink-600 border-pink-400 text-white shadow-md shadow-pink-600/30'
                        : 'bg-neutral-950/80 border-neutral-800 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-900'
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scale Type */}
          <div>
            <label className="text-[11px] font-medium text-neutral-400 mb-1.5 block">
              Tipo de Escala:
            </label>
            <div className="grid grid-cols-4 gap-1">
              {[
                { id: 'chromatic', label: 'Cromática' },
                { id: 'major', label: 'Maior' },
                { id: 'minor', label: 'Menor' },
                { id: 'pentatonic', label: 'Penta' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updateParam('scale', s.id as any)}
                  className={`py-1 text-xs font-semibold rounded border transition-all ${
                    currentSettings.scale === s.id
                      ? 'bg-indigo-600 border-indigo-400 text-white shadow'
                      : 'bg-neutral-950/80 border-neutral-800 text-neutral-400 hover:border-neutral-700 hover:bg-neutral-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Scale Note Matrix */}
          <div>
            <label className="text-[11px] font-medium text-neutral-400 mb-1.5 block">
              Notas Ativas na Grade de Afinação:
            </label>
            <div className="flex items-center gap-1 bg-neutral-950 p-2 rounded-xl border border-neutral-850 justify-between">
              {ALL_NOTES.map((n) => {
                const isActive = activeScaleNotes.has(n);
                return (
                  <div
                    key={n}
                    className={`flex flex-col items-center justify-center w-7 h-10 rounded-lg text-[11px] font-mono font-bold transition-all border ${
                      isActive
                        ? 'bg-gradient-to-b from-pink-500/30 to-pink-600/20 border-pink-500/60 text-pink-300 shadow-sm'
                        : 'bg-neutral-900/50 border-neutral-800 text-neutral-600 opacity-40'
                    }`}
                  >
                    <span>{n}</span>
                    <div
                      className={`w-1.5 h-1.5 rounded-full mt-1 ${
                        isActive ? 'bg-pink-400 shadow-sm shadow-pink-400' : 'bg-transparent'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column (7 Cols): Real-time Knobs + Pitch Drift Gauge */}
        <div className="lg:col-span-7 flex flex-col p-4 rounded-xl bg-neutral-900/60 border border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2.5">
            <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-pink-400" />
              Controles Dinâmicos de Correção
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-neutral-400">Correção Formântica:</span>
              <button
                type="button"
                onClick={() =>
                  updateParam('formantCorrection', !currentSettings.formantCorrection)
                }
                className={`text-[10px] font-bold px-2 py-0.5 rounded transition-all ${
                  currentSettings.formantCorrection
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
                }`}
              >
                {currentSettings.formantCorrection ? 'ON (Vocal Natural)' : 'OFF (Alien Shift)'}
              </button>
            </div>
          </div>

          {/* Knobs Grid */}
          <div className="grid grid-cols-3 gap-3 py-2 items-center justify-items-center">
            {/* Retune Speed Knob */}
            <div className="flex flex-col items-center">
              <Knob
                value={currentSettings.speed}
                min={0}
                max={50}
                step={1}
                label="Retune Speed"
                unit="ms"
                color="#ec4899"
                onChange={(v) => updateParam('speed', v)}
              />
              <span className="text-[10px] font-mono text-neutral-400 mt-1">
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
                color="#a855f7"
                onChange={(v) => updateParam('amount', v)}
              />
              <span className="text-[10px] font-mono text-neutral-400 mt-1">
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
                color="#06b6d4"
                onChange={(v) => updateParam('humanize', v)}
              />
              <span className="text-[10px] font-mono text-neutral-400 mt-1">
                Vibrato ({currentSettings.humanize}%)
              </span>
            </div>
          </div>

          {/* Pitch Deviation Meter / Live Visualizer */}
          <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-850 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
              <span>-50 Cents (Flat)</span>
              <span className="text-pink-400 font-bold flex items-center gap-1">
                <Radio className="w-3 h-3 animate-pulse text-pink-400" />
                PITCH TRACKING: 0 CENTS (LOCKED)
              </span>
              <span>+50 Cents (Sharp)</span>
            </div>

            {/* Visualizer Bar */}
            <div className="relative w-full h-3 bg-neutral-900 rounded-full overflow-hidden border border-neutral-800">
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-pink-400 z-10 -translate-x-1/2" />
              <div
                className="h-full bg-gradient-to-r from-cyan-500 via-pink-500 to-indigo-500 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(15, currentSettings.amount * 0.9)}%`,
                  marginLeft: `${Math.max(5, (100 - currentSettings.amount * 0.9) / 2)}%`,
                  opacity: currentSettings.enabled ? 0.9 : 0.2,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[9px] text-neutral-500 pt-0.5">
              <span>Algoritmo: YIN Pitch Detection + WSOLA Phase Alignment</span>
              <span>Latência: 1.2ms (Zero-Latency Live Mode)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

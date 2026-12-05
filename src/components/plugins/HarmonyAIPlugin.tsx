import React, { useEffect, useState } from 'react';
import { HarmonyAIPluginSettings, HarmonyScaleType, HarmonyVoiceConfig } from '../../types/daw';
import {
  DEFAULT_HARMONY_AI_SETTINGS,
  HARMONY_ROOT_NAMES,
  HARMONY_SCALE_OPTIONS,
  HARMONY_STUDIO_PRESETS,
} from '../../utils/pluginDefaults';
import { audioEngine, HarmonyTelemetry } from '../../services/audioEngine';
import { Knob } from './common/Knob';
import { Users, Sparkles, Radio, Piano, Music2, Volume2, Sliders } from 'lucide-react';

interface HarmonyAIPluginProps {
  trackId: string;
  settings?: HarmonyAIPluginSettings;
  onChange: (updated: HarmonyAIPluginSettings) => void;
}

const INTERVAL_OPTIONS = [
  { value: -12, label: '-8ª (-12st)' },
  { value: -9, label: '-6ª (-9st)' },
  { value: -7, label: '-5ª (-7st)' },
  { value: -5, label: '-4ª (-5st)' },
  { value: -3, label: '-3ª (-3st)' },
  { value: 0, label: 'Uníssono (0)' },
  { value: 4, label: '+3ª (+4st)' },
  { value: 5, label: '+4ª (+5st)' },
  { value: 7, label: '+5ª (+7st)' },
  { value: 9, label: '+6ª (+9st)' },
  { value: 12, label: '+8ª (+12st)' },
];

function midiToNoteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const r = Math.round(midi);
  return `${names[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}`;
}

function detectChordLabel(notes: number[]): string {
  if (!notes || notes.length === 0) return 'Aguardando MIDI...';
  const sorted = [...notes].sort((a, b) => a - b);
  const bass = sorted[0];
  const rootName = HARMONY_ROOT_NAMES[bass % 12];
  if (sorted.length === 1) return midiToNoteName(bass);
  const has = new Set(sorted.slice(1).map((n) => (n - bass + 120) % 12));
  if (has.has(4) && has.has(11)) return `${rootName}maj7`;
  if (has.has(3) && has.has(10)) return `${rootName}m7`;
  if (has.has(4) && has.has(10)) return `${rootName}7`;
  if (has.has(3)) return `${rootName}m`;
  return rootName;
}

export const HarmonyAIPlugin: React.FC<HarmonyAIPluginProps> = ({
  trackId,
  settings,
  onChange,
}) => {
  const cfg = settings || DEFAULT_HARMONY_AI_SETTINGS;
  const [telemetry, setTelemetry] = useState<HarmonyTelemetry | null>(() =>
    audioEngine.getHarmonyTelemetry(trackId)
  );

  useEffect(() => {
    setTelemetry(audioEngine.getHarmonyTelemetry(trackId));
    return audioEngine.onHarmonyTelemetry(trackId, (t) => {
      setTelemetry(t);
    });
  }, [trackId]);

  const patch = (partial: Partial<HarmonyAIPluginSettings>) => {
    onChange({ ...cfg, ...partial });
  };

  const patchVoice = (idx: number, partial: Partial<HarmonyVoiceConfig>) => {
    const nextVoices = cfg.voices.map((v, i) => (i === idx ? { ...v, ...partial } : v)) as HarmonyAIPluginSettings['voices'];
    patch({ voices: nextVoices, activePreset: -1 });
  };

  const applyPreset = (presetIndex: number) => {
    const preset = HARMONY_STUDIO_PRESETS[presetIndex];
    if (!preset) return;
    onChange({
      ...cfg,
      ...preset.patch,
      enabled: true,
      activePreset: presetIndex,
    });
  };

  const detectedKeyLabel = telemetry?.detectedKeyLocked
    ? `${HARMONY_ROOT_NAMES[telemetry.detectedRoot % 12]} ${telemetry.detectedScale === 1 ? 'Menor' : 'Maior'}`
    : 'Analisando voz...';

  return (
    <div className="space-y-4">
      {/* ── Top Telemetry & Mode Bar ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Mode & Auto-Key */}
        <div className="lg:col-span-7 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => patch({ harmonyMode: 'scale', activePreset: -1 })}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  cfg.harmonyMode === 'scale'
                    ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                Modo Escala (Auto)
              </button>
              <button
                type="button"
                onClick={() => patch({ harmonyMode: 'midi', activePreset: -1 })}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  cfg.harmonyMode === 'midi'
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Piano className="w-3.5 h-3.5" />
                Modo MIDI (Ao Vivo)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => patch({ autoKey: !cfg.autoKey })}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition-all cursor-pointer ${
                  cfg.autoKey
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                AUTO-KEY: {cfg.autoKey ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => audioEngine.triggerHarmonyAutoKey(trackId)}
                className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold bg-zinc-900 hover:bg-zinc-800 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer"
                title="Detectar tonalidade da voz cantada agora"
              >
                Detectar Tom
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1">Tonalidade</label>
              <select
                value={cfg.rootKey}
                onChange={(e) => patch({ rootKey: Number(e.target.value), autoKey: false })}
                className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded-lg px-2 text-xs text-zinc-100 outline-none"
              >
                {HARMONY_ROOT_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[9px] font-mono uppercase text-zinc-500 mb-1">Escala Musical</label>
              <select
                value={cfg.scaleType}
                onChange={(e) => patch({ scaleType: e.target.value as HarmonyScaleType, autoKey: false })}
                className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded-lg px-2 text-xs text-zinc-100 outline-none"
              >
                {HARMONY_SCALE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Live Telemetry */}
        <div className="lg:col-span-5 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-pink-400" />
              Telemetria YIN & DSP
            </span>
            <span className="text-[10px] font-mono text-cyan-300">
              {cfg.harmonyMode === 'midi'
                ? detectChordLabel(telemetry?.activeMidiNotes || [])
                : `Tom: ${detectedKeyLabel}`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="p-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <span className="block text-[8.5px] font-mono text-zinc-500">PITCH</span>
              <span className="text-xs font-mono font-bold text-pink-300">
                {telemetry && telemetry.pitchCertainty > 0.2
                  ? midiToNoteName(telemetry.sungMidiNote)
                  : '—'}
              </span>
            </div>
            <div className="p-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <span className="block text-[8.5px] font-mono text-zinc-500">IN dB</span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {telemetry ? telemetry.inDb.toFixed(0) : '-96'}
              </span>
            </div>
            <div className="p-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <span className="block text-[8.5px] font-mono text-zinc-500">COMP GR</span>
              <span className="text-xs font-mono font-bold text-amber-300">
                -{telemetry ? telemetry.compGrDb.toFixed(1) : '0.0'}
              </span>
            </div>
            <div className="p-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <span className="block text-[8.5px] font-mono text-zinc-500">DE-ESS</span>
              <span className="text-xs font-mono font-bold text-cyan-300">
                -{telemetry ? telemetry.deEssGrDb.toFixed(1) : '0.0'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Studio Presets ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-mono uppercase text-zinc-500 mr-1 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-400" /> Presets:
        </span>
        {HARMONY_STUDIO_PRESETS.map((p) => (
          <button
            key={p.index}
            type="button"
            onClick={() => applyPreset(p.index)}
            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border transition-all cursor-pointer ${
              cfg.activePreset === p.index
                ? 'bg-pink-500/20 text-pink-200 border-pink-500/50 shadow-xs'
                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-100 hover:border-zinc-700'
            }`}
            title={p.subtitle}
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* ── 4 Independent Harmony Voices ────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {cfg.voices.map((voice, idx) => (
          <div
            key={idx}
            className={`p-3 rounded-xl border transition-all ${
              voice.enabled && !voice.mute
                ? 'bg-zinc-950/80 border-zinc-800'
                : 'bg-zinc-950/40 border-zinc-900 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-pink-400" />
                Voz {idx + 1}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => patchVoice(idx, { mute: !voice.mute })}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer ${
                    voice.mute ? 'bg-rose-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => patchVoice(idx, { solo: !voice.solo })}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer ${
                    voice.solo ? 'bg-amber-500 text-black' : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  S
                </button>
                <button
                  type="button"
                  onClick={() => patchVoice(idx, { enabled: !voice.enabled })}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer ${
                    voice.enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-zinc-800 text-zinc-500'
                  }`}
                >
                  {voice.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {cfg.harmonyMode === 'scale' ? (
              <div className="mb-2.5">
                <label className="block text-[9px] font-mono text-zinc-500 mb-1">Intervalo na Escala</label>
                <select
                  value={voice.interval}
                  onChange={(e) => patchVoice(idx, { interval: Number(e.target.value) })}
                  className="w-full h-7 bg-zinc-900 border border-zinc-800 rounded px-1.5 text-[11px] text-zinc-100 outline-none"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="mb-2.5 h-7 flex items-center justify-center rounded bg-zinc-900/70 border border-zinc-800 text-[10px] font-mono text-indigo-300">
                Nota MIDI #{idx + 1} (
                {telemetry?.voiceTargetSemitones?.[idx] !== undefined
                  ? `${telemetry.voiceTargetSemitones[idx] >= 0 ? '+' : ''}${telemetry.voiceTargetSemitones[idx].toFixed(1)}st`
                  : '—'}
                )
              </div>
            )}

            <div className="flex items-center justify-around pt-1">
              <Knob
                label="Nível"
                value={voice.level}
                min={0}
                max={100}
                step={1}
                unit="%"
                color="#f472b6"
                size={38}
                onChange={(v) => patchVoice(idx, { level: v })}
              />
              <Knob
                label="Pan"
                value={voice.pan}
                min={-100}
                max={100}
                step={1}
                color="#38bdf8"
                size={38}
                formatValue={(v) => (Math.abs(v) < 2 ? 'C' : v < 0 ? `L${Math.round(-v)}` : `R${Math.round(v)}`)}
                onChange={(v) => patchVoice(idx, { pan: v })}
              />
            </div>
          </div>
        ))}
      </div>

      {/* ── Studio Backing Bus Chain & Master Mix ───────────────────────── */}
      <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-emerald-400" />
            Backing Vocal Chain (EQ + Glue + De-Esser + 90s Tape/Chorus)
          </span>
          <button
            type="button"
            onClick={() => patch({ wetOnly: !cfg.wetOnly })}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition-all ${
              cfg.wetOnly
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
            }`}
          >
            {cfg.wetOnly ? '100% WET (AUX/SEND)' : 'LEAD + BACKS MIX'}
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 justify-items-center">
          <Knob
            label="Proximity"
            value={cfg.proximity}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#818cf8"
            size={42}
            onChange={(v) => patch({ proximity: v, activePreset: -1 })}
          />
          <Knob
            label="Depth"
            value={cfg.depth}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#38bdf8"
            size={42}
            onChange={(v) => patch({ depth: v, activePreset: -1 })}
          />
          <Knob
            label="90s Silk"
            value={cfg.silkAir}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#f472b6"
            size={42}
            onChange={(v) => patch({ silkAir: v, activePreset: -1 })}
          />
          <Knob
            label="Glue"
            value={cfg.glue}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#34d399"
            size={42}
            onChange={(v) => patch({ glue: v, activePreset: -1 })}
          />
          <Knob
            label="Humanize"
            value={cfg.humanize}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#fbbf24"
            size={42}
            onChange={(v) => patch({ humanize: v, activePreset: -1 })}
          />
          <Knob
            label="Noise Gate"
            value={cfg.inputGateDb}
            min={-80}
            max={-24}
            step={0.5}
            unit="dB"
            color="#fb7185"
            size={42}
            onChange={(v) => patch({ inputGateDb: v })}
          />
          <Knob
            label="Voz Lead"
            value={cfg.leadGainDb}
            min={-60}
            max={12}
            step={0.5}
            unit="dB"
            color="#a1a1aa"
            size={42}
            onChange={(v) => patch({ leadGainDb: v })}
          />
          <Knob
            label="Backs Vol"
            value={cfg.backingsGainDb}
            min={-24}
            max={12}
            step={0.5}
            unit="dB"
            color="#22d3ee"
            size={42}
            onChange={(v) => patch({ backingsGainDb: v })}
          />
        </div>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-zinc-400 px-1">
        <Volume2 className="w-3.5 h-3.5 text-pink-400 flex-shrink-0" />
        <span>
          Processamento nativo em AudioWorklet: detector YIN 2048 amostras + 4 vozes independentes com humanize escalonado, EQ de 5 bandas, Glue Compressor Log-dB, De-Esser 7kHz e Saturação + Chorus Juno-106.
        </span>
      </div>
    </div>
  );
};

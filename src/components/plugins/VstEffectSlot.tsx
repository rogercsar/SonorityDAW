import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { UserInstrumentRecord, UiControl, isPluginEffect } from '../../types/companion';
import { Knob } from '../plugins/common/Knob';
import {
  Cpu,
  FolderSearch,
  ChevronDown,
  Bookmark,
  Piano,
} from 'lucide-react';
import { useMIDIDevices } from '../../hooks/useMIDI';

interface VstEffectSlotProps {
  track: AudioTrack;
  onUpdateTrackPlugins: (trackId: string, plugins: TrackPlugins) => void;
  onOpenScanner?: () => void;
  isEnabled?: boolean;
  onToggleEnabled?: (enabled: boolean) => void;
  onUpdateTrack?: (track: AudioTrack) => void;
}

interface EffectPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  values: Record<string, number>;
}

const DEFAULT_EFFECT_PRESETS: Record<string, EffectPreset[]> = {
  default: [
    {
      id: 'flat',
      name: '01. Padrão / Transparente',
      category: 'Geral',
      description: 'Resposta limpa e balanceada sem coloração excessiva',
      values: { param_0: 1000, param_1: 1.0, param_2: 0, param_7: 100, param_8: 0 },
    },
    {
      id: 'vocal_air',
      name: '02. Vocal Air & Brilho (+4dB)',
      category: 'Voz',
      description: 'Presença nas frequências altas para vocais cristalinos',
      values: { param_0: 12000, param_1: 1.2, param_2: 15, param_7: 85, param_8: 2 },
    },
    {
      id: 'bass_punch',
      name: '03. Bass Punch & Sub Clean',
      category: 'Grave',
      description: 'Reforço nos graves profundos cortando frequências turvas',
      values: { param_0: 120, param_1: 2.2, param_2: 30, param_7: 100, param_8: 1.5 },
    },
    {
      id: 'master_warmth',
      name: '04. Master Warmth & Cola',
      category: 'Master',
      description: 'Saturação suave analógica para unir a mixagem',
      values: { param_0: 8000, param_1: 0.8, param_2: 25, param_7: 75, param_8: -0.5 },
    },
    {
      id: 'ambient_space',
      name: '05. Espaço Imersivo 3D',
      category: 'Espaço',
      description: 'Abertura estéreo com decaimento suave para pads e cordas',
      values: { param_0: 5000, param_1: 1.5, param_2: 10, param_7: 50, param_8: 0 },
    },
  ],
};

export const VstEffectSlot: React.FC<VstEffectSlotProps> = ({
  track,
  onUpdateTrackPlugins,
  onOpenScanner,
  isEnabled: propIsEnabled,
  onToggleEnabled,
  onUpdateTrack,
}) => {
  const { devices } = useMIDIDevices();
  const [effects, setEffects] = useState<UserInstrumentRecord[]>([]);
  const [selectedEffectId, setSelectedEffectId] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('flat');
  const [localEnabled, setLocalEnabled] = useState(true);
  const [paramValues, setParamValues] = useState<Record<string, number>>({});

  const isEnabled = propIsEnabled !== undefined ? propIsEnabled : localEnabled;
  const toggleEnabled = () => {
    if (onToggleEnabled) {
      onToggleEnabled(!isEnabled);
    } else {
      setLocalEnabled(!localEnabled);
    }
  };

  useEffect(() => {
    const loadLibrary = () => {
      try {
        const raw = localStorage.getItem('sonority_user_vst_effects');
        if (raw) {
          const list: UserInstrumentRecord[] = JSON.parse(raw);
          const effectList = list.filter((i) => isPluginEffect(i));
          setEffects(effectList);
          if (effectList.length > 0) {
            setSelectedEffectId((prev) =>
              prev && effectList.some((e) => e.id === prev) ? prev : effectList[0].id
            );
          }
        }
      } catch {}
    };

    loadLibrary();
    window.addEventListener('sonority:vst-library-updated', loadLibrary);
    return () => window.removeEventListener('sonority:vst-library-updated', loadLibrary);
  }, []);

  const activeEffect = useMemo(() => {
    return effects.find((e) => e.id === selectedEffectId) || effects[0];
  }, [effects, selectedEffectId]);

  // Lista de presets para o efeito ativo
  const presets = useMemo(() => {
    return DEFAULT_EFFECT_PRESETS.default;
  }, []);

  // Extrai controles do ui_schema do efeito
  const controls: UiControl[] = useMemo(() => {
    if (!activeEffect) return [];
    if (activeEffect.ui_schema?.sections && activeEffect.ui_schema.sections.length > 0) {
      return activeEffect.ui_schema.sections.flatMap((s) => s.controls);
    }
    return activeEffect.ui_schema?.controls || [];
  }, [activeEffect]);

  // Inicializa valores ao selecionar efeito ou preset
  useEffect(() => {
    if (controls.length > 0) {
      const initial: Record<string, number> = {};
      const activePreset = presets.find((p) => p.id === selectedPresetId);

      controls.forEach((c) => {
        if (activePreset?.values[c.id] !== undefined) {
          initial[c.id] = activePreset.values[c.id];
        } else {
          initial[c.id] = typeof c.defaultValue === 'number' ? c.defaultValue : c.min;
        }
      });
      setParamValues(initial);
    }
  }, [selectedEffectId, selectedPresetId, controls.length]);

  // Ao alterar um preset no seletor
  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const p = presets.find((pr) => pr.id === presetId);
    if (!p) return;

    setParamValues((prev) => ({
      ...prev,
      ...p.values,
    }));

    // Se for correlacionado a equalização ou saturação, reflete nos plugins de áudio da track
    if (track.plugins) {
      const isVocal = presetId === 'vocal_air';
      const isBass = presetId === 'bass_punch';

      onUpdateTrackPlugins(track.id, {
        ...track.plugins,
        eq: {
          ...track.plugins.eq,
          enabled: isEnabled,
          highGain: isVocal ? 4 : track.plugins.eq.highGain,
          lowGain: isBass ? 3.5 : track.plugins.eq.lowGain,
        },
        distortion: {
          ...track.plugins.distortion,
          enabled: isEnabled && presetId === 'master_warmth',
          drive: presetId === 'master_warmth' ? 18 : track.plugins.distortion.drive,
        },
      });
    }
  };

  // Throttle e cache de valores para evitar re-renders excessivos e audio pops
  const lastParamValuesRef = useRef<Record<string, number>>({});
  const lastDispatchTimeRef = useRef<number>(0);
  const throttleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ao mexer em um knob do efeito VST
  const handleParamChange = useCallback(
    (controlId: string, val: number) => {
      // Atualização imediata do estado da UI para feedback responsivo
      setParamValues((prev) => {
        if (prev[controlId] === val) return prev;
        return { ...prev, [controlId]: val };
      });

      // Se o valor não mudou substancialmente, evita disparos
      const prevVal = lastParamValuesRef.current[controlId];
      if (prevVal !== undefined && Math.abs(prevVal - val) < 0.001) {
        return;
      }
      lastParamValuesRef.current[controlId] = val;

      const now = performance.now();
      const timeSinceLastDispatch = now - lastDispatchTimeRef.current;
      const THROTTLE_MS = 24; // ~40 updates/s max para plugins

      const dispatchUpdates = () => {
        lastDispatchTimeRef.current = performance.now();
        if (!track.plugins) return;

        if (controlId.includes('cutoff') || controlId.includes('param_0')) {
          onUpdateTrackPlugins(track.id, {
            ...track.plugins,
            eq: {
              ...track.plugins.eq,
              enabled: isEnabled,
              midFreq: Math.max(200, Math.min(5000, val)),
            },
          });
        } else if (controlId.includes('gain') || controlId.includes('param_8')) {
          onUpdateTrackPlugins(track.id, {
            ...track.plugins,
            eq: {
              ...track.plugins.eq,
              enabled: isEnabled,
              midGain: Math.max(-12, Math.min(12, val)),
            },
          });
        }
      };

      if (timeSinceLastDispatch > THROTTLE_MS) {
        if (throttleTimeoutRef.current) {
          clearTimeout(throttleTimeoutRef.current);
          throttleTimeoutRef.current = null;
        }
        dispatchUpdates();
      } else {
        if (throttleTimeoutRef.current) {
          clearTimeout(throttleTimeoutRef.current);
        }
        throttleTimeoutRef.current = setTimeout(() => {
          dispatchUpdates();
          throttleTimeoutRef.current = null;
        }, THROTTLE_MS - timeSinceLastDispatch);
      }
    },
    [track, onUpdateTrackPlugins, isEnabled]
  );

  useEffect(() => {
    return () => {
      if (throttleTimeoutRef.current) {
        clearTimeout(throttleTimeoutRef.current);
      }
    };
  }, []);

  if (effects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/40 border border-zinc-900 rounded-2xl">
        <Cpu className="w-8 h-8 text-zinc-500 mb-3" />
        <h3 className="text-xs font-semibold text-zinc-200">Nenhum Efeito VST Sincronizado</h3>
        <p className="text-[11px] text-zinc-500 mt-1 max-w-md">
          Faça a varredura das pastas locais do seu computador para importar plugins de efeito VST2/VST3 (.dll) com suporte a presets dinâmicos.
        </p>
        {onOpenScanner && (
          <button
            type="button"
            onClick={onOpenScanner}
            className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/5 transition-all cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            <span>Abrir Scanner de VSTs</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── Top Bar do Efeito (Organizada e Responsiva) ────────────────────── */}
      <div className="bg-zinc-950/50 border border-zinc-800/80 rounded-xl p-3 flex flex-col gap-3">
        {/* Linha 1: Power + Título/Status + Gerenciar VSTs */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-900/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={toggleEnabled}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all cursor-pointer flex-shrink-0 ${
                isEnabled
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
              }`}
              title={isEnabled ? 'Plugin VST Ativo (Clique para Bypass)' : 'Plugin em Bypass (Clique para Ativar)'}
            >
              <div
                className={`w-2 h-2 rounded-full transition-all ${
                  isEnabled
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.7)]'
                    : 'bg-zinc-600'
                }`}
              />
              <span className="text-[10px] font-mono uppercase font-bold tracking-wider">
                {isEnabled ? 'POWER' : 'BYPASS'}
              </span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-zinc-200 truncate">
                {activeEffect?.name || 'Nenhum VST Selecionado'}
              </span>
              {activeEffect?.format && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800 flex-shrink-0">
                  {activeEffect.format.toUpperCase()}
                </span>
              )}
            </div>
          </div>

          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 transition-colors cursor-pointer flex-shrink-0"
              title="Escanear mais plugins de efeito no computador"
            >
              <FolderSearch className="w-3.5 h-3.5 text-indigo-400" />
              <span>Gerenciar VSTs</span>
            </button>
          )}
        </div>

        {/* Linha 2: Seletores alinhados em grade uniforme */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Seletor de Plugin VST */}
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider">
              Plugin VST Inserido
            </span>
            <div className="relative">
              <select
                value={selectedEffectId}
                onChange={(e) => setSelectedEffectId(e.target.value)}
                className="w-full h-8 bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-200 rounded-lg pl-2.5 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500/60 truncate"
              >
                {effects.map((eff) => (
                  <option key={eff.id} value={eff.id} className="bg-zinc-900 text-zinc-200">
                    {eff.name} ({eff.vendor || 'VST FX'})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Seletor de Presets */}
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1">
              <Bookmark className="w-2.5 h-2.5 text-zinc-400" />
              Seletor de Presets
            </span>
            <div className="relative">
              <select
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="w-full h-8 bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-200 rounded-lg pl-2.5 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500/60 font-mono truncate"
              >
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id} className="bg-zinc-900 text-zinc-200">
                    {preset.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Seletor de Dispositivo MIDI de Entrada */}
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1">
              <Piano className="w-2.5 h-2.5 text-indigo-400" />
              Canal MIDI
            </span>
            <div className="relative">
              <Piano className="w-3.5 h-3.5 text-indigo-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={track.midiInputDeviceId || 'all'}
                onChange={(e) => onUpdateTrack?.({ ...track, midiInputDeviceId: e.target.value })}
                className="w-full h-8 bg-zinc-900/70 border border-zinc-800 text-xs font-medium text-zinc-200 rounded-lg pl-8 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500/60 truncate"
              >
                <option value="all" className="bg-zinc-900 text-zinc-300">Todos os Dispositivos (Omni)</option>
                {devices.map((dev) => (
                  <option key={dev.id} value={dev.id} className="bg-zinc-900 text-zinc-200">
                    {dev.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* ── Painel de Controles Dinâmicos do Efeito ───────────────────────── */}
      <div
        className={`bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-3 transition-all duration-200 ${
          isEnabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-900/60">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Controles do Efeito
            </span>
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800">
              {controls.length} parâmetros
            </span>
          </div>

          <span className="text-[10px] text-zinc-500 font-mono italic truncate max-w-full">
            {presets.find((p) => p.id === selectedPresetId)?.description || ''}
          </span>
        </div>

        {/* Grid de Knobs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4 p-4 justify-items-center bg-zinc-900/10 border border-zinc-900/60 rounded-xl">
          {controls.map((c) => {
            const val = typeof paramValues[c.id] === 'number'
              ? paramValues[c.id]
              : typeof c.defaultValue === 'number'
              ? c.defaultValue
              : c.min;
            return (
              <Knob
                key={c.id}
                label={c.name}
                min={c.min}
                max={c.max}
                value={val}
                onChange={(newVal) => handleParamChange(c.id, newVal)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

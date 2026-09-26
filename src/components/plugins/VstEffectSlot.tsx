import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { userInstrumentsService } from '../../services/userInstrumentsService';
import { UserInstrumentRecord, UiControl, isPluginEffect } from '../../types/companion';
import { Knob } from '../instruments/Knob';
import {
  Cpu,
  FolderSearch,
  Sparkles,
  Power,
  Sliders,
  Bookmark,
  ChevronDown,
  RefreshCw,
  Plus,
} from 'lucide-react';

interface VstEffectSlotProps {
  track: AudioTrack;
  onUpdateTrackPlugins: (trackId: string, plugins: TrackPlugins) => void;
  onOpenScanner?: () => void;
  isEnabled?: boolean;
  onToggleEnabled?: (enabled: boolean) => void;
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
}) => {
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

  // Carrega e escuta plugins de efeito do usuário em tempo real
  useEffect(() => {
    const updateEffects = (list: UserInstrumentRecord[]) => {
      const effectList = list.filter((i) => isPluginEffect(i));
      setEffects(effectList);
      if (effectList.length > 0) {
        setSelectedEffectId((prev) =>
          prev && effectList.some((e) => e.id === prev) ? prev : effectList[0].id
        );
      }
    };

    userInstrumentsService.getUserInstruments().then(updateEffects);
    const unsub = userInstrumentsService.onInstrumentsChanged(updateEffects);
    return unsub;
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

  // Ao mexer em um knob do efeito VST
  const handleParamChange = useCallback(
    (controlId: string, val: number) => {
      setParamValues((prev) => ({ ...prev, [controlId]: val }));

      // Sincroniza em tempo real com os módulos DSP da track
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
    },
    [track, onUpdateTrackPlugins, isEnabled]
  );

  if (effects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/60 rounded-2xl border border-zinc-800">
        <Cpu className="w-10 h-10 text-purple-400 opacity-60 mb-3" />
        <h3 className="text-sm font-bold text-zinc-200">Nenhum Efeito VST Sincronizado</h3>
        <p className="text-xs text-zinc-400 mt-1 max-w-md">
          Faça a varredura das pastas locais do seu computador para importar plugins de efeito VST2/VST3 (.dll) com suporte a presets dinâmicos.
        </p>
        {onOpenScanner && (
          <button
            type="button"
            onClick={onOpenScanner}
            className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-lg shadow-purple-600/20 transition-all cursor-pointer"
          >
            <FolderSearch className="w-4 h-4" />
            <span>Abrir Scanner de VSTs</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── Top Bar do Efeito: Seletores de Plugin e Presets ───────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-zinc-950/60 rounded-2xl border border-zinc-800/80">
        <div className="flex items-center gap-3">
          {/* Botão Power / Bypass */}
          <button
            type="button"
            onClick={toggleEnabled}
            className={`p-2 rounded-lg border transition-all cursor-pointer ${
              isEnabled
                ? 'bg-purple-600/30 text-purple-300 border-purple-500 shadow-sm'
                : 'bg-zinc-800 text-zinc-500 border border-zinc-700'
            }`}
            title={isEnabled ? 'Plugin VST Ativo (Clique para Bypass)' : 'Plugin em Bypass (Clique para Ativar)'}
          >
            <Power className="w-4 h-4" />
          </button>

          {/* Seletor de Plugin VST */}
          <div className="flex flex-col">
            <span className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">
              Plugin VST Inserido
            </span>
            <div className="relative">
              <select
                value={selectedEffectId}
                onChange={(e) => setSelectedEffectId(e.target.value)}
                className="bg-zinc-950 border border-zinc-750 text-xs font-bold text-zinc-100 rounded-lg px-2.5 py-1 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-purple-500"
              >
                {effects.map((eff) => (
                  <option key={eff.id} value={eff.id}>
                    {eff.name} ({eff.vendor || 'VST FX'})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Seletor de Presets */}
          <div className="flex flex-col">
            <span className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider flex items-center gap-1">
              <Bookmark className="w-3 h-3 text-purple-400" />
              Seletor de Presets
            </span>
            <div className="relative">
              <select
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="bg-zinc-950 border border-zinc-750 text-xs font-medium text-purple-300 rounded-lg px-2.5 py-1 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-purple-500"
              >
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Botão de Atalho para o Scanner */}
        {onOpenScanner && (
          <button
            type="button"
            onClick={onOpenScanner}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-750 text-zinc-300 hover:text-white border border-zinc-700 transition-colors cursor-pointer"
            title="Escanear mais plugins de efeito no computador"
          >
            <FolderSearch className="w-3.5 h-3.5 text-purple-400" />
            <span>Gerenciar VSTs</span>
          </button>
        )}
      </div>

      {/* ── Painel de Controles Dinâmicos do Efeito ───────────────────────── */}
      <div
        className={`p-5 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 transition-opacity ${
          isEnabled ? 'opacity-100' : 'opacity-40 grayscale select-none pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between pb-3 mb-5 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
              {activeEffect?.name || 'Controles de Efeito'}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
              {activeEffect?.format.toUpperCase()}
            </span>
          </div>

          <span className="text-[11px] text-zinc-400 italic">
            {presets.find((p) => p.id === selectedPresetId)?.description || ''}
          </span>
        </div>

        {/* Knobs do VST */}
        <div className="flex flex-wrap items-center justify-start gap-8">
          {controls.map((ctrl) => {
            const val = paramValues[ctrl.id] ?? (ctrl.defaultValue as number) ?? ctrl.min;
            return (
              <div key={ctrl.id} className="flex flex-col items-center">
                <Knob
                  label={ctrl.name}
                  value={val}
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  unit={ctrl.unit || ''}
                  isLogScale={ctrl.isLogScale}
                  color="#a855f7"
                  onChange={(newVal) => handleParamChange(ctrl.id, newVal)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

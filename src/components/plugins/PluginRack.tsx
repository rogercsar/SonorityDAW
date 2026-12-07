import React, { useState, useEffect, useMemo } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { ParametricEQ } from './ParametricEQ';
import { CompressorPlugin } from './CompressorPlugin';
import { ReverbDelayPlugin } from './ReverbDelayPlugin';
import { DelayPlugin } from './DelayPlugin';
import { DistortionPlugin } from './DistortionPlugin';
import { FlangerPlugin } from './FlangerPlugin';
import { LimiterPlugin } from './LimiterPlugin';
import { AutoTunePlugin } from './AutoTunePlugin';
import { HarmonyAIPlugin } from './HarmonyAIPlugin';
import { VocalMixPlugin } from './VocalMixPlugin';
import { VstEffectSlot } from './VstEffectSlot';
import { DEFAULT_HARMONY_AI_SETTINGS, DEFAULT_VOCAL_MIX_SETTINGS } from '../../utils/pluginDefaults';
import { CompanionScannerModal } from '../instruments/CompanionScannerModal';
import {
  X,
  Activity,
  Sliders,
  Waves,
  Clock,
  Flame,
  Wind,
  ShieldAlert,
  Sparkles,
  Cpu,
  Mic2,
  Power,
  Layers,
  Users,
  AudioLines,
} from 'lucide-react';

interface PluginRackProps {
  track: AudioTrack;
  onUpdateTrackPlugins: (trackId: string, plugins: TrackPlugins) => void;
  onClose: () => void;
  onOpenAIAnalysis?: (track: AudioTrack) => void;
  onUpdateTrack?: (track: AudioTrack) => void;
  allTracks?: AudioTrack[];
  onUpdateTracks?: (tracks: AudioTrack[]) => void;
}

export type PluginTab =
  | 'harmony-ai'
  | 'vocal-mix'
  | 'eq'
  | 'compressor'
  | 'delay'
  | 'distortion'
  | 'flanger'
  | 'autotune'
  | 'delay-reverb'
  | 'limiter'
  | 'vst-fx';

interface EffectDefinition {
  id: PluginTab;
  title: string;
  category: string;
  icon: React.ReactNode;
  description: string;
  accentColor: string;
}

const EFFECT_DEFINITIONS: EffectDefinition[] = [
  {
    id: 'harmony-ai',
    title: 'Harmony AI (Backs)',
    category: 'Criação de Backs',
    icon: <Users className="w-4 h-4 text-pink-400" />,
    description: 'Gerador nativo de até 4 vozes de backing em tempo real (Modo Escala Auto-Key ou MIDI ao vivo)',
    accentColor: '#f472b6',
  },
  {
    id: 'vocal-mix',
    title: 'Vocal & Back Mix',
    category: 'Mixagem Studio',
    icon: <AudioLines className="w-4 h-4 text-cyan-400" />,
    description: 'Cadeia nativa de estúdio: Proximity, Depth, 90s Silk/Air, Glue LA-2A e De-Esser',
    accentColor: '#22d3ee',
  },
  {
    id: 'eq',
    title: 'EQ de 3 Bandas',
    category: 'Equalização Pro',
    icon: <Activity className="w-4 h-4 text-indigo-400" />,
    description: 'Filtros Low Shelf, Peaking Mid com Q variável e High Shelf dinâmico',
    accentColor: '#818cf8',
  },
  {
    id: 'compressor',
    title: 'Compressor',
    category: 'Dinâmica',
    icon: <Sliders className="w-4 h-4 text-emerald-400" />,
    description: 'Compressão analógica transparente com knee ajustável e medição de Gain Reduction',
    accentColor: '#34d399',
  },
  {
    id: 'delay',
    title: 'Advanced Delay',
    category: 'Tempo & Repetições',
    icon: <Clock className="w-4 h-4 text-amber-400" />,
    description: 'Delay estéreo sincronizado ao BPM da sessão com filtro passa-baixas analógico',
    accentColor: '#fbbf24',
  },
  {
    id: 'distortion',
    title: 'Distorção',
    category: 'Saturação Drive',
    icon: <Flame className="w-4 h-4 text-rose-400" />,
    description: 'Saturador harmônico com curvas Soft Clip, Hard Clip e Fuzz com assimetria',
    accentColor: '#fb7185',
  },
  {
    id: 'flanger',
    title: 'Flanger',
    category: 'Modulação LFO',
    icon: <Wind className="w-4 h-4 text-sky-400" />,
    description: 'Efeito clássico de modulação em pente com LFO dinâmico e feedback estéreo',
    accentColor: '#38bdf8',
  },
  {
    id: 'autotune',
    title: 'AutoTune',
    category: 'Pitch Correction',
    icon: <Mic2 className="w-4 h-4 text-pink-400" />,
    description: 'Correção de afinação em tempo real com controle de formantes e escalas harmônicas',
    accentColor: '#f472b6',
  },
  {
    id: 'delay-reverb',
    title: 'Reverb & Espaço',
    category: 'Ambiência Estéreo',
    icon: <Waves className="w-4 h-4 text-cyan-400" />,
    description: 'Espacializador acústico 3D com decaimento suave e reflexões estéreo ambientais',
    accentColor: '#22d3ee',
  },
  {
    id: 'limiter',
    title: 'Limiter',
    category: 'Master Peak',
    icon: <ShieldAlert className="w-4 h-4 text-teal-400" />,
    description: 'Limiter de pico analógico tipo Brickwall para controle dinâmico sem distorção digital',
    accentColor: '#2dd4bf',
  },
  {
    id: 'vst-fx',
    title: 'Plugins VST FX',
    category: 'Inserção Externa',
    icon: <Cpu className="w-4 h-4 text-purple-400" />,
    description: 'Módulo host para plugins de efeitos locais VST2/VST3 sincronizados pelo Companion',
    accentColor: '#c084fc',
  },
];

export const PluginRack: React.FC<PluginRackProps> = ({
  track,
  onUpdateTrackPlugins,
  onClose,
  onOpenAIAnalysis,
  onUpdateTrack,
  allTracks = [],
  onUpdateTracks,
}) => {
  const [activeTab, setActiveTab] = useState<PluginTab>(track.trackRole === 'fx-bus' ? 'delay-reverb' : 'eq');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isVstEnabled, setIsVstEnabled] = useState(true);

  // Close on Escape key press (ignora se o modal de scanner estiver aberto por cima)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isScannerOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isScannerOpen]);

  const patch = (partial: Partial<TrackPlugins>) =>
    onUpdateTrackPlugins(track.id, { ...track.plugins, ...partial });

  const isMaster = track.id === 'master-bus';

  // Verifica se o efeito correspondente está ativo ou em bypass
  const isEffectEnabled = (tabId: PluginTab): boolean => {
    switch (tabId) {
      case 'harmony-ai':
        return Boolean(track.plugins?.harmonyAI?.enabled);
      case 'vocal-mix':
        return Boolean(track.plugins?.vocalMix?.enabled);
      case 'eq':
        return Boolean(track.plugins?.eq?.enabled);
      case 'compressor':
        return Boolean(track.plugins?.compressor?.enabled);
      case 'delay':
        return Boolean(track.plugins?.delay?.enabled);
      case 'distortion':
        return Boolean(track.plugins?.distortion?.enabled);
      case 'flanger':
        return Boolean(track.plugins?.flanger?.enabled);
      case 'autotune':
        return Boolean(track.plugins?.autotune?.enabled ?? true);
      case 'delay-reverb':
        return Boolean(track.plugins?.delayReverb?.enabled);
      case 'limiter':
        return Boolean(track.plugins?.limiter?.enabled);
      case 'vst-fx':
        return isVstEnabled;
      default:
        return false;
    }
  };

  // Alterna o estado de ativação / bypass de um efeito
  const toggleEffect = (tabId: PluginTab) => {
    switch (tabId) {
      case 'harmony-ai': {
        const cur = track.plugins.harmonyAI || DEFAULT_HARMONY_AI_SETTINGS;
        patch({ harmonyAI: { ...cur, enabled: !cur.enabled } });
        break;
      }
      case 'vocal-mix': {
        const cur = track.plugins.vocalMix || DEFAULT_VOCAL_MIX_SETTINGS;
        patch({ vocalMix: { ...cur, enabled: !cur.enabled } });
        break;
      }
      case 'eq':
        patch({ eq: { ...track.plugins.eq, enabled: !track.plugins.eq.enabled } });
        break;
      case 'compressor':
        patch({ compressor: { ...track.plugins.compressor, enabled: !track.plugins.compressor.enabled } });
        break;
      case 'delay':
        patch({ delay: { ...track.plugins.delay, enabled: !track.plugins.delay.enabled } });
        break;
      case 'distortion':
        patch({ distortion: { ...track.plugins.distortion, enabled: !track.plugins.distortion.enabled } });
        break;
      case 'flanger':
        patch({ flanger: { ...track.plugins.flanger, enabled: !track.plugins.flanger.enabled } });
        break;
      case 'autotune': {
        const current = track.plugins.autotune || {
          enabled: true,
          key: 'C',
          scale: 'major',
          speed: 12,
          amount: 85,
          humanize: 25,
          formantCorrection: true,
        };
        patch({ autotune: { ...current, enabled: !current.enabled } });
        break;
      }
      case 'delay-reverb':
        patch({ delayReverb: { ...track.plugins.delayReverb, enabled: !track.plugins.delayReverb.enabled } });
        break;
      case 'limiter':
        patch({ limiter: { ...track.plugins.limiter, enabled: !track.plugins.limiter.enabled } });
        break;
      case 'vst-fx':
        setIsVstEnabled((prev) => !prev);
        break;
    }
  };

  const currentEffect = useMemo(() => {
    return EFFECT_DEFINITIONS.find((e) => e.id === activeTab) || EFFECT_DEFINITIONS[0];
  }, [activeTab]);

  const currentIsEnabled = isEffectEnabled(activeTab);
  const activeCount = EFFECT_DEFINITIONS.filter((d) => isEffectEnabled(d.id)).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[620px] max-h-[92vh] flex flex-col bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Top Bar: Pista, IA Analysis & Fechar ──────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800/80 bg-zinc-950/90 flex-shrink-0">
          {/* Track label */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-3.5 h-3.5 rounded-full shadow-md ring-2 ring-white/10 flex-shrink-0"
              style={{ backgroundColor: track.color }}
            />
            <div className="flex items-center gap-2 truncate">
              <span className="text-xs font-medium text-zinc-400">Canal:</span>
              <span className="text-sm font-bold text-white truncate max-w-[160px] sm:max-w-[240px]">
                {track.name}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400">
                {isMaster ? 'Master Bus FX' : 'Channel Strip'}
              </span>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {onOpenAIAnalysis && (
              <button
                type="button"
                onClick={() => onOpenAIAnalysis(track)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 shadow-md shadow-indigo-600/30 border border-white/20 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                title={
                  isMaster
                    ? 'Analisar e Otimizar Master Bus com IA (LUFS, EQ e Compressão)'
                    : `Analisar e Otimizar FX do Canal "${track.name}" com IA`
                }
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse flex-shrink-0" />
                <span className="whitespace-nowrap">
                  {isMaster ? 'IA Master' : 'Análise IA'}
                </span>
              </button>
            )}

            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors cursor-pointer"
              title="Fechar Rack de Efeitos"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Barra de Roteamento FX Bus (quando é Canal de Efeitos ou quando há FX Bus no projeto) ── */}
        {(() => {
          const isFxBus = track.trackRole === 'fx-bus';
          const fxBuses = allTracks.filter((t) => t.trackRole === 'fx-bus' && t.id !== track.id);
          const sourceCandidates = allTracks.filter((t) => t.trackRole !== 'fx-bus' && t.id !== track.id);

          if (isFxBus && sourceCandidates.length > 0 && onUpdateTracks) {
            return (
              <div className="px-5 py-2 border-b border-zinc-800/80 bg-emerald-950/20 flex flex-wrap items-center gap-2 flex-shrink-0">
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-emerald-400 flex items-center gap-1.5 mr-1">
                  <Sparkles className="w-3 h-3" />
                  Canais linkados a este FX Bus:
                </span>
                {sourceCandidates.map((src) => {
                  const sendEntry = src.fxSends?.find((s) => s.targetTrackId === track.id);
                  const isLinked = Boolean(sendEntry && sendEntry.amount > 0);
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        const existing = src.fxSends || [];
                        const nextSends = isLinked
                          ? existing.filter((s) => s.targetTrackId !== track.id)
                          : [...existing.filter((s) => s.targetTrackId !== track.id), { targetTrackId: track.id, amount: 0.5 }];
                        onUpdateTracks([{ ...src, fxSends: nextSends }]);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-all cursor-pointer flex items-center gap-1.5 ${
                        isLinked
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                          : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: src.color }} />
                      <span>{src.name}</span>
                      {isLinked && <span className="text-[9px] font-mono text-emerald-300">50%</span>}
                    </button>
                  );
                })}
              </div>
            );
          }

          if (!isFxBus && !isMaster && onUpdateTrack) {
            const primarySend = track.fxSends?.find((s) => fxBuses.some((b) => b.id === s.targetTrackId) && s.amount > 0);
            return (
              <div className="px-5 py-2 border-b border-zinc-800/80 bg-zinc-900/40 flex flex-wrap items-center gap-2.5 flex-shrink-0">
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-zinc-400 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                  Canal de Efeitos (FX Bus):
                </span>
                <select
                  value={primarySend?.targetTrackId || ''}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    if (!chosenId) {
                      onUpdateTrack({ ...track, fxSends: [] });
                    } else {
                      const existing = (track.fxSends || []).filter((s) => s.targetTrackId !== chosenId);
                      onUpdateTrack({
                        ...track,
                        fxSends: [{ targetTrackId: chosenId, amount: primarySend?.amount ?? 0.5 }, ...existing],
                      });
                    }
                  }}
                  className="bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 rounded-md px-2.5 py-1 cursor-pointer focus:outline-none focus:border-emerald-500/60"
                >
                  <option value="">
                    {fxBuses.length === 0 ? 'Nenhum Canal de Efeitos criado (crie em + Nova Faixa)' : 'Nenhum (Somente efeitos deste canal)'}
                  </option>
                  {fxBuses.map((bus) => (
                    <option key={bus.id} value={bus.id}>
                      {bus.name}
                    </option>
                  ))}
                </select>
                {primarySend && (
                  <div className="flex items-center gap-2 bg-zinc-950/70 border border-zinc-800 rounded-md px-2.5 py-1">
                    <span className="text-[10px] font-mono text-zinc-400">Envio:</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((primarySend.amount ?? 0.5) * 100)}
                      onChange={(e) => {
                        const amt = Number(e.target.value) / 100;
                        const nextSends = (track.fxSends || []).map((s) =>
                          s.targetTrackId === primarySend.targetTrackId ? { ...s, amount: amt } : s
                        );
                        onUpdateTrack({ ...track, fxSends: nextSends });
                      }}
                      className="w-20 h-1 accent-emerald-500 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono font-bold text-emerald-300 w-8 text-right">
                      {Math.round((primarySend.amount ?? 0.5) * 100)}%
                    </span>
                  </div>
                )}
              </div>
            );
          }

          return null;
        })()}

        {/* ── Master-Detail Layout ─────────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0 divide-x divide-zinc-800/80">
          {/* ── Left Column: Lista de Efeitos Fixos (w-64) ──────────────────── */}
          <div className="w-64 shrink-0 bg-zinc-950 flex flex-col min-h-0">
            {/* Header da Coluna */}
            <div className="px-3.5 py-2.5 border-b border-zinc-800/80 flex items-center justify-between text-zinc-400 flex-shrink-0 bg-zinc-950/60">
              <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-zinc-500 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-zinc-400" />
                Channel Strip
              </span>
              <span className="text-[10px] font-mono text-zinc-500">
                {activeCount}/{EFFECT_DEFINITIONS.length} ATIVOS
              </span>
            </div>

            {/* Lista Vertical de Efeitos */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {EFFECT_DEFINITIONS.map((effect) => {
                const isSelected = activeTab === effect.id;
                const isEnabled = isEffectEnabled(effect.id);

                return (
                  <div
                    key={effect.id}
                    onClick={() => setActiveTab(effect.id)}
                    className={`group relative flex items-center justify-between p-2 rounded-xl border transition-all cursor-pointer select-none ${
                      isSelected
                        ? 'bg-zinc-900 text-white border-zinc-700/80 shadow-xs'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40 border-transparent'
                    }`}
                  >
                    {/* Barra de destaque lateral ativa */}
                    {isSelected && (
                      <div
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full"
                        style={{ backgroundColor: effect.accentColor }}
                      />
                    )}

                    <div className="flex items-center gap-2.5 min-w-0 pl-1">
                      {/* Botão de alternância rápida (Power) com LED circular de 2.5w/h */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleEffect(effect.id);
                        }}
                        className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer flex-shrink-0 group/btn"
                        title={
                          isEnabled
                            ? `Bypass rápido de ${effect.title}`
                            : `Ativar ${effect.title}`
                        }
                      >
                        <div
                          className={`w-2.5 h-2.5 rounded-full transition-all duration-200 ${
                            isEnabled
                              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] ring-1 ring-emerald-300/40'
                              : 'bg-zinc-600/80 border border-zinc-500/30 opacity-60 group-hover/btn:bg-zinc-500'
                          }`}
                        />
                      </button>

                      {/* Título & Categoria do Efeito */}
                      <div className="flex flex-col min-w-0">
                        <span
                          className={`text-xs font-semibold truncate ${
                            isSelected
                              ? 'text-white'
                              : 'text-zinc-300 group-hover:text-zinc-100'
                          }`}
                        >
                          {effect.title}
                        </span>
                        <span className="text-[10px] text-zinc-500 truncate">
                          {effect.category}
                        </span>
                      </div>
                    </div>

                    {/* Indicador de Status Discreto */}
                    <div className="flex-shrink-0 pl-1">
                      <span
                        className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          isEnabled
                            ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-800/40'
                            : 'bg-zinc-800/80 text-zinc-500 border border-zinc-700/40'
                        }`}
                      >
                        {isEnabled ? 'ON' : 'BYP'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── Right Column: Painel de Parâmetros (flex-1) ─────────────────── */}
          <div className="flex-1 flex flex-col bg-zinc-900/60 min-h-0 overflow-hidden">
            {/* Topo do Painel de Parâmetros: Nome em caixa alta & Botão Bypass Global */}
            <div className="flex items-center justify-between px-6 py-3.5 border-b border-zinc-800 bg-zinc-950/70 flex-shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center bg-zinc-900 border border-zinc-800/80 flex-shrink-0 shadow-inner"
                  style={{ color: currentEffect.accentColor }}
                >
                  {currentEffect.icon}
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-sm tracking-wide uppercase text-white font-bold truncate">
                      {currentEffect.title}
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-800/90 text-zinc-400 border border-zinc-700/60 flex-shrink-0">
                      {currentEffect.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate max-w-md">
                    {currentEffect.description}
                  </p>
                </div>
              </div>

              {/* Botão de Bypass Global estilizado */}
              <button
                type="button"
                onClick={() => toggleEffect(activeTab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer border flex-shrink-0 ${
                  currentIsEnabled
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25 shadow-xs'
                    : 'bg-zinc-800/90 text-zinc-500 border-zinc-700/60 hover:text-zinc-400 hover:bg-zinc-800'
                }`}
                title={
                  currentIsEnabled
                    ? 'Efeito processando áudio (Clique para dar Bypass)'
                    : 'Efeito em bypass (Clique para ativar)'
                }
              >
                <Power className="w-3.5 h-3.5" />
                <span>{currentIsEnabled ? 'ATIVO' : 'BYPASS'}</span>
              </button>
            </div>

            {/* Conteúdo dos Parâmetros e Controles */}
            <div className="flex-1 overflow-y-auto p-5 min-h-0 bg-zinc-900/30">
              <div
                className={`transition-opacity duration-200 ${
                  currentIsEnabled
                    ? 'opacity-100'
                    : 'opacity-40 select-none pointer-events-none'
                }`}
              >
                {activeTab === 'harmony-ai' && (
                  <HarmonyAIPlugin
                    trackId={track.id}
                    settings={track.plugins.harmonyAI}
                    onChange={(harmonyAI) => patch({ harmonyAI })}
                  />
                )}
                {activeTab === 'vocal-mix' && (
                  <VocalMixPlugin
                    settings={track.plugins.vocalMix}
                    onChange={(vocalMix) => patch({ vocalMix })}
                  />
                )}
                {activeTab === 'eq' && (
                  <ParametricEQ
                    eq={track.plugins.eq}
                    onChange={(eq) => patch({ eq })}
                  />
                )}
                {activeTab === 'compressor' && (
                  <CompressorPlugin
                    compressor={track.plugins.compressor}
                    onChange={(compressor) => patch({ compressor })}
                  />
                )}
                {activeTab === 'delay' && (
                  <DelayPlugin
                    settings={track.plugins.delay}
                    bpm={120}
                    onChange={(delay) => patch({ delay })}
                  />
                )}
                {activeTab === 'distortion' && (
                  <DistortionPlugin
                    settings={track.plugins.distortion}
                    onChange={(distortion) => patch({ distortion })}
                  />
                )}
                {activeTab === 'flanger' && (
                  <FlangerPlugin
                    settings={track.plugins.flanger}
                    onChange={(flanger) => patch({ flanger })}
                  />
                )}
                {activeTab === 'autotune' && (
                  <AutoTunePlugin
                    autotune={track.plugins.autotune}
                    onChange={(autotune) => patch({ autotune })}
                  />
                )}
                {activeTab === 'delay-reverb' && (
                  <ReverbDelayPlugin
                    delayReverb={track.plugins.delayReverb}
                    onChange={(delayReverb) => patch({ delayReverb })}
                  />
                )}
                {activeTab === 'limiter' && (
                  <LimiterPlugin
                    settings={track.plugins.limiter}
                    onChange={(limiter) => patch({ limiter })}
                  />
                )}
                {activeTab === 'vst-fx' && (
                  <VstEffectSlot
                    track={track}
                    onUpdateTrackPlugins={onUpdateTrackPlugins}
                    onOpenScanner={() => setIsScannerOpen(true)}
                    isEnabled={isVstEnabled}
                    onToggleEnabled={(en) => setIsVstEnabled(en)}
                    onUpdateTrack={onUpdateTrack}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {isScannerOpen && (
        <CompanionScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onSelectInstrument={() => {
            setActiveTab('vst-fx');
          }}
        />
      )}
    </div>
  );
};

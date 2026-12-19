import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AudioTrack, TrackPlugins, TrackInstrumentPlugin } from '../../types/daw';
import { UserInstrumentRecord, UiControl, isPluginEffect } from '../../types/companion';
import { companionService } from '../../services/companionService';
import { Knob } from '../plugins/common/Knob';
import {
  Cpu,
  FolderSearch,
  ChevronDown,
  Bookmark,
  Piano,
  ExternalLink,
  Trash2,
  Headphones,
  Loader2,
  AlertCircle,
  Plus,
  Gauge,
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
  const [allScannedPlugins, setAllScannedPlugins] = useState<UserInstrumentRecord[]>([]);
  const [showAllPlugins, setShowAllPlugins] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEffectId, setSelectedEffectId] = useState<string>(track.vstFxPlugin?.id || '');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('flat');
  const [localEnabled, setLocalEnabled] = useState(true);
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [isLoadingFx, setIsLoadingFx] = useState(false);
  const [fxError, setFxError] = useState<string | null>(null);
  const [showTuner, setShowTuner] = useState(false);
  const [tunerData, setTunerData] = useState<{ freq: number; note: string; cents: number; clarity: number }>({
    freq: 0,
    note: '--',
    cents: 0,
    clarity: 0,
  });

  const fxChain: TrackInstrumentPlugin[] = useMemo(() => {
    if (Array.isArray(track.vstFxChain) && track.vstFxChain.length > 0) {
      return track.vstFxChain;
    }
    return track.vstFxPlugin ? [track.vstFxPlugin] : [];
  }, [track.vstFxChain, track.vstFxPlugin]);

  useEffect(() => {
    if (!showTuner) return;
    let active = true;
    companionService.setNativeInputChannel(track.inputChannel);
    const id = window.setInterval(async () => {
      if (!active) return;
      const res = await companionService.getNativeInputPitch();
      if (active && res) {
        setTunerData(res);
      }
    }, 90);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [showTuner, track.inputChannel]);

  const isEnabled = fxChain.length > 0
    ? fxChain.some((s) => s.enabled)
    : propIsEnabled !== undefined
    ? propIsEnabled
    : localEnabled;

  const toggleEnabled = async () => {
    const next = !isEnabled;
    if (fxChain.length > 0) {
      const nextChain = fxChain.map((s) => ({ ...s, enabled: next }));
      await Promise.all(
        nextChain.map((_, idx) => companionService.setTrackVstFxEnabled(track.id, next, idx))
      );
      onUpdateTrack?.({
        ...track,
        vstFxPlugin: nextChain[0],
        vstFxChain: nextChain,
      });
    }
    if (onToggleEnabled) {
      onToggleEnabled(next);
    } else {
      setLocalEnabled(next);
    }
  };

  useEffect(() => {
    if (track.vstFxPlugin?.id) {
      setSelectedEffectId(track.vstFxPlugin.id);
    }
  }, [track.vstFxPlugin?.id]);

  useEffect(() => {
    const loadLibrary = () => {
      try {
        const merged = new Map<string, UserInstrumentRecord>();

        const rawEffects = localStorage.getItem('sonority_user_vst_effects');
        if (rawEffects) {
          const list: UserInstrumentRecord[] = JSON.parse(rawEffects);
          for (const item of list) {
            const fp = item.file_path || (item as any).filePath || '';
            const key = fp ? fp.toLowerCase() : item.id;
            if (!merged.has(key)) merged.set(key, item);
          }
        }

        const rawScanned = localStorage.getItem('sonority_scanned_plugins');
        if (rawScanned) {
          const scanned: any[] = JSON.parse(rawScanned);
          for (const s of scanned) {
            const fp: string = s.file_path || s.file_url || '';
            if (!fp) continue;
            const lowerFp = fp.toLowerCase();
            if (lowerFp.includes('.lv2') || s.format === 'sample_pack') continue;
            const key = lowerFp;
            if (!merged.has(key)) {
              merged.set(key, {
                id: s.id || fp,
                name: s.name || 'Plugin VST',
                vendor: s.vendor || 'VST',
                format: (s.format || (lowerFp.endsWith('.vst3') ? 'vst3' : 'vst2')) as any,
                category: s.category === 'instrument' ? 'instrument' : 'effect',
                file_path: fp,
                ui_schema: {
                  plugin_name: s.name || 'Plugin VST',
                  category: s.category === 'instrument' ? 'instrument' : 'effect',
                  format: (s.format || (lowerFp.endsWith('.vst3') ? 'vst3' : 'vst2')) as any,
                  sections: [],
                  controls: [],
                },
              } as UserInstrumentRecord);
            }
          }
        }

        const allList = Array.from(merged.values());
        const effectList = allList.filter((i) => isPluginEffect(i));
        setAllScannedPlugins(allList);
        setEffects(effectList);
      } catch {}
    };

    loadLibrary();
    window.addEventListener('sonority:vst-library-updated', loadLibrary);
    return () => window.removeEventListener('sonority:vst-library-updated', loadLibrary);
  }, []);

  const visibleEffects = useMemo(() => {
    const base = showAllPlugins ? allScannedPlugins : effects;
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? base.filter((e) => (e.name || '').toLowerCase().includes(q) || (e.vendor || '').toLowerCase().includes(q))
      : base;
    return [...filtered].sort((a, b) => {
      const cmp = (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      const aVst3 = a.format === 'vst3' ? 0 : 1;
      const bVst3 = b.format === 'vst3' ? 0 : 1;
      return aVst3 - bVst3;
    });
  }, [showAllPlugins, allScannedPlugins, effects, searchQuery]);

  const activeEffect = useMemo(() => {
    return (
      allScannedPlugins.find((e) => e.id === selectedEffectId || e.file_path === track.vstFxPlugin?.filePath) ||
      visibleEffects[0]
    );
  }, [allScannedPlugins, visibleEffects, selectedEffectId, track.vstFxPlugin?.filePath]);

  const handleAddVstEffectToChain = async (eff: UserInstrumentRecord, replaceSlotIndex?: number) => {
    const filePath = eff.file_path || (eff as any).filePath || '';
    if (!filePath) {
      setFxError('Caminho do arquivo do plugin não encontrado.');
      return;
    }
    const targetSlot = replaceSlotIndex !== undefined ? replaceSlotIndex : fxChain.length;
    setSelectedEffectId('');
    setFxError(null);
    setIsLoadingFx(true);
    try {
      if (!companionService.isNativeRunning()) {
        try {
          const rawSettings = localStorage.getItem('sonority_native_audio_settings');
          const saved = rawSettings ? JSON.parse(rawSettings) : {};
          await companionService.startNativeAudio({
            host_api: saved?.hostApi || 'ASIO',
            output_device_name: saved?.outputDevice,
            input_device_name: saved?.inputDevice,
            sample_rate: saved?.sampleRate || 48000,
            buffer_size: saved?.bufferSize || 256,
            direct_monitoring: Boolean(track.isMonitoring),
          }).catch(() => null);
        } catch {}
      }
      const sr = companionService.getCurrentNativeStatus()?.sample_rate || 48000;
      const res = await companionService.loadTrackVstFx(track.id, filePath, eff.format || 'vst2', sr, targetSlot);
      if (!res.ok) {
        setFxError(res.error || 'Falha ao carregar efeito VST.');
        return;
      }
      await companionService.setTrackVstFxEnabled(track.id, true, targetSlot);
      if (track.trackRole !== 'fx-bus') {
        companionService.setNativeInputChannel(track.inputChannel);
        await companionService.setDirectMonitoring(true).catch(() => null);
      }
      const newPlugin: TrackInstrumentPlugin = {
        id: eff.id,
        name: eff.name,
        filePath,
        format: eff.format || 'vst2',
        enabled: true,
      };
      const nextChain = [...fxChain];
      if (targetSlot < nextChain.length) {
        nextChain[targetSlot] = newPlugin;
      } else {
        nextChain.push(newPlugin);
      }
      onUpdateTrack?.({
        ...track,
        isMonitoring: track.trackRole !== 'fx-bus' ? true : track.isMonitoring,
        vstFxPlugin: nextChain[0],
        vstFxChain: nextChain,
      });
    } catch (err: any) {
      setFxError(err?.message || 'Erro ao inicializar efeito VST.');
    } finally {
      setIsLoadingFx(false);
    }
  };

  const handleToggleSlotEnabled = async (slotIndex: number) => {
    const slot = fxChain[slotIndex];
    if (!slot) return;
    const nextEnabled = !slot.enabled;
    await companionService.setTrackVstFxEnabled(track.id, nextEnabled, slotIndex);
    const nextChain = fxChain.map((s, i) => (i === slotIndex ? { ...s, enabled: nextEnabled } : s));
    onUpdateTrack?.({
      ...track,
      vstFxPlugin: nextChain[0],
      vstFxChain: nextChain,
    });
  };

  const handleRemoveSlot = async (slotIndex: number) => {
    await companionService.unloadTrackVstFx(track.id, slotIndex);
    setFxError(null);
    const nextChain = fxChain.filter((_, i) => i !== slotIndex);
    onUpdateTrack?.({
      ...track,
      vstFxPlugin: nextChain[0],
      vstFxChain: nextChain.length > 0 ? nextChain : undefined,
    });
  };

  const handleOpenVstGui = async (slotIndex: number) => {
    const slot = fxChain[slotIndex];
    if (!slot) return;
    setFxError(null);
    const res = await companionService.openTrackVstFxEditor(track.id, slot.name, slotIndex);
    if (!res.ok) {
      setFxError(res.error || 'Este plugin não possui interface gráfica nativa compatível.');
    }
  };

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

  if (allScannedPlugins.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/40 border border-zinc-900 rounded-2xl">
        <Cpu className="w-8 h-8 text-zinc-500 mb-3" />
        <h3 className="text-xs font-semibold text-zinc-200">Nenhum Efeito VST Sincronizado</h3>
        <p className="text-[11px] text-zinc-500 mt-1 max-w-md">
          Faça a varredura das pastas locais do seu computador para importar plugins de efeito VST2/VST3 (.dll / .vst3) como AmpliTube 4, compressores e reverbs.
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
        {/* Linha 1: Power + Título/Status + Abrir GUI + Remover + Gerenciar VSTs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-900/80">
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
                {fxChain.length > 0
                  ? `${fxChain.length} Plugin${fxChain.length > 1 ? 's' : ''} na Cadeia`
                  : 'Nenhum VST Inserido na Faixa'}
              </span>
              {isLoadingFx && (
                <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin flex-shrink-0" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => setShowTuner((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                showTuner
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border-zinc-800'
              }`}
              title="Abrir Afinador Cromático ao vivo para Guitarra / Baixo / Voz"
            >
              <Gauge className="w-3.5 h-3.5 text-emerald-400" />
              <span>Afinador</span>
            </button>

            {onOpenScanner && (
              <button
                type="button"
                onClick={onOpenScanner}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 transition-colors cursor-pointer"
                title="Escanear mais plugins de efeito no computador"
              >
                <FolderSearch className="w-3.5 h-3.5 text-indigo-400" />
                <span>Gerenciar VSTs</span>
              </button>
            )}
          </div>
        </div>

        {/* Afinador Cromático ao Vivo */}
        {showTuner && (
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span
                  className={`text-2xl font-black font-mono tracking-tight w-12 text-center ${
                    tunerData.freq > 0 && Math.abs(tunerData.cents) <= 5
                      ? 'text-emerald-400'
                      : tunerData.freq > 0
                      ? 'text-amber-300'
                      : 'text-zinc-600'
                  }`}
                >
                  {tunerData.note}
                </span>
                <div className="flex flex-col">
                  <span className="text-[11px] font-mono text-zinc-300">
                    {tunerData.freq > 0 ? `${tunerData.freq.toFixed(1)} Hz` : 'Toque uma corda...'}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {tunerData.freq > 0
                      ? `${tunerData.cents >= 0 ? '+' : ''}${tunerData.cents.toFixed(0)} cents`
                      : 'Aguardando sinal na entrada'}
                  </span>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  tunerData.freq > 0 && Math.abs(tunerData.cents) <= 5
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                }`}
              >
                {tunerData.freq > 0 && Math.abs(tunerData.cents) <= 5 ? 'AFINADO' : 'CROMÁTICO 440Hz'}
              </span>
            </div>
            <div className="relative h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
              <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-zinc-600 -translate-x-1/2" />
              {tunerData.freq > 0 && (
                <div
                  className={`absolute top-0 bottom-0 w-2.5 rounded-full -translate-x-1/2 transition-all duration-75 ${
                    Math.abs(tunerData.cents) <= 5 ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{
                    left: `${Math.max(4, Math.min(96, 50 + tunerData.cents))}%`,
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* Lista da Cadeia de Efeitos VST em Série */}
        {fxChain.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {fxChain.map((slot, slotIdx) => (
              <div
                key={`${slot.id}-${slotIdx}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-900/60 border border-zinc-800/80"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-mono text-zinc-500 w-5">#{slotIdx + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleSlotEnabled(slotIdx)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-[10px] font-mono font-bold cursor-pointer ${
                      slot.enabled
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${slot.enabled ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                    {slot.enabled ? 'ON' : 'OFF'}
                  </button>
                  <span className="text-xs font-semibold text-zinc-200 truncate">{slot.name}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 flex-shrink-0">
                    {(slot.format || 'VST').toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenVstGui(slotIdx)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Abrir GUI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(slotIdx)}
                    className="p-1.5 rounded-md bg-zinc-950 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-zinc-800 hover:border-red-500/40 transition-colors cursor-pointer"
                    title="Remover este efeito da cadeia"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {fxError && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-950/40 border border-red-500/30 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
            <span>{fxError}</span>
          </div>
        )}

        {fxChain.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 text-[11px] text-zinc-400">
            <div className="flex items-center gap-2 min-w-0">
              <Headphones className={`w-3.5 h-3.5 flex-shrink-0 ${track.isMonitoring ? 'text-emerald-400' : 'text-zinc-500'}`} />
              <span>
                {track.isMonitoring
                  ? 'Monitoramento ao vivo ativo — cadeia aplicada na entrada e na gravação.'
                  : 'Ative o Monitor (🎧) para ouvir a cadeia ao vivo enquanto toca.'}
              </span>
            </div>
            {track.trackRole !== 'fx-bus' && onUpdateTrack && (
              <button
                type="button"
                onClick={async () => {
                  const nextMon = !track.isMonitoring;
                  if (nextMon) {
                    companionService.setNativeInputChannel(track.inputChannel);
                  }
                  await companionService.setDirectMonitoring(nextMon).catch(() => null);
                  onUpdateTrack({ ...track, isMonitoring: nextMon });
                }}
                className={`px-2.5 py-1 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer flex-shrink-0 ${
                  track.isMonitoring
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white'
                }`}
              >
                {track.isMonitoring ? 'Monitor Ao Vivo: ON' : 'Ativar Monitor (🎧)'}
              </button>
            )}
          </div>
        )}

        {/* Linha 2: Seletores alinhados em grade uniforme */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Seletor de Plugin VST */}
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1">
              <Plus className="w-2.5 h-2.5 text-indigo-400" />
              Adicionar na Cadeia ({visibleEffects.length} disp.)
            </span>
            <div className="relative">
              <select
                value={selectedEffectId}
                onChange={(e) => {
                  const eff = visibleEffects.find((item) => item.id === e.target.value);
                  if (eff) {
                    handleAddVstEffectToChain(eff);
                  }
                }}
                className="w-full h-8 bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-200 rounded-lg pl-2.5 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500/60 truncate"
              >
                <option value="" className="bg-zinc-900 text-zinc-400">
                  + Adicionar Efeito VST (ex: AmpliTube 4)...
                </option>
                {visibleEffects.map((eff) => (
                  <option key={eff.id} value={eff.id} className="bg-zinc-900 text-zinc-200">
                    {eff.name} ({eff.format?.toUpperCase() || 'VST'})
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

        {allScannedPlugins.length > effects.length && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-2 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showAllPlugins}
                onChange={(e) => setShowAllPlugins(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-0"
              />
              <span>
                Mostrar todos os plugins escaneados ({allScannedPlugins.length})
              </span>
            </label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar plugin (ex: AmpliTube)..."
              className="h-7 w-52 bg-zinc-900/70 border border-zinc-800 text-[11px] text-zinc-200 placeholder:text-zinc-500 rounded-lg px-2.5 focus:outline-none focus:border-indigo-500/60"
            />
          </div>
        )}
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

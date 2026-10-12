import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AudioTrack, INSTRUMENT_PRESETS, InstrumentType } from '../../types/daw';
import { Sliders, Mic, Trash2, ChevronDown, GripVertical, Layers, Power, Volume2, Music2, X, Piano, Headphones, Check } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';
import { audioEngine, matchAudioDevice, findBestAudioInputDevice, isStudioAudioInterface } from '../../services/audioEngine';
import { VI_PRESETS, convertUserInstrumentToPreset } from '../../services/virtualInstrumentEngine';
import { userInstrumentsService } from '../../services/userInstrumentsService';
import { UserInstrumentRecord, isPluginInstrument } from '../../types/companion';
import { TrackVUMeter } from './TrackVUMeter';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useMIDIDevices } from '../../hooks/useMIDI';

interface TrackHeaderProps {
  track: AudioTrack;
  trackIndex?: number;
  onUpdateTrack: (updated: AudioTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onOpenVI?: (track: AudioTrack) => void;
  onContextMenu?: (e: React.MouseEvent, track: AudioTrack) => void;
  isSelected: boolean;
  onSelect: (e: React.MouseEvent) => void;
  isDragging?: boolean;
  onDragStart?: (e: React.DragEvent, trackId: string) => void;
  onPointerReorderStart?: (e: React.PointerEvent, trackId: string) => void;
  height?: number;
  /** Pass `isPlaying || isRecording` — gates the analyser polling loop. */
  isActive?: boolean;
  takesCount?: number;
  isTakesExpanded?: boolean;
  onToggleTakes?: () => void;
}

/**
 * Metallic REAPER-style rotary knob for Pan
 */
const ReaperPanKnob: React.FC<{
  value: number; // -1 to 1
  onChange: (val: number) => void;
  title?: string;
}> = ({ value, onChange, title }) => {
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startValRef = useRef(0);

  const angle = Math.max(-135, Math.min(135, (value || 0) * 135));

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    startValRef.current = value || 0;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dy = startYRef.current - moveEvent.clientY;
      const sensitivity = 0.01;
      const nextVal = Math.max(-1, Math.min(1, startValRef.current + dy * sensitivity));
      onChange(parseFloat(nextVal.toFixed(2)));
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = -Math.sign(e.deltaY) * 0.05;
    const nextVal = Math.max(-1, Math.min(1, (value || 0) + delta));
    onChange(parseFloat(nextVal.toFixed(2)));
  };

  const panLabel = value === 0 ? 'C' : value < 0 ? `L${Math.round(Math.abs(value) * 100)}` : `R${Math.round(value * 100)}`;

  return (
    <div
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      onDoubleClick={(e) => { e.stopPropagation(); onChange(0); }}
      className="relative flex-shrink-0 cursor-ns-resize select-none"
      style={{ width: 20, height: 20 }}
      title={title || `Pan: ${panLabel} (Arraste verticalmente ou duplo-clique para centrar)`}
    >
      <div
        className="w-full h-full rounded-full flex items-center justify-center shadow-xs"
        style={{
          background: 'linear-gradient(145deg, #18191c, #32353c)',
          border: '1px solid #1a1b1e',
          padding: 1,
        }}
      >
        <div
          className="w-full h-full rounded-full relative flex items-center justify-center"
          style={{
            background: 'radial-gradient(circle at 35% 35%, #b6babf 0%, #686b72 65%, #3c3e44 100%)',
            boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.4), inset 0 -1px 2px rgba(0,0,0,0.6)',
            transform: `rotate(${angle}deg)`,
            transition: isDraggingRef.current ? 'none' : 'transform 0.04s linear',
          }}
        >
          <div
            className="absolute top-0.5 rounded-full"
            style={{
              width: 2.5,
              height: 5,
              background: '#d1fae5',
              boxShadow: '0 0 3px rgba(16, 185, 129, 0.9)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * Metallic REAPER-style rotary knob for Volume (0 to 1.5, 1.0 = 0dB)
 */
const ReaperVolumeKnob: React.FC<{
  value: number; // 0 to 1.5
  onChange: (val: number) => void;
  title?: string;
}> = ({ value, onChange, title }) => {
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startValRef = useRef(1.0);

  // Map 0 -> 1.5 to angle (-135deg to +135deg)
  const safeVal = Math.max(0, Math.min(1.5, value ?? 1.0));
  const angle = -135 + (safeVal / 1.5) * 270;

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    startValRef.current = safeVal;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dy = startYRef.current - moveEvent.clientY;
      const sensitivity = 0.008;
      const nextVal = Math.max(0, Math.min(1.5, startValRef.current + dy * sensitivity));
      onChange(parseFloat(nextVal.toFixed(2)));
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = -Math.sign(e.deltaY) * 0.04;
    const nextVal = Math.max(0, Math.min(1.5, safeVal + delta));
    onChange(parseFloat(nextVal.toFixed(2)));
  };

  const volDb = safeVal === 0 ? '-∞' : (20 * Math.log10(safeVal)).toFixed(1);

  return (
    <div
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      onDoubleClick={(e) => { e.stopPropagation(); onChange(1.0); }}
      className="relative flex-shrink-0 cursor-ns-resize select-none"
      style={{ width: 20, height: 20 }}
      title={title || `Volume: ${volDb} dB (Arraste verticalmente ou duplo-clique para 0 dB)`}
    >
      <div
        className="w-full h-full rounded-full flex items-center justify-center shadow-xs"
        style={{
          background: 'linear-gradient(145deg, #18191c, #32353c)',
          border: '1px solid #1a1b1e',
          padding: 1,
        }}
      >
        <div
          className="w-full h-full rounded-full relative flex items-center justify-center"
          style={{
            background: 'radial-gradient(circle at 35% 35%, #b6babf 0%, #686b72 65%, #3c3e44 100%)',
            boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.4), inset 0 -1px 2px rgba(0,0,0,0.6)',
            transform: `rotate(${angle}deg)`,
            transition: isDraggingRef.current ? 'none' : 'transform 0.04s linear',
          }}
        >
          <div
            className="absolute top-0.5 rounded-full"
            style={{
              width: 2.5,
              height: 5,
              background: '#a7f3d0',
              boxShadow: '0 0 3px rgba(16, 185, 129, 0.9)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

export const TrackHeader: React.FC<TrackHeaderProps> = ({
  track,
  trackIndex = 1,
  onUpdateTrack,
  onDeleteTrack,
  onOpenPlugins,
  onOpenVI,
  onContextMenu,
  isSelected,
  onSelect,
  isDragging,
  onDragStart,
  onPointerReorderStart,
  height,
  isActive = false,
  takesCount,
  isTakesExpanded,
  onToggleTakes,
}) => {
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(track.name);
  const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [micPermission, setMicPermission] = useState<'idle' | 'granted' | 'denied' | 'not_found'>('idle');
  const [showInstrumentPicker, setShowInstrumentPicker] = useState(false);
  const [showSoundProperties, setShowSoundProperties] = useState(false);
  const [trackBpmDraft, setTrackBpmDraft] = useState(track.bpm?.toString() || '');
  const [userInstruments, setUserInstruments] = useState<UserInstrumentRecord[]>([]);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedOutputDevice, setSelectedOutputDevice] = useState<string>(() => audioEngine.getOutputDevice());
  const [showOutputSelector, setShowOutputSelector] = useState(false);
  const outputSelectorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerBtnRef = useRef<HTMLDivElement>(null);
  const { showConfirm } = useDialog();
  useEscapeKey(() => setShowSoundProperties(false), showSoundProperties);

  useEffect(() => {
    setNameVal(track.name);
  }, [track.name]);

  useEffect(() => {
    setTrackBpmDraft(track.bpm?.toString() || '');
  }, [track.id, track.bpm]);

  useEffect(() => {
    userInstrumentsService.getUserInstruments().then(setUserInstruments);
    const unsub = userInstrumentsService.onInstrumentsChanged(setUserInstruments);
    return unsub;
  }, []);

  // Fechar popover de saída ao clicar fora
  useEffect(() => {
    if (!showOutputSelector) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (outputSelectorRef.current && !outputSelectorRef.current.contains(e.target as Node)) {
        setShowOutputSelector(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showOutputSelector]);

  // Enumeração contínua e sob demanda de interfaces de áudio e microfones do sistema
  const refreshDevices = useCallback(async () => {
    if (!navigator?.mediaDevices?.enumerateDevices) return;
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let audioInputs = devices.filter((d) => d.kind === 'audioinput');
      let audioOutputs = devices.filter((d) => d.kind === 'audiooutput');
      if (audioInputs.some((d) => !d.label)) {
        try {
          const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
          probe.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
          audioInputs = devices.filter((d) => d.kind === 'audioinput');
          audioOutputs = devices.filter((d) => d.kind === 'audiooutput');
        } catch {}
      }
      setAudioInputDevices(audioInputs);
      setAudioOutputDevices(audioOutputs);
    } catch {}
  }, []);

  const handleSelectOutput = useCallback(async (devId: string) => {
    setSelectedOutputDevice(devId);
    await audioEngine.setOutputDevice(devId);
    setShowOutputSelector(false);
  }, []);

  const defaultDeviceLabel = useMemo(() => {
    try {
      const raw = localStorage.getItem('sonority_audio_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.inputDeviceId && parsed.inputDeviceId !== 'default') {
          const match = matchAudioDevice(parsed.inputDeviceId, audioInputDevices);
          if (match?.label) return match.label;
        }
      }
      const nativeRaw = localStorage.getItem('sonority_native_audio_settings');
      if (nativeRaw) {
        const nativeParsed = JSON.parse(nativeRaw);
        if (nativeParsed?.inputDevice && nativeParsed.inputDevice !== 'default') {
          const matchNative = matchAudioDevice(nativeParsed.inputDevice, audioInputDevices);
          if (matchNative?.label) return matchNative.label;
          return nativeParsed.inputDevice;
        }
      }
    } catch {}
    const best = findBestAudioInputDevice(audioInputDevices);
    if (best?.label) return best.label;
    return 'Padrão do Sistema';
  }, [audioInputDevices]);

  const { devices: midiDevices } = useMIDIDevices();

  const cleanLabel = useCallback((label?: string) => {
    if (!label) return 'Interface de Áudio';
    const cleaned = label
      .replace(/^Microfone\s*\((.*)\)$/i, '$1')
      .replace(/^Linha\s*\((.*)\)$/i, '$1')
      .replace(/^Line\s*In\s*\((.*)\)$/i, '$1')
      .replace(/\s*\([0-9a-fA-F:-]+\)$/, '')
      .trim();
    if (cleaned.toLowerCase() === 'linha' || cleaned.toLowerCase() === 'line in') {
      return 'Interface de Áudio (Linha)';
    }
    return cleaned || 'Interface de Áudio';
  }, []);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [refreshDevices]);

  const openInstrumentPicker = useCallback(() => {
    if (!pickerBtnRef.current) return;
    const rect = pickerBtnRef.current.getBoundingClientRect();
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceAbove > 260 && spaceAbove > spaceBelow;
    setDropdownPos({
      top: openUp ? rect.top : rect.bottom + 4,
      left: rect.left,
      openUp,
    });
    setShowInstrumentPicker((p) => !p);
  }, []);

  // Monitoramento de microfone quando a faixa estiver armada OU com monitoramento ativo
  useEffect(() => {
    if ((!track.isArmed && !track.isMonitoring) || track.viPresetId || track.instrument) {
      audioEngine.setTrackInputMonitor(track.id, null);
      audioEngine.setTrackLivePeak(track.id, 0);
      return;
    }

    if (!navigator?.mediaDevices) {
      setMicPermission('not_found');
      return;
    }

    let activeStream: MediaStream | null = null;
    let micSource: MediaStreamAudioSourceNode | null = null;
    let micAnalyser: AnalyserNode | null = null;
    let silentGainNode: GainNode | null = null;
    let monitorGainNode: GainNode | null = null;
    let isCancelled = false;

    const connectMicStream = async () => {
      try {
        let stream: MediaStream | null = null;
        try {
          stream = await audioEngine.getAudioInputStream(track.inputDeviceId);
        } catch (err: any) {
          console.warn('[TrackHeader] Erro ao obter stream de áudio da interface:', err);
          if (err?.name === 'NotFoundError' || err?.message?.toLowerCase().includes('not found')) {
            setMicPermission('not_found');
          } else {
            setMicPermission('denied');
          }
          return;
        }

        if (isCancelled || !stream) {
          stream?.getTracks().forEach((t) => t.stop());
          return;
        }

        activeStream = stream;
        setMicPermission('granted');

        try {
          const ctx = audioEngine.getContext();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }

          micSource = ctx.createMediaStreamSource(stream);
          const audioTrack = stream.getAudioTracks()[0];
          const settings = audioTrack?.getSettings?.();
          const channelCount = settings?.channelCount || micSource.channelCount || 4;
          const totalChannels = Math.max(channelCount, 4);

          try {
            micSource.channelCount = totalChannels;
            micSource.channelCountMode = 'explicit';
            micSource.channelInterpretation = 'discrete';
          } catch {}

          micAnalyser = ctx.createAnalyser();
          micAnalyser.fftSize = 256;
          micAnalyser.smoothingTimeConstant = 0.3;

          let targetSourceNode: AudioNode = micSource;
          let channelGainNode: GainNode | null = null;

          if (typeof track.inputChannel === 'number' && track.inputChannel >= 0) {
            // Suporta qualquer canal físico da interface (In 1=0, In 2=1, In 3=2, In 4=3)
            const splitter = ctx.createChannelSplitter(totalChannels);
            splitter.channelCountMode = 'explicit';
            splitter.channelInterpretation = 'discrete';
            micSource.connect(splitter);

            const selCh = Math.min(track.inputChannel, totalChannels - 1);
            const chGain = ctx.createGain();
            chGain.gain.value = 1.0;
            chGain.channelInterpretation = 'discrete';
            splitter.connect(chGain, selCh, 0);

            chGain.connect(micAnalyser);
            channelGainNode = chGain;
            targetSourceNode = chGain;
          } else {
            micSource.connect(micAnalyser);
            targetSourceNode = micAnalyser;
          }

          // Monitoramento de Retorno ao Vivo nos fones / saída (Input Monitoring)
          if (track.isMonitoring) {
            const monitorGain = ctx.createGain();
            const trackVol = typeof track.volume === 'number' && !isNaN(track.volume) ? track.volume : 1.0;
            monitorGain.gain.value = track.isMuted ? 0 : trackVol;

            if (channelGainNode) {
              // Roteia mono centrado para ambos os canais de saída dos fones
              const monMerger = ctx.createChannelMerger(2);
              monMerger.channelInterpretation = 'discrete';
              channelGainNode.connect(monMerger, 0, 0);
              channelGainNode.connect(monMerger, 0, 1);
              monMerger.connect(monitorGain);
            } else {
              targetSourceNode.connect(monitorGain);
            }

            monitorGain.connect(ctx.destination);
            monitorGainNode = monitorGain;
          }

          // Conecta o analisador a um nó de ganho inaudível mas estritamente ativo no destino
          // (evita que o Chromium otimize e descarte o nó como 'silêncio/poda')
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0.00000001;
          micAnalyser.connect(silentGain);
          silentGain.connect(ctx.destination);
          silentGainNode = silentGain;

          // Monitor Float32 em tempo real direto da interface sem perda de quantização
          let procNode: ScriptProcessorNode | null = null;
          try {
            const numProcInChannels = totalChannels;
            const proc = ctx.createScriptProcessor ? ctx.createScriptProcessor(512, numProcInChannels, 1) : null;
            if (proc) {
              proc.channelCount = numProcInChannels;
              proc.channelCountMode = 'explicit';
              proc.channelInterpretation = 'discrete';
              proc.onaudioprocess = (e) => {
                let peak = 0;
                const inBuf = e.inputBuffer;
                if (typeof track.inputChannel === 'number' && track.inputChannel >= 0) {
                  const ch = track.inputChannel;
                  if (ch < inBuf.numberOfChannels) {
                    const data = inBuf.getChannelData(ch);
                    for (let i = 0; i < data.length; i++) {
                      const val = Math.abs(data[i]);
                      if (val > peak) peak = val;
                    }
                  }
                } else {
                  // Modo estéreo / todas as entradas: captura sinal de qualquer canal ativo (In 1, 2, 3 ou 4)
                  for (let ch = 0; ch < inBuf.numberOfChannels; ch++) {
                    const data = inBuf.getChannelData(ch);
                    for (let i = 0; i < data.length; i++) {
                      const val = Math.abs(data[i]);
                      if (val > peak) peak = val;
                    }
                  }
                }
                audioEngine.setTrackLivePeak(track.id, peak);
              };
              micSource.connect(proc);
              proc.connect(silentGain);
              procNode = proc;
            }
          } catch (procErr) {
            console.warn('[TrackHeader] Fallback sem ScriptProcessor:', procErr);
          }

          audioEngine.setTrackInputMonitor(track.id, micAnalyser);
        } catch (err) {
          console.warn('[TrackHeader] Erro ao conectar micAnalyser:', err);
        }

        // Re-enumera agora que a permissão foi garantida (no Windows e macOS os nomes só aparecem aqui)
        try {
          const devs = await navigator.mediaDevices.enumerateDevices();
          if (!isCancelled && devs) {
            setAudioInputDevices(devs.filter((d) => d.kind === 'audioinput'));
            setAudioOutputDevices(devs.filter((d) => d.kind === 'audiooutput'));
          }
        } catch {}
      } catch (err: any) {
        if (isCancelled) return;
        setMicPermission('denied');
      }
    };

    connectMicStream();

    return () => {
      isCancelled = true;
      audioEngine.setTrackInputMonitor(track.id, null);
      audioEngine.setTrackLivePeak(track.id, 0);
      if (monitorGainNode) {
        try { monitorGainNode.disconnect(); } catch {}
      }
      if (silentGainNode) {
        try { silentGainNode.disconnect(); } catch {}
      }
      if (micAnalyser) {
        try { micAnalyser.disconnect(); } catch {}
      }
      if (micSource) {
        try { micSource.disconnect(); } catch {}
      }
    };
  }, [
    track.id,
    track.isArmed,
    track.isMonitoring,
    track.isMuted,
    track.volume,
    track.inputDeviceId,
    track.inputChannel,
    track.viPresetId,
    track.instrument,
  ]);

  useEffect(() => {
    if (!showInstrumentPicker) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        pickerRef.current && !pickerRef.current.contains(target) &&
        pickerBtnRef.current && !pickerBtnRef.current.contains(target)
      ) {
        setShowInstrumentPicker(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showInstrumentPicker]);

  const handleNameBlur = () => {
    setIsEditingName(false);
    if (nameVal.trim() && nameVal !== track.name) {
      onUpdateTrack({ ...track, name: nameVal.trim() });
    }
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    showConfirm(
      'Excluir Faixa',
      `Remover a faixa "${track.name}"? Blocos e efeitos serão apagados.`,
      () => onDeleteTrack(track.id)
    );
  };

  const preset = track.instrument ? INSTRUMENT_PRESETS[track.instrument] : null;
  const allVIPresets = React.useMemo(() => {
    const userConverted = userInstruments
      .filter((i) => isPluginInstrument(i))
      .map(convertUserInstrumentToPreset);
    return [...VI_PRESETS, ...userConverted];
  }, [userInstruments]);

  const activeVIPreset = track.viPresetId
    ? allVIPresets.find((p) => p.id === track.viPresetId)
    : null;

  const plugins = track.plugins || {};
  const hasActivePlugins = Object.values(plugins).some((p) => (p as any)?.enabled);

  const togglePluginsBypass = (e: React.MouseEvent) => {
    e.stopPropagation();
    const anyEnabled = hasActivePlugins;
    const updatedPlugins: any = { ...plugins };
    Object.keys(updatedPlugins).forEach((k) => {
      if (typeof updatedPlugins[k] === 'object' && updatedPlugins[k] !== null && 'enabled' in updatedPlugins[k]) {
        updatedPlugins[k] = { ...updatedPlugins[k], enabled: !anyEnabled };
      }
    });
    onUpdateTrack({ ...track, plugins: updatedPlugins });
  };

  return (
    <div
      onClick={(e) => onSelect(e)}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e, track);
        }
      }}
      className="w-full h-full flex-shrink-0 flex transition-all duration-75 select-none overflow-hidden"
      style={{
        borderLeft: `3px solid ${track.isArmed && isSelected ? '#dc2626' : track.color}`,
        borderBottom: '1px solid #1c1d24',
        background: isDragging
          ? 'rgba(20,21,26,0.5)'
          : isSelected
            ? track.isArmed ? '#2a1a1e' : '#1e212b'
            : track.isArmed ? '#241618' : '#14151a',
        opacity: isDragging ? 0.4 : 1,
        height: height ? `${height}px` : '100%',
      }}
    >
      {/* ══ LEFT COLUMN: Track number & connection bullet ══ */}
      <div
        className="flex flex-col items-center justify-between py-1 flex-shrink-0 relative select-none"
        style={{
          width: 20,
          background: isSelected ? '#161820' : '#101115',
          borderRight: '1px solid #1c1d24',
        }}
      >
        {/* Track Index */}
        <span className="text-[10px] font-mono font-bold leading-none mt-0.5" style={{ color: '#8cb0d4' }}>
          {trackIndex}
        </span>

        {/* Small connector bullet on the border seam */}
        <div
          className="absolute w-2 h-2 rounded-full border border-zinc-800 bg-zinc-300 shadow-xs"
          style={{
            right: -4,
            top: '38%',
            transform: 'translateY(-50%)',
            zIndex: 2,
          }}
        />

        {/* Reorder drag handle */}
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            if (onDragStart) onDragStart(e, track.id);
          }}
          onPointerDown={(e) => {
            if (onPointerReorderStart) onPointerReorderStart(e, track.id);
          }}
          className="p-0.5 rounded cursor-grab active:cursor-grabbing text-zinc-500 hover:text-white transition-colors touch-none"
          title="Arraste para reordenar"
        >
          <GripVertical className="w-2.5 h-2.5" />
        </div>
      </div>

      {/* ══ MIDDLE SECTION: REAPER-STYLE MINIMALIST CONTROLS ══ */}
      <div className="flex-1 flex flex-col justify-center min-w-0 px-1.5 py-1 h-full overflow-hidden" style={{ gap: 3 }}>

        {/* ROW 1: White inset box (Record Arm ◎, Speaker 🔈, Track Name) + Pan Knob + M/S + FX/Power */}
        {/* ROW 1: White inset box (Record Arm ◎, Track Icon, Track Name) + Volume Knob + Pan Knob + M/S + FX/Power */}
        <div className="flex items-center gap-1 flex-shrink-0 min-w-0">

          {/* Light-colored Inset Box */}
          <div
            className="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm shadow-inner"
            style={{
              background: '#e9ebed',
              border: '1px solid #9aa0a6',
              height: 24,
            }}
          >
            {/* Record Arm Button ◎ */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                audioEngine.resumeContext().catch(() => {});
                onUpdateTrack({ ...track, isArmed: !track.isArmed });
              }}
              title={track.isArmed ? 'Gravação Armada (Clique para desarmar)' : 'Armar Gravação'}
              className="flex items-center justify-center rounded-full cursor-pointer transition-all flex-shrink-0"
              style={{
                width: 16,
                height: 16,
                background: track.isArmed ? '#dc2626' : '#222328',
                border: `1.5px solid ${track.isArmed ? '#ef4444' : '#52525b'}`,
                boxShadow: track.isArmed ? '0 0 6px rgba(220,38,38,0.7)' : 'none',
              }}
            >
              <div
                className="rounded-full flex items-center justify-center"
                style={{
                  width: 9,
                  height: 9,
                  border: `1.5px solid ${track.isArmed ? '#ffffff' : '#888888'}`,
                }}
              >
                <div
                  className="rounded-full"
                  style={{
                    width: 3.5,
                    height: 3.5,
                    background: track.isArmed ? '#ffffff' : '#888888',
                  }}
                />
              </div>
            </button>

            {/* Input Monitoring Button (Retorno ao Vivo nos Fones) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                audioEngine.resumeContext().catch(() => {});
                onUpdateTrack({ ...track, isMonitoring: !track.isMonitoring });
              }}
              title={
                track.isMonitoring
                  ? 'Retorno ao Vivo ATIVO (Ouvindo microfone nos fones/saída) — Clique para desligar'
                  : 'Ativar Retorno ao Vivo nos Fones (Input Monitor)'
              }
              className="flex items-center justify-center rounded-xs cursor-pointer transition-all flex-shrink-0"
              style={{
                width: 16,
                height: 16,
                background: track.isMonitoring ? '#059669' : '#222328',
                border: `1px solid ${track.isMonitoring ? '#10b981' : '#52525b'}`,
                boxShadow: track.isMonitoring ? '0 0 6px rgba(16,185,129,0.7)' : 'none',
              }}
            >
              <Volume2 className={`w-2.5 h-2.5 ${track.isMonitoring ? 'text-white' : 'text-zinc-400'}`} />
            </button>

            {/* Headphone Output Device Selector (Dispositivo de Retorno) */}
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  refreshDevices();
                  setShowOutputSelector((prev) => !prev);
                }}
                title="Selecionar Dispositivo de Retorno (Fones / Interface / Alto-falantes)"
                className="flex items-center justify-center rounded-xs cursor-pointer transition-all flex-shrink-0 hover:bg-zinc-700"
                style={{
                  width: 16,
                  height: 16,
                  background: showOutputSelector ? '#2563eb' : '#222328',
                  border: `1px solid ${showOutputSelector ? '#3b82f6' : '#52525b'}`,
                }}
              >
                <Headphones className={`w-2.5 h-2.5 ${showOutputSelector ? 'text-white' : 'text-zinc-400'}`} />
              </button>

              {/* Popover de Dispositivo de Retorno */}
              {showOutputSelector && (
                <div
                  ref={outputSelectorRef}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-6 z-50 bg-zinc-900 border border-zinc-700 rounded-md shadow-2xl p-2 min-w-[240px] max-w-[320px] text-zinc-200 text-xs"
                >
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-zinc-800">
                    <span className="font-bold text-[10.5px] text-zinc-200 flex items-center gap-1.5">
                      <Headphones className="w-3.5 h-3.5 text-cyan-400" /> Dispositivo de Retorno
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOutputSelector(false)}
                      className="text-zinc-400 hover:text-white text-[11px] px-1"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex flex-col gap-1 max-h-48 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => handleSelectOutput('default')}
                      className={`flex items-center justify-between text-left px-2 py-1 rounded text-[10px] transition-colors ${
                        selectedOutputDevice === 'default' || !selectedOutputDevice
                          ? 'bg-emerald-600/30 text-emerald-300 font-semibold border border-emerald-500/50'
                          : 'hover:bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      <span className="truncate">Padrão do Sistema (Windows Default)</span>
                      {(selectedOutputDevice === 'default' || !selectedOutputDevice) && (
                        <Check className="w-3 h-3 text-emerald-400 flex-shrink-0 ml-1" />
                      )}
                    </button>
                    {audioOutputDevices.map((dev) => {
                      const isSel = selectedOutputDevice === dev.deviceId;
                      return (
                        <button
                          key={dev.deviceId}
                          type="button"
                          onClick={() => handleSelectOutput(dev.deviceId)}
                          className={`flex items-center justify-between text-left px-2 py-1 rounded text-[10px] transition-colors ${
                            isSel
                              ? 'bg-emerald-600/30 text-emerald-300 font-semibold border border-emerald-500/50'
                              : 'hover:bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          <span className="truncate" title={dev.label}>
                            {cleanLabel(dev.label)}
                          </span>
                          {isSel && <Check className="w-3 h-3 text-emerald-400 flex-shrink-0 ml-1" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Optional Small Track Icon */}
            {track.icon && (
              <img
                src={track.icon.startsWith('/') ? track.icon : `/track_icons/${track.icon}`}
                alt=""
                className="w-3.5 h-3.5 object-contain flex-shrink-0"
              />
            )}

            {/* Track Name */}
            <div className="flex-1 min-w-0 pr-1">
              {isEditingName ? (
                <input
                  type="text"
                  value={nameVal}
                  onChange={(e) => setNameVal(e.target.value)}
                  onBlur={handleNameBlur}
                  onKeyDown={(e) => e.key === 'Enter' && handleNameBlur()}
                  autoFocus
                  className="text-[10px] font-bold text-zinc-950 px-1 rounded outline-none w-full bg-white border border-blue-500"
                  style={{ height: 18 }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  onDoubleClick={() => setIsEditingName(true)}
                  className="block text-[10.5px] font-bold text-zinc-950 truncate cursor-pointer leading-tight select-none tracking-tight"
                  title="Duplo clique para renomear"
                >
                  {track.name}
                </span>
              )}
            </div>

            {/* Takes counter badge */}
            {takesCount && takesCount > 0 ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onToggleTakes?.(); }}
                className="flex items-center gap-0.5 px-1 text-[7px] font-mono font-bold rounded-xs cursor-pointer flex-shrink-0 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                style={{ height: 15 }}
                title={isTakesExpanded ? 'Ocultar takes' : 'Exibir takes'}
              >
                <Layers className="w-2.5 h-2.5" />
                <span>{takesCount}</span>
              </button>
            ) : null}
          </div>

          {/* Rotary Metallic Volume Knob */}
          <ReaperVolumeKnob
            value={track.volume ?? 1.0}
            onChange={(volume) => onUpdateTrack({ ...track, volume })}
          />

          {/* Rotary Metallic Pan Knob */}
          <ReaperPanKnob
            value={track.pan ?? 0}
            onChange={(pan) => onUpdateTrack({ ...track, pan })}
          />

          {/* Mute and Solo buttons */}
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateTrack({ ...track, isMuted: !track.isMuted });
              }}
              title="Mute"
              className="flex items-center justify-center text-[9px] font-black rounded-xs cursor-pointer transition-colors flex-shrink-0"
              style={{
                width: 18,
                height: 20,
                background: track.isMuted ? '#dc2626' : '#222328',
                color: track.isMuted ? '#ffffff' : '#c46a6a',
                border: `1px solid ${track.isMuted ? '#ef4444' : '#3a3c46'}`,
                boxShadow: track.isMuted ? '0 0 5px rgba(220,38,38,0.5)' : 'none',
              }}
            >
              M
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateTrack({ ...track, isSoloed: !track.isSoloed });
              }}
              title="Solo"
              className="flex items-center justify-center text-[9px] font-black rounded-xs cursor-pointer transition-colors flex-shrink-0"
              style={{
                width: 18,
                height: 20,
                background: track.isSoloed ? '#eab308' : '#222328',
                color: track.isSoloed ? '#000000' : '#d4b248',
                border: `1px solid ${track.isSoloed ? '#facc15' : '#3a3c46'}`,
                boxShadow: track.isSoloed ? '0 0 5px rgba(234,179,8,0.5)' : 'none',
              }}
            >
              S
            </button>
          </div>

          {/* Joined FX | Power Bypass Button */}
          <div
            className="flex items-center rounded-xs overflow-hidden flex-shrink-0"
            style={{
              height: 20,
              background: '#252730',
              border: '1px solid #363944',
            }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenPlugins(track);
              }}
              title="FX Chain"
              className="px-1.5 h-full text-[8.5px] font-black cursor-pointer transition-colors hover:bg-zinc-700 flex items-center justify-center"
              style={{
                color: hasActivePlugins ? '#4ade80' : '#8c909c',
                borderRight: '1px solid #363944',
              }}
            >
              FX
            </button>
            <button
              onClick={togglePluginsBypass}
              title={hasActivePlugins ? 'Bypass FX (Desativar efeitos)' : 'Ativar FX'}
              className="px-1.5 h-full cursor-pointer transition-colors hover:bg-zinc-700 flex items-center justify-center"
              style={{
                color: hasActivePlugins ? '#22c55e' : '#4b505c',
              }}
            >
              <Power className="w-2.5 h-2.5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* ROW 2: Unified Audio Input / MIDI & VI Selector */}
        <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0" style={{ height: 18 }}>
          {!track.viPresetId && !track.instrument ? (
            // Faixa de ÁUDIO PURO - Seletor Unificado de Interface e Canal
            <div
              className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
              style={{
                height: 18,
                background: '#1c1d24',
                border: '1px solid #2a2c36',
              }}
            >
              {/* Badge IN com status de monitoramento ativo */}
              <div
                className="px-1.5 h-full flex items-center justify-center gap-1 border-r border-[#2a2c36] select-none flex-shrink-0"
                style={{ background: '#16171d', color: track.isArmed ? '#4ade80' : '#8c909c' }}
                title={track.isArmed ? 'Canal Armado e Monitorando Áudio' : 'Entrada de Áudio'}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    track.isArmed
                      ? 'bg-emerald-400 shadow-[0_0_5px_#4ade80] animate-pulse'
                      : 'bg-zinc-600'
                  }`}
                />
                <span className="text-[7.5px] font-mono font-black">IN</span>
              </div>

              {/* Seletor Unificado de Hardware + Canal de Entrada (Mono / Estéreo) */}
              <div className="relative flex-1 min-w-0 h-full flex items-center">
                <select
                  value={`${track.inputDeviceId || 'default'}:${track.inputChannel !== undefined ? track.inputChannel : 'stereo'}`}
                  onFocus={() => {
                    audioEngine.resumeContext().catch(() => {});
                    refreshDevices();
                  }}
                  onMouseDown={() => {
                    audioEngine.resumeContext().catch(() => {});
                    refreshDevices();
                  }}
                  onChange={(e) => {
                    audioEngine.resumeContext().catch(() => {});
                    const [devId, chStr] = e.target.value.split(':');
                    onUpdateTrack({
                      ...track,
                      inputDeviceId: devId === 'default' ? undefined : devId,
                      inputChannel: chStr === 'stereo' ? undefined : Number(chStr),
                      isArmed: true,
                    });
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-full bg-transparent text-[8px] font-semibold text-zinc-300 outline-none cursor-pointer pl-1.5 pr-4 truncate appearance-none hover:text-white transition-colors"
                  title="Selecionar Interface de Áudio e Canal de Entrada Físico"
                >
                  {track.inputDeviceId && !audioInputDevices.some((d) => d.deviceId === track.inputDeviceId) && (
                    <optgroup label="Interface de Entrada Selecionada" className="bg-zinc-900 text-zinc-400 font-bold">
                      <option value={`${track.inputDeviceId}:0`} className="bg-zinc-800 text-white font-normal">
                        Interface Selecionada — In 1 (Mono / L)
                      </option>
                      <option value={`${track.inputDeviceId}:1`} className="bg-zinc-800 text-white font-normal">
                        Interface Selecionada — In 2 (Mono / R)
                      </option>
                      <option value={`${track.inputDeviceId}:stereo`} className="bg-zinc-800 text-white font-normal">
                        Interface Selecionada — In 1/2 (Estéreo L+R)
                      </option>
                      <option value={`${track.inputDeviceId}:2`} className="bg-zinc-800 text-white font-normal">
                        Interface Selecionada — In 3 (Mono / Inst 3)
                      </option>
                      <option value={`${track.inputDeviceId}:3`} className="bg-zinc-800 text-white font-normal">
                        Interface Selecionada — In 4 (Mono / Inst 4)
                      </option>
                    </optgroup>
                  )}
                  {/* Grupo Padrão do Sistema com o nome real do dispositivo */}
                  <optgroup
                    label={`Padrão do Sistema (${cleanLabel(defaultDeviceLabel)})`}
                    className="bg-zinc-900 text-zinc-400 font-bold"
                  >
                    <option value="default:0" className="bg-zinc-800 text-white font-normal">
                      {cleanLabel(defaultDeviceLabel)} — In 1 (Mono / L)
                    </option>
                    <option value="default:1" className="bg-zinc-800 text-white font-normal">
                      {cleanLabel(defaultDeviceLabel)} — In 2 (Mono / R)
                    </option>
                    <option value="default:stereo" className="bg-zinc-800 text-white font-normal">
                      {cleanLabel(defaultDeviceLabel)} — In 1/2 (Estéreo L+R)
                    </option>
                    <option value="default:2" className="bg-zinc-800 text-white font-normal">
                      {cleanLabel(defaultDeviceLabel)} — In 3 (Mono / Inst 3)
                    </option>
                    <option value="default:3" className="bg-zinc-800 text-white font-normal">
                      {cleanLabel(defaultDeviceLabel)} — In 4 (Mono / Inst 4)
                    </option>
                  </optgroup>

                  {/* Dispositivos físicos enumerados ordenados: placas de áudio de estúdio primeiro */}
                  {[...audioInputDevices]
                    .sort((a, b) => (isStudioAudioInterface(b) ? 1 : 0) - (isStudioAudioInterface(a) ? 1 : 0))
                    .map((device, idx) => {
                      const isStudio = isStudioAudioInterface(device);
                      const name = cleanLabel(device.label || `Interface ${idx + 1}`);
                      const groupLabel = isStudio
                        ? `🎛️ ${name} (Interface de Áudio)`
                        : `🎙️ ${name}`;
                      return (
                        <optgroup
                          key={device.deviceId || idx}
                          label={groupLabel}
                          className="bg-zinc-900 text-zinc-400 font-bold"
                        >
                          <option value={`${device.deviceId}:0`} className="bg-zinc-800 text-white font-normal">
                            {name} — In 1 (Mono / Mic 1 / L)
                          </option>
                          <option value={`${device.deviceId}:1`} className="bg-zinc-800 text-white font-normal">
                            {name} — In 2 (Mono / Mic 2 / R)
                          </option>
                          <option value={`${device.deviceId}:stereo`} className="bg-zinc-800 text-white font-normal">
                            {name} — In 1/2 (Estéreo L+R)
                          </option>
                          <option value={`${device.deviceId}:2`} className="bg-zinc-800 text-white font-normal">
                            {name} — In 3 (Mono / Inst 3)
                          </option>
                          <option value={`${device.deviceId}:3`} className="bg-zinc-800 text-white font-normal">
                            {name} — In 4 (Mono / Inst 4)
                          </option>
                        </optgroup>
                      );
                    })}
                </select>
                <ChevronDown className="w-2.5 h-2.5 text-zinc-400 absolute right-1 pointer-events-none" />
              </div>
            </div>
          ) : (
            // Faixa de INSTRUMENTO VIRTUAL
            <div className="flex-1 min-w-0 flex items-center gap-1">
              <div
                ref={pickerBtnRef}
                className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
                style={{
                  height: 18,
                  background: '#1c1d24',
                  border: '1px solid #2a2c36',
                }}
              >
                {/* Botão VI: Abre a Janela de Rack de Instrumentos */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenVI?.(track);
                  }}
                  className="px-1.5 h-full flex items-center justify-center text-[7.5px] font-mono font-black border-r border-[#2a2c36] cursor-pointer hover:bg-indigo-900/60 hover:text-white transition-colors"
                  style={{ color: '#818cf8', background: '#16171d' }}
                  title="Abrir Rack de Instrumentos Virtuais (Sintetizador)"
                >
                  VI
                </button>

                {/* Nome do Instrumento: Clicar também abre o Rack */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenVI?.(track);
                  }}
                  className="flex-1 min-w-0 px-1.5 text-left text-[8.5px] font-semibold text-zinc-200 truncate cursor-pointer hover:text-white hover:bg-zinc-800/40 h-full flex items-center transition-colors"
                  title="Abrir Rack de Instrumentos Virtuais (Sintetizador)"
                >
                  {activeVIPreset
                    ? `${activeVIPreset.icon} ${activeVIPreset.name}`
                    : preset
                      ? `${preset.icon} ${preset.name}`
                      : '🎵 Instrumento'}
                </button>

                {/* Seta Chevron: Abre o seletor rápido de Presets */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openInstrumentPicker();
                  }}
                  className="h-full px-1 flex items-center justify-center cursor-pointer hover:bg-zinc-800/80 text-zinc-400 hover:text-white transition-colors border-l border-zinc-800/60"
                  title="Alterar Preset de Instrumento"
                >
                  <ChevronDown className="w-2.5 h-2.5 shrink-0" />
                </button>
              </div>

              {/* Seletor Rápido de Teclado/Dispositivo MIDI para a Faixa */}
              <div
                className="flex items-center rounded-xs overflow-hidden flex-shrink-0"
                style={{ height: 18, background: '#1c1d24', border: '1px solid #2a2c36', maxWidth: 75 }}
                title={`Dispositivo MIDI de Entrada: ${midiDevices.find((d) => d.id === track.midiInputDeviceId)?.name || 'Todos os Dispositivos (Omni)'}`}
              >
                <div className="px-1 h-full flex items-center justify-center text-indigo-400 bg-[#16171d] border-r border-[#2a2c36] pointer-events-none">
                  <Piano className="w-2 h-2" />
                </div>
                <select
                  value={track.midiInputDeviceId || 'all'}
                  onChange={(e) => onUpdateTrack({ ...track, midiInputDeviceId: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-transparent text-[7.5px] font-mono font-semibold text-zinc-300 outline-none cursor-pointer px-1 truncate w-full hover:text-white appearance-none"
                >
                  <option value="all" className="bg-zinc-850 text-white">Omni</option>
                  {midiDevices.map((d) => (
                    <option key={d.id} value={d.id} className="bg-zinc-850 text-white">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {showSoundProperties && createPortal(
          <div
            className="fixed inset-0 z-[10000] bg-black/35 flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowSoundProperties(false);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={`Propriedades musicais: ${track.name}`}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-zinc-950 border border-zinc-800 shadow-2xl rounded-md p-4"
            >
              <header className="flex items-center justify-between mb-4">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-zinc-100">Propriedades musicais</h3>
                  <p className="text-[11px] text-zinc-500 truncate">{track.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSoundProperties(false)}
                  className="p-1 text-zinc-500 hover:text-white"
                  title="Fechar (Esc)"
                >
                  <X size={15} />
                </button>
              </header>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                  Tonalidade
                  <select
                    value={track.musicalKey || ''}
                    onChange={(e) => onUpdateTrack({ ...track, musicalKey: e.target.value || undefined })}
                    className="h-8 bg-zinc-900 border border-zinc-800 rounded px-2 text-xs text-zinc-100"
                  >
                    <option value="">Automática</option>
                    {['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map((key) => (
                      <option key={key} value={key}>{key}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                  Escala
                  <select
                    value={track.musicalScale || ''}
                    onChange={(e) => onUpdateTrack({ ...track, musicalScale: (e.target.value || undefined) as AudioTrack['musicalScale'] })}
                    className="h-8 bg-zinc-900 border border-zinc-800 rounded px-2 text-xs text-zinc-100"
                  >
                    <option value="">Automática</option>
                    <option value="major">Maior</option>
                    <option value="minor">Menor</option>
                    <option value="chromatic">Cromática</option>
                    <option value="pentatonic">Pentatônica</option>
                  </select>
                </label>
                <label className="col-span-2 flex flex-col gap-1 text-[11px] text-zinc-400">
                  BPM da faixa
                  <input
                    type="number"
                    min={20}
                    max={300}
                    step={1}
                    value={trackBpmDraft}
                    placeholder="Usar BPM do projeto"
                    onChange={(e) => setTrackBpmDraft(e.target.value)}
                    onBlur={() => {
                      const bpm = trackBpmDraft === ''
                        ? undefined
                        : Math.max(20, Math.min(300, Number(trackBpmDraft) || 120));
                      setTrackBpmDraft(bpm?.toString() || '');
                      onUpdateTrack({ ...track, bpm });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      e.stopPropagation();
                    }}
                    className="h-8 bg-zinc-900 border border-zinc-800 rounded px-2 text-xs text-zinc-100"
                  />
                </label>
              </div>
            </section>
          </div>,
          document.body
        )}

        {/* Dropdown Modal de Seleção de Instrumentos */}
        {showInstrumentPicker && dropdownPos && createPortal(
          <>
            <div
              className="fixed inset-0"
              style={{ zIndex: 9998 }}
              onMouseDown={() => setShowInstrumentPicker(false)}
            />
            <div
              ref={pickerRef}
              style={{
                position: 'fixed',
                zIndex: 9999,
                left: dropdownPos.left,
                ...(dropdownPos.openUp
                  ? { bottom: window.innerHeight - dropdownPos.top, top: 'auto' }
                  : { top: dropdownPos.top }),
                width: 256,
              }}
              className="bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl py-1 max-h-72 overflow-y-auto"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-indigo-400 border-b border-zinc-800">
                Sintetizadores & Instrumentos Nativos
              </div>
              {VI_PRESETS.map((vp) => (
                <button
                  key={vp.id}
                  onClick={() => {
                    onUpdateTrack({ ...track, viPresetId: vp.id, instrument: undefined });
                    setShowInstrumentPicker(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 text-[10.5px] flex items-center gap-2 transition-colors ${track.viPresetId === vp.id
                      ? 'bg-indigo-600/30 text-indigo-300 font-bold'
                      : 'text-zinc-200 hover:bg-zinc-800 hover:text-white'
                    }`}
                >
                  <span className="text-sm flex-shrink-0">{vp.icon}</span>
                  <span className="truncate flex-1">{vp.name}</span>
                  <span className="text-[8.5px] font-mono text-zinc-500 uppercase">{vp.category}</span>
                </button>
              ))}

              {userInstruments.filter((i) => isPluginInstrument(i)).length > 0 && (
                <>
                  <div className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-purple-400 border-t border-b border-zinc-800 mt-1">
                    Plugins VST & Meus Instrumentos
                  </div>
                  {userInstruments
                    .filter((i) => isPluginInstrument(i))
                    .map((inst) => {
                      const vp = convertUserInstrumentToPreset(inst);
                      return (
                        <button
                          key={inst.id}
                          onClick={() => {
                            onUpdateTrack({ ...track, viPresetId: inst.id, instrument: undefined });
                            setShowInstrumentPicker(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 text-[10.5px] flex items-center gap-2 transition-colors ${track.viPresetId === inst.id
                              ? 'bg-purple-600/30 text-purple-300 font-bold'
                              : 'text-zinc-200 hover:bg-zinc-800 hover:text-white'
                            }`}
                        >
                          <span className="text-sm flex-shrink-0">{vp.icon}</span>
                          <span className="truncate flex-1">{inst.name}</span>
                          <span className="text-[8.5px] font-mono text-zinc-500 uppercase">{inst.format}</span>
                        </button>
                      );
                    })}
                </>
              )}
              <div className="border-t border-zinc-800 my-1" />
              <button
                onClick={() => {
                  onUpdateTrack({ ...track, instrument: undefined, viPresetId: undefined });
                  setShowInstrumentPicker(false);
                }}
                className="w-full text-left px-2.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                🚫 Desativar Instrumento (Áudio Puro)
              </button>
            </div>
          </>,
          document.body
        )}
      </div>

      {/* ══ RIGHT COLUMN: VU METER WITH REAPER dB SCALE LABELS ══ */}
      <div
        className="flex items-center flex-shrink-0 py-0.5 px-0.5 relative select-none"
        style={{
          background: '#0e1014',
          borderLeft: '1px solid #1c1d24',
          width: 24,
        }}
      >
        <div className="w-1.5 h-full flex items-center justify-center">
          <TrackVUMeter
            trackId={track.id}
            isMuted={track.isMuted}
            isActive={isActive || Boolean(track.isArmed) || Boolean(track.isMonitoring)}
            height={height ? height - 8 : 46}
          />
        </div>
        {/* dB Scale labels like Reaper */}
        <div className="flex-1 flex flex-col justify-between items-end h-full py-0.5 text-[6.5px] font-mono font-bold leading-none pr-0.5 select-none pointer-events-none">
          <span style={{ color: '#555860' }}>-81</span>
          <span style={{ color: '#e05520' }}>-24</span>
          <span style={{ color: '#d04515' }}>-42</span>
          <span style={{ color: '#b03510' }}>-60</span>
        </div>
      </div>
    </div>
  );
};

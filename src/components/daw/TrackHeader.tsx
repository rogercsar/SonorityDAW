import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AudioTrack } from '../../types/daw';
import { Sliders, Mic, Trash2, ChevronDown, GripVertical, Layers, Power, Volume2, Music2, X } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';
import { audioEngine, isStudioAudioInterface } from '../../services/audioEngine';
import { companionService } from '../../services/companionService';
import { TrackVUMeter } from './TrackVUMeter';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface TrackHeaderProps {
  track: AudioTrack;
  trackIndex?: number;
  onUpdateTrack: (updated: AudioTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenPlugins: (track: AudioTrack) => void;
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
 * Metallic REAPER-style rotary knob for Pan (accessible, touch-ready via PointerEvents)
 */
const ReaperPanKnob: React.FC<{
  value: number; // -1 to 1
  onChange: (val: number) => void;
  title?: string;
}> = ({ value, onChange, title }) => {
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startValRef = useRef(0);

  const safeVal = Math.max(-1, Math.min(1, value || 0));
  const angle = Math.max(-135, Math.min(135, safeVal * 135));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    startValRef.current = safeVal;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dy = startYRef.current - moveEvent.clientY;
      const sensitivity = moveEvent.shiftKey ? 0.002 : 0.01;
      const nextVal = Math.max(-1, Math.min(1, startValRef.current + dy * sensitivity));
      onChange(parseFloat(nextVal.toFixed(2)));
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(upEvent.pointerId);
      } catch {}
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.01 : 0.05;
    let nextVal = safeVal;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      nextVal = Math.min(1, safeVal + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      nextVal = Math.max(-1, safeVal - step);
    } else if (e.key === 'Home') {
      nextVal = -1;
    } else if (e.key === 'End') {
      nextVal = 1;
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    onChange(parseFloat(nextVal.toFixed(2)));
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = -Math.sign(e.deltaY) * 0.05;
    const nextVal = Math.max(-1, Math.min(1, safeVal + delta));
    onChange(parseFloat(nextVal.toFixed(2)));
  };

  const panLabel = safeVal === 0 ? 'C' : safeVal < 0 ? `L${Math.round(Math.abs(safeVal) * 100)}` : `R${Math.round(safeVal * 100)}`;

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Panoramização estéreo (Pan)"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={safeVal}
      aria-valuetext={panLabel}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onWheel={handleWheel}
      onDoubleClick={(e) => { e.stopPropagation(); onChange(0); }}
      className="relative flex-shrink-0 cursor-ns-resize select-none outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 rounded-full"
      style={{ width: 20, height: 20, touchAction: 'none' }}
      title={title || `Pan: ${panLabel} (Arraste verticalmente, setas do teclado ou duplo-clique para centrar)`}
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    startValRef.current = safeVal;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dy = startYRef.current - moveEvent.clientY;
      const sensitivity = moveEvent.shiftKey ? 0.002 : 0.008;
      const nextVal = Math.max(0, Math.min(1.5, startValRef.current + dy * sensitivity));
      onChange(parseFloat(nextVal.toFixed(2)));
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(upEvent.pointerId);
      } catch {}
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.01 : 0.05;
    let nextVal = safeVal;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      nextVal = Math.min(1.5, safeVal + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      nextVal = Math.max(0, safeVal - step);
    } else if (e.key === 'Home') {
      nextVal = 0;
    } else if (e.key === 'End') {
      nextVal = 1.5;
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    onChange(parseFloat(nextVal.toFixed(2)));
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
      role="slider"
      tabIndex={0}
      aria-label="Volume da faixa"
      aria-valuemin={0}
      aria-valuemax={1.5}
      aria-valuenow={safeVal}
      aria-valuetext={`${volDb} dB`}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onWheel={handleWheel}
      onDoubleClick={(e) => { e.stopPropagation(); onChange(1.0); }}
      className="relative flex-shrink-0 cursor-ns-resize select-none outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 rounded-full"
      style={{ width: 20, height: 20, touchAction: 'none' }}
      title={title || `Volume: ${volDb} dB (Arraste verticalmente, setas do teclado ou duplo-clique para 0 dB)`}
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
  const [ctxSuspended, setCtxSuspended] = useState<boolean>(() => {
    try {
      return audioEngine.getContext().state === 'suspended';
    } catch {
      return false;
    }
  });
  const [showSoundProperties, setShowSoundProperties] = useState(false);
  const [inputRetryNonce, setInputRetryNonce] = useState(0);
  const fallbackAttemptedRef = useRef<string | null>(null);
  const [trackBpmDraft, setTrackBpmDraft] = useState(track.bpm?.toString() || '');
  const { showConfirm } = useDialog();
  useEscapeKey(() => setShowSoundProperties(false), showSoundProperties);

  useEffect(() => {
    setNameVal(track.name);
  }, [track.name]);

  useEffect(() => {
    setTrackBpmDraft(track.bpm?.toString() || '');
  }, [track.id, track.bpm]);

  useEffect(() => {
    let ctx: AudioContext | null = null;
    try {
      ctx = audioEngine.getContext();
      const syncState = () => setCtxSuspended(ctx?.state === 'suspended');
      syncState();
      ctx.addEventListener('statechange', syncState);
      return () => {
        ctx?.removeEventListener('statechange', syncState);
      };
    } catch {
      return undefined;
    }
  }, []);

  // Enumeração contínua e sob demanda de interfaces de áudio e microfones do sistema
  const refreshDevices = useCallback(async () => {
    if (!navigator?.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput');
      setAudioInputDevices(audioInputs);
    } catch {}
  }, []);

  const realInputDevices = useMemo(() => {
    return audioInputDevices.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  }, [audioInputDevices]);

  const [audioSettingsRevision, setAudioSettingsRevision] = useState(0);

  useEffect(() => {
    const onSettingsChanged = () => setAudioSettingsRevision((n) => n + 1);
    window.addEventListener('sonority:audio-settings-changed', onSettingsChanged);
    return () => window.removeEventListener('sonority:audio-settings-changed', onSettingsChanged);
  }, []);

  const nativeStatusSnapshot = useMemo(() => {
    void audioSettingsRevision;
    return companionService.getCurrentNativeStatus();
  }, [audioSettingsRevision]);

  const effectiveInputDeviceId = useMemo(() => {
    void audioSettingsRevision;
    if (track.inputDeviceId && track.inputDeviceId !== 'default') {
      if (realInputDevices.some((d) => d.deviceId === track.inputDeviceId)) {
        return track.inputDeviceId;
      }
    }
    try {
      const rawGeneral = localStorage.getItem('sonority_audio_settings');
      if (rawGeneral) {
        const parsed = JSON.parse(rawGeneral);
        if (parsed?.inputDeviceId && parsed.inputDeviceId !== 'default') {
          if (realInputDevices.some((d) => d.deviceId === parsed.inputDeviceId)) {
            return parsed.inputDeviceId as string;
          }
        }
      }
      const rawNative = localStorage.getItem('sonority_native_audio_settings');
      const nativeParsed = rawNative ? JSON.parse(rawNative) : null;
      const targetName = String(
        nativeStatusSnapshot?.active_input_device || nativeParsed?.inputDevice || ''
      ).trim().toLowerCase();
      if (targetName && targetName !== 'nenhum') {
        const matched = realInputDevices.find((d) => {
          const lbl = (d.label || '').toLowerCase();
          return lbl.includes(targetName) || targetName.includes(lbl);
        });
        if (matched?.deviceId) return matched.deviceId;
        if (companionService.isNativeRunning()) return 'native-active';
      }
    } catch {}
    const studio = realInputDevices.find(isStudioAudioInterface);
    if (studio?.deviceId) return studio.deviceId;
    return realInputDevices[0]?.deviceId || 'default';
  }, [track.inputDeviceId, realInputDevices, audioSettingsRevision, nativeStatusSnapshot]);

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

  // Medidor VU em tempo real para faixas de Instrumento Virtual (VSTi / SoundFont)
  useEffect(() => {
    const hasInstrument = track.trackRole === 'instrument' || Boolean(track.instrumentPlugin?.enabled);
    if (!hasInstrument) return;

    let cancelled = false;
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const peaks = await companionService.getTrackInstrumentPeaks();
        if (cancelled) return;
        const p = peaks[track.id] || 0;
        audioEngine.setTrackLivePeak(track.id, p);
      } finally {
        inFlight = false;
      }
    }, 75);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      audioEngine.setTrackLivePeak(track.id, 0);
    };
  }, [track.id, track.trackRole, track.instrumentPlugin?.enabled]);

  // Monitoramento de microfone/interface física apenas quando a faixa não for FX Bus e estiver armada (REC) ou com Monitor ativo
  useEffect(() => {
    const isListening =
      track.trackRole !== 'fx-bus' &&
      track.trackRole !== 'instrument' &&
      Boolean(track.isArmed || track.isMonitoring);

    if (!isListening) {
      audioEngine.setTrackInputMonitor(track.id, null);
      audioEngine.setTrackLivePeak(track.id, 0);
      return;
    }

    const nativeRunning = companionService.isNativeRunning();
    if (!nativeRunning && !navigator?.mediaDevices) {
      setMicPermission('not_found');
      return;
    }

    let channelNode: GainNode | null = null;
    let micAnalyser: AnalyserNode | null = null;
    let silentGainNode: GainNode | null = null;
    let monitorGainNode: GainNode | null = null;
    let rafId: number | null = null;
    let diagTimer: number | null = null;
    let isCancelled = false;
    let nativePeak = 0;
    companionService.setNativeInputChannel(track.inputChannel);
    const unsubNative = companionService.onNativeWsMessage((msg) => {
      if (isCancelled) return;
      if (msg.type === 'meter' || msg.type === 'status') {
        let db = typeof msg.input_peak_db === 'number' ? msg.input_peak_db : -96;
        if (Array.isArray(msg.channel_peaks) && msg.channel_peaks.length > 0) {
          if (typeof track.inputChannel === 'number') {
            db = typeof msg.channel_peaks[track.inputChannel] === 'number'
              ? msg.channel_peaks[track.inputChannel]
              : db;
          } else {
            db = Math.max(msg.channel_peaks[0] ?? -96, msg.channel_peaks[1] ?? -96);
          }
        }
        nativePeak = db > -75 ? Math.min(1, Math.pow(10, db / 20)) : 0;
        if (msg.is_running || db > -95) {
          audioEngine.setTrackLivePeak(track.id, nativePeak);
        }
      }
    });

    if (nativeRunning) {
      setMicPermission('granted');
      return () => {
        isCancelled = true;
        unsubNative();
        audioEngine.setTrackInputMonitor(track.id, null);
        audioEngine.setTrackLivePeak(track.id, 0);
      };
    }

    const connectMicStream = async () => {
      try {
        let hwInput: { node: GainNode; stream: MediaStream; channelCount: number; label: string } | null = null;
        try {
          hwInput = await audioEngine.getHardwareInputNode(
            effectiveInputDeviceId === 'default' ? undefined : effectiveInputDeviceId,
            track.inputChannel
          );
        } catch (err: any) {
          console.warn('[TrackHeader] Erro ao obter entrada de áudio da interface:', err);
          if (err?.name === 'NotFoundError' || err?.message?.toLowerCase().includes('not found')) {
            setMicPermission('not_found');
          } else {
            setMicPermission('denied');
          }
          return;
        }

        if (isCancelled || !hwInput) {
          return;
        }

        channelNode = hwInput.node;
        setMicPermission('granted');

        try {
          const ctx = audioEngine.getContext();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          setCtxSuspended(ctx.state === 'suspended');
          console.info(`[TrackHeader] Entrada conectada: ${hwInput.label} (${hwInput.channelCount}ch) | ctx: ${ctx.state}`);

          micAnalyser = ctx.createAnalyser();
          micAnalyser.fftSize = 256;
          micAnalyser.smoothingTimeConstant = 0.2;
          channelNode.connect(micAnalyser);

          // Monitoramento de Retorno ao Vivo nos fones / saída (Input Monitoring)
          // Quando o Companion ASIO está ativo, o retorno de ultra-baixa latência é feito pelo ASIO (evita dobra/atraso com WebAudio)
          if (track.isMonitoring && !companionService.isNativeRunning()) {
            const monitorGain = ctx.createGain();
            const trackVol = typeof track.volume === 'number' && !isNaN(track.volume) ? track.volume : 1.0;
            monitorGain.gain.value = track.isMuted ? 0 : trackVol;
            channelNode.connect(monitorGain);
            monitorGain.connect(ctx.destination);
            monitorGainNode = monitorGain;
          }

          // Conecta o analisador a um nó de ganho virtualmente inaudível (-100 dB) no destino
          // (evita que o Chromium pode o grafo de áudio quando gain === 0)
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0.00001;
          micAnalyser.connect(silentGain);
          silentGain.connect(ctx.destination);
          silentGainNode = silentGain;

          // Análise de Pico Float32 contínua a 60fps com cancelamento de offset DC e corte de ruído de fundo
          const floatBuf = new Float32Array(micAnalyser.frequencyBinCount);
          let diagLogged = false;
          diagTimer = window.setTimeout(() => {
            if (isCancelled || !micAnalyser || diagLogged) return;
            diagLogged = true;
            const probe = new Float32Array(micAnalyser.frequencyBinCount);
            micAnalyser.getFloatTimeDomainData(probe);
            let maxAbs = 0;
            for (let i = 0; i < probe.length; i++) {
              const v = Math.abs(probe[i]);
              if (v > maxAbs) maxAbs = v;
            }
            const tr = hwInput?.stream?.getAudioTracks?.()[0];
            const trSettings = tr?.getSettings?.();
              const nativeSt = companionService.getCurrentNativeStatus();
              console.info(
                '[TrackHeader] Diagnóstico 1s após conectar: ' +
                  JSON.stringify({
                    track: track.name,
                    device: hwInput?.label,
                    channelCount: hwInput?.channelCount,
                    selectedChannel: track.inputChannel ?? 'stereo',
                    rawPeak: Number(maxAbs.toFixed(6)),
                    nativePeak: Number(nativePeak.toFixed(6)),
                    asioRunning: Boolean(nativeSt?.is_running),
                    asioDevice: nativeSt?.active_input_device || 'Inativo',
                    ctxState: ctx.state,
                    ctxTime: Number(ctx.currentTime.toFixed(3)),
                    ctxSampleRate: ctx.sampleRate,
                    streamSampleRate: trSettings?.sampleRate,
                    trackReadyState: tr?.readyState,
                    trackEnabled: tr?.enabled,
                    trackMuted: tr?.muted,
                  })
              );
              const devKey = effectiveInputDeviceId || 'default';
              const chUnavailableInWdm =
                typeof track.inputChannel === 'number' &&
                hwInput &&
                track.inputChannel >= hwInput.channelCount;
              if (
                maxAbs === 0 &&
                nativePeak === 0 &&
                !chUnavailableInWdm &&
                !companionService.isNativeRunning() &&
                fallbackAttemptedRef.current !== devKey
              ) {
                fallbackAttemptedRef.current = devKey;
                console.warn('[TrackHeader] rawPeak=0 detectado; tentando reabrir com resampler padrão do navegador...');
                audioEngine
                  .retryInputWithStandardConstraints(
                    effectiveInputDeviceId === 'default' ? undefined : effectiveInputDeviceId
                  )
                  .then(() => {
                    if (!isCancelled) setInputRetryNonce((n) => n + 1);
                  })
                  .catch(() => {});
              }
          }, 1000);
          const updateTrackPeak = () => {
            if (isCancelled || !micAnalyser) return;
            micAnalyser.getFloatTimeDomainData(floatBuf);
            let sum = 0;
            const len = floatBuf.length;
            for (let i = 0; i < len; i++) {
              sum += floatBuf[i];
            }
            const dcOffset = sum / len;

            let peak = 0;
            for (let i = 0; i < len; i++) {
              const val = Math.abs(floatBuf[i] - dcOffset);
              if (val > peak) peak = val;
            }

            // Limiar suave de silêncio (-60 dBFS ≈ 0.001):
            // Em repouso total sem tocar nada, o pico cai para 0 estrito, mas notas suaves são capturadas
            const cleanPeak = peak > 0.001 ? peak : 0;
            audioEngine.setTrackLivePeak(track.id, Math.max(cleanPeak, nativePeak));
            rafId = requestAnimationFrame(updateTrackPeak);
          };
          rafId = requestAnimationFrame(updateTrackPeak);

          audioEngine.setTrackInputMonitor(track.id, micAnalyser);
        } catch (err) {
          console.warn('[TrackHeader] Erro ao conectar micAnalyser:', err);
        }

        // Re-enumera agora que a permissão foi garantida (no Windows e macOS os nomes só aparecem aqui)
        try {
          const devs = await navigator.mediaDevices.enumerateDevices();
          if (!isCancelled && devs) {
            setAudioInputDevices(devs.filter((d) => d.kind === 'audioinput'));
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
      unsubNative();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (diagTimer !== null) {
        window.clearTimeout(diagTimer);
      }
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
      if (channelNode) {
        audioEngine.disconnectHardwareNode(channelNode);
      }
    };
  }, [
    track.id,
    track.isArmed,
    track.isMonitoring,
    isSelected,
    track.isMuted,
    track.volume,
    effectiveInputDeviceId,
    track.inputChannel,
    inputRetryNonce,
    audioSettingsRevision,
  ]);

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
      onPointerDown={() => {
        audioEngine.resumeContext().catch(() => {});
      }}
      onClick={(e) => {
        audioEngine.resumeContext().catch(() => {});
        onSelect(e);
      }}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e, track);
        }
      }}
      className="w-full h-full flex-shrink-0 flex transition-all duration-75 select-none overflow-hidden"
      style={{
        borderLeft: `3px solid ${isSelected ? '#818cf8' : (track.isArmed ? '#dc2626' : track.color)}`,
        borderBottom: '1px solid #1c1d24',
        background: isDragging
          ? 'rgba(20,21,26,0.5)'
          : isSelected
            ? track.isArmed ? '#381b22' : '#262d42'
            : track.isArmed ? '#241618' : '#14151a',
        boxShadow: isSelected
          ? 'inset 0 0 0 1px rgba(129, 140, 248, 0.65), inset 0 0 14px rgba(99, 102, 241, 0.14)'
          : undefined,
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
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (onPointerReorderStart) onPointerReorderStart(e, track.id);
          }}
          className="px-0.5 py-1 rounded cursor-grab active:cursor-grabbing text-zinc-400 hover:text-white hover:bg-white/10 transition-colors touch-none"
          title="Arraste para reordenar"
        >
          <GripVertical className="w-3 h-3" />
        </div>
      </div>

      {/* ══ MIDDLE SECTION: REAPER-STYLE MINIMALIST CONTROLS ══ */}
      <div className="flex-1 flex flex-col justify-center min-w-0 px-1.5 py-1 h-full overflow-hidden relative z-20 pointer-events-auto" style={{ gap: 3 }}>

        {/* ROW 1: White inset box (Record Arm ◎, Track Icon, Track Name) + Volume Knob + Pan Knob + M/S + FX/Power */}
        <div className="flex items-center gap-1 flex-shrink-0 min-w-0 relative z-30">

          {/* Light-colored Inset Box */}
          <div
            className="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm shadow-inner"
            style={{
              background: '#e9ebed',
              border: '1px solid #9aa0a6',
              height: 24,
            }}
          >
            {/* Record Arm Button ◎ (omitido em Canais de Efeitos FX Bus) */}
            {track.trackRole !== 'fx-bus' && (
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
            )}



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

          {/* Mute, Solo e FX|Power na linha 1 (omitidos no Canal de Efeitos FX Bus) */}
          {track.trackRole !== 'fx-bus' && (
            <>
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
            </>
          )}
        </div>

        {/* ROW 2: Seletor de FX embaixo do nome (para FX Bus) ou Input Selector + Monitor */}
        <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0 relative z-30 pointer-events-auto" style={{ height: 18 }}>
          {track.trackRole === 'fx-bus' ? (
            <div
              className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
              style={{
                height: 18,
                background: '#252730',
                border: '1px solid #363944',
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPlugins(track);
                }}
                title="Abrir e selecionar efeitos do canal FX Bus"
                className="flex-1 h-full px-2 text-[8.5px] font-black cursor-pointer transition-colors hover:bg-zinc-700 flex items-center justify-between"
                style={{
                  color: hasActivePlugins ? '#4ade80' : '#8c909c',
                  borderRight: '1px solid #363944',
                }}
              >
                <span>FX · Selecionar Efeitos</span>
                <ChevronDown className="w-2.5 h-2.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={togglePluginsBypass}
                title={hasActivePlugins ? 'Bypass FX (Desativar efeitos)' : 'Ativar FX'}
                className="px-2 h-full cursor-pointer transition-colors hover:bg-zinc-700 flex items-center justify-center"
                style={{
                  color: hasActivePlugins ? '#22c55e' : '#4b505c',
                }}
              >
                <Power className="w-2.5 h-2.5 stroke-[2.5]" />
              </button>
            </div>
          ) : track.trackRole === 'instrument' ? (
            <div
              className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
              style={{
                height: 18,
                background: '#1e1f2b',
                border: '1px solid #3b3f5c',
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPlugins(track);
                }}
                title="Abrir e selecionar Instrumento Virtual (VST3 / VST2 / SF2)"
                className="flex-1 min-w-0 h-full px-2 text-[8.5px] font-black cursor-pointer transition-colors hover:bg-indigo-950/60 flex items-center justify-between gap-1"
                style={{
                  color: track.instrumentPlugin?.enabled ? '#a5b4fc' : '#8c909c',
                  borderRight: '1px solid #3b3f5c',
                }}
              >
                <span className="truncate">
                  {track.instrumentPlugin?.name
                    ? `🎹 ${track.instrumentPlugin.name}`
                    : '🎹 Selecionar Instrumento'}
                </span>
                <ChevronDown className="w-2.5 h-2.5 opacity-75 shrink-0" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!track.instrumentPlugin) {
                    onOpenPlugins(track);
                    return;
                  }
                  const nextEnabled = !track.instrumentPlugin.enabled;
                  onUpdateTrack({
                    ...track,
                    instrumentPlugin: { ...track.instrumentPlugin, enabled: nextEnabled },
                  });
                  companionService.setTrackInstrumentMix(
                    track.id,
                    track.volume,
                    track.pan,
                    track.isMuted,
                    nextEnabled
                  );
                }}
                title={
                  track.instrumentPlugin
                    ? track.instrumentPlugin.enabled
                      ? 'Desativar Instrumento (Bypass)'
                      : 'Ativar Instrumento'
                    : 'Abrir seletor de Instrumento'
                }
                className="px-2 h-full cursor-pointer transition-colors hover:bg-indigo-950/60 flex items-center justify-center"
                style={{
                  color: track.instrumentPlugin?.enabled ? '#818cf8' : '#4b505c',
                }}
              >
                <Power className="w-2.5 h-2.5 stroke-[2.5]" />
              </button>
            </div>
          ) : (
            <div className="flex-1 min-w-0 flex items-center gap-1">
              <div
                className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
                style={{
                  height: 18,
                  background: '#1c1d24',
                  border: '1px solid #2a2c36',
                }}
              >
                {/* Badge IN com status de monitoramento ativo */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    audioEngine.resumeContext();
                  }}
                  className="px-1.5 h-full flex items-center justify-center gap-1 border-r border-[#2a2c36] select-none flex-shrink-0 cursor-pointer"
                  style={{
                    background: '#16171d',
                    color:
                      micPermission === 'denied' || micPermission === 'not_found'
                        ? '#f87171'
                        : ctxSuspended
                          ? '#fbbf24'
                          : track.isArmed
                            ? '#4ade80'
                            : '#8c909c',
                  }}
                  title={
                    micPermission === 'denied'
                      ? 'Permissão de áudio/microfone negada pelo navegador ou dispositivo ocupado'
                      : micPermission === 'not_found'
                        ? 'Interface de áudio não encontrada'
                        : ctxSuspended
                          ? 'Clique para ativar o motor de áudio do navegador'
                          : track.isArmed
                            ? 'Canal Armado e Monitorando Áudio'
                            : 'Entrada de Áudio'
                  }
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      micPermission === 'denied' || micPermission === 'not_found'
                        ? 'bg-rose-500 shadow-[0_0_5px_#f43f5e]'
                        : ctxSuspended
                          ? 'bg-amber-400 shadow-[0_0_5px_#fbbf24] animate-pulse'
                          : track.isArmed
                            ? 'bg-emerald-400 shadow-[0_0_5px_#4ade80] animate-pulse'
                            : 'bg-zinc-600'
                    }`}
                  />
                  <span className="text-[7.5px] font-mono font-black">
                    {micPermission === 'denied'
                      ? 'NEGADO'
                      : micPermission === 'not_found'
                        ? 'OFF'
                        : ctxSuspended
                          ? 'ATIVAR'
                          : 'IN'}
                  </span>
                </button>

                {/* Seletor Unificado de Hardware + Canal de Entrada (Mono / Estéreo) */}
                <div className="relative flex-1 min-w-0 h-full flex items-center">
                  <select
                    value={`${effectiveInputDeviceId}:${track.inputChannel !== undefined ? track.inputChannel : 'stereo'}`}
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
                        inputDeviceId: devId,
                        inputChannel: chStr === 'stereo' ? undefined : Number(chStr),
                        isArmed: true,
                      });
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full h-full bg-transparent text-[8px] font-semibold text-zinc-300 outline-none cursor-pointer pl-1.5 pr-4 truncate appearance-none hover:text-white transition-colors"
                    title="Selecionar Interface de Áudio e Canal de Entrada Físico"
                  >
                    {effectiveInputDeviceId === 'native-active' && nativeStatusSnapshot?.active_input_device && (
                      <optgroup
                        label={`🎛️ ${nativeStatusSnapshot.active_input_device} (${nativeStatusSnapshot.active_host || 'ASIO'})`}
                        className="bg-zinc-900 text-zinc-400 font-bold"
                      >
                        <option value="native-active:0" className="bg-zinc-800 text-white font-normal">
                          {nativeStatusSnapshot.active_input_device} — In 1 (Mono / Inst 1 / L)
                        </option>
                        <option value="native-active:1" className="bg-zinc-800 text-white font-normal">
                          {nativeStatusSnapshot.active_input_device} — In 2 (Mono / Inst 2 / R)
                        </option>
                        <option value="native-active:2" className="bg-zinc-800 text-white font-normal">
                          {nativeStatusSnapshot.active_input_device} — In 3 (Mono / Inst 3)
                        </option>
                        <option value="native-active:3" className="bg-zinc-800 text-white font-normal">
                          {nativeStatusSnapshot.active_input_device} — In 4 (Mono / Inst 4)
                        </option>
                        <option value="native-active:stereo" className="bg-zinc-800 text-white font-normal">
                          {nativeStatusSnapshot.active_input_device} — Estéreo (In 1/2)
                        </option>
                      </optgroup>
                    )}
                    {/* Dispositivos físicos reais: placas de estúdio (Behringer, etc.) no topo */}
                    {[...realInputDevices]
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
                              {name} — In 1 (Mono / Inst 1 / L)
                            </option>
                            <option value={`${device.deviceId}:1`} className="bg-zinc-800 text-white font-normal">
                              {name} — In 2 (Mono / Inst 2 / R)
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

              {/* Botão de Retorno ao Vivo nos Fones (Input Monitor) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  audioEngine.resumeContext().catch(() => {});
                  onUpdateTrack({ ...track, isMonitoring: !track.isMonitoring });
                }}
                title={
                  track.isMonitoring
                    ? 'Retorno ao Vivo ATIVO nos fones — Clique para silenciar o retorno e evitar microfonia'
                    : 'Ativar Retorno ao Vivo nos Fones (Recomendado usar fones de ouvido para evitar microfonia nas caixas de som)'
                }
                className="flex items-center justify-center rounded-xs cursor-pointer transition-all flex-shrink-0 hover:bg-zinc-700"
                style={{
                  width: 18,
                  height: 18,
                  background: track.isMonitoring ? '#059669' : '#1c1d24',
                  border: `1px solid ${track.isMonitoring ? '#10b981' : '#2a2c36'}`,
                  boxShadow: track.isMonitoring ? '0 0 6px rgba(16,185,129,0.7)' : 'none',
                }}
              >
                <Volume2 className={`w-2.5 h-2.5 ${track.isMonitoring ? 'text-white' : 'text-zinc-400'}`} />
              </button>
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

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AudioTrack, INSTRUMENT_PRESETS, InstrumentType } from '../../types/daw';
import { Sliders, Mic, Trash2, Disc, MoreVertical, ChevronDown, GripVertical, Layers } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';
import { audioEngine } from '../../services/audioEngine';
import { VI_PRESETS, convertUserInstrumentToPreset } from '../../services/virtualInstrumentEngine';
import { userInstrumentsService } from '../../services/userInstrumentsService';
import { UserInstrumentRecord, isPluginInstrument } from '../../types/companion';
import { TrackVUMeter } from './TrackVUMeter';

interface TrackHeaderProps {
  track: AudioTrack;
  onUpdateTrack: (updated: AudioTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onOpenVI?: (track: AudioTrack) => void;
  onContextMenu?: (e: React.MouseEvent, track: AudioTrack) => void;
  isSelected: boolean;
  onSelect: (e: React.MouseEvent) => void;
  isDragging?: boolean;
  onDragStart?: (e: React.DragEvent, trackId: string) => void;
  height?: number;
  /** Pass `isPlaying || isRecording` — gates the analyser polling loop. */
  isActive?: boolean;
  takesCount?: number;
  isTakesExpanded?: boolean;
  onToggleTakes?: () => void;
}

export const TrackHeader: React.FC<TrackHeaderProps> = ({
  track,
  onUpdateTrack,
  onDeleteTrack,
  onOpenPlugins,
  onOpenVI,
  onContextMenu,
  isSelected,
  onSelect,
  isDragging,
  onDragStart,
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
  const [userInstruments, setUserInstruments] = useState<UserInstrumentRecord[]>([]);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerBtnRef = useRef<HTMLButtonElement>(null);
  const { showConfirm } = useDialog();

  useEffect(() => {
    userInstrumentsService.getUserInstruments().then(setUserInstruments);
    const unsub = userInstrumentsService.onInstrumentsChanged(setUserInstruments);
    return unsub;
  }, []);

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
    setShowInstrumentPicker(p => !p);
  }, []);

  // ── Input Monitoring em tempo real quando a faixa estiver armada ──
  useEffect(() => {
    if (!track.isArmed) {
      audioEngine.setTrackInputMonitor(track.id, null);
      return;
    }

    if (!navigator?.mediaDevices) {
      setMicPermission('not_found');
      return;
    }

    let activeStream: MediaStream | null = null;
    let micSource: MediaStreamAudioSourceNode | null = null;
    let micAnalyser: AnalyserNode | null = null;
    let isCancelled = false;

    // 1. Enumerar dispositivos de entrada
    navigator.mediaDevices.enumerateDevices?.()
      .then((devices) => {
        if (isCancelled) return;
        const audioInputs = devices.filter(d => d.kind === 'audioinput');
        if (audioInputs.length === 0) {
          setMicPermission('not_found');
          setAudioInputDevices([]);
          return;
        }

        // 2. Conectar stream de interface/microfone para monitoramento visual em tempo real (VU meter)
        const audioConstraints: MediaTrackConstraints = {
          deviceId: track.inputDeviceId && track.inputDeviceId !== 'virtual'
            ? { exact: track.inputDeviceId }
            : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 4 },
          sampleRate: { ideal: 48000 },
        };

        return navigator.mediaDevices.getUserMedia({ audio: audioConstraints })
          .then((stream) => {
            if (isCancelled) {
              stream.getTracks().forEach(t => t.stop());
              return;
            }
            activeStream = stream;
            setMicPermission('granted');

            // Criar nó analisador dedicado de entrada de baixa latência
            try {
              const ctx = audioEngine.getContext();
              micSource = ctx.createMediaStreamSource(stream);
              micAnalyser = ctx.createAnalyser();
              micAnalyser.fftSize = 256;
              micAnalyser.smoothingTimeConstant = 0.3;

              if (typeof track.inputChannel === 'number' && track.inputChannel >= 0) {
                const splitter = ctx.createChannelSplitter(4);
                micSource.connect(splitter);
                const selCh = Math.min(track.inputChannel, 3);
                splitter.connect(micAnalyser, selCh, 0);
              } else {
                micSource.connect(micAnalyser);
              }

              // Registra analisador de entrada no audioEngine para alimentação do VU meter sem latência
              audioEngine.setTrackInputMonitor(track.id, micAnalyser);
            } catch (err) {
              console.warn('[TrackHeader] Erro ao conectar micAnalyser:', err);
            }

            return navigator.mediaDevices.enumerateDevices();
          })
          .then((devs) => {
            if (!isCancelled && devs) {
              setAudioInputDevices(devs.filter(d => d.kind === 'audioinput'));
            }
          });
      })
      .catch((err: any) => {
        if (isCancelled) return;
        if (err?.name === 'NotFoundError' || err?.message?.toLowerCase().includes('not found')) {
          setMicPermission('not_found');
        } else {
          setMicPermission('denied');
        }
        setAudioInputDevices([]);
      });

    return () => {
      isCancelled = true;
      audioEngine.setTrackInputMonitor(track.id, null);
      if (micSource) {
        try { micSource.disconnect(); } catch {}
      }
      if (activeStream) {
        try {
          activeStream.getTracks().forEach(t => t.stop());
        } catch {}
      }
    };
  }, [track.id, track.isArmed, track.inputDeviceId, track.inputChannel]);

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
    if (nameVal.trim() && nameVal !== track.name)
      onUpdateTrack({ ...track, name: nameVal.trim() });
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    showConfirm('Excluir Faixa',
      `Remover a faixa "${track.name}"? Blocos e efeitos serão apagados.`,
      () => onDeleteTrack(track.id));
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
  const panLabel = track.pan === 0 ? 'C'
    : track.pan < 0 ? `L${Math.abs(Math.round(track.pan * 100))}`
    : `R${Math.round(track.pan * 100)}`;
  const volPct = Math.round(track.volume * 100);
  const volDb = track.isMuted
    ? '-inf'
    : (20 * Math.log10(track.volume || 0.0001)).toFixed(1);

  return (
    <div
      onClick={(e) => onSelect(e)}
      onContextMenu={(e) => { if (onContextMenu) { e.preventDefault(); onContextMenu(e, track); } }}
      className={`w-full h-full flex-shrink-0 border-b flex transition-all duration-150 select-none overflow-hidden ${
        isDragging ? 'opacity-40' :
        isSelected
          ? track.isArmed
            ? 'bg-zinc-900 border-l-4 border-l-red-500 ring-1 ring-red-500/70 shadow-lg shadow-red-950/40 z-10'
            : 'bg-zinc-900 border-l-4 border-l-indigo-400 ring-1 ring-indigo-500/50 shadow-md z-10'
          : 'bg-zinc-950/80 hover:bg-zinc-900/60 border-b-zinc-800/80 opacity-90 hover:opacity-100'
      }`}
      style={{
        borderLeftColor: isSelected && track.isArmed ? '#ef4444' : track.color,
        background: isSelected
          ? track.isArmed
            ? 'linear-gradient(90deg, rgba(239,68,68,0.22) 0%, rgba(24,24,27,0.98) 100%)'
            : `linear-gradient(90deg, ${track.color}25 0%, rgba(24,24,27,0.96) 100%)`
          : undefined,
        height: height ? `${height}px` : '100%',
      }}
    >
      {/* ══ LEFT COLUMN: drag handle + M/S/REC stacked ══ */}
      <div className="flex flex-col items-center justify-between py-1.5 px-1 gap-0.5 border-r border-zinc-800/70 bg-zinc-950/60 flex-shrink-0">
        {/* Dedicated Drag handle */}
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            if (onDragStart) onDragStart(e, track.id);
          }}
          className="p-1 rounded cursor-grab active:cursor-grabbing hover:bg-zinc-800 text-zinc-500 hover:text-zinc-200 transition-colors"
          title="Arraste para mover e reordenar a faixa"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </div>

        {/* M / S / REC stacked */}
        <div className="flex flex-col items-center gap-0.5 flex-1 justify-center">
          <button
            onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isMuted: !track.isMuted }); }}
            className={`w-7 text-center py-px rounded text-[8px] font-black border transition-all ${
              track.isMuted ? 'bg-rose-600 text-white border-rose-500' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
            }`}
            title="Mute"
          >M</button>
          <button
            onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isSoloed: !track.isSoloed }); }}
            className={`w-7 text-center py-px rounded text-[8px] font-black border transition-all ${
              track.isSoloed ? 'bg-amber-400 text-zinc-950 border-amber-300' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
            }`}
            title="Solo"
          >S</button>
          <button
            onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isArmed: !track.isArmed }); }}
            className={`w-7 flex items-center justify-center gap-px py-px rounded text-[8px] font-black border transition-all ${
              track.isArmed ? 'bg-red-600 text-white border-red-400 animate-pulse' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
            }`}
            title="Armar para Gravação"
          >
            <Mic className="w-2 h-2" />R
          </button>
        </div>

        {/* FX button */}
        <button
          onClick={(e) => { e.stopPropagation(); onOpenPlugins(track); }}
          className="w-7 text-center py-px rounded text-[8px] font-black bg-zinc-800 text-emerald-400 hover:bg-emerald-600 hover:text-white border border-zinc-700/60 transition-all shadow-xs"
          title="Plugins FX"
        >FX</button>
      </div>


      {/* ══ REAL-TIME VU METER — Vertical column (60fps canvas, zero re-renders) ══ */}
      <div
        className="flex items-center justify-center py-2 px-0.5 bg-zinc-950/70 border-r border-zinc-800/70 flex-shrink-0"
        title="VU Meter pós-fader em tempo real"
      >
        <TrackVUMeter
          trackId={track.id}
          isMuted={track.isMuted}
          isActive={isActive || Boolean(track.isArmed)}
        />
      </div>


      {/* ══ RIGHT SECTION: name + enlarged vol/pan + docked instrument ══ */}
      <div className="flex-1 flex flex-col justify-between min-w-0 px-2 py-1.5 h-full overflow-hidden">

        {/* Track name row + menu/delete */}
        <div className="flex items-center gap-1 min-w-0">
          <Disc className="w-3 h-3 flex-shrink-0" style={{ color: track.color }} />
          <div className="flex-1 min-w-0">
            {isEditingName ? (
              <input
                type="text" value={nameVal}
                onChange={(e) => setNameVal(e.target.value)}
                onBlur={handleNameBlur}
                onKeyDown={(e) => e.key === 'Enter' && handleNameBlur()}
                autoFocus
                className="bg-neutral-950 text-[11px] font-bold text-white px-1 py-px rounded border border-indigo-500 outline-none w-full"
              />
            ) : (
              <div className="flex items-center gap-1.5 overflow-hidden">
                <span
                  onDoubleClick={() => setIsEditingName(true)}
                  className="block text-[11px] font-bold text-neutral-200 truncate cursor-pointer hover:text-white leading-tight"
                  title="Duplo clique para renomear"
                >{track.name}</span>
                {isSelected && track.isArmed && (
                  <span className="px-1 py-0.2 rounded text-[7.5px] font-black tracking-wider uppercase flex-shrink-0 bg-red-600/40 text-red-200 border border-red-500/80 animate-pulse">
                    ● REC
                  </span>
                )}
              </div>
            )}
          </div>
          {takesCount && takesCount > 0 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleTakes?.();
              }}
              className={`px-1.5 py-0.5 rounded text-[8px] font-mono border transition-all flex items-center gap-1 cursor-pointer flex-shrink-0 ${
                isTakesExpanded
                  ? 'bg-zinc-800 text-zinc-200 border-zinc-700 shadow-sm'
                  : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
              title={isTakesExpanded ? 'Ocultar raias de takes secundárias' : 'Exibir raias de takes secundárias'}
            >
              <Layers className="w-2.5 h-2.5" />
              <span>Takes ({takesCount})</span>
            </button>
          ) : null}
          <button onClick={(e) => { e.stopPropagation(); if (onContextMenu) onContextMenu(e, track); }}
            className="p-0.5 rounded text-neutral-500 hover:text-white hover:bg-neutral-800 transition-colors" title="Ferramentas">
            <MoreVertical className="w-3 h-3" />
          </button>
          <button onClick={handleDeleteClick}
            className="p-0.5 rounded text-neutral-500 hover:text-rose-400 hover:bg-neutral-800 transition-colors" title="Excluir">
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Sliders Area (Volume & Pan enlarged) */}
        <div
          className="flex flex-col gap-1 py-0.5"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* VOL slider + inline VU Meter */}
          <div className="flex items-center gap-1.5">
            <span
              className="text-[9px] font-black text-zinc-400 w-6 flex-shrink-0 tracking-wide cursor-pointer hover:text-white"
              title="Clique duplo para 0dB (100%)"
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}
            >
              VOL
            </span>
            <div
              className="relative flex-1 h-3.5 bg-zinc-800 rounded border border-zinc-700/60 overflow-hidden cursor-pointer shadow-inner"
              title={`Volume: ${volPct}% (Clique duplo para 0dB / 100%)`}
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}
            >
              <div
                className="absolute left-0 top-0 h-full rounded-sm pointer-events-none transition-all"
                style={{
                  width: `${Math.min(100, (track.volume / 1.5) * 100)}%`,
                  background: track.isMuted
                    ? '#52525b'
                    : track.volume > 1.1
                    ? 'linear-gradient(to right,#06b6d4,#f59e0b)'
                    : `linear-gradient(to right,${track.color}aa,${track.color})`,
                }}
              />
              {/* 0dB marker at 66.6% */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white/60 pointer-events-none shadow-sm"
                style={{ left: '66.66%' }}
                title="0dB (Ganho Unitário)"
              />
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.01"
                value={track.volume}
                draggable={false}
                onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                title={`Volume: ${volPct}% (Clique duplo para 0dB / 100%)`}
                onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}
              />
            </div>
            {/* ── Inline Post-Fader VU Meter (60fps canvas, zero React re-renders) ── */}
            <TrackVUMeter
              trackId={track.id}
              isMuted={track.isMuted}
              isActive={isActive || Boolean(track.isArmed)}
              height={14}
            />
            <span
              className="text-[10.5px] font-mono text-zinc-200 w-12 text-right flex-shrink-0 tabular-nums font-bold cursor-pointer hover:text-white"
              title={`Volume: ${volDb === '-inf' ? '-inf' : `${volDb} dB`} (${volPct}%) - Duplo clique para 0dB`}
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}
            >
              {volDb === '-inf' ? '-inf' : `${volDb}dB`}
            </span>
          </div>

          {/* PAN slider */}
          <div className="flex items-center gap-1.5">
            <span
              className="text-[9px] font-black text-zinc-400 w-6 flex-shrink-0 tracking-wide cursor-pointer hover:text-white"
              title="Clique duplo para Centro"
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
            >
              PAN
            </span>
            <div
              className="relative flex-1 h-3.5 bg-zinc-800 rounded border border-zinc-700/60 overflow-hidden cursor-pointer shadow-inner"
              title={`Pan: ${panLabel} (Clique duplo para Centro)`}
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
            >
              <div className="absolute top-0 bottom-0 w-0.5 bg-white/50 pointer-events-none" style={{ left: '50%' }} />
              <div
                className="absolute top-0 h-full pointer-events-none rounded-sm transition-all"
                style={{
                  left: track.pan < 0 ? `${(0.5 + track.pan / 2) * 100}%` : '50%',
                  width: `${Math.abs(track.pan) / 2 * 100}%`,
                  background: 'rgba(6,182,212,0.85)',
                }}
              />
              <input
                type="range"
                min="-1"
                max="1"
                step="0.05"
                value={track.pan}
                draggable={false}
                onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                title={`Pan: ${panLabel} (Clique duplo para Centro)`}
                onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
              />
            </div>
            <span
              className="text-[10.5px] font-mono text-cyan-400 w-12 text-right flex-shrink-0 font-bold cursor-pointer hover:text-white"
              title="Clique duplo para Centro"
              onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
            >
              {panLabel}
            </span>
          </div>
        </div>

        {/* Instrument selector OR audio device (docked at the bottom) */}
        <div className="mt-auto" onClick={(e) => e.stopPropagation()}>
          {!track.viPresetId && !track.instrument ? (
            // Faixa de ÁUDIO PURO
            track.isArmed ? (
              <div className="flex gap-1 items-center">
                <select
                  value={track.inputDeviceId || ''}
                  onChange={(e) => onUpdateTrack({ ...track, inputDeviceId: e.target.value || undefined })}
                  className="flex-1 min-w-0 bg-zinc-900 border border-red-500/60 text-[9px] text-zinc-200 rounded px-1 py-0.5 outline-none cursor-pointer truncate"
                  title="Dispositivo de Entrada (ex: Behringer UMC404HD)"
                >
                  <option value="">🎙 Entrada padrão</option>
                  {audioInputDevices.map(d => (
                    <option key={d.deviceId} value={d.deviceId}>
                      🎙 {d.label || `Mic ${d.deviceId.slice(0, 8)}`}
                    </option>
                  ))}
                  <option value="virtual">⚡ Entrada Virtual (Teste)</option>
                  {micPermission === 'not_found' && (
                    <option disabled>ℹ Nenhum microfone detectado</option>
                  )}
                  {micPermission === 'denied' && (
                    <option disabled>⚠ Permissão negada</option>
                  )}
                </select>

                {/* Seletor de canal físico da interface (Input 1, 2, 3 ou 4) */}
                <select
                  value={track.inputChannel !== undefined ? String(track.inputChannel) : ''}
                  onChange={(e) => onUpdateTrack({
                    ...track,
                    inputChannel: e.target.value === '' ? undefined : Number(e.target.value)
                  })}
                  className="w-14 bg-zinc-900 border border-zinc-800 text-[9px] font-mono text-zinc-300 rounded px-1 py-0.5 outline-none cursor-pointer shrink-0"
                  title="Canal Físico da Interface (Input 1, 2, 3 ou 4)"
                >
                  <option value="">Estéreo</option>
                  <option value="0">In 1</option>
                  <option value="1">In 2</option>
                  <option value="2">In 3</option>
                  <option value="3">In 4</option>
                </select>
              </div>
            ) : (
              // Áudio desarmado: indicador limpo de canal de áudio
              <div className="flex items-center justify-between text-[9px] text-zinc-500 font-medium px-1 py-0.5 border border-zinc-800/40 rounded bg-zinc-900/40 select-none">
                <span className="flex items-center gap-1 text-zinc-400">
                  <Mic className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                  <span className="truncate">Faixa de Áudio</span>
                </span>
                <span className="text-[7.5px] font-mono text-zinc-600 uppercase">WAV</span>
              </div>
            )
          ) : (
            <div className="relative">
              {/* Armed instrument track badge */}
              {track.isArmed && (track.viPresetId || track.instrument) && (
                <div className="mb-0.5 px-1.5 py-0.5 rounded bg-red-900/40 border border-red-500/40 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                  <span className="text-[8px] font-bold text-red-300 truncate">Gravando Instrumento</span>
                </div>
              )}
              <div className="flex items-center gap-1">
                <button
                  ref={pickerBtnRef}
                  onClick={(e) => { e.stopPropagation(); openInstrumentPicker(); }}
                  className="flex-1 min-w-0 flex items-center justify-between gap-1 px-2 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/60 text-[9.5px] text-zinc-300 hover:text-white transition-colors shadow-sm"
                  title="Selecionar Instrumento Virtual"
                >
                  <span className="truncate">
                    {activeVIPreset
                      ? `${activeVIPreset.icon} ${activeVIPreset.name}`
                      : preset
                      ? `${preset.icon} ${preset.name}`
                      : '🎵 Instrumento…'}
                  </span>
                  <ChevronDown className="w-2.5 h-2.5 flex-shrink-0 text-zinc-400" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onOpenVI?.(track); }}
                  className={`px-2 py-0.5 rounded text-[9px] font-black border transition-colors flex-shrink-0 ${
                    track.viPresetId
                      ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                      : 'bg-zinc-800 hover:bg-indigo-600 text-indigo-300 hover:text-white border-zinc-700/60'
                  }`}
                  title="Abrir Rack de Instrumentos Virtuais (Knobs, Pads & Presets)"
                >
                  VI
                </button>
              </div>

              {showInstrumentPicker && dropdownPos && createPortal(
                <>
                  {/* Backdrop invisível para fechar ao clicar fora */}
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
                        className={`w-full text-left px-2.5 py-1.5 text-[10.5px] flex items-center gap-2 transition-colors ${
                          track.viPresetId === vp.id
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
                                className={`w-full text-left px-2.5 py-1.5 text-[10.5px] flex items-center gap-2 transition-colors ${
                                  track.viPresetId === inst.id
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
          )}
        </div>
      </div>
    </div>
  );
};


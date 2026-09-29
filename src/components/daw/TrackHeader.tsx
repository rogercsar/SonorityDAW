import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AudioTrack, INSTRUMENT_PRESETS, InstrumentType } from '../../types/daw';
import { Sliders, Mic, Trash2, ChevronDown, GripVertical, Layers, Power, Volume2 } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';
import { audioEngine } from '../../services/audioEngine';
import { VI_PRESETS, convertUserInstrumentToPreset } from '../../services/virtualInstrumentEngine';
import { userInstrumentsService } from '../../services/userInstrumentsService';
import { UserInstrumentRecord, isPluginInstrument } from '../../types/companion';
import { TrackVUMeter } from './TrackVUMeter';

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
              width: 2,
              height: 4.5,
              background: '#ffffff',
              boxShadow: '0 0 2px rgba(0,0,0,0.9)',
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
  const pickerBtnRef = useRef<HTMLDivElement>(null);
  const { showConfirm } = useDialog();

  useEffect(() => {
    setNameVal(track.name);
  }, [track.name]);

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
    setShowInstrumentPicker((p) => !p);
  }, []);

  // Monitoramento de microfone quando a faixa estiver armada (faixas puras de áudio)
  useEffect(() => {
    if (!track.isArmed || track.viPresetId || track.instrument) {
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

    navigator.mediaDevices.enumerateDevices?.()
      .then((devices) => {
        if (isCancelled) return;
        const audioInputs = devices.filter((d) => d.kind === 'audioinput');
        if (audioInputs.length === 0) {
          setMicPermission('not_found');
          setAudioInputDevices([]);
          return;
        }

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
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            activeStream = stream;
            setMicPermission('granted');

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

              audioEngine.setTrackInputMonitor(track.id, micAnalyser);
            } catch (err) {
              console.warn('[TrackHeader] Erro ao conectar micAnalyser:', err);
            }

            return navigator.mediaDevices.enumerateDevices();
          })
          .then((devs) => {
            if (!isCancelled && devs) {
              setAudioInputDevices(devs.filter((d) => d.kind === 'audioinput'));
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
          activeStream.getTracks().forEach((t) => t.stop());
        } catch {}
      }
    };
  }, [track.id, track.isArmed, track.inputDeviceId, track.inputChannel, track.viPresetId, track.instrument]);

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
        borderBottom: '1px solid #4a4d54',
        background: isDragging
          ? 'rgba(100,105,115,0.4)'
          : isSelected
          ? track.isArmed ? '#7a5a5e' : '#888d94'
          : track.isArmed ? '#735f62' : '#777a81',
        opacity: isDragging ? 0.4 : 1,
        height: height ? `${height}px` : '100%',
      }}
    >
      {/* ══ LEFT COLUMN: Track number & connection bullet ══ */}
      <div
        className="flex flex-col items-center justify-between py-1 flex-shrink-0 relative select-none"
        style={{
          width: 22,
          background: '#65686f',
          borderRight: '1px solid #4a4d53',
        }}
      >
        {/* Track Index */}
        <span className="text-[10px] font-mono font-bold leading-none mt-0.5" style={{ color: '#8cb0d4' }}>
          {trackIndex}
        </span>

        {/* Small connector bullet on the border seam */}
        <div
          className="absolute w-2 h-2 rounded-full border border-zinc-700 bg-white shadow-xs"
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
          className="p-0.5 rounded cursor-grab active:cursor-grabbing text-zinc-400 hover:text-white transition-colors"
          title="Arraste para reordenar"
        >
          <GripVertical className="w-2.5 h-2.5" />
        </div>
      </div>

      {/* ══ MIDDLE SECTION: REAPER-STYLE MINIMALIST CONTROLS ══ */}
      <div className="flex-1 flex flex-col justify-center min-w-0 px-1.5 py-1 h-full overflow-hidden" style={{ gap: 3 }}>
        
        {/* ROW 1: White inset box (Record Arm ◎, Speaker 🔈, Track Name) + Pan Knob + M/S + FX/Power */}
        <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0">
          
          {/* Light-colored Inset Box */}
          <div
            className="flex-1 min-w-0 flex items-center gap-1 px-1 py-0.5 rounded-xs"
            style={{
              background: '#e9ebed',
              border: '1px solid #4a4d53',
              height: 22,
            }}
          >
            {/* Record Arm Button ◎ */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateTrack({ ...track, isArmed: !track.isArmed });
              }}
              title={track.isArmed ? 'Gravação Armada (Clique para desarmar)' : 'Armar Gravação'}
              className="flex items-center justify-center rounded-full cursor-pointer transition-all flex-shrink-0"
              style={{
                width: 16,
                height: 16,
                background: track.isArmed ? '#c41818' : '#222328',
                border: `1.5px solid ${track.isArmed ? '#ef4444' : '#3e4148'}`,
                boxShadow: track.isArmed ? '0 0 5px rgba(220,38,38,0.6)' : 'none',
              }}
            >
              <div
                className="rounded-full flex items-center justify-center"
                style={{
                  width: 9,
                  height: 9,
                  border: `1.5px solid ${track.isArmed ? '#ffffff' : '#777777'}`,
                }}
              >
                <div
                  className="rounded-full"
                  style={{
                    width: 3.5,
                    height: 3.5,
                    background: track.isArmed ? '#ffffff' : '#777777',
                  }}
                />
              </div>
            </button>

            {/* Input Monitor Speaker */}
            <div
              className="flex items-center justify-center cursor-pointer transition-colors flex-shrink-0"
              style={{ width: 14, height: 14 }}
              title="Monitoramento de Entrada"
            >
              <Volume2 className="w-3 h-3 text-zinc-700 hover:text-zinc-950" />
            </div>

            {/* Track Name */}
            <div className="flex-1 min-w-0 pr-0.5">
              {isEditingName ? (
                <input
                  type="text"
                  value={nameVal}
                  onChange={(e) => setNameVal(e.target.value)}
                  onBlur={handleNameBlur}
                  onKeyDown={(e) => e.key === 'Enter' && handleNameBlur()}
                  autoFocus
                  className="text-[9.5px] font-bold text-zinc-900 px-1 rounded outline-none w-full bg-white border border-blue-500"
                  style={{ height: 16 }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  onDoubleClick={() => setIsEditingName(true)}
                  className="block text-[9.5px] font-bold text-zinc-900 truncate cursor-pointer leading-tight select-none"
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
                className="flex items-center gap-0.5 px-1 text-[7px] font-mono rounded-xs cursor-pointer flex-shrink-0 bg-zinc-700 text-zinc-200"
                style={{ height: 14 }}
                title={isTakesExpanded ? 'Ocultar takes' : 'Exibir takes'}
              >
                <Layers className="w-2 h-2" />
                <span>{takesCount}</span>
              </button>
            ) : null}
          </div>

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
                width: 17,
                height: 19,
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
                width: 17,
                height: 19,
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
              height: 19,
              background: '#7c8087',
              border: '1px solid #44474e',
            }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenPlugins(track);
              }}
              title="FX Chain"
              className="px-1.5 h-full text-[8.5px] font-black cursor-pointer transition-colors hover:brightness-110 flex items-center justify-center"
              style={{
                color: hasActivePlugins ? '#15803d' : '#1c1e22',
                borderRight: '1px solid #4a4d53',
              }}
            >
              FX
            </button>
            <button
              onClick={togglePluginsBypass}
              title={hasActivePlugins ? 'Bypass FX (Desativar efeitos)' : 'Ativar FX'}
              className="px-1 h-full cursor-pointer transition-colors hover:brightness-110 flex items-center justify-center"
              style={{
                color: hasActivePlugins ? '#16a34a' : '#2a2d33',
              }}
            >
              <Power className="w-2.5 h-2.5 stroke-[2.5]" />
            </button>
          </div>

          {/* Delete Track button */}
          <button
            onClick={handleDeleteClick}
            className="flex items-center justify-center rounded-xs cursor-pointer flex-shrink-0 text-zinc-500 hover:text-red-400 transition-colors"
            title="Excluir Faixa"
            style={{ width: 14, height: 18 }}
          >
            <Trash2 className="w-2.5 h-2.5" />
          </button>
        </div>

        {/* ROW 2: [ in ▾ ] + Input Channel / VI Selector + [ ☡ TRIM ] */}
        <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0" style={{ height: 18 }}>
          
          {/* [ in ▾ ] Monitor / Mode button */}
          <div
            className="flex items-center gap-0.5 px-1.5 rounded-xs cursor-pointer hover:brightness-110 transition-colors flex-shrink-0"
            style={{
              height: 17,
              background: '#696d74',
              border: '1px solid #46484f',
              color: '#e4e7ec',
            }}
            title="Monitor de Entrada (In / Auto / TapeAuto)"
          >
            <span className="text-[8px] font-bold">in</span>
            <ChevronDown className="w-2 h-2 text-zinc-300" />
          </div>

          {/* Input selector pill */}
          {!track.viPresetId && !track.instrument ? (
            // Faixa de ÁUDIO PURO
            <div
              className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden"
              style={{
                height: 17,
                background: '#696d74',
                border: '1px solid #46484f',
              }}
            >
              <div
                className="px-1.5 h-full flex items-center justify-center text-[7.5px] font-mono font-black border-r border-[#46484f]"
                style={{ color: '#2a2c30', background: '#7e838b' }}
                title="Input FX"
              >
                IN FX
              </div>
              <select
                value={track.inputChannel !== undefined ? String(track.inputChannel) : ''}
                onChange={(e) => onUpdateTrack({
                  ...track,
                  inputChannel: e.target.value === '' ? undefined : Number(e.target.value),
                })}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 bg-transparent text-[8.5px] font-semibold text-zinc-100 outline-none cursor-pointer px-1 truncate appearance-none"
                title="Canal de Entrada da Interface"
              >
                <option value="" className="bg-zinc-800 text-white">In 1 / Estéreo</option>
                <option value="0" className="bg-zinc-800 text-white">In 1</option>
                <option value="1" className="bg-zinc-800 text-white">In 2</option>
                <option value="2" className="bg-zinc-800 text-white">In 3</option>
                <option value="3" className="bg-zinc-800 text-white">In 4</option>
              </select>
              <ChevronDown className="w-2 h-2 text-zinc-300 mr-1 shrink-0 pointer-events-none" />
            </div>
          ) : (
            // Faixa de INSTRUMENTO VIRTUAL
            <div
              ref={pickerBtnRef}
              onClick={(e) => {
                e.stopPropagation();
                openInstrumentPicker();
              }}
              className="flex-1 min-w-0 flex items-center rounded-xs overflow-hidden cursor-pointer hover:brightness-110 transition-colors"
              style={{
                height: 17,
                background: '#696d74',
                border: '1px solid #46484f',
              }}
              title="Selecionar Instrumento Virtual (Clique para alterar)"
            >
              <div
                className="px-1.5 h-full flex items-center justify-center text-[7.5px] font-mono font-black border-r border-[#46484f]"
                style={{ color: '#2a2c30', background: '#7e838b' }}
              >
                VI
              </div>
              <span className="flex-1 min-w-0 px-1 text-[8.5px] font-semibold text-zinc-100 truncate">
                {activeVIPreset
                  ? `${activeVIPreset.icon} ${activeVIPreset.name}`
                  : preset
                  ? `${preset.icon} ${preset.name}`
                  : '🎵 Instrumento'}
              </span>
              <ChevronDown className="w-2 h-2 text-zinc-300 mr-1 shrink-0" />
            </div>
          )}

          {/* [ ☡ TRIM ] Automation Trim button */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); }}
            className="flex items-center gap-0.5 px-1.5 rounded-xs cursor-pointer hover:brightness-110 transition-colors flex-shrink-0"
            style={{
              height: 17,
              background: '#696d74',
              border: '1px solid #46484f',
              color: '#1a1c20',
            }}
            title="Automation Trim Envelope"
          >
            <Sliders className="w-2 h-2 text-zinc-900" />
            <span className="text-[8px] font-black tracking-tight text-zinc-900">TRIM</span>
          </button>
        </div>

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

      {/* ══ RIGHT COLUMN: VU METER WITH REAPER dB SCALE LABELS ══ */}
      <div
        className="flex items-center flex-shrink-0 py-0.5 px-0.5 relative select-none"
        style={{
          background: '#16171a',
          borderLeft: '1px solid #363940',
          width: 24,
        }}
      >
        <div className="w-1.5 h-full flex items-center justify-center">
          <TrackVUMeter
            trackId={track.id}
            isMuted={track.isMuted}
            isActive={isActive || Boolean(track.isArmed)}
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

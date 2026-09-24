import React, { useRef, useState, useEffect } from 'react';
import { AudioTrack, AudioClip } from '../../types/daw';
import { TrackHeader } from './TrackHeader';
import { WaveformViewer } from './WaveformViewer';
import { Plus, Scissors, Trash, Upload, MousePointer, ZoomIn, ZoomOut } from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';
import { uploadAudioToStorage } from '../../services/projectService';
import { useDialog } from '../../context/DialogContext';
import { TrackContextMenu, ContextMenuPosition } from './TrackContextMenu';
import { AddTrackModal } from './AddTrackModal';

interface TimelineProps {
  tracks: AudioTrack[];
  currentTime: number;
  bpm: number;
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (updated: AudioTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onDuplicateTrack: (track: AudioTrack) => void;
  onAddTrackWithPreset: (config: { name: string; type: 'audio' | 'midi' | 'drums' | 'bass'; color: string }) => void;
  onReorderTracks: (reorderedIds: string[]) => void;
  onSeek: (time: number) => void;
  onOpenPlugins: (track: AudioTrack) => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  tracks,
  currentTime,
  bpm,
  selectedTrackId,
  onSelectTrack,
  onUpdateTrack,
  onDeleteTrack,
  onDuplicateTrack,
  onAddTrackWithPreset,
  onReorderTracks,
  onSeek,
  onOpenPlugins,
}) => {
  const [pixelsPerSecond, setPixelsPerSecond] = useState(40); // Zoom factor (10–200)
  const totalDuration = 128; // seconds visible on timeline
  const timelineWidth = totalDuration * pixelsPerSecond;

  const handleZoomIn = () => setPixelsPerSecond(prev => Math.min(200, Math.round(prev * 1.4)));
  const handleZoomOut = () => setPixelsPerSecond(prev => Math.max(10, Math.round(prev / 1.4)));

  const timelineContainerRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetUploadTrackIdRef = useRef<string | null>(null);

  const { showAlert, showConfirm } = useDialog();

  // Dragging Clips
  const [draggingClip, setDraggingClip] = useState<{
    clipId: string;
    trackId: string;
    startX: number;
    initialStartTime: number;
  } | null>(null);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);

  // Playhead Scrubbing State
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Right-click Context Menu State
  const [contextMenuState, setContextMenuState] = useState<{
    track: AudioTrack;
    position: ContextMenuPosition;
  } | null>(null);

  // Add Track Modal State
  const [isAddTrackOpen, setIsAddTrackOpen] = useState(false);

  // --- Drag-and-drop track reordering ---
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const dragSrcIdRef = useRef<string | null>(null);

  const handleTrackDragStart = (e: React.DragEvent, trackId: string) => {
    dragSrcIdRef.current = trackId;
    e.dataTransfer.effectAllowed = 'move';
    // minimal ghost: just the track id text
    e.dataTransfer.setData('text/plain', trackId);
  };

  const handleTrackDragOver = (e: React.DragEvent, trackId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverTrackId(trackId);
  };

  const handleTrackDrop = (e: React.DragEvent, dropTargetId: string) => {
    e.preventDefault();
    const srcId = dragSrcIdRef.current;
    if (!srcId || srcId === dropTargetId) {
      setDragOverTrackId(null);
      return;
    }
    const ids = tracks.map(t => t.id);
    const srcIdx = ids.indexOf(srcId);
    const dstIdx = ids.indexOf(dropTargetId);
    if (srcIdx === -1 || dstIdx === -1) return;
    const reordered = [...ids];
    reordered.splice(srcIdx, 1);
    reordered.splice(dstIdx, 0, srcId);
    onReorderTracks(reordered);
    setDragOverTrackId(null);
    dragSrcIdRef.current = null;
  };

  const handleTrackDragEnd = () => {
    setDragOverTrackId(null);
    dragSrcIdRef.current = null;
  };

  // --- Smooth Scrubbing / Playhead Dragging ---
  const calculateTimeFromX = (clientX: number): number => {
    if (!timelineContainerRef.current) return 0;
    const rect = timelineContainerRef.current.getBoundingClientRect();
    const scrollLeft = timelineContainerRef.current.scrollLeft;
    const xPos = clientX - rect.left + scrollLeft;
    return Math.max(0, Number((xPos / pixelsPerSecond).toFixed(2)));
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsScrubbing(true);
    const newTime = calculateTimeFromX(e.clientX);
    onSeek(newTime);
  };

  const handleTimelineLaneClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only seek if clicking empty lane space (not a clip)
    if ((e.target as HTMLElement).closest('.audio-clip-block')) return;
    const newTime = calculateTimeFromX(e.clientX);
    onSeek(newTime);
  };

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        const newTime = calculateTimeFromX(e.clientX);
        onSeek(newTime);
      }
    };

    const handleGlobalMouseUp = () => {
      if (isScrubbing) {
        setIsScrubbing(false);
      }
    };

    if (isScrubbing) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isScrubbing, onSeek]);

  // --- Clip Dragging Handlers ---
  const handleClipMouseDown = (
    e: React.MouseEvent,
    clip: AudioClip,
    trackId: string
  ) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);
    onSelectTrack(trackId);
    setDraggingClip({
      clipId: clip.id,
      trackId,
      startX: e.clientX,
      initialStartTime: clip.startTime,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!draggingClip) return;
    const deltaX = e.clientX - draggingClip.startX;
    const deltaTime = deltaX / pixelsPerSecond;
    const newStartTime = Math.max(0, Number((draggingClip.initialStartTime + deltaTime).toFixed(2)));

    const track = tracks.find((t) => t.id === draggingClip.trackId);
    if (!track) return;

    const updatedClips = track.clips.map((c) =>
      c.id === draggingClip.clipId ? { ...c, startTime: newStartTime } : c
    );
    onUpdateTrack({ ...track, clips: updatedClips });
  };

  const handleMouseUp = () => {
    setDraggingClip(null);
  };

  // --- Tool: Split Clip at Playhead ---
  const handleSplitClip = () => {
    if (!selectedClipId) return;

    for (const track of tracks) {
      const clipIndex = track.clips.findIndex((c) => c.id === selectedClipId);
      if (clipIndex >= 0) {
        const clip = track.clips[clipIndex];
        const splitPoint = currentTime - clip.startTime;

        if (splitPoint > 0.2 && splitPoint < clip.duration - 0.2) {
          const firstPart: AudioClip = {
            ...clip,
            id: `${clip.id}-part1-${Date.now()}`,
            name: `${clip.name} (A)`,
            duration: splitPoint,
          };

          const secondPart: AudioClip = {
            ...clip,
            id: `${clip.id}-part2-${Date.now()}`,
            name: `${clip.name} (B)`,
            startTime: currentTime,
            duration: clip.duration - splitPoint,
            offset: clip.offset + splitPoint,
          };

          const newClips = [...track.clips];
          newClips.splice(clipIndex, 1, firstPart, secondPart);
          onUpdateTrack({ ...track, clips: newClips });
          setSelectedClipId(secondPart.id);
        } else {
          showAlert('Divisão de Bloco', 'Posicione o marcador de reprodução dentro do bloco selecionado para cortá-lo.', 'warning');
        }
        break;
      }
    }
  };

  // --- Tool: Delete selected clip ---
  const handleDeleteClip = () => {
    if (!selectedClipId) return;
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        showConfirm(
          'Excluir Bloco de Áudio',
          `Remover o clipe "${clip.name}" da trilha?`,
          () => {
            onUpdateTrack({
              ...track,
              clips: track.clips.filter((c) => c.id !== selectedClipId),
            });
            setSelectedClipId(null);
          }
        );
        break;
      }
    }
  };

  // --- Audio Upload to Track ---
  const triggerAudioUpload = (trackId: string) => {
    targetUploadTrackIdRef.current = trackId;
    fileInputRef.current?.click();
  };

  const handleAudioFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const trackId = targetUploadTrackIdRef.current;
    if (!file || !trackId) return;

    try {
      const { buffer, peaks } = await audioEngine.decodeAudioFile(file);
      const storageUrl = await uploadAudioToStorage(file, file.name);

      const track = tracks.find((t) => t.id === trackId);
      if (!track) return;

      const newClip: AudioClip = {
        id: `clip-${Date.now()}`,
        trackId: track.id,
        name: file.name.replace(/\.[^/.]+$/, ''),
        startTime: currentTime,
        duration: buffer.duration,
        offset: 0,
        audioBuffer: buffer,
        audioUrl: storageUrl || undefined,
        peaks,
      };

      onUpdateTrack({
        ...track,
        clips: [...track.clips, newClip],
      });
      showAlert('Áudio Importado', `Arquivo "${file.name}" carregado com sucesso na faixa!`, 'success');
    } catch (err: any) {
      showAlert('Erro na Importação', `Não foi possível carregar o arquivo de áudio: ${err.message || err}`, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- Context Menu Triggers ---
  const handleOpenContextMenu = (e: React.MouseEvent, track: AudioTrack) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectTrack(track.id);
    setContextMenuState({
      track,
      position: { x: e.clientX, y: e.clientY },
    });
  };

  const handleTimelineContextMenu = (e: React.MouseEvent) => {
    // If clicking on empty space in timeline lanes, offer to add new track
    if ((e.target as HTMLElement).closest('.audio-clip-block')) return;
    e.preventDefault();
    setIsAddTrackOpen(true);
  };

  // Measure bars
  const secondsPerBeat = 60 / bpm;
  const secondsPerBar = secondsPerBeat * 4;
  const totalBars = Math.ceil(totalDuration / secondsPerBar);

  return (
    <div
      className="flex-1 flex flex-col bg-neutral-950 overflow-hidden relative select-none"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Hidden file input for audio uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleAudioFileInputChange}
      />

      {/* Editing Toolbar */}
      <div className="h-10 bg-neutral-900/90 border-b border-neutral-800 px-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-2">
          <button
            onClick={handleSplitClip}
            disabled={!selectedClipId}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              selectedClipId
                ? 'bg-neutral-800 text-neutral-100 hover:bg-neutral-700 hover:text-white shadow-sm'
                : 'bg-neutral-900 text-neutral-600 cursor-not-allowed border border-neutral-800'
            }`}
            title="Dividir Bloco Selecionado na Posição do Marcador (Split)"
          >
            <Scissors className="w-3.5 h-3.5 text-indigo-400" />
            <span>Cortar Bloco</span>
          </button>

          <button
            onClick={handleDeleteClip}
            disabled={!selectedClipId}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              selectedClipId
                ? 'bg-neutral-800 text-rose-300 hover:bg-rose-950/40 border border-neutral-700'
                : 'bg-neutral-900 text-neutral-600 cursor-not-allowed border border-neutral-800'
            }`}
            title="Excluir Bloco Selecionado"
          >
            <Trash className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>

          <div className="h-4 w-px bg-neutral-800 mx-1 hidden sm:block" />

          <span className="text-[11px] text-neutral-400 hidden md:inline flex items-center gap-1">
            <MousePointer className="w-3 h-3 text-indigo-400" />
            <span>Clique ou arraste na régua para controlar o marcador</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-neutral-800/70 rounded-lg px-1 py-0.5 border border-neutral-700/50">
            <button
              onClick={handleZoomOut}
              disabled={pixelsPerSecond <= 10}
              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              title="Reduzir Zoom (Zoom Out)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono text-neutral-400 w-10 text-center select-none">
              {Math.round((pixelsPerSecond / 40) * 100)}%
            </span>
            <button
              onClick={handleZoomIn}
              disabled={pixelsPerSecond >= 200}
              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              title="Aumentar Zoom (Zoom In)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-neutral-700/50" />

          <span className="text-[11px] text-neutral-400 font-mono hidden sm:inline">
            {tracks.length} Faixas
          </span>
          <button
            onClick={() => setIsAddTrackOpen(true)}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all hover:scale-105"
            title="Adicionar Nova Faixa (ou clique com botão direito na timeline)"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Faixa</span>
          </button>
        </div>
      </div>

      {/* Main Timeline Viewport */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Track Headers Column */}
        <div className="w-64 flex flex-col flex-shrink-0 bg-neutral-950 z-20 shadow-lg border-r border-neutral-800">
          <div className="h-8 bg-neutral-900/90 border-b border-neutral-800 flex items-center justify-between px-3">
            <span className="text-[10px] font-bold tracking-wider text-neutral-400 uppercase">
              Faixas / Canais
            </span>
            <button
              onClick={() => setIsAddTrackOpen(true)}
              className="text-neutral-400 hover:text-white p-0.5"
              title="Adicionar Faixa"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Track Headers List — right-click = add track */}
          <div
            className="flex-1 overflow-y-auto overflow-x-hidden"
            onContextMenu={(e) => {
              // Only open if clicked on empty space (not on a track header)
              if ((e.target as HTMLElement).closest('.track-header-item')) return;
              e.preventDefault();
              setIsAddTrackOpen(true);
            }}
          >
            {tracks.map((track) => (
              <div
                key={track.id}
                className={`track-header-item relative transition-all ${
                  dragOverTrackId === track.id ? 'ring-2 ring-inset ring-indigo-400' : ''
                }`}
                draggable
                onDragStart={(e) => handleTrackDragStart(e, track.id)}
                onDragOver={(e) => handleTrackDragOver(e, track.id)}
                onDrop={(e) => handleTrackDrop(e, track.id)}
                onDragEnd={handleTrackDragEnd}
              >
                {/* Drag-over indicator bar */}
                {dragOverTrackId === track.id && (
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-indigo-400 z-10 pointer-events-none" />
                )}
                <TrackHeader
                  track={track}
                  isSelected={track.id === selectedTrackId}
                  isDragging={dragSrcIdRef.current === track.id}
                  onSelect={() => onSelectTrack(track.id)}
                  onUpdateTrack={onUpdateTrack}
                  onDeleteTrack={onDeleteTrack}
                  onOpenPlugins={onOpenPlugins}
                  onContextMenu={handleOpenContextMenu}
                />
              </div>
            ))}
            {/* Empty zone: right-click hint */}
            {tracks.length > 0 && (
              <div
                className="h-8 flex items-center justify-center text-[10px] text-neutral-700 cursor-default"
                onContextMenu={(e) => { e.preventDefault(); setIsAddTrackOpen(true); }}
              >
                Clique direito para adicionar faixa
              </div>
            )}
          </div>
        </div>

        {/* Right: Scrollable Timeline Grid */}
        <div
          ref={timelineContainerRef}
          onContextMenu={handleTimelineContextMenu}
          className="flex-1 flex flex-col overflow-auto relative bg-[#0e0e13]"
        >
          {/* Time Ruler with Drag Scrubbing */}
          <div
            ref={rulerRef}
            onMouseDown={handleRulerMouseDown}
            className="h-8 bg-neutral-900/90 border-b border-neutral-800 sticky top-0 z-20 cursor-ew-resize relative select-none shadow-sm"
            style={{ width: `${timelineWidth}px` }}
            title="Arraste ou clique para mover o marcador de reprodução"
          >
            {/* Bar & Second Marks */}
            {Array.from({ length: totalBars }).map((_, barIdx) => {
              const xPos = barIdx * secondsPerBar * pixelsPerSecond;
              return (
                <div
                  key={barIdx}
                  className="absolute top-0 bottom-0 border-l border-neutral-700/60 pl-1 flex items-center text-[10px] font-mono text-neutral-400 pointer-events-none"
                  style={{ left: `${xPos}px` }}
                >
                  <span className="font-bold text-neutral-200">{barIdx + 1}</span>
                  <span className="text-[8px] text-neutral-500 ml-1.5">
                    {(barIdx * secondsPerBar).toFixed(0)}s
                  </span>
                </div>
              );
            })}
          </div>

          {/* Track Lanes Container */}
          <div
            onClick={handleTimelineLaneClick}
            className="flex-1 relative cursor-crosshair"
            style={{ width: `${timelineWidth}px` }}
          >
            {/* Grid beat lines background */}
            <div className="absolute inset-0 pointer-events-none flex">
              {Array.from({ length: totalBars }).map((_, barIdx) => {
                const xPos = barIdx * secondsPerBar * pixelsPerSecond;
                return (
                  <div
                    key={barIdx}
                    className="absolute top-0 bottom-0 border-l border-neutral-800/40"
                    style={{ left: `${xPos}px` }}
                  />
                );
              })}
            </div>

            {/* Playhead Vertical Line with Interactive Head */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-30 cursor-ew-resize shadow-[0_0_10px_rgba(244,63,94,0.9)]"
              style={{ left: `${currentTime * pixelsPerSecond}px` }}
            >
              {/* Playhead Top Knob Indicator */}
              <div 
                className="w-4 h-4 bg-rose-500 rotate-45 -ml-[7px] -mt-2 shadow-lg rounded-xs cursor-ew-resize transition-transform hover:scale-125 border border-white/50"
                title={`Marcador em: ${currentTime.toFixed(2)}s`}
              />
            </div>

            {/* Track Rows */}
            {tracks.map((track) => (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                onContextMenu={(e) => handleOpenContextMenu(e, track)}
                className={`h-24 border-b border-neutral-800/80 relative transition-colors ${
                  track.id === selectedTrackId ? 'bg-neutral-900/40' : 'bg-transparent'
                }`}
              >
                {/* Audio Upload Drop/Click Overlay if track has no clips */}
                {track.clips.length === 0 && (
                  <button
                    onClick={() => triggerAudioUpload(track.id)}
                    className="absolute inset-3 border-2 border-dashed border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-center gap-2 text-xs text-neutral-500 hover:text-neutral-300 transition-all bg-neutral-950/20 group"
                  >
                    <Upload className="w-4 h-4 text-indigo-400 group-hover:scale-110 transition-transform" />
                    <span>Clique para carregar áudio (.wav, .mp3) ou clique com botão direito para ferramentas</span>
                  </button>
                )}

                {/* Audio Clips */}
                {track.clips.map((clip) => {
                  const clipLeft = clip.startTime * pixelsPerSecond;
                  const clipWidth = Math.max(30, clip.duration * pixelsPerSecond);
                  const isClipSelected = clip.id === selectedClipId;

                  return (
                    <div
                      key={clip.id}
                      onMouseDown={(e) => handleClipMouseDown(e, clip, track.id)}
                      className={`audio-clip-block absolute top-2 bottom-2 rounded-lg overflow-hidden cursor-move border transition-all shadow-md ${
                        isClipSelected
                          ? 'border-white ring-2 ring-indigo-400 shadow-xl z-10'
                          : 'border-neutral-700/80 hover:border-neutral-500'
                      }`}
                      style={{
                        left: `${clipLeft}px`,
                        width: `${clipWidth}px`,
                        backgroundColor: `${track.color}24`,
                      }}
                    >
                      {/* Clip Header Label */}
                      <div
                        className="px-2 py-0.5 text-[10px] font-mono font-bold truncate text-white border-b border-white/10 flex items-center justify-between"
                        style={{ backgroundColor: `${track.color}aa` }}
                      >
                        <span className="truncate">{clip.name}</span>
                        <span className="text-[9px] opacity-90">{clip.duration.toFixed(1)}s</span>
                      </div>

                      {/* Waveform Canvas */}
                      <div className="h-full flex items-center justify-center p-1">
                        <WaveformViewer
                          peaks={clip.peaks}
                          color={track.color}
                          width={clipWidth - 8}
                          height={54}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Click Track Context Menu */}
      {contextMenuState && (
        <TrackContextMenu
          track={contextMenuState.track}
          position={contextMenuState.position}
          onClose={() => setContextMenuState(null)}
          onRename={() => {
            // Trigger inline rename or prompt dialog
            const track = contextMenuState.track;
            const newName = window.prompt ? window.prompt('Novo nome da faixa:', track.name) : track.name;
            if (newName && newName.trim()) {
              onUpdateTrack({ ...track, name: newName.trim() });
            }
          }}
          onChangeColor={(color) => {
            onUpdateTrack({ ...contextMenuState.track, color });
          }}
          onDuplicate={(track) => {
            onDuplicateTrack(track);
            showAlert('Faixa Duplicada', `A faixa "${track.name}" foi clonada com sucesso com todos os efeitos e clips!`, 'success');
          }}
          onSplit={handleSplitClip}
          onOpenPlugins={(track) => onOpenPlugins(track)}
          onToggleMute={(track) => onUpdateTrack({ ...track, isMuted: !track.isMuted })}
          onToggleSolo={(track) => onUpdateTrack({ ...track, isSoloed: !track.isSoloed })}
          onToggleArm={(track) => onUpdateTrack({ ...track, isArmed: !track.isArmed })}
          onImportAudio={() => triggerAudioUpload(contextMenuState.track.id)}
          onDelete={(track) => {
            showConfirm(
              'Excluir Faixa',
              `Tem certeza de que deseja excluir a faixa "${track.name}"?`,
              () => onDeleteTrack(track.id)
            );
          }}
        />
      )}

      {/* Add Track Modal */}
      <AddTrackModal
        isOpen={isAddTrackOpen}
        onClose={() => setIsAddTrackOpen(false)}
        onAddTrack={(config) => {
          onAddTrackWithPreset(config);
          showAlert('Faixa Criada', `A faixa "${config.name}" foi adicionada à sua sessão.`, 'success');
        }}
      />
    </div>
  );
};

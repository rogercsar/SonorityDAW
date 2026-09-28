import React, { useState, useRef } from 'react';
import { 
  Film, 
  Eye, 
  EyeOff, 
  Volume2, 
  VolumeX, 
  Trash2, 
  MoveHorizontal, 
  ExternalLink,
  Plus,
  Clock,
  Repeat,
  Sparkles
} from 'lucide-react';
import { VideoTrackData } from '../../types/daw';
import { YoutubeIcon } from './ImportVideoModal';

interface VideoTrackHeaderProps {
  videoTrack: VideoTrackData;
  onUpdateVideoTrack: (updated: VideoTrackData) => void;
  onRemoveVideoTrack: () => void;
  onOpenImportModal: () => void;
  onToggleMonitorVisibility: () => void;
  height?: number;
}

export const VideoTrackHeader: React.FC<VideoTrackHeaderProps> = ({
  videoTrack,
  onUpdateVideoTrack,
  onRemoveVideoTrack,
  onOpenImportModal,
  onToggleMonitorVisibility,
  height = 54,
}) => {
  return (
    <div
      style={{ height: `${height}px` }}
      className="track-header-item border-b border-red-950/40 bg-gradient-to-r from-red-950/20 via-zinc-950 to-zinc-950 flex flex-col justify-between p-2 flex-shrink-0 relative select-none border-l-2 border-l-red-500"
    >
      {/* Top line: Icon, Name and Quick Actions */}
      <div className="flex items-center justify-between min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {videoTrack.sourceType === 'youtube' ? (
            <YoutubeIcon size={14} className="text-red-500 shrink-0" />
          ) : (
            <Film size={14} className="text-indigo-400 shrink-0" />
          )}
          <span className="text-xs font-bold text-zinc-200 truncate" title={videoTrack.name}>
            {videoTrack.name}
          </span>
          <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-red-950/80 text-red-400 border border-red-800/60 uppercase tracking-widest font-black shrink-0">
            VIDEO
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Toggle Monitor Window */}
          <button
            type="button"
            onClick={onToggleMonitorVisibility}
            className={`w-5 h-5 flex items-center justify-center rounded transition-colors ${
              videoTrack.isVisible
                ? 'bg-red-600 text-white shadow-sm shadow-red-500/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700/60'
            }`}
            title={videoTrack.isVisible ? 'Ocultar monitor de vídeo' : 'Exibir monitor de vídeo flutuante'}
          >
            {videoTrack.isVisible ? <Eye size={11} /> : <EyeOff size={11} />}
          </button>

          {/* Loop Video */}
          <button
            type="button"
            onClick={() => onUpdateVideoTrack({ ...videoTrack, isLooping: !videoTrack.isLooping })}
            className={`w-5 h-5 flex items-center justify-center rounded text-[9px] font-bold border transition-colors ${
              videoTrack.isLooping
                ? 'bg-cyan-600 text-white border-cyan-500 shadow-sm shadow-cyan-500/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
            }`}
            title={videoTrack.isLooping ? 'Desativar Loop do Vídeo (Ativo)' : 'Ativar Loop do Vídeo'}
          >
            <Repeat size={10} />
          </button>

          {/* Mute Video Audio */}
          <button
            type="button"
            onClick={() => onUpdateVideoTrack({ ...videoTrack, isMuted: !videoTrack.isMuted })}
            className={`w-5 h-5 flex items-center justify-center rounded text-[9px] font-bold border transition-colors ${
              videoTrack.isMuted
                ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
            }`}
            title="Mutar/desmutar som do vídeo"
          >
            M
          </button>

          {/* Remove Video Track */}
          <button
            type="button"
            onClick={onRemoveVideoTrack}
            className="w-5 h-5 flex items-center justify-center rounded text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 transition-colors"
            title="Remover vídeo do projeto"
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>

      {/* Bottom line: Offset and source info */}
      <div className="flex items-center justify-between text-[9px] font-mono text-zinc-400 mt-1">
        <div className="flex items-center gap-1.5">
          <Clock size={10} className="text-zinc-500" />
          <span>Offset:</span>
          <input
            type="number"
            step="0.1"
            value={videoTrack.startTime}
            onChange={(e) => {
              const val = parseFloat(e.target.value) || 0;
              onUpdateVideoTrack({ ...videoTrack, startTime: Math.max(0, val) });
            }}
            className="w-14 px-1 py-0.2 bg-zinc-900 border border-zinc-800 rounded text-zinc-200 text-right focus:outline-none focus:border-red-500"
            title="Ajuste fino do ponto inicial do vídeo na timeline"
          />
          <span>s</span>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="text-[9px] text-zinc-400 hover:text-red-400 transition-colors underline"
          title="Trocar vídeo ou alterar link"
        >
          Trocar
        </button>
      </div>
    </div>
  );
};

interface VideoTimelineLaneProps {
  videoTrack: VideoTrackData;
  onUpdateVideoTrack: (updated: VideoTrackData) => void;
  onOpenMonitor: () => void;
  pixelsPerSecond: number;
  timelineWidth: number;
  height?: number;
}

export const VideoTimelineLane: React.FC<VideoTimelineLaneProps> = ({
  videoTrack,
  onUpdateVideoTrack,
  onOpenMonitor,
  pixelsPerSecond,
  timelineWidth,
  height = 54,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; originalStartTime: number }>({
    startX: 0,
    originalStartTime: 0,
  });

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      originalStartTime: videoTrack.startTime,
    };
  };

  React.useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaPixels = e.clientX - dragStartRef.current.startX;
      const deltaSeconds = deltaPixels / pixelsPerSecond;
      const newStart = Math.max(0, dragStartRef.current.originalStartTime + deltaSeconds);
      onUpdateVideoTrack({ ...videoTrack, startTime: Number(newStart.toFixed(2)) });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, pixelsPerSecond, videoTrack, onUpdateVideoTrack]);

  const clipLeft = videoTrack.startTime * pixelsPerSecond;
  const clipWidth = Math.max(80, videoTrack.duration * pixelsPerSecond);

  return (
    <div
      style={{ height: `${height}px`, width: `${timelineWidth}px` }}
      className="border-b border-zinc-900 bg-red-950/10 relative overflow-hidden flex items-center select-none"
    >
      {/* Film Strip Sprocket Perforations background decoration */}
      <div className="absolute inset-x-0 top-0 h-1.5 flex justify-between gap-2 px-1 pointer-events-none opacity-30">
        {Array.from({ length: 120 }).map((_, i) => (
          <span key={`perf-t-${i}`} className="w-2 h-1 bg-zinc-600 rounded-2xs shrink-0" />
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-1.5 flex justify-between gap-2 px-1 pointer-events-none opacity-30">
        {Array.from({ length: 120 }).map((_, i) => (
          <span key={`perf-b-${i}`} className="w-2 h-1 bg-zinc-600 rounded-2xs shrink-0" />
        ))}
      </div>

      {/* Video Clip Item on Timeline */}
      <div
        onMouseDown={handleMouseDown}
        onDoubleClick={onOpenMonitor}
        style={{
          left: `${clipLeft}px`,
          width: `${clipWidth}px`,
          height: `${height - 10}px`,
        }}
        className={`absolute rounded-lg border flex items-center justify-between px-2.5 cursor-grab active:cursor-grabbing transition-shadow overflow-hidden group ${
          isDragging 
            ? 'bg-red-900/60 border-red-400 shadow-lg shadow-red-500/20 z-20' 
            : 'bg-zinc-900/90 hover:bg-zinc-800/90 border-red-500/40 hover:border-red-400/80 shadow-md'
        }`}
        title="Arraste para mover o offset na timeline | Duplo clique para abrir o monitor de vídeo"
      >
        <div className="flex items-center gap-2 min-w-0">
          {videoTrack.thumbnailUrl ? (
            <img 
              src={videoTrack.thumbnailUrl} 
              alt="" 
              className="w-8 h-6 rounded object-cover border border-zinc-700/80 shrink-0 pointer-events-none" 
            />
          ) : (
            <div className="w-7 h-6 rounded bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0 pointer-events-none">
              <Film size={12} />
            </div>
          )}

          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-100 truncate pointer-events-none">
              {videoTrack.name}
            </p>
            <p className="text-[9px] font-mono text-zinc-400 pointer-events-none">
              {videoTrack.startTime.toFixed(2)}s – {(videoTrack.startTime + videoTrack.duration).toFixed(2)}s
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
          <MoveHorizontal size={13} className="text-zinc-400" />
          <span className="text-[9px] font-mono font-bold text-red-400 bg-red-950/60 px-1 py-0.5 rounded border border-red-900/50">
            {videoTrack.sourceType.toUpperCase()}
          </span>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import { AudioTrack } from '../../types/daw';
import { 
  Edit3, 
  Copy, 
  Scissors, 
  Sliders, 
  VolumeX, 
  Volume2, 
  Mic, 
  Trash2, 
  Upload, 
  Palette,
  Sparkles
} from 'lucide-react';

export interface ContextMenuPosition {
  x: number;
  y: number;
}

interface TrackContextMenuProps {
  track: AudioTrack;
  position: ContextMenuPosition;
  onClose: () => void;
  onRename: () => void;
  onChangeColor: (color: string) => void;
  onDuplicate: (track: AudioTrack) => void;
  onSplit: () => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onToggleMute: (track: AudioTrack) => void;
  onToggleSolo: (track: AudioTrack) => void;
  onToggleArm: (track: AudioTrack) => void;
  onImportAudio: () => void;
  onDelete: (track: AudioTrack) => void;
  selectedCount?: number;
}

const COLOR_OPTIONS = [
  { name: 'Índigo', hex: '#6366f1' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Ciano', hex: '#06b6d4' },
  { name: 'Rosa Neon', hex: '#f43f5e' },
  { name: 'Âmbar', hex: '#f59e0b' },
  { name: 'Púrpura', hex: '#8b5cf6' },
];

export const TrackContextMenu: React.FC<TrackContextMenuProps> = ({
  track,
  position,
  onClose,
  onRename,
  onChangeColor,
  onDuplicate,
  onSplit,
  onOpenPlugins,
  onToggleMute,
  onToggleSolo,
  onToggleArm,
  onImportAudio,
  onDelete,
  selectedCount = 1,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = () => onClose();

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [onClose]);

  // Constrain position within viewport
  const adjustedX = Math.min(position.x, window.innerWidth - 240);
  const adjustedY = Math.min(position.y, window.innerHeight - 380);

  return (
    <div
      ref={menuRef}
      style={{ left: `${adjustedX}px`, top: `${adjustedY}px` }}
      className="fixed z-50 w-56 bg-neutral-900/95 dark:bg-neutral-900/95 backdrop-blur-xl border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 text-xs text-neutral-200 select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Header with track name */}
      <div className="px-3 py-2 border-b border-neutral-800 flex items-center justify-between">
        <span className="font-bold text-white truncate max-w-[150px]">
          {selectedCount > 1 ? `${track.name} (+${selectedCount - 1})` : track.name}
        </span>
        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: track.color }} />
      </div>

      {/* Actions list */}
      <div className="py-1 space-y-0.5">
        <button
          onClick={() => { onRename(); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-neutral-800 text-left transition-colors"
        >
          <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
          <span>Renomear Faixa</span>
        </button>

        <button
          onClick={() => { onOpenPlugins(track); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-neutral-800 text-left transition-colors"
        >
          <Sliders className="w-3.5 h-3.5 text-emerald-400" />
          <span>Abrir Efeitos (Plugins)</span>
        </button>

        <button
          onClick={() => { onDuplicate(track); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-neutral-800 text-left transition-colors"
        >
          <Copy className="w-3.5 h-3.5 text-cyan-400" />
          <span>Duplicar Faixa</span>
        </button>

        <button
          onClick={() => { onSplit(); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-neutral-800 text-left transition-colors"
        >
          <Scissors className="w-3.5 h-3.5 text-amber-400" />
          <span>Cortar no Cursor (Split)</span>
        </button>

        <button
          onClick={() => { onImportAudio(); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-neutral-800 text-left transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-indigo-400" />
          <span>Importar Áudio (.wav/.mp3)</span>
        </button>
      </div>

      {/* Quick State Toggles */}
      <div className="py-1 border-t border-neutral-800 grid grid-cols-3 gap-1 px-1">
        <button
          onClick={() => { onToggleMute(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-bold text-center transition-all ${
            track.isMuted ? 'bg-rose-600 text-white' : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
          title="Silenciar (Mute)"
        >
          MUTE
        </button>

        <button
          onClick={() => { onToggleSolo(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-bold text-center transition-all ${
            track.isSoloed ? 'bg-amber-500 text-neutral-950' : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
          title="Solo"
        >
          SOLO
        </button>

        <button
          onClick={() => { onToggleArm(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-bold text-center transition-all ${
            track.isArmed ? 'bg-red-600 text-white animate-pulse' : 'bg-neutral-800 text-neutral-400 hover:text-white'
          }`}
          title="Armar Gravação"
        >
          REC
        </button>
      </div>

      {/* Palette Color Picker */}
      <div className="py-2 border-t border-neutral-800 px-2.5">
        <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 mb-1.5">
          <Palette className="w-3 h-3 text-neutral-400" />
          <span>Cor da Faixa:</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          {COLOR_OPTIONS.map((c) => (
            <button
              key={c.hex}
              onClick={() => { onChangeColor(c.hex); onClose(); }}
              className="w-5 h-5 rounded-full border border-white/20 transition-transform hover:scale-125 focus:scale-125 shadow-sm"
              style={{ backgroundColor: c.hex }}
              title={c.name}
            />
          ))}
        </div>
      </div>

      {/* Delete button */}
      <div className="pt-1 border-t border-neutral-800">
        <button
          onClick={() => { onDelete(track); onClose(); }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-rose-950/40 text-rose-400 text-left transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{selectedCount > 1 ? `Excluir ${selectedCount} Faixas` : 'Excluir Faixa'}</span>
        </button>
      </div>
    </div>
  );
};

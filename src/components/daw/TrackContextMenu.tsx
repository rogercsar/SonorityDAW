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
  Sparkles,
  FolderPlus,
  FolderMinus,
  Folder,
  Bookmark,
  Music2,
  Image as ImageIcon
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
  onOpenSoundProperties?: (track: AudioTrack) => void;
  onOpenAppearance?: (track: AudioTrack) => void;
  onToggleMute: (track: AudioTrack) => void;
  onToggleSolo: (track: AudioTrack) => void;
  onToggleArm: (track: AudioTrack) => void;
  onImportAudio: () => void;
  onDelete: (track: AudioTrack) => void;
  onGroupTrack?: (track: AudioTrack) => void;
  onUngroupTrack?: (track: AudioTrack) => void;
  existingGroups?: { id: string; name: string; color: string }[];
  onMoveToGroup?: (groupId: string, groupName: string, groupColor: string) => void;
  selectedCount?: number;
  onAddMarker?: () => void;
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
  onOpenSoundProperties,
  onOpenAppearance,
  onToggleMute,
  onToggleSolo,
  onToggleArm,
  onImportAudio,
  onDelete,
  onGroupTrack,
  onUngroupTrack,
  existingGroups = [],
  onMoveToGroup,
  selectedCount = 1,
  onAddMarker,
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
      className="fixed z-50 w-56 bg-zinc-950/80 backdrop-blur-md border border-zinc-900 rounded-xl shadow-2xl p-1 text-xs select-none"
    >
      {/* Header with track name */}
      <div className="px-2.5 py-1.5 border-b border-zinc-900/60 flex items-center justify-between">
        <span className="font-semibold text-zinc-100 truncate max-w-[150px]">
          {selectedCount > 1 ? `${track.name} (+${selectedCount - 1})` : track.name}
        </span>
        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: track.color }} />
      </div>

      {/* Actions list */}
      <div className="py-1 space-y-0.5">
        <button
          onClick={() => { onRename(); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
          <span>Renomear Faixa</span>
        </button>

        {onOpenAppearance && (
          <button
            onClick={() => { onOpenAppearance(track); onClose(); }}
            className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-indigo-400" />
            <span>Alterar Cor e Ícone...</span>
          </button>
        )}

        <button
          onClick={() => { onOpenPlugins(track); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5 text-emerald-400" />
          <span>Abrir Efeitos (Plugins)</span>
        </button>

        {onOpenSoundProperties && (
          <button
            onClick={() => { onOpenSoundProperties(track); onClose(); }}
            className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
          >
            <Music2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>Propriedades Musicais</span>
          </button>
        )}

        <button
          onClick={() => { onDuplicate(track); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5 text-cyan-400" />
          <span>Duplicar Faixa</span>
        </button>

        {onAddMarker && (
          <button
            onClick={() => { onAddMarker(); onClose(); }}
            className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-indigo-400" />
            <span>Adicionar Marcador de Seção</span>
          </button>
        )}

        <button
          onClick={() => { onSplit(); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5 text-amber-400" />
          <span>Cortar no Cursor (Split)</span>
        </button>

        <button
          onClick={() => { onImportAudio(); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-indigo-400" />
          <span>Importar Áudio (.wav/.mp3)</span>
        </button>

        {/* Group Actions */}
        {track.groupId ? (
          <button
            onClick={() => { onUngroupTrack?.(track); onClose(); }}
            className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
          >
            <FolderMinus className="w-3.5 h-3.5 text-rose-400" />
            <span>Remover do Grupo</span>
          </button>
        ) : (
          <button
            onClick={() => { onGroupTrack?.(track); onClose(); }}
            className="w-full px-2 py-1 rounded-lg flex items-center gap-2.5 text-left text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 transition-all cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-violet-400" />
            <span>{selectedCount > 1 ? `Criar Grupo (${selectedCount} Faixas)` : 'Criar Grupo com esta Faixa'}</span>
          </button>
        )}

        {existingGroups.length > 0 && onMoveToGroup && (
          <div className="pt-1 border-t border-zinc-900/60 mt-0.5">
            <div className="px-2 py-0.5 text-[9px] font-semibold text-zinc-500 uppercase tracking-wider">
              Mover para Grupo:
            </div>
            <div className="space-y-0.5 px-0.5 max-h-24 overflow-y-auto">
              {existingGroups.map((g) => {
                const isCurrent = track.groupId === g.id;
                return (
                  <button
                    key={g.id}
                    disabled={isCurrent}
                    onClick={() => { onMoveToGroup(g.id, g.name, g.color); onClose(); }}
                    className={`w-full px-2 py-0.5 rounded text-[10px] flex items-center gap-1.5 text-left transition-colors ${
                      isCurrent
                        ? 'opacity-40 cursor-default bg-zinc-900/30 text-zinc-500'
                        : 'hover:bg-zinc-900/60 text-zinc-400 hover:text-zinc-200 cursor-pointer'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                    <span className="truncate flex-1">{g.name}</span>
                    {isCurrent && <span className="text-[8px] text-violet-400 font-mono">Atual</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Quick State Toggles */}
      <div className="py-1 border-t border-zinc-900/60 grid grid-cols-3 gap-1 px-0.5">
        <button
          onClick={() => { onToggleMute(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-mono font-bold text-center transition-all cursor-pointer uppercase ${
            track.isMuted
              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              : 'bg-zinc-900/40 text-zinc-500 hover:text-zinc-300'
          }`}
          title="Silenciar (Mute)"
        >
          MUTE
        </button>

        <button
          onClick={() => { onToggleSolo(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-mono font-bold text-center transition-all cursor-pointer uppercase ${
            track.isSoloed
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              : 'bg-zinc-900/40 text-zinc-500 hover:text-zinc-300'
          }`}
          title="Solo"
        >
          SOLO
        </button>

        <button
          onClick={() => { onToggleArm(track); onClose(); }}
          className={`py-1 rounded text-[10px] font-mono font-bold text-center transition-all cursor-pointer uppercase ${
            track.isArmed
              ? 'bg-red-600 text-white animate-pulse'
              : 'bg-zinc-900/40 text-zinc-500 hover:text-red-400'
          }`}
          title="Armar Gravação"
        >
          REC
        </button>
      </div>

      {/* Palette Color Picker */}
      <div className="py-1.5 border-t border-zinc-900/60 px-2">
        <div className="flex items-center gap-1.5 text-[9px] text-zinc-500 mb-1">
          <Palette className="w-3 h-3 text-zinc-500" />
          <span>Cor da Faixa:</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          {COLOR_OPTIONS.map((c) => (
            <button
              key={c.hex}
              onClick={() => { onChangeColor(c.hex); onClose(); }}
              className="w-4 h-4 rounded-full border border-white/20 transition-transform hover:scale-125 focus:scale-125 shadow-xs cursor-pointer"
              style={{ backgroundColor: c.hex }}
              title={c.name}
            />
          ))}
        </div>
        {onOpenAppearance && (
          <button
            onClick={() => { onOpenAppearance(track); onClose(); }}
            className="w-full mt-1.5 py-1 px-2 rounded bg-zinc-900/90 hover:bg-zinc-800 text-[10px] text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-zinc-800/80"
          >
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>Mais Cores & Ícones...</span>
          </button>
        )}
      </div>

      {/* Delete button */}
      <div className="pt-0.5 border-t border-zinc-900/60">
        <button
          onClick={() => { onDelete(track); onClose(); }}
          className="w-full px-2 py-1 rounded-lg flex items-center gap-2 hover:bg-rose-950/40 text-rose-400 hover:text-rose-300 text-left transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{selectedCount > 1 ? `Excluir ${selectedCount} Faixas` : 'Excluir Faixa'}</span>
        </button>
      </div>
    </div>
  );
};

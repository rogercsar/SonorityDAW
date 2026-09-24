import React, { useState } from 'react';
import { AudioTrack } from '../../types/daw';
import { Volume2, VolumeX, Sliders, Mic, Trash2, Disc, MoreVertical } from 'lucide-react';
import { useDialog } from '../../context/DialogContext';

interface TrackHeaderProps {
  track: AudioTrack;
  onUpdateTrack: (updated: AudioTrack) => void;
  onDeleteTrack: (trackId: string) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onContextMenu?: (e: React.MouseEvent, track: AudioTrack) => void;
  isSelected: boolean;
  onSelect: () => void;
}

export const TrackHeader: React.FC<TrackHeaderProps> = ({
  track,
  onUpdateTrack,
  onDeleteTrack,
  onOpenPlugins,
  onContextMenu,
  isSelected,
  onSelect,
}) => {
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(track.name);
  const { showConfirm } = useDialog();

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
      `Deseja realmente remover a faixa "${track.name}" da sessão? Todos os blocos e efeitos desta faixa serão apagados.`,
      () => onDeleteTrack(track.id)
    );
  };

  return (
    <div
      onClick={onSelect}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e, track);
        }
      }}
      className={`w-64 h-24 flex-shrink-0 border-b border-r border-neutral-800 p-2.5 flex flex-col justify-between transition-colors select-none ${
        isSelected ? 'bg-neutral-900 border-l-4' : 'bg-neutral-950/70 hover:bg-neutral-900/50'
      }`}
      style={{ borderLeftColor: track.color }}
    >
      {/* Top row: Track Title & Action buttons */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-2 overflow-hidden flex-1">
          <Disc className="w-3.5 h-3.5 flex-shrink-0" style={{ color: track.color }} />
          {isEditingName ? (
            <input
              type="text"
              value={nameVal}
              onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={(e) => e.key === 'Enter' && handleNameBlur()}
              autoFocus
              className="bg-neutral-900 text-xs font-semibold text-white px-1.5 py-0.5 rounded border border-neutral-700 outline-none w-full"
            />
          ) : (
            <span
              onDoubleClick={() => setIsEditingName(true)}
              className="text-xs font-bold text-neutral-200 truncate cursor-pointer hover:text-white"
              title="Clique duas vezes para renomear ou clique com botão direito"
            >
              {track.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* FX Plugin Rack button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenPlugins(track);
            }}
            className="p-1 rounded text-neutral-400 hover:text-indigo-400 hover:bg-neutral-800 transition-colors"
            title="Abrir Efeitos / Plugins"
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>

          {/* Context Menu Trigger Icon */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onContextMenu) onContextMenu(e, track);
            }}
            className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            title="Menu de Ferramentas da Faixa"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>

          {/* Delete Track with Custom Dialog */}
          <button
            onClick={handleDeleteClick}
            className="p-1 rounded text-neutral-500 hover:text-rose-400 hover:bg-neutral-800 transition-colors"
            title="Excluir Faixa"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Middle row: Mute, Solo, Arm buttons */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onUpdateTrack({ ...track, isMuted: !track.isMuted });
          }}
          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all border ${
            track.isMuted
              ? 'btn-led-red text-white border-red-500 shadow-sm'
              : 'bg-neutral-800/90 text-neutral-400 hover:text-white border-neutral-700/60'
          }`}
          title="Mute (Silenciar)"
        >
          M
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onUpdateTrack({ ...track, isSoloed: !track.isSoloed });
          }}
          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all border ${
            track.isSoloed
              ? 'btn-led-amber text-neutral-950 font-black border-amber-400 shadow-sm'
              : 'bg-neutral-800/90 text-neutral-400 hover:text-white border-neutral-700/60'
          }`}
          title="Solo"
        >
          S
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onUpdateTrack({ ...track, isArmed: !track.isArmed });
          }}
          className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition-all border ${
            track.isArmed
              ? 'bg-red-600 text-white animate-pulse border-red-400 shadow-md'
              : 'bg-neutral-800/90 text-neutral-400 hover:text-white border-neutral-700/60'
          }`}
          title="Armar para Gravação"
        >
          <Mic className="w-2.5 h-2.5" />
          REC
        </button>

        <span className="text-[9px] font-mono text-neutral-400 ml-auto font-bold">
          {Math.round(track.volume * 100)}%
        </span>
      </div>

      {/* Bottom row: Quick volume & pan controls */}
      <div className="flex items-center gap-2">
        {track.isMuted ? (
          <VolumeX className="w-3 h-3 text-rose-500 flex-shrink-0" />
        ) : (
          <Volume2 className="w-3 h-3 text-neutral-400 flex-shrink-0" />
        )}
        <input
          type="range"
          min="0"
          max="1.5"
          step="0.01"
          value={track.volume}
          onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
          onClick={(e) => e.stopPropagation()}
          className="w-full h-1.5 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
          title={`Volume: ${Math.round(track.volume * 100)}%`}
        />
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="text-[8px] font-mono text-neutral-500 font-bold">P</span>
          <input
            type="range"
            min="-1"
            max="1"
            step="0.05"
            value={track.pan}
            onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
            onClick={(e) => e.stopPropagation()}
            className="w-12 h-1.5 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            title={`Pan: ${track.pan === 0 ? 'C' : track.pan < 0 ? `L${Math.abs(Math.round(track.pan * 100))}` : `R${Math.round(track.pan * 100)}`}`}
          />
        </div>
      </div>
    </div>
  );
};

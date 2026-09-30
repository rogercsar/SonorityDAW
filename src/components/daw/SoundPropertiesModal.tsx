import React, { useState } from 'react';
import { X, Music2, Check } from 'lucide-react';
import { AudioTrack } from '../../types/daw';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface SoundPropertiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  track: AudioTrack;
  onUpdateTrack: (updated: AudioTrack) => void;
}

export const SoundPropertiesModal: React.FC<SoundPropertiesModalProps> = ({
  isOpen,
  onClose,
  track,
  onUpdateTrack,
}) => {
  useEscapeKey(onClose, isOpen);

  const [trackBpmDraft, setTrackBpmDraft] = useState(track.bpm?.toString() || '');

  React.useEffect(() => {
    if (isOpen) {
      setTrackBpmDraft(track.bpm?.toString() || '');
    }
  }, [isOpen, track]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in select-none"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Propriedades musicais: ${track.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-zinc-950 border border-zinc-800 shadow-2xl rounded-2xl p-5 overflow-hidden"
      >
        <header className="flex items-center justify-between mb-4 border-b border-zinc-900 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-950/60 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <Music2 size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-100">Propriedades Musicais</h3>
              <p className="text-[11px] text-zinc-500 truncate">{track.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Fechar (Esc)"
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-300">
              Tonalidade
              <select
                value={track.musicalKey || ''}
                onChange={(e) => onUpdateTrack({ ...track, musicalKey: e.target.value || undefined })}
                className="h-8 bg-zinc-900 border border-zinc-800 rounded-lg px-2 text-xs text-zinc-100 focus:outline-none focus:border-cyan-500 cursor-pointer"
              >
                <option value="">Automática</option>
                {['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map((key) => (
                  <option key={key} value={key}>{key}</option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-300">
              Escala
              <select
                value={track.musicalScale || ''}
                onChange={(e) => onUpdateTrack({ ...track, musicalScale: (e.target.value || undefined) as AudioTrack['musicalScale'] })}
                className="h-8 bg-zinc-900 border border-zinc-800 rounded-lg px-2 text-xs text-zinc-100 focus:outline-none focus:border-cyan-500 cursor-pointer"
              >
                <option value="">Automática</option>
                <option value="major">Maior</option>
                <option value="minor">Menor</option>
                <option value="chromatic">Cromática</option>
                <option value="pentatonic">Pentatônica</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-300">
            BPM Específico da Faixa
            <input
              type="number"
              min={20}
              max={300}
              step={1}
              value={trackBpmDraft}
              placeholder="Usar andamento BPM do projeto"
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
              className="h-8 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-cyan-500"
            />
            <span className="text-[10px] text-zinc-500">Deixe em branco para seguir o metrônomo global do projeto.</span>
          </label>
        </div>

        <div className="mt-5 pt-3 border-t border-zinc-900 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-500 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Check size={14} />
            <span>Concluir</span>
          </button>
        </div>
      </section>
    </div>
  );
};

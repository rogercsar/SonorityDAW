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

          {/* Elastic Pitch & Warp nos clipes da faixa */}
          {track.clips && track.clips.length > 0 && (
            <div className="pt-2 border-t border-zinc-900 space-y-2.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-300">
                  Afinação ({Math.round(((track.clips[0]?.detune ?? 0) / 100))} st)
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={Math.round((track.clips[0]?.detune ?? 0) / 100)}
                    onChange={(e) => {
                      const detune = Number(e.target.value) * 100;
                      onUpdateTrack({
                        ...track,
                        clips: track.clips.map((c) => ({ ...c, detune })),
                      });
                    }}
                    className="accent-cyan-500 cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-300">
                  Velocidade ({(track.clips[0]?.playbackRate ?? 1).toFixed(2)}x)
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={track.clips[0]?.playbackRate ?? 1}
                    onChange={(e) => {
                      const playbackRate = Number(e.target.value);
                      onUpdateTrack({
                        ...track,
                        clips: track.clips.map((c) => ({ ...c, playbackRate })),
                      });
                    }}
                    className="accent-cyan-500 cursor-pointer"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  const threshold = 0.0056; // ~ -45 dBFS
                  const trimmedClips = track.clips.map((c) => {
                    const buf = c.audioBuffer;
                    if (!buf) return c;
                    const ch = buf.getChannelData(0);
                    const sr = buf.sampleRate;
                    const startSample = Math.max(0, Math.floor((c.offset || 0) * sr));
                    const endSample = Math.min(ch.length, Math.floor(((c.offset || 0) + c.duration) * sr));
                    let firstNonSilent = startSample;
                    while (firstNonSilent < endSample && Math.abs(ch[firstNonSilent]) < threshold) {
                      firstNonSilent++;
                    }
                    let lastNonSilent = endSample - 1;
                    while (lastNonSilent > firstNonSilent && Math.abs(ch[lastNonSilent]) < threshold) {
                      lastNonSilent--;
                    }
                    const pad = Math.floor(0.03 * sr);
                    const newStartSample = Math.max(startSample, firstNonSilent - pad);
                    const newEndSample = Math.min(endSample, lastNonSilent + pad);
                    const deltaStart = (newStartSample - startSample) / sr;
                    const newDur = Math.max(0.05, (newEndSample - newStartSample) / sr);
                    return {
                      ...c,
                      startTime: c.startTime + deltaStart,
                      offset: (c.offset || 0) + deltaStart,
                      duration: newDur,
                    };
                  });
                  onUpdateTrack({ ...track, clips: trimmedClips });
                }}
                className="w-full py-1.5 rounded-lg text-[11px] font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-cyan-300 transition-colors cursor-pointer"
              >
                ✂ Limpar Silêncios das Pontas (Strip Silence -45 dBFS)
              </button>
            </div>
          )}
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

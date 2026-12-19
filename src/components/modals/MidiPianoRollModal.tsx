import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Play, Square, Grid, Music, Drum, Trash2 } from 'lucide-react';
import { AudioTrack, AudioClip, MidiNoteEvent } from '../../types/daw';
import { companionService } from '../../services/companionService';

interface MidiPianoRollModalProps {
  isOpen: boolean;
  track: AudioTrack | null;
  clip: AudioClip | null;
  bpm: number;
  onClose: () => void;
  onSaveClipNotes: (trackId: string, clipId: string, notes: MidiNoteEvent[]) => void;
}

const GM_DRUM_MAP: Record<number, string> = {
  35: 'Acoustic Kick',
  36: 'Kick (Bumbo)',
  37: 'Side Stick',
  38: 'Snare (Caixa)',
  39: 'Hand Clap',
  40: 'Snare Rim',
  41: 'Low Floor Tom',
  42: 'Closed Hi-Hat',
  43: 'High Floor Tom',
  44: 'Pedal Hi-Hat',
  45: 'Low Tom',
  46: 'Open Hi-Hat',
  47: 'Low-Mid Tom',
  48: 'Hi-Mid Tom',
  49: 'Crash Cymbal 1',
  50: 'High Tom',
  51: 'Ride Cymbal 1',
  52: 'Chinese Cymbal',
  53: 'Ride Bell',
  54: 'Tambourine',
  55: 'Splash Cymbal',
  56: 'Cowbell',
  57: 'Crash Cymbal 2',
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function formatMidiNote(n: number): string {
  const name = NOTE_NAMES[((n % 12) + 12) % 12];
  const octave = Math.floor(n / 12) - 1;
  return `${name}${octave}`;
}

export const MidiPianoRollModal: React.FC<MidiPianoRollModalProps> = ({
  isOpen,
  track,
  clip,
  bpm,
  onClose,
  onSaveClipNotes,
}) => {
  const isLikelyDrums = useMemo(() => {
    const s = `${track?.name || ''} ${track?.instrumentPlugin?.name || ''} ${track?.icon || ''}`.toLowerCase();
    return s.includes('drum') || s.includes('bateria') || s.includes('avl') || s.includes('pearl') || s.includes('ssd') || s.includes('kit');
  }, [track]);

  const [drumMode, setDrumMode] = useState<boolean>(isLikelyDrums);
  const [gridDiv, setGridDiv] = useState<4 | 8 | 16>(16);
  const [notes, setNotes] = useState<MidiNoteEvent[]>([]);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [playheadStep, setPlayheadStep] = useState<number | null>(null);
  const previewTimersRef = useRef<number[]>([]);

  useEffect(() => {
    setDrumMode(isLikelyDrums);
  }, [isLikelyDrums, track?.id]);

  useEffect(() => {
    if (clip) {
      setNotes(Array.isArray(clip.midiNotes) ? [...clip.midiNotes] : []);
    } else {
      setNotes([]);
    }
  }, [clip]);

  useEffect(() => {
    return () => {
      previewTimersRef.current.forEach((id) => window.clearTimeout(id));
      previewTimersRef.current = [];
    };
  }, []);

  if (!isOpen || !track || !clip) return null;

  const beatSec = 60 / Math.max(20, Math.min(300, bpm || 120));
  const stepSec = beatSec * (4 / gridDiv);
  const totalDuration = Math.max(beatSec * 4, clip.duration || beatSec * 4);
  const numSteps = Math.max(16, Math.min(128, Math.ceil(totalDuration / stepSec)));

  const rows: number[] = drumMode
    ? [57, 55, 53, 51, 49, 50, 48, 47, 45, 43, 41, 46, 44, 42, 40, 38, 37, 36, 35]
    : Array.from({ length: 37 }, (_, i) => 72 - i); // C5 down to C2

  const auditionNote = (midiNote: number, vel = 105) => {
    companionService.sendTrackMidi(track.id, 0x90, midiNote, vel);
    window.setTimeout(() => {
      companionService.sendTrackMidi(track.id, 0x80, midiNote, 0);
    }, 180);
  };

  const handleToggleCell = (midiNote: number, stepIdx: number) => {
    const tStart = Number((stepIdx * stepSec).toFixed(4));
    const tol = stepSec * 0.45;
    const existingIdx = notes.findIndex(
      (n) => n.note === midiNote && Math.abs(n.startTime - tStart) <= tol
    );
    let next: MidiNoteEvent[];
    if (existingIdx >= 0) {
      next = notes.filter((_, i) => i !== existingIdx);
    } else {
      auditionNote(midiNote);
      next = [
        ...notes,
        {
          id: `mn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          note: midiNote,
          velocity: 105,
          startTime: tStart,
          duration: Number((stepSec * 0.9).toFixed(4)),
          channel: 1,
        },
      ];
    }
    setNotes(next);
    onSaveClipNotes(track.id, clip.id, next);
  };

  const handleQuantize = (div: 4 | 8 | 16) => {
    const qStep = beatSec * (4 / div);
    const quantized = notes.map((n) => ({
      ...n,
      startTime: Number((Math.round(n.startTime / qStep) * qStep).toFixed(4)),
    }));
    setNotes(quantized);
    onSaveClipNotes(track.id, clip.id, quantized);
  };

  const handleClearAll = () => {
    setNotes([]);
    onSaveClipNotes(track.id, clip.id, []);
  };

  const stopPreview = () => {
    previewTimersRef.current.forEach((id) => window.clearTimeout(id));
    previewTimersRef.current = [];
    setIsPlayingPreview(false);
    setPlayheadStep(null);
  };

  const startPreview = () => {
    stopPreview();
    setIsPlayingPreview(true);
    const loopDurMs = numSteps * stepSec * 1000;

    for (let s = 0; s < numSteps; s++) {
      const tid = window.setTimeout(() => setPlayheadStep(s), s * stepSec * 1000);
      previewTimersRef.current.push(tid);
    }

    notes.forEach((n) => {
      const onMs = Math.max(0, n.startTime * 1000);
      const offMs = onMs + Math.max(60, n.duration * 1000);
      if (onMs < loopDurMs) {
        previewTimersRef.current.push(
          window.setTimeout(() => {
            companionService.sendTrackMidi(track.id, 0x90, n.note, n.velocity);
          }, onMs)
        );
        previewTimersRef.current.push(
          window.setTimeout(() => {
            companionService.sendTrackMidi(track.id, 0x80, n.note, 0);
          }, offMs)
        );
      }
    });

    previewTimersRef.current.push(
      window.setTimeout(() => {
        stopPreview();
      }, loopDurMs + 50)
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              {drumMode ? <Drum className="w-4 h-4" /> : <Music className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-100 truncate">
                {drumMode ? 'Drum Map' : 'Piano Roll'} — {track.name} ({clip.name})
              </h3>
              <p className="text-[10px] font-mono text-zinc-500">
                {notes.length} nota(s) · {bpm} BPM · Clique nas células para adicionar/remover notas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={isPlayingPreview ? stopPreview : startPreview}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                isPlayingPreview
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {isPlayingPreview ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlayingPreview ? 'Parar' : 'Ouvir Padrão'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrumMode((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 cursor-pointer"
            >
              {drumMode ? <Music className="w-3.5 h-3.5 text-indigo-400" /> : <Drum className="w-3.5 h-3.5 text-amber-400" />}
              <span>{drumMode ? 'Modo Piano' : 'Modo Bateria'}</span>
            </button>

            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
              <Grid className="w-3.5 h-3.5 text-zinc-500 mx-1.5" />
              {([4, 8, 16] as const).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setGridDiv(div)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                    gridDiv === div
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  1/{div}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleQuantize(gridDiv)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 cursor-pointer"
              title="Alinhar todas as notas ao grid selecionado"
            >
              Quantizar 1/{gridDiv}
            </button>

            <button
              type="button"
              onClick={handleClearAll}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-zinc-800 cursor-pointer"
              title="Limpar todas as notas"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                stopPreview();
                onClose();
              }}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-auto bg-zinc-950 p-3">
          <div className="inline-block min-w-full border border-zinc-800 rounded-lg overflow-hidden">
            {rows.map((midiNote) => {
              const isBlackKey = !drumMode && [1, 3, 6, 8, 10].includes(((midiNote % 12) + 12) % 12);
              const label = drumMode
                ? `${midiNote} · ${GM_DRUM_MAP[midiNote] || formatMidiNote(midiNote)}`
                : formatMidiNote(midiNote);
              return (
                <div key={midiNote} className="flex items-center border-b border-zinc-900 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => auditionNote(midiNote)}
                    className={`w-40 flex-shrink-0 px-2.5 py-1 text-left text-[10px] font-mono border-r border-zinc-800 truncate cursor-pointer hover:bg-indigo-600/20 ${
                      isBlackKey ? 'bg-zinc-900 text-zinc-400' : 'bg-zinc-950 text-zinc-200 font-semibold'
                    }`}
                    title={`Ouvir ${label}`}
                  >
                    {label}
                  </button>
                  <div className="flex flex-1">
                    {Array.from({ length: numSteps }, (_, stepIdx) => {
                      const tStart = stepIdx * stepSec;
                      const tol = stepSec * 0.45;
                      const hasNote = notes.some(
                        (n) => n.note === midiNote && Math.abs(n.startTime - tStart) <= tol
                      );
                      const isBeatStart = stepIdx % (gridDiv / 4) === 0;
                      const isPlayhead = playheadStep === stepIdx;
                      return (
                        <button
                          key={stepIdx}
                          type="button"
                          onClick={() => handleToggleCell(midiNote, stepIdx)}
                          className={`w-7 h-6 flex-shrink-0 border-r transition-colors cursor-pointer ${
                            isBeatStart ? 'border-zinc-700' : 'border-zinc-900/80'
                          } ${
                            hasNote
                              ? drumMode
                                ? 'bg-amber-500 hover:bg-amber-400'
                                : 'bg-indigo-500 hover:bg-indigo-400'
                              : isPlayhead
                              ? 'bg-emerald-500/25'
                              : isBlackKey
                              ? 'bg-zinc-900/50 hover:bg-zinc-800/70'
                              : 'bg-zinc-950 hover:bg-zinc-900'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface KeyConfig {
  midiOffset: number; // 0 to 11 (C to B)
  noteName: string;
  isBlack: boolean;
  keyChar?: string;
}

const OCTAVE_KEYS: KeyConfig[] = [
  { midiOffset: 0, noteName: 'C', isBlack: false, keyChar: 'a' },
  { midiOffset: 1, noteName: 'C#', isBlack: true, keyChar: 'w' },
  { midiOffset: 2, noteName: 'D', isBlack: false, keyChar: 's' },
  { midiOffset: 3, noteName: 'D#', isBlack: true, keyChar: 'e' },
  { midiOffset: 4, noteName: 'E', isBlack: false, keyChar: 'd' },
  { midiOffset: 5, noteName: 'F', isBlack: false, keyChar: 'f' },
  { midiOffset: 6, noteName: 'F#', isBlack: true, keyChar: 't' },
  { midiOffset: 7, noteName: 'G', isBlack: false, keyChar: 'g' },
  { midiOffset: 8, noteName: 'G#', isBlack: true, keyChar: 'y' },
  { midiOffset: 9, noteName: 'A', isBlack: false, keyChar: 'h' },
  { midiOffset: 10, noteName: 'A#', isBlack: true, keyChar: 'u' },
  { midiOffset: 11, noteName: 'B', isBlack: false, keyChar: 'j' },
];

interface MiniKeyboardProps {
  color?: string;
  onNoteOn: (note: number, velocity?: number) => void;
  onNoteOff: (note: number) => void;
  activeNotes?: Set<number>;
  numOctaves?: number;
  initialOctave?: number;
}

export function MiniKeyboard({
  color = '#6366f1',
  onNoteOn,
  onNoteOff,
  activeNotes = new Set(),
  numOctaves = 2,
  initialOctave = 4, // C4 = 60
}: MiniKeyboardProps) {
  const [baseOctave, setBaseOctave] = useState(initialOctave);
  const [playingNotes, setPlayingNotes] = useState<Set<number>>(new Set());
  const [isMouseDown, setIsMouseDown] = useState(false);

  const startNote = useCallback(
    (note: number) => {
      setPlayingNotes((prev) => new Set(prev).add(note));
      onNoteOn(note, 100);
    },
    [onNoteOn]
  );

  const stopNote = useCallback(
    (note: number) => {
      setPlayingNotes((prev) => {
        const next = new Set(prev);
        next.delete(note);
        return next;
      });
      onNoteOff(note);
    },
    [onNoteOff]
  );

  // Mapeamento teclado QWERTY
  useEffect(() => {
    const keyToNote = new Map<string, number>();
    const baseMidi = (baseOctave + 1) * 12; // C4 = 60 when octave 4

    OCTAVE_KEYS.forEach((k) => {
      if (k.keyChar) keyToNote.set(k.keyChar, baseMidi + k.midiOffset);
    });
    // Segunda oitava no teclado (K, O, L, P, Ç)
    keyToNote.set('k', baseMidi + 12); // C5
    keyToNote.set('o', baseMidi + 13); // C#5
    keyToNote.set('l', baseMidi + 14); // D5
    keyToNote.set('p', baseMidi + 15); // D#5

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toLowerCase();
      const note = keyToNote.get(key);
      if (note !== undefined && !e.repeat && !playingNotes.has(note)) {
        startNote(note);
      }
      if (key === 'z') setBaseOctave((o) => Math.max(1, o - 1));
      if (key === 'x') setBaseOctave((o) => Math.min(7, o + 1));
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toLowerCase();
      const note = keyToNote.get(key);
      if (note !== undefined) {
        stopNote(note);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [baseOctave, startNote, stopNote, playingNotes]);

  // Lista de teclas para renderizar (2 oitavas + C final)
  const renderedKeys: { note: number; name: string; isBlack: boolean; keyChar?: string }[] = [];
  for (let oct = 0; oct < numOctaves; oct++) {
    const octaveMidi = (baseOctave + oct + 1) * 12;
    OCTAVE_KEYS.forEach((k) => {
      renderedKeys.push({
        note: octaveMidi + k.midiOffset,
        name: `${k.noteName}${baseOctave + oct}`,
        isBlack: k.isBlack,
        keyChar: oct === 0 ? k.keyChar : undefined,
      });
    });
  }
  // Tecla C final
  const finalMidi = (baseOctave + numOctaves + 1) * 12;
  renderedKeys.push({
    note: finalMidi,
    name: `C${baseOctave + numOctaves}`,
    isBlack: false,
    keyChar: 'k',
  });

  const whiteKeys = renderedKeys.filter((k) => !k.isBlack);

  return (
    <div
      className="flex flex-col gap-2 p-3 bg-neutral-950/80 rounded-xl border border-neutral-800 select-none"
      onMouseUp={() => setIsMouseDown(false)}
      onMouseLeave={() => {
        setIsMouseDown(false);
        playingNotes.forEach((n) => stopNote(n));
      }}
    >
      {/* Controles de Oitava */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
            Teclado Virtual
          </span>
          <span className="text-[9px] font-mono text-neutral-600 bg-neutral-900 px-1.5 py-0.5 rounded border border-neutral-800">
            [Z/X] Mudar Oitava • [A-K] Tocar
          </span>
        </div>

        <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.max(1, o - 1))}
            disabled={baseOctave <= 1}
            className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Oitava abaixo (Z)"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>
          <span className="text-[10px] font-mono font-bold text-neutral-300 px-1 min-w-[50px] text-center">
            OIT {baseOctave} (C{baseOctave})
          </span>
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.min(7, o + 1))}
            disabled={baseOctave >= 7}
            className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Oitava acima (X)"
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Teclas de Piano */}
      <div className="relative h-28 w-full flex bg-neutral-900 rounded-lg overflow-hidden border border-neutral-800/80 shadow-inner">
        {/* Teclas Brancas */}
        {whiteKeys.map((k) => {
          const isPressed = playingNotes.has(k.note) || activeNotes.has(k.note);
          return (
            <button
              key={k.note}
              type="button"
              onMouseDown={() => {
                setIsMouseDown(true);
                startNote(k.note);
              }}
              onMouseEnter={() => {
                if (isMouseDown) startNote(k.note);
              }}
              onMouseLeave={() => {
                if (isMouseDown) stopNote(k.note);
              }}
              onMouseUp={() => stopNote(k.note)}
              className={`flex-1 h-full flex flex-col justify-end items-center pb-1.5 border-r border-neutral-300/20 transition-all cursor-pointer relative ${
                isPressed
                  ? 'bg-neutral-300 shadow-inner'
                  : 'bg-gradient-to-b from-neutral-100 to-neutral-200 hover:from-neutral-50 hover:to-neutral-100'
              }`}
              style={{
                backgroundColor: isPressed ? color : undefined,
              }}
            >
              {k.keyChar && (
                <span className="text-[8px] font-mono font-bold text-neutral-500 uppercase mb-0.5">
                  {k.keyChar}
                </span>
              )}
              <span className="text-[8px] font-mono font-medium text-neutral-400 leading-none">
                {k.name}
              </span>
            </button>
          );
        })}

        {/* Teclas Pretas sobrepostas */}
        <div className="absolute inset-x-0 top-0 h-[62%] pointer-events-none flex">
          {whiteKeys.map((wk, idx) => {
            // Nem toda tecla branca tem tecla preta à direita (B e E não têm C# e F# logo grudados antes da próxima branca)
            const noteMod = wk.note % 12;
            const hasBlack = [0, 2, 5, 7, 9].includes(noteMod); // C, D, F, G, A
            if (!hasBlack || idx === whiteKeys.length - 1) {
              return <div key={`spacer-${wk.note}`} className="flex-1 pointer-events-none" />;
            }

            const blackNote = wk.note + 1;
            const blackKeyObj = renderedKeys.find((k) => k.note === blackNote);
            const isBlackPressed =
              playingNotes.has(blackNote) || activeNotes.has(blackNote);

            return (
              <div key={`container-${wk.note}`} className="flex-1 relative flex justify-end">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setIsMouseDown(true);
                    startNote(blackNote);
                  }}
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    if (isMouseDown) startNote(blackNote);
                  }}
                  onMouseLeave={(e) => {
                    e.stopPropagation();
                    if (isMouseDown) stopNote(blackNote);
                  }}
                  onMouseUp={(e) => {
                    e.stopPropagation();
                    stopNote(blackNote);
                  }}
                  className={`absolute right-[-28%] top-0 w-[56%] h-full rounded-b-md z-20 pointer-events-auto border-x border-b border-black flex flex-col justify-end items-center pb-1 transition-all ${
                    isBlackPressed
                      ? 'shadow-inner'
                      : 'bg-gradient-to-b from-neutral-800 to-neutral-950 hover:from-neutral-750 hover:to-neutral-900 shadow-md'
                  }`}
                  style={{
                    backgroundColor: isBlackPressed ? color : undefined,
                    boxShadow: isBlackPressed ? `0 0 10px ${color}` : undefined,
                  }}
                >
                  {blackKeyObj?.keyChar && (
                    <span className="text-[7px] font-mono font-bold text-neutral-400 uppercase">
                      {blackKeyObj.keyChar}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

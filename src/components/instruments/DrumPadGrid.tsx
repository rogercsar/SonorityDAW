import React, { useState, useCallback, useEffect } from 'react';

interface PadConfig {
  id: number;
  note: number;
  name: string;
  sub: string;
  keyLabel: string;
}

const DRUM_PADS: PadConfig[] = [
  // Linha 1 (Superior)
  { id: 12, note: 48, name: 'Hi Tom', sub: 'C2', keyLabel: '1' },
  { id: 13, note: 49, name: 'Crash', sub: 'C#2', keyLabel: '2' },
  { id: 14, note: 51, name: 'Ride', sub: 'D#2', keyLabel: '3' },
  { id: 15, note: 55, name: 'Splash', sub: 'G2', keyLabel: '4' },

  // Linha 2
  { id: 8, note: 43, name: 'Mid Tom', sub: 'G1', keyLabel: 'Q' },
  { id: 9, note: 45, name: 'Low Tom', sub: 'A1', keyLabel: 'W' },
  { id: 10, note: 42, name: 'Closed Hat', sub: 'F#1', keyLabel: 'E' },
  { id: 11, note: 46, name: 'Open Hat', sub: 'A#1', keyLabel: 'R' },

  // Linha 3
  { id: 4, note: 38, name: 'Snare 1', sub: 'D1', keyLabel: 'A' },
  { id: 5, note: 40, name: 'Snare 2', sub: 'E1', keyLabel: 'S' },
  { id: 6, note: 37, name: 'Rimshot', sub: 'C#1', keyLabel: 'D' },
  { id: 7, note: 39, name: 'Hand Clap', sub: 'D#1', keyLabel: 'F' },

  // Linha 4 (Inferior - Mais acessível)
  { id: 0, note: 36, name: 'Kick 808', sub: 'C1', keyLabel: 'Z' },
  { id: 1, note: 35, name: 'Sub Kick', sub: 'B0', keyLabel: 'X' },
  { id: 2, note: 41, name: 'Floor Tom', sub: 'F1', keyLabel: 'C' },
  { id: 3, note: 44, name: 'Pedal Hat', sub: 'G#1', keyLabel: 'V' },
];

interface DrumPadGridProps {
  color?: string;
  onNoteOn: (note: number, velocity?: number) => void;
  onNoteOff: (note: number) => void;
  activeNotes?: Set<number>;
}

export function DrumPadGrid({
  color = '#ef4444',
  onNoteOn,
  onNoteOff,
  activeNotes = new Set(),
}: DrumPadGridProps) {
  const [pressedPads, setPressedPads] = useState<Set<number>>(new Set());

  const triggerPad = useCallback(
    (pad: PadConfig, velocity = 110) => {
      setPressedPads((prev) => new Set(prev).add(pad.note));
      onNoteOn(pad.note, velocity);
    },
    [onNoteOn]
  );

  const releasePad = useCallback(
    (pad: PadConfig) => {
      setPressedPads((prev) => {
        const next = new Set(prev);
        next.delete(pad.note);
        return next;
      });
      onNoteOff(pad.note);
    },
    [onNoteOff]
  );

  // Mapeamento de teclado de computador para os pads
  useEffect(() => {
    const keyMap = new Map<string, PadConfig>();
    DRUM_PADS.forEach((p) => keyMap.set(p.keyLabel.toLowerCase(), p));

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignora digitação em inputs
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toLowerCase();
      const pad = keyMap.get(key);
      if (pad && !e.repeat && !pressedPads.has(pad.note)) {
        triggerPad(pad, 115);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toLowerCase();
      const pad = keyMap.get(key);
      if (pad) {
        releasePad(pad);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [triggerPad, releasePad, pressedPads]);

  return (
    <div className="flex flex-col gap-2 p-3 bg-neutral-950/80 rounded-xl border border-neutral-800">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
            Drum Pad Controller
          </span>
          <span className="text-[9px] font-mono text-neutral-600 bg-neutral-900 px-1.5 py-0.5 rounded border border-neutral-800">
            Teclado [Z-V] / [A-F] / [Q-R] / [1-4]
          </span>
        </div>
        <span className="text-[9px] font-mono text-neutral-500">16 Pads • Velocity 110</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {DRUM_PADS.map((pad) => {
          const isActive = pressedPads.has(pad.note) || activeNotes.has(pad.note);
          return (
            <button
              key={pad.id}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                triggerPad(pad, 115);
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                releasePad(pad);
              }}
              onPointerCancel={() => releasePad(pad)}
              className={`relative h-18 rounded-lg p-2 flex flex-col justify-between items-start transition-all duration-75 select-none overflow-hidden border ${
                isActive
                  ? 'scale-[0.97] shadow-lg ring-2'
                  : 'bg-neutral-900/90 hover:bg-neutral-850 hover:border-neutral-700 shadow-md'
              }`}
              style={{
                borderColor: isActive ? color : undefined,
                backgroundColor: isActive ? `${color}33` : undefined,
                boxShadow: isActive ? `0 0 16px ${color}66` : undefined,
              }}
            >
              {/* Indicador de LED */}
              <div className="w-full flex items-center justify-between">
                <span className="text-[9px] font-black font-mono text-neutral-400 bg-neutral-950/70 px-1 rounded">
                  {pad.keyLabel}
                </span>
                <div
                  className="w-1.5 h-1.5 rounded-full transition-colors"
                  style={{
                    backgroundColor: isActive ? color : '#3f3f46',
                    boxShadow: isActive ? `0 0 6px ${color}` : undefined,
                  }}
                />
              </div>

              {/* Nome do Som e Nota */}
              <div className="w-full text-left">
                <div className="text-[11px] font-bold text-neutral-100 truncate leading-tight">
                  {pad.name}
                </div>
                <div className="text-[9px] font-mono text-neutral-400 leading-tight">
                  {pad.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

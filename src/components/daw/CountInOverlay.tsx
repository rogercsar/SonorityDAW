import React from 'react';
import { X } from 'lucide-react';

interface CountInOverlayProps {
  currentBeat: number; // 4, 3, 2, 1
  totalBeats?: number; // 4
  bpm: number;
  onCancel: () => void;
}

export const CountInOverlay: React.FC<CountInOverlayProps> = ({
  currentBeat,
  totalBeats = 4,
  bpm,
  onCancel,
}) => {
  const isFinalBeat = currentBeat === 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] pointer-events-auto select-none animate-in fade-in duration-100"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative flex flex-col items-center justify-center p-5 rounded-2xl bg-zinc-950/95 border border-zinc-800 shadow-2xl text-center w-48 overflow-hidden">
        {/* Glow sutil */}
        <div
          className={`absolute -inset-4 opacity-20 blur-xl rounded-full transition-all duration-200 pointer-events-none ${
            isFinalBeat ? 'bg-rose-500' : 'bg-indigo-500'
          }`}
        />

        {/* Dígito Central Minimalista */}
        <div className="relative my-1 flex items-center justify-center w-24 h-24">
          <span
            key={`beat-${currentBeat}`}
            className={`text-6xl font-black font-mono tracking-tighter leading-none select-none transition-transform duration-75 animate-in zoom-in-75 ${
              isFinalBeat ? 'text-rose-500 scale-110' : 'text-white'
            }`}
          >
            {currentBeat}
          </span>
        </div>

        {/* 4 Indicadores discretos */}
        <div className="relative flex items-center justify-center gap-1.5 mb-3">
          {Array.from({ length: totalBeats }, (_, i) => {
            const beatNumber = totalBeats - i;
            const isPassedOrCurrent = currentBeat <= beatNumber;
            const isCurrent = currentBeat === beatNumber;

            return (
              <div
                key={i}
                className={`w-2 h-2 rounded-full transition-all duration-100 ${
                  isCurrent
                    ? 'scale-125 bg-rose-500'
                    : isPassedOrCurrent
                    ? 'bg-zinc-400'
                    : 'bg-zinc-800'
                }`}
              />
            );
          })}
        </div>

        {/* Botão Cancelar compacto */}
        <button
          onClick={onCancel}
          className="relative inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-medium text-zinc-400 hover:text-zinc-200 bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
          <span>Cancelar (Esc)</span>
        </button>
      </div>
    </div>
  );
};

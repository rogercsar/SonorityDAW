import React from 'react';
import { Circle, X, Clock, Radio } from 'lucide-react';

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
  // Cores dinâmicas para o impacto visual da contagem (Amber no início, Rose/Vermelho no beat 1 final)
  const isFinalBeat = currentBeat === 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm pointer-events-auto select-none animate-in fade-in duration-150"
      onClick={(e) => {
        // Se clicar no fundo, não cancela acidentalmente a menos que clique no botão
        e.stopPropagation();
      }}
    >
      <div className="relative flex flex-col items-center justify-center p-8 rounded-3xl bg-zinc-950/90 border border-zinc-800/80 shadow-2xl shadow-rose-950/40 text-center max-w-sm w-full mx-4 overflow-hidden">
        {/* Glow de fundo pulsante */}
        <div
          className={`absolute -inset-10 opacity-30 blur-3xl rounded-full transition-all duration-300 pointer-events-none ${
            isFinalBeat
              ? 'bg-rose-500 scale-125'
              : currentBeat === 4
              ? 'bg-amber-400 scale-100'
              : 'bg-orange-500 scale-110'
          }`}
        />

        {/* Top Header Badge */}
        <div className="relative flex items-center gap-2 px-3 py-1 mb-6 rounded-full bg-zinc-900/80 border border-zinc-700/60 shadow-inner">
          <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
          <span className="text-[11px] font-bold tracking-widest text-zinc-300 uppercase">
            Count-in • Gravando em Breve
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-amber-400 font-semibold">
            {bpm} BPM
          </span>
        </div>

        {/* Grande Dígito Central com Animação de Batida */}
        <div className="relative my-2 flex items-center justify-center w-36 h-36">
          {/* Anéis de pulso concêntricos */}
          <div
            key={`ring-${currentBeat}`}
            className={`absolute inset-0 rounded-full border-2 animate-ping duration-500 pointer-events-none opacity-40 ${
              isFinalBeat ? 'border-rose-500' : 'border-amber-400'
            }`}
          />
          <div
            className={`absolute inset-1 rounded-full border border-dashed transition-all duration-200 ${
              isFinalBeat
                ? 'border-rose-500/70 bg-rose-950/20'
                : 'border-amber-400/50 bg-amber-950/20'
            }`}
          />

          {/* O número piscando e crescendo a cada beat */}
          <span
            key={`beat-${currentBeat}`}
            className={`text-8xl font-black font-mono tracking-tighter leading-none select-none transition-transform duration-100 scale-110 animate-in zoom-in-75 drop-shadow-[0_0_25px_rgba(244,63,94,0.4)] ${
              isFinalBeat
                ? 'text-rose-500'
                : currentBeat === 4
                ? 'text-amber-400'
                : 'text-amber-300'
            }`}
          >
            {currentBeat}
          </span>
        </div>

        {/* 4 Indicadores de Batida (Dots / Steps) */}
        <div className="relative flex items-center justify-center gap-3 my-4">
          {Array.from({ length: totalBeats }, (_, i) => {
            const beatNumber = totalBeats - i; // 4, 3, 2, 1
            const isPassedOrCurrent = currentBeat <= beatNumber;
            const isCurrent = currentBeat === beatNumber;

            return (
              <div
                key={i}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 flex items-center justify-center ${
                  isCurrent
                    ? 'scale-125 bg-rose-500 shadow-md shadow-rose-500/60 ring-2 ring-rose-400/40'
                    : isPassedOrCurrent
                    ? 'bg-amber-400/70 scale-95'
                    : 'bg-zinc-800 border border-zinc-700/50'
                }`}
              />
            );
          })}
        </div>

        <p className="relative text-xs text-zinc-400 font-medium mt-1 mb-5">
          {isFinalBeat ? (
            <span className="text-rose-400 font-bold tracking-wide uppercase animate-pulse">
              A gravação começará no próximo beat!
            </span>
          ) : (
            <span>Prepare seu instrumento ou microfone...</span>
          )}
        </p>

        {/* Botão de Cancelar */}
        <button
          onClick={onCancel}
          className="relative inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer shadow-xs active:scale-95"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancelar Contagem (Esc)</span>
        </button>
      </div>
    </div>
  );
};

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AudioClip } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';

export interface AudioClipControlsProps {
  clip: AudioClip;
  trackId: string;
  pixelsPerSecond: number;
  height: number;
  clipWidth: number;
  onUpdateClipFades: (clipId: string, fadeIn: number, fadeOut: number) => void;
}

export const AudioClipControls: React.FC<AudioClipControlsProps> = ({
  clip,
  trackId,
  pixelsPerSecond,
  height,
  clipWidth,
  onUpdateClipFades,
}) => {
  const [fadeIn, setFadeIn] = useState<number>(() => clip.fadeIn ?? 0);
  const [fadeOut, setFadeOut] = useState<number>(() => clip.fadeOut ?? 0);
  const [isDraggingIn, setIsDraggingIn] = useState<boolean>(false);
  const [isDraggingOut, setIsDraggingOut] = useState<boolean>(false);

  // Sincroniza quando as propriedades do clipe mudarem externamente
  useEffect(() => {
    if (!isDraggingIn) {
      setFadeIn(clip.fadeIn ?? 0);
    }
  }, [clip.fadeIn, isDraggingIn]);

  useEffect(() => {
    if (!isDraggingOut) {
      setFadeOut(clip.fadeOut ?? 0);
    }
  }, [clip.fadeOut, isDraggingOut]);

  const maxFadeDuration = Math.max(0, clip.duration / 2);

  // Pixels calculados para a curva
  const fadeInPx = Math.max(0, Math.min(clipWidth / 2, fadeIn * pixelsPerSecond));
  const fadeOutPx = Math.max(0, Math.min(clipWidth / 2, fadeOut * pixelsPerSecond));

  // ─── Manipulação da Alça Esquerda (Fade In) ───
  const handleMouseDownFadeIn = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      setIsDraggingIn(true);
      const startX = e.clientX;
      const initialFadeIn = fadeIn;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const deltaSec = deltaX / pixelsPerSecond;
        const newFadeIn = Math.max(0, Math.min(maxFadeDuration, initialFadeIn + deltaSec));
        setFadeIn(newFadeIn);
      };

      const handleMouseUp = (upEvent: MouseEvent) => {
        setIsDraggingIn(false);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);

        const deltaX = upEvent.clientX - startX;
        const deltaSec = deltaX / pixelsPerSecond;
        const finalFadeIn = Math.max(0, Math.min(maxFadeDuration, initialFadeIn + deltaSec));

        setFadeIn(finalFadeIn);
        onUpdateClipFades(clip.id, finalFadeIn, fadeOut);
        audioEngine.applyClipFades(trackId, clip.startTime, clip.duration, finalFadeIn, fadeOut);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [fadeIn, fadeOut, maxFadeDuration, pixelsPerSecond, clip.id, clip.startTime, clip.duration, trackId, onUpdateClipFades]
  );

  // ─── Manipulação da Alça Direita (Fade Out) ───
  const handleMouseDownFadeOut = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      setIsDraggingOut(true);
      const startX = e.clientX;
      const initialFadeOut = fadeOut;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        // Arrastar para a esquerda (deltaX negativo) aumenta o fade out
        const deltaX = startX - moveEvent.clientX;
        const deltaSec = deltaX / pixelsPerSecond;
        const newFadeOut = Math.max(0, Math.min(maxFadeDuration, initialFadeOut + deltaSec));
        setFadeOut(newFadeOut);
      };

      const handleMouseUp = (upEvent: MouseEvent) => {
        setIsDraggingOut(false);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);

        const deltaX = startX - upEvent.clientX;
        const deltaSec = deltaX / pixelsPerSecond;
        const finalFadeOut = Math.max(0, Math.min(maxFadeDuration, initialFadeOut + deltaSec));

        setFadeOut(finalFadeOut);
        onUpdateClipFades(clip.id, fadeIn, finalFadeOut);
        audioEngine.applyClipFades(trackId, clip.startTime, clip.duration, fadeIn, finalFadeOut);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [fadeIn, fadeOut, maxFadeDuration, pixelsPerSecond, clip.id, clip.startTime, clip.duration, trackId, onUpdateClipFades]
  );

  return (
    <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
      {/* 4. Desenho de Curva Paramétrica (SVG Overlay) */}
      <svg
        className="w-full h-full pointer-events-none absolute inset-0"
        viewBox={`0 0 ${clipWidth} ${height}`}
        preserveAspectRatio="none"
      >
        {/* Curva Fade In */}
        {fadeInPx > 1 && (
          <g>
            <path
              d={`M 0 0 L 0 ${height} Q ${fadeInPx * 0.45} ${height * 0.25}, ${fadeInPx} 0 Z`}
              fill="rgba(99, 102, 241, 0.12)"
              stroke="rgba(99, 102, 241, 0.45)"
              strokeWidth="1.5"
            />
            {/* Linha guia de contorno */}
            <path
              d={`M 0 ${height} Q ${fadeInPx * 0.45} ${height * 0.25}, ${fadeInPx} 0`}
              fill="none"
              stroke="rgba(129, 140, 248, 0.85)"
              strokeWidth="1.5"
              strokeDasharray={isDraggingIn ? '2 2' : undefined}
            />
          </g>
        )}

        {/* Curva Fade Out */}
        {fadeOutPx > 1 && (
          <g>
            <path
              d={`M ${clipWidth} 0 L ${clipWidth} ${height} Q ${clipWidth - fadeOutPx * 0.45} ${height * 0.25}, ${clipWidth - fadeOutPx} 0 Z`}
              fill="rgba(99, 102, 241, 0.12)"
              stroke="rgba(99, 102, 241, 0.45)"
              strokeWidth="1.5"
            />
            {/* Linha guia de contorno */}
            <path
              d={`M ${clipWidth - fadeOutPx} 0 Q ${clipWidth - fadeOutPx * 0.45} ${height * 0.25}, ${clipWidth} ${height}`}
              fill="none"
              stroke="rgba(129, 140, 248, 0.85)"
              strokeWidth="1.5"
              strokeDasharray={isDraggingOut ? '2 2' : undefined}
            />
          </g>
        )}
      </svg>

      {/* 2. Alça Esquerda (Fade In) */}
      <div
        onMouseDown={handleMouseDownFadeIn}
        className="absolute top-0 bottom-0 pointer-events-auto cursor-ew-resize group/handle flex items-center justify-center transition-opacity z-30"
        style={{
          left: `${Math.max(0, fadeInPx)}px`,
          width: '14px',
          transform: 'translateX(-50%)',
        }}
        title={`Fade In: ${fadeIn.toFixed(2)}s (Arraste para ajustar)`}
      >
        {/* Barra vertical de 2px */}
        <div className="w-[2px] h-full bg-indigo-500/30 hover:bg-indigo-500 group-hover/handle:bg-indigo-400 opacity-0 group-hover:opacity-100 transition-all rounded-full flex flex-col items-center justify-start pt-1">
          {/* Alça visual de topo */}
          <div className="w-2 h-2 rounded-full bg-indigo-400 shadow-md shadow-indigo-500/50 -mt-1 group-hover/handle:scale-125 transition-transform" />
        </div>

        {/* Tooltip ao arrastar */}
        {isDraggingIn && (
          <div className="absolute top-1 left-3 bg-neutral-900/90 text-indigo-300 font-mono text-[9px] px-1.5 py-0.5 rounded border border-indigo-500/40 shadow-lg pointer-events-none whitespace-nowrap">
            In: {fadeIn.toFixed(2)}s
          </div>
        )}
      </div>

      {/* 3. Alça Direita (Fade Out) */}
      <div
        onMouseDown={handleMouseDownFadeOut}
        className="absolute top-0 bottom-0 pointer-events-auto cursor-ew-resize group/handle flex items-center justify-center transition-opacity z-30"
        style={{
          right: `${Math.max(0, fadeOutPx)}px`,
          width: '14px',
          transform: 'translateX(50%)',
        }}
        title={`Fade Out: ${fadeOut.toFixed(2)}s (Arraste para ajustar)`}
      >
        {/* Barra vertical de 2px */}
        <div className="w-[2px] h-full bg-indigo-500/30 hover:bg-indigo-500 group-hover/handle:bg-indigo-400 opacity-0 group-hover:opacity-100 transition-all rounded-full flex flex-col items-center justify-start pt-1">
          {/* Alça visual de topo */}
          <div className="w-2 h-2 rounded-full bg-indigo-400 shadow-md shadow-indigo-500/50 -mt-1 group-hover/handle:scale-125 transition-transform" />
        </div>

        {/* Tooltip ao arrastar */}
        {isDraggingOut && (
          <div className="absolute top-1 right-3 bg-neutral-900/90 text-indigo-300 font-mono text-[9px] px-1.5 py-0.5 rounded border border-indigo-500/40 shadow-lg pointer-events-none whitespace-nowrap">
            Out: {fadeOut.toFixed(2)}s
          </div>
        )}
      </div>
    </div>
  );
};

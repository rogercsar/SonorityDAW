import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useTrackVolume } from '../../hooks/useTrackVolume';

interface TrackVUMeterProps {
  trackId: string;
  isMuted: boolean;
  /** Pass `isPlaying || isRecording` from the transport. */
  isActive: boolean;
  /** Total height of the meter bar in pixels. Default: 56 */
  height?: number;
}

/**
 * TrackVUMeter
 *
 * A zero-re-render, 60fps vertical VU meter bar drawn on a <canvas> element.
 * Includes DAW-grade peak-hold overload latch (Clip LED) at the top.
 * Clicking the meter resets the clip indicator.
 *
 * Colour zones (post-fader, dBFS approximation):
 *   ·  0 – 63 % (≤ −12 dBFS)  →  Emerald green  (#10b981)
 *   · 64 – 90 % (−12 to −3 dBFS) →  Amber          (#f59e0b)
 *   · 91 – 100 % (> −3 dBFS)   →  Rose / clip    (#f43f5e)
 */
export const TrackVUMeter: React.FC<TrackVUMeterProps> = ({
  trackId,
  isMuted,
  isActive,
  height = 56,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useTrackVolume(trackId, isMuted, isActive);
  const [hasClipped, setHasClipped] = useState(false);
  const clippedRef = useRef(false);

  // Canvas width is fixed — 6 CSS px, DPR-scaled internally
  const CSS_W = 6;
  const CLIP_LED_H = 3;

  const resetClip = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    clippedRef.current = false;
    setHasClipped(false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const physW = Math.round(CSS_W * dpr);
    const physH = Math.round(height * dpr);

    canvas.width = physW;
    canvas.height = physH;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Colour stop thresholds (0–100 linear level)
    const AMBER_START = 63;  // ≈ −12 dBFS
    const RED_START = 90;    // ≈ −3 dBFS
    const CLIP_THRESHOLD = 98; // ≈ 0 dBFS (overload)

    // Colour constants
    const COL_BG = 'rgba(24, 24, 27, 0.70)'; // zinc-900/70
    const COL_GREEN = '#10b981';             // emerald-500
    const COL_AMBER = '#f59e0b';             // amber-500
    const COL_RED = '#f43f5e';               // rose-500
    const COL_CLIP_ACTIVE = '#ef4444';       // bright red LED

    let animId: number;

    const draw = () => {
      ctx.save();
      ctx.scale(dpr, dpr);

      const level = levelRef.current; // 0–100

      if (level >= CLIP_THRESHOLD && !clippedRef.current) {
        clippedRef.current = true;
        setHasClipped(true);
      }

      // Background
      ctx.fillStyle = COL_BG;
      ctx.fillRect(0, 0, CSS_W, height);

      // Usable height for the dynamic meter bar below the clip LED
      const meterH = height - CLIP_LED_H - 1;

      if (level > 0.5) {
        const filledH = (level / 100) * meterH;
        const yTop = height - filledH;

        let colour = COL_GREEN;
        if (level >= RED_START) {
          colour = COL_RED;
        } else if (level >= AMBER_START) {
          colour = COL_AMBER;
        }

        ctx.fillStyle = colour;
        ctx.fillRect(0, yTop, CSS_W, filledH);

        // Subtle peak-cap highlight
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(0, yTop, CSS_W, 1);
      }

      // Overload Clip LED at the top
      ctx.fillStyle = clippedRef.current ? COL_CLIP_ACTIVE : 'rgba(244, 63, 94, 0.15)';
      ctx.fillRect(0, 0, CSS_W, CLIP_LED_H);

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      ctx.clearRect(0, 0, physW, physH);
    };
  }, [height, levelRef]);

  return (
    <canvas
      ref={canvasRef}
      onClick={hasClipped ? resetClip : undefined}
      title={
        hasClipped
          ? 'CLIP/OVERLOAD DETECTADO (> 0 dBFS) — Clique para resetar'
          : 'VU Meter — nível de volume pós-fader'
      }
      className={hasClipped ? 'cursor-pointer' : ''}
      style={{
        width: `${CSS_W}px`,
        height: `${height}px`,
        borderRadius: '3px',
        flexShrink: 0,
        display: 'block',
      }}
    />
  );
};

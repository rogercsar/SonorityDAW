import React, { useEffect, useRef } from 'react';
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
 *
 * Colour zones (post-fader, dBFS approximation):
 *   ·  0 – 63 % (≤ −12 dBFS)  →  Emerald green  (#10b981)
 *   · 64 – 90 % (−12 to −3 dBFS) →  Amber          (#f59e0b)
 *   · 91 – 100 % (> −3 dBFS)   →  Rose / clip    (#f43f5e)
 *
 * Rendering strategy:
 *   The component uses `useTrackVolume` to receive a `levelRef` whose `.current`
 *   is updated at 60fps by a requestAnimationFrame loop inside the hook.
 *   A second, independent rAF loop in this component reads `levelRef.current`
 *   and calls `ctx.fillRect` on the canvas — never touching React state.
 */
export const TrackVUMeter: React.FC<TrackVUMeterProps> = ({
  trackId,
  isMuted,
  isActive,
  height = 56,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef  = useTrackVolume(trackId, isMuted, isActive);

  // Canvas width is fixed — 6 CSS px, DPR-scaled internally
  const CSS_W = 6;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr   = Math.min(window.devicePixelRatio || 1, 2);
    const physW = Math.round(CSS_W * dpr);
    const physH = Math.round(height  * dpr);

    canvas.width  = physW;
    canvas.height = physH;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Colour stop thresholds (0–100 linear level)
    const AMBER_START = 63;  // ≈ −12 dBFS
    const RED_START   = 90;  // ≈ −3  dBFS

    // Colour constants
    const COL_BG    = 'rgba(24, 24, 27, 0.70)'; // zinc-900/70
    const COL_GREEN = '#10b981';                  // emerald-500
    const COL_AMBER = '#f59e0b';                  // amber-500
    const COL_RED   = '#f43f5e';                  // rose-500

    let animId: number;

    const draw = () => {
      ctx.save();
      ctx.scale(dpr, dpr);

      const level = levelRef.current; // 0–100

      // Background
      ctx.fillStyle = COL_BG;
      ctx.fillRect(0, 0, CSS_W, height);

      if (level > 0.5) {
        // Filled height in CSS px (bar grows from bottom → top)
        const filledH = (level / 100) * height;
        const yTop    = height - filledH;

        // Determine colour by level zone
        let colour: string;
        if (level >= RED_START) {
          colour = COL_RED;
        } else if (level >= AMBER_START) {
          colour = COL_AMBER;
        } else {
          colour = COL_GREEN;
        }

        ctx.fillStyle = colour;
        ctx.fillRect(0, yTop, CSS_W, filledH);

        // Subtle peak-cap highlight (1px brighter line at the top of the bar)
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.fillRect(0, yTop, CSS_W, 1);
      }

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      // Clear canvas on unmount
      ctx.clearRect(0, 0, physW, physH);
    };
  // Re-run only if the physical dimensions change
  }, [height, levelRef]);

  return (
    <canvas
      ref={canvasRef}
      title="VU Meter — nível de volume pós-fader"
      style={{
        width:        `${CSS_W}px`,
        height:       `${height}px`,
        borderRadius: '3px',
        flexShrink:   0,
        display:      'block',
      }}
    />
  );
};

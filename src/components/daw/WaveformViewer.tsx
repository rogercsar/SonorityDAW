import React, { useRef, useEffect } from 'react';

interface WaveformViewerProps {
  peaks?: number[];
  color: string;
  width: number;
  height: number;
}

/**
 * Professional studio-grade waveform renderer.
 *
 * Features:
 * - Continuous envelope interpolation (2 px slices) — no chunky bars
 * - Dual-tone vertical gradient with glowing crest
 * - Dense RMS inner core (simulated acoustic energy)
 * - Crisp 1 px contour stroke along the envelope
 * - Fine hairline zero-crossing baseline
 * - High-DPI canvas with width clamping to avoid GPU overflows
 */
export const WaveformViewer: React.FC<WaveformViewerProps> = ({
  peaks = [],
  color = '#6366f1',
  width,
  height,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // ── DPI & width safety ──────────────────────────────────────────────────
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap at 2×
    // Clamp physical canvas pixels to avoid GPU texture limit (~16 384 px)
    const physW = Math.min(Math.round(width * dpr), 8192);
    const physH = Math.round(height * dpr);
    canvas.width = physW;
    canvas.height = physH;
    ctx.scale(physW / width, physH / height); // logical coords stay as width×height

    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;

    // ── Light theme detection ───────────────────────────────────────────────
    const isLight =
      document.documentElement.classList.contains('theme-light') ||
      !!document.querySelector('.theme-light');

    // ── Empty / no peaks ───────────────────────────────────────────────────
    if (peaks.length === 0) {
      ctx.strokeStyle = isLight ? '#94a3b8' : '#3f3f46';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    // ── Parse base color for gradient stops ─────────────────────────────────
    const parseColor = (hex: string): [number, number, number] => {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const x = c.getContext('2d')!;
      x.fillStyle = hex;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    const [r, g, b] = parseColor(color);

    // ── Build dual-tone vertical gradient ───────────────────────────────────
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (isLight) {
      grad.addColorStop(0,    `rgba(${r},${g},${b},0.95)`);
      grad.addColorStop(0.35, `rgba(${r},${g},${b},0.75)`);
      grad.addColorStop(0.5,  `rgba(${r},${g},${b},0.30)`);
      grad.addColorStop(0.65, `rgba(${r},${g},${b},0.75)`);
      grad.addColorStop(1,    `rgba(${r},${g},${b},0.95)`);
    } else {
      grad.addColorStop(0,    `rgba(${r},${g},${b},1.0)`);
      grad.addColorStop(0.25, `rgba(${r},${g},${b},0.80)`);
      grad.addColorStop(0.5,  `rgba(${r},${g},${b},0.18)`);
      grad.addColorStop(0.75, `rgba(${r},${g},${b},0.80)`);
      grad.addColorStop(1,    `rgba(${r},${g},${b},1.0)`);
    }

    // RMS inner core gradient (narrower, brighter)
    const clamp = (v: number) => Math.min(255, v);
    const rmsGrad = ctx.createLinearGradient(0, 0, 0, height);
    rmsGrad.addColorStop(0,   `rgba(${clamp(r+60)},${clamp(g+60)},${clamp(b+60)},0.55)`);
    rmsGrad.addColorStop(0.5, `rgba(${r},${g},${b},0.12)`);
    rmsGrad.addColorStop(1,   `rgba(${clamp(r+60)},${clamp(g+60)},${clamp(b+60)},0.55)`);

    // ── Build continuous envelope via linear interpolation ──────────────────
    const SLICE_PX = 2;
    const steps = Math.max(1, Math.floor(width / SLICE_PX));

    const upperPoints: [number, number][] = [];
    const lowerPoints: [number, number][] = [];

    for (let step = 0; step <= steps; step++) {
      const x = (step / steps) * width;
      const t = (step / steps) * (peaks.length - 1);
      const lo = Math.floor(t);
      const hi = Math.min(lo + 1, peaks.length - 1);
      const frac = t - lo;
      const peakVal = peaks[lo] * (1 - frac) + peaks[hi] * frac;
      const amplitude = Math.max(0.02, peakVal) * (height * 0.9) * 0.5;

      upperPoints.push([x, midY - amplitude]);
      lowerPoints.push([x, midY + amplitude]);
    }

    // ── Draw filled waveform body ────────────────────────────────────────────
    ctx.beginPath();
    ctx.moveTo(upperPoints[0][0], upperPoints[0][1]);
    for (let i = 1; i < upperPoints.length; i++) {
      ctx.lineTo(upperPoints[i][0], upperPoints[i][1]);
    }
    for (let i = lowerPoints.length - 1; i >= 0; i--) {
      ctx.lineTo(lowerPoints[i][0], lowerPoints[i][1]);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // ── Draw RMS inner core (55 % of amplitude) ──────────────────────────────
    ctx.beginPath();
    for (let step = 0; step <= steps; step++) {
      const x = upperPoints[step][0];
      const amplitude = (midY - upperPoints[step][1]) * 0.55;
      const y = midY - amplitude;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let step = steps; step >= 0; step--) {
      const x = lowerPoints[step][0];
      const amplitude = (lowerPoints[step][1] - midY) * 0.55;
      const y = midY + amplitude;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = rmsGrad;
    ctx.fill();

    // ── Crisp envelope contour stroke ────────────────────────────────────────
    const strokeColor = isLight
      ? `rgba(${r},${g},${b},0.9)`
      : `rgba(${clamp(r+80)},${clamp(g+80)},${clamp(b+80)},0.85)`;

    ctx.lineWidth = 1;
    ctx.strokeStyle = strokeColor;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Upper contour
    ctx.beginPath();
    ctx.moveTo(upperPoints[0][0], upperPoints[0][1]);
    for (let i = 1; i < upperPoints.length; i++) {
      ctx.lineTo(upperPoints[i][0], upperPoints[i][1]);
    }
    ctx.stroke();

    // Lower contour
    ctx.beginPath();
    ctx.moveTo(lowerPoints[0][0], lowerPoints[0][1]);
    for (let i = 1; i < lowerPoints.length; i++) {
      ctx.lineTo(lowerPoints[i][0], lowerPoints[i][1]);
    }
    ctx.stroke();

    // ── Zero-crossing hairline ───────────────────────────────────────────────
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = isLight
      ? 'rgba(0,0,0,0.18)'
      : `rgba(${r},${g},${b},0.35)`;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

  }, [peaks, color, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
      className="block pointer-events-none"
    />
  );
};

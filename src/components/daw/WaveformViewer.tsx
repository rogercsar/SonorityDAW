import React, { useRef, useEffect, memo } from 'react';

interface WaveformViewerProps {
  peaks?: number[];
  audioBuffer?: AudioBuffer;
  /** start offset inside the buffer (in seconds) – used when zoomed in */
  offset?: number;
  /** duration of the visible region (in seconds) */
  duration?: number;
  color: string;
  width: number;
  height: number;
}

/**
 * Crisp, high-definition studio-grade DAW Waveform Renderer.
 *
 * Features:
 * - Ultra-sharp, crisp rounded stroke bars without blurry glows
 * - High-DPI physical-to-logical resolution scaling for pixel-perfect sharpness
 * - When `audioBuffer` is provided, extracts peaks directly from raw PCM data at
 *   the exact resolution needed for the current zoom level (no interpolation artifacts)
 * - Falls back to smooth interpolated peaks[] array when no buffer is available
 * - Memoized with React.memo — only redraws when props genuinely change
 */
const WaveformViewerInner: React.FC<WaveformViewerProps> = ({
  peaks = [],
  audioBuffer,
  offset = 0,
  duration,
  color = '#06b6d4',
  width,
  height,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // ── High-DPI scaling ─────────────────────────────────────────────────────
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const physW = Math.min(Math.round(width * dpr), 8192);
    const physH = Math.round(height * dpr);
    canvas.width = physW;
    canvas.height = physH;
    ctx.scale(physW / width, physH / height);
    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;

    // ── Extract peaks from AudioBuffer at native resolution ──────────────────
    let resolvedPeaks: number[] = peaks;

    if (audioBuffer && audioBuffer.numberOfChannels > 0) {
      const numChannels = audioBuffer.numberOfChannels;
      const sampleRate = audioBuffer.sampleRate;
      const bufferDuration = audioBuffer.duration;

      const startSec = Math.max(0, offset);
      const endSec = Math.min(bufferDuration, offset + (duration ?? bufferDuration));

      const startSample = Math.floor(startSec * sampleRate);
      const endSample = Math.min(audioBuffer.length, Math.ceil(endSec * sampleRate));
      const totalSamples = Math.max(1, endSample - startSample);

      // Number of bars = pixel width (capped for perf but generous for zoom)
      const numBars = Math.min(Math.max(64, Math.round(width * dpr)), 4096);
      const samplesPerBar = totalSamples / numBars;

      const channelDatas: Float32Array[] = [];
      for (let c = 0; c < numChannels; c++) {
        channelDatas.push(audioBuffer.getChannelData(c));
      }

      resolvedPeaks = new Array(numBars);
      for (let i = 0; i < numBars; i++) {
        const barStart = Math.floor(startSample + i * samplesPerBar);
        const barEnd = Math.min(endSample, Math.floor(barStart + samplesPerBar) + 1);
        let maxVal = 0;
        for (let c = 0; c < numChannels; c++) {
          const ch = channelDatas[c];
          for (let s = barStart; s < barEnd; s++) {
            const abs = Math.abs(ch[s]);
            if (abs > maxVal) maxVal = abs;
          }
        }
        resolvedPeaks[i] = maxVal;
      }
    }

    // ── Fallback if no peaks ─────────────────────────────────────────────────
    if (!resolvedPeaks || resolvedPeaks.length === 0) {
      ctx.strokeStyle = 'rgba(161, 161, 170, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    // ── Parse Color ──────────────────────────────────────────────────────────
    const parseColor = (col: string): [number, number, number] => {
      if (col.startsWith('#')) {
        let hex = col.slice(1);
        if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
        const num = parseInt(hex, 16);
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      }
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const x = c.getContext('2d')!;
      x.fillStyle = col;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };

    const [r, g, b] = parseColor(color);
    const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
    const rBright = clamp(r * 1.3 + 35);
    const gBright = clamp(g * 1.3 + 35);
    const bBright = clamp(b * 1.3 + 35);

    // ── Vertical Gradient ────────────────────────────────────────────────────
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, `rgba(${rBright}, ${gBright}, ${bBright}, 1.0)`);
    grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.95)`);
    grad.addColorStop(0.50, `rgba(${r}, ${g}, ${b}, 0.75)`);
    grad.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, 0.95)`);
    grad.addColorStop(1.0, `rgba(${rBright}, ${gBright}, ${bBright}, 1.0)`);

    // ── Crisp Waveform Bars ──────────────────────────────────────────────────
    const numBarsToRender = resolvedPeaks.length;
    const barWidth = Math.max(1.0, (width / numBarsToRender) * 0.7);
    const gap = Math.max(0.3, (width / numBarsToRender) * 0.3);
    const step = width / numBarsToRender;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = barWidth;
    ctx.strokeStyle = grad;
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    ctx.beginPath();
    for (let i = 0; i < numBarsToRender; i++) {
      const x = i * step + step / 2;
      const peakVal = Math.max(0.01, resolvedPeaks[i]);
      const amplitude = peakVal * (height * 0.46);
      const yTop = Math.max(barWidth / 2, midY - amplitude);
      const yBottom = Math.min(height - barWidth / 2, midY + amplitude);
      ctx.moveTo(x, yTop);
      ctx.lineTo(x, yBottom);
    }
    ctx.stroke();

    // ── Center Zero-Crossing Baseline ────────────────────────────────────────
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.28)`;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // suppress unused warning for gap variable
    void gap;
  }, [peaks, audioBuffer, offset, duration, color, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
    />
  );
};

export const WaveformViewer = memo(WaveformViewerInner);

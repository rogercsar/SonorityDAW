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
 * High-Definition Studio-Grade DAW Waveform Renderer (Ableton Live 12 Style).
 *
 * Características:
 * - Renderização 100% simétrica espelhada a partir do centro (ponto zero-cross / 0dB)
 * - Linhas verticais ultrafinas de 1.5px com espaçamento sutil de 1px (passo de 2.5px)
 * - Escalação em alta definição para telas Retina/High-DPI sem borrões ou serrilhados
 * - Saturação moderada e balanceada derivada da cor da trilha para baixa fadiga visual
 * - Extração de picos diretamente dos dados PCM brutos em Float32 quando disponível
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

    // ── High-DPI physical scaling para máxima nitidez gráfica ────────────────
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const physW = Math.min(Math.round(width * dpr), 8192);
    const physH = Math.round(height * dpr);
    canvas.width = physW;
    canvas.height = physH;
    ctx.scale(physW / width, physH / height);
    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;

    // ── Configuração das linhas ultrafinas estilo Ableton Live 12 ────────────
    // Espessura exata de 1.5px e espaçamento de 1px entre cada barra (passo = 2.5px)
    const barWidth = 1.5;
    const barSpacing = 1.0;
    const barStep = barWidth + barSpacing; // 2.5px
    const numBars = Math.max(1, Math.floor(width / barStep));

    let resolvedPeaks: number[] = [];

    // Extrai picos diretamente do buffer de áudio Float32 na resolução exata necessária
    if (audioBuffer && audioBuffer.numberOfChannels > 0) {
      const numChannels = Math.min(audioBuffer.numberOfChannels, 2);
      const sampleRate = audioBuffer.sampleRate;
      const bufferDuration = audioBuffer.duration;

      const startSec = Math.max(0, offset);
      const endSec = Math.min(bufferDuration, offset + (duration ?? bufferDuration));

      const startSample = Math.floor(startSec * sampleRate);
      const endSample = Math.min(audioBuffer.length, Math.ceil(endSec * sampleRate));
      const totalSamples = Math.max(1, endSample - startSample);

      const samplesPerBar = totalSamples / numBars;
      const step = Math.max(1, Math.floor(samplesPerBar / 30));

      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : null;

      resolvedPeaks = new Array(numBars);
      for (let i = 0; i < numBars; i++) {
        const barStart = Math.floor(startSample + i * samplesPerBar);
        const barEnd = Math.min(endSample, Math.floor(barStart + samplesPerBar));
        let maxVal = 0;
        for (let s = barStart; s < barEnd; s += step) {
          const v0 = Math.abs(ch0[s] || 0);
          if (v0 > maxVal) maxVal = v0;
          if (ch1) {
            const v1 = Math.abs(ch1[s] || 0);
            if (v1 > maxVal) maxVal = v1;
          }
        }
        resolvedPeaks[i] = maxVal;
      }
    } else if (peaks && peaks.length > 0) {
      // Interpolação suave a partir da lista de picos existente
      resolvedPeaks = new Array(numBars);
      for (let i = 0; i < numBars; i++) {
        const idx = Math.min(peaks.length - 1, Math.floor((i / numBars) * peaks.length));
        resolvedPeaks[i] = peaks[idx] || 0;
      }
    }

    // ── Linha guia se não houver áudio ───────────────────────────────────────
    if (!resolvedPeaks || resolvedPeaks.length === 0) {
      ctx.strokeStyle = 'rgba(161, 161, 170, 0.2)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    // ── Normalização Dinâmica Profissional ───────────────────────────────────
    let maxObservedPeak = 0;
    for (let i = 0; i < resolvedPeaks.length; i++) {
      if (resolvedPeaks[i] > maxObservedPeak) maxObservedPeak = resolvedPeaks[i];
    }
    const normFactor = maxObservedPeak > 0.02 ? Math.min(2.8, 0.94 / maxObservedPeak) : 1.0;

    // ── Tratamento de Cor: Saturação Moderada estilo Ableton Live 12 ────────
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

    // Ajusta a saturação para um tom de estúdio refinado, evitando cores gritantes
    const gray = r * 0.299 + g * 0.587 + b * 0.114;
    const sat = 0.72; // saturação moderada
    const rMod = Math.round(gray + (r - gray) * sat);
    const gMod = Math.round(gray + (g - gray) * sat);
    const bMod = Math.round(gray + (b - gray) * sat);

    // Gradiente sutil do centro para as extremidades
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, `rgba(${rMod}, ${gMod}, ${bMod}, 0.96)`);
    grad.addColorStop(0.48, `rgba(${rMod}, ${gMod}, ${bMod}, 0.75)`);
    grad.addColorStop(0.50, `rgba(${rMod}, ${gMod}, ${bMod}, 0.60)`);
    grad.addColorStop(0.52, `rgba(${rMod}, ${gMod}, ${bMod}, 0.75)`);
    grad.addColorStop(1.0, `rgba(${rMod}, ${gMod}, ${bMod}, 0.96)`);

    // ── Linha Central Zero-Crossing (0dB) ────────────────────────────────────
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${rMod}, ${gMod}, ${bMod}, 0.25)`;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // ── Renderização Simétrica Espelhada (Linhas de 1.5px / 1px Espaçamento) ──
    ctx.lineWidth = barWidth;
    ctx.lineCap = 'round';
    ctx.strokeStyle = grad;

    const maxAmplitude = Math.max(2, (height / 2) - 2);

    ctx.beginPath();
    for (let i = 0; i < numBars; i++) {
      // Posiciona no centro de cada barra
      const x = i * barStep + barWidth / 2;
      const peakVal = Math.min(1.0, Math.max(0.02, (resolvedPeaks[i] || 0) * normFactor));
      const amplitude = peakVal * maxAmplitude;

      // Espelhamento vertical perfeito a partir de midY (zero-crossing)
      const yTop = midY - amplitude;
      const yBottom = midY + amplitude;

      ctx.moveTo(x, yTop);
      ctx.lineTo(x, yBottom);
    }
    ctx.stroke();
  }, [peaks, audioBuffer, offset, duration, color, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
    />
  );
};

export const WaveformViewer = memo(WaveformViewerInner);

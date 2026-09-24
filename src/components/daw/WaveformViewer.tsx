import React, { useRef, useEffect } from 'react';

interface WaveformViewerProps {
  peaks?: number[];
  color: string;
  width: number;
  height: number;
}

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

    // Handle high DPI displays
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);

    if (peaks.length === 0) {
      // Draw placeholder dashed line
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      return;
    }

    const midY = height / 2;
    const barWidth = Math.max(1.5, width / peaks.length);
    const gap = 0.5;

    // Gradient styling
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, color);
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;

    for (let i = 0; i < peaks.length; i++) {
      const peak = peaks[i];
      const barHeight = Math.max(2, peak * (height * 0.9));
      const x = i * barWidth;
      const y = midY - barHeight / 2;

      ctx.fillRect(x, y, Math.max(1, barWidth - gap), barHeight);
    }
  }, [peaks, color, width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
      className="block pointer-events-none opacity-85 hover:opacity-100 transition-opacity"
    />
  );
};

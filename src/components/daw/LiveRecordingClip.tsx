import React, { useRef, useEffect } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { Mic, Radio } from 'lucide-react';

interface LiveRecordingClipProps {
  track: AudioTrack;
  recordingStartTime: number;
  pixelsPerSecond: number;
  height: number;
}

export const LiveRecordingClip: React.FC<LiveRecordingClipProps> = ({
  track,
  recordingStartTime,
  pixelsPerSecond,
  height,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const meterRef = useRef<HTMLDivElement | null>(null);

  const ppsRef = useRef(pixelsPerSecond);
  useEffect(() => {
    ppsRef.current = pixelsPerSecond;
  }, [pixelsPerSecond]);

  const recStartRef = useRef(recordingStartTime);
  useEffect(() => {
    recStartRef.current = recordingStartTime;
  }, [recordingStartTime]);

  useEffect(() => {
    let animId: number;
    const waveBuffer = new Uint8Array(256);

    const updateLiveView = () => {
      const currentNow = audioEngine.getCurrentTime();
      const elapsed = Math.max(0.05, currentNow - recStartRef.current);
      const width = Math.max(48, elapsed * ppsRef.current);

      // 1. Update container width directly on DOM for 60fps smoothness without React re-renders
      if (containerRef.current) {
        containerRef.current.style.width = `${width}px`;
      }

      // 2. Update timer label
      if (timerRef.current) {
        const mins = Math.floor(elapsed / 60);
        const secs = Math.floor(elapsed % 60);
        const ms = Math.floor((elapsed % 1) * 10);
        timerRef.current.textContent = `${mins > 0 ? `${mins}:` : ''}${secs.toString().padStart(2, '0')}.${ms}s`;
      }

      // 3. Draw live waveform on canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = width;
        const h = Math.max(20, height - 32);

        const physW = Math.min(Math.round(w * dpr), 4096);
        const physH = Math.round(h * dpr);

        if (canvas.width !== physW || canvas.height !== physH) {
          canvas.width = physW;
          canvas.height = physH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(physW / w, physH / h);
          ctx.clearRect(0, 0, w, h);

          const midY = h / 2;

          // Background center guide line
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.25)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();

          // Get accumulated peaks & live analyser
          const peaks = audioEngine.getLiveRecordingPeaks();
          const analyser = audioEngine.getRecordingAnalyser();

          let instantLevel = 0;
          if (analyser) {
            analyser.getByteTimeDomainData(waveBuffer);
            let sum = 0;
            for (let i = 0; i < waveBuffer.length; i++) {
              const val = Math.abs(waveBuffer[i] - 128) / 128;
              if (val > sum) sum = val;
            }
            instantLevel = Math.min(1, sum * 1.8);
          }

          if (meterRef.current) {
            meterRef.current.style.transform = `scaleY(${Math.max(0.1, instantLevel)})`;
          }

          // Draw accumulated peak bars across the recording width
          const totalBars = Math.max(1, Math.min(peaks.length, Math.floor(w / 4)));
          const barWidth = Math.max(2, (w - 12) / Math.max(1, totalBars));

          for (let i = 0; i < totalBars; i++) {
            const peakIdx = Math.floor((i / totalBars) * peaks.length);
            const peak = Math.max(0.04, peaks[peakIdx] || 0.04);
            const barH = Math.max(3, peak * (h * 0.85));
            const x = 6 + i * barWidth;

            // Gradient per bar (bright rose to glowing red)
            const grad = ctx.createLinearGradient(0, midY - barH / 2, 0, midY + barH / 2);
            grad.addColorStop(0, '#fb7185');
            grad.addColorStop(0.5, '#f43f5e');
            grad.addColorStop(1, '#e11d48');

            ctx.fillStyle = grad;
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(x, midY - barH / 2, Math.max(1.5, barWidth - 1), barH, 2);
            } else {
              ctx.rect(x, midY - barH / 2, Math.max(1.5, barWidth - 1), barH);
            }
            ctx.fill();
          }

          // Draw real-time vibrating tip at the rightmost edge
          if (instantLevel > 0.05) {
            const tipX = w - 4;
            const tipH = Math.max(6, instantLevel * (h * 0.9));
            ctx.fillStyle = '#ffe4e6';
            ctx.shadowColor = '#f43f5e';
            ctx.shadowBlur = 8;
            ctx.fillRect(tipX - 2, midY - tipH / 2, 3, tipH);
          }

          ctx.restore();
        }
      }

      animId = requestAnimationFrame(updateLiveView);
    };

    animId = requestAnimationFrame(updateLiveView);
    return () => cancelAnimationFrame(animId);
  }, [height]);

  const leftPx = recordingStartTime * pixelsPerSecond;

  return (
    <div
      ref={containerRef}
      className="absolute top-1.5 bottom-1.5 rounded-xl overflow-hidden border-2 border-rose-500 bg-rose-950/85 backdrop-blur-md shadow-[0_0_20px_rgba(244,63,94,0.4)] select-none flex flex-col justify-between z-20 pointer-events-none transition-all duration-75"
      style={{
        left: `${leftPx}px`,
        width: '48px',
        background: 'linear-gradient(180deg, rgba(244, 63, 94, 0.28) 0%, rgba(18, 12, 16, 0.94) 100%)',
      }}
    >
      {/* Top Header bar with blinking record status */}
      <div className="h-5 px-2 flex items-center justify-between text-[10px] font-bold border-b border-rose-500/40 bg-rose-950/70 select-none flex-shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
          </span>
          <span className="text-rose-200 tracking-wider font-mono text-[9px] uppercase">
            REC: {track.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Mini VU bar */}
          <div className="w-1.5 h-3 bg-neutral-900 rounded-sm overflow-hidden flex flex-col-reverse border border-rose-500/30">
            <div
              ref={meterRef}
              className="w-full h-full bg-gradient-to-t from-emerald-400 via-amber-300 to-rose-400 transition-transform origin-bottom"
              style={{ transform: 'scaleY(0.2)' }}
            />
          </div>
          <span
            ref={timerRef}
            className="font-mono text-[9px] text-rose-300 bg-black/60 px-1.5 py-0.5 rounded border border-rose-500/30"
          >
            00:00.0s
          </span>
        </div>
      </div>

      {/* Live Waveform Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-1 py-0.5 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
        />
      </div>

      {/* Bottom glowing accent line */}
      <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-rose-500 to-transparent opacity-80" />
    </div>
  );
};

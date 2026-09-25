import React, { useRef, useEffect } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine, AudioEngine } from '../../services/audioEngine';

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
    let lastAllocatedWidth = 0;
    let lastAllocatedHeight = 0;

    const updateLiveView = () => {
      const currentNow = audioEngine.getCurrentTime();
      const elapsed = Math.max(0, currentNow - recStartRef.current);
      const width = Math.max(36, elapsed * ppsRef.current);

      // 1. Atualiza a largura do container diretamente no DOM sem reflow/re-render do React
      if (containerRef.current) {
        containerRef.current.style.width = `${width}px`;
      }

      // 2. Atualiza o cronômetro da gravação
      if (timerRef.current) {
        const mins = Math.floor(elapsed / 60);
        const secs = Math.floor(elapsed % 60);
        const ms = Math.floor((elapsed % 1) * 10);
        timerRef.current.textContent = `${mins > 0 ? `${mins}:` : ''}${secs.toString().padStart(2, '0')}.${ms}s`;
      }

      // 3. Renderização no Canvas sincronizada milissegundo a milissegundo
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = width;
        const h = Math.max(20, height - 32);

        const physW = Math.min(Math.round(w * dpr), 4096);
        const physH = Math.round(h * dpr);

        // Só redimensiona o buffer de memória do canvas se a largura aumentar em blocos de 64px
        // para NÃO destruir e recriar texturas da GPU a cada 16ms
        if (physW > lastAllocatedWidth || Math.abs(physH - lastAllocatedHeight) > 8) {
          const nextW = Math.min(Math.ceil(physW / 64) * 64, 4096);
          canvas.width = nextW;
          canvas.height = physH;
          lastAllocatedWidth = nextW;
          lastAllocatedHeight = physH;
        }

        const ctx = canvas.getContext('2d', { alpha: true });
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

          const midY = h / 2;

          // Linha de centro / referência
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.3)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();

          // Analyser instantâneo para medidor VU e vibração da agulha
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
            meterRef.current.style.transform = `scaleY(${Math.max(0.08, instantLevel)})`;
          }

          // ── DESENHO TEMPORAL EXATO DOS PICOS ACUMULADOS (1:1 COM A TIMELINE) ──
          // Cada amostra de pico foi capturada no intervalo fixo RECORDING_PEAK_INTERVAL (0.05s = 50ms)
          const peaks = audioEngine.getLiveRecordingPeaks();
          const peakInterval = AudioEngine.RECORDING_PEAK_INTERVAL;
          const pps = ppsRef.current;
          const barWidth = Math.max(1.8, peakInterval * pps - 0.8);

          ctx.fillStyle = '#f43f5e';

          for (let i = 0; i < peaks.length; i++) {
            const peak = Math.max(0.03, peaks[i]);
            const peakTimeSec = i * peakInterval;
            const barX = peakTimeSec * pps;

            // Se o pico estiver além da largura atual visível, interrompe
            if (barX > w) break;

            const barH = Math.max(3, peak * (h * 0.88));
            const barY = midY - barH / 2;

            ctx.fillRect(barX, barY, barWidth, barH);
          }

          // Agulha vibrante em tempo real na cabeça de gravação (ponta direita)
          const needleX = Math.max(0, w - 2);
          const needleH = Math.max(6, Math.max(instantLevel, 0.1) * (h * 0.92));
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#f43f5e';
          ctx.shadowBlur = 6;
          ctx.fillRect(needleX, midY - needleH / 2, 2, needleH);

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
      className="absolute top-1.5 bottom-1.5 rounded-xl overflow-hidden border-2 border-rose-500 bg-rose-950/85 backdrop-blur-md shadow-[0_0_20px_rgba(244,63,94,0.4)] select-none flex flex-col justify-between z-20 pointer-events-none transition-none"
      style={{
        left: `${leftPx}px`,
        width: '36px',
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
          <span className="text-rose-200 tracking-wider font-mono text-[9px] uppercase truncate">
            REC: {track.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Mini VU bar */}
          <div className="w-1.5 h-3 bg-neutral-900 rounded-sm overflow-hidden flex flex-col-reverse border border-rose-500/30">
            <div
              ref={meterRef}
              className="w-full h-full bg-gradient-to-t from-emerald-400 via-amber-300 to-rose-400 transition-transform origin-bottom"
              style={{ transform: 'scaleY(0.1)' }}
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
      <div className="flex-1 min-h-0 flex items-center justify-center px-0.5 py-0.5 relative overflow-hidden">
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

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

  const trackIdRef = useRef(track.id);
  useEffect(() => {
    trackIdRef.current = track.id;
  }, [track.id]);

  const nativePeaksRef = useRef<number[]>([]);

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

          // Linha de centro / referência zero-crossing
          ctx.strokeStyle = `${track.color || '#f43f5e'}40`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();

          // Analyser instantâneo para medidor VU e vibração da agulha
          // Combina WebAudio analyser + pico nativo ASIO por pista (track.id)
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
          const nativeInstant = audioEngine.getTrackLivePeak(trackIdRef.current);
          if (nativeInstant > instantLevel) {
            instantLevel = Math.min(1, nativeInstant);
          }

          if (meterRef.current) {
            meterRef.current.style.transform = `scaleY(${Math.max(0.08, instantLevel)})`;
          }

          // ── DESENHO TEMPORAL EXATO DOS PICOS ACUMULADOS (ESTILO ABLETON LIVE 12) ──
          // Desenho simétrico com linhas verticais finas de 1.5px e espaçamento de 1px
          const peaks = audioEngine.getLiveRecordingPeaks();
          const peakInterval = AudioEngine.RECORDING_PEAK_INTERVAL;
          const bucketIdx = Math.max(0, Math.floor(elapsed / peakInterval));
          const nativePeaks = nativePeaksRef.current;
          while (nativePeaks.length <= bucketIdx) {
            nativePeaks.push(0);
          }
          if (nativeInstant > (nativePeaks[bucketIdx] || 0)) {
            nativePeaks[bucketIdx] = nativeInstant;
          }

          const pps = ppsRef.current;
          const barWidth = 1.5;
          const totalBuckets = Math.max(peaks.length, nativePeaks.length);

          ctx.fillStyle = track.color || '#f43f5e';

          for (let i = 0; i < totalBuckets; i++) {
            const peak = Math.max(0.03, peaks[i] || 0, nativePeaks[i] || 0);
            const peakTimeSec = i * peakInterval;
            const barX = Math.round(peakTimeSec * pps);

            // Se o pico estiver além da largura atual visível, interrompe
            if (barX > w) break;

            const barH = Math.max(2, Math.round(peak * (h * 0.90)));
            const barY = Math.round(midY - barH / 2);

            ctx.fillRect(barX, barY, barWidth, barH);
          }

          // Agulha nítida na cabeça de gravação (ponta direita) em branco puro com brilho para contraste
          const needleX = Math.max(0, w - 2);
          const needleH = Math.max(6, Math.max(instantLevel, 0.1) * (h * 0.92));
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = track.color || '#f43f5e';
          ctx.shadowBlur = 4;
          ctx.fillRect(needleX, midY - needleH / 2, 1.5, needleH);

          ctx.restore();
        }
      }

      animId = requestAnimationFrame(updateLiveView);
    };

    animId = requestAnimationFrame(updateLiveView);
    return () => cancelAnimationFrame(animId);
  }, [height, track.color]);

  const leftPx = recordingStartTime * pixelsPerSecond;

  return (
    <div
      ref={containerRef}
      className="absolute top-1 bottom-1 rounded-md overflow-hidden bg-zinc-900/60 backdrop-blur-sm select-none flex flex-col justify-between z-20 pointer-events-none transition-none shadow-md"
      style={{
        left: `${leftPx}px`,
        width: '36px',
        border: `1px solid ${track.color ? `${track.color}60` : 'rgba(244, 63, 94, 0.5)'}`,
        background: `linear-gradient(180deg, ${track.color || '#f43f5e'}15 0%, rgba(24, 24, 27, 0.7) 100%)`,
      }}
    >
      {/* ── Borda Superior Fina e Nítida ── */}
      <div
        className="absolute top-0 left-0 right-0 h-px pointer-events-none z-30"
        style={{ backgroundColor: `${track.color || '#f43f5e'}40` }}
      />

      {/* Top Header bar with blinking record status */}
      <div
        className="h-4.5 px-2 flex items-center justify-between text-[10px] bg-zinc-950/40 border-b border-zinc-900/60 select-none flex-shrink-0 z-10"
        style={{ backdropFilter: 'blur(8px)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="relative flex h-1.5 w-1.5 flex-shrink-0">
            <span
              className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
              style={{ backgroundColor: track.color || '#f43f5e' }}
            />
            <span
              className="relative inline-flex rounded-full h-1.5 w-1.5"
              style={{ backgroundColor: track.color || '#f43f5e' }}
            />
          </span>
          <span className="text-zinc-300 font-mono text-[10px] lowercase truncate">
            rec: {track.name.toLowerCase()}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Mini VU bar */}
          <div className="w-1.5 h-2.5 bg-zinc-900 rounded-xs overflow-hidden flex flex-col-reverse border border-zinc-800">
            <div
              ref={meterRef}
              className="w-full h-full bg-gradient-to-t from-emerald-400 via-amber-300 to-rose-400 transition-transform origin-bottom"
              style={{ transform: 'scaleY(0.1)' }}
            />
          </div>
          <span
            ref={timerRef}
            className="font-mono text-[9px] text-zinc-300 px-1 py-0.2 rounded"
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
      <div
        className="h-0.5 w-full opacity-60"
        style={{
          background: `linear-gradient(to right, transparent, ${track.color || '#f43f5e'}, transparent)`
        }}
      />
    </div>
  );
};

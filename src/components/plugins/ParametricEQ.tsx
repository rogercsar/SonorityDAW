import React, { useMemo, useRef, useEffect } from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from './common/Knob';
import { Activity } from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';

interface ParametricEQProps {
  trackId?: string;
  eq: TrackPlugins['eq'];
  onChange: (newEq: TrackPlugins['eq']) => void;
}

export const ParametricEQ: React.FC<ParametricEQProps> = ({ trackId, eq, onChange }) => {
  const fftCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = fftCanvasRef.current;
    if (!canvas || !trackId) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    let rafId = 0;
    const bins = new Uint8Array(128);

    const draw = () => {
      const analyser = audioEngine.getTrackAnalyser(trackId);
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      if (analyser) {
        if (bins.length !== analyser.frequencyBinCount) {
          // Use slice if different size
          const tmp = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(tmp);
          const sr = analyser.context?.sampleRate || 48000;
          ctx2d.beginPath();
          ctx2d.moveTo(0, h);
          for (let x = 0; x < w; x += 2) {
            const freq = 20 * Math.pow(20000 / 20, x / w);
            const idx = Math.min(tmp.length - 1, Math.max(0, Math.round((freq / (sr / 2)) * tmp.length)));
            const mag = tmp[idx] / 255;
            const y = h - mag * (h * 0.85);
            ctx2d.lineTo(x, y);
          }
          ctx2d.lineTo(w, h);
          ctx2d.closePath();
          ctx2d.fillStyle = 'rgba(34, 211, 238, 0.14)';
          ctx2d.fill();
          ctx2d.strokeStyle = 'rgba(34, 211, 238, 0.42)';
          ctx2d.lineWidth = 1;
          ctx2d.stroke();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [trackId]);
  // Generate SVG curve points based on EQ parameters
  const curvePath = useMemo(() => {
    const width = 360;
    const height = 110;
    const midY = height / 2;

    const points: [number, number][] = [];
    const numPoints = 80;

    for (let i = 0; i <= numPoints; i++) {
      const x = (i / numPoints) * width;
      // Logarithmic frequency mapping from 20Hz to 20kHz
      const freq = 20 * Math.pow(20000 / 20, i / numPoints);

      let gainDb = 0;
      if (eq.enabled) {
        // Low shelf approximation
        if (freq < eq.lowFreq) {
          gainDb += eq.lowGain;
        } else if (freq < eq.lowFreq * 2) {
          gainDb += eq.lowGain * (1 - (freq - eq.lowFreq) / eq.lowFreq);
        }

        // Bell/Peaking Mid approximation
        const octDiff = Math.abs(Math.log2(freq / eq.midFreq));
        const bandwidth = 1 / (eq.midQ || 1);
        if (octDiff < bandwidth * 2) {
          const bell = Math.cos((octDiff / (bandwidth * 2)) * (Math.PI / 2));
          gainDb += eq.midGain * Math.max(0, bell);
        }

        // High shelf approximation
        if (freq > eq.highFreq) {
          gainDb += eq.highGain;
        } else if (freq > eq.highFreq / 2) {
          gainDb += eq.highGain * ((freq - eq.highFreq / 2) / (eq.highFreq / 2));
        }
      }

      // Map -24dB..+24dB to height
      const y = midY - (gainDb / 24) * (height * 0.42);
      points.push([x, Math.max(4, Math.min(height - 4, y))]);
    }

    return points.reduce((acc, [x, y], idx) => {
      return idx === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
    }, '');
  }, [eq]);

  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            EQ Paramétrico Pro 3-Band
          </h4>
        </div>
        {/* Switch de Console Padronizado com LED */}
        <button
          type="button"
          onClick={() => onChange({ ...eq, enabled: !eq.enabled })}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer"
          title={eq.enabled ? 'Clique para Bypass' : 'Clique para Ativar'}
        >
          <div
            className={`w-2 h-2 rounded-full transition-all ${
              eq.enabled
                ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400'
                : 'bg-zinc-700/60 border border-zinc-600'
            }`}
          />
          <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
            {eq.enabled ? 'POWER' : 'BYPASS'}
          </span>
        </button>
      </div>

      {/* Visual EQ Response Graph & Controls Container */}
      <div
        className={`flex flex-col gap-4 transition-all duration-200 ${
          eq.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        {/* Visual EQ Response Graph + Live FFT Spectrum */}
        <div className="relative w-full h-[110px] bg-zinc-900/40 rounded-xl border border-zinc-900 overflow-hidden">
          <canvas
            ref={fftCanvasRef}
            width={360}
            height={110}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
          {/* Frequency Grid Lines */}
          <div className="absolute inset-0 flex justify-between px-4 pointer-events-none opacity-20">
            <div className="border-r border-zinc-700 h-full text-[9px] font-mono text-zinc-500 pt-1">100Hz</div>
            <div className="border-r border-zinc-700 h-full text-[9px] font-mono text-zinc-500 pt-1">1kHz</div>
            <div className="border-r border-zinc-700 h-full text-[9px] font-mono text-zinc-500 pt-1">10kHz</div>
          </div>
          <div className="absolute top-1/2 left-0 right-0 border-b border-zinc-800/40 pointer-events-none" />

          {/* Dynamic Curve */}
          <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 360 110">
            <defs>
              <linearGradient id="eqGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6366f1" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <path
              d={`${curvePath} L 360 110 L 0 110 Z`}
              fill="url(#eqGradient)"
              opacity={eq.enabled ? 1 : 0.2}
            />
            <path
              d={curvePath}
              fill="none"
              stroke={eq.enabled ? '#818cf8' : '#52525b'}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Control Knobs Grid */}
        <div className="grid grid-cols-3 gap-3 bg-zinc-900/10 border border-zinc-900/40 p-3 rounded-xl">
          {/* Low Band */}
          <div className="flex flex-col items-center gap-2 p-2 bg-zinc-900/30 rounded-xl border border-zinc-900">
            <span className="text-[10px] font-mono font-medium text-zinc-400 tracking-wider">LOW SHELF</span>
            <div className="flex items-center gap-3">
              <Knob
                label="Gain"
                value={eq.lowGain}
                min={-24}
                max={24}
                step={0.5}
                unit="dB"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, lowGain: val })}
              />
              <Knob
                label="Freq"
                value={eq.lowFreq}
                min={30}
                max={500}
                step={5}
                unit="Hz"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, lowFreq: val })}
              />
            </div>
          </div>

          {/* Mid Band */}
          <div className="flex flex-col items-center gap-2 p-2 bg-zinc-900/30 rounded-xl border border-zinc-900">
            <span className="text-[10px] font-mono font-medium text-zinc-400 tracking-wider">PEAKING MID</span>
            <div className="flex items-center gap-3">
              <Knob
                label="Gain"
                value={eq.midGain}
                min={-24}
                max={24}
                step={0.5}
                unit="dB"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, midGain: val })}
              />
              <Knob
                label="Freq"
                value={eq.midFreq}
                min={200}
                max={8000}
                step={50}
                unit="Hz"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, midFreq: val })}
              />
              <Knob
                label="Q"
                value={eq.midQ}
                min={0.2}
                max={8}
                step={0.1}
                unit=""
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, midQ: val })}
              />
            </div>
          </div>

          {/* High Band */}
          <div className="flex flex-col items-center gap-2 p-2 bg-zinc-900/30 rounded-xl border border-zinc-900">
            <span className="text-[10px] font-mono font-medium text-zinc-400 tracking-wider">HIGH SHELF</span>
            <div className="flex items-center gap-3">
              <Knob
                label="Gain"
                value={eq.highGain}
                min={-24}
                max={24}
                step={0.5}
                unit="dB"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, highGain: val })}
              />
              <Knob
                label="Freq"
                value={eq.highFreq}
                min={2000}
                max={18000}
                step={100}
                unit="Hz"
                color="#6366f1"
                size={50}
                onChange={(val) => onChange({ ...eq, highFreq: val })}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

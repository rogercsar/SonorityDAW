import React, { useMemo } from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from './common/Knob';
import { Activity, Power } from 'lucide-react';

interface ParametricEQProps {
  eq: TrackPlugins['eq'];
  onChange: (newEq: TrackPlugins['eq']) => void;
}

export const ParametricEQ: React.FC<ParametricEQProps> = ({ eq, onChange }) => {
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
    <div className="bg-neutral-900/90 border border-neutral-800 rounded-xl p-4 shadow-xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-neutral-800/80 mb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-200">
            EQ Paramétrico Pro 3-Band
          </h4>
        </div>
        <button
          onClick={() => onChange({ ...eq, enabled: !eq.enabled })}
          className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
            eq.enabled 
              ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/50 shadow-[0_0_10px_rgba(99,102,241,0.2)]' 
              : 'bg-neutral-800 text-neutral-500 border border-neutral-700'
          }`}
        >
          <Power className="w-3 h-3" />
          {eq.enabled ? 'ATIVO' : 'BYPASS'}
        </button>
      </div>

      {/* Visual EQ Response Graph */}
      <div className="relative w-full h-[110px] bg-neutral-950/80 rounded-lg border border-neutral-800/80 overflow-hidden mb-4">
        {/* Frequency Grid Lines */}
        <div className="absolute inset-0 flex justify-between px-4 pointer-events-none opacity-20">
          <div className="border-r border-neutral-500 h-full text-[9px] font-mono text-neutral-400 pt-1">100Hz</div>
          <div className="border-r border-neutral-500 h-full text-[9px] font-mono text-neutral-400 pt-1">1kHz</div>
          <div className="border-r border-neutral-500 h-full text-[9px] font-mono text-neutral-400 pt-1">10kHz</div>
        </div>
        <div className="absolute top-1/2 left-0 right-0 border-b border-neutral-700/40 pointer-events-none" />

        {/* Dynamic Curve */}
        <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 360 110">
          <defs>
            <linearGradient id="eqGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.4" />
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
            stroke={eq.enabled ? '#818cf8' : '#525252'}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Control Knobs Grid */}
      <div className="grid grid-cols-3 gap-3 bg-neutral-950/40 p-3 rounded-lg border border-neutral-800/60">
        {/* Low Band */}
        <div className="flex flex-col items-center gap-2 p-2 bg-neutral-900/50 rounded-lg border border-neutral-800/40">
          <span className="text-[10px] font-bold text-rose-400 tracking-wider">LOW SHELF</span>
          <div className="flex items-center gap-3">
            <Knob
              label="Gain"
              value={eq.lowGain}
              min={-24}
              max={24}
              step={0.5}
              unit="dB"
              color="#f43f5e"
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
              color="#f43f5e"
              size={50}
              onChange={(val) => onChange({ ...eq, lowFreq: val })}
            />
          </div>
        </div>

        {/* Mid Band */}
        <div className="flex flex-col items-center gap-2 p-2 bg-neutral-900/50 rounded-lg border border-neutral-800/40">
          <span className="text-[10px] font-bold text-indigo-400 tracking-wider">PEAKING MID</span>
          <div className="flex items-center gap-2">
            <Knob
              label="Gain"
              value={eq.midGain}
              min={-24}
              max={24}
              step={0.5}
              unit="dB"
              color="#818cf8"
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
              color="#818cf8"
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
              color="#818cf8"
              size={50}
              onChange={(val) => onChange({ ...eq, midQ: val })}
            />
          </div>
        </div>

        {/* High Band */}
        <div className="flex flex-col items-center gap-2 p-2 bg-neutral-900/50 rounded-lg border border-neutral-800/40">
          <span className="text-[10px] font-bold text-cyan-400 tracking-wider">HIGH SHELF</span>
          <div className="flex items-center gap-3">
            <Knob
              label="Gain"
              value={eq.highGain}
              min={-24}
              max={24}
              step={0.5}
              unit="dB"
              color="#06b6d4"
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
              color="#06b6d4"
              size={50}
              onChange={(val) => onChange({ ...eq, highFreq: val })}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

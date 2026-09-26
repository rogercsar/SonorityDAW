import React from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from './common/Knob';
import { Sliders, Gauge } from 'lucide-react';

interface CompressorPluginProps {
  compressor: TrackPlugins['compressor'];
  onChange: (newComp: TrackPlugins['compressor']) => void;
}

export const CompressorPlugin: React.FC<CompressorPluginProps> = ({ compressor, onChange }) => {
  // Estimated visual Gain Reduction based on threshold & ratio
  const grPercent = compressor.enabled 
    ? Math.min(100, Math.max(0, ((-compressor.threshold - 10) / 40) * (compressor.ratio / 4) * 35))
    : 0;

  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Compressor de Dinâmica Analógico
          </h4>
        </div>
        {/* Switch de Console Padronizado com LED */}
        <button
          type="button"
          onClick={() => onChange({ ...compressor, enabled: !compressor.enabled })}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer"
          title={compressor.enabled ? 'Clique para Bypass' : 'Clique para Ativar'}
        >
          <div
            className={`w-2 h-2 rounded-full transition-all ${
              compressor.enabled
                ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400'
                : 'bg-zinc-700/60 border border-zinc-600'
            }`}
          />
          <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
            {compressor.enabled ? 'POWER' : 'BYPASS'}
          </span>
        </button>
      </div>

      {/* Control Area with Bypass Visual Dimming */}
      <div
        className={`flex flex-col gap-4 transition-all duration-200 ${
          compressor.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        {/* Gain Reduction Meter & Transfer Curve Visualizer */}
        <div className="flex items-center gap-4 bg-zinc-900/40 p-3 rounded-xl border border-zinc-900">
          <div className="flex-1 flex flex-col justify-center">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] font-mono text-zinc-400 flex items-center gap-1">
                <Gauge className="w-3 h-3 text-zinc-400" /> GR (Gain Reduction)
              </span>
              <span className="text-[10px] font-mono font-bold text-zinc-300">
                {compressor.enabled ? `-${(grPercent * 0.24).toFixed(1)} dB` : '0.0 dB'}
              </span>
            </div>
            <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden flex flex-row-reverse border border-zinc-800">
              <div 
                className="h-full bg-gradient-to-l from-emerald-500 via-amber-500 to-rose-500 transition-all duration-75"
                style={{ width: `${grPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[8px] font-mono text-zinc-500 mt-1">
              <span>-24dB</span>
              <span>-18dB</span>
              <span>-12dB</span>
              <span>-6dB</span>
              <span>0dB</span>
            </div>
          </div>

          <div className="w-20 h-12 bg-zinc-900/60 rounded-lg border border-zinc-850 flex flex-col items-center justify-center p-1">
            <span className="text-[9px] font-mono uppercase font-medium text-zinc-500">Razão</span>
            <span className="text-xs font-mono font-bold text-zinc-200">{compressor.ratio}:1</span>
          </div>
        </div>

        {/* Knobs Grid */}
        <div className="grid grid-cols-5 gap-2 bg-zinc-900/10 border border-zinc-900/40 p-3 rounded-xl justify-items-center">
          <Knob
            label="Threshold"
            value={compressor.threshold}
            min={-60}
            max={0}
            step={1}
            unit="dB"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...compressor, threshold: val })}
          />
          <Knob
            label="Ratio"
            value={compressor.ratio}
            min={1}
            max={20}
            step={0.5}
            unit=":1"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...compressor, ratio: val })}
          />
          <Knob
            label="Attack"
            value={Math.round(compressor.attack * 1000)}
            min={1}
            max={500}
            step={1}
            unit="ms"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...compressor, attack: val / 1000 })}
          />
          <Knob
            label="Release"
            value={Math.round(compressor.release * 1000)}
            min={10}
            max={1000}
            step={10}
            unit="ms"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...compressor, release: val / 1000 })}
          />
          <Knob
            label="Knee"
            value={compressor.knee}
            min={0}
            max={40}
            step={1}
            unit="dB"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...compressor, knee: val })}
          />
        </div>
      </div>
    </div>
  );
};

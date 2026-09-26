import React from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from './common/Knob';
import { Waves, Power, Compass } from 'lucide-react';

interface ReverbDelayPluginProps {
  delayReverb: TrackPlugins['delayReverb'];
  onChange: (newDelay: TrackPlugins['delayReverb']) => void;
}

export const ReverbDelayPlugin: React.FC<ReverbDelayPluginProps> = ({ delayReverb, onChange }) => {
  return (
    <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80 mb-4">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-cyan-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Espacializador Estéreo: Delay & Reverb
          </h4>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...delayReverb, enabled: !delayReverb.enabled })}
          className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
            delayReverb.enabled 
              ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_10px_rgba(6,182,212,0.2)]' 
              : 'bg-zinc-800 text-zinc-500 border border-zinc-700'
          }`}
        >
          <Power className="w-3 h-3" />
          {delayReverb.enabled ? 'ATIVO' : 'BYPASS'}
        </button>
      </div>

      {/* Visual Spatial Echo Wave */}
      <div className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-800/80 mb-4 h-16 overflow-hidden relative">
        <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400 z-10">
          <Compass className="w-3.5 h-3.5 text-cyan-400" />
          <span>Reflexões Estéreo Ambientais</span>
        </div>
        {/* Animated echoes */}
        <div className="flex items-center gap-2 pr-2">
          {[1, 2, 3, 4, 5, 6].map((idx) => {
            const opacity = delayReverb.enabled 
              ? Math.max(0.1, 1 - (idx * 0.16 * (1 - delayReverb.feedback)))
              : 0.1;
            const height = 40 - idx * 5;
            return (
              <div
                key={idx}
                className="w-1.5 rounded-full bg-cyan-400 transition-all duration-150"
                style={{
                  height: `${height}px`,
                  opacity,
                  boxShadow: delayReverb.enabled ? '0 0 6px rgba(6,182,212,0.6)' : 'none'
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Knobs Grid */}
      <div className="grid grid-cols-4 gap-3 bg-zinc-950/40 p-3 rounded-xl border border-zinc-800/60">
        <Knob
          label="Tempo"
          value={Math.round(delayReverb.delayTime * 1000)}
          min={20}
          max={1000}
          step={10}
          unit="ms"
          color="#06b6d4"
          size={52}
          onChange={(val) => onChange({ ...delayReverb, delayTime: val / 1000 })}
        />
        <Knob
          label="Feedback"
          value={Math.round(delayReverb.feedback * 100)}
          min={0}
          max={90}
          step={1}
          unit="%"
          color="#06b6d4"
          size={52}
          onChange={(val) => onChange({ ...delayReverb, feedback: val / 100 })}
        />
        <Knob
          label="Decay"
          value={delayReverb.reverbDecay}
          min={0.2}
          max={6.0}
          step={0.1}
          unit="s"
          color="#06b6d4"
          size={52}
          onChange={(val) => onChange({ ...delayReverb, reverbDecay: val })}
        />
        <Knob
          label="Mix (Wet)"
          value={Math.round(delayReverb.mix * 100)}
          min={0}
          max={100}
          step={1}
          unit="%"
          color="#06b6d4"
          size={52}
          onChange={(val) => onChange({ ...delayReverb, mix: val / 100 })}
        />
      </div>
    </div>
  );
};

import React from 'react';
import { TrackPlugins } from '../../types/daw';
import { Knob } from './common/Knob';
import { Waves, Compass } from 'lucide-react';

interface ReverbDelayPluginProps {
  delayReverb: TrackPlugins['delayReverb'];
  onChange: (newDelay: TrackPlugins['delayReverb']) => void;
}

export const ReverbDelayPlugin: React.FC<ReverbDelayPluginProps> = ({ delayReverb, onChange }) => {
  return (
    <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-900/60">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-zinc-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Espacializador Estéreo: Delay & Reverb
          </h4>
        </div>
        {/* Switch de Console Padronizado com LED */}
        <button
          type="button"
          onClick={() => onChange({ ...delayReverb, enabled: !delayReverb.enabled })}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-all cursor-pointer"
          title={delayReverb.enabled ? 'Clique para Bypass' : 'Clique para Ativar'}
        >
          <div
            className={`w-2 h-2 rounded-full transition-all ${
              delayReverb.enabled
                ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400'
                : 'bg-zinc-700/60 border border-zinc-600'
            }`}
          />
          <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
            {delayReverb.enabled ? 'POWER' : 'BYPASS'}
          </span>
        </button>
      </div>

      <div
        className={`flex flex-col gap-4 transition-all duration-200 ${
          delayReverb.enabled ? 'opacity-100' : 'opacity-40 select-none pointer-events-none'
        }`}
      >
        {/* Visual Spatial Echo Wave */}
        <div className="flex items-center justify-between bg-zinc-900/40 p-3 rounded-xl border border-zinc-900 h-14 overflow-hidden relative">
          <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500 z-10">
            <Compass className="w-3.5 h-3.5 text-zinc-400" />
            <span>Reflexões Estéreo Ambientais</span>
          </div>
          {/* Animated echoes */}
          <div className="flex items-center gap-2 pr-2">
            {[1, 2, 3, 4, 5, 6].map((idx) => {
              const opacity = delayReverb.enabled 
                ? Math.max(0.12, 1 - (idx * 0.16 * (1 - delayReverb.feedback)))
                : 0.1;
              const height = 36 - idx * 4;
              return (
                <div
                  key={idx}
                  className="w-1.5 rounded-full bg-zinc-400 transition-all duration-150"
                  style={{
                    height: `${height}px`,
                    opacity,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Knobs Grid */}
        <div className="flex flex-wrap gap-6 p-3 bg-zinc-900/10 border border-zinc-900/40 rounded-xl justify-around items-center">
          <Knob
            label="Tempo"
            value={Math.round(delayReverb.delayTime * 1000)}
            min={20}
            max={1000}
            step={10}
            unit="ms"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...delayReverb, delayTime: val / 1000 })}
          />
          <Knob
            label="Feedback"
            value={Math.round(delayReverb.feedback * 100)}
            min={0}
            max={90}
            step={1}
            unit="%"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...delayReverb, feedback: val / 100 })}
          />
          <Knob
            label="Decay"
            value={delayReverb.reverbDecay}
            min={0.2}
            max={6.0}
            step={0.1}
            unit="s"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...delayReverb, reverbDecay: val })}
          />
          <Knob
            label="Mix (Wet)"
            value={Math.round(delayReverb.mix * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            color="#6366f1"
            size={50}
            onChange={(val) => onChange({ ...delayReverb, mix: val / 100 })}
          />
        </div>
      </div>
    </div>
  );
};

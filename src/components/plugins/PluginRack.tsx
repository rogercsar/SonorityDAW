import React, { useState } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { ParametricEQ } from './ParametricEQ';
import { CompressorPlugin } from './CompressorPlugin';
import { ReverbDelayPlugin } from './ReverbDelayPlugin';
import { DelayPlugin } from './DelayPlugin';
import { DistortionPlugin } from './DistortionPlugin';
import { FlangerPlugin } from './FlangerPlugin';
import { LimiterPlugin } from './LimiterPlugin';
import { X, Activity, Sliders, Waves, Clock, Flame, Wind, ShieldAlert } from 'lucide-react';

interface PluginRackProps {
  track: AudioTrack;
  onUpdateTrackPlugins: (trackId: string, plugins: TrackPlugins) => void;
  onClose: () => void;
}

type PluginTab = 'eq' | 'compressor' | 'delay-reverb' | 'delay' | 'distortion' | 'flanger' | 'limiter';

const TABS: { id: PluginTab; label: string; icon: React.ReactNode; color: string; activeClass: string }[] = [
  { id: 'eq',           label: 'EQ',         icon: <Activity className="w-3.5 h-3.5" />,    color: '#6366f1', activeClass: 'bg-indigo-600 text-white shadow'  },
  { id: 'compressor',   label: 'Comp',       icon: <Sliders className="w-3.5 h-3.5" />,     color: '#10b981', activeClass: 'bg-emerald-600 text-white shadow'  },
  { id: 'delay-reverb', label: 'Reverb',     icon: <Waves className="w-3.5 h-3.5" />,       color: '#06b6d4', activeClass: 'bg-cyan-600 text-white shadow'     },
  { id: 'delay',        label: 'Delay',      icon: <Clock className="w-3.5 h-3.5" />,       color: '#f59e0b', activeClass: 'bg-amber-600 text-white shadow'    },
  { id: 'distortion',   label: 'Dist',       icon: <Flame className="w-3.5 h-3.5" />,       color: '#f43f5e', activeClass: 'bg-rose-600 text-white shadow'     },
  { id: 'flanger',      label: 'Flanger',    icon: <Wind className="w-3.5 h-3.5" />,        color: '#06b6d4', activeClass: 'bg-sky-600 text-white shadow'      },
  { id: 'limiter',      label: 'Limiter',    icon: <ShieldAlert className="w-3.5 h-3.5" />, color: '#10b981', activeClass: 'bg-teal-600 text-white shadow'     },
];

export const PluginRack: React.FC<PluginRackProps> = ({
  track,
  onUpdateTrackPlugins,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<PluginTab>('eq');

  const patch = (partial: Partial<TrackPlugins>) =>
    onUpdateTrackPlugins(track.id, { ...track.plugins, ...partial });

  return (
    <div className="fixed inset-x-0 bottom-40 z-30 mx-auto max-w-4xl px-4 animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="bg-neutral-900/97 border border-neutral-700/80 rounded-2xl shadow-2xl backdrop-blur-xl overflow-hidden">

        {/* ── Top bar ─────────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-800 bg-neutral-950/70">
          {/* Track label */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="w-3.5 h-3.5 rounded-full shadow-sm" style={{ backgroundColor: track.color }} />
            <span className="font-bold text-sm text-neutral-100">
              Rack:{' '}
              <span className="text-indigo-400 font-mono">{track.name}</span>
            </span>
          </div>

          {/* Plugin tabs (scrollable on small screens) */}
          <div className="flex items-center bg-neutral-900 rounded-lg p-1 border border-neutral-800 overflow-x-auto gap-0.5 mx-3">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  activeTab === tab.id
                    ? tab.activeClass
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* Close button */}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors flex-shrink-0"
            title="Fechar Rack"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Plugin Body ──────────────────────────────────────────────────────── */}
        <div className="p-5 bg-neutral-950/40 min-h-[200px]">
          {activeTab === 'eq' && (
            <ParametricEQ eq={track.plugins.eq} onChange={(eq) => patch({ eq })} />
          )}
          {activeTab === 'compressor' && (
            <CompressorPlugin compressor={track.plugins.compressor} onChange={(compressor) => patch({ compressor })} />
          )}
          {activeTab === 'delay-reverb' && (
            <ReverbDelayPlugin delayReverb={track.plugins.delayReverb} onChange={(delayReverb) => patch({ delayReverb })} />
          )}
          {activeTab === 'delay' && (
            <DelayPlugin
              settings={track.plugins.delay}
              bpm={120}
              onChange={(delay) => patch({ delay })}
            />
          )}
          {activeTab === 'distortion' && (
            <DistortionPlugin
              settings={track.plugins.distortion}
              onChange={(distortion) => patch({ distortion })}
            />
          )}
          {activeTab === 'flanger' && (
            <FlangerPlugin
              settings={track.plugins.flanger}
              onChange={(flanger) => patch({ flanger })}
            />
          )}
          {activeTab === 'limiter' && (
            <LimiterPlugin
              settings={track.plugins.limiter}
              onChange={(limiter) => patch({ limiter })}
            />
          )}
        </div>
      </div>
    </div>
  );
};

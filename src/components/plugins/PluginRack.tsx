import React, { useState } from 'react';
import { AudioTrack, TrackPlugins } from '../../types/daw';
import { ParametricEQ } from './ParametricEQ';
import { CompressorPlugin } from './CompressorPlugin';
import { ReverbDelayPlugin } from './ReverbDelayPlugin';
import { DelayPlugin } from './DelayPlugin';
import { DistortionPlugin } from './DistortionPlugin';
import { FlangerPlugin } from './FlangerPlugin';
import { LimiterPlugin } from './LimiterPlugin';
import { AutoTunePlugin } from './AutoTunePlugin';
import { VstEffectSlot } from './VstEffectSlot';
import { CompanionScannerModal } from '../instruments/CompanionScannerModal';
import { X, Activity, Sliders, Waves, Clock, Flame, Wind, ShieldAlert, Sparkles, Cpu, Mic2 } from 'lucide-react';

interface PluginRackProps {
  track: AudioTrack;
  onUpdateTrackPlugins: (trackId: string, plugins: TrackPlugins) => void;
  onClose: () => void;
  onOpenAIAnalysis?: (track: AudioTrack) => void;
}

type PluginTab = 'eq' | 'compressor' | 'autotune' | 'delay-reverb' | 'delay' | 'distortion' | 'flanger' | 'limiter' | 'vst-fx';

const TABS: { id: PluginTab; label: string; icon: React.ReactNode; color: string; activeClass: string }[] = [
  { id: 'eq',           label: 'EQ',         icon: <Activity className="w-3.5 h-3.5" />,    color: '#6366f1', activeClass: 'bg-indigo-600 text-white shadow'  },
  { id: 'compressor',   label: 'Comp',       icon: <Sliders className="w-3.5 h-3.5" />,     color: '#10b981', activeClass: 'bg-emerald-600 text-white shadow'  },
  { id: 'autotune',     label: 'AutoTune',   icon: <Mic2 className="w-3.5 h-3.5" />,        color: '#ec4899', activeClass: 'bg-pink-600 text-white shadow'     },
  { id: 'delay-reverb', label: 'Reverb',     icon: <Waves className="w-3.5 h-3.5" />,       color: '#06b6d4', activeClass: 'bg-cyan-600 text-white shadow'     },
  { id: 'delay',        label: 'Delay',      icon: <Clock className="w-3.5 h-3.5" />,       color: '#f59e0b', activeClass: 'bg-amber-600 text-white shadow'    },
  { id: 'distortion',   label: 'Dist',       icon: <Flame className="w-3.5 h-3.5" />,       color: '#f43f5e', activeClass: 'bg-rose-600 text-white shadow'     },
  { id: 'flanger',      label: 'Flanger',    icon: <Wind className="w-3.5 h-3.5" />,        color: '#06b6d4', activeClass: 'bg-sky-600 text-white shadow'      },
  { id: 'limiter',      label: 'Limiter',    icon: <ShieldAlert className="w-3.5 h-3.5" />, color: '#10b981', activeClass: 'bg-teal-600 text-white shadow'     },
  { id: 'vst-fx',       label: 'VST FX',     icon: <Cpu className="w-3.5 h-3.5" />,         color: '#a855f7', activeClass: 'bg-purple-600 text-white shadow'   },
];

export const PluginRack: React.FC<PluginRackProps> = ({
  track,
  onUpdateTrackPlugins,
  onClose,
  onOpenAIAnalysis,
}) => {
  const [activeTab, setActiveTab] = useState<PluginTab>('eq');
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const patch = (partial: Partial<TrackPlugins>) =>
    onUpdateTrackPlugins(track.id, { ...track.plugins, ...partial });

  const isMaster = track.id === 'master-bus';

  return (
    <div className="fixed inset-x-0 bottom-40 z-30 mx-auto max-w-5xl px-4 animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="bg-neutral-900/97 border border-neutral-700/80 rounded-2xl shadow-2xl backdrop-blur-xl overflow-hidden">

        {/* ── Top bar ─────────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-neutral-800 bg-neutral-950/70 gap-2">
          {/* Track label */}
          <div className="flex items-center gap-2 flex-shrink-0 min-w-0">
            <div className="w-3 h-3 rounded-full shadow-sm flex-shrink-0" style={{ backgroundColor: track.color }} />
            <span className="font-bold text-xs sm:text-sm text-neutral-100 flex items-center gap-1 truncate">
              <span className="text-neutral-400 font-medium">Rack:</span>
              <span className="text-indigo-400 font-mono truncate max-w-[130px] sm:max-w-[180px]">{track.name}</span>
            </span>
          </div>

          {/* Plugin tabs (fits all 7 plugins neatly without scrolling) */}
          <div className="flex items-center bg-neutral-900/90 rounded-lg p-0.5 border border-neutral-800 gap-0.5 mx-1 flex-shrink-0">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-all whitespace-nowrap ${
                  activeTab === tab.id
                    ? tab.activeClass
                    : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Right Action Buttons: AI Analysis Button & Close */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onOpenAIAnalysis && (
              <button
                onClick={() => onOpenAIAnalysis(track)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 shadow-md shadow-indigo-600/30 border border-white/20 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                title={
                  isMaster
                    ? 'Analisar e Otimizar Master Bus com IA (LUFS, EQ e Compressão)'
                    : `Analisar e Otimizar FX do Canal "${track.name}" com IA`
                }
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse flex-shrink-0" />
                <span className="whitespace-nowrap">
                  {isMaster ? 'IA Master' : 'Análise IA'}
                </span>
              </button>
            )}

            {/* Close button */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
              title="Fechar Rack"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Plugin Body ──────────────────────────────────────────────────────── */}
        <div className="p-5 bg-neutral-950/40 min-h-[200px]">
          {activeTab === 'eq' && (
            <ParametricEQ eq={track.plugins.eq} onChange={(eq) => patch({ eq })} />
          )}
          {activeTab === 'compressor' && (
            <CompressorPlugin compressor={track.plugins.compressor} onChange={(compressor) => patch({ compressor })} />
          )}
          {activeTab === 'autotune' && (
            <AutoTunePlugin
              autotune={track.plugins.autotune}
              onChange={(autotune) => patch({ autotune })}
            />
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
          {activeTab === 'vst-fx' && (
            <VstEffectSlot
              track={track}
              onUpdateTrackPlugins={onUpdateTrackPlugins}
              onOpenScanner={() => setIsScannerOpen(true)}
            />
          )}
        </div>
      </div>

      {isScannerOpen && (
        <CompanionScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onSelectInstrument={() => {
            setActiveTab('vst-fx');
          }}
        />
      )}
    </div>
  );
};

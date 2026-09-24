import React, { useEffect, useState } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { Sliders, Volume2, ChevronDown, ChevronUp } from 'lucide-react';

interface MixerProps {
  tracks: AudioTrack[];
  masterVolume: number;
  onUpdateMasterVolume: (volume: number) => void;
  onUpdateTrack: (updated: AudioTrack) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
}

export const Mixer: React.FC<MixerProps> = ({
  tracks,
  masterVolume,
  onUpdateMasterVolume,
  onUpdateTrack,
  onOpenPlugins,
  selectedTrackId,
  onSelectTrack,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [trackPeaks, setTrackPeaks] = useState<{ [id: string]: number }>({});
  const [masterPeak, setMasterPeak] = useState<number>(0);

  // Poll real-time VU meter peaks from audio engine
  useEffect(() => {
    let animId: number;
    const updateMeters = () => {
      const peaks: { [id: string]: number } = {};
      tracks.forEach((t) => {
        peaks[t.id] = audioEngine.getTrackPeak(t.id);
      });
      setTrackPeaks(peaks);
      setMasterPeak(audioEngine.getMasterPeak());
      animId = requestAnimationFrame(updateMeters);
    };

    animId = requestAnimationFrame(updateMeters);
    return () => cancelAnimationFrame(animId);
  }, [tracks]);

  if (isCollapsed) {
    return (
      <div className="h-8 bg-neutral-900 border-t border-neutral-800 px-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-2 text-xs font-bold text-neutral-300">
          <Sliders className="w-3.5 h-3.5 text-indigo-400" />
          <span>Console de Mixagem (Oculto)</span>
        </div>
        <button
          onClick={() => setIsCollapsed(false)}
          className="text-neutral-400 hover:text-white p-1"
          title="Expandir Mixer"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="h-80 bg-neutral-950 border-t border-neutral-800 flex flex-col z-20 shadow-2xl select-none">
      {/* Mixer Header */}
      <div className="h-7 bg-neutral-900/90 border-b border-neutral-800 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-indigo-400" />
          <span className="text-xs font-bold tracking-wider text-neutral-300 uppercase">
            Console de Mixagem Profissional Multitrack
          </span>
        </div>
        <button
          onClick={() => setIsCollapsed(true)}
          className="text-neutral-400 hover:text-white p-1"
          title="Recolher Mixer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Mixer Strips Container */}
      <div className="flex-1 flex overflow-x-auto p-2 gap-2">
        {/* Track Channel Strips */}
        {tracks.map((track) => {
          const peak = trackPeaks[track.id] || 0;
          const peakPercent = Math.min(100, Math.round(peak * 120));
          const volDb = track.isMuted
            ? '-inf'
            : (20 * Math.log10(track.volume || 0.0001)).toFixed(1);

          return (
            <div
              key={track.id}
              onClick={() => onSelectTrack(track.id)}
              className={`w-32 flex-shrink-0 bg-neutral-900/90 rounded-xl border flex flex-col p-2 transition-all shadow-md ${
                track.id === selectedTrackId
                  ? 'border-indigo-500 ring-2 ring-indigo-500/40 bg-neutral-900'
                  : 'border-neutral-800 hover:border-neutral-700'
              }`}
            >
              {/* Channel Strip Header with Color Bar */}
              <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5 mb-1.5 flex-shrink-0">
                <div className="flex items-center gap-1.5 overflow-hidden flex-1">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: track.color }} />
                  <span className="text-[11px] font-bold text-neutral-100 truncate" title={track.name}>
                    {track.name}
                  </span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPlugins(track);
                  }}
                  className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-neutral-800 hover:bg-indigo-600 text-indigo-300 hover:text-white transition-colors border border-neutral-700/60"
                  title="Abrir Rack de Plugins"
                >
                  FX
                </button>
              </div>

              {/* Pan Slider with Center Detent */}
              <div className="flex items-center justify-between text-[9px] font-mono text-neutral-400 mb-1.5 bg-neutral-950/60 px-1.5 py-1 rounded border border-neutral-800/80 flex-shrink-0">
                <span className="text-[8px] font-bold text-neutral-500">PAN</span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={track.pan}
                  onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
                  className="w-12 h-1 bg-neutral-800 rounded appearance-none cursor-pointer accent-cyan-400"
                />
                <span className="font-bold text-neutral-300 w-6 text-right">
                  {track.pan === 0 ? 'C' : track.pan > 0 ? `R${Math.round(track.pan * 100)}` : `L${Math.abs(Math.round(track.pan * 100))}`}
                </span>
              </div>

              {/* Fader & Metering Area with dB Scale */}
              <div className="flex-1 flex items-center justify-between px-1 py-1 bg-neutral-950/40 rounded-lg border border-neutral-800/60 relative my-0.5">
                {/* dB Scale Labels */}
                <div className="flex flex-col justify-between h-24 text-[7px] font-mono text-neutral-500 select-none py-1">
                  <span>+6</span>
                  <span>0</span>
                  <span>-6</span>
                  <span>-12</span>
                  <span>-24</span>
                  <span>-∞</span>
                </div>

                {/* Vertical Studio Fader with Realistic Track */}
                <div className="relative h-24 flex items-center justify-center">
                  {/* Visual Track Slot */}
                  <div className="absolute w-1.5 h-20 bg-neutral-950 rounded-full border border-neutral-800 pointer-events-none" />
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.01"
                    value={track.volume}
                    onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
                    className="studio-fader"
                  />
                </div>

                {/* Real-time LED VU Meter */}
                <div className="w-2.5 h-24 bg-neutral-950 rounded-full border border-neutral-800 overflow-hidden flex flex-col-reverse p-0.5">
                  <div
                    className="w-full rounded-full transition-all duration-75 bg-gradient-to-t from-emerald-500 via-amber-400 to-rose-500"
                    style={{ height: `${peakPercent}%` }}
                  />
                </div>
              </div>

              {/* Volume dB Display */}
              <div className="text-center font-mono text-[10px] text-neutral-300 font-bold my-1 flex-shrink-0">
                {volDb === '-inf' ? 'MUTE' : `${volDb} dB`}
              </div>

              {/* Studio Mute and Solo Buttons (SSL style backlit LEDs) */}
              <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-neutral-800 flex-shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTrack({ ...track, isMuted: !track.isMuted });
                  }}
                  className={`py-1 rounded text-[10px] font-bold transition-all border ${
                    track.isMuted
                      ? 'btn-led-red text-white border-red-500 shadow-md'
                      : 'bg-neutral-800/90 text-neutral-400 hover:text-white border-neutral-700/60'
                  }`}
                  title="Silenciar Canal"
                >
                  MUTE
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateTrack({ ...track, isSoloed: !track.isSoloed });
                  }}
                  className={`py-1 rounded text-[10px] font-bold transition-all border ${
                    track.isSoloed
                      ? 'btn-led-amber text-neutral-950 font-black border-amber-400 shadow-md'
                      : 'bg-neutral-800/90 text-neutral-400 hover:text-white border-neutral-700/60'
                  }`}
                  title="Solo Canal"
                >
                  SOLO
                </button>
              </div>
            </div>
          );
        })}

        {/* Master Bus Channel Strip (Pinned to the right) */}
        <div className="w-36 flex-shrink-0 bg-neutral-900 border-2 border-indigo-500/50 rounded-xl flex flex-col p-2 ml-auto shadow-2xl relative">
          <div className="border-b border-neutral-800 pb-1.5 mb-1.5 text-center flex-shrink-0">
            <span className="text-[11px] font-black text-indigo-400 tracking-wider">
              MASTER OUT
            </span>
          </div>

          {/* Master dB Scale & Dual Faders/Meters */}
          <div className="flex-1 flex items-center justify-between px-1 py-1 bg-neutral-950/60 rounded-lg border border-neutral-800/80 relative my-0.5">
            {/* dB Scale */}
            <div className="flex flex-col justify-between h-24 text-[7px] font-mono text-neutral-500 select-none py-1">
              <span>+6</span>
              <span>0</span>
              <span>-6</span>
              <span>-12</span>
              <span>-24</span>
              <span>-∞</span>
            </div>

            {/* Master Fader with Active Two-Way State */}
            <div className="relative h-24 flex items-center justify-center">
              <div className="absolute w-2 h-20 bg-neutral-950 rounded-full border border-neutral-800 pointer-events-none" />
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.01"
                value={masterVolume}
                onChange={(e) => onUpdateMasterVolume(parseFloat(e.target.value))}
                className="studio-fader"
                title={`Master Volume: ${Math.round(masterVolume * 100)}%`}
              />
            </div>

            {/* Master Stereo Dual VU Meters (L & R Channels) */}
            <div className="flex gap-1">
              <div className="w-2.5 h-24 bg-neutral-950 rounded-full border border-neutral-800 overflow-hidden flex flex-col-reverse p-0.5" title="Left Channel Peak">
                <div
                  className="w-full rounded-full transition-all duration-75 bg-gradient-to-t from-emerald-500 via-amber-400 to-rose-500"
                  style={{ height: `${Math.min(100, Math.round(masterPeak * 125))}%` }}
                />
              </div>
              <div className="w-2.5 h-24 bg-neutral-950 rounded-full border border-neutral-800 overflow-hidden flex flex-col-reverse p-0.5" title="Right Channel Peak">
                <div
                  className="w-full rounded-full transition-all duration-75 bg-gradient-to-t from-emerald-500 via-amber-400 to-rose-500"
                  style={{ height: `${Math.min(100, Math.round(masterPeak * 115))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Master dB Display */}
          <div className="text-center font-mono text-[10px] text-indigo-300 font-bold my-1 flex-shrink-0">
            {masterVolume === 0 ? '-inf' : `${(20 * Math.log10(masterVolume)).toFixed(1)} dB`}
          </div>

          {/* Stereo Status */}
          <div className="text-center text-[9px] font-mono text-emerald-400 pt-1 border-t border-neutral-800 flex items-center justify-center gap-1 font-bold flex-shrink-0">
            <Volume2 className="w-3 h-3" />
            <span>STEREO BUS</span>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState, useRef } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { virtualInstrumentEngine } from '../../services/virtualInstrumentEngine';
import {
  Sliders,
  Volume2,
  VolumeX,
  Headphones,
  Piano,
  ChevronDown,
  ChevronUp,
  Circle,
  Link2,
  Unlink2,
} from 'lucide-react';

interface MixerProps {
  tracks: AudioTrack[];
  masterVolume: number;
  onUpdateMasterVolume: (volume: number) => void;
  onUpdateTrack: (updated: AudioTrack) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onOpenVI?: (track: AudioTrack) => void;
  onOpenMasterFX?: () => void;
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  isMetronomeActive?: boolean;
  /** When true, renders ONLY the Master Bus strip (for sidebar console layouts) */
  masterOnly?: boolean;
}

type ViewMode = 'standard' | 'compact';

export const Mixer: React.FC<MixerProps> = ({
  tracks,
  masterVolume,
  onUpdateMasterVolume,
  onUpdateTrack,
  onOpenPlugins,
  onOpenVI,
  onOpenMasterFX,
  selectedTrackId,
  onSelectTrack,
  isMetronomeActive = false,
  masterOnly = false,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mixerHeight, setMixerHeight] = useState(280);
  const [masterPeak, setMasterPeak] = useState<number>(0);
  const [viewMode, setViewMode] = useState<ViewMode>('standard');

  // Master L/R split state
  const [masterLinked, setMasterLinked] = useState(true);
  const [masterL, setMasterL] = useState(masterVolume);
  const [masterR, setMasterR] = useState(masterVolume);

  const isResizingRef = useRef(false);
  const startYRef = useRef(0);
  const startHeightRef = useRef(280);

  const handleMasterVolumeChange = (vol: number) => {
    onUpdateMasterVolume(vol);
    audioEngine.setMasterVolume(vol);
    if (masterLinked) {
      setMasterL(vol);
      setMasterR(vol);
    }
  };

  const handleMasterLChange = (vol: number) => {
    setMasterL(vol);
    if (masterLinked) {
      setMasterR(vol);
      onUpdateMasterVolume(vol);
      audioEngine.setMasterVolume(vol);
    } else {
      const avg = (vol + masterR) / 2;
      onUpdateMasterVolume(avg);
      audioEngine.setMasterVolume(avg);
    }
  };

  const handleMasterRChange = (vol: number) => {
    setMasterR(vol);
    if (masterLinked) {
      setMasterL(vol);
      onUpdateMasterVolume(vol);
      audioEngine.setMasterVolume(vol);
    } else {
      const avg = (masterL + vol) / 2;
      onUpdateMasterVolume(avg);
      audioEngine.setMasterVolume(avg);
    }
  };

  const toggleLink = () => {
    const nextLinked = !masterLinked;
    setMasterLinked(nextLinked);
    if (nextLinked) {
      setMasterL(masterVolume);
      setMasterR(masterVolume);
    }
  };

  // Sync masterL/R when masterVolume prop changes externally
  useEffect(() => {
    if (masterLinked) {
      setMasterL(masterVolume);
      setMasterR(masterVolume);
    }
  }, [masterVolume, masterLinked]);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    startYRef.current = e.clientY;
    startHeightRef.current = mixerHeight;
    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const deltaY = startYRef.current - moveEvent.clientY;
      const newHeight = Math.max(160, Math.min(520, startHeightRef.current + deltaY));
      setMixerHeight(newHeight);
    };
    const handleMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // ── High-Performance Real-Time Canvas VU Meter Loop (Zero React State Re-renders) ──
  useEffect(() => {
    let animId: number;
    const trackDecayMap = new Map<string, number>();
    const dataArrayMap = new Map<string, Uint8Array<ArrayBuffer>>();

    const updateMeters = () => {
      const masterPk = audioEngine.getMasterPeak();
      setMasterPeak(masterPk);

      const canvasElements = document.querySelectorAll<HTMLCanvasElement>('canvas[data-track-id]');
      canvasElements.forEach((canvas) => {
        const trackId = canvas.getAttribute('data-track-id');
        if (!trackId) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;

        // 1. Coleta do nó de saída isolado da trilha (post-fader / post-gain) + Instrumentos Virtuais
        let rawPeak = 0;
        const analyser = audioEngine.getTrackNodes(trackId)?.analyserNode || audioEngine.getTrackAnalyser(trackId);
        if (analyser) {
          let dataArray = dataArrayMap.get(trackId);
          if (!dataArray || dataArray.length !== analyser.frequencyBinCount) {
            dataArray = new Uint8Array(analyser.frequencyBinCount);
            dataArrayMap.set(trackId, dataArray);
          }
          analyser.getByteTimeDomainData(dataArray);
          for (let i = 0; i < dataArray.length; i++) {
            const v = Math.abs(dataArray[i] - 128) / 128;
            if (v > rawPeak) rawPeak = v;
          }
        }

        // Captura picos de volume de instrumentos virtuais (scanned instruments / Tone.js) e entradas em tempo real
        const viPeak = virtualInstrumentEngine.getTrackPeak(trackId);
        const enginePeak = audioEngine.getTrackPeak(trackId);
        const activeInstPeak = Math.max(viPeak, enginePeak);
        if (activeInstPeak > rawPeak) {
          const trackObj = tracks.find((t) => t.id === trackId);
          if (trackObj?.isMuted) {
            rawPeak = 0;
          } else {
            const faderVol = typeof trackObj?.volume === 'number' ? trackObj.volume : 1;
            rawPeak = Math.max(rawPeak, activeInstPeak * faderVol);
          }
        }

        // 2. Smooth Decay de 0.85 para caimento suave de pico por frame
        const prevLevel = trackDecayMap.get(trackId) || 0;
        const newLevel = rawPeak > 0
          ? Math.max(rawPeak, prevLevel * 0.85)
          : prevLevel * 0.85;
        const smoothedLevel = Math.min(1.0, Math.max(0, newLevel));
        trackDecayMap.set(trackId, smoothedLevel);

        // 3. Renderização no Canvas 2D
        ctx.clearRect(0, 0, w, h);

        // Fundo dark
        ctx.fillStyle = 'rgba(9, 9, 11, 0.7)';
        ctx.fillRect(0, 0, w, h);

        const isHorizontal = canvas.getAttribute('data-orientation') === 'horizontal';

        if (isHorizontal) {
          // Orientação horizontal (modo compacto)
          if (smoothedLevel > 0.005) {
            const barW = smoothedLevel * w;
            const grad = ctx.createLinearGradient(0, 0, w, 0);
            grad.addColorStop(0, '#10b981');    // Verde (< -12dB)
            grad.addColorStop(0.63, '#10b981');
            grad.addColorStop(0.64, '#f59e0b'); // Laranja (-12dB a -3dB)
            grad.addColorStop(0.90, '#f59e0b');
            grad.addColorStop(0.91, '#ef4444'); // Vermelho (> -3dB)
            grad.addColorStop(1.0, '#ef4444');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, barW, h);
          }
        } else {
          // Orientação vertical (modo padrão): barra sobe da base para o topo
          if (smoothedLevel > 0.005) {
            const barH = smoothedLevel * h;
            const yTop = h - barH;

            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, '#ef4444');    // Acima de -3dB (topo)
            grad.addColorStop(0.10, '#ef4444');
            grad.addColorStop(0.11, '#f59e0b'); // -12dB a -3dB
            grad.addColorStop(0.37, '#f59e0b');
            grad.addColorStop(0.38, '#10b981'); // Abaixo de -12dB (base)
            grad.addColorStop(1.0, '#10b981');

            ctx.fillStyle = grad;
            ctx.fillRect(0, yTop, w, barH);

            // Peak cap sutil
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.fillRect(0, yTop, w, 1);
          }
        }
      });

      // Master Canvas Meters (L e R)
      const masterCanvases = document.querySelectorAll<HTMLCanvasElement>('canvas[data-master-channel]');
      masterCanvases.forEach((mCanvas) => {
        const ch = mCanvas.getAttribute('data-master-channel');
        const mCtx = mCanvas.getContext('2d');
        if (!mCtx) return;
        const mw = mCanvas.width;
        const mh = mCanvas.height;

        const masterPkVal = ch === 'L' ? masterPk * 1.02 : masterPk * 0.98;
        const prevMaster = trackDecayMap.get(`master-${ch}`) || 0;
        const newMaster = masterPkVal > 0 ? Math.max(masterPkVal, prevMaster * 0.85) : prevMaster * 0.85;
        const smoothedMaster = Math.min(1.0, Math.max(0, newMaster));
        trackDecayMap.set(`master-${ch}`, smoothedMaster);

        mCtx.clearRect(0, 0, mw, mh);
        mCtx.fillStyle = 'rgba(9, 9, 11, 0.8)';
        mCtx.fillRect(0, 0, mw, mh);

        if (smoothedMaster > 0.005) {
          const mBarH = smoothedMaster * mh;
          const mYTop = mh - mBarH;
          const grad = mCtx.createLinearGradient(0, 0, 0, mh);
          grad.addColorStop(0, '#ef4444');
          grad.addColorStop(0.10, '#ef4444');
          grad.addColorStop(0.11, '#f59e0b');
          grad.addColorStop(0.37, '#f59e0b');
          grad.addColorStop(0.38, '#10b981');
          grad.addColorStop(1.0, '#10b981');
          mCtx.fillStyle = grad;
          mCtx.fillRect(0, mYTop, mw, mBarH);

          mCtx.fillStyle = 'rgba(255, 255, 255, 0.5)';
          mCtx.fillRect(0, mYTop, mw, 1);
        }
      });

      animId = requestAnimationFrame(updateMeters);
    };

    animId = requestAnimationFrame(updateMeters);
    return () => {
      cancelAnimationFrame(animId);
    };
  }, [tracks]);

  // ── masterOnly: Dedicated Pro Vertical Console for Master Bus (Never stretched, perfectly proportioned) ──
  if (masterOnly) {
    const fmtDb = (v: number) => (v === 0 ? '-∞' : (20 * Math.log10(v)).toFixed(1));
    const masterDbLinked = fmtDb(masterVolume);
    const masterDbL = fmtDb(masterL);
    const masterDbR = fmtDb(masterR);
    const peakDb = masterPeak > 0 ? (20 * Math.log10(masterPeak)).toFixed(1) : '-∞';
    const isOverload = masterPeak >= 0.99;

    return (
      <div className="flex-1 flex flex-col bg-zinc-950 overflow-hidden min-h-0 select-none">
        {/* Single Clean Console Header */}
        <div className="h-8 flex-shrink-0 flex items-center justify-between px-3 border-b border-zinc-900 bg-zinc-950">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isOverload ? 'bg-rose-500 animate-ping' : 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.8)]'}`} />
            <span className="text-[10px] font-mono font-black text-indigo-400 uppercase tracking-widest truncate">
              Master Bus
            </span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={toggleLink}
              className={`p-1 rounded text-[9px] font-bold border transition-all flex items-center gap-0.5 cursor-pointer ${masterLinked
                  ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/50'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              title={masterLinked ? 'Stereo Linked — clique para separar L/R' : 'Split L/R — clique para unificar'}
            >
              {masterLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3 text-amber-400" />}
            </button>
            {onOpenMasterFX && (
              <button
                onClick={onOpenMasterFX}
                className="p-1 rounded bg-zinc-800 hover:bg-emerald-600 text-emerald-400 hover:text-white transition-colors border border-zinc-700/60 cursor-pointer flex items-center gap-1"
                title="Master FX Rack (Plugins)"
              >
                <Sliders className="w-3 h-3" />
                <span className="text-[9px] font-bold font-mono">FX</span>
              </button>
            )}
          </div>
        </div>

        {/* Console Body — auto-fitting and nicely proportioned */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 flex flex-col gap-2 justify-between">

          {/* Digital Readout & Peak Meter Card */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-2 flex items-center justify-between flex-shrink-0 shadow-sm">
            <div className="flex flex-col">
              <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-wider">True Peak</span>
              <span className={`font-mono text-xs font-bold ${isOverload ? 'text-rose-400 animate-pulse font-black' : masterPeak > 0.79 ? 'text-amber-400' : 'text-emerald-400'
                }`}>
                {peakDb} dB
              </span>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-wider">Level</span>
              <span className="font-mono text-xs font-bold text-indigo-300">
                {masterDbLinked} dB
              </span>
            </div>

            <button
              onClick={() => {
                handleMasterVolumeChange(1.0);
                if (!masterLinked) {
                  handleMasterLChange(1.0);
                  handleMasterRChange(1.0);
                }
              }}
              className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] font-mono font-bold text-zinc-300 hover:text-white border border-zinc-700/60 transition-all cursor-pointer"
              title="Redefinir volume para 0.0 dB (Unity Gain)"
            >
              0 dB
            </button>
          </div>

          {/* Quick Monitor Controls (MUTE / DIM / STEREO) */}
          <div className="grid grid-cols-3 gap-1 flex-shrink-0">
            <button
              onClick={() => {
                if (masterVolume === 0) {
                  handleMasterVolumeChange(1.0);
                } else {
                  handleMasterVolumeChange(0);
                }
              }}
              className={`py-1 rounded text-[9px] font-mono font-black border transition-all cursor-pointer flex items-center justify-center gap-1 ${masterVolume === 0
                  ? 'bg-rose-600 text-white border-rose-500 shadow-sm shadow-rose-950/50'
                  : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800'
                }`}
              title="Silenciar Saída Master (Mute)"
            >
              <VolumeX className="w-2.5 h-2.5" />
              MUTE
            </button>

            <button
              onClick={() => {
                if (Math.abs(masterVolume - 0.1) < 0.02) {
                  handleMasterVolumeChange(1.0);
                } else {
                  handleMasterVolumeChange(0.1);
                }
              }}
              className={`py-1 rounded text-[9px] font-mono font-black border transition-all cursor-pointer flex items-center justify-center gap-1 ${Math.abs(masterVolume - 0.1) < 0.02
                  ? 'bg-amber-600 text-white border-amber-500 shadow-sm shadow-amber-950/50'
                  : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800'
                }`}
              title="Diminuir saída em -20 dB (Dim)"
            >
              DIM
            </button>

            <button
              onClick={toggleLink}
              className={`py-1 rounded text-[9px] font-mono font-black border transition-all cursor-pointer flex items-center justify-center gap-1 ${!masterLinked
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800'
                }`}
              title={masterLinked ? "Modo Stereo Unificado" : "Modo Canais L/R Separados"}
            >
              {masterLinked ? 'STEREO' : 'SPLIT'}
            </button>
          </div>

          {/* Fader & Dual Meters Section — proportioned within available space, min 140px, max 300px */}
          <div className="flex-1 min-h-[140px] max-h-[300px] flex items-stretch justify-between p-2 bg-zinc-900/40 rounded-xl border border-zinc-800/80 shadow-inner relative gap-2">

            {/* dB scale markings */}
            <div className="flex flex-col justify-between text-[7px] font-mono text-zinc-500 select-none py-1 uppercase flex-shrink-0">
              <span className="text-rose-400">+6</span>
              <span className="text-amber-400">+3</span>
              <span className="text-zinc-200 font-bold">0</span>
              <span>-3</span>
              <span>-6</span>
              <span>-12</span>
              <span>-18</span>
              <span>-24</span>
              <span>-36</span>
              <span className="text-zinc-600">-∞</span>
            </div>

            {/* Fader Area */}
            {masterLinked ? (
              <div
                className="relative flex-1 flex items-center justify-center cursor-pointer min-w-0"
                onDoubleClick={() => handleMasterVolumeChange(1.0)}
                title={`Master Fader: ${masterDbLinked} dB (Duplo clique para 0 dB)`}
              >
                {/* Visual recessed track slot */}
                <div className="absolute w-2 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '6px', bottom: '6px' }} />
                {/* 0dB unity center tick line */}
                <div className="absolute w-5 h-px bg-zinc-600 pointer-events-none" style={{ top: '33.33%' }} />

                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={masterVolume}
                  onChange={(e) => handleMasterVolumeChange(parseFloat(e.target.value))}
                  onDoubleClick={() => handleMasterVolumeChange(1.0)}
                  className="studio-fader cursor-pointer h-full accent-indigo-500"
                />
              </div>
            ) : (
              /* Split L/R Dual Faders */
              <div className="flex gap-2 flex-1 min-w-0">
                <div className="flex flex-col items-center flex-1 min-w-0">
                  <span className="text-[8px] font-mono font-bold text-rose-400 mb-0.5">L</span>
                  <div
                    className="relative flex-1 w-full flex items-center justify-center cursor-pointer"
                    onDoubleClick={() => handleMasterLChange(1.0)}
                    title={`Master L: ${masterDbL} dB`}
                  >
                    <div className="absolute w-1.5 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '6px', bottom: '6px' }} />
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.01"
                      value={masterL}
                      onChange={(e) => handleMasterLChange(parseFloat(e.target.value))}
                      onDoubleClick={() => handleMasterLChange(1.0)}
                      className="studio-fader cursor-pointer h-full accent-rose-400"
                    />
                  </div>
                  <span className="text-[7px] font-mono text-rose-300 mt-0.5">{masterDbL}</span>
                </div>
                <div className="flex flex-col items-center flex-1 min-w-0">
                  <span className="text-[8px] font-mono font-bold text-cyan-400 mb-0.5">R</span>
                  <div
                    className="relative flex-1 w-full flex items-center justify-center cursor-pointer"
                    onDoubleClick={() => handleMasterRChange(1.0)}
                    title={`Master R: ${masterDbR} dB`}
                  >
                    <div className="absolute w-1.5 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '6px', bottom: '6px' }} />
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.01"
                      value={masterR}
                      onChange={(e) => handleMasterRChange(parseFloat(e.target.value))}
                      onDoubleClick={() => handleMasterRChange(1.0)}
                      className="studio-fader cursor-pointer h-full accent-cyan-400"
                    />
                  </div>
                  <span className="text-[7px] font-mono text-cyan-300 mt-0.5">{masterDbR}</span>
                </div>
              </div>
            )}

            {/* High-Resolution Real-Time VU Meters */}
            <div className="flex gap-1.5 self-stretch items-center flex-shrink-0">
              <div className="flex flex-col items-center h-full gap-0.5">
                <span className="text-[7px] font-black text-rose-400">L</span>
                <canvas
                  data-master-channel="L"
                  width={10}
                  height={180}
                  className="bg-zinc-950 rounded border border-zinc-800/90 flex-1 w-2.5"
                  title="Master L Hardware Meter"
                />
              </div>
              <div className="flex flex-col items-center h-full gap-0.5">
                <span className="text-[7px] font-black text-cyan-400">R</span>
                <canvas
                  data-master-channel="R"
                  width={10}
                  height={180}
                  className="bg-zinc-950 rounded border border-zinc-800/90 flex-1 w-2.5"
                  title="Master R Hardware Meter"
                />
              </div>
            </div>
          </div>

          {/* Footer Routing & Hardware Status */}
          <div className="py-1.5 px-2 bg-zinc-900/40 rounded-lg border border-zinc-900 flex items-center justify-between text-[9px] font-mono text-zinc-400 flex-shrink-0">
            <div className="flex items-center gap-1 text-emerald-400 font-bold">
              <Volume2 className="w-3 h-3" />
              <span>OUT 1/2</span>
            </div>
            <span className="text-zinc-500">48kHz • 24b</span>
          </div>

        </div>
      </div>
    );
  }

  if (isCollapsed) {
    return (
      <div className="h-8 bg-zinc-950 border-t border-zinc-900 px-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-300">
          <Sliders className="w-3.5 h-3.5 text-indigo-400" />
          <span>Console de Mixagem</span>
        </div>
        <button
          onClick={() => setIsCollapsed(false)}
          className="text-zinc-400 hover:text-white p-1 transition-colors cursor-pointer"
          title="Expandir Mixer"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ height: `${mixerHeight}px`, maxHeight: '48vh' }}
      className="bg-zinc-950 border-t border-zinc-900 flex flex-col z-20 shadow-2xl select-none flex-shrink-0"
    >
      {/* Resizer */}
      <div
        onMouseDown={handleStartResize}
        onDoubleClick={() => setMixerHeight(280)}
        className="h-1.5 w-full bg-zinc-900 hover:bg-indigo-500 cursor-row-resize flex items-center justify-center transition-colors group z-30 flex-shrink-0"
        title="Arraste para ajustar a altura (Duplo clique para 280px)"
      >
        <div className="w-12 h-1 rounded-full bg-zinc-700 group-hover:bg-white transition-colors" />
      </div>

      {/* Header */}
      <div className="h-7 bg-zinc-950 border-b border-zinc-900/60 px-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-indigo-400" />
          <span className="text-xs font-bold tracking-wider text-zinc-300 uppercase">
            Console de Mixagem
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-zinc-900/80 rounded p-0.5 text-[9px] font-semibold text-zinc-400 border border-zinc-800">
            <button
              onClick={() => setViewMode('compact')}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${viewMode === 'compact' ? 'bg-indigo-600 text-white font-bold' : 'hover:text-zinc-200'
                }`}
              title="Modo Compacto"
            >
              Compacto
            </button>
            <button
              onClick={() => setViewMode('standard')}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${viewMode === 'standard' ? 'bg-indigo-600 text-white font-bold' : 'hover:text-zinc-200'
                }`}
              title="Modo Padrão"
            >
              Padrão
            </button>
          </div>
          <button
            onClick={() => setIsCollapsed(true)}
            className="text-zinc-400 hover:text-white p-1 transition-colors cursor-pointer"
            title="Recolher Mixer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* STANDARD MODE */}
      {viewMode === 'standard' ? (
        <div className="flex-1 flex overflow-x-auto p-2 gap-2">
          {tracks.map((track) => {
            const volDb = track.isMuted
              ? '-inf'
              : (20 * Math.log10(track.volume || 0.0001)).toFixed(1);
            const isInstrumentTrack = Boolean(track.viPresetId || track.instrument);
            const isSelected = track.id === selectedTrackId;
            const isArmed = Boolean(track.isArmed);

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`min-w-[102px] w-[138px] max-w-[162px] flex-shrink-0 rounded-xl border flex flex-col p-1.5 transition-all cursor-pointer ${
                  isSelected
                    ? isArmed
                      ? 'border-red-500/70 bg-red-950/20 ring-1 ring-red-500/50 shadow-xl shadow-red-950/40 z-10'
                      : 'border-indigo-500/50 bg-zinc-900/40 ring-1 ring-indigo-500/40 shadow-xl shadow-indigo-950/40 z-10'
                    : 'border-zinc-900 bg-zinc-950 hover:border-zinc-800 opacity-95 hover:opacity-100 shadow-md'
                }`}
              >
                {/* TRACK HEADER (Color, Name, FX, VI) */}
                <div className="flex items-center justify-between border-b border-zinc-900 pb-1 mb-1 flex-shrink-0 gap-1">
                  <div className="flex items-center gap-1.5 overflow-hidden flex-1 min-w-0">
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: track.color }} />
                    <span className="text-[10px] font-bold text-zinc-100 truncate" title={track.name}>
                      {track.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {isInstrumentTrack && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenVI?.(track);
                        }}
                        className={`p-1 rounded border transition-colors cursor-pointer ${
                          track.viPresetId
                            ? 'bg-indigo-600 text-white border-indigo-400'
                            : 'bg-zinc-800 hover:bg-indigo-600 text-indigo-400 hover:text-white border-zinc-700/60'
                        }`}
                        title="Instrumentos Virtuais"
                      >
                        <Piano className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPlugins(track);
                      }}
                      className="p-1 rounded bg-zinc-800 hover:bg-emerald-600 text-emerald-400 hover:text-white transition-colors border border-zinc-700/60 cursor-pointer"
                      title="Abrir Rack de Plugins (FX)"
                    >
                      <Sliders className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* PAN SLIDER */}
                <div className="flex items-center justify-between text-[9px] font-mono text-zinc-400 mb-1.5 bg-zinc-900/60 px-1.5 py-1 rounded border border-zinc-800 flex-shrink-0">
                  <span className="text-[8px] font-bold text-zinc-500">PAN</span>
                  <input
                    type="range"
                    min="-1"
                    max="1"
                    step="0.05"
                    value={track.pan}
                    onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, pan: 0 });
                    }}
                    className="mixer-slider-cyan w-12 cursor-pointer"
                    title="Pan (Duplo clique para Centro)"
                  />
                  <span
                    className="font-bold text-zinc-300 w-6 text-right cursor-pointer hover:text-white"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, pan: 0 });
                    }}
                    title="Duplo clique para Centro"
                  >
                    {track.pan === 0 ? 'C' : track.pan > 0 ? `R${Math.round(track.pan * 100)}` : `L${Math.abs(Math.round(track.pan * 100))}`}
                  </span>
                </div>

                {/* FADER VERTICAL COM ESCALA DE dB E CANVAS VU METER ISOLADO */}
                <div className="flex-1 flex items-stretch justify-between px-1 py-1 bg-zinc-900/30 rounded-lg border border-zinc-900 relative my-0.5 min-h-0">
                  {/* dB scale — stretches with container */}
                  <div className="flex flex-col justify-between text-[7px] font-mono text-zinc-500 select-none py-1 uppercase">
                    <span>+6</span><span>0</span><span>-6</span><span>-12</span><span>-24</span><span>-∞</span>
                  </div>

                  <div
                    className="relative flex-1 flex items-center justify-center cursor-pointer"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, volume: 1.0 });
                    }}
                    title="Fader de Volume (Duplo clique para 0dB)"
                  >
                    <div className="absolute w-1.5 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '4px', bottom: '4px' }} />
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.01"
                      value={track.volume}
                      onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onUpdateTrack({ ...track, volume: 1.0 });
                      }}
                      className="studio-fader cursor-pointer accent-indigo-500 w-2 h-full"
                      title={`Volume: ${Math.round(track.volume * 100)}%`}
                    />
                  </div>

                  <canvas
                    data-track-id={track.id}
                    data-orientation="vertical"
                    width={8}
                    height={96}
                    className="bg-zinc-950/60 rounded flex-shrink-0 self-stretch"
                    style={{ minHeight: '48px' }}
                    title="VU Meter Individual da Trilha"
                  />
                </div>

                {/* LEITURA DE dB */}
                <div className="text-center font-mono text-[9.5px] text-zinc-300 font-bold my-0.5 flex-shrink-0">
                  {volDb === '-inf' ? 'MUTE' : `${volDb} dB`}
                </div>

                {/* PAINEL COMPACTO DE ESTADO: MUTE (M), SOLO (S), REC */}
                <div className="grid grid-cols-3 gap-1 pt-1 border-t border-zinc-900 flex-shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isMuted: !track.isMuted });
                    }}
                    className={`py-1 rounded text-[9px] flex items-center justify-center transition-all border cursor-pointer ${
                      track.isMuted
                        ? 'bg-rose-500/20 text-rose-400 border-rose-500/30 font-bold shadow-xs'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
                    }`}
                    title={track.isMuted ? 'Desmutar Canal' : 'Silenciar Canal (Mute)'}
                  >
                    M
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isSoloed: !track.isSoloed });
                    }}
                    className={`py-1 rounded text-[9px] flex items-center justify-center transition-all border cursor-pointer ${
                      track.isSoloed
                        ? 'bg-amber-500/20 text-amber-400 border-amber-500/30 font-bold shadow-xs'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
                    }`}
                    title={track.isSoloed ? 'Desativar Solo' : 'Solo Canal'}
                  >
                    S
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isArmed: !track.isArmed });
                    }}
                    className={`py-1 rounded text-[9px] flex items-center justify-center transition-all border cursor-pointer ${
                      track.isArmed
                        ? 'bg-rose-600 text-white border-rose-500 animate-pulse shadow-sm shadow-rose-900/50 font-bold'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-rose-400'
                    }`}
                    title={track.isArmed ? 'Desarmar Gravação' : 'Armar Faixa para Gravação (Rec)'}
                  >
                    <Circle className={`w-2.5 h-2.5 ${track.isArmed ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
            );
          })}

          {isMetronomeActive && <MetronomeStrip compact={false} />}

          {/* MASTER BUS NA EXTREMA DIREITA */}
          <MasterStrip
            masterVolume={masterVolume}
            masterPeak={masterPeak}
            masterLinked={masterLinked}
            masterL={masterL}
            masterR={masterR}
            onMasterVolumeChange={handleMasterVolumeChange}
            onMasterLChange={handleMasterLChange}
            onMasterRChange={handleMasterRChange}
            onToggleLink={toggleLink}
            onOpenMasterFX={onOpenMasterFX}
            compact={false}
          />
        </div>
      ) : (
        /* COMPACT MODE */
        <div className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden p-1.5 gap-1">
          {tracks.map((track) => {
            const volDb = track.isMuted
              ? '-∞'
              : (20 * Math.log10(track.volume || 0.0001)).toFixed(1);
            const isSelected = track.id === selectedTrackId;
            const isArmed = Boolean(track.isArmed);

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`flex items-center gap-2 h-9 px-2 rounded-lg border flex-shrink-0 cursor-pointer transition-all ${isSelected
                    ? isArmed
                      ? 'border-red-500/70 bg-red-950/20 ring-1 ring-red-500/50 shadow-md shadow-red-950/30 z-10'
                      : 'border-indigo-500/50 bg-zinc-900/40 ring-1 ring-indigo-500/40 shadow-md shadow-indigo-950/30 z-10'
                    : 'border-zinc-900 bg-zinc-950 hover:border-zinc-800 opacity-95 hover:opacity-100'
                  }`}
              >
                {/* Cor e Nome */}
                <div className="flex items-center gap-1.5 w-28 flex-shrink-0 overflow-hidden">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: track.color }} />
                  <span className="text-[11px] font-bold text-zinc-100 truncate" title={track.name}>
                    {track.name}
                  </span>
                </div>

                {/* VI & FX */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenVI?.(track);
                    }}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black border transition-colors cursor-pointer ${track.viPresetId
                        ? 'bg-indigo-600 text-white border-indigo-400'
                        : 'bg-zinc-800 hover:bg-indigo-600 text-indigo-400 hover:text-white border-zinc-700/60'
                      }`}
                    title="Instrumentos Virtuais (Tone.js)"
                  >
                    VI
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPlugins(track);
                    }}
                    className="px-1.5 py-0.5 rounded text-[9px] font-black bg-zinc-800 hover:bg-emerald-600 text-emerald-400 hover:text-white transition-colors border border-zinc-700/60 flex-shrink-0 cursor-pointer"
                    title="Abrir Rack de Plugins"
                  >
                    FX
                  </button>
                </div>

                {/* PAN */}
                <span className="text-[8px] font-bold text-zinc-500 flex-shrink-0">PAN</span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={track.pan}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onUpdateTrack({ ...track, pan: 0 });
                  }}
                  className="mixer-slider-cyan w-16 flex-shrink-0 cursor-pointer"
                  title="Pan"
                />
                <span className="text-[9px] font-mono font-bold text-zinc-400 w-8 text-center flex-shrink-0">
                  {track.pan === 0 ? 'C' : track.pan > 0 ? `R${Math.round(track.pan * 100)}` : `L${Math.abs(Math.round(track.pan * 100))}`}
                </span>

                {/* VOL */}
                <span className="text-[8px] font-bold text-zinc-500 flex-shrink-0">VOL</span>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={track.volume}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onUpdateTrack({ ...track, volume: 1.0 });
                  }}
                  className="mixer-slider-indigo flex-1 min-w-0 cursor-pointer"
                  title={`Volume: ${Math.round(track.volume * 100)}%`}
                />
                <span className="text-[9px] font-mono font-bold text-zinc-300 w-12 text-right flex-shrink-0">
                  {volDb === '-∞' ? 'MUTE' : `${volDb}dB`}
                </span>

                {/* Mini VU Canvas */}
                <canvas
                  data-track-id={track.id}
                  data-orientation="horizontal"
                  width={64}
                  height={8}
                  className="bg-zinc-950/60 rounded flex-shrink-0"
                  title="VU Meter Individual da Trilha"
                />

                {/* M / S / REC */}
                <div className="flex gap-1 flex-shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isMuted: !track.isMuted });
                    }}
                    className={`w-7 h-6 flex items-center justify-center rounded text-[9px] border transition-all cursor-pointer ${track.isMuted
                        ? 'bg-rose-500/20 text-rose-400 border-rose-500/30 font-bold'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
                      }`}
                    title="Mute"
                  >
                    M
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isSoloed: !track.isSoloed });
                    }}
                    className={`w-7 h-6 flex items-center justify-center rounded text-[9px] border transition-all cursor-pointer ${track.isSoloed
                        ? 'bg-amber-500/20 text-amber-400 border-amber-500/30 font-bold'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
                      }`}
                    title="Solo"
                  >
                    S
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack({ ...track, isArmed: !track.isArmed });
                    }}
                    className={`w-7 h-6 flex items-center justify-center rounded border transition-all cursor-pointer ${track.isArmed
                        ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-rose-400'
                      }`}
                    title="Rec"
                  >
                    <Circle className={`w-2.5 h-2.5 ${track.isArmed ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
            );
          })}

          {isMetronomeActive && <MetronomeStrip compact={true} />}

          <MasterStrip
            masterVolume={masterVolume}
            masterPeak={masterPeak}
            masterLinked={masterLinked}
            masterL={masterL}
            masterR={masterR}
            onMasterVolumeChange={handleMasterVolumeChange}
            onMasterLChange={handleMasterLChange}
            onMasterRChange={handleMasterRChange}
            onToggleLink={toggleLink}
            onOpenMasterFX={onOpenMasterFX}
            compact={true}
          />
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Metronome Channel Strip (Volume e Pan)
// ─────────────────────────────────────────────────────────────────────────────
interface MetronomeStripProps {
  compact: boolean;
}

const MetronomeStrip: React.FC<MetronomeStripProps> = ({ compact }) => {
  const [vol, setVol] = useState(audioEngine.getMetronomeVolume());
  const [pan, setPan] = useState(audioEngine.getMetronomePan());
  const [isMuted, setIsMuted] = useState(audioEngine.getIsMetronomeMuted());
  const [isSoloed, setIsSoloed] = useState(audioEngine.getIsMetronomeSoloed());

  const handleVolChange = (v: number) => {
    setVol(v);
    audioEngine.setMetronomeVolume(v);
  };

  const handlePanChange = (p: number) => {
    setPan(p);
    audioEngine.setMetronomePan(p);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioEngine.setMetronomeMute(next);
  };

  const handleToggleSolo = () => {
    const next = !isSoloed;
    setIsSoloed(next);
    audioEngine.setMetronomeSolo(next);
  };

  const volDb = isMuted ? '-∞' : vol === 0 ? '-∞' : (20 * Math.log10(vol || 0.0001)).toFixed(1);

  if (compact) {
    return (
      <div className="flex items-center gap-2 h-9 px-2 rounded-lg border border-cyan-800/80 bg-cyan-950/30 flex-shrink-0 transition-all shadow-xs">
        <div className="flex items-center gap-1.5 w-24 flex-shrink-0 overflow-hidden">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse flex-shrink-0" />
          <span className="text-[11px] font-bold text-cyan-200 truncate">Metrônomo</span>
        </div>
        {/* M / S */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={handleToggleMute}
            className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all cursor-pointer ${isMuted ? 'bg-rose-500/20 text-rose-400 border-rose-500/30 font-bold' : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
              }`}
            title="Mute do Metrônomo"
          >
            M
          </button>
          <button
            onClick={handleToggleSolo}
            className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all cursor-pointer ${isSoloed ? 'bg-amber-500/20 text-amber-400 border-amber-500/30 font-bold' : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
              }`}
            title="Solo do Metrônomo"
          >
            S
          </button>
        </div>
        {/* PAN */}
        <div className="flex items-center gap-1 text-[9px] font-mono text-zinc-400">
          <span className="text-[8px] text-cyan-400 font-bold">PAN</span>
          <input
            type="range"
            min="-1"
            max="1"
            step="0.05"
            value={pan}
            onChange={(e) => handlePanChange(parseFloat(e.target.value))}
            onDoubleClick={() => handlePanChange(0)}
            className="mixer-slider-cyan w-12 cursor-pointer"
            title="Pan (Duplo clique para Centro)"
          />
          <span className="w-5 text-[8.5px] font-mono text-cyan-300">
            {pan === 0 ? 'C' : pan > 0 ? `R${Math.round(pan * 100)}` : `L${Math.abs(Math.round(pan * 100))}`}
          </span>
        </div>
        {/* VOLUME */}
        <div className="flex-1 flex items-center gap-1.5">
          <input
            type="range"
            min="0"
            max="1.5"
            step="0.01"
            value={vol}
            onChange={(e) => handleVolChange(parseFloat(e.target.value))}
            onDoubleClick={() => handleVolChange(1.0)}
            className="mixer-slider-cyan flex-1 cursor-pointer"
            title={`Volume: ${Math.round(vol * 100)}%`}
          />
          <span className="text-[10px] font-mono text-cyan-300 w-12 text-right font-bold">{volDb} dB</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-[102px] w-[138px] max-w-[162px] flex flex-col justify-between p-1.5 rounded-xl border border-cyan-800/60 bg-gradient-to-b from-cyan-950/20 to-zinc-950 flex-shrink-0 shadow-lg select-none">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-cyan-900/60 pb-1 mb-1 flex-shrink-0 gap-0.5">
        <div className="flex items-center gap-1 overflow-hidden flex-1 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse flex-shrink-0" />
          <span className="text-[9.5px] font-bold text-cyan-200 truncate">Metrônomo</span>
        </div>
        <span className="text-[7px] font-mono font-black px-1 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
          CLK
        </span>
      </div>

      {/* Mute / Solo Buttons */}
      <div className="flex items-center justify-center gap-1 mb-1 flex-shrink-0">
        <button
          onClick={handleToggleMute}
          className={`flex-1 py-0.5 rounded text-[8.5px] font-bold border transition-all cursor-pointer ${isMuted ? 'bg-rose-500/20 text-rose-400 border-rose-500/30' : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
            }`}
          title="Mute do Metrônomo"
        >
          M
        </button>
        <button
          onClick={handleToggleSolo}
          className={`flex-1 py-0.5 rounded text-[8.5px] font-bold border transition-all cursor-pointer ${isSoloed ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-200'
            }`}
          title="Solo do Metrônomo"
        >
          S
        </button>
      </div>

      {/* PAN */}
      <div className="flex items-center justify-between text-[8px] font-mono text-zinc-400 mb-1 bg-zinc-950/80 px-1 py-0.5 rounded border border-cyan-900/40 flex-shrink-0">
        <span className="text-[7px] font-bold text-cyan-400">PAN</span>
        <input
          type="range"
          min="-1"
          max="1"
          step="0.05"
          value={pan}
          onChange={(e) => handlePanChange(parseFloat(e.target.value))}
          onDoubleClick={() => handlePanChange(0)}
          className="mixer-slider-cyan w-8 cursor-pointer"
          title="Pan (Duplo clique para Centro)"
        />
        <span
          className="font-bold text-cyan-300 w-4 text-right cursor-pointer hover:text-white text-[7.5px]"
          onDoubleClick={(e) => handlePanChange(0)}
          title="Duplo clique para Centro"
        >
          {pan === 0 ? 'C' : pan > 0 ? `R${Math.round(pan * 100)}` : `L${Math.abs(Math.round(pan * 100))}`}
        </span>
      </div>

      {/* VOLUME FADER */}
      <div className="flex-1 flex items-stretch justify-between px-0.5 py-1 bg-zinc-950/60 rounded-lg border border-cyan-900/40 relative my-0.5 min-h-0">
        <div className="flex flex-col justify-between text-[6.5px] font-mono text-zinc-500 select-none py-0.5 pl-0.5">
          <span>+6</span><span>0</span><span>-6</span><span>-12</span><span>-24</span><span>-∞</span>
        </div>
        <div
          className="relative flex-1 flex items-center justify-center cursor-pointer"
          onDoubleClick={() => handleVolChange(1.0)}
          title="Fader de Volume (Duplo clique para 0dB)"
        >
          <div className="absolute w-1.5 bg-zinc-900 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '4px', bottom: '4px' }} />
          <input
            type="range"
            min="0"
            max="1.5"
            step="0.01"
            value={vol}
            onChange={(e) => handleVolChange(parseFloat(e.target.value))}
            onDoubleClick={(e) => handleVolChange(1.0)}
            className="studio-fader cursor-pointer accent-cyan-400 w-2 h-full"
            title={`Volume: ${Math.round(vol * 100)}%`}
          />
        </div>
        {/* Visual Level Indicator */}
        <div className="w-2 bg-zinc-950 rounded flex-shrink-0 self-stretch mr-0.5 border border-cyan-900/60 overflow-hidden flex flex-col-reverse p-0.5">
          <div
            className="w-full rounded-full transition-all duration-75 bg-gradient-to-t from-cyan-600 via-cyan-400 to-cyan-200"
            style={{ height: `${Math.min(100, Math.round(vol * 65))}%` }}
          />
        </div>
      </div>

      {/* dB readout */}
      <div className="text-center font-mono text-[9px] text-cyan-300 font-bold my-0.5 flex-shrink-0">
        {volDb} dB
      </div>

      {/* Footer note */}
      <div className="py-0.5 text-center border-t border-cyan-950/80 flex items-center justify-center gap-1 text-[7.5px] font-mono text-cyan-500/70">
        <span>AUX</span>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Master Strip Sub-component (Canal Master Bus L/R com VU Meter acoplado)
// ─────────────────────────────────────────────────────────────────────────────
interface MasterStripProps {
  masterVolume: number;
  masterPeak: number;
  masterLinked: boolean;
  masterL: number;
  masterR: number;
  onMasterVolumeChange: (v: number) => void;
  onMasterLChange: (v: number) => void;
  onMasterRChange: (v: number) => void;
  onToggleLink: () => void;
  onOpenMasterFX?: () => void;
  compact: boolean;
  fullWidth?: boolean;
}

const MasterStrip: React.FC<MasterStripProps> = ({
  masterVolume,
  masterLinked,
  masterL,
  masterR,
  onMasterVolumeChange,
  onMasterLChange,
  onMasterRChange,
  onToggleLink,
  onOpenMasterFX,
  compact,
  fullWidth = false,
}) => {
  const fmtDb = (v: number) => (v === 0 ? '-∞' : (20 * Math.log10(v)).toFixed(1));
  const masterDbLinked = fmtDb(masterVolume);
  const masterDbL = fmtDb(masterL);
  const masterDbR = fmtDb(masterR);

  // ── COMPACT MASTER ──────────────────────────────────────────────────────────
  if (compact) {
    return (
      <div className="flex items-center gap-2 h-9 px-2 rounded-lg border border-indigo-500/40 bg-zinc-950 flex-shrink-0 mt-0.5">
        <span className="text-[10px] font-black text-indigo-400 tracking-wider w-20 flex-shrink-0">
          MASTER OUT
        </span>
        {onOpenMasterFX && (
          <button
            onClick={onOpenMasterFX}
            className="px-1.5 py-0.5 rounded text-[9px] font-black bg-zinc-800 hover:bg-emerald-600 text-emerald-400 hover:text-white transition-colors border border-zinc-700/60 flex-shrink-0 cursor-pointer"
            title="Master FX"
          >
            FX
          </button>
        )}
        <button
          onClick={onToggleLink}
          className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold border transition-all flex-shrink-0 cursor-pointer ${masterLinked
              ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/50'
              : 'bg-zinc-800 text-zinc-400 border-zinc-700/60 hover:text-white'
            }`}
          title={masterLinked ? 'Stereo Linked — clique para separar L/R' : 'Split L/R — clique para unificar'}
        >
          {masterLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3" />}
          {masterLinked ? 'LINK' : 'SPLIT'}
        </button>
        {masterLinked ? (
          <>
            <span className="text-[8px] font-bold text-zinc-500 flex-shrink-0">VOL</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.01"
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              onDoubleClick={() => onMasterVolumeChange(1.0)}
              className="mixer-slider-indigo flex-1 min-w-0 cursor-pointer"
            />
            <span className="text-[9px] font-mono font-bold text-indigo-300 w-14 text-right flex-shrink-0">
              {masterDbLinked} dB
            </span>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1 flex-1 min-w-0">
              <span className="text-[8px] font-black text-rose-400 flex-shrink-0">L</span>
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.01"
                value={masterL}
                onChange={(e) => onMasterLChange(parseFloat(e.target.value))}
                onDoubleClick={() => onMasterLChange(1.0)}
                className="mixer-slider-rose flex-1 min-w-0 cursor-pointer"
              />
              <span className="text-[9px] font-mono text-rose-300 w-10 text-right flex-shrink-0">
                {masterDbL}dB
              </span>
            </div>
            <div className="flex items-center gap-1 flex-1 min-w-0">
              <span className="text-[8px] font-black text-cyan-400 flex-shrink-0">R</span>
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.01"
                value={masterR}
                onChange={(e) => onMasterRChange(parseFloat(e.target.value))}
                onDoubleClick={() => onMasterRChange(1.0)}
                className="mixer-slider-cyan flex-1 min-w-0 cursor-pointer"
              />
              <span className="text-[9px] font-mono text-cyan-300 w-10 text-right flex-shrink-0">
                {masterDbR}dB
              </span>
            </div>
          </>
        )}
        <div className="flex gap-0.5 flex-shrink-0">
          <canvas
            data-master-channel="L"
            width={6}
            height={24}
            className="bg-zinc-950 rounded flex-shrink-0"
            title="Master L Meter"
          />
          <canvas
            data-master-channel="R"
            width={6}
            height={24}
            className="bg-zinc-950 rounded flex-shrink-0"
            title="Master R Meter"
          />
        </div>
        <Volume2 className="w-3 h-3 text-emerald-400 flex-shrink-0" />
        <span className="text-[8px] font-mono font-bold text-emerald-500 flex-shrink-0">STEREO BUS</span>
      </div>
    );
  }

  // ── STANDARD MASTER ─────────────────────────────────────────────────────────
  return (
    <div
      className="min-w-[102px] w-[138px] max-w-[162px] flex-shrink-0 bg-zinc-950 border border-indigo-500/40 rounded-xl flex flex-col p-2 ml-auto shadow-2xl relative select-none h-full min-h-0"
    >
      {/* Header */}
      <div className="border-b border-zinc-900 pb-1.5 mb-1.5 flex items-center justify-between flex-shrink-0">
        <span className="text-[11px] font-black text-indigo-400 tracking-wider">
          MASTER
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onToggleLink}
            className={`flex items-center justify-center p-1 rounded border transition-all flex-shrink-0 cursor-pointer ${masterLinked
                ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/50'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700/60 hover:text-white'
              }`}
            title={masterLinked ? 'Stereo Linked — clique para separar L/R' : 'Split L/R — clique para unificar'}
          >
            {masterLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3" />}
          </button>
          {onOpenMasterFX && (
            <button
              onClick={onOpenMasterFX}
              className="p-1 rounded bg-zinc-800 hover:bg-emerald-600 text-emerald-400 hover:text-white transition-colors border border-zinc-700/60 flex items-center justify-center cursor-pointer"
              title="Master FX"
            >
              <Sliders className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Fader & Dual Canvas Meters */}
      <div className="flex-1 flex items-stretch justify-between px-1 py-1 bg-zinc-900/30 rounded-lg border border-zinc-900 relative my-0.5 min-h-0">
        <div className="flex flex-col justify-between text-[7px] font-mono text-zinc-500 select-none py-1 uppercase">
          <span>+6</span><span>0</span><span>-6</span><span>-12</span><span>-24</span><span>-∞</span>
        </div>

        {masterLinked ? (
          <div
            className="relative flex-1 flex items-center justify-center cursor-pointer"
            onDoubleClick={() => onMasterVolumeChange(1.0)}
            title={`Master: ${masterDbLinked} dB`}
          >
            <div className="absolute w-2 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '4px', bottom: '4px' }} />
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.01"
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onMasterVolumeChange(1.0);
              }}
              className="studio-fader cursor-pointer h-full accent-indigo-500"
            />
          </div>
        ) : (
          <div className="flex gap-2 flex-1">
            <div className="flex flex-col items-center gap-0.5 flex-1">
              <span className="text-[8px] font-black text-rose-400">L</span>
              <div
                className="relative flex-1 flex items-center justify-center cursor-pointer w-full"
                onDoubleClick={() => onMasterLChange(1.0)}
              >
                <div className="absolute w-1.5 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '4px', bottom: '4px' }} />
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={masterL}
                  onChange={(e) => onMasterLChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onMasterLChange(1.0);
                  }}
                  className="studio-fader cursor-pointer h-full accent-rose-400"
                />
              </div>
              <span className="text-[8px] font-mono text-rose-300">{masterDbL}</span>
            </div>
            <div className="flex flex-col items-center gap-0.5 flex-1">
              <span className="text-[8px] font-black text-cyan-400">R</span>
              <div
                className="relative flex-1 flex items-center justify-center cursor-pointer w-full"
                onDoubleClick={() => onMasterRChange(1.0)}
              >
                <div className="absolute w-1.5 bg-zinc-950 rounded-full border border-zinc-800 pointer-events-none" style={{ top: '4px', bottom: '4px' }} />
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={masterR}
                  onChange={(e) => onMasterRChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onMasterRChange(1.0);
                  }}
                  className="studio-fader cursor-pointer h-full accent-cyan-400"
                />
              </div>
              <span className="text-[8px] font-mono text-cyan-300">{masterDbR}</span>
            </div>
          </div>
        )}

        {/* Real-time Hardware Master Canvases */}
        <div className="flex gap-1 self-stretch">
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[7px] font-bold text-rose-400">L</span>
            <canvas
              data-master-channel="L"
              width={6}
              height={80}
              className="bg-zinc-950 rounded border border-zinc-800/80 flex-shrink-0 flex-1"
              style={{ minHeight: '40px' }}
              title="Master L Hardware Meter"
            />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-[7px] font-bold text-cyan-400">R</span>
            <canvas
              data-master-channel="R"
              width={6}
              height={80}
              className="bg-zinc-950 rounded border border-zinc-800/80 flex-shrink-0 flex-1"
              style={{ minHeight: '40px' }}
              title="Master R Hardware Meter"
            />
          </div>
        </div>
      </div>

      <div className="text-center font-mono text-[10px] text-indigo-300 font-bold my-1 flex-shrink-0">
        {masterLinked ? (
          `${masterDbLinked} dB`
        ) : (
          <span className="flex items-center justify-center gap-2 text-[9px]">
            <span className="text-rose-300">L {masterDbL}</span>
            <span className="text-cyan-300">R {masterDbR}</span>
          </span>
        )}
      </div>

      <div className="text-center text-[9px] font-mono text-emerald-400 pt-1 border-t border-zinc-900 flex items-center justify-center gap-1 font-bold flex-shrink-0">
        <Volume2 className="w-3 h-3" />
        <span>STEREO BUS</span>
      </div>
    </div>
  );
};

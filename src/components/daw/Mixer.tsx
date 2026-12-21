import React, { useEffect, useState, useRef } from 'react';
import { AudioTrack, ProjectLayoutSettings } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import {
  Sliders,
  Volume2,
  VolumeX,
  Headphones,
  Piano,
  ChevronDown,
  ChevronUp,
  Circle,
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  Link2,
  Unlink2,
} from 'lucide-react';

interface MixerProps {
  tracks: AudioTrack[];
  masterVolume: number;
  onUpdateMasterVolume: (volume: number) => void;
  onUpdateTrack: (updated: AudioTrack) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onOpenMasterFX?: () => void;
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  isMetronomeActive?: boolean;
  /** When true, renders ONLY the Master Bus strip (for sidebar console layouts) */
  masterOnly?: boolean;
  currentTime?: number;
  isPlaying?: boolean;
  isRecording?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onToggleRecord?: () => void;
  onSkipToStart?: () => void;
  onSkipToEnd?: () => void;
  showTransportControls?: boolean;
  compactTransportControls?: boolean;
  projectId?: string;
  layoutSettings?: ProjectLayoutSettings;
  onUpdateLayoutSettings?: (patch: Partial<ProjectLayoutSettings>) => void;
}

// ── Palette REAPER-like ──────────────────────────────────────────────────────
// bg channel: #1e1e1e  border: #303030
// bg mixer:   #282828  header: #2a2a2a
// fader track:#0a0a0a  fader knob: #6a6a6a  (grey)
// M: yellow #c8a000  S: green #378535  R: red #b22222
// selected: border #4a6a9a  bg: #1a2230

const REAPER_COLORS = {
  mixerBg: '#0d0d12',
  channelBg: '#121217',
  channelBorder: '#1e1f28',
  channelSelected: '#161b26',
  channelSelectedBorder: '#3b5580',
  headerBg: '#13141a',
  faderTrack: '#08080a',
  muteBg: '#b8a000',
  muteFg: '#000',
  soloBg: '#2e7d32',
  soloFg: '#fff',
  recBg: '#b22222',
  recFg: '#fff',
};

interface MixerTransportControlsProps {
  currentTime: number;
  isPlaying: boolean;
  isRecording: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onToggleRecord?: () => void;
  onSkipToStart?: () => void;
  onSkipToEnd?: () => void;
  compact?: boolean;
}

const MixerTransportControls: React.FC<MixerTransportControlsProps> = ({
  currentTime,
  isPlaying,
  isRecording,
  onPlay,
  onPause,
  onStop,
  onToggleRecord,
  onSkipToStart,
  onSkipToEnd,
  compact = false,
}) => {
  const minutes = Math.floor(currentTime / 60);
  const seconds = Math.floor(currentTime % 60);
  const centiseconds = Math.floor((currentTime % 1) * 100);
  const time = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}:${centiseconds.toString().padStart(2, '0')}`;

  return (
    <div className={`flex flex-shrink-0 items-center ${compact ? 'gap-0.5' : 'gap-1.5'}`}>
      <div className={`flex items-center justify-center rounded bg-black/30 font-mono font-bold tracking-wide text-emerald-400 ${compact ? 'h-6 min-w-[76px] px-1 text-xs' : 'h-8 min-w-[96px] px-2 text-base'}`} aria-label="Tempo decorrido">
        {time}
      </div>
      <button onClick={onSkipToStart} className={`flex items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-white ${compact ? 'h-5 w-5' : 'h-8 w-8'}`} title="Voltar ao início" aria-label="Voltar ao início">
        <SkipBack className={compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} />
      </button>
      <button onClick={onStop} className={`flex items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-white ${compact ? 'h-5 w-5' : 'h-8 w-8'}`} title="Parar" aria-label="Parar">
        <Square className={compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} />
      </button>
      <button
        onClick={isPlaying ? onPause : onPlay}
        className={`flex items-center justify-center rounded bg-emerald-700 text-white transition-colors hover:bg-emerald-600 ${compact ? 'h-5 w-5' : 'h-8 w-8'}`}
        title={isPlaying ? 'Pausar' : 'Reproduzir'}
        aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
      >
        {isPlaying
          ? <Pause className={compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} />
          : <Play className={`${compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} fill-current`} />}
      </button>
      <button
        onClick={onToggleRecord}
        className={`flex items-center justify-center rounded transition-colors ${compact ? 'h-5 w-5' : 'h-8 w-8'} ${isRecording ? 'bg-rose-600 text-white animate-pulse' : 'text-zinc-400 hover:bg-zinc-700 hover:text-rose-400'}`}
        title={isRecording ? 'Parar gravação' : 'Gravar'}
        aria-label={isRecording ? 'Parar gravação' : 'Gravar'}
      >
        <Circle className={`${compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} ${isRecording ? 'fill-current' : ''}`} />
      </button>
      <button onClick={onSkipToEnd} className={`flex items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-white ${compact ? 'h-5 w-5' : 'h-8 w-8'}`} title="Avançar ao fim" aria-label="Avançar ao fim">
        <SkipForward className={compact ? 'h-3 w-3' : 'h-[18px] w-[18px]'} />
      </button>
    </div>
  );
};

export const Mixer: React.FC<MixerProps> = ({
  tracks,
  masterVolume,
  onUpdateMasterVolume,
  onUpdateTrack,
  onOpenPlugins,
  onOpenMasterFX,
  selectedTrackId,
  onSelectTrack,
  isMetronomeActive = false,
  masterOnly = false,
  currentTime = 0,
  isPlaying = false,
  isRecording = false,
  onPlay,
  onPause,
  onStop,
  onToggleRecord,
  onSkipToStart,
  onSkipToEnd,
  showTransportControls = !masterOnly,
  compactTransportControls = false,
  projectId,
  layoutSettings,
  onUpdateLayoutSettings,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(() => layoutSettings?.isMixerCollapsed ?? false);
  const [mixerHeight, setMixerHeight] = useState(() => layoutSettings?.mixerHeight ?? 260);
  const [masterPeak, setMasterPeak] = useState<number>(0);

  // Master L/R split state
  const [masterLinked, setMasterLinked] = useState(true);
  const [masterL, setMasterL] = useState(masterVolume);
  const [masterR, setMasterR] = useState(masterVolume);
  const [masterPan, setMasterPan] = useState(() => layoutSettings?.masterPan ?? audioEngine.getMasterPan());
  const [isMasterMuted, setIsMasterMuted] = useState(() => layoutSettings?.isMasterMuted ?? audioEngine.getIsMasterMuted());
  const [isMasterSoloed, setIsMasterSoloed] = useState(audioEngine.getIsMasterSoloed());

  const lastHydratedMixerProjectRef = useRef<string | undefined>(projectId);
  const skipNextMixerSyncRef = useRef(true);

  useEffect(() => {
    if (projectId === lastHydratedMixerProjectRef.current) return;
    lastHydratedMixerProjectRef.current = projectId;
    skipNextMixerSyncRef.current = true;
    setIsCollapsed(layoutSettings?.isMixerCollapsed ?? false);
    setMixerHeight(layoutSettings?.mixerHeight ?? 260);
    setMasterPan(layoutSettings?.masterPan ?? audioEngine.getMasterPan());
    setIsMasterMuted(layoutSettings?.isMasterMuted ?? audioEngine.getIsMasterMuted());
  }, [projectId, layoutSettings]);

  useEffect(() => {
    if (!onUpdateLayoutSettings) return;
    if (skipNextMixerSyncRef.current) {
      skipNextMixerSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      onUpdateLayoutSettings({
        mixerHeight,
        isMixerCollapsed: isCollapsed,
        masterPan,
        isMasterMuted,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [mixerHeight, isCollapsed, masterPan, isMasterMuted, onUpdateLayoutSettings]);

  const isResizingRef = useRef(false);
  const startYRef = useRef(0);
  const startHeightRef = useRef(260);

  const handleMasterPanChange = (pan: number) => {
    setMasterPan(pan);
    audioEngine.setMasterPan(pan);
  };

  const handleToggleMasterMute = () => {
    const next = !isMasterMuted;
    setIsMasterMuted(next);
    audioEngine.setMasterMute(next);
  };

  const handleToggleMasterSolo = () => {
    const next = !isMasterSoloed;
    setIsMasterSoloed(next);
    audioEngine.setMasterSolo(next);
  };

  const handleMasterVolumeChange = (vol: number) => {
    onUpdateMasterVolume(vol);
    audioEngine.setMasterVolume(vol);
    if (masterLinked) {
      setMasterL(vol);
      setMasterR(vol);
      audioEngine.setMasterLR(vol, vol);
    }
  };

  const handleMasterLChange = (vol: number) => {
    setMasterL(vol);
    if (masterLinked) {
      setMasterR(vol);
      onUpdateMasterVolume(vol);
      audioEngine.setMasterVolume(vol);
      audioEngine.setMasterLR(vol, vol);
    } else {
      audioEngine.setMasterLR(vol, masterR);
      const avg = (vol + masterR) / 2;
      onUpdateMasterVolume(avg);
    }
  };

  const handleMasterRChange = (vol: number) => {
    setMasterR(vol);
    if (masterLinked) {
      setMasterL(vol);
      onUpdateMasterVolume(vol);
      audioEngine.setMasterVolume(vol);
      audioEngine.setMasterLR(vol, vol);
    } else {
      audioEngine.setMasterLR(masterL, vol);
      const avg = (masterL + vol) / 2;
      onUpdateMasterVolume(avg);
    }
  };

  const toggleLink = () => {
    const next = !masterLinked;
    setMasterLinked(next);
    if (next) {
      setMasterL(masterVolume);
      setMasterR(masterVolume);
      audioEngine.setMasterLR(masterVolume, masterVolume);
      audioEngine.setMasterVolume(masterVolume);
    }
  };

  useEffect(() => {
    if (masterLinked) {
      setMasterL(masterVolume);
      setMasterR(masterVolume);
      audioEngine.setMasterLR(masterVolume, masterVolume);
    }
  }, [masterVolume, masterLinked]);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    startYRef.current = e.clientY;
    startHeightRef.current = mixerHeight;
    const onMove = (ev: MouseEvent) => {
      if (!isResizingRef.current) return;
      const newH = Math.max(160, Math.min(520, startHeightRef.current + (startYRef.current - ev.clientY)));
      setMixerHeight(newH);
    };
    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // ── Real-Time Canvas VU Meter Loop ─────────────────────────────────────────
  useEffect(() => {
    let animId: number;
    const decayMap = new Map<string, number>();
    const dataArrayMap = new Map<string, Uint8Array<ArrayBuffer>>();

    const updateMeters = () => {
      const masterPk = audioEngine.getMasterPeak();
      setMasterPeak(masterPk);

      const canvasEls = document.querySelectorAll<HTMLCanvasElement>('canvas[data-track-id]');
      canvasEls.forEach((canvas) => {
        const trackId = canvas.getAttribute('data-track-id');
        if (!trackId) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const w = canvas.width;
        const h = canvas.height;

        let rawPeak = 0;
        const analyser = audioEngine.getTrackNodes(trackId)?.analyserNode || audioEngine.getTrackAnalyser(trackId);
        if (analyser) {
          let da = dataArrayMap.get(trackId);
          if (!da || da.length !== analyser.frequencyBinCount) { da = new Uint8Array(analyser.frequencyBinCount); dataArrayMap.set(trackId, da); }
          analyser.getByteTimeDomainData(da);
          for (let i = 0; i < da.length; i++) { const v = Math.abs(da[i] - 128) / 128; if (v > rawPeak) rawPeak = v; }
        }
        const engPeak = audioEngine.getTrackPeak(trackId);
        if (engPeak > rawPeak) {
          const t = tracks.find((tr) => tr.id === trackId);
          if (!t?.isMuted) rawPeak = Math.max(rawPeak, engPeak * (t?.volume ?? 1));
        }

        const prev = decayMap.get(trackId) || 0;
        const lvl = Math.min(1, Math.max(0, rawPeak > 0 ? Math.max(rawPeak, prev * 0.85) : prev * 0.85));
        decayMap.set(trackId, lvl);

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#090909';
        ctx.fillRect(0, 0, w, h);

        if (lvl > 0.005) {
          const barH = lvl * h;
          const yTop = h - barH;
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, '#cc2200');
          grad.addColorStop(0.10, '#cc2200');
          grad.addColorStop(0.11, '#b8a000');
          grad.addColorStop(0.37, '#b8a000');
          grad.addColorStop(0.38, '#2e7d32');
          grad.addColorStop(1.0, '#1b5e20');
          ctx.fillStyle = grad;
          ctx.fillRect(0, yTop, w, barH);
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.fillRect(0, yTop, w, 1);
        }
      });

      const { l: pkL, r: pkR } = audioEngine.getMasterPeakLR();
      document.querySelectorAll<HTMLCanvasElement>('canvas[data-master-channel]').forEach((mc) => {
        const ch = mc.getAttribute('data-master-channel');
        const mctx = mc.getContext('2d');
        if (!mctx) return;
        const mw = mc.width; const mh = mc.height;
        const mpk = ch === 'L' ? (pkL > 0 ? pkL : masterPk) : (pkR > 0 ? pkR : masterPk);
        const pm = decayMap.get('master-' + ch) || 0;
        const mlvl = Math.min(1, Math.max(0, mpk > 0 ? Math.max(mpk, pm * 0.85) : pm * 0.85));
        decayMap.set('master-' + ch, mlvl);
        mctx.clearRect(0, 0, mw, mh);
        mctx.fillStyle = '#080808';
        mctx.fillRect(0, 0, mw, mh);
        if (mlvl > 0.005) {
          const bh = mlvl * mh; const yt = mh - bh;
          const mg = mctx.createLinearGradient(0, 0, 0, mh);
          mg.addColorStop(0, '#cc2200'); mg.addColorStop(0.10, '#cc2200');
          mg.addColorStop(0.11, '#b8a000'); mg.addColorStop(0.37, '#b8a000');
          mg.addColorStop(0.38, '#2e7d32'); mg.addColorStop(1, '#1b5e20');
          mctx.fillStyle = mg; mctx.fillRect(0, yt, mw, bh);
          mctx.fillStyle = 'rgba(255,255,255,0.6)'; mctx.fillRect(0, yt, mw, 1);
        }
      });

      const peakMax = Math.max(pkL, pkR, masterPk);
      const lufsApprox = peakMax > 0.0005 ? (20 * Math.log10(peakMax) - 3.0) : -60;
      document.querySelectorAll<HTMLElement>('[data-master-lufs]').forEach((el) => {
        el.textContent = peakMax > 0.0005 ? `${lufsApprox.toFixed(1)} LUFS` : '-∞ LUFS';
      });

      animId = requestAnimationFrame(updateMeters);
    };
    animId = requestAnimationFrame(updateMeters);
    return () => cancelAnimationFrame(animId);
  }, [tracks]);

  // ── masterOnly mode ─────────────────────────────────────────────────────────
  if (masterOnly) {
    const fmtDb = (v: number) => (v === 0 ? '-∞' : (20 * Math.log10(v)).toFixed(1));
    const isOverload = masterPeak >= 0.99;
    return (
      <div className="flex-1 flex flex-col overflow-hidden min-h-0 select-none" style={{ background: '#1a1a1a' }}>
        <div className={`h-10 flex-shrink-0 flex items-center gap-2 px-2 border-b`} style={{ background: '#232323', borderColor: '#303030' }}>
          {showTransportControls ? (
            <MixerTransportControls currentTime={currentTime} isPlaying={isPlaying} isRecording={isRecording} onPlay={onPlay} onPause={onPause} onStop={onStop} onToggleRecord={onToggleRecord} onSkipToStart={onSkipToStart} onSkipToEnd={onSkipToEnd} compact={compactTransportControls} />
          ) : (
            <span className="text-[10px] font-mono font-bold text-zinc-300 tracking-widest uppercase">
              {masterLinked ? 'Master Bus' : 'Master (Split)'}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <button onClick={toggleLink} title={masterLinked ? 'Stereo Vinculado (Clique para dividir L/R)' : 'Canais L/R Independentes (Clique para vincular)'}
              className="p-1 rounded border text-[9px] font-bold flex items-center gap-0.5 cursor-pointer transition-colors"
              style={{ background: masterLinked ? '#1a2535' : '#2d1b1b', borderColor: masterLinked ? '#4a6ea8' : '#582424', color: masterLinked ? '#80aadd' : '#ff7a7a' }}>
              {masterLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3" />}
              <span>{masterLinked ? 'LNK' : 'SPL'}</span>
            </button>
            {onOpenMasterFX && (
              <button onClick={onOpenMasterFX} title="Master FX"
                className="p-1 rounded border text-emerald-400 hover:text-white cursor-pointer transition-colors"
                style={{ background: '#2a2a2a', borderColor: '#3a3a3a' }}>
                <Sliders className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col gap-2 p-2 overflow-y-auto overflow-x-hidden">
          {/* Master Mute, Solo & Pan Controls */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded border" style={{ background: '#121212', borderColor: '#2a2a2a' }}>
            <button
              onClick={handleToggleMasterMute}
              title={isMasterMuted ? 'Desmutar Saída Master (Mudo Ativo)' : 'Silenciar Saída Master (Mute)'}
              className="px-2.5 py-0.5 text-[9px] font-black rounded cursor-pointer transition-all shadow-xs"
              style={{
                background: isMasterMuted ? '#dc2626' : '#1c1d24',
                color: isMasterMuted ? '#fff' : '#e06060',
                border: `1px solid ${isMasterMuted ? '#ef4444' : '#3a2020'}`,
                boxShadow: isMasterMuted ? '0 0 6px rgba(220,38,38,0.6)' : 'none'
              }}
            >
              M
            </button>
            <button
              onClick={handleToggleMasterSolo}
              title={isMasterSoloed ? 'Desativar Solo Master (Ativo)' : 'Solo Master'}
              className="px-2.5 py-0.5 text-[9px] font-black rounded cursor-pointer transition-all shadow-xs"
              style={{
                background: isMasterSoloed ? '#eab308' : '#1c1d24',
                color: isMasterSoloed ? '#000' : '#d4b248',
                border: `1px solid ${isMasterSoloed ? '#facc15' : '#38321e'}`,
                boxShadow: isMasterSoloed ? '0 0 6px rgba(234,179,8,0.6)' : 'none'
              }}
            >
              S
            </button>
            {/* PAN */}
            <div className="flex-1 flex items-center gap-1 pl-1">
              <span className="text-[7.5px] font-bold font-mono text-zinc-400">PAN</span>
              <div
                className="relative flex-1 overflow-hidden cursor-pointer shadow-inner"
                style={{ height: 9, background: '#0a0b0e', borderRadius: 2, border: '1px solid #2a2a2a' }}
                onDoubleClick={() => handleMasterPanChange(0)}
                title="Pan Master (duplo clique para centralizar)"
              >
                <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: '50%', background: 'rgba(255,255,255,0.3)' }} />
                <div
                  className="absolute top-0 h-full pointer-events-none"
                  style={{
                    left: masterPan < 0 ? `${(0.5 + masterPan / 2) * 100}%` : '50%',
                    width: `${Math.abs(masterPan) / 2 * 100}%`,
                    background: '#4a6ea8',
                    borderRadius: 1
                  }}
                />
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={masterPan}
                  draggable={false}
                  onChange={(e) => handleMasterPanChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => { e.stopPropagation(); handleMasterPanChange(0); }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  title="Pan Master (duplo clique para centralizar)"
                />
              </div>
              <span className="text-[7.5px] font-mono font-bold w-6 text-right text-cyan-400">
                {masterPan === 0 ? 'C' : masterPan > 0 ? `R${Math.round(masterPan * 100)}` : `L${Math.abs(Math.round(masterPan * 100))}`}
              </span>
            </div>
          </div>

          {/* Peak readout */}
          <div className="flex items-center justify-between text-[9px] font-mono px-2 py-1 rounded border"
            style={{ background: '#121212', borderColor: '#2a2a2a' }}>
            <span style={{ color: isOverload ? '#ff4444' : masterPeak > 0.79 ? '#c8a000' : '#2e7d32' }}>
              {isMasterMuted ? 'MUTED' : masterPeak > 0 ? (20 * Math.log10(masterPeak)).toFixed(1) : '-∞'} dBTP
            </span>
            <button onClick={() => { handleMasterVolumeChange(1.0); handleMasterLChange(1.0); handleMasterRChange(1.0); }} className="cursor-pointer hover:text-white transition-colors text-zinc-500 font-bold">0 dB</button>
          </div>

          {/* Fader & VU area */}
          <div className="flex-1 min-h-[120px] flex items-stretch gap-1 p-1 rounded border"
            style={{ background: '#121212', borderColor: '#2a2a2a' }}>
            {/* dB scale */}
            <div className="flex flex-col justify-between text-[7px] font-mono py-1 flex-shrink-0" style={{ color: '#555' }}>
              {['+6', '0', '-6', '-12', '-24', '-∞'].map(l => <span key={l}>{l}</span>)}
            </div>

            {/* Fader(s) */}
            {masterLinked ? (
              <div className="relative flex-1 flex items-center justify-center cursor-pointer"
                onDoubleClick={() => handleMasterVolumeChange(1.0)}
                title="Master Volume Stereo">
                <div className="absolute w-2 rounded-full border pointer-events-none" style={{ top: 6, bottom: 6, background: '#0a0a0a', borderColor: '#2a2a2a' }} />
                <div className="absolute w-4 h-px pointer-events-none" style={{ top: '33.33%', background: '#3a3a3a' }} />
                <input type="range" min="0" max="1.5" step="0.01" value={masterVolume}
                  onChange={(e) => handleMasterVolumeChange(parseFloat(e.target.value))}
                  className="studio-fader cursor-pointer h-full" style={{ accentColor: '#4a6ea8' }} />
              </div>
            ) : (
              <div className="flex-1 flex items-stretch gap-1.5">
                <div className="flex-1 flex flex-col items-center">
                  <span className="text-[7px] font-bold pb-0.5" style={{ color: '#e05050' }}>L</span>
                  <div className="relative flex-1 w-full flex items-center justify-center cursor-pointer"
                    onDoubleClick={() => handleMasterLChange(1.0)}
                    title="Canal Esquerdo L">
                    <div className="absolute w-2 rounded-full border pointer-events-none" style={{ top: 6, bottom: 6, background: '#0a0a0a', borderColor: '#382020' }} />
                    <input type="range" min="0" max="1.5" step="0.01" value={masterL}
                      onChange={(e) => handleMasterLChange(parseFloat(e.target.value))}
                      className="studio-fader cursor-pointer h-full" style={{ accentColor: '#e05050' }} />
                  </div>
                </div>
                <div className="flex-1 flex flex-col items-center">
                  <span className="text-[7px] font-bold pb-0.5" style={{ color: '#4090e0' }}>R</span>
                  <div className="relative flex-1 w-full flex items-center justify-center cursor-pointer"
                    onDoubleClick={() => handleMasterRChange(1.0)}
                    title="Canal Direito R">
                    <div className="absolute w-2 rounded-full border pointer-events-none" style={{ top: 6, bottom: 6, background: '#0a0a0a', borderColor: '#1e2840' }} />
                    <input type="range" min="0" max="1.5" step="0.01" value={masterR}
                      onChange={(e) => handleMasterRChange(parseFloat(e.target.value))}
                      className="studio-fader cursor-pointer h-full" style={{ accentColor: '#4090e0' }} />
                  </div>
                </div>
              </div>
            )}

            {/* Master VU L/R */}
            <div className="flex gap-0.5 self-stretch items-center flex-shrink-0">
              {['L', 'R'].map(ch => (
                <div key={ch} className="flex flex-col items-center h-full gap-0.5">
                  <span className="text-[6px] font-bold" style={{ color: ch === 'L' ? '#c04040' : '#4080c0' }}>{ch}</span>
                  <canvas data-master-channel={ch} width={7} height={100}
                    className="rounded flex-1" style={{ minHeight: 40, background: '#090909', border: '1px solid #2a2a2a' }} />
                </div>
              ))}
            </div>
          </div>

          {/* dB label */}
          {masterLinked ? (
            <div className="text-center font-mono text-[10px] font-bold" style={{ color: '#80aadd' }}>
              {fmtDb(masterVolume)} dB
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 font-mono text-[9px] font-bold">
              <span style={{ color: '#e05050' }}>L: {fmtDb(masterL)} dB</span>
              <span style={{ color: '#4090e0' }}>R: {fmtDb(masterR)} dB</span>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-center gap-1 py-1 border-t text-[8px] font-mono font-bold" style={{ borderColor: '#2a2a2a', color: '#4caf50' }}>
            <Volume2 className="w-2.5 h-2.5" /> OUT 1/2
          </div>
        </div>
      </div>
    );
  }

  // ── Collapsed ────────────────────────────────────────────────────────────────
  if (isCollapsed) {
    return (
      <div className="h-10 border-t px-2 flex items-center justify-between z-20" style={{ background: '#1a1a1a', borderColor: '#2e2e2e' }}>
        {showTransportControls && (
          <MixerTransportControls currentTime={currentTime} isPlaying={isPlaying} isRecording={isRecording} onPlay={onPlay} onPause={onPause} onStop={onStop} onToggleRecord={onToggleRecord} onSkipToStart={onSkipToStart} onSkipToEnd={onSkipToEnd} compact={compactTransportControls} />
        )}
        <button onClick={() => setIsCollapsed(false)} className="p-1 cursor-pointer" style={{ color: '#888' }} title="Expand Mixer">
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // ── Full REAPER-style Mixer ─────────────────────────────────────────────────
  return (
    <div style={{ height: mixerHeight, maxHeight: '50vh', background: REAPER_COLORS.mixerBg, borderTop: '1px solid #1e1f28' }}
      className="flex flex-col z-20 shadow-2xl select-none flex-shrink-0">

      {/* Resize handle */}
      <div onMouseDown={handleStartResize} onDoubleClick={() => setMixerHeight(260)}
        className="h-1 w-full flex items-center justify-center transition-colors group flex-shrink-0 cursor-row-resize"
        style={{ background: '#14141a' }}>
        <div className="w-10 h-0.5 rounded-full group-hover:bg-zinc-400 transition-colors" style={{ background: '#2c2d3a' }} />
      </div>

      {/* Header */}
      <div className="h-10 flex-shrink-0 flex items-center justify-between px-3 border-b" style={{ background: REAPER_COLORS.headerBg, borderColor: '#1e1f28' }}>
        {showTransportControls && (
          <MixerTransportControls currentTime={currentTime} isPlaying={isPlaying} isRecording={isRecording} onPlay={onPlay} onPause={onPause} onStop={onStop} onToggleRecord={onToggleRecord} onSkipToStart={onSkipToStart} onSkipToEnd={onSkipToEnd} compact={compactTransportControls} />
        )}
        <button onClick={() => setIsCollapsed(true)} className="p-1 cursor-pointer transition-colors" style={{ color: '#666' }} title="Collapse">
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Channel strips row + Fixed Master on the far right edge */}
      <div className="flex-1 flex min-h-0 overflow-hidden" style={{ background: REAPER_COLORS.mixerBg }}>

        {/* Left: Scrollable Track Channel Strips + Metronome */}
        <div className="flex-1 flex overflow-x-auto overflow-y-hidden">
          <div className="flex gap-1 p-1.5 items-stretch">

            {/* ── Track Channel Strips ─────────────────────────────────────────────── */}
            {tracks.map((track) => {
              const volDb = track.isMuted ? '-∞' : (20 * Math.log10(track.volume || 0.0001)).toFixed(1);
              const isSelected = track.id === selectedTrackId;
              const isArmed = Boolean(track.isArmed);

              return (
                <div key={track.id}
                  onClick={() => onSelectTrack(track.id)}
                  className="flex flex-col flex-shrink-0 cursor-pointer transition-all h-full max-h-full min-h-0"
                  style={{
                    width: 78,
                    background: isSelected ? REAPER_COLORS.channelSelected : REAPER_COLORS.channelBg,
                    border: `1px solid ${isSelected ? REAPER_COLORS.channelSelectedBorder : REAPER_COLORS.channelBorder}`,
                    borderRadius: 3,
                  }}>

                  {/* ── Top: M S R (Padronizados com mesmo tamanho e formato) ── */}
                  <div className="flex-shrink-0 flex items-center justify-between px-1.5 pt-1.5 pb-0.5 gap-1">
                    <button
                      onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isMuted: !track.isMuted }); }}
                      title="Mute"
                      className="flex-1 h-[22px] flex items-center justify-center text-[10px] font-black rounded-xs cursor-pointer transition-all select-none shadow-2xs"
                      style={{
                        background: track.isMuted ? '#dc2626' : '#222328',
                        color: track.isMuted ? '#ffffff' : '#c46a6a',
                        border: `1px solid ${track.isMuted ? '#ef4444' : '#3a3c46'}`,
                        boxShadow: track.isMuted ? '0 0 6px rgba(220,38,38,0.5)' : 'none',
                      }}
                    >
                      M
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isSoloed: !track.isSoloed }); }}
                      title="Solo"
                      className="flex-1 h-[22px] flex items-center justify-center text-[10px] font-black rounded-xs cursor-pointer transition-all select-none shadow-2xs"
                      style={{
                        background: track.isSoloed ? '#eab308' : '#222328',
                        color: track.isSoloed ? '#000000' : '#d4b248',
                        border: `1px solid ${track.isSoloed ? '#facc15' : '#3a3c46'}`,
                        boxShadow: track.isSoloed ? '0 0 6px rgba(234,179,8,0.5)' : 'none',
                      }}
                    >
                      S
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, isArmed: !track.isArmed }); }}
                      title={isArmed ? 'Gravação Armada (Clique para desarmar)' : 'Armar Gravação (REC)'}
                      className="flex-1 h-[22px] flex items-center justify-center text-[11px] font-black rounded-xs cursor-pointer transition-all select-none shadow-2xs"
                      style={{
                        background: isArmed ? '#dc2626' : '#222328',
                        color: isArmed ? '#ffffff' : '#e05252',
                        border: `1px solid ${isArmed ? '#ef4444' : '#3a3c46'}`,
                        boxShadow: isArmed ? '0 0 6px rgba(220,38,38,0.6)' : 'none',
                      }}
                    >
                      ●
                    </button>
                  </div>

                  {/* ── FX button ── */}
                  <div className="flex-shrink-0 flex items-center justify-between px-1.5 pb-1 gap-1">
                    <button onClick={(e) => { e.stopPropagation(); onOpenPlugins(track); }}
                      title="FX Chain (Backs & Mix)" className="flex-1 text-center text-[8px] font-bold rounded-sm cursor-pointer py-0.5 transition-colors"
                      style={{ background: '#1c1d24', color: '#4caf50', border: '1px solid #2a2b36' }}>
                      FX
                    </button>
                  </div>

                  {/* ── PAN slider row ── */}
                  <div className="flex-shrink-0 flex items-center justify-between px-1.5 pb-1 gap-1"
                    onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                    <span className="text-[7px] font-bold flex-shrink-0" style={{ color: '#606470' }}>PAN</span>
                    <div
                      className="relative flex-1 overflow-hidden cursor-pointer shadow-inner"
                      style={{ height: 8, background: '#0a0b0e', borderRadius: 2, border: '1px solid #20222c' }}
                      onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
                      title="Pan (duplo clique para centralizar)"
                    >
                      <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: '50%', background: 'rgba(255,255,255,0.25)' }} />
                      <div
                        className="absolute top-0 h-full pointer-events-none"
                        style={{
                          left: track.pan < 0 ? `${(0.5 + track.pan / 2) * 100}%` : '50%',
                          width: `${Math.abs(track.pan) / 2 * 100}%`,
                          background: 'rgba(0,180,200,0.75)',
                          borderRadius: 1
                        }}
                      />
                      <input
                        type="range"
                        min="-1"
                        max="1"
                        step="0.05"
                        value={track.pan}
                        draggable={false}
                        onChange={(e) => onUpdateTrack({ ...track, pan: parseFloat(e.target.value) })}
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, pan: 0 }); }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        title="Pan (duplo clique para centralizar)"
                      />
                    </div>
                    <span className="text-[7px] font-mono font-bold w-5 text-right flex-shrink-0" style={{ color: '#5ba4cc' }}>
                      {track.pan === 0 ? 'C' : track.pan > 0 ? `R${Math.round(track.pan * 100)}` : `L${Math.abs(Math.round(track.pan * 100))}`}
                    </span>
                  </div>

                  {/* ── Fader + VU meter ── */}
                  <div className="flex-1 min-h-0 flex items-stretch gap-1 px-1.5 pb-1">
                    {/* dB scale */}
                    <div className="flex flex-col justify-between text-[6px] font-mono py-0.5 flex-shrink-0" style={{ color: '#444' }}>
                      {['+6', '0', '-6', '-12', '-24', '-∞'].map(l => <span key={l}>{l}</span>)}
                    </div>

                    {/* Fader */}
                    <div className="relative flex-1 flex items-center justify-center cursor-pointer"
                      onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}>
                      <div className="absolute w-2 rounded-sm pointer-events-none border"
                        style={{ top: 4, bottom: 4, background: REAPER_COLORS.faderTrack, borderColor: '#1f202a' }} />
                      <div className="absolute w-3 h-px pointer-events-none" style={{ top: '33.33%', background: '#2c2d3a' }} />
                      <input type="range" min="0" max="1.5" step="0.01" value={track.volume}
                        onChange={(e) => onUpdateTrack({ ...track, volume: parseFloat(e.target.value) })}
                        onDoubleClick={(e) => { e.stopPropagation(); onUpdateTrack({ ...track, volume: 1.0 }); }}
                        className="studio-fader cursor-pointer h-full"
                        style={{ accentColor: '#6a6a6a' }} />
                    </div>

                    {/* VU canvas */}
                    <canvas data-track-id={track.id} data-orientation="vertical"
                      width={6} height={80}
                      className="flex-shrink-0 self-stretch rounded-sm"
                      style={{ minHeight: 40, background: '#08080a', border: '1px solid #1f202a' }} />
                  </div>

                  {/* ── dB readout ── */}
                  <div className="flex-shrink-0 text-center font-mono text-[8.5px] font-bold pb-0.5" style={{ color: '#aaa' }}>
                    {track.isMuted ? 'MUTE' : `${volDb} dB`}
                  </div>

                  {/* ── Track name at bottom ── */}
                  <div className="flex-shrink-0 flex items-center gap-1.5 px-1.5 pb-1 border-t" style={{ borderColor: '#1e1f28' }}>
                    <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: track.color }} />
                    {track.icon && (
                      <img
                        src={track.icon.startsWith('/') ? track.icon : `/track_icons/${track.icon}`}
                        alt=""
                        className="w-3 h-3 object-contain flex-shrink-0 opacity-80"
                      />
                    )}
                    <span className="text-[8px] font-bold truncate flex-1" title={track.name} style={{ color: isSelected ? '#cde' : '#aaa' }}>
                      {track.name}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* ── Metronome strip ── */}
            {isMetronomeActive && <MetronomeStrip />}
          </div>
        </div>

        {/* Right: Pinned Master Channel Strip on the opposite side of the console */}
        <div className="flex-shrink-0 p-1.5 flex items-stretch h-full max-h-full min-h-0 overflow-hidden border-l shadow-2xl"
          style={{ borderColor: '#1e1f28', background: '#0e0f14' }}>
          <MasterStrip
            masterVolume={masterVolume}
            masterPeak={masterPeak}
            masterLinked={masterLinked}
            masterL={masterL}
            masterR={masterR}
            masterPan={masterPan}
            isMasterMuted={isMasterMuted}
            isMasterSoloed={isMasterSoloed}
            onMasterVolumeChange={handleMasterVolumeChange}
            onMasterLChange={handleMasterLChange}
            onMasterRChange={handleMasterRChange}
            onMasterPanChange={handleMasterPanChange}
            onToggleMasterMute={handleToggleMasterMute}
            onToggleMasterSolo={handleToggleMasterSolo}
            onToggleLink={toggleLink}
            onOpenMasterFX={onOpenMasterFX}
          />
        </div>

      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Metronome Channel Strip
// ─────────────────────────────────────────────────────────────────────────────
const MetronomeStrip: React.FC = () => {
  const [vol, setVol] = useState(audioEngine.getMetronomeVolume());
  const [pan, setPan] = useState(audioEngine.getMetronomePan());
  const [isMuted, setIsMuted] = useState(audioEngine.getIsMetronomeMuted());
  const [isSoloed, setIsSoloed] = useState(audioEngine.getIsMetronomeSoloed());
  const [timeSig, setTimeSig] = useState(audioEngine.getTimeSignature());
  const volDb = isMuted || vol === 0 ? '-∞' : (20 * Math.log10(vol || 0.0001)).toFixed(1);

  useEffect(() => {
    return audioEngine.subscribeMetronomeState(() => {
      setVol(audioEngine.getMetronomeVolume());
      setPan(audioEngine.getMetronomePan());
      setIsMuted(audioEngine.getIsMetronomeMuted());
      setIsSoloed(audioEngine.getIsMetronomeSoloed());
      setTimeSig(audioEngine.getTimeSignature());
    });
  }, []);

  return (
    <div className="flex flex-col flex-shrink-0 cursor-pointer h-full max-h-full min-h-0"
      style={{ width: 78, background: '#101412', border: '1px solid #1a261e', borderRadius: 3 }}>
      {/* M S buttons */}
      <div className="flex-shrink-0 flex items-center px-1.5 pt-1.5 pb-0.5 gap-1">
        <button onClick={() => { const n = !isMuted; setIsMuted(n); audioEngine.setMetronomeMute(n); }}
          className="flex-1 text-center text-[9px] font-black rounded-sm cursor-pointer py-0.5"
          style={{ background: isMuted ? '#b8a000' : '#1c1d24', color: isMuted ? '#000' : '#888', border: '1px solid #2a2b36' }}>M</button>
        <button onClick={() => { const n = !isSoloed; setIsSoloed(n); audioEngine.setMetronomeSolo(n); }}
          className="flex-1 text-center text-[9px] font-black rounded-sm cursor-pointer py-0.5"
          style={{ background: isSoloed ? '#2e7d32' : '#1c1d24', color: isSoloed ? '#fff' : '#888', border: '1px solid #2a2b36' }}>S</button>
      </div>
      {/* PAN */}
      <div className="flex-shrink-0 flex items-center justify-between px-1.5 pb-1 gap-1"
        onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
        <span className="text-[7px] font-bold flex-shrink-0" style={{ color: '#606470' }}>PAN</span>
        <div
          className="relative flex-1 overflow-hidden cursor-pointer shadow-inner"
          style={{ height: 8, background: '#0a0b0e', borderRadius: 2, border: '1px solid #1a261e' }}
          onDoubleClick={(e) => { e.stopPropagation(); setPan(0); audioEngine.setMetronomePan(0); }}
          title="Pan (duplo clique para centralizar)"
        >
          <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: '50%', background: 'rgba(255,255,255,0.25)' }} />
          <div
            className="absolute top-0 h-full pointer-events-none"
            style={{
              left: pan < 0 ? `${(0.5 + pan / 2) * 100}%` : '50%',
              width: `${Math.abs(pan) / 2 * 100}%`,
              background: 'rgba(64,192,128,0.75)',
              borderRadius: 1
            }}
          />
          <input
            type="range"
            min="-1"
            max="1"
            step="0.05"
            value={pan}
            draggable={false}
            onChange={(e) => { const v = parseFloat(e.target.value); setPan(v); audioEngine.setMetronomePan(v); }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { e.stopPropagation(); setPan(0); audioEngine.setMetronomePan(0); }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            title="Pan (duplo clique para centralizar)"
          />
        </div>
        <span className="text-[7px] font-mono font-bold w-5 text-right flex-shrink-0" style={{ color: '#5a9a7a' }}>
          {pan === 0 ? 'C' : pan > 0 ? `R${Math.round(pan * 100)}` : `L${Math.abs(Math.round(pan * 100))}`}
        </span>
      </div>
      {/* Fader */}
      <div className="flex-1 min-h-0 flex items-stretch gap-1 px-1.5 pb-1">
        <div className="flex flex-col justify-between text-[6px] font-mono py-0.5 flex-shrink-0" style={{ color: '#444' }}>
          {['+6', '0', '-6', '-12', '-24', '-∞'].map(l => <span key={l}>{l}</span>)}
        </div>
        <div className="relative flex-1 flex items-center justify-center cursor-pointer"
          onDoubleClick={() => { setVol(1); audioEngine.setMetronomeVolume(1); }}>
          <div className="absolute w-2 rounded-sm pointer-events-none border" style={{ top: 4, bottom: 4, background: '#08080a', borderColor: '#1a261e' }} />
          <input type="range" min="0" max="1.5" step="0.01" value={vol}
            onChange={(e) => { const v = parseFloat(e.target.value); setVol(v); audioEngine.setMetronomeVolume(v); }}
            className="studio-fader cursor-pointer h-full" style={{ accentColor: '#40c080' }} />
        </div>
      </div>
      <div className="flex-shrink-0 text-center font-mono text-[8.5px] font-bold pb-0.5" style={{ color: '#aaa' }}>{volDb} dB</div>
      <div className="flex-shrink-0 flex items-center justify-between gap-1 px-1.5 pb-1 border-t" style={{ borderColor: '#1a261e' }}>
        <div className="flex items-center gap-1 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse flex-shrink-0" />
          <span className="text-[8px] font-bold truncate" style={{ color: '#5a9a7a' }}>Click</span>
        </div>
        <select
          value={timeSig}
          onChange={(e) => {
            const val = e.target.value;
            setTimeSig(val);
            audioEngine.setTimeSignature(val);
          }}
          onClick={(e) => e.stopPropagation()}
          title="Compasso do Click"
          className="text-[8px] font-mono font-bold rounded px-0.5 py-0 bg-[#0a0b0e] text-cyan-300 border border-[#1a261e] cursor-pointer focus:outline-none"
        >
          {['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '12/8'].map((ts) => (
            <option key={ts} value={ts} className="bg-zinc-950 text-cyan-200">{ts}</option>
          ))}
        </select>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Master Bus Strip
// ─────────────────────────────────────────────────────────────────────────────
interface MasterStripProps {
  masterVolume: number;
  masterPeak: number;
  masterLinked: boolean;
  masterL: number;
  masterR: number;
  masterPan: number;
  isMasterMuted: boolean;
  isMasterSoloed: boolean;
  onMasterVolumeChange: (v: number) => void;
  onMasterLChange: (v: number) => void;
  onMasterRChange: (v: number) => void;
  onMasterPanChange: (pan: number) => void;
  onToggleMasterMute: () => void;
  onToggleMasterSolo: () => void;
  onToggleLink: () => void;
  onOpenMasterFX?: () => void;
}

const MasterStrip: React.FC<MasterStripProps> = ({
  masterVolume, masterLinked, masterL, masterR, masterPan,
  isMasterMuted, isMasterSoloed,
  onMasterVolumeChange, onMasterLChange, onMasterRChange,
  onMasterPanChange, onToggleMasterMute, onToggleMasterSolo,
  onToggleLink, onOpenMasterFX,
}) => {
  const fmtDb = (v: number) => (isMasterMuted || v === 0 ? '-∞' : (20 * Math.log10(v)).toFixed(1));

  return (
    <div
      className="flex flex-col flex-shrink-0 h-full max-h-full min-h-0 overflow-hidden transition-all duration-150"
      style={{
        width: masterLinked ? 104 : 144,
        background: '#121520',
        border: '1px solid #1e2438',
        borderRadius: 3
      }}
    >

      {/* Top: Link FX */}
      <div className="flex-shrink-0 flex items-center px-1.5 pt-1.5 pb-0.5 gap-1">
        <button
          onClick={onToggleLink}
          title={masterLinked ? 'Stereo Vinculado (Clique para dividir L/R)' : 'Canais L/R Independentes (Clique para vincular)'}
          className="flex-1 flex items-center justify-center gap-0.5 rounded-sm cursor-pointer py-0.5 text-[8px] font-bold transition-colors"
          style={{
            background: masterLinked ? '#162235' : '#2d1b1b',
            border: masterLinked ? '1px solid #28344e' : '1px solid #582424',
            color: masterLinked ? '#80aadd' : '#ff7a7a'
          }}
        >
          {masterLinked ? <Link2 className="w-2.5 h-2.5" /> : <Unlink2 className="w-2.5 h-2.5 text-rose-400" />}
          <span>{masterLinked ? 'LNK' : 'SPL'}</span>
        </button>
        {onOpenMasterFX && (
          <button
            onClick={onOpenMasterFX}
            title="Master FX"
            className="flex-1 flex items-center justify-center rounded-sm cursor-pointer py-0.5 text-[8px] font-bold"
            style={{ background: '#1c1d24', border: '1px solid #2a2b36', color: '#4caf50' }}
          >
            <Sliders className="w-2.5 h-2.5" />
          </button>
        )}
      </div>

      {/* Row 2: Master Mute & Solo */}
      <div className="flex-shrink-0 flex items-center px-1.5 pb-0.5 gap-1">
        <button
          onClick={onToggleMasterMute}
          title={isMasterMuted ? 'Desmutar Saída Master (Mudo Ativo)' : 'Silenciar Saída Master (Mute)'}
          className="flex-1 text-center text-[9px] font-black rounded-xs cursor-pointer py-0.5 transition-all shadow-xs"
          style={{
            background: isMasterMuted ? '#dc2626' : '#1c1d24',
            color: isMasterMuted ? '#ffffff' : '#e06060',
            border: `1px solid ${isMasterMuted ? '#ef4444' : '#3a2020'}`,
            boxShadow: isMasterMuted ? '0 0 6px rgba(220,38,38,0.6)' : 'none'
          }}
        >
          M
        </button>
        <button
          onClick={onToggleMasterSolo}
          title={isMasterSoloed ? 'Desativar Solo Master (Ativo)' : 'Solo Master'}
          className="flex-1 text-center text-[9px] font-black rounded-xs cursor-pointer py-0.5 transition-all shadow-xs"
          style={{
            background: isMasterSoloed ? '#eab308' : '#1c1d24',
            color: isMasterSoloed ? '#000000' : '#d4b248',
            border: `1px solid ${isMasterSoloed ? '#facc15' : '#38321e'}`,
            boxShadow: isMasterSoloed ? '0 0 6px rgba(234,179,8,0.6)' : 'none'
          }}
        >
          S
        </button>
      </div>

      {/* Row 3: Master PAN Slider */}
      <div
        className="flex-shrink-0 flex items-center justify-between px-1.5 pb-1 gap-1"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <span className="text-[7px] font-bold flex-shrink-0 font-mono" style={{ color: '#80aadd' }}>PAN</span>
        <div
          className="relative flex-1 overflow-hidden cursor-pointer shadow-inner"
          style={{ height: 8, background: '#0a0b0e', borderRadius: 2, border: '1px solid #1e2438' }}
          onDoubleClick={(e) => { e.stopPropagation(); onMasterPanChange(0); }}
          title="Pan Master (duplo clique para centralizar)"
        >
          <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: '50%', background: 'rgba(255,255,255,0.3)' }} />
          <div
            className="absolute top-0 h-full pointer-events-none"
            style={{
              left: masterPan < 0 ? `${(0.5 + masterPan / 2) * 100}%` : '50%',
              width: `${Math.abs(masterPan) / 2 * 100}%`,
              background: '#4a6ea8',
              borderRadius: 1
            }}
          />
          <input
            type="range"
            min="-1"
            max="1"
            step="0.05"
            value={masterPan}
            draggable={false}
            onChange={(e) => onMasterPanChange(parseFloat(e.target.value))}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { e.stopPropagation(); onMasterPanChange(0); }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            title="Pan Master (duplo clique para centralizar)"
          />
        </div>
        <span className="text-[7px] font-mono font-bold w-5 text-right flex-shrink-0" style={{ color: '#80aadd' }}>
          {masterPan === 0 ? 'C' : masterPan > 0 ? `R${Math.round(masterPan * 100)}` : `L${Math.abs(Math.round(masterPan * 100))}`}
        </span>
      </div>

      {/* Fader(s) + Dual VU Meters */}
      <div className="flex-1 min-h-0 flex items-stretch gap-1 px-1.5 pb-1 overflow-hidden">
        {/* dB scale */}
        <div className="flex flex-col justify-between text-[6px] font-mono py-0.5 flex-shrink-0 select-none" style={{ color: '#444' }}>
          {['+6', '0', '-6', '-12', '-24', '-∞'].map(l => <span key={l}>{l}</span>)}
        </div>

        {/* Fader(s): Linked Single or Split Dual */}
        {masterLinked ? (
          <div
            className="relative flex-1 min-h-0 flex items-center justify-center cursor-pointer"
            onDoubleClick={() => onMasterVolumeChange(1.0)}
            title="Master Volume Stereo (Duplo clique para 0 dB)"
          >
            <div
              className="absolute w-2 rounded-sm pointer-events-none border"
              style={{ top: 4, bottom: 4, background: '#08080a', borderColor: '#1e2438' }}
            />
            <div className="absolute w-3 h-px pointer-events-none" style={{ top: '33.33%', background: '#28344e' }} />
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.01"
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              onDoubleClick={(e) => { e.stopPropagation(); onMasterVolumeChange(1.0); }}
              className="studio-fader cursor-pointer h-full min-h-0 max-h-full"
              style={{ accentColor: '#4a6ea8' }}
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex items-stretch gap-1 overflow-hidden">
            {/* L Fader */}
            <div className="flex-1 min-h-0 flex flex-col items-center">
              <span className="text-[6.5px] font-bold pb-0.5 leading-none flex-shrink-0" style={{ color: '#e05050' }}>L</span>
              <div
                className="relative flex-1 min-h-0 w-full flex items-center justify-center cursor-pointer"
                onDoubleClick={() => onMasterLChange(1.0)}
                title="Canal Esquerdo L (Duplo clique para 0 dB)"
              >
                <div
                  className="absolute w-1.5 rounded-sm pointer-events-none border"
                  style={{ top: 2, bottom: 2, background: '#08080a', borderColor: '#382020' }}
                />
                <div className="absolute w-2.5 h-px pointer-events-none" style={{ top: '33.33%', background: '#4e2828' }} />
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={masterL}
                  onChange={(e) => onMasterLChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => { e.stopPropagation(); onMasterLChange(1.0); }}
                  className="studio-fader cursor-pointer h-full min-h-0 max-h-full"
                  style={{ accentColor: '#e05050' }}
                />
              </div>
            </div>

            {/* R Fader */}
            <div className="flex-1 min-h-0 flex flex-col items-center">
              <span className="text-[6.5px] font-bold pb-0.5 leading-none flex-shrink-0" style={{ color: '#4090e0' }}>R</span>
              <div
                className="relative flex-1 min-h-0 w-full flex items-center justify-center cursor-pointer"
                onDoubleClick={() => onMasterRChange(1.0)}
                title="Canal Direito R (Duplo clique para 0 dB)"
              >
                <div
                  className="absolute w-1.5 rounded-sm pointer-events-none border"
                  style={{ top: 2, bottom: 2, background: '#08080a', borderColor: '#1e2840' }}
                />
                <div className="absolute w-2.5 h-px pointer-events-none" style={{ top: '33.33%', background: '#283850' }} />
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={masterR}
                  onChange={(e) => onMasterRChange(parseFloat(e.target.value))}
                  onDoubleClick={(e) => { e.stopPropagation(); onMasterRChange(1.0); }}
                  className="studio-fader cursor-pointer h-full min-h-0 max-h-full"
                  style={{ accentColor: '#4090e0' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Dual VU: L and R canvases */}
        <div className="flex gap-0.5 self-stretch flex-shrink-0 min-h-0 items-center">
          {['L', 'R'].map(ch => (
            <div key={ch} className="flex flex-col items-center h-full min-h-0 gap-0.5">
              <span className="text-[6px] font-bold leading-none flex-shrink-0" style={{ color: ch === 'L' ? '#c04040' : '#4080c0' }}>{ch}</span>
              <canvas
                data-master-channel={ch}
                width={7}
                height={80}
                className="rounded-sm flex-1 min-h-0 w-full"
                style={{ background: '#060608', border: '1px solid #1e2438' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* dB + LUFS readout */}
      {masterLinked ? (
        <div className="flex-shrink-0 text-center font-mono text-[8px] font-bold pb-0.5 select-none leading-tight" style={{ color: '#80aadd' }}>
          <div>{fmtDb(masterVolume)} dB</div>
          <div data-master-lufs="" className="text-[7px] text-cyan-400/90">-∞ LUFS</div>
        </div>
      ) : (
        <div className="flex-shrink-0 flex items-center justify-center gap-1 font-mono text-[7px] font-bold pb-0.5 select-none">
          <span style={{ color: '#e05050' }}>L:{fmtDb(masterL)}</span>
          <span style={{ color: '#4090e0' }}>R:{fmtDb(masterR)}</span>
        </div>
      )}

      {/* Name */}
      <div className="flex-shrink-0 flex items-center justify-center gap-1 px-1 pb-1 border-t select-none" style={{ borderColor: '#2a3048' }}>
        <Volume2 className="w-2.5 h-2.5 flex-shrink-0" style={{ color: '#4caf50' }} />
        <span className="text-[8px] font-black uppercase tracking-wider" style={{ color: '#80aadd' }}>
          {masterLinked ? 'MASTER' : 'MST SPLIT'}
        </span>
      </div>
    </div>
  );
};

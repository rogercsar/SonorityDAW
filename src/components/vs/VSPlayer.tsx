import React, { useState, useEffect, useRef } from 'react';
import { VSProject, VSTrackItem } from '../../types/daw';
import {
  Play, Pause, SkipForward, SkipBack, Square, Volume2,
  Sliders, Music, Clock, ChevronLeft, Shuffle, Repeat,
  GripVertical, Mic2, Settings
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';

interface VSPlayerProps {
  project: VSProject;
  onBack: () => void;
  onEditProject: (p: VSProject) => void;
}

export function VSPlayer({ project, onBack, onEditProject }: VSPlayerProps) {
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [masterVolume, setMasterVolume] = useState(1);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const ctx = audioEngine.getContext();

  const currentTrack = project.tracks[currentTrackIdx];

  const stopPlayback = () => {
    if (sourceRef.current) {
      try { sourceRef.current.stop(); } catch {}
      sourceRef.current = null;
    }
    cancelAnimationFrame(animRef.current);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const playTrack = (idx: number, startAt = 0) => {
    stopPlayback();
    const track = project.tracks[idx];
    if (!track?.audioBuffer) return;

    const gain = ctx.createGain();
    gain.gain.value = masterVolume;
    gain.connect(ctx.destination);
    gainRef.current = gain;

    const source = ctx.createBufferSource();
    source.buffer = track.audioBuffer;
    source.connect(gain);
    source.start(0, startAt);
    source.onended = () => {
      if (isRepeat) {
        playTrack(idx);
      } else {
        goNext();
      }
    };
    sourceRef.current = source;
    startTimeRef.current = ctx.currentTime - startAt;
    setIsPlaying(true);

    const tick = () => {
      const elapsed = ctx.currentTime - startTimeRef.current;
      setCurrentTime(Math.min(elapsed, track.duration || elapsed));
      animRef.current = requestAnimationFrame(tick);
    };
    animRef.current = requestAnimationFrame(tick);
  };

  const goNext = () => {
    const next = isShuffle
      ? Math.floor(Math.random() * project.tracks.length)
      : (currentTrackIdx + 1) % project.tracks.length;
    setCurrentTrackIdx(next);
    if (isPlaying) playTrack(next);
  };

  const goPrev = () => {
    const prev = currentTrackIdx === 0 ? project.tracks.length - 1 : currentTrackIdx - 1;
    setCurrentTrackIdx(prev);
    if (isPlaying) playTrack(prev);
  };

  const handlePlayPause = () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      playTrack(currentTrackIdx, currentTime);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - bar.left) / bar.width;
    const newTime = ratio * (currentTrack?.duration || 1);
    if (isPlaying) {
      playTrack(currentTrackIdx, newTime);
    } else {
      setCurrentTime(newTime);
    }
  };

  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = masterVolume;
  }, [masterVolume]);

  useEffect(() => {
    return () => { stopPlayback(); };
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const progress = currentTrack?.duration ? currentTime / currentTrack.duration : 0;

  return (
    <div className="dashboard-bg min-h-screen w-full flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button
          onClick={() => { stopPlayback(); onBack(); }}
          className="flex items-center gap-2 text-sm text-neutral-400 hover:text-white transition-colors"
        >
          <ChevronLeft size={18} /> Projetos VS
        </button>
        <h1 className="text-white font-bold truncate max-w-xs">{project.name}</h1>
        <button
          onClick={() => onEditProject(project)}
          className="text-xs px-3 py-1.5 rounded-lg border border-white/20 text-neutral-300 hover:bg-white/10 transition-colors flex items-center gap-1.5"
        >
          <Settings size={13} /> Editar
        </button>
      </header>

      <div className="flex-1 flex gap-0">
        {/* Track list */}
        <div className="w-72 border-r border-white/10 overflow-y-auto p-4 space-y-1.5">
          <p className="text-xs text-neutral-500 font-medium uppercase tracking-wider mb-3">
            Setlist — {project.tracks.length} músicas
          </p>
          {project.tracks.map((t, i) => (
            <button
              key={t.id}
              onClick={() => { setCurrentTrackIdx(i); if (isPlaying) playTrack(i); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                i === currentTrackIdx
                  ? 'bg-violet-600/30 border border-violet-500/40 text-white'
                  : 'hover:bg-white/5 text-neutral-400 border border-transparent'
              }`}
            >
              {i === currentTrackIdx && isPlaying ? (
                <div className="flex items-end gap-0.5 w-4">
                  {[0, 1, 2].map((b) => (
                    <div
                      key={b}
                      className="bg-violet-400 w-1 rounded-sm animate-bounce"
                      style={{ height: `${8 + b * 4}px`, animationDelay: `${b * 100}ms` }}
                    />
                  ))}
                </div>
              ) : (
                <span className="text-xs text-neutral-500 w-4 text-center font-mono">{i + 1}</span>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{t.name}</p>
                <p className="text-xs text-neutral-500">{formatTime(t.duration || 0)}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Main player */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 gap-8">
          {/* Now playing card */}
          <div className="vs-player-card w-full max-w-md">
            <div className="vs-album-art">
              <Music size={48} className="text-violet-400" />
            </div>
            <div className="mt-6 text-center">
              <p className="text-xs text-violet-400 font-medium uppercase tracking-wider mb-1">
                Reproduzindo agora • {currentTrackIdx + 1}/{project.tracks.length}
              </p>
              <h2 className="text-white text-2xl font-bold mb-1 truncate px-4">
                {currentTrack?.name || 'Selecione uma música'}
              </h2>
              {currentTrack?.bpm && (
                <p className="text-neutral-500 text-sm">{currentTrack.bpm} BPM</p>
              )}
            </div>

            {/* Progress bar */}
            <div className="w-full mt-6 px-2">
              <div
                className="h-1.5 bg-white/10 rounded-full cursor-pointer group relative"
                onClick={handleSeek}
              >
                <div
                  className="h-full bg-gradient-to-r from-violet-500 to-cyan-500 rounded-full relative transition-all"
                  style={{ width: `${progress * 100}%` }}
                >
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-lg opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
              <div className="flex justify-between text-xs text-neutral-500 mt-1.5 font-mono">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(currentTrack?.duration || 0)}</span>
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-center gap-4 mt-4">
              <button
                onClick={() => setIsShuffle((s) => !s)}
                className={`p-2 rounded-full transition-all ${isShuffle ? 'text-violet-400' : 'text-neutral-500 hover:text-white'}`}
              >
                <Shuffle size={18} />
              </button>
              <button onClick={goPrev} className="p-2 text-neutral-300 hover:text-white transition-colors">
                <SkipBack size={22} />
              </button>
              <button
                onClick={handlePlayPause}
                className="w-14 h-14 rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
              >
                {isPlaying ? <Pause size={24} className="text-white" /> : <Play size={24} className="text-white ml-1" />}
              </button>
              <button onClick={goNext} className="p-2 text-neutral-300 hover:text-white transition-colors">
                <SkipForward size={22} />
              </button>
              <button
                onClick={() => setIsRepeat((r) => !r)}
                className={`p-2 rounded-full transition-all ${isRepeat ? 'text-violet-400' : 'text-neutral-500 hover:text-white'}`}
              >
                <Repeat size={18} />
              </button>
            </div>

            {/* Volume */}
            <div className="flex items-center gap-3 mt-4 px-4">
              <Volume2 size={16} className="text-neutral-500 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={masterVolume}
                onChange={(e) => setMasterVolume(Number(e.target.value))}
                className="flex-1 accent-violet-500"
              />
              <span className="text-xs text-neutral-500 font-mono w-8 text-right">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
          </div>

          {/* Crossfade info */}
          <div className="flex items-center gap-2 text-xs text-neutral-500">
            <Sliders size={12} />
            Crossfade: {project.crossfadeDuration}s entre músicas
          </div>
        </div>
      </div>
    </div>
  );
}

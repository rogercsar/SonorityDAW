import React, { useState, useEffect, useRef } from 'react';
import { VSProject, VSTrackItem } from '../../types/daw';
import {
  Play, Pause, SkipForward, SkipBack, Square, Volume2,
  Sliders, Music, Clock, ChevronLeft, Shuffle, Repeat,
  GripVertical, Mic2, Settings, Layers, Layout
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';
import { getVSBufferCache, STEM_TYPE_CONFIG } from '../../services/vsProjectService';

interface VSPlayerProps {
  project: VSProject;
  onBack: () => void;
  onEditProject: (p: VSProject) => void;
  onOpenInDAW?: (p: VSProject) => void;
}

export function VSPlayer({ project, onBack, onEditProject, onOpenInDAW }: VSPlayerProps) {
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [masterVolume, setMasterVolume] = useState(1);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);

  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const gainRef = useRef<GainNode | null>(null);
  const ctx = audioEngine.getContext();

  const currentTrack = project.tracks[currentTrackIdx];

  const stopPlayback = () => {
    sourcesRef.current.forEach((source) => {
      try { source.stop(); source.disconnect(); } catch {}
    });
    sourcesRef.current = [];
    cancelAnimationFrame(animRef.current);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const playTrack = (idx: number, startAt = 0) => {
    stopPlayback();
    const track = project.tracks[idx];
    if (!track) return;

    const masterGain = ctx.createGain();
    masterGain.gain.value = masterVolume;
    masterGain.connect(ctx.destination);
    gainRef.current = masterGain;

    const sources: AudioBufferSourceNode[] = [];
    let longestDuration = track.duration || 0;

    if (track.isMultitrack && track.stems && track.stems.length > 0) {
      // Toca todos os stems multitrack sincronizados
      track.stems.forEach((stem) => {
        const buffer = stem.audioBuffer || getVSBufferCache(stem.id);
        if (!buffer) return;

        if (buffer.duration > longestDuration) longestDuration = buffer.duration;

        const stemGain = ctx.createGain();
        stemGain.gain.value = stem.isMuted ? 0 : (stem.volume ?? 1);

        const stemPan = ctx.createStereoPanner();
        stemPan.pan.value = stem.pan ?? (stem.type === 'click' ? -1 : 0);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(stemGain);
        stemGain.connect(stemPan);
        stemPan.connect(masterGain);

        source.start(0, startAt);
        sources.push(source);
      });
    } else {
      // Faixa estéreo única
      const buffer = track.audioBuffer || getVSBufferCache(track.id);
      if (buffer) {
        longestDuration = buffer.duration;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(masterGain);
        source.start(0, startAt);
        sources.push(source);
      }
    }

    if (sources.length === 0) return;

    // Callback de fim de reprodução no primeiro nó
    sources[0].onended = () => {
      if (isRepeat) {
        playTrack(idx);
      } else {
        goNext();
      }
    };

    sourcesRef.current = sources;
    startTimeRef.current = ctx.currentTime - startAt;
    setIsPlaying(true);

    const tick = () => {
      const elapsed = ctx.currentTime - startTimeRef.current;
      setCurrentTime(Math.min(elapsed, longestDuration || elapsed));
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
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-neutral-950/80 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <button
            onClick={() => { stopPlayback(); onBack(); }}
            className="flex items-center gap-2 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={18} /> Projetos VS
          </button>
          <div className="h-4 w-px bg-white/15" />
          <h1 className="text-white font-bold truncate max-w-xs">{project.name}</h1>
        </div>

        <div className="flex items-center gap-3">
          {onOpenInDAW && (
            <button
              onClick={() => { stopPlayback(); onOpenInDAW(project); }}
              className="flex items-center gap-2 text-xs bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white px-3.5 py-2 rounded-xl font-bold transition-all shadow-lg shadow-violet-600/30"
            >
              <Layout size={15} />
              <span>Abrir no Formato DAW (Pistas)</span>
            </button>
          )}

          <button
            onClick={() => onEditProject(project)}
            className="text-xs px-3 py-2 rounded-xl border border-white/20 text-neutral-300 hover:bg-white/10 transition-colors flex items-center gap-1.5"
          >
            <Settings size={13} /> Editar
          </button>
        </div>
      </header>

      <div className="flex-1 flex gap-0 overflow-hidden">
        {/* Track list / Setlist */}
        <div className="w-80 border-r border-white/10 overflow-y-auto p-4 space-y-2 bg-neutral-950/40">
          <div className="flex items-center justify-between mb-2 px-1">
            <p className="text-xs text-neutral-400 font-bold uppercase tracking-wider">
              Setlist ({project.tracks.length})
            </p>
            <span className="text-[10px] text-violet-400 font-mono">
              BPM: {project.masterBpm || 120}
            </span>
          </div>

          {project.tracks.map((t, i) => (
            <button
              key={t.id}
              onClick={() => { setCurrentTrackIdx(i); if (isPlaying) playTrack(i); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                i === currentTrackIdx
                  ? 'bg-violet-600/30 border border-violet-500/40 text-white shadow-md shadow-violet-600/10'
                  : 'hover:bg-white/5 text-neutral-400 border border-transparent'
              }`}
            >
              {i === currentTrackIdx && isPlaying ? (
                <div className="flex items-end gap-0.5 w-4 h-4">
                  {[0, 1, 2].map((b) => (
                    <div
                      key={b}
                      className="w-1 bg-violet-400 rounded-full animate-bounce"
                      style={{
                        height: '100%',
                        animationDelay: `${b * 120}ms`,
                        animationDuration: '600ms'
                      }}
                    />
                  ))}
                </div>
              ) : (
                <span className="text-xs font-mono text-neutral-500 w-4 text-center">
                  {i + 1}
                </span>
              )}

              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate text-white">{t.name}</p>
                <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                  {t.isMultitrack ? (
                    <span className="text-violet-400 font-medium">
                      Multitrack ({t.stems?.length || 0} stems)
                    </span>
                  ) : (
                    <span>Estéreo</span>
                  )}
                  <span>•</span>
                  <span>{formatTime(t.duration || 0)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Center: Stage Player & Track Info */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 relative overflow-y-auto">
          {currentTrack ? (
            <div className="w-full max-w-xl space-y-6 text-center">
              {/* Visualizer disc or badge */}
              <div className="relative mx-auto w-40 h-40 rounded-full bg-gradient-to-tr from-violet-600/30 to-purple-800/40 border border-violet-500/40 flex items-center justify-center shadow-2xl shadow-violet-600/20">
                {currentTrack.isMultitrack ? (
                  <Layers className={`w-16 h-16 text-violet-400 ${isPlaying ? 'animate-pulse' : ''}`} />
                ) : (
                  <Music className={`w-16 h-16 text-violet-400 ${isPlaying ? 'animate-pulse' : ''}`} />
                )}
                <div className="absolute inset-0 rounded-full border border-violet-500/10 animate-ping opacity-20 pointer-events-none" />
              </div>

              <div>
                <h2 className="text-2xl font-extrabold text-white mb-1 tracking-tight">
                  {currentTrack.name}
                </h2>
                <div className="flex items-center justify-center gap-2 text-sm text-neutral-400">
                  {currentTrack.isMultitrack ? (
                    <span className="bg-violet-500/20 text-violet-300 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-violet-500/30">
                      Multitrack com {currentTrack.stems?.length || 0} pistas separadas
                    </span>
                  ) : (
                    <span className="bg-neutral-800 text-neutral-400 px-2.5 py-0.5 rounded-full text-xs">
                      Playback Estéreo
                    </span>
                  )}
                  {currentTrack.bpm && <span>• {currentTrack.bpm} BPM</span>}
                  {currentTrack.key && <span>• Tom: {currentTrack.key}</span>}
                </div>
              </div>

              {/* Multitrack stems badge list if multitrack */}
              {currentTrack.isMultitrack && currentTrack.stems && currentTrack.stems.length > 0 && (
                <div className="bg-neutral-900/80 border border-white/10 rounded-2xl p-4 text-left">
                  <p className="text-xs font-semibold text-neutral-400 mb-2.5">
                    Pistas em Execução Sincronizada:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {currentTrack.stems.map((stem) => {
                      const config = STEM_TYPE_CONFIG[stem.type || 'other'];
                      return (
                        <div
                          key={stem.id}
                          className="flex items-center gap-2 bg-neutral-950 px-2.5 py-1.5 rounded-lg border border-white/5 text-xs truncate"
                        >
                          <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: config.color }} />
                          <span className="text-neutral-200 truncate">{stem.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Progress Bar & Seek */}
              <div className="space-y-1.5">
                <div
                  onClick={handleSeek}
                  className="h-2 bg-white/10 rounded-full overflow-hidden cursor-pointer relative group"
                >
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-100"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-neutral-500 font-mono">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(currentTrack.duration || 0)}</span>
                </div>
              </div>

              {/* Playback Controls */}
              <div className="flex items-center justify-center gap-5 pt-2">
                <button
                  onClick={() => setIsShuffle(!isShuffle)}
                  className={`p-2 rounded-lg transition-colors ${
                    isShuffle ? 'text-violet-400 bg-violet-500/20' : 'text-neutral-500 hover:text-white'
                  }`}
                  title="Aleatório"
                >
                  <Shuffle size={17} />
                </button>

                <button
                  onClick={goPrev}
                  className="p-3 text-neutral-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                  title="Música anterior"
                >
                  <SkipBack size={22} />
                </button>

                <button
                  onClick={handlePlayPause}
                  className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-500 text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-xl shadow-violet-600/30"
                >
                  {isPlaying ? <Pause size={24} /> : <Play size={24} className="ml-1" />}
                </button>

                <button
                  onClick={stopPlayback}
                  className="p-3 text-neutral-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                  title="Parar"
                >
                  <Square size={20} />
                </button>

                <button
                  onClick={goNext}
                  className="p-3 text-neutral-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                  title="Próxima música"
                >
                  <SkipForward size={22} />
                </button>

                <button
                  onClick={() => setIsRepeat(!isRepeat)}
                  className={`p-2 rounded-lg transition-colors ${
                    isRepeat ? 'text-violet-400 bg-violet-500/20' : 'text-neutral-500 hover:text-white'
                  }`}
                  title="Repetir"
                >
                  <Repeat size={17} />
                </button>
              </div>

              {/* Volume Master */}
              <div className="flex items-center justify-center gap-3 pt-2">
                <Volume2 size={16} className="text-neutral-500" />
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={masterVolume}
                  onChange={(e) => setMasterVolume(Number(e.target.value))}
                  className="w-32 accent-violet-500 cursor-pointer"
                />
                <span className="text-xs text-neutral-500 font-mono w-10 text-left">
                  {Math.round(masterVolume * 100)}%
                </span>
              </div>
            </div>
          ) : (
            <div className="text-neutral-500 text-sm">Nenhuma música no projeto</div>
          )}
        </div>
      </div>
    </div>
  );
}

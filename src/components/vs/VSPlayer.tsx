import React, { useState, useEffect, useRef, useCallback } from 'react';
import { VSProject, VSTrackItem } from '../../types/daw';
import {
  Play, Pause, SkipForward, SkipBack, Square, Volume2,
  Music, ChevronLeft, Shuffle, Repeat, Settings, Layers,
  Layout, ChevronDown, ChevronUp, Zap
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
  const [currentTime, setCurrentTime] = useState(0);       // time within current track
  const [masterVolume, setMasterVolume] = useState(1);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  // Collapsed/expanded groups: key = track id, value = expanded
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const gainRef = useRef<GainNode | null>(null);
  const ctx = audioEngine.getContext();

  const currentTrack = project.tracks[currentTrackIdx];

  // Build cumulative start times for sequential timeline
  const cumulativeStarts = project.tracks.reduce<number[]>((acc, t, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + (project.tracks[i - 1].duration || 0));
    return acc;
  }, []);
  const totalDuration = project.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  // Global position = cumulative start of current track + currentTime
  const globalTime = (cumulativeStarts[currentTrackIdx] ?? 0) + currentTime;

  const stopPlayback = useCallback(() => {
    sourcesRef.current.forEach((source) => {
      try { source.stop(); source.disconnect(); } catch {}
    });
    sourcesRef.current = [];
    cancelAnimationFrame(animRef.current);
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const playTrack = useCallback((idx: number, startAt = 0) => {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // Stop existing sources
    sourcesRef.current.forEach((source) => {
      try { source.stop(); source.disconnect(); } catch {}
    });
    sourcesRef.current = [];
    cancelAnimationFrame(animRef.current);

    const track = project.tracks[idx];
    if (!track) return;

    const masterGain = ctx.createGain();
    masterGain.gain.value = masterVolume;
    masterGain.connect(ctx.destination);
    gainRef.current = masterGain;

    const sources: AudioBufferSourceNode[] = [];
    let longestDuration = track.duration || 0;

    if (track.isMultitrack && track.stems && track.stems.length > 0) {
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

    sourcesRef.current = sources;
    startTimeRef.current = ctx.currentTime - startAt;
    setCurrentTrackIdx(idx);
    setIsPlaying(true);

    const tick = () => {
      const elapsed = ctx.currentTime - startTimeRef.current;
      const clamped = Math.min(elapsed, longestDuration || elapsed);
      setCurrentTime(clamped);
      // Auto-advance to next track when finished
      if (elapsed >= longestDuration && longestDuration > 0) {
        cancelAnimationFrame(animRef.current);
        if (isRepeat) {
          playTrack(idx, 0);
        } else {
          const next = isShuffle
            ? Math.floor(Math.random() * project.tracks.length)
            : idx + 1 < project.tracks.length ? idx + 1 : -1;
          if (next >= 0) {
            setCurrentTrackIdx(next);
            playTrack(next, 0);
          } else {
            setIsPlaying(false);
            setCurrentTime(0);
          }
        }
        return;
      }
      animRef.current = requestAnimationFrame(tick);
    };
    animRef.current = requestAnimationFrame(tick);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.tracks, masterVolume, isRepeat, isShuffle]);

  const goNext = useCallback(() => {
    const next = isShuffle
      ? Math.floor(Math.random() * project.tracks.length)
      : (currentTrackIdx + 1) % project.tracks.length;
    if (isPlaying) {
      playTrack(next, 0);
    } else {
      setCurrentTrackIdx(next);
      setCurrentTime(0);
    }
  }, [currentTrackIdx, isShuffle, isPlaying, project.tracks.length, playTrack]);

  const goPrev = useCallback(() => {
    // If more than 3s in, restart current track; else go to previous
    if (currentTime > 3) {
      if (isPlaying) playTrack(currentTrackIdx, 0);
      else setCurrentTime(0);
      return;
    }
    const prev = currentTrackIdx === 0 ? project.tracks.length - 1 : currentTrackIdx - 1;
    if (isPlaying) {
      playTrack(prev, 0);
    } else {
      setCurrentTrackIdx(prev);
      setCurrentTime(0);
    }
  }, [currentTime, currentTrackIdx, isPlaying, project.tracks.length, playTrack]);

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
    } else {
      playTrack(currentTrackIdx, currentTime);
    }
  }, [isPlaying, stopPlayback, playTrack, currentTrackIdx, currentTime]);

  // Seek within the global sequential timeline
  const handleSeekGlobal = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - bar.left) / bar.width));
    const newGlobalTime = ratio * totalDuration;

    // Find which track this falls into
    let targetIdx = 0;
    let localTime = newGlobalTime;
    for (let i = 0; i < project.tracks.length; i++) {
      const dur = project.tracks[i].duration || 0;
      if (newGlobalTime >= cumulativeStarts[i] && (i === project.tracks.length - 1 || newGlobalTime < cumulativeStarts[i + 1])) {
        targetIdx = i;
        localTime = newGlobalTime - cumulativeStarts[i];
        break;
      }
    }

    if (isPlaying) {
      playTrack(targetIdx, localTime);
    } else {
      setCurrentTrackIdx(targetIdx);
      setCurrentTime(localTime);
    }
  };

  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = masterVolume;
  }, [masterVolume]);

  useEffect(() => {
    return () => { stopPlayback(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const globalProgress = totalDuration > 0 ? globalTime / totalDuration : 0;

  return (
    <div className="dashboard-bg min-h-screen w-full flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-neutral-950/80 backdrop-blur-md flex-shrink-0">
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
              <span>Abrir no Formato DAW</span>
            </button>
          )}
          <button
            onClick={() => { stopPlayback(); onEditProject(project); }}
            className="text-xs px-3 py-2 rounded-xl border border-white/20 text-neutral-300 hover:bg-white/10 transition-colors flex items-center gap-1.5"
          >
            <Settings size={13} /> Editar Projeto
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Left: Setlist with collapsible groups */}
        <div className="w-72 border-r border-white/10 overflow-y-auto bg-neutral-950/40 flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <p className="text-xs text-neutral-400 font-bold uppercase tracking-wider">
              Setlist ({project.tracks.length})
            </p>
            <span className="text-[10px] text-violet-400 font-mono">
              {formatTime(totalDuration)} total
            </span>
          </div>

          <div className="p-2 space-y-1">
            {project.tracks.map((t, i) => {
              const isActive = i === currentTrackIdx;
              const isExpanded = expandedGroups[t.id] !== false; // default expanded
              const cumulStart = cumulativeStarts[i] ?? 0;
              // Progress within this track for the timeline bar
              const trackProgress = isActive
                ? Math.min(1, currentTime / (t.duration || 1))
                : i < currentTrackIdx ? 1 : 0;

              return (
                <div key={t.id} className="rounded-xl overflow-hidden">
                  {/* Track header button */}
                  <button
                    onClick={() => {
                      if (isPlaying) {
                        playTrack(i, 0);
                      } else {
                        setCurrentTrackIdx(i);
                        setCurrentTime(0);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-all ${
                      isActive
                        ? 'bg-violet-600/25 border border-violet-500/40 text-white'
                        : 'hover:bg-white/5 text-neutral-400 border border-transparent'
                    }`}
                  >
                    {/* Number / playing indicator */}
                    {isActive && isPlaying ? (
                      <div className="flex items-end gap-0.5 w-4 h-4 shrink-0">
                        {[0, 1, 2].map((b) => (
                          <div
                            key={b}
                            className="w-1 bg-violet-400 rounded-full animate-bounce"
                            style={{ height: '100%', animationDelay: `${b * 120}ms`, animationDuration: '600ms' }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs font-mono text-neutral-500 w-4 text-center shrink-0">{i + 1}</span>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate text-white leading-tight">{t.name}</p>
                      <div className="flex items-center gap-1.5 text-[10px] text-neutral-500 mt-0.5">
                        {t.isMultitrack ? (
                          <span className="text-violet-400">{t.stems?.length || 0} stems</span>
                        ) : (
                          <span>Estéreo</span>
                        )}
                        <span>•</span>
                        <span className="font-mono">{formatTime(t.duration || 0)}</span>
                        {t.bpm && <><span>•</span><span className="text-amber-400 flex items-center gap-0.5"><Zap size={9} />{t.bpm}</span></>}
                      </div>
                      {/* Mini track progress bar */}
                      <div className="mt-1.5 h-0.5 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-500 transition-all duration-100"
                          style={{ width: `${trackProgress * 100}%` }}
                        />
                      </div>
                    </div>

                    {/* Expand/collapse stems toggle */}
                    {t.isMultitrack && t.stems && t.stems.length > 0 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedGroups((prev) => ({ ...prev, [t.id]: !isExpanded }));
                        }}
                        className="p-1 text-neutral-500 hover:text-violet-300 transition-colors shrink-0"
                        title={isExpanded ? 'Recolher stems' : 'Ver stems'}
                      >
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    )}
                  </button>

                  {/* Stems accordion (collapsible) */}
                  {t.isMultitrack && t.stems && t.stems.length > 0 && isExpanded && (
                    <div className="bg-neutral-950/60 border-t border-white/5 px-3 py-2 space-y-1.5">
                      {t.stems.map((stem) => {
                        const cfg = STEM_TYPE_CONFIG[stem.type || 'other'];
                        return (
                          <div key={stem.id} className="flex items-center gap-2 text-xs text-neutral-400">
                            <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cfg.color }} />
                            <span className="truncate flex-1">{stem.name}</span>
                            <span className="text-neutral-600 font-mono text-[10px]">{formatTime(stem.duration || 0)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Center: Player controls + sequential timeline */}
        <div className="flex-1 flex flex-col items-center justify-center p-6 overflow-y-auto">
          {currentTrack ? (
            <div className="w-full max-w-2xl space-y-6">
              {/* Current track info */}
              <div className="text-center space-y-2">
                <div className="relative mx-auto w-28 h-28 rounded-full bg-gradient-to-tr from-violet-600/30 to-purple-800/40 border border-violet-500/40 flex items-center justify-center shadow-2xl shadow-violet-600/20">
                  {currentTrack.isMultitrack ? (
                    <Layers className={`w-12 h-12 text-violet-400 ${isPlaying ? 'animate-pulse' : ''}`} />
                  ) : (
                    <Music className={`w-12 h-12 text-violet-400 ${isPlaying ? 'animate-pulse' : ''}`} />
                  )}
                  <div className="absolute inset-0 rounded-full border border-violet-500/10 animate-ping opacity-20 pointer-events-none" />
                </div>
                <h2 className="text-xl font-extrabold text-white tracking-tight">{currentTrack.name}</h2>
                <div className="flex items-center justify-center gap-2 flex-wrap text-sm text-neutral-400">
                  {currentTrack.isMultitrack ? (
                    <span className="bg-violet-500/20 text-violet-300 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-violet-500/30">
                      Multitrack · {currentTrack.stems?.length || 0} pistas
                    </span>
                  ) : (
                    <span className="bg-neutral-800 text-neutral-400 px-2.5 py-0.5 rounded-full text-xs">Playback Estéreo</span>
                  )}
                  {currentTrack.bpm && (
                    <span className="flex items-center gap-1 text-amber-400 text-xs">
                      <Zap size={11} /> {currentTrack.bpm} BPM
                    </span>
                  )}
                  {currentTrack.key && <span>• Tom: {currentTrack.key}</span>}
                </div>
              </div>

              {/* ─── Sequential Timeline (all tracks) ─── */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-neutral-500 font-mono px-0.5">
                  <span>{formatTime(globalTime)}</span>
                  <span>{formatTime(totalDuration)}</span>
                </div>

                {/* Global seekbar */}
                <div
                  onClick={handleSeekGlobal}
                  className="h-3 bg-white/10 rounded-full overflow-hidden cursor-pointer relative group"
                  title="Clique para navegar no setlist"
                >
                  {/* Per-track colored segments */}
                  <div className="absolute inset-0 flex">
                    {project.tracks.map((t, i) => {
                      const segWidth = totalDuration > 0 ? ((t.duration || 0) / totalDuration) * 100 : 0;
                      return (
                        <div
                          key={t.id}
                          className="h-full relative"
                          style={{ width: `${segWidth}%` }}
                        >
                          <div
                            className={`h-full transition-all duration-100 ${
                              i < currentTrackIdx
                                ? 'bg-violet-600/70'
                                : i === currentTrackIdx
                                ? 'bg-gradient-to-r from-violet-500 to-indigo-500'
                                : 'bg-transparent'
                            }`}
                            style={
                              i === currentTrackIdx
                                ? { width: `${(currentTime / (t.duration || 1)) * 100}%` }
                                : {}
                            }
                          />
                          {/* Separator */}
                          {i < project.tracks.length - 1 && (
                            <div className="absolute right-0 top-0 bottom-0 w-px bg-white/20" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Playhead marker */}
                  {totalDuration > 0 && (
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_4px_rgba(255,255,255,0.8)] pointer-events-none"
                      style={{ left: `${globalProgress * 100}%` }}
                    />
                  )}
                </div>

                {/* Track segment labels */}
                <div className="flex text-[9px] text-neutral-600 font-mono" style={{ position: 'relative' }}>
                  {project.tracks.map((t, i) => {
                    const segWidth = totalDuration > 0 ? ((t.duration || 0) / totalDuration) * 100 : 0;
                    return (
                      <div
                        key={t.id}
                        className={`overflow-hidden truncate text-center transition-colors ${
                          i === currentTrackIdx ? 'text-violet-400' : ''
                        }`}
                        style={{ width: `${segWidth}%` }}
                        title={t.name}
                      >
                        {i + 1}
                      </div>
                    );
                  })}
                </div>

                {/* Current track time */}
                <div className="flex justify-between text-[10px] text-neutral-600 font-mono px-0.5">
                  <span>Faixa #{currentTrackIdx + 1}: {formatTime(currentTime)}</span>
                  <span>{formatTime(currentTrack.duration || 0)}</span>
                </div>
              </div>

              {/* Playback Controls */}
              <div className="flex items-center justify-center gap-5">
                <button
                  onClick={() => setIsShuffle(!isShuffle)}
                  className={`p-2 rounded-lg transition-colors ${isShuffle ? 'text-violet-400 bg-violet-500/20' : 'text-neutral-500 hover:text-white'}`}
                  title="Aleatório"
                >
                  <Shuffle size={17} />
                </button>

                <button
                  onClick={goPrev}
                  className="p-3 text-neutral-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                  title="Anterior"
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
                  title="Próxima"
                >
                  <SkipForward size={22} />
                </button>

                <button
                  onClick={() => setIsRepeat(!isRepeat)}
                  className={`p-2 rounded-lg transition-colors ${isRepeat ? 'text-violet-400 bg-violet-500/20' : 'text-neutral-500 hover:text-white'}`}
                  title="Repetir"
                >
                  <Repeat size={17} />
                </button>
              </div>

              {/* Volume */}
              <div className="flex items-center justify-center gap-3">
                <Volume2 size={15} className="text-neutral-500" />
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

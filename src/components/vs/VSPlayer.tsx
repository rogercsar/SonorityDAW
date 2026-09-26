import React, { useState, useEffect, useRef, useCallback } from 'react';
import { VSProject, VSSubTrack } from '../../types/daw';
import {
  Play, Pause, SkipForward, SkipBack, Square, Volume2,
  Music, ChevronLeft, Shuffle, Repeat, Settings, Layers,
  Layout, ChevronDown, ChevronUp, Zap, VolumeX
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';
import { getVSBufferCache, STEM_TYPE_CONFIG } from '../../services/vsProjectService';

interface VSPlayerProps {
  project: VSProject;
  onBack: () => void;
  onEditProject: (p: VSProject) => void;
  onOpenInDAW?: (p: VSProject) => void;
}

interface StemControlState {
  volume: number;
  isMuted: boolean;
  pan: number;
}

export function VSPlayer({ project, onBack, onEditProject, onOpenInDAW }: VSPlayerProps) {
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [masterVolume, setMasterVolume] = useState(1);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Dynamic overrides for stems
  const [stemStates, setStemStates] = useState<Record<string, StemControlState>>({});

  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const gainRef = useRef<GainNode | null>(null);
  const stemGainsRef = useRef<Record<string, GainNode>>({});
  const ctx = audioEngine.getContext();

  const currentTrack = project.tracks[currentTrackIdx];

  // Initialize stem states from track stems
  useEffect(() => {
    if (currentTrack?.stems) {
      setStemStates((prev) => {
        const next = { ...prev };
        currentTrack.stems?.forEach((s) => {
          if (!next[s.id]) {
            next[s.id] = {
              volume: s.volume ?? 1,
              isMuted: s.isMuted ?? false,
              pan: s.pan ?? (s.type === 'click' ? -1 : 0),
            };
          }
        });
        return next;
      });
    }
  }, [currentTrack]);

  // Build cumulative start times for sequential timeline
  const cumulativeStarts = project.tracks.reduce<number[]>((acc, t, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + (project.tracks[i - 1].duration || 0));
    return acc;
  }, []);
  const totalDuration = project.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const globalTime = (cumulativeStarts[currentTrackIdx] ?? 0) + currentTime;

  const stopPlayback = useCallback(() => {
    sourcesRef.current.forEach((source) => {
      try { source.stop(); source.disconnect(); } catch {}
    });
    sourcesRef.current = [];
    stemGainsRef.current = {};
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
    stemGainsRef.current = {};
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

        const currentStemState = stemStates[stem.id] || {
          volume: stem.volume ?? 1,
          isMuted: stem.isMuted ?? false,
          pan: stem.pan ?? (stem.type === 'click' ? -1 : 0),
        };

        const stemGain = ctx.createGain();
        stemGain.gain.value = currentStemState.isMuted ? 0 : currentStemState.volume;
        stemGainsRef.current[stem.id] = stemGain;

        const stemPan = ctx.createStereoPanner();
        stemPan.pan.value = currentStemState.pan;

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
  }, [project.tracks, masterVolume, isRepeat, isShuffle, ctx, stemStates]);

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

  const handleSeekGlobal = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - bar.left) / bar.width));
    const newGlobalTime = ratio * totalDuration;

    let targetIdx = 0;
    let localTime = newGlobalTime;
    for (let i = 0; i < project.tracks.length; i++) {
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

  // Real-time Stem Volume / Mute handlers
  const handleStemVolumeChange = (stemId: string, val: number) => {
    setStemStates((prev) => {
      const current = prev[stemId] || { volume: 1, isMuted: false, pan: 0 };
      const next = { ...prev, [stemId]: { ...current, volume: val } };
      if (stemGainsRef.current[stemId] && !current.isMuted) {
        stemGainsRef.current[stemId].gain.value = val;
      }
      return next;
    });
  };

  const handleStemMuteToggle = (stemId: string) => {
    setStemStates((prev) => {
      const current = prev[stemId] || { volume: 1, isMuted: false, pan: 0 };
      const nextMuted = !current.isMuted;
      const next = { ...prev, [stemId]: { ...current, isMuted: nextMuted } };
      if (stemGainsRef.current[stemId]) {
        stemGainsRef.current[stemId].gain.value = nextMuted ? 0 : current.volume;
      }
      return next;
    });
  };

  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = masterVolume;
  }, [masterVolume]);

  useEffect(() => {
    return () => { stopPlayback(); };
  }, [stopPlayback]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const globalProgress = totalDuration > 0 ? globalTime / totalDuration : 0;

  return (
    <div className="bg-zinc-950 min-h-screen w-full flex flex-col text-zinc-100 select-none">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3 border-b border-zinc-900 bg-zinc-950/80 backdrop-blur-md flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => { stopPlayback(); onBack(); }}
            className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} /> Projetos VS
          </button>
          <div className="h-4 w-px bg-zinc-800" />
          <h1 className="text-zinc-200 font-semibold text-xs truncate max-w-xs">{project.name}</h1>
        </div>

        <div className="flex items-center gap-2.5">
          {onOpenInDAW && (
            <button
              type="button"
              onClick={() => { stopPlayback(); onOpenInDAW(project); }}
              className="flex items-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg font-medium transition-all shadow-sm cursor-pointer"
            >
              <Layout size={14} />
              <span>Abrir na DAW</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => { stopPlayback(); onEditProject(project); }}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Settings size={13} />
            <span>Editar Projeto</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Left: Setlist with collapsible groups */}
        <div className="w-72 border-r border-zinc-900 overflow-y-auto bg-zinc-950/40 flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-900/60">
            <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider font-semibold">
              Setlist ({project.tracks.length})
            </p>
            <span className="text-[10px] text-zinc-400 font-mono">
              {formatTime(totalDuration)} total
            </span>
          </div>

          <div className="p-2 space-y-1">
            {project.tracks.map((t, i) => {
              const isActive = i === currentTrackIdx;
              const isExpanded = expandedGroups[t.id] !== false;
              const trackProgress = isActive
                ? Math.min(1, currentTime / (t.duration || 1))
                : i < currentTrackIdx ? 1 : 0;

              return (
                <div key={t.id} className="rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPlaying) {
                        playTrack(i, 0);
                      } else {
                        setCurrentTrackIdx(i);
                        setCurrentTime(0);
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-zinc-900 border border-zinc-800 text-zinc-100'
                        : 'hover:bg-zinc-900/40 text-zinc-400 border border-transparent'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <div className="flex items-end gap-0.5 w-3.5 h-3.5 shrink-0">
                        {[0, 1, 2].map((b) => (
                          <div
                            key={b}
                            className="w-1 bg-indigo-400 rounded-full animate-bounce"
                            style={{ height: '100%', animationDelay: `${b * 120}ms`, animationDuration: '600ms' }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs font-mono text-zinc-500 w-3.5 text-center shrink-0">{i + 1}</span>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate text-zinc-200 leading-tight">{t.name}</p>
                      <div className="flex items-center gap-1.5 text-[9px] font-mono text-zinc-500 mt-0.5">
                        {t.isMultitrack ? (
                          <span>{t.stems?.length || 0} stems</span>
                        ) : (
                          <span>Estéreo</span>
                        )}
                        <span>•</span>
                        <span>{formatTime(t.duration || 0)}</span>
                        {t.bpm && <><span>•</span><span className="text-zinc-400 flex items-center gap-0.5"><Zap size={9} />{t.bpm}</span></>}
                      </div>
                      <div className="mt-1 h-0.5 bg-zinc-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 transition-all duration-100"
                          style={{ width: `${trackProgress * 100}%` }}
                        />
                      </div>
                    </div>

                    {t.isMultitrack && t.stems && t.stems.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedGroups((prev) => ({ ...prev, [t.id]: !isExpanded }));
                        }}
                        className="p-1 text-zinc-500 hover:text-zinc-200 transition-colors shrink-0 cursor-pointer"
                        title={isExpanded ? 'Recolher stems' : 'Ver stems'}
                      >
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    )}
                  </button>

                  {t.isMultitrack && t.stems && t.stems.length > 0 && isExpanded && (
                    <div className="bg-zinc-950/60 border-t border-zinc-900/60 px-3 py-1.5 space-y-1">
                      {t.stems.map((stem) => {
                        const cfg = STEM_TYPE_CONFIG[stem.type || 'other'];
                        return (
                          <div key={stem.id} className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                            <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cfg.color }} />
                            <span className="truncate flex-1 text-zinc-400">{stem.name}</span>
                            <span>{formatTime(stem.duration || 0)}</span>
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

        {/* Center: Player controls + sequential timeline + Stems rack */}
        <div className="flex-1 flex flex-col items-center justify-between p-6 overflow-y-auto">
          {currentTrack ? (
            <div className="w-full max-w-2xl space-y-6 flex flex-col items-center my-auto">
              {/* Current track info */}
              <div className="text-center space-y-2">
                <div className="mx-auto w-20 h-20 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-center shadow-lg">
                  {currentTrack.isMultitrack ? (
                    <Layers className="w-8 h-8 text-zinc-400" />
                  ) : (
                    <Music className="w-8 h-8 text-zinc-400" />
                  )}
                </div>
                <h2 className="text-base font-semibold text-zinc-100 tracking-tight">{currentTrack.name}</h2>
                <div className="flex items-center justify-center gap-2 flex-wrap text-xs text-zinc-500 font-mono">
                  {currentTrack.isMultitrack ? (
                    <span className="bg-zinc-900 text-zinc-300 px-2 py-0.5 rounded border border-zinc-800 text-[10px]">
                      Multitrack · {currentTrack.stems?.length || 0} pistas
                    </span>
                  ) : (
                    <span className="bg-zinc-900 text-zinc-400 px-2 py-0.5 rounded text-[10px]">Playback Estéreo</span>
                  )}
                  {currentTrack.bpm && (
                    <span className="flex items-center gap-1 text-zinc-400">
                      <Zap size={11} /> {currentTrack.bpm} BPM
                    </span>
                  )}
                  {currentTrack.key && <span>• Tom: {currentTrack.key}</span>}
                </div>
              </div>

              {/* ─── Sequential Timeline ─── */}
              <div className="w-full space-y-1.5">
                <div className="flex justify-between text-[10px] text-zinc-500 font-mono px-0.5">
                  <span>{formatTime(globalTime)}</span>
                  <span>{formatTime(totalDuration)}</span>
                </div>

                {/* Global seekbar */}
                <div
                  onClick={handleSeekGlobal}
                  className="h-2.5 bg-zinc-900 rounded-full overflow-hidden cursor-pointer relative group border border-zinc-850"
                  title="Clique para navegar no setlist"
                >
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
                                ? 'bg-indigo-600/70'
                                : i === currentTrackIdx
                                ? 'bg-indigo-500'
                                : 'bg-transparent'
                            }`}
                            style={
                              i === currentTrackIdx
                                ? { width: `${(currentTime / (t.duration || 1)) * 100}%` }
                                : {}
                            }
                          />
                          {i < project.tracks.length - 1 && (
                            <div className="absolute right-0 top-0 bottom-0 w-px bg-zinc-800" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {totalDuration > 0 && (
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_4px_rgba(255,255,255,0.8)] pointer-events-none"
                      style={{ left: `${globalProgress * 100}%` }}
                    />
                  )}
                </div>

                <div className="flex justify-between text-[10px] text-zinc-500 font-mono px-0.5">
                  <span>Faixa #{currentTrackIdx + 1}: {formatTime(currentTime)}</span>
                  <span>{formatTime(currentTrack.duration || 0)}</span>
                </div>
              </div>

              {/* Playback Controls */}
              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setIsShuffle(!isShuffle)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${isShuffle ? 'text-indigo-400 bg-zinc-900' : 'text-zinc-500 hover:text-zinc-300'}`}
                  title="Aleatório"
                >
                  <Shuffle size={15} />
                </button>

                <button
                  type="button"
                  onClick={goPrev}
                  className="p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 rounded-xl transition-colors cursor-pointer"
                  title="Anterior"
                >
                  <SkipBack size={18} />
                </button>

                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-500 transition-all shadow-md shadow-indigo-600/10 cursor-pointer"
                >
                  {isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
                </button>

                <button
                  type="button"
                  onClick={stopPlayback}
                  className="p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 rounded-xl transition-colors cursor-pointer"
                  title="Parar"
                >
                  <Square size={17} />
                </button>

                <button
                  type="button"
                  onClick={goNext}
                  className="p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 rounded-xl transition-colors cursor-pointer"
                  title="Próxima"
                >
                  <SkipForward size={18} />
                </button>

                <button
                  type="button"
                  onClick={() => setIsRepeat(!isRepeat)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${isRepeat ? 'text-indigo-400 bg-zinc-900' : 'text-zinc-500 hover:text-zinc-300'}`}
                  title="Repetir"
                >
                  <Repeat size={15} />
                </button>
              </div>

              {/* Master Volume */}
              <div className="flex items-center justify-center gap-2.5">
                <Volume2 size={14} className="text-zinc-500" />
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={masterVolume}
                  onChange={(e) => setMasterVolume(Number(e.target.value))}
                  className="w-28 accent-indigo-500 cursor-pointer h-1.5 bg-zinc-900 rounded-lg"
                />
                <span className="text-[10px] text-zinc-500 font-mono w-8 text-left">
                  {Math.round(masterVolume * 100)}%
                </span>
              </div>

              {/* ─── Rack Inferior de Faders Individuais de Stems ─── */}
              {currentTrack.isMultitrack && currentTrack.stems && currentTrack.stems.length > 0 && (
                <div className="w-full pt-4 border-t border-zinc-900">
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 font-semibold">
                      Console de Stems ({currentTrack.stems.length} canais)
                    </span>
                    <span className="text-[9px] font-mono text-zinc-600">
                      Mixagem Individual em Tempo Real
                    </span>
                  </div>

                  <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1 w-full justify-start sm:justify-center">
                    {currentTrack.stems.map((stem: VSSubTrack) => {
                      const cfg = STEM_TYPE_CONFIG[stem.type || 'other'];
                      const state = stemStates[stem.id] || {
                        volume: stem.volume ?? 1,
                        isMuted: stem.isMuted ?? false,
                        pan: stem.pan ?? 0,
                      };

                      return (
                        <div
                          key={stem.id}
                          className="flex flex-col items-center bg-zinc-900/40 border border-zinc-900 rounded-xl p-2.5 w-24 flex-shrink-0 gap-2 select-none"
                        >
                          {/* Top: Color indicator & name */}
                          <div className="flex items-center gap-1.5 w-full justify-center">
                            <div
                              className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                              style={{ backgroundColor: cfg.color }}
                            />
                            <span className="text-[10px] font-semibold text-zinc-300 truncate text-center">
                              {stem.name}
                            </span>
                          </div>

                          {/* Volume Slider Vertical / Fader */}
                          <div className="flex flex-col items-center gap-1 h-24 justify-center">
                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.05}
                              value={state.volume}
                              disabled={state.isMuted}
                              onChange={(e) => handleStemVolumeChange(stem.id, Number(e.target.value))}
                              className="w-20 h-1 accent-indigo-500 cursor-pointer -rotate-90 origin-center my-8"
                            />
                          </div>

                          {/* Value display */}
                          <span className="text-[9px] font-mono text-zinc-400">
                            {state.isMuted ? 'MUTE' : `${Math.round(state.volume * 100)}%`}
                          </span>

                          {/* Botão MUTE estilo Console com LED Físico */}
                          <button
                            type="button"
                            onClick={() => handleStemMuteToggle(stem.id)}
                            className={`w-full py-1 px-1.5 rounded-lg text-[9px] font-mono uppercase font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                              state.isMuted
                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-[0_0_6px_rgba(244,63,94,0.3)]'
                                : 'bg-zinc-900/60 text-zinc-500 border border-zinc-850 hover:text-zinc-300'
                            }`}
                            title={state.isMuted ? 'Desmutar canal' : 'Mutar canal'}
                          >
                            <div
                              className={`w-1.5 h-1.5 rounded-full ${
                                state.isMuted ? 'bg-rose-500' : 'bg-zinc-600'
                              }`}
                            />
                            <span>MUTE</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-zinc-500 text-xs font-mono my-auto">Nenhuma música no projeto</div>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { VSProject, VSSubTrack, VideoTrackData } from '../../types/daw';
import {
  Play, Pause, SkipForward, SkipBack, Square, Volume2,
  Music, ChevronLeft, Shuffle, Repeat, Settings, Layers,
  Layout, ChevronDown, ChevronUp, Zap, VolumeX, Film, Plus, Eye, EyeOff
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';
import { loadAudioFromStorage } from '../../services/projectService';
import { getVSBufferCache, setVSBufferCache, saveVSProject, STEM_TYPE_CONFIG } from '../../services/vsProjectService';
import { videoSyncEngine } from '../../services/videoSyncEngine';
import { VideoSyncMonitor } from '../daw/VideoSyncMonitor';
import { ImportVideoModal } from '../daw/ImportVideoModal';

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

  // Video Sync State
  const [videoTrack, setVideoTrack] = useState<VideoTrackData | undefined>(project.videoTrack);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);

  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const gainRef = useRef<GainNode | null>(null);
  const stemGainsRef = useRef<Record<string, GainNode>>({});
  const stemAnalysersRef = useRef<Record<string, AnalyserNode>>({});
  // Lazy AudioContext accessor — only resolved inside user gestures/effects, not at render time
  const ctx = { get current() { return audioEngine.getContext(); } };

  // Sincroniza configuração de vídeo com o motor de vídeo
  useEffect(() => {
    videoSyncEngine.setVideoTrack(videoTrack || null);
  }, [videoTrack]);

  // ── High-Performance 60fps VU Meter Loop para o Console de Stems ──
  useEffect(() => {
    let animId: number;
    const decayMap = new Map<string, number>();
    const dataArray = new Uint8Array(128);

    const updateVUMeters = () => {
      const canvases = document.querySelectorAll<HTMLCanvasElement>('canvas[data-vs-stem-meter]');
      canvases.forEach((canvas) => {
        const stemId = canvas.getAttribute('data-vs-stem-meter');
        if (!stemId) return;
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) return;

        let rawPeak = 0;
        const analyser = stemAnalysersRef.current[stemId];
        if (analyser && isPlaying) {
          analyser.getByteTimeDomainData(dataArray);
          for (let i = 0; i < dataArray.length; i++) {
            const v = Math.abs(dataArray[i] - 128) / 128;
            if (v > rawPeak) rawPeak = v;
          }
        }

        const prev = decayMap.get(stemId) || 0;
        const current = rawPeak > 0 ? Math.max(rawPeak, prev * 0.85) : prev * 0.85;
        decayMap.set(stemId, current);

        const w = canvas.width;
        const h = canvas.height;
        ctx2d.clearRect(0, 0, w, h);
        ctx2d.fillStyle = 'rgba(15, 15, 18, 0.85)';
        ctx2d.fillRect(0, 0, w, h);

        if (current > 0.005) {
          const barH = current * h;
          const yTop = h - barH;
          const grad = ctx2d.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, '#ef4444');    // Vermelho (> -3dB)
          grad.addColorStop(0.15, '#f59e0b'); // Laranja (-12dB a -3dB)
          grad.addColorStop(0.40, '#10b981'); // Verde (< -12dB)
          grad.addColorStop(1.0, '#10b981');
          ctx2d.fillStyle = grad;
          ctx2d.fillRect(0, yTop, w, barH);
        }
      });

      animId = requestAnimationFrame(updateVUMeters);
    };

    animId = requestAnimationFrame(updateVUMeters);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying]);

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

  // Carrega e decodifica AudioBuffers caso estejam referenciados por URL e não em memória
  useEffect(() => {
    if (!currentTrack) return;
    const recoverBuffers = async () => {
      if (currentTrack.isMultitrack && currentTrack.stems) {
        for (const stem of currentTrack.stems) {
          if (!stem.audioBuffer && !getVSBufferCache(stem.id) && stem.audioUrl) {
            try {
              const blob = await loadAudioFromStorage(stem.audioUrl);
              if (blob) {
                const arrayBuf = await blob.arrayBuffer();
                const decoded = await ctx.current.decodeAudioData(arrayBuf);
                setVSBufferCache(stem.id, decoded);
                stem.audioBuffer = decoded;
              }
            } catch (err) {
              console.warn(`[VSPlayer] Falha ao recuperar áudio de "${stem.name}":`, err);
            }
          }
        }
      } else if (!currentTrack.audioBuffer && !getVSBufferCache(currentTrack.id) && currentTrack.audioUrl) {
        try {
          const blob = await loadAudioFromStorage(currentTrack.audioUrl);
          if (blob) {
            const arrayBuf = await blob.arrayBuffer();
            const decoded = await ctx.current.decodeAudioData(arrayBuf);
            setVSBufferCache(currentTrack.id, decoded);
            currentTrack.audioBuffer = decoded;
          }
        } catch (err) {
          console.warn(`[VSPlayer] Falha ao recuperar áudio de "${currentTrack.name}":`, err);
        }
      }
    };
    recoverBuffers();
  }, [currentTrack]);

  // Precarregamento preventivo em segundo plano de todas as músicas do projeto
  useEffect(() => {
    project.tracks.forEach(async (t) => {
      if (t.isMultitrack && t.stems) {
        for (const s of t.stems) {
          if (!s.audioBuffer && !getVSBufferCache(s.id) && s.audioUrl) {
            try {
              const b = await loadAudioFromStorage(s.audioUrl);
              if (b) {
                const dec = await ctx.current.decodeAudioData(await b.arrayBuffer());
                setVSBufferCache(s.id, dec);
                s.audioBuffer = dec;
              }
            } catch {}
          }
        }
      } else if (!t.audioBuffer && !getVSBufferCache(t.id) && t.audioUrl) {
        try {
          const b = await loadAudioFromStorage(t.audioUrl);
          if (b) {
            const dec = await ctx.current.decodeAudioData(await b.arrayBuffer());
            setVSBufferCache(t.id, dec);
            t.audioBuffer = dec;
          }
        } catch {}
      }
    });
  }, [project.tracks]);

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
    stemAnalysersRef.current = {};
    cancelAnimationFrame(animRef.current);
    setIsPlaying(false);
    setCurrentTime(0);
    videoSyncEngine.onDAWStop();
  }, []);

  const playTrack = useCallback(async (idx: number, startAt = 0) => {
    if (ctx.current.state === 'suspended') {
      await ctx.current.resume().catch(() => {});
    }

    // Stop existing sources
    sourcesRef.current.forEach((source) => {
      try { source.stop(); source.disconnect(); } catch {}
    });
    sourcesRef.current = [];
    stemGainsRef.current = {};
    stemAnalysersRef.current = {};
    cancelAnimationFrame(animRef.current);

    const track = project.tracks[idx];
    if (!track) return;

    // Recupera e decodifica preventivamente qualquer áudio que ainda não esteja em memória
    if (track.isMultitrack && track.stems && track.stems.length > 0) {
      await Promise.all(
        track.stems.map(async (stem) => {
          if (!stem.audioBuffer && !getVSBufferCache(stem.id) && stem.audioUrl) {
            try {
              const blob = await loadAudioFromStorage(stem.audioUrl);
              if (blob) {
                const dec = await ctx.current.decodeAudioData(await blob.arrayBuffer());
                setVSBufferCache(stem.id, dec);
                stem.audioBuffer = dec;
              }
            } catch (err) {
              console.warn(`[VSPlayer] Falha ao recuperar áudio de ${stem.name}:`, err);
            }
          }
        })
      );
    } else if (!track.audioBuffer && !getVSBufferCache(track.id) && track.audioUrl) {
      try {
        const blob = await loadAudioFromStorage(track.audioUrl);
        if (blob) {
          const dec = await ctx.current.decodeAudioData(await blob.arrayBuffer());
          setVSBufferCache(track.id, dec);
          track.audioBuffer = dec;
        }
      } catch (err) {
        console.warn(`[VSPlayer] Falha ao recuperar áudio de ${track.name}:`, err);
      }
    }

    const masterGain = ctx.current.createGain();
    masterGain.gain.value = masterVolume;
    masterGain.connect(ctx.current.destination);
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

        const stemGain = ctx.current.createGain();
        stemGain.gain.value = currentStemState.isMuted ? 0 : currentStemState.volume;
        stemGainsRef.current[stem.id] = stemGain;

        // Analisador dedicado para cada canal de stem
        const stemAnalyser = ctx.current.createAnalyser();
        stemAnalyser.fftSize = 128;
        stemAnalysersRef.current[stem.id] = stemAnalyser;

        const stemPan = ctx.current.createStereoPanner();
        stemPan.pan.value = currentStemState.pan;

        const source = ctx.current.createBufferSource();
        source.buffer = buffer;
        source.connect(stemGain);
        stemGain.connect(stemAnalyser);
        stemAnalyser.connect(stemPan);
        stemPan.connect(masterGain);
        source.start(0, startAt);
        sources.push(source);
      });
    } else {
      const buffer = track.audioBuffer || getVSBufferCache(track.id);
      if (buffer) {
        longestDuration = buffer.duration;
        const trackGain = ctx.current.createGain();
        trackGain.gain.value = masterVolume;
        stemGainsRef.current[track.id] = trackGain;


        const trackAnalyser = ctx.current.createAnalyser();
        trackAnalyser.fftSize = 128;
        stemAnalysersRef.current[track.id] = trackAnalyser;

        const source = ctx.current.createBufferSource();
        source.buffer = buffer;
        source.connect(trackGain);
        trackGain.connect(trackAnalyser);
        trackAnalyser.connect(masterGain);
        source.start(0, startAt);
        sources.push(source);
      }
    }

    if (sources.length === 0) return;

    sourcesRef.current = sources;
    startTimeRef.current = ctx.current.currentTime - startAt;
    setCurrentTrackIdx(idx);
    setIsPlaying(true);
    videoSyncEngine.onDAWPlay(startAt);

    const tick = () => {
      const elapsed = ctx.current.currentTime - startTimeRef.current;
      const clamped = Math.min(elapsed, longestDuration || elapsed);
      setCurrentTime(clamped);
      videoSyncEngine.onDAWTick(clamped);

      if (elapsed >= longestDuration && longestDuration > 0) {
        cancelAnimationFrame(animRef.current);
        if (isRepeat) {
          playTrack(idx, 0);
          videoSyncEngine.onDAWSeek(0, true);
        } else {
          const next = isShuffle
            ? Math.floor(Math.random() * project.tracks.length)
            : idx + 1 < project.tracks.length ? idx + 1 : -1;
          if (next >= 0) {
            setCurrentTrackIdx(next);
            playTrack(next, 0);
            videoSyncEngine.onDAWSeek(0, true);
          } else {
            setIsPlaying(false);
            setCurrentTime(0);
            videoSyncEngine.onDAWStop();
          }
        }
        return;
      }
      animRef.current = requestAnimationFrame(tick);
    };
    animRef.current = requestAnimationFrame(tick);
  }, [project.tracks, masterVolume, isRepeat, isShuffle, stemStates]);

  const goNext = useCallback(() => {
    const next = isShuffle
      ? Math.floor(Math.random() * project.tracks.length)
      : (currentTrackIdx + 1) % project.tracks.length;
    videoSyncEngine.onDAWSeek(0, isPlaying);
    if (isPlaying) {
      playTrack(next, 0);
    } else {
      setCurrentTrackIdx(next);
      setCurrentTime(0);
    }
  }, [currentTrackIdx, isShuffle, isPlaying, project.tracks.length, playTrack]);

  const goPrev = useCallback(() => {
    videoSyncEngine.onDAWSeek(0, isPlaying);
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
      videoSyncEngine.onDAWPause();
    } else {
      playTrack(currentTrackIdx, currentTime);
      videoSyncEngine.onDAWPlay(currentTime);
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

    videoSyncEngine.onDAWSeek(localTime, isPlaying);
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

        <div className="flex items-center gap-2">
          {/* Botão Dedicado: Importar / Alterar Vídeo (sempre abre a janela de importação) */}
          <button
            type="button"
            onClick={() => setIsVideoModalOpen(true)}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-all cursor-pointer bg-red-950/30 hover:bg-red-950/60 text-red-400 hover:text-red-300 border-red-500/40 hover:border-red-500/80 shadow-xs"
            title="Importar novo vídeo (.mp4 local ou link do YouTube) para sincronizar com o projeto"
          >
            <Film size={14} className="text-red-500" />
            <span>{videoTrack ? 'Alterar Vídeo' : 'Importar Vídeo'}</span>
            <Plus size={11} className="text-red-400 ml-0.5" />
          </button>

          {/* Toggle do Monitor Flutuante de Vídeo */}
          {videoTrack && (
            <button
              type="button"
              onClick={() => setVideoTrack({ ...videoTrack, isVisible: !videoTrack.isVisible })}
              className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-all cursor-pointer ${
                videoTrack.isVisible
                  ? 'bg-zinc-900 text-zinc-100 border-zinc-700 shadow-xs'
                  : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
              title={videoTrack.isVisible ? 'Ocultar janela flutuante do vídeo' : 'Exibir janela flutuante do vídeo'}
            >
              {videoTrack.isVisible ? <Eye size={13} className="text-indigo-400" /> : <EyeOff size={13} />}
              <span>{videoTrack.isVisible ? 'Monitor Aberto' : 'Ver Vídeo'}</span>
              <span className={`w-1.5 h-1.5 rounded-full ${videoTrack.isVisible ? 'bg-red-400 animate-pulse' : 'bg-zinc-500'}`} />
            </button>
          )}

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
                      <div className="flex items-center gap-1 shrink-0">
                        <canvas
                          data-vs-stem-meter={t.id}
                          width={4}
                          height={18}
                          className="bg-zinc-950 rounded-xs flex-shrink-0 border border-zinc-800"
                          style={{ width: '4px', height: '18px' }}
                          title={`Sinal de Áudio: ${t.name}`}
                        />
                        <div className="flex items-end gap-0.5 w-2.5 h-3.5 shrink-0">
                          {[0, 1].map((b) => (
                            <div
                              key={b}
                              className="w-1 bg-indigo-400 rounded-full animate-bounce"
                              style={{ height: '100%', animationDelay: `${b * 160}ms`, animationDuration: '600ms' }}
                            />
                          ))}
                        </div>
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
                            {isActive && isPlaying && (
                              <canvas
                                data-vs-stem-meter={stem.id}
                                width={3}
                                height={12}
                                className="bg-zinc-950 rounded-xs border border-zinc-800"
                                style={{ width: '3px', height: '12px' }}
                              />
                            )}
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

                {/* Banner de Ação Rápida para Importar Vídeo */}
                {!videoTrack && (
                  <div className="mt-3 w-full bg-gradient-to-r from-red-950/20 via-zinc-900/40 to-red-950/20 border border-red-500/25 rounded-xl px-3.5 py-2 flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-2">
                      <Film size={14} className="text-red-400 shrink-0" />
                      <span className="text-[11px] text-zinc-300">
                        Sincronize uma guia de vídeo (.mp4 ou YouTube) com este playback
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsVideoModalOpen(true)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors flex items-center gap-1 shadow-sm cursor-pointer shrink-0"
                    >
                      <Plus size={11} />
                      <span>Importar Vídeo</span>
                    </button>
                  </div>
                )}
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
                  className="h-3 relative cursor-pointer group flex items-center"
                  title="Clique para navegar no setlist"
                >
                  <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden relative border border-zinc-850 flex">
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
                      className="absolute -top-1 -bottom-1 w-1 bg-white rounded-full shadow-[0_0_8px_rgba(255,255,255,1)] pointer-events-none z-20 -ml-0.5"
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

                          {/* Volume Slider Vertical / Fader + VU Meter em Tempo Real */}
                          <div className="flex items-center justify-center gap-1.5 h-24 my-1">
                            {/* Canvas VU Meter 60fps de Sinal Real da Stem */}
                            <canvas
                              data-vs-stem-meter={stem.id}
                              width={6}
                              height={80}
                              className="bg-zinc-950 rounded-xs flex-shrink-0 border border-zinc-800/80 shadow-inner"
                              style={{ width: '6px', height: '80px' }}
                              title={`Nível de Áudio: ${stem.name}`}
                            />

                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.05}
                              value={state.volume}
                              disabled={state.isMuted}
                              onChange={(e) => handleStemVolumeChange(stem.id, Number(e.target.value))}
                              className="w-20 h-1 accent-indigo-500 cursor-pointer -rotate-90 origin-center my-8"
                              title={`Volume ${stem.name}: ${Math.round(state.volume * 100)}%`}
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

              {/* ─── Rack Inferior para Faixa Estéreo (Mixer Channel) ─── */}
              {!currentTrack.isMultitrack && (
                <div className="w-full pt-4 border-t border-zinc-900 flex flex-col items-center">
                  <div className="flex items-center justify-between mb-2 px-1 w-full max-w-sm">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 font-semibold">
                      Canal de Áudio Estéreo
                    </span>
                    <span className="text-[9px] font-mono text-zinc-500">
                      Medidor de Nível em Tempo Real
                    </span>
                  </div>

                  <div className="flex items-center justify-center bg-zinc-900/40 border border-zinc-900 rounded-xl p-3 w-56 gap-3 select-none">
                    <div className="flex items-center justify-center gap-2 h-24 my-1">
                      {/* Canvas VU Meter 60fps da Trilha Estéreo */}
                      <canvas
                        data-vs-stem-meter={currentTrack.id}
                        width={8}
                        height={80}
                        className="bg-zinc-950 rounded-xs flex-shrink-0 border border-zinc-800/80 shadow-inner"
                        style={{ width: '8px', height: '80px' }}
                        title={`Nível de Áudio: ${currentTrack.name}`}
                      />
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={masterVolume}
                        onChange={(e) => setMasterVolume(Number(e.target.value))}
                        className="w-20 h-1 accent-indigo-500 cursor-pointer -rotate-90 origin-center my-8"
                        title={`Volume: ${Math.round(masterVolume * 100)}%`}
                      />
                    </div>
                    <div className="flex flex-col items-center justify-center gap-2">
                      <span className="text-[11px] font-bold text-zinc-200 truncate max-w-[100px] text-center" title={currentTrack.name}>
                        {currentTrack.name}
                      </span>
                      <span className="text-[10px] font-mono text-indigo-400">
                        {Math.round(masterVolume * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setMasterVolume(masterVolume > 0 ? 0 : 1)}
                        className={`px-2.5 py-1 rounded-lg text-[9px] font-mono uppercase font-bold transition-all cursor-pointer ${
                          masterVolume === 0
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30 shadow-xs'
                            : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {masterVolume === 0 ? 'MUTED' : 'MUTE'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-zinc-500 text-xs font-mono my-auto">Nenhuma música no projeto</div>
          )}
        </div>
      </div>

      {/* Video Sync Floating Monitor no Modo VS */}
      {videoTrack && videoTrack.isVisible && (
        <VideoSyncMonitor
          videoTrack={videoTrack}
          onUpdateVideoTrack={(vt) => {
            setVideoTrack(vt);
            saveVSProject({ ...project, videoTrack: vt });
          }}
          onClose={() => setVideoTrack({ ...videoTrack, isVisible: false })}
          currentTime={currentTime}
        />
      )}

      {/* Modal de Importação de Vídeo no Modo VS */}
      <ImportVideoModal
        isOpen={isVideoModalOpen}
        onClose={() => setIsVideoModalOpen(false)}
        onImport={(vt) => {
          setVideoTrack(vt);
          saveVSProject({ ...project, videoTrack: vt });
          videoSyncEngine.setVideoTrack(vt);
        }}
        currentVideoTrack={videoTrack}
      />
    </div>
  );
}

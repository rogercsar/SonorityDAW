import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  Tv, 
  Maximize, 
  Minimize, 
  Volume2, 
  VolumeX, 
  RotateCcw, 
  Film, 
  Sparkles, 
  Radio, 
  Wifi, 
  ArrowLeft 
} from 'lucide-react';
import { telaoSyncService, TelaoSyncState } from '../../services/telaoSyncService';
import { videoSyncEngine } from '../../services/videoSyncEngine';
import { YoutubeIcon } from './ImportVideoModal';

export const TelaoView: React.FC<{ onBackToStudio?: () => void }> = ({ onBackToStudio }) => {
  const [syncState, setSyncState] = useState<TelaoSyncState | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(1.0);
  const [isControlsVisible, setIsControlsVisible] = useState(true);
  const [lastActivity, setLastActivity] = useState(Date.now());
  const [isLocked, setIsLocked] = useState(true);
  const [driftMs, setDriftMs] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const hideTimerRef = useRef<number | null>(null);

  // Notifica entrada do telão na rede
  useEffect(() => {
    telaoSyncService.notifyTelaoJoined();

    const unsubscribe = telaoSyncService.subscribe((state) => {
      setSyncState(state);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Monitora Fullscreen
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Auto-hide controls em caso de inatividade do mouse
  useEffect(() => {
    const handleMouseMove = () => {
      setIsControlsVisible(true);
      setLastActivity(Date.now());
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('touchstart', handleMouseMove);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchstart', handleMouseMove);
    };
  }, []);

  useEffect(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);

    if (syncState?.isPlaying && isControlsVisible) {
      hideTimerRef.current = window.setTimeout(() => {
        setIsControlsVisible(false);
      }, 3500);
    }

    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [syncState?.isPlaying, isControlsVisible, lastActivity]);

  // Inicializa YouTube se o sourceType for youtube
  useEffect(() => {
    let isMounted = true;
    const track = syncState?.videoTrack;

    if (track && track.sourceType === 'youtube' && track.youtubeId) {
      videoSyncEngine.loadYouTubeAPI().then(() => {
        if (!isMounted || !ytContainerRef.current || !window.YT) return;

        if (ytPlayerRef.current) {
          try { ytPlayerRef.current.destroy(); } catch {}
          ytPlayerRef.current = null;
        }

        const containerId = `yt-embed-telao-${track.id}`;
        ytContainerRef.current.id = containerId;

        try {
          ytPlayerRef.current = new window.YT.Player(containerId, {
            videoId: track.youtubeId,
            playerVars: {
              autoplay: 0,
              controls: 0,
              disablekb: 1,
              enablejsapi: 1,
              fs: 0,
              modestbranding: 1,
              rel: 0,
              origin: window.location.origin,
            },
            events: {
              onReady: (event: any) => {
                if (!isMounted) return;
                ytPlayerRef.current = event.target;
                if (isMuted) {
                  try { event.target.mute(); } catch {}
                }
              },
            },
          });
        } catch (err) {
          console.warn('[TelaoView] Erro ao instanciar YT.Player:', err);
        }
      });
    }

    return () => {
      isMounted = false;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
    };
  }, [syncState?.videoTrack?.id, syncState?.videoTrack?.youtubeId, syncState?.videoTrack?.sourceType]);

  // Sincronização rigorosa do elemento de vídeo local HTML5
  useEffect(() => {
    if (!syncState) return;
    const track = syncState.videoTrack;
    if (!track || track.sourceType === 'youtube') return;

    const videoEl = videoRef.current;
    if (!videoEl) return;

    const targetTime = syncState.currentTime;
    const diff = Math.abs(videoEl.currentTime - targetTime);
    setDriftMs(Math.round((videoEl.currentTime - targetTime) * 1000));
    setIsLocked(diff <= 0.1);

    // Se estiver tocando
    if (syncState.isPlaying) {
      if (videoEl.paused) {
        videoEl.currentTime = targetTime;
        videoEl.play().catch(() => {});
      } else if (diff > 0.1) {
        // Correção de drift frame-accurate se desviar mais que 100ms
        videoEl.currentTime = targetTime;
      }
    } else {
      if (!videoEl.paused) {
        videoEl.pause();
      }
      if (diff > 0.05) {
        videoEl.currentTime = targetTime;
      }
    }
  }, [syncState]);

  // Sincronização para YouTube
  useEffect(() => {
    if (!syncState || !ytPlayerRef.current) return;
    const track = syncState.videoTrack;
    if (track?.sourceType !== 'youtube') return;

    const player = ytPlayerRef.current;
    try {
      if (typeof player.getCurrentTime !== 'function') return;

      const ytTime = player.getCurrentTime() || 0;
      const targetTime = syncState.currentTime;
      const diff = Math.abs(ytTime - targetTime);
      setDriftMs(Math.round((ytTime - targetTime) * 1000));
      setIsLocked(diff <= 0.15);

      if (syncState.isPlaying) {
        const state = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
        if (state !== 1 && state !== 3) {
          player.seekTo(targetTime, true);
          player.playVideo();
        } else if (diff > 0.15) {
          player.seekTo(targetTime, true);
        }
      } else {
        player.pauseVideo();
        if (diff > 0.1) {
          player.seekTo(targetTime, true);
        }
      }
    } catch {}
  }, [syncState]);

  // Formata tempo (mm:ss.ms)
  const formatTime = (secs: number) => {
    const clamped = Math.max(0, secs || 0);
    const m = Math.floor(clamped / 60);
    const s = Math.floor(clamped % 60);
    const ms = Math.floor((clamped % 1) * 100);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  const videoTrack = syncState?.videoTrack;

  return (
    <div
      ref={containerRef}
      onDoubleClick={toggleFullscreen}
      className={`fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-center select-none overflow-hidden ${
        !isControlsVisible ? 'cursor-none' : ''
      }`}
    >
      {/* Viewport Principal do Vídeo */}
      {videoTrack ? (
        <div className="w-full h-full relative flex items-center justify-center bg-black">
          {videoTrack.sourceType === 'youtube' ? (
            <div className="w-full h-full pointer-events-none">
              <div ref={ytContainerRef} className="w-full h-full" />
            </div>
          ) : (
            <video
              ref={videoRef}
              src={videoTrack.url}
              className="w-full h-full object-contain pointer-events-none"
              playsInline
              loop={Boolean(videoTrack.isLooping)}
              muted={isMuted}
              preload="auto"
            />
          )}
        </div>
      ) : (
        /* Standby de Espera do Telão */
        <div className="flex flex-col items-center justify-center text-center p-8 max-w-lg animate-in fade-in duration-500">
          <div className="w-20 h-20 rounded-3xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-center mb-6 shadow-2xl relative">
            <Tv size={38} className="text-indigo-400" />
            <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 animate-ping" />
            <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-black" />
          </div>

          <h2 className="text-2xl sm:text-3xl font-black text-zinc-100 mb-2 tracking-tight">
            Telão Sonority DAW
          </h2>
          <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
            Monitor de Projeção & Palco em tempo real conectado. Quando a DAW carregar um vídeo guia ou VS, a imagem aparecerá automaticamente aqui em tela cheia sincronizada.
          </p>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-950/70 border border-emerald-800/60 text-emerald-400 text-xs font-mono font-bold tracking-wider">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>TRANSMISSÃO EM ESPERA • PRONTO</span>
          </div>
        </div>
      )}

      {/* Floating Header Controls (Auto-hide) */}
      <div
        className={`absolute top-0 left-0 right-0 p-4 bg-gradient-to-b from-black/90 via-black/40 to-transparent flex items-center justify-between transition-opacity duration-300 z-10 ${
          isControlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3">
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-semibold text-zinc-200 transition-colors"
            >
              <ArrowLeft size={14} />
              <span>Voltar à DAW</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-950/80 border border-indigo-800/60 text-indigo-400">
              <Tv size={16} />
            </div>
            <div>
              <span className="text-xs font-bold text-zinc-100 block">
                {videoTrack ? videoTrack.name : 'Telão Sonority'}
              </span>
              <span className="text-[10px] font-mono text-zinc-400">
                {formatTime(syncState?.currentTime || 0)}
              </span>
            </div>
          </div>

          {/* Sync Pill */}
          <div
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tracking-wider border transition-colors ${
              isLocked
                ? 'bg-emerald-950/80 text-emerald-400 border-emerald-800/80'
                : 'bg-amber-950/80 text-amber-400 border-amber-800/80 animate-pulse'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isLocked ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span>{isLocked ? 'SYNC LOCK' : 'SYNCING'}</span>
            <span className="text-[9px] opacity-70">({driftMs > 0 ? `+${driftMs}` : driftMs}ms)</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Mute/Unmute Telão */}
          <button
            type="button"
            onClick={() => {
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (videoRef.current) {
                videoRef.current.muted = nextMuted;
              }
              if (ytPlayerRef.current) {
                try {
                  if (nextMuted) ytPlayerRef.current.mute();
                  else ytPlayerRef.current.unMute();
                } catch {}
              }
            }}
            className={`p-2 rounded-xl transition-colors ${
              isMuted
                ? 'bg-amber-950/70 border border-amber-800/60 text-amber-400'
                : 'bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-200'
            }`}
            title={isMuted ? 'Desmutar áudio do telão' : 'Mutar áudio do telão (padrão mudo)'}
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/40 shadow-lg shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95"
            title={isFullscreen ? 'Sair de Tela Cheia' : 'Modo Tela Cheia Telão (100% Fullscreen)'}
          >
            {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
      </div>

      {/* Floating Bottom Sync Status (Shows subtle pulse when playing) */}
      {videoTrack && isControlsVisible && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-zinc-950/80 border border-zinc-800 backdrop-blur-md flex items-center gap-3 text-xs font-mono text-zinc-400 transition-opacity">
          <div className="flex items-center gap-1.5">
            <Radio size={12} className={syncState?.isPlaying ? 'text-emerald-400 animate-pulse' : 'text-zinc-500'} />
            <span className={syncState?.isPlaying ? 'text-emerald-400 font-bold' : 'text-zinc-400'}>
              {syncState?.isPlaying ? 'REPRODUZINDO' : 'PAUSADO'}
            </span>
          </div>
          <span className="text-zinc-600">•</span>
          <span>{formatTime(syncState?.currentTime || 0)}</span>
          <span className="text-zinc-600">•</span>
          <span className="text-[10px] text-zinc-500">Pressione ESC para sair</span>
        </div>
      )}
    </div>
  );
};

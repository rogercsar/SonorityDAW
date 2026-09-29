import React, { useEffect, useRef, useState } from 'react';
import { Tv, Maximize } from 'lucide-react';
import { telaoSyncService, TelaoSyncState } from '../../services/telaoSyncService';
import { videoSyncEngine } from '../../services/videoSyncEngine';

export const TelaoView: React.FC<{ onBackToStudio?: () => void }> = () => {
  const [syncState, setSyncState] = useState<TelaoSyncState | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isMuted = true; // Por padrão o telão transmite sem som (áudio sai pelo master da DAW)

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);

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

  const handleContainerClick = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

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



  const videoTrack = syncState?.videoTrack;

  return (
    <div
      ref={containerRef}
      onClick={handleContainerClick}
      onDoubleClick={toggleFullscreen}
      className={`fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-center select-none overflow-hidden ${
        isFullscreen ? 'cursor-none' : 'cursor-pointer'
      }`}
    >
      {/* Banner de Ajuda para Ocultar Barra do Navegador (F11 / Fullscreen) */}
      {!isFullscreen && (
        <div 
          onClick={(e) => {
            e.stopPropagation();
            toggleFullscreen();
          }}
          className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-2xl bg-indigo-950/90 hover:bg-indigo-900 border border-indigo-700/80 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 cursor-pointer z-50 transition-all backdrop-blur-md animate-in fade-in slide-in-from-top-4"
          title="Oculta barra de endereços, abas e moldura do navegador"
        >
          <Maximize size={14} className="text-indigo-300 animate-pulse" />
          <span>Clique aqui ou pressione <kbd className="px-1.5 py-0.5 rounded bg-black/60 font-mono text-[10px] border border-indigo-500/50">F11</kbd> para ocultar a barra do navegador</span>
        </div>
      )}

      {/* Viewport Principal do Vídeo - SOMENTE O VÍDEO PURO */}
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
    </div>
  );
};

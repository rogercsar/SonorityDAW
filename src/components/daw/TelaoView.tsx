import React, { useEffect, useRef, useState } from 'react';
import { Tv } from 'lucide-react';
import { telaoSyncService, TelaoSyncState } from '../../services/telaoSyncService';
import { videoSyncEngine } from '../../services/videoSyncEngine';
import { useResolvedDesktopVideoUrl } from '../../hooks/useResolvedDesktopVideoUrl';

export const TelaoView: React.FC<{ onBackToStudio?: () => void }> = () => {
  const [syncState, setSyncState] = useState<TelaoSyncState | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isMuted = true; // Por padrão o telão transmite sem som (áudio sai pelo master da DAW)

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const syncReceivedAtRef = useRef(0);
  const lastLocalSeekAtRef = useRef(0);
  const lastYouTubeCorrectionAtRef = useRef(0);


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

  // Obtém o roomId da URL (ex: ?view=telao&room=studio-4892)
  const currentRoomId = typeof window !== 'undefined' 
    ? (new URLSearchParams(window.location.search).get('room') || 'main')
    : 'main';

  // Conecta à sala e notifica entrada do telão na rede
  useEffect(() => {
    telaoSyncService.connectToRoom(currentRoomId);
    telaoSyncService.notifyTelaoJoined();

    const unsubscribe = telaoSyncService.subscribe((state) => {
      syncReceivedAtRef.current = performance.now();
      setSyncState(state);
    });

    return () => {
      unsubscribe();
    };
  }, [currentRoomId]);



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

  // Sincronização suave e contínua do elemento de vídeo local HTML5 (.mp4, .mov, etc.)
  useEffect(() => {
    if (!syncState) return;
    const track = syncState.videoTrack;
    if (!track || track.sourceType === 'youtube') return;

    const videoEl = videoRef.current;
    if (!videoEl) return;

    const elapsedSinceSync = syncState.isPlaying
      ? Math.max(0, performance.now() - syncReceivedAtRef.current) / 1000
      : 0;
    const targetTime = syncState.currentTime + elapsedSinceSync * (syncState.speed || 1);
    const diff = Math.abs(videoEl.currentTime - targetTime);
    const now = performance.now();

    if (syncState.isPlaying) {
      if (videoEl.paused) {
        videoEl.currentTime = targetTime;
        videoEl.playbackRate = 1.0;
        videoEl.play().catch(() => {});
      } else if (diff > 0.75 && now - lastLocalSeekAtRef.current > 750) {
        videoEl.currentTime = targetTime;
        videoEl.playbackRate = 1.0;
        lastLocalSeekAtRef.current = now;
      } else if (diff > 0.05) {
        videoEl.playbackRate = videoEl.currentTime < targetTime ? 1.02 : 0.98;
      } else {
        // Alinhado (dentro de 50ms): velocidade normal
        if (videoEl.playbackRate !== 1.0) {
          videoEl.playbackRate = 1.0;
        }
      }
    } else {
      if (!videoEl.paused) {
        videoEl.pause();
      }
      if (videoEl.playbackRate !== 1.0) {
        videoEl.playbackRate = 1.0;
      }
      if (diff > 0.1 && now - lastLocalSeekAtRef.current > 300) {
        videoEl.currentTime = targetTime;
        lastLocalSeekAtRef.current = now;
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
      const elapsedSinceSync = syncState.isPlaying
        ? Math.max(0, performance.now() - syncReceivedAtRef.current) / 1000
        : 0;
      const targetTime = syncState.currentTime + elapsedSinceSync * (syncState.speed || 1);
      const diff = Math.abs(ytTime - targetTime);
      const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
      const now = performance.now();

      // Estados YT: -1=unstarted, 0=ended, 1=playing, 2=paused, 3=buffering, 5=cued
      // Nunca interromper enquanto está carregando (buffering) para não causar loop de seeks
      if (playerState === 3) return;

      if (syncState.isPlaying) {
        if (playerState !== 1) {
          if (now - lastYouTubeCorrectionAtRef.current < 1000) return;
          player.seekTo(targetTime, true);
          player.playVideo();
          lastYouTubeCorrectionAtRef.current = now;
        } else if (diff > 1.5 && now - lastYouTubeCorrectionAtRef.current > 1200) {
          player.seekTo(targetTime, true);
          lastYouTubeCorrectionAtRef.current = now;
        }
      } else {
        if (playerState === 1) {
          player.pauseVideo();
        }
        if (diff > 0.25 && now - lastYouTubeCorrectionAtRef.current > 500) {
          player.seekTo(targetTime, true);
          lastYouTubeCorrectionAtRef.current = now;
        }
      }
    } catch {}
  }, [syncState]);



  const videoTrack = syncState?.videoTrack;
  const videoSource = useResolvedDesktopVideoUrl(videoTrack?.url || '');

  const hasActiveVideoTrack = Boolean(
    syncState?.videoTrack && 
    (syncState.videoTrack.sourceType === 'youtube' ? syncState.videoTrack.youtubeId : syncState.videoTrack.url)
  );

  return (
    <div
      ref={containerRef}
      onClick={handleContainerClick}
      onDoubleClick={toggleFullscreen}
      className={`fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-center select-none overflow-hidden ${
        isFullscreen ? 'cursor-none' : 'cursor-pointer'
      }`}
    >

      {/* Viewport Principal do Vídeo - Visível quando houver vídeo configurado */}
      {videoTrack && (
        <div 
          className={`w-full h-full absolute inset-0 flex items-center justify-center bg-black transition-opacity duration-300 ${
            hasActiveVideoTrack ? 'opacity-100 z-10 pointer-events-none' : 'opacity-0 -z-10 pointer-events-none'
          }`}
        >
          {videoTrack.sourceType === 'youtube' ? (
            <div className="w-full h-full pointer-events-none">
              <div ref={ytContainerRef} className="w-full h-full" />
            </div>
          ) : (
            <video
              ref={videoRef}
              src={videoSource}
              className="w-full h-full object-contain pointer-events-none"
              playsInline
              loop={Boolean(videoTrack.isLooping)}
              muted={isMuted}
              preload="auto"
              disablePictureInPicture
            />
          )}
        </div>
      )}

      {/* Standby - Exibido apenas quando NÃO há vídeo no projeto */}
      {!hasActiveVideoTrack && (
        <div className="relative z-20 flex flex-col items-center justify-center text-center p-8 max-w-sm animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-2xl bg-zinc-950/90 border border-zinc-800/80 flex items-center justify-center mb-5 shadow-2xl">
            <Tv size={32} className="text-zinc-500" />
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-zinc-300 mb-2 tracking-tight">
            Nenhum vídeo no momento
          </h2>
          <p className="text-xs text-zinc-500 leading-relaxed">
            O vídeo será exibido automaticamente em tela cheia assim que a reprodução iniciar.
          </p>
        </div>
      )}
    </div>
  );
};

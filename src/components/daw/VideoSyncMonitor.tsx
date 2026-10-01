import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  Film, 
  X, 
  Minus, 
  Maximize2, 
  Minimize2,
  Expand,
  Volume2, 
  VolumeX, 
  RotateCcw, 
  Clock, 
  Layers, 
  GripHorizontal,
  ExternalLink,
  Repeat,
  ShieldCheck,
  AlertTriangle,
  Tv,
  Cast
} from 'lucide-react';
import { VideoTrackData } from '../../types/daw';
import { videoSyncEngine, VideoSyncStatus } from '../../services/videoSyncEngine';
import { audioEngine } from '../../services/audioEngine';
import { YoutubeIcon } from './ImportVideoModal';
import { TelaoModal } from './TelaoModal';
import { useResolvedDesktopVideoUrl } from '../../hooks/useResolvedDesktopVideoUrl';

interface VideoSyncMonitorProps {
  videoTrack: VideoTrackData;
  onUpdateVideoTrack: (updated: VideoTrackData) => void;
  onClose: () => void;
  currentTime: number;
}

export const VideoSyncMonitor: React.FC<VideoSyncMonitorProps> = ({
  videoTrack,
  onUpdateVideoTrack,
  onClose,
  currentTime,
}) => {
  const [sizePreset, setSizePreset] = useState<'sm' | 'md' | 'lg' | 'xl'>('md');
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 24, y: 120 });
  const [isDragging, setIsDragging] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isTelaoModalOpen, setIsTelaoModalOpen] = useState(false);
  const [isHeaderVisible, setIsHeaderVisible] = useState(true);
  const hideHeaderTimerRef = useRef<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ startX: number; startY: number; posX: number; posY: number }>({
    startX: 0,
    startY: 0,
    posX: 24,
    posY: 120,
  });

  // Auto-hide controls no modo maximizado / telão
  const handleUserActivity = () => {
    setIsHeaderVisible(true);
    if (hideHeaderTimerRef.current) {
      window.clearTimeout(hideHeaderTimerRef.current);
    }
    if (isMaximized) {
      hideHeaderTimerRef.current = window.setTimeout(() => {
        setIsHeaderVisible(false);
      }, 2500);
    }
  };

  useEffect(() => {
    if (isMaximized) {
      setIsHeaderVisible(true);
      if (hideHeaderTimerRef.current) window.clearTimeout(hideHeaderTimerRef.current);
      hideHeaderTimerRef.current = window.setTimeout(() => {
        setIsHeaderVisible(false);
      }, 2500);
    } else {
      setIsHeaderVisible(true);
      if (hideHeaderTimerRef.current) window.clearTimeout(hideHeaderTimerRef.current);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMaximized) {
        setIsMaximized(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (hideHeaderTimerRef.current) window.clearTimeout(hideHeaderTimerRef.current);
    };
  }, [isMaximized]);

  const [syncStatus, setSyncStatus] = useState<VideoSyncStatus>({
    dawTime: 0,
    videoTime: 0,
    driftMs: 0,
    isLocked: true,
    isPlaying: false,
    isReady: false,
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoSource = useResolvedDesktopVideoUrl(videoTrack.url);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);

  // Tamanhos pré-definidos (16:9)
  const sizeMap = {
    sm: { width: 340, height: 191 },
    md: { width: 480, height: 270 },
    lg: { width: 640, height: 360 },
    xl: { width: 854, height: 480 },
  };

  const currentSize = sizeMap[sizePreset];

  // Inscreve no motor de sincronização
  useEffect(() => {
    videoSyncEngine.setVideoTrack(videoTrack);
    const unsubscribe = videoSyncEngine.subscribeStatus((status) => {
      setSyncStatus(status);
    });

    return () => {
      unsubscribe();
    };
  }, [videoTrack]);

  // Registro de elemento HTML5 Video
  useEffect(() => {
    if (videoTrack.sourceType === 'local' || videoTrack.sourceType === 'url') {
      if (videoRef.current) {
        videoSyncEngine.registerVideoElement(videoRef.current);
      }
    }
  }, [videoTrack.sourceType, videoTrack.url]);

  // Inicialização do YouTube IFrame Player
  useEffect(() => {
    let isMounted = true;

    if (videoTrack.sourceType === 'youtube' && videoTrack.youtubeId) {
      videoSyncEngine.loadYouTubeAPI().then(() => {
        if (!isMounted || !ytContainerRef.current || !window.YT) return;

        // Limpa player anterior se houver
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {}
          ytPlayerRef.current = null;
        }

        const containerId = `yt-embed-${videoTrack.id}`;
        ytContainerRef.current.id = containerId;

        try {
          const player = new window.YT.Player(containerId, {
            videoId: videoTrack.youtubeId,
            playerVars: {
              autoplay: 0,
              controls: 0, // Desativa controles nativos para manter transporte sob domínio da DAW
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
                videoSyncEngine.registerYTPlayer(event.target);
              },
            },
          });
        } catch (err) {
          console.warn('[VideoSyncMonitor] Erro ao instanciar YT.Player:', err);
        }
      });
    }

    return () => {
      isMounted = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }
      videoSyncEngine.registerYTPlayer(null);
    };
  }, [videoTrack.sourceType, videoTrack.youtubeId, videoTrack.id]);

  // Arrastar janela do monitor (apenas se não estiver maximizado)
  const handleMouseDownHeader = (e: React.MouseEvent) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      posX: position.x,
      posY: position.y,
    };
  };

  useEffect(() => {
    if (isMaximized) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartRef.current.startX;
      const dy = e.clientY - dragStartRef.current.startY;
      const newX = Math.max(10, Math.min(window.innerWidth - currentSize.width - 20, dragStartRef.current.posX + dx));
      const newY = Math.max(50, Math.min(window.innerHeight - currentSize.height - 60, dragStartRef.current.posY + dy));
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isMaximized, currentSize.width, currentSize.height]);

  // Alterna tela cheia nativa do navegador
  const handleNativeFullscreen = () => {
    if (!document.fullscreenElement) {
      if (containerRef.current?.requestFullscreen) {
        containerRef.current.requestFullscreen().catch((err) => {
          console.warn('Erro ao entrar em fullscreen:', err);
        });
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  // Alterna PiP nativo se disponível
  const handleTogglePiP = async () => {
    if (videoRef.current && document.pictureInPictureEnabled) {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await videoRef.current.requestPictureInPicture();
        }
      } catch (err) {
        console.warn('PiP não disponível:', err);
      }
    }
  };

  return (
    <>
      <div
        ref={containerRef}
        onMouseMove={handleUserActivity}
        style={
          isMaximized
            ? {
                left: 0,
                top: 0,
                width: '100vw',
                height: '100vh',
                borderRadius: 0,
                zIndex: 9999,
              }
            : {
                left: `${position.x}px`,
                top: `${position.y}px`,
                width: `${currentSize.width}px`,
              }
        }
        className={`fixed z-40 bg-zinc-950/98 border border-zinc-700/80 shadow-2xl overflow-hidden backdrop-blur-md flex flex-col select-none transition-all duration-150 ${
          isMaximized ? 'rounded-none border-0' : 'rounded-2xl'
        } ${isMaximized && !isHeaderVisible ? 'cursor-none' : ''}`}
      >
        {/* Invisible trigger zone at the top edge when maximized */}
        {isMaximized && (
          <div 
            onMouseEnter={() => setIsHeaderVisible(true)} 
            className="absolute top-0 left-0 right-0 h-3 z-50 pointer-events-auto" 
          />
        )}

        {/* Title & Control Header - Auto-hide floating overlay when maximized, fixed standard bar when floating window */}
        <div
          onMouseDown={!isMaximized ? handleMouseDownHeader : undefined}
          className={`${
            isMaximized
              ? `absolute top-0 left-0 right-0 z-50 h-10 px-4 bg-gradient-to-b from-zinc-950/95 via-zinc-950/80 to-transparent flex items-center justify-between transition-all duration-300 ${
                  isHeaderVisible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 -translate-y-full pointer-events-none'
                }`
              : 'h-9 px-3 bg-zinc-900/90 border-b border-zinc-800/90 flex items-center justify-between shrink-0 group cursor-move'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!isMaximized && (
              <GripHorizontal size={14} className="text-zinc-600 group-hover:text-zinc-400 shrink-0" />
            )}
            <div className="flex items-center gap-1.5 min-w-0">
              {videoTrack.sourceType === 'youtube' ? (
                <YoutubeIcon size={14} className="text-red-500 shrink-0" />
              ) : (
                <Film size={14} className="text-indigo-400 shrink-0" />
              )}
              <span className="text-xs font-bold text-zinc-200 truncate max-w-[140px] sm:max-w-[200px]">
                {videoTrack.name}
              </span>
            </div>

            {/* Sync Lock Indicator */}
            <div 
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold tracking-wider shrink-0 transition-colors ${
                syncStatus.isLocked 
                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60' 
                  : 'bg-amber-950/80 text-amber-400 border border-amber-800/60 animate-pulse'
              }`}
              title={`Desvio de sincronia: ${syncStatus.driftMs}ms`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${syncStatus.isLocked ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span>{syncStatus.isLocked ? 'SYNC LOCK' : 'SYNCING'}</span>
            </div>

            {isMaximized && (
              <span className="text-[10px] text-zinc-400 hidden md:inline ml-2 opacity-80">
                (Clique duplo ou ESC para restaurar)
              </span>
            )}
          </div>

          {/* Quick window controls */}
          <div className="flex items-center gap-1">
            {/* Compartilhar com Telão / Projetor */}
            <button
              type="button"
              onClick={() => setIsTelaoModalOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-indigo-950/70 hover:bg-indigo-900/80 text-indigo-300 hover:text-indigo-200 border border-indigo-750/70 text-[10px] font-bold transition-all shadow-xs cursor-pointer"
              title="Compartilhar vídeo com Telão / Projetor em outra máquina ou segundo monitor"
            >
              <Tv size={12} className="text-indigo-400" />
              <span className="hidden sm:inline">Telão</span>
            </button>

            {/* Loop toggle button */}
            <button
              type="button"
              onClick={() => {
                const nextLoop = !videoTrack.isLooping;
                onUpdateVideoTrack({ ...videoTrack, isLooping: nextLoop });
              }}
              className={`p-1 rounded transition-colors cursor-pointer ${
                videoTrack.isLooping 
                  ? 'text-cyan-400 bg-cyan-950/80 border border-cyan-800/80 shadow-xs' 
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
              }`}
              title={videoTrack.isLooping ? 'Desativar Loop do Vídeo (Ativo)' : 'Ativar Loop do Vídeo'}
            >
              <Repeat size={13} />
            </button>

            {/* Mute/Volume toggle */}
            <button
              type="button"
              onClick={() => {
                const nextMuted = !videoTrack.isMuted;
                videoSyncEngine.setMuted(nextMuted);
                onUpdateVideoTrack({ ...videoTrack, isMuted: nextMuted });
              }}
              className={`p-1 rounded transition-colors cursor-pointer ${
                videoTrack.isMuted 
                  ? 'text-amber-400 bg-amber-950/50 hover:bg-amber-900/50' 
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
              }`}
              title={videoTrack.isMuted ? 'Desmutar áudio do vídeo' : 'Mutar áudio do vídeo'}
            >
              {videoTrack.isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>

            {/* Preset size buttons (somente quando não maximizado) */}
            {!isMaximized && (
              <button
                type="button"
                onClick={() => {
                  const sequence: ('sm' | 'md' | 'lg' | 'xl')[] = ['sm', 'md', 'lg', 'xl'];
                  const currentIndex = sequence.indexOf(sizePreset);
                  const nextPreset = sequence[(currentIndex + 1) % sequence.length];
                  setSizePreset(nextPreset);
                }}
                className="px-1.5 py-0.5 text-[9px] font-mono font-bold text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 rounded transition-colors cursor-pointer"
                title="Alternar tamanho da janela (SM: 340p, MD: 480p, LG: 640p, XL: 854p)"
              >
                {sizePreset.toUpperCase()}
              </button>
            )}

            {/* Botão de Maximizar / Restaurar (ocupa toda a tela disponível da DAW) */}
            <button
              type="button"
              onClick={() => setIsMaximized(!isMaximized)}
              className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
              title={isMaximized ? 'Restaurar tamanho da janela' : 'Maximizar para toda a tela (Telão)'}
            >
              {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>

            {/* Tela Cheia Nativa */}
            <button
              type="button"
              onClick={handleNativeFullscreen}
              className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
              title="Tela Cheia Nativa (Fullscreen F11)"
            >
              <Expand size={13} />
            </button>

            {videoTrack.sourceType === 'local' && (
              <button
                type="button"
                onClick={handleTogglePiP}
                className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                title="Picture-in-Picture (Janela Flutuante Nativa do Sistema)"
              >
                <ExternalLink size={12} />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 rounded transition-colors cursor-pointer"
              title="Fechar monitor de vídeo"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Video Viewport - 100% of screen in fullscreen/telão, double-click toggles maximize */}
        <div 
          onDoubleClick={() => setIsMaximized(!isMaximized)}
          style={isMaximized ? { height: '100vh', width: '100vw' } : { height: `${currentSize.height}px` }}
          className="w-full bg-black relative flex items-center justify-center overflow-hidden flex-1 cursor-pointer"
          title={isMaximized ? "Clique duplo para restaurar tamanho" : "Clique duplo para maximizar"}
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
              muted={videoTrack.isMuted}
              preload="auto"
            />
          )}
        </div>
      </div>

      {/* Modal de Compartilhamento com Telão */}
      <TelaoModal
        isOpen={isTelaoModalOpen}
        onClose={() => setIsTelaoModalOpen(false)}
        videoTrack={videoTrack}
      />
    </>
  );
};


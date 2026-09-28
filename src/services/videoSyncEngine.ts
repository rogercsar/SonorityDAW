import { VideoTrackData } from '../types/daw';
import { audioEngine } from './audioEngine';
import { telaoSyncService } from './telaoSyncService';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export interface VideoSyncStatus {
  dawTime: number;
  videoTime: number;
  driftMs: number;
  isLocked: boolean;
  isPlaying: boolean;
  isReady: boolean;
}

export class VideoSyncEngine {
  private static instance: VideoSyncEngine;

  private videoTrack: VideoTrackData | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private ytPlayer: any = null;
  private ytReady: boolean = false;
  private isSeeking: boolean = false;
  private lastSeekTimestamp: number = 0;

  // Listeners de atualização de status
  private statusListeners: Set<(status: VideoSyncStatus) => void> = new Set();
  private unsubscribeAudioEngine: (() => void) | null = null;

  private constructor() {
    // Inscreve no motor de áudio mestre da DAW
    this.unsubscribeAudioEngine = audioEngine.addTimeUpdateListener((dawTime) => {
      this.handleMasterClockTick(dawTime);
    });
  }

  public static getInstance(): VideoSyncEngine {
    if (!VideoSyncEngine.instance) {
      VideoSyncEngine.instance = new VideoSyncEngine();
    }
    return VideoSyncEngine.instance;
  }

  // --- YouTube IFrame API Loader ---
  public loadYouTubeAPI(): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') return resolve();

      if (window.YT && window.YT.Player) {
        this.ytReady = true;
        return resolve();
      }

      const existingScript = document.getElementById('youtube-iframe-api');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
      }

      const previousOnReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (previousOnReady) previousOnReady();
        this.ytReady = true;
        resolve();
      };

      // Fallback de timeout caso a API demore ou já esteja injetada
      const checkInterval = setInterval(() => {
        if (window.YT && window.YT.Player) {
          clearInterval(checkInterval);
          this.ytReady = true;
          resolve();
        }
      }, 100);

      setTimeout(() => {
        clearInterval(checkInterval);
        resolve();
      }, 5000);
    });
  }

  /**
   * Extrai o ID do vídeo de links comuns do YouTube.
   */
  public parseYouTubeId(input: string): string | null {
    if (!input) return null;
    const trimmed = input.trim();
    
    // Se já for um ID de 11 caracteres alfanuméricos com traço ou sublinhado
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
      return trimmed;
    }

    // Padrões de URL do YouTube
    const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/;
    const match = trimmed.match(regExp);
    return match ? match[1] : null;
  }

  // --- Configuração e Atribuição de Trilha ---
  public setVideoTrack(track: VideoTrackData | null) {
    this.videoTrack = track;
    if (track) {
      this.applyVolumeAndMute();
    }
    telaoSyncService.broadcastState({
      videoTrack: track,
      currentTime: audioEngine.getCurrentTime(),
      isPlaying: audioEngine.getIsPlaying(),
      isLooping: Boolean(track?.isLooping),
      speed: 1.0,
    }, true);
  }

  public getVideoTrack(): VideoTrackData | null {
    return this.videoTrack;
  }

  // --- Registro de Elementos de Reprodução ---
  public registerVideoElement(el: HTMLVideoElement | null) {
    this.videoElement = el;
    if (el && this.videoTrack) {
      this.applyVolumeAndMute();
      const targetTime = this.calculateTargetVideoTime(audioEngine.getCurrentTime());
      el.currentTime = targetTime;
    }
  }

  public registerYTPlayer(player: any) {
    this.ytPlayer = player;
    if (player && this.videoTrack) {
      this.applyVolumeAndMute();
      const targetTime = this.calculateTargetVideoTime(audioEngine.getCurrentTime());
      try {
        player.seekTo(targetTime, true);
        if (audioEngine.getIsPlaying()) {
          player.playVideo();
        } else {
          player.pauseVideo();
        }
      } catch {}
    }
  }

  // --- Volume e Mute ---
  public setVolume(vol: number) {
    if (this.videoTrack) {
      this.videoTrack.volume = Math.max(0, Math.min(1, vol));
    }
    this.applyVolumeAndMute();
  }

  public setMuted(muted: boolean) {
    if (this.videoTrack) {
      this.videoTrack.isMuted = muted;
    }
    this.applyVolumeAndMute();
  }

  private applyVolumeAndMute() {
    if (!this.videoTrack) return;
    const vol = this.videoTrack.isMuted ? 0 : this.videoTrack.volume;

    if (this.videoElement) {
      this.videoElement.volume = vol;
      this.videoElement.muted = this.videoTrack.isMuted;
    }

    if (this.ytPlayer) {
      try {
        if (this.videoTrack.isMuted) {
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(vol * 100));
        }
      } catch {}
    }
  }

  // --- Cálculo de Tempo Mestre ---
  private calculateTargetVideoTime(dawTime: number): number {
    if (!this.videoTrack) return 0;
    const offset = this.videoTrack.startTime || 0;
    const videoTime = dawTime - offset;
    if (videoTime < 0) return 0;

    const duration = this.videoTrack.duration || (this.videoElement?.duration ?? 0);
    if (this.videoTrack.isLooping && duration > 0) {
      return videoTime % duration;
    }
    return Math.max(0, videoTime);
  }

  // --- Ações de Transporte da DAW ---
  public onDAWPlay(dawTime: number) {
    if (!this.videoTrack) return;
    const targetVideoTime = this.calculateTargetVideoTime(dawTime);
    this.isSeeking = false;

    // Notifica telões externos de reprodução imediata
    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: targetVideoTime,
      isPlaying: true,
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    }, true);

    // Vídeo Local HTML5
    if (this.videoElement) {
      this.videoElement.currentTime = targetVideoTime;
      this.videoElement.play().catch((err) => {
        console.warn('[VideoSync] Autoplay bloqueado ou aguardando interação:', err);
      });
    }

    // YouTube Player
    if (this.ytPlayer && typeof this.ytPlayer.playVideo === 'function') {
      try {
        this.ytPlayer.seekTo(targetVideoTime, true);
        this.ytPlayer.playVideo();
      } catch (err) {
        console.warn('[VideoSync] Erro ao iniciar YouTube:', err);
      }
    }
  }

  public onDAWPause() {
    this.isSeeking = false;
    const targetVideoTime = this.calculateTargetVideoTime(audioEngine.getCurrentTime());

    // Notifica telões externos de pausa imediata
    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: targetVideoTime,
      isPlaying: false,
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    }, true);

    if (this.videoElement && !this.videoElement.paused) {
      this.videoElement.pause();
    }
    if (this.ytPlayer && typeof this.ytPlayer.pauseVideo === 'function') {
      try {
        this.ytPlayer.pauseVideo();
      } catch {}
    }
  }

  public onDAWStop() {
    this.onDAWPause();
    const targetVideoTime = this.calculateTargetVideoTime(0);

    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: 0,
      isPlaying: false,
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    }, true);

    if (this.videoElement) {
      this.videoElement.currentTime = targetVideoTime;
    }
    if (this.ytPlayer && typeof this.ytPlayer.seekTo === 'function') {
      try {
        this.ytPlayer.seekTo(targetVideoTime, true);
      } catch {}
    }
  }

  public onDAWSeek(dawTime: number, isPlaying: boolean) {
    if (!this.videoTrack) return;
    const targetVideoTime = this.calculateTargetVideoTime(dawTime);
    this.lastSeekTimestamp = Date.now();
    this.isSeeking = true;

    // Notifica telões externos de posicionamento imediato
    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: targetVideoTime,
      isPlaying,
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    }, true);

    // HTML5 Video
    if (this.videoElement) {
      this.videoElement.currentTime = targetVideoTime;
      if (isPlaying && this.videoElement.paused) {
        this.videoElement.play().catch(() => {});
      }
    }

    // YouTube Player
    if (this.ytPlayer && typeof this.ytPlayer.seekTo === 'function') {
      try {
        this.ytPlayer.seekTo(targetVideoTime, true);
        if (isPlaying) {
          this.ytPlayer.playVideo();
        } else {
          this.ytPlayer.pauseVideo();
        }
      } catch {}
    }

    setTimeout(() => {
      this.isSeeking = false;
    }, 120);
  }

  public onDAWTick(dawTime: number, isPlayingOverride?: boolean) {
    this.handleMasterClockTick(dawTime, isPlayingOverride);
  }

  // --- Rotina Rigorosa de Correção de Desincronização (Drift Correction) ---
  private handleMasterClockTick(dawTime: number, isPlayingOverride?: boolean) {
    if (!this.videoTrack) return;

    const isDawPlaying = isPlayingOverride !== undefined ? isPlayingOverride : audioEngine.getIsPlaying();
    const targetVideoTime = this.calculateTargetVideoTime(dawTime);
    let currentVideoTime = 0;
    let drift = 0;
    let isReady = false;

    // Evita drift correction imediatamente durante ou logo após um scrubbing / seek manual
    const timeSinceSeek = Date.now() - this.lastSeekTimestamp;
    const canCorrect = !this.isSeeking && timeSinceSeek > 250;

    // 1. Tratamento para vídeo local HTML5
    if (this.videoTrack.sourceType === 'local' || this.videoTrack.sourceType === 'url') {
      if (this.videoElement) {
        isReady = this.videoElement.readyState >= 2;
        currentVideoTime = this.videoElement.currentTime;
        drift = currentVideoTime - targetVideoTime;

        if (isDawPlaying) {
          // Garante que o vídeo está tocando
          if (this.videoElement.paused && isReady) {
            this.videoElement.play().catch(() => {});
          }

          // Se a diferença for superior a 80ms (aprox. 2.4 frames em 30fps), corrige imediatamente
          if (canCorrect && Math.abs(drift) > 0.08) {
            this.videoElement.currentTime = targetVideoTime;
          }
        } else {
          // Se a DAW está pausada e o vídeo ainda está tocando ou fora de posição
          if (!this.videoElement.paused) {
            this.videoElement.pause();
          }
          if (canCorrect && Math.abs(drift) > 0.04) {
            this.videoElement.currentTime = targetVideoTime;
          }
        }
      }
    }

    // 2. Tratamento para YouTube
    else if (this.videoTrack.sourceType === 'youtube' && this.ytPlayer) {
      try {
        if (typeof this.ytPlayer.getCurrentTime === 'function') {
          currentVideoTime = this.ytPlayer.getCurrentTime() || 0;
          drift = currentVideoTime - targetVideoTime;
          const playerState = typeof this.ytPlayer.getPlayerState === 'function' ? this.ytPlayer.getPlayerState() : -1;
          isReady = playerState !== -1;

          if (isDawPlaying) {
            // Player state 1 = PLAYING
            if (playerState !== 1 && playerState !== 3) { // 3 = BUFFERING
              this.ytPlayer.playVideo();
            }

            // Drift correction para YouTube: limiar de 120ms para estabilidade de streaming
            if (canCorrect && Math.abs(drift) > 0.12) {
              this.ytPlayer.seekTo(targetVideoTime, true);
            }
          } else {
            if (playerState === 1) {
              this.ytPlayer.pauseVideo();
            }
            if (canCorrect && Math.abs(drift) > 0.06) {
              this.ytPlayer.seekTo(targetVideoTime, true);
            }
          }
        }
      } catch (err) {
        // Ignora erros temporários se o iframe do YouTube estiver recarregando
      }
    }

    // Notifica listeners de telemetria da interface
    const driftMs = Math.round(drift * 1000);
    const isLocked = Math.abs(driftMs) <= 100;

    const status: VideoSyncStatus = {
      dawTime,
      videoTime: currentVideoTime,
      driftMs,
      isLocked,
      isPlaying: isDawPlaying,
      isReady,
    };

    // Atualiza telões com controle de taxa integrado
    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: currentVideoTime,
      isPlaying: isDawPlaying,
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    });

    this.statusListeners.forEach((listener) => {
      try {
        listener(status);
      } catch {}
    });
  }

  // --- Subscriptions ---
  public subscribeStatus(listener: (status: VideoSyncStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public destroy() {
    if (this.unsubscribeAudioEngine) {
      this.unsubscribeAudioEngine();
      this.unsubscribeAudioEngine = null;
    }
    this.statusListeners.clear();
    this.videoElement = null;
    this.ytPlayer = null;
  }
}

export const videoSyncEngine = VideoSyncEngine.getInstance();

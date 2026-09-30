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
  private videoTracks: Map<string, VideoTrackData> = new Map();
  private videoElements: Map<string, HTMLVideoElement> = new Map();
  private ytPlayers: Map<string, any> = new Map();
  private videoElement: HTMLVideoElement | null = null;
  private ytPlayer: any = null;
  private ytReady: boolean = false;
  private isSeeking: boolean = false;
  private lastSeekTimestamp: number = 0;
  private lastVideoCorrectionTimestamp = 0;
  private lastYouTubeCorrectionTimestamp = 0;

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
  public setVideoTracks(tracks: VideoTrackData[]) {
    this.videoTracks.clear();
    tracks.forEach((t) => this.videoTracks.set(t.id, t));
    this.videoTrack = tracks[0] || null;
    this.applyVolumeAndMute();
    const dawTime = audioEngine.getCurrentTime();
    telaoSyncService.broadcastState({
      videoTrack: this.videoTrack,
      currentTime: this.calculateTargetVideoTime(dawTime),
      isPlaying: audioEngine.getIsPlaying() && this.isVideoActiveAt(dawTime),
      isLooping: Boolean(this.videoTrack?.isLooping),
      speed: 1.0,
    }, true);
  }

  public setVideoTrack(track: VideoTrackData | null) {
    if (track) {
      this.videoTracks.set(track.id, track);
      this.videoTrack = track;
    } else {
      this.videoTracks.clear();
      this.videoTrack = null;
    }
    const dawTime = audioEngine.getCurrentTime();
    if (track) {
      this.applyVolumeAndMute();
    }
    telaoSyncService.broadcastState({
      videoTrack: track,
      currentTime: this.calculateTargetVideoTime(dawTime),
      isPlaying: audioEngine.getIsPlaying() && this.isVideoActiveAt(dawTime),
      isLooping: Boolean(track?.isLooping),
      speed: 1.0,
    }, true);
  }

  public getVideoTrack(): VideoTrackData | null {
    return this.videoTrack;
  }

  public getVideoTracks(): VideoTrackData[] {
    return Array.from(this.videoTracks.values());
  }

  // --- Registro de Elementos de Reprodução ---
  public registerVideoElement(el: HTMLVideoElement | null, trackId?: string) {
    if (trackId) {
      if (el) this.videoElements.set(trackId, el);
      else this.videoElements.delete(trackId);
    }
    this.videoElement = el;
    const targetTrack = (trackId && this.videoTracks.get(trackId)) || this.videoTrack;
    if (el && targetTrack) {
      this.applyVolumeAndMute(trackId);
      const targetTime = this.calculateTargetVideoTimeForTrack(targetTrack, audioEngine.getCurrentTime());
      el.currentTime = targetTime;
    }
  }

  public unregisterVideoElement(trackId: string) {
    this.videoElements.delete(trackId);
    this.ytPlayers.delete(trackId);
    this.videoTracks.delete(trackId);
  }

  public registerYTPlayer(player: any, trackId?: string) {
    if (trackId) {
      if (player) this.ytPlayers.set(trackId, player);
      else this.ytPlayers.delete(trackId);
    }
    this.ytPlayer = player;
    const targetTrack = (trackId && this.videoTracks.get(trackId)) || this.videoTrack;
    if (player && targetTrack) {
      this.applyVolumeAndMute(trackId);
      const dawTime = audioEngine.getCurrentTime();
      const targetTime = this.calculateTargetVideoTimeForTrack(targetTrack, dawTime);
      try {
        player.seekTo(targetTime, true);
        if (audioEngine.getIsPlaying() && this.isVideoActiveAtForTrack(targetTrack, dawTime)) {
          player.playVideo();
        } else {
          player.pauseVideo();
        }
      } catch {}
    }
  }

  // --- Volume e Mute ---
  public setVolume(vol: number, trackId?: string) {
    const target = trackId ? this.videoTracks.get(trackId) : this.videoTrack;
    if (target) {
      target.volume = Math.max(0, Math.min(1, vol));
    }
    this.applyVolumeAndMute(trackId);
  }

  public setMuted(muted: boolean, trackId?: string) {
    const target = trackId ? this.videoTracks.get(trackId) : this.videoTrack;
    if (target) {
      target.isMuted = muted;
    }
    this.applyVolumeAndMute(trackId);
  }

  private applyVolumeAndMute(trackId?: string) {
    const applyToSingle = (track: VideoTrackData) => {
      const vol = track.isMuted ? 0 : track.volume;
      const el = this.videoElements.get(track.id) || (this.videoTrack?.id === track.id ? this.videoElement : null);
      if (el) {
        el.volume = vol;
        el.muted = track.isMuted;
      }
      const yt = this.ytPlayers.get(track.id) || (this.videoTrack?.id === track.id ? this.ytPlayer : null);
      if (yt) {
        try {
          if (track.isMuted) {
            yt.mute();
          } else {
            yt.unMute();
            yt.setVolume(Math.round(vol * 100));
          }
        } catch {}
      }
    };

    if (trackId && this.videoTracks.has(trackId)) {
      applyToSingle(this.videoTracks.get(trackId)!);
    } else {
      this.videoTracks.forEach((t) => applyToSingle(t));
      if (this.videoTrack) applyToSingle(this.videoTrack);
    }
  }

  // --- Cálculo de Tempo Mestre ---
  private calculateTargetVideoTime(dawTime: number): number {
    return this.calculateTargetVideoTimeForTrack(this.videoTrack, dawTime);
  }

  private calculateTargetVideoTimeForTrack(track: VideoTrackData | null, dawTime: number): number {
    if (!track) return 0;
    const offset = track.startTime || 0;
    const videoTime = dawTime - offset;
    if (videoTime < 0) return 0;

    const el = this.videoElements.get(track.id) || this.videoElement;
    const duration = track.duration || (el?.duration ?? 0);
    if (track.isLooping && duration > 0) {
      return videoTime % duration;
    }
    return Math.max(0, duration > 0 ? Math.min(videoTime, duration) : videoTime);
  }

  private isVideoActiveAt(dawTime: number): boolean {
    return this.isVideoActiveAtForTrack(this.videoTrack, dawTime);
  }

  private isVideoActiveAtForTrack(track: VideoTrackData | null, dawTime: number): boolean {
    if (!track) return false;
    const elapsed = dawTime - (track.startTime || 0);
    if (elapsed < 0) return false;
    const el = this.videoElements.get(track.id) || this.videoElement;
    const duration = track.duration || (el?.duration ?? 0);
    return Boolean(track.isLooping || !duration || elapsed < duration);
  }

  // --- Ações de Transporte da DAW ---
  public onDAWPlay(dawTime: number) {
    this.isSeeking = false;
    if (!this.videoTrack && this.videoTracks.size === 0) return;

    // Telão broadcast para o vídeo principal
    if (this.videoTrack) {
      const targetVideoTime = this.calculateTargetVideoTime(dawTime);
      const shouldPlay = this.isVideoActiveAt(dawTime);
      telaoSyncService.broadcastState({
        videoTrack: this.videoTrack,
        currentTime: targetVideoTime,
        isPlaying: shouldPlay,
        isLooping: Boolean(this.videoTrack?.isLooping),
        speed: 1.0,
      }, true);
    }

    // Play all registered HTML5 videos
    const tracksToSync = this.videoTracks.size > 0 ? Array.from(this.videoTracks.values()) : (this.videoTrack ? [this.videoTrack] : []);
    tracksToSync.forEach((track) => {
      const shouldPlay = this.isVideoActiveAtForTrack(track, dawTime);
      const targetTime = this.calculateTargetVideoTimeForTrack(track, dawTime);
      const el = this.videoElements.get(track.id) || (this.videoTrack?.id === track.id ? this.videoElement : null);
      if (el) {
        if (shouldPlay) {
          el.currentTime = targetTime;
          el.play().catch(() => {});
        } else {
          el.pause();
          el.currentTime = targetTime;
        }
      }
      const yt = this.ytPlayers.get(track.id) || (this.videoTrack?.id === track.id ? this.ytPlayer : null);
      if (yt && typeof yt.playVideo === 'function') {
        try {
          yt.seekTo(targetTime, true);
          if (shouldPlay) yt.playVideo();
          else yt.pauseVideo();
        } catch {}
      }
    });
  }

  public onDAWPause() {
    this.isSeeking = false;
    const dawTime = audioEngine.getCurrentTime();
    if (this.videoTrack) {
      telaoSyncService.broadcastState({
        videoTrack: this.videoTrack,
        currentTime: this.calculateTargetVideoTime(dawTime),
        isPlaying: false,
        isLooping: Boolean(this.videoTrack?.isLooping),
        speed: 1.0,
      }, true);
    }

    this.videoElements.forEach((el) => {
      if (!el.paused) el.pause();
      el.playbackRate = 1;
    });
    if (this.videoElement && !this.videoElement.paused) this.videoElement.pause();

    this.ytPlayers.forEach((yt) => {
      try { if (typeof yt.pauseVideo === 'function') yt.pauseVideo(); } catch {}
    });
    if (this.ytPlayer && typeof this.ytPlayer.pauseVideo === 'function') {
      try { this.ytPlayer.pauseVideo(); } catch {}
    }
  }
  public onDAWStop() {
    this.onDAWPause();

    if (this.videoTrack) {
      telaoSyncService.broadcastState({
        videoTrack: this.videoTrack,
        currentTime: 0,
        isPlaying: false,
        isLooping: Boolean(this.videoTrack?.isLooping),
        speed: 1.0,
      }, true);
    }

    const tracksToSync = this.videoTracks.size > 0 ? Array.from(this.videoTracks.values()) : (this.videoTrack ? [this.videoTrack] : []);
    tracksToSync.forEach((track) => {
      const targetVideoTime = this.calculateTargetVideoTimeForTrack(track, 0);
      const el = this.videoElements.get(track.id) || (this.videoTrack?.id === track.id ? this.videoElement : null);
      if (el) el.currentTime = targetVideoTime;
      const yt = this.ytPlayers.get(track.id) || (this.videoTrack?.id === track.id ? this.ytPlayer : null);
      if (yt && typeof yt.seekTo === 'function') {
        try { yt.seekTo(targetVideoTime, true); } catch {}
      }
    });
  }

  public onDAWSeek(dawTime: number, isPlaying: boolean) {
    if (!this.videoTrack && this.videoTracks.size === 0) return;
    this.lastSeekTimestamp = Date.now();
    this.isSeeking = true;

    if (this.videoTrack) {
      const targetVideoTime = this.calculateTargetVideoTime(dawTime);
      const shouldPlay = isPlaying && this.isVideoActiveAt(dawTime);
      telaoSyncService.broadcastState({
        videoTrack: this.videoTrack,
        currentTime: targetVideoTime,
        isPlaying: shouldPlay,
        isLooping: Boolean(this.videoTrack?.isLooping),
        speed: 1.0,
      }, true);
    }

    const tracksToSync = this.videoTracks.size > 0 ? Array.from(this.videoTracks.values()) : (this.videoTrack ? [this.videoTrack] : []);
    tracksToSync.forEach((track) => {
      const targetVideoTime = this.calculateTargetVideoTimeForTrack(track, dawTime);
      const shouldPlay = isPlaying && this.isVideoActiveAtForTrack(track, dawTime);
      const el = this.videoElements.get(track.id) || (this.videoTrack?.id === track.id ? this.videoElement : null);
      if (el) {
        el.currentTime = targetVideoTime;
        if (shouldPlay && el.paused) el.play().catch(() => {});
        else if (!shouldPlay && !el.paused) el.pause();
      }
      const yt = this.ytPlayers.get(track.id) || (this.videoTrack?.id === track.id ? this.ytPlayer : null);
      if (yt && typeof yt.seekTo === 'function') {
        try {
          yt.seekTo(targetVideoTime, true);
          if (shouldPlay) yt.playVideo();
          else yt.pauseVideo();
        } catch {}
      }
    });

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
    const shouldPlay = isDawPlaying && this.isVideoActiveAt(dawTime);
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

        if (shouldPlay) {
          // Garante que o vídeo está tocando
          if (this.videoElement.paused && isReady) {
            this.videoElement.play().catch(() => {});
          }

          const now = Date.now();
          if (canCorrect && Math.abs(drift) > 0.5 && now - this.lastVideoCorrectionTimestamp > 500) {
            this.videoElement.currentTime = targetVideoTime;
            this.videoElement.playbackRate = 1;
            this.lastVideoCorrectionTimestamp = now;
          } else if (canCorrect) {
            const correctedRate = Math.max(0.97, Math.min(1.03, 1 - drift * 0.04));
            if (Math.abs(this.videoElement.playbackRate - correctedRate) > 0.005) {
              this.videoElement.playbackRate = correctedRate;
            }
          }
        } else {
          // Se a DAW está pausada e o vídeo ainda está tocando ou fora de posição
          if (!this.videoElement.paused) {
            this.videoElement.pause();
          }
          this.videoElement.playbackRate = 1;
          if (canCorrect && Math.abs(drift) > 0.04 && Date.now() - this.lastVideoCorrectionTimestamp > 500) {
            this.videoElement.currentTime = targetVideoTime;
            this.lastVideoCorrectionTimestamp = Date.now();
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

          if (shouldPlay) {
            // Player state 1 = PLAYING
            const now = Date.now();
            if (playerState !== 1 && playerState !== 3 && now - this.lastYouTubeCorrectionTimestamp > 1000) { // 3 = BUFFERING
              this.ytPlayer.playVideo();
              this.lastYouTubeCorrectionTimestamp = now;
            }

            if (canCorrect && Math.abs(drift) > 1.0 && now - this.lastYouTubeCorrectionTimestamp > 1000) {
              this.ytPlayer.seekTo(targetVideoTime, true);
              this.lastYouTubeCorrectionTimestamp = now;
            }
          } else {
            if (playerState === 1) {
              this.ytPlayer.pauseVideo();
            }
            if (canCorrect && Math.abs(drift) > 0.25 && Date.now() - this.lastYouTubeCorrectionTimestamp > 1000) {
              this.ytPlayer.seekTo(targetVideoTime, true);
              this.lastYouTubeCorrectionTimestamp = Date.now();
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
      currentTime: targetVideoTime,
      isPlaying: shouldPlay,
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

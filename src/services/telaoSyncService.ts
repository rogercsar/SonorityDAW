/**
 * telaoSyncService.ts
 * Serviço de sincronização em tempo real do Monitor de Vídeo / VS com o Telão / Telões externos.
 * 
 * Funciona de duas maneiras simultâneas:
 * 1. BroadcastChannel local: Latência ~0ms para janelas popout na mesma máquina (segundo monitor / projetor HDMI).
 * 2. Supabase Realtime Broadcast: Transmissão via WebSocket na rede local / internet para OUTRA máquina conectada ao telão.
 */

import { supabase, isSupabaseConfigured } from './supabase';
import { VideoTrackData } from '../types/daw';

export interface TelaoSyncState {
  videoTrack: VideoTrackData | null;
  currentTime: number;
  isPlaying: boolean;
  isLooping: boolean;
  speed: number;
  timestamp: number;
}

type SyncListener = (state: TelaoSyncState) => void;
type ConnectionListener = (connectedClients: number) => void;

class TelaoSyncService {
  private static instance: TelaoSyncService;
  private broadcastChannel: BroadcastChannel | null = null;
  private realtimeChannel: any = null;
  private listeners: Set<SyncListener> = new Set();
  private connectionListeners: Set<ConnectionListener> = new Set();
  private lastState: TelaoSyncState | null = null;
  private activeClients = 0;
  private lastBroadcastTime = 0;

  private constructor() {
    // 1. Canal local BroadcastChannel
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel('sonority_telao_sync');
        this.broadcastChannel.onmessage = (event) => {
          if (event.data?.type === 'SYNC_STATE') {
            this.handleIncomingState(event.data.payload);
          } else if (event.data?.type === 'CLIENT_JOINED') {
            this.activeClients++;
            this.notifyConnectionListeners();
            if (this.lastState) {
              this.broadcastChannel?.postMessage({
                type: 'SYNC_STATE',
                payload: this.lastState,
              });
            }
          }
        };
      } catch (err) {
        console.warn('[TelaoSyncService] BroadcastChannel indisponível:', err);
      }
    }

    // 2. Supabase Realtime Channel
    if (isSupabaseConfigured) {
      try {
        this.realtimeChannel = supabase.channel('sonority_telao_stream', {
          config: { broadcast: { self: false } },
        });

        this.realtimeChannel
          .on('broadcast', { event: 'sync' }, (event: any) => {
            if (event.payload) {
              this.handleIncomingState(event.payload);
            }
          })
          .on('broadcast', { event: 'join' }, () => {
            this.activeClients++;
            this.notifyConnectionListeners();
            if (this.lastState) {
              this.realtimeChannel?.send({
                type: 'broadcast',
                event: 'sync',
                payload: this.lastState,
              });
            }
          })
          .subscribe();
      } catch (err) {
        console.warn('[TelaoSyncService] Erro ao conectar canal Supabase Realtime:', err);
      }
    }
  }

  public static getInstance(): TelaoSyncService {
    if (!TelaoSyncService.instance) {
      TelaoSyncService.instance = new TelaoSyncService();
    }
    return TelaoSyncService.instance;
  }

  /**
   * Transmite o estado atual de reprodução do vídeo para todos os telões (locais e remotos)
   */
  public broadcastState(state: Omit<TelaoSyncState, 'timestamp'>, force = false): void {
    const now = Date.now();
    // Limita a frequência de broadcast continuo para ~8 atualizações/segundo, exceto se for evento de play/pause/seek forçado
    if (!force && now - this.lastBroadcastTime < 120) {
      return;
    }
    this.lastBroadcastTime = now;

    const fullState: TelaoSyncState = {
      ...state,
      timestamp: now,
    };
    this.lastState = fullState;

    // 1. Envia no canal local
    try {
      this.broadcastChannel?.postMessage({
        type: 'SYNC_STATE',
        payload: fullState,
      });
    } catch {}

    // 2. Envia no canal de rede Supabase
    try {
      if (this.realtimeChannel) {
        this.realtimeChannel.send({
          type: 'broadcast',
          event: 'sync',
          payload: fullState,
        });
      }
    } catch {}
  }

  /**
   * Anuncia a presença de um telão receptor na rede
   */
  public notifyTelaoJoined(): void {
    try {
      this.broadcastChannel?.postMessage({ type: 'CLIENT_JOINED' });
    } catch {}

    try {
      if (this.realtimeChannel) {
        this.realtimeChannel.send({
          type: 'broadcast',
          event: 'join',
          payload: { clientType: 'telao', joinedAt: Date.now() },
        });
      }
    } catch {}
  }

  private handleIncomingState(state: TelaoSyncState): void {
    this.lastState = state;
    this.listeners.forEach((fn) => {
      try { fn(state); } catch {}
    });
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    if (this.lastState) {
      listener(this.lastState);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onConnectionsChange(listener: ConnectionListener): () => void {
    this.connectionListeners.add(listener);
    listener(this.activeClients);
    return () => {
      this.connectionListeners.delete(listener);
    };
  }

  private notifyConnectionListeners(): void {
    this.connectionListeners.forEach((fn) => {
      try { fn(this.activeClients); } catch {}
    });
  }

  public getLastState(): TelaoSyncState | null {
    return this.lastState;
  }
}

export const telaoSyncService = TelaoSyncService.getInstance();

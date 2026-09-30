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

export function createTelaoRoomId(): string {
  const cryptoApi = typeof globalThis !== 'undefined'
    ? globalThis.crypto as Crypto & { randomUUID?: () => string }
    : undefined;
  let randomId: string;
  if (cryptoApi?.randomUUID) {
    randomId = cryptoApi.randomUUID().replace(/-/g, '');
  } else if (cryptoApi?.getRandomValues) {
    randomId = Array.from(cryptoApi.getRandomValues(new Uint8Array(16)))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } else {
    randomId = `${Date.now()}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  }
  return `studio-${randomId}`;
}

class TelaoSyncService {
  private static instance: TelaoSyncService;
  private broadcastChannel: BroadcastChannel | null = null;
  private realtimeChannel: any = null;
  private listeners: Set<SyncListener> = new Set();
  private connectionListeners: Set<ConnectionListener> = new Set();
  private lastState: TelaoSyncState | null = null;
  private activeClients = 0;
  private lastBroadcastTime = 0;
  private currentRoomId = 'main';
  private clientRole: 'studio' | 'telao' = 'studio';
  private readonly clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  private localPresenceTimer: number | null = null;
  private peerHeartbeats = new Map<string, { seenAt: number; clientType: 'studio' | 'telao' }>();

  private constructor() {
    let initialRoom = 'main';
    if (typeof window !== 'undefined') {
      try {
        const urlRoom = new URLSearchParams(window.location.search).get('room');
        this.clientRole = new URLSearchParams(window.location.search).get('view') === 'telao' ? 'telao' : 'studio';
        if (urlRoom) {
          initialRoom = urlRoom.trim().toLowerCase();
        } else {
          let saved = localStorage.getItem('sonority_telao_room');
          if (!saved) {
            saved = createTelaoRoomId();
            localStorage.setItem('sonority_telao_room', saved);
          }
          initialRoom = saved;
        }
      } catch {}
    }
    this.connectToRoom(initialRoom);
  }

  public static getInstance(): TelaoSyncService {
    if (!TelaoSyncService.instance) {
      TelaoSyncService.instance = new TelaoSyncService();
    }
    return TelaoSyncService.instance;
  }

  /**
   * Conecta a uma sala específica de transmissão (sala exclusiva do estúdio/projeto)
   */
  public connectToRoom(roomId: string): void {
    const cleanRoom = (roomId || '').trim().toLowerCase() || 'main';
    if (this.currentRoomId === cleanRoom && (this.realtimeChannel || this.broadcastChannel)) {
      return;
    }
    this.broadcastChannel?.postMessage({ type: 'CLIENT_LEFT', clientId: this.clientId });
    if (this.localPresenceTimer !== null) {
      window.clearInterval(this.localPresenceTimer);
      this.localPresenceTimer = null;
    }
    this.peerHeartbeats.clear();
    this.setActiveClients(0);
    this.currentRoomId = cleanRoom;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('sonority_telao_room', cleanRoom);
      } catch {}
    }

    // 1. Desconecta canais anteriores
    if (this.broadcastChannel) {
      try { this.broadcastChannel.close(); } catch {}
      this.broadcastChannel = null;
    }
    if (this.realtimeChannel) {
      try { this.realtimeChannel.unsubscribe(); } catch {}
      this.realtimeChannel = null;
    }

    // 2. Conecta canal local BroadcastChannel específico da sala
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel(`sonority_telao_sync_${cleanRoom}`);
        this.broadcastChannel.onmessage = (event) => {
          if (event.data?.type === 'SYNC_STATE') {
            this.handleIncomingState(event.data.payload);
          } else if (event.data?.type === 'CLIENT_PING' && event.data.clientId !== this.clientId) {
            this.peerHeartbeats.set(event.data.clientId, {
              seenAt: Date.now(),
              clientType: event.data.clientType === 'telao' ? 'telao' : 'studio',
            });
            if (isSupabaseConfigured) this.updateRealtimePresenceCount();
            else this.updateLocalPresenceCount();
            if (event.data.clientType === 'telao') this.publishLastStateLocally();
          } else if (event.data?.type === 'CLIENT_LEFT') {
            this.peerHeartbeats.delete(event.data.clientId);
            if (isSupabaseConfigured) this.updateRealtimePresenceCount();
            else this.updateLocalPresenceCount();
          } else if (event.data?.type === 'CLIENT_JOINED') {
            this.publishLastStateLocally();
          }
        };
      } catch (err) {
        console.warn('[TelaoSyncService] BroadcastChannel indisponível:', err);
      }
    }

    if (isSupabaseConfigured) {
      try {
        this.realtimeChannel = supabase.channel(`telao_stream_${cleanRoom}`, {
          config: {
            broadcast: { self: false },
            presence: { key: this.clientId },
          },
        });

        this.realtimeChannel
          .on('broadcast', { event: 'sync' }, (event: any) => {
            if (event.payload) this.handleIncomingState(event.payload);
          })
          .on('presence', { event: 'sync' }, () => this.updateRealtimePresenceCount())
          .on('presence', { event: 'join' }, (event: any) => {
            this.updateRealtimePresenceCount();
            if (event.newPresences?.some((presence: any) => presence.clientType === 'telao')) {
              this.publishLastStateRemotely();
            }
          })
          .on('presence', { event: 'leave' }, () => this.updateRealtimePresenceCount())
          .subscribe((status: string) => {
            if (status === 'SUBSCRIBED') {
              this.trackRealtimePresence();
              this.updateRealtimePresenceCount();
            }
          });
      } catch (err) {
        console.warn('[TelaoSyncService] Erro ao conectar canal Supabase Realtime:', err);
      }
    }

    this.localPresenceTimer = window.setInterval(() => {
      this.broadcastLocalPresence();
      this.expireLocalPresence();
    }, 5000);
    this.broadcastLocalPresence();
  }

  public getRoomId(): string {
    return this.currentRoomId;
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

    // A mensagem contém somente metadados e relógio; o arquivo de vídeo permanece no Storage.
    try {
      this.broadcastChannel?.postMessage({
        type: 'SYNC_STATE',
        payload: fullState,
      });
    } catch {}

    this.publishStateRemotely(fullState);
  }

  private publishStateRemotely(state: TelaoSyncState): void {
    try {
      this.realtimeChannel?.send({
          type: 'broadcast',
          event: 'sync',
          payload: state,
      });
    } catch {}
  }

  private publishLastStateLocally(): void {
    if (!this.lastState) return;
    this.broadcastChannel?.postMessage({ type: 'SYNC_STATE', payload: this.lastState });
  }

  private publishLastStateRemotely(): void {
    if (this.lastState) this.publishStateRemotely(this.lastState);
  }

  private broadcastLocalPresence(): void {
    this.broadcastChannel?.postMessage({
      type: 'CLIENT_PING',
      clientId: this.clientId,
      clientType: this.clientRole,
      timestamp: Date.now(),
    });
  }

  private expireLocalPresence(): void {
    const expiration = Date.now() - 15000;
    this.peerHeartbeats.forEach((presence, clientId) => {
      if (presence.seenAt < expiration) this.peerHeartbeats.delete(clientId);
    });
    if (!isSupabaseConfigured) this.updateLocalPresenceCount();
  }

  private updateLocalPresenceCount(): void {
    this.setActiveClients([...this.peerHeartbeats.values()].filter((presence) => presence.clientType === 'telao').length);
  }

  private updateRealtimePresenceCount(): void {
    const presenceState = this.realtimeChannel?.presenceState?.() || {};
    const telaoClientIds = new Set<string>();
    Object.values(presenceState).forEach((entries: any) => {
      if (!Array.isArray(entries)) return;
      entries.forEach((entry: any) => {
        if (entry.clientType === 'telao' && entry.clientId) telaoClientIds.add(entry.clientId);
      });
    });
    this.peerHeartbeats.forEach((presence, clientId) => {
      if (presence.clientType === 'telao') telaoClientIds.add(clientId);
    });
    this.setActiveClients(telaoClientIds.size);
  }

  private trackRealtimePresence(): void {
    this.realtimeChannel?.track({ clientId: this.clientId, clientType: this.clientRole }).catch(() => {});
  }

  private setActiveClients(count: number): void {
    if (count === this.activeClients) return;
    this.activeClients = count;
    this.notifyConnectionListeners();
  }

  /**
   * Anuncia a presença de um telão receptor na rede
   */
  public notifyTelaoJoined(): void {
    this.clientRole = 'telao';
    this.trackRealtimePresence();
    try {
      this.broadcastChannel?.postMessage({
        type: 'CLIENT_PING',
        clientId: this.clientId,
        clientType: this.clientRole,
        timestamp: Date.now(),
      });
    } catch {}

    try {
      this.publishLastStateRemotely();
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

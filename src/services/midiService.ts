/**
 * midiService.ts
 * Serviço centralizado de gerenciamento de hardware MIDI (USB & Bluetooth)
 * alimentado pela biblioteca padrão webmidi.js (v3).
 *
 * Oferece:
 * - Inicialização e detecção automática de suporte da Web MIDI API
 * - Reconexão automática em tempo real de controladores USB e Bluetooth
 * - Roteamento limpo de NoteOn, NoteOff, Pitch Bend (modulação) e Control Change (CC)
 * - Prevenção robusta de notas presas (stuck notes) e comando Panic
 */

import { WebMidi, Input, PortEvent, NoteMessageEvent, ControlChangeMessageEvent, MessageEvent } from 'webmidi';
import { isTauriDesktop } from './desktopStorage';

export interface MIDIDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  type?: 'input' | 'output';
  state?: string;
  connection?: string;
  isNative?: boolean;
  aliases?: string[];
}

export type MidiNoteOnCallback = (note: number, velocity: number, deviceId: string, channel: number) => void;
export type MidiNoteOffCallback = (note: number, deviceId: string, channel: number) => void;
export type MidiPitchBendCallback = (value: number, deviceId: string, channel: number) => void;
export type MidiControlChangeCallback = (controller: number, value: number, deviceId: string, channel: number) => void;
export type MidiDevicesChangeCallback = (devices: MIDIDeviceInfo[]) => void;

class MidiService {
  private isInitialized = false;
  private isInitializing = false;
  private initPromise: Promise<boolean> | null = null;
  private supported = typeof navigator !== 'undefined' && Boolean((navigator as any).requestMIDIAccess || (navigator as any).permissions);

  private noteOnListeners = new Set<MidiNoteOnCallback>();
  private noteOffListeners = new Set<MidiNoteOffCallback>();
  private pitchBendListeners = new Set<MidiPitchBendCallback>();
  private controlChangeListeners = new Set<MidiControlChangeCallback>();
  private devicesChangeListeners = new Set<MidiDevicesChangeCallback>();

  // Armazena as notas atualmente acionadas: "deviceId:channel:note"
  private activeNotes = new Set<string>();

  // Armazena referências dos listeners cadastrados por Input para permitir descarte limpo
  private boundInputs = new Set<string>();

  // Estado atual do pitch bend por dispositivo (valor entre -1.0 e 1.0)
  private currentPitchBend: Record<string, number> = {};

  // Dispositivos MIDI nativos descobertos via CoreMIDI (macOS) / WinMM (Windows) pelo backend Tauri
  private nativeInputs: MIDIDeviceInfo[] = [];
  private isNativeListening = false;

  // Acesso direto à Web MIDI API nativa (navigator.requestMIDIAccess) para garantir detecção de múltiplos controladores
  private rawMidiAccess: any = null;
  private boundRawInputs = new Set<string>();

  // Dispositivo MIDI de entrada ativo preferido ('all' para Omni ou ID de um controlador específico)
  private preferredInputDeviceId: string = 'all';

  // Intervalo de auto-policiamento para hotplugging de novos controladores
  private pollIntervalId: any = null;

  constructor() {
    if (isTauriDesktop()) {
      this.supported = true;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        this.preferredInputDeviceId = localStorage.getItem('sonority_preferred_midi_device') || 'all';
      }
    } catch {
      this.preferredInputDeviceId = 'all';
    }

    // Auto-iniciar em ambiente cliente se disponível
    if (typeof window !== 'undefined') {
      this.init().catch(() => {});
      this.startAutoPolling();
    }
  }

  public getPreferredInputDevice(): string {
    return this.preferredInputDeviceId;
  }

  public setPreferredInputDevice(deviceId: string) {
    const val = (deviceId || 'all').trim();
    this.preferredInputDeviceId = val;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('sonority_preferred_midi_device', val);
      }
    } catch {}
    this.notifyDevicesChange();
  }

  private startAutoPolling() {
    if (this.pollIntervalId) return;
    this.pollIntervalId = setInterval(() => {
      // 1. Re-sincroniza silenciosamente Web MIDI API se novos dispositivos foram conectados
      if (typeof (navigator as any)?.requestMIDIAccess === 'function') {
        const currentAccess = this.rawMidiAccess || (WebMidi as any)?.midiAccess;
        if (currentAccess?.inputs) {
          const ports: any[] = typeof currentAccess.inputs.values === 'function'
            ? Array.from(currentAccess.inputs.values())
            : [];
          if (ports.length === 0 && typeof currentAccess.inputs.forEach === 'function') {
            currentAccess.inputs.forEach((p: any) => ports.push(p));
          }
          let added = false;
          ports.forEach((p) => {
            if (p && !this.boundRawInputs.has(p.id)) {
              this.bindRawInputListener(p);
              added = true;
            }
          });
          if (added) this.notifyDevicesChange();
        }
      }
      // 2. Re-sincroniza WebMidi.js
      if (WebMidi.enabled && Array.isArray(WebMidi.inputs)) {
        let added = false;
        WebMidi.inputs.forEach((inp) => {
          if (!this.boundInputs.has(inp.id)) {
            this.bindInputListeners(inp);
            added = true;
          }
        });
        if (added) this.notifyDevicesChange();
      }
    }, 2000);
  }

  /**
   * Inicializa o suporte a MIDI:
   * 1. No Desktop (macOS / Windows), ativa o subsistema nativo via CoreMIDI/WinMM do Tauri.
   * 2. Na Web ou browsers com suporte, ativa o WebMidi.js.
   */
  public async init(): Promise<boolean> {
    if (this.isInitialized && (WebMidi.enabled || this.nativeInputs.length > 0)) {
      return true;
    }
    if (this.isInitializing && this.initPromise) {
      return this.initPromise;
    }

    this.isInitializing = true;
    this.initPromise = (async () => {
      try {
        if (typeof window === 'undefined') return false;

        let nativeSuccess = false;
        if (isTauriDesktop()) {
          nativeSuccess = await this.initNativeTauriMidi();
        }

        // No Desktop Tauri, habilita também WebMidi.js / requestMIDIAccess (WinRT multi-client no Windows)
        // para garantir que controladores como Oxygen 61 MKV funcionem sem conflito exclusivo WinMM.
        let webMidiSuccess = false;
        if (typeof (navigator as any)?.requestMIDIAccess === 'function') {
          try {
            if (!WebMidi.enabled) {
              try {
                await WebMidi.enable({ sysex: false });
              } catch {
                await WebMidi.enable({ sysex: true }).catch(() => {});
              }
            }
            webMidiSuccess = WebMidi.enabled;
            if (WebMidi.enabled) {
              console.info('[WebMidi.js] Web MIDI API ativada com sucesso.');
              console.info('[WebMidi.js] Entradas detectadas:', WebMidi.inputs.map((i, idx) => `[${idx}] ${i.name} (id: ${i.id}, state: ${i.state})`));

              // Se o WebMidi já enxergou as portas no Windows, libera os handles WinMM exclusivos do Rust
              // e re-vincula para que dispositivos multi-porta como Oxygen 61 MKV não fiquem bloqueados.
              if (isTauriDesktop() && WebMidi.inputs.length > 0) {
                const tauri = (window as any).__TAURI__;
                if (tauri?.invoke) {
                  await tauri.invoke('release_native_midi_ports').catch(() => null);
                  this.nativeInputs = [];
                  this.boundInputs.clear();
                }
              }

              // Limpa ouvintes antigos para evitar acúmulo
              try {
                WebMidi.removeListener('connected');
                WebMidi.removeListener('disconnected');
                WebMidi.removeListener('portschanged');
              } catch {}

              WebMidi.addListener('connected', (event: PortEvent) => {
                console.info(`[WebMidi.js] Dispositivo conectado: ${event.port.name} (${event.port.type})`);
                if (event.port.type === 'input') {
                  this.bindInputListeners(event.port as Input);
                }
                this.notifyDevicesChange();
              });

              WebMidi.addListener('disconnected', (event: PortEvent) => {
                console.warn(`[WebMidi.js] Dispositivo desconectado: ${event.port.name} (${event.port.type})`);
                if (event.port.type === 'input') {
                  this.handleDeviceDisconnected(event.port.id);
                }
                this.notifyDevicesChange();
              });

              WebMidi.addListener('portschanged', () => {
                console.info('[WebMidi.js] Portas MIDI alteradas no sistema operacional.');
                this.syncInputs();
                this.notifyDevicesChange();
              });

              this.syncInputs();
            }
          } catch (webErr) {
            console.warn('[WebMidi.js] Web MIDI inicialização:', webErr);
          }

          // 2. Acesso direto ao MIDIAccess nativo para garantir detecção de múltiplos controladores
          try {
            const rawAccess = await (navigator as any).requestMIDIAccess({ sysex: false }).catch(() =>
              (navigator as any).requestMIDIAccess({ sysex: true }).catch(() => null)
            );
            if (rawAccess) {
              this.rawMidiAccess = rawAccess;
              if (rawAccess.inputs) {
                const rawPorts = Array.from(rawAccess.inputs.values());
                console.info('[Native Web MIDI] MIDIAccess direto ativado. Portas:', rawPorts.map((p: any, idx: number) => `[${idx}] ${p.name} (id: ${p.id})`));
              }
              this.bindRawMidiAccess(rawAccess);
            }
          } catch (rawErr) {
            console.warn('[Native Web MIDI] Acesso direto:', rawErr);
          }
        }

        const success = nativeSuccess || webMidiSuccess;
        this.isInitialized = success;
        this.supported = success || isTauriDesktop();
        this.notifyDevicesChange();
        return success;
      } catch (err) {
        console.warn('[MidiService] Não foi possível ativar subsistema MIDI:', err);
        this.isInitialized = false;
        return false;
      } finally {
        this.isInitializing = false;
      }
    })();

    return this.initPromise;
  }

  /**
   * Conecta ao subsistema MIDI nativo do backend Tauri (CoreMIDI no Mac / WinMM no Windows)
   */
  private async initNativeTauriMidi(): Promise<boolean> {
    if (!isTauriDesktop()) return false;
    try {
      const tauri = (window as any).__TAURI__;
      if (!tauri?.invoke) return false;

      // 1. Carrega portas nativas de entrada do SO
      let nativePorts: Array<{ id: string; name: string; port_index: number; is_connected?: boolean; error?: string }> =
        await tauri.invoke('get_native_midi_devices');

      // Se o listener nativo em background ainda estiver conectando as portas no boot, aguarda e reconsulta
      if (!nativePorts || nativePorts.length === 0 || nativePorts.some((p) => p.is_connected === false && !p.error)) {
        await new Promise((r) => setTimeout(r, 350));
        const retried: typeof nativePorts = await tauri.invoke('get_native_midi_devices').catch(() => nativePorts);
        if (Array.isArray(retried) && retried.length > 0) {
          nativePorts = retried;
        }
      }

      this.nativeInputs = (nativePorts || []).map((p) => ({
        id: p.id,
        name: p.name,
        manufacturer: p.error ? `Ocupado/Erro: ${p.error}` : 'Hardware Nativo (CoreMIDI/WinMM)',
        type: 'input',
        state: p.is_connected === false ? 'disconnected' : 'connected',
        connection: p.is_connected === false ? 'closed' : 'open',
        isNative: true,
      }));

      // 2. Registra ouvinte global de eventos de mensagens MIDI se ainda não ativo
      if (!this.isNativeListening && tauri.event?.listen) {
        this.isNativeListening = true;
        tauri.event.listen('native-midi-event', (event: any) => {
          const payload = event?.payload;
          if (!payload) return;
          this.handleNativeMidiMessage(payload);
        });
        tauri.event.listen('native-midi-devices-changed', () => {
          console.info('[Native MIDI] Evento de alteração de portas recebido do Tauri. Atualizando entradas...');
          tauri.invoke('get_native_midi_devices').then((ports: any[]) => {
            this.nativeInputs = (ports || []).map((p) => ({
              id: p.id,
              name: p.name,
              manufacturer: p.error ? `Ocupado/Erro: ${p.error}` : 'Hardware Nativo (CoreMIDI/WinMM)',
              type: 'input' as const,
              state: p.is_connected === false ? 'disconnected' : 'connected',
              connection: p.is_connected === false ? 'closed' : 'open',
              isNative: true,
            }));
            this.notifyDevicesChange();
          }).catch(() => {});
        });
      }

      const connectedCount = this.nativeInputs.filter((d) => d.state === 'connected').length;
      console.info(`[Native MIDI] ${connectedCount}/${this.nativeInputs.length} dispositivo(s) MIDI nativo(s) conectado(s) via CoreMIDI/WinMM.`);
      return connectedCount > 0 && connectedCount === this.nativeInputs.length;
    } catch (err) {
      console.warn('[Native MIDI] Falha ao comunicar com backend MIDI nativo:', err);
      return false;
    }
  }

  /**
   * Trata mensagens NoteOn, NoteOff, PitchBend e ControlChange recebidas do CoreMIDI/WinMM
   */
  private handleNativeMidiMessage(payload: any) {
    const { event_type, device_id, channel = 1, note, velocity = 0, value = 0, controller = 0 } = payload;
    const noteKey = `${device_id}:${channel}:${note}`;

    if (event_type === 'noteon' && typeof note === 'number') {
      const vel = Math.max(0, Math.min(127, velocity));
      this.recordLastMidiEvent('WinMM', device_id, vel === 0 ? 'noteoff' : 'noteon', channel, note, vel);
      if (vel === 0) {
        this.activeNotes.delete(noteKey);
        this.dispatchNoteOff(note, device_id, channel);
      } else {
        if (this.activeNotes.has(noteKey)) {
          this.dispatchNoteOff(note, device_id, channel);
          this.activeNotes.delete(noteKey);
        }
        this.activeNotes.add(noteKey);
        this.dispatchNoteOn(note, vel, device_id, channel);
      }
    } else if (event_type === 'noteoff' && typeof note === 'number') {
      this.activeNotes.delete(noteKey);
      this.dispatchNoteOff(note, device_id, channel);
    } else if (event_type === 'pitchbend') {
      this.currentPitchBend[device_id] = typeof value === 'number' ? value : 0;
      this.dispatchPitchBend(this.currentPitchBend[device_id], device_id, channel);
    } else if (event_type === 'controlchange') {
      this.dispatchControlChange(controller, Math.round(value), device_id, channel);
    }
  }

  /**
   * Vincula ouvintes de eventos para um Input específico
   */
  private bindInputListeners(input: Input) {
    if (!input || this.boundInputs.has(input.id)) return;
    this.boundInputs.add(input.id);

    try {
      if (typeof (input as any).open === 'function' && (input as any).connection !== 'open') {
        (input as any).open().catch(() => {});
      }
      // 1. Note On
      input.addListener('noteon', (e: NoteMessageEvent) => {
        const note = e.note.number;
        // Normaliza velocidade para o padrão MIDI (0 a 127)
        const rawVel = e.note.rawAttack !== undefined
          ? e.note.rawAttack
          : (e.note.attack !== undefined ? Math.round(e.note.attack * 127) : 100);
        const velocity = Math.max(0, Math.min(127, rawVel));
        const channel = (e.target as any)?.number || 1;
        const deviceId = input.id;
        const noteKey = `${deviceId}:${channel}:${note}`;

        // No padrão MIDI 1.0, Note On com velocity = 0 é equivalente a Note Off
        if (velocity === 0) {
          this.activeNotes.delete(noteKey);
          this.dispatchNoteOff(note, deviceId, channel);
          return;
        }

        // Prevenção de vozes duplicadas / empilhamento
        if (this.activeNotes.has(noteKey)) {
          this.dispatchNoteOff(note, deviceId, channel);
          this.activeNotes.delete(noteKey);
        }

        this.activeNotes.add(noteKey);
        this.recordLastMidiEvent('WebMidi', deviceId, 'noteon', channel, note, velocity);
        this.dispatchNoteOn(note, velocity, deviceId, channel);
      });

      // 2. Note Off
      input.addListener('noteoff', (e: NoteMessageEvent) => {
        const note = e.note.number;
        const channel = (e.target as any)?.number || 1;
        const deviceId = input.id;
        const noteKey = `${deviceId}:${channel}:${note}`;

        this.activeNotes.delete(noteKey);
        this.dispatchNoteOff(note, deviceId, channel);
      });

      // 3. Pitch Bend (Modulação contínua de altura)
      input.addListener('pitchbend', (e: MessageEvent) => {
        // e.value em webmidi.js é normalizado entre -1.0 e 1.0 (0.0 no centro)
        const bendValue = typeof e.value === 'number' ? e.value : 0;
        const channel = (e.target as any)?.number || 1;
        const deviceId = input.id;

        this.currentPitchBend[deviceId] = bendValue;
        this.dispatchPitchBend(bendValue, deviceId, channel);
      });

      // 4. Control Change (Pedal de Sustain CC64, Modulation Wheel CC1, Volume CC7, Pan CC10, etc.)
      input.addListener('controlchange', (e: ControlChangeMessageEvent) => {
        const controller = e.controller.number;
        const rawVal = e.rawValue !== undefined
          ? e.rawValue
          : typeof e.value === 'number'
          ? Math.round(e.value * 127)
          : 0;
        const channel = (e.target as any)?.number || 1;
        const deviceId = input.id;

        this.dispatchControlChange(controller, rawVal, deviceId, channel);
      });
    } catch (err) {
      console.error(`[WebMidi.js] Erro ao associar eventos ao input ${input.name}:`, err);
    }
  }

  /**
   * Vincula ouvintes diretamente via Web MIDI API nativa para controladores que o WebMidi.js não mapeou
   */
  private bindRawMidiAccess(access: any) {
    if (!access) return;
    access.onstatechange = (e: any) => {
      if (e.port?.type === 'input') {
        this.bindRawInputListener(e.port);
      }
      this.notifyDevicesChange();
    };

    if (access.inputs?.forEach) {
      access.inputs.forEach((port: any) => {
        this.bindRawInputListener(port);
      });
    }
    if (typeof access.inputs?.values === 'function') {
      try {
        for (const port of access.inputs.values()) {
          this.bindRawInputListener(port);
        }
      } catch {}
    }
  }

  private lastDispatchedNoteEvent = new Map<string, number>();
  private lastMidiEventInfo: string = '';
  private lastMidiEventListeners = new Set<(info: string) => void>();

  public getLastMidiEventInfo(): string {
    return this.lastMidiEventInfo;
  }

  public onLastMidiEvent(cb: (info: string) => void): () => void {
    this.lastMidiEventListeners.add(cb);
    return () => this.lastMidiEventListeners.delete(cb);
  }

  private recordLastMidiEvent(source: string, deviceId: string, eventType: string, channel: number, note?: number, vel?: number) {
    const dev = this.getInputs().find((d) => d.id === deviceId || d.aliases?.includes(deviceId));
    const devLabel = dev?.name || deviceId;
    const detail = note !== undefined ? `Nota ${note}${vel !== undefined ? ` Vel ${vel}` : ''}` : eventType;
    const summary = `${devLabel} · ${detail} · Ch ${channel} (${source})`;
    this.lastMidiEventInfo = summary;
    this.lastMidiEventListeners.forEach((cb) => {
      try { cb(summary); } catch {}
    });
  }

  private bindRawInputListener(port: any) {
    if (!port || port.type !== 'input' || this.boundRawInputs.has(port.id)) return;

    // Se o WebMidi já está ativo e possui essa porta vinculada, não cria ouvinte duplicado
    if (WebMidi.enabled && Array.isArray(WebMidi.inputs)) {
      const alreadyInWebMidi = WebMidi.inputs.some(
        (inp) => inp.id === port.id || (inp.name && port.name && inp.name === port.name)
      );
      if (alreadyInWebMidi) {
        return;
      }
    }

    this.boundRawInputs.add(port.id);

    try {
      if (typeof port.open === 'function' && port.connection !== 'open') {
        port.open().catch(() => {});
      }
      const handleMidiMessage = (event: any) => {
        const data = event?.data;
        if (!data || data.length < 2) return;

        const status = data[0] & 0xf0;
        const channel = (data[0] & 0x0f) + 1;
        const deviceId = port.id;

        if (status === 0x90) {
          const note = data[1];
          const velocity = data[2] || 0;
          const noteKey = `${deviceId}:${channel}:${note}`;
          if (velocity === 0) {
            this.activeNotes.delete(noteKey);
            this.dispatchNoteOff(note, deviceId, channel);
          } else {
            if (this.activeNotes.has(noteKey)) {
              this.dispatchNoteOff(note, deviceId, channel);
              this.activeNotes.delete(noteKey);
            }
            this.activeNotes.add(noteKey);
            this.recordLastMidiEvent('RawWebMIDI', deviceId, 'noteon', channel, note, velocity);
            this.dispatchNoteOn(note, velocity, deviceId, channel);
          }
        } else if (status === 0x80) {
          const note = data[1];
          const noteKey = `${deviceId}:${channel}:${note}`;
          this.activeNotes.delete(noteKey);
          this.dispatchNoteOff(note, deviceId, channel);
        } else if (status === 0xe0) {
          const lsb = data[1] || 0;
          const msb = data[2] || 0;
          const bend14 = (msb << 7) | lsb;
          const normalized = (bend14 - 8192) / 8192;
          this.currentPitchBend[deviceId] = normalized;
          this.dispatchPitchBend(normalized, deviceId, channel);
        } else if (status === 0xb0) {
          const controller = data[1];
          const val = data[2] || 0;
          this.dispatchControlChange(controller, val, deviceId, channel);
        }
      };

      if (typeof port.addEventListener === 'function') {
        port.addEventListener('midimessage', handleMidiMessage);
      } else {
        const oldHandler = port.onmidimessage;
        port.onmidimessage = (ev: any) => {
          handleMidiMessage(ev);
          if (typeof oldHandler === 'function') {
            try { oldHandler(ev); } catch {}
          }
        };
      }
    } catch (err) {
      console.warn('[Raw MIDI] Erro ao associar porta:', err);
    }
  }

  /**
   * Sincroniza todos os inputs atuais do WebMidi
   */
  private syncInputs() {
    if (!WebMidi.enabled) return;
    WebMidi.inputs.forEach((input) => {
      this.bindInputListeners(input);
    });
  }

  /**
   * Trata desconexão de um hardware: silencia imediatamente quaisquer notas dele para evitar stuck notes
   */
  private handleDeviceDisconnected(deviceId: string) {
    this.boundInputs.delete(deviceId);
    delete this.currentPitchBend[deviceId];

    // Desliga notas ativas que vieram deste dispositivo
    const prefix = `${deviceId}:`;
    const notesToRelease: { note: number; channel: number }[] = [];

    this.activeNotes.forEach((noteKey) => {
      if (noteKey.startsWith(prefix)) {
        const parts = noteKey.split(':');
        const channel = parseInt(parts[1], 10) || 1;
        const note = parseInt(parts[2], 10);
        if (!isNaN(note)) {
          notesToRelease.push({ note, channel });
        }
      }
    });

    notesToRelease.forEach(({ note, channel }) => {
      const noteKey = `${deviceId}:${channel}:${note}`;
      this.activeNotes.delete(noteKey);
      this.dispatchNoteOff(note, deviceId, channel);
    });
  }

  // ─── Despachadores de Eventos ───────────────────────────────────────────────

  private dispatchNoteOn(note: number, velocity: number, deviceId: string, channel: number) {
    const key = `on:${deviceId}:${channel}:${note}`;
    const crossSourceKey = `on:any:${channel}:${note}`;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastDispatchedNoteEvent.get(key) || 0;
    const lastCross = this.lastDispatchedNoteEvent.get(crossSourceKey) || 0;
    if (now - last < 35 || now - lastCross < 15) {
      return; // Ignora duplicatas idênticas disparadas simultaneamente na mesma porta ou entre WinMM/WebMIDI
    }
    this.lastDispatchedNoteEvent.set(key, now);
    this.lastDispatchedNoteEvent.set(crossSourceKey, now);

    console.info(`[MIDI Dispatch] NoteOn -> nota: ${note}, vel: ${velocity}, dev: "${deviceId}", canal: ${channel}`);

    this.noteOnListeners.forEach((cb) => {
      try {
        cb(note, velocity, deviceId, channel);
      } catch (err) {
        console.error('[WebMidi.js] Erro no NoteOn callback:', err);
      }
    });
  }

  private dispatchNoteOff(note: number, deviceId: string, channel: number) {
    const key = `off:${deviceId}:${channel}:${note}`;
    const crossSourceKey = `off:any:${channel}:${note}`;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastDispatchedNoteEvent.get(key) || 0;
    const lastCross = this.lastDispatchedNoteEvent.get(crossSourceKey) || 0;
    if (now - last < 35 || now - lastCross < 15) {
      return;
    }
    this.lastDispatchedNoteEvent.set(key, now);
    this.lastDispatchedNoteEvent.set(crossSourceKey, now);

    console.info(`[MIDI Dispatch] NoteOff -> nota: ${note}, dev: "${deviceId}", canal: ${channel}`);

    this.noteOffListeners.forEach((cb) => {
      try {
        cb(note, deviceId, channel);
      } catch (err) {
        console.error('[WebMidi.js] Erro no NoteOff callback:', err);
      }
    });
  }

  private dispatchPitchBend(value: number, deviceId: string, channel: number) {
    this.pitchBendListeners.forEach((cb) => {
      try {
        cb(value, deviceId, channel);
      } catch (err) {
        console.error('[WebMidi.js] Erro no PitchBend callback:', err);
      }
    });
  }

  private dispatchControlChange(controller: number, value: number, deviceId: string, channel: number) {
    this.controlChangeListeners.forEach((cb) => {
      try {
        cb(controller, value, deviceId, channel);
      } catch (err) {
        console.error('[WebMidi.js] Erro no ControlChange callback:', err);
      }
    });
  }

  private notifyDevicesChange() {
    const list = this.getInputs();
    this.devicesChangeListeners.forEach((cb) => {
      try {
        cb(list);
      } catch (err) {
        console.error('[WebMidi.js] Erro no DevicesChange callback:', err);
      }
    });
  }

  // ─── API Pública ────────────────────────────────────────────────────────────

  public isMidiSupported(): boolean {
    return this.supported || isTauriDesktop();
  }

  public isMidiEnabled(): boolean {
    return WebMidi.enabled || this.nativeInputs.length > 0;
  }

  public getInputs(): MIDIDeviceInfo[] {
    const list: MIDIDeviceInfo[] = [];
    const seenIds = new Set<string>();

    const cleanNorm = (s: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/^(midiin\d*|midiout\d*|linha|line\s*in|\d+[-_])\s*/g, '')
        .replace(/\s*\(\d+[-_]?[^)]*\)/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    // 1. Entradas de Hardware Nativo (CoreMIDI / WinMM no Desktop Tauri)
    let idx = 0;
    for (const d of this.nativeInputs) {
      if (!seenIds.has(d.id)) {
        seenIds.add(d.id);
        const aliases = [d.id, `native-midi-${idx}`, `port-${idx}`, `input-${idx}`, String(idx), cleanNorm(d.name)];
        list.push({ ...d, aliases: Array.from(new Set(aliases)) });
        idx++;
      }
    }

    // 2. Entradas do WebMidi.js
    if (WebMidi.enabled && Array.isArray(WebMidi.inputs)) {
      WebMidi.inputs.forEach((input, inputIdx) => {
        const inputNameLower = (input.name || '').trim().toLowerCase();
        const existingNative = isTauriDesktop()
          ? list.find((item) => (item.name || '').trim().toLowerCase() === inputNameLower)
          : null;

        if (existingNative) {
          if (!existingNative.aliases) existingNative.aliases = [existingNative.id];
          existingNative.aliases.push(input.id, `input-${inputIdx}`, `port-${inputIdx}`, String(inputIdx), cleanNorm(input.name));
          existingNative.aliases = Array.from(new Set(existingNative.aliases));
        } else if (!seenIds.has(input.id)) {
          seenIds.add(input.id);
          const aliases = [input.id, `input-${inputIdx}`, `port-${inputIdx}`, String(inputIdx), cleanNorm(input.name)];
          list.push({
            id: input.id,
            name: input.name || `Dispositivo MIDI ${inputIdx + 1}`,
            manufacturer: input.manufacturer || 'Genérico',
            type: 'input',
            state: input.state,
            connection: input.connection,
            isNative: false,
            aliases: Array.from(new Set(aliases)),
          });
        }
      });
    }

    // 3. Entradas diretas do MIDIAccess nativo do navegador (captura portas adicionais não mapeadas pelo WebMidi)
    const rawAccess = this.rawMidiAccess || (WebMidi as any)?.midiAccess;
    if (rawAccess?.inputs) {
      try {
        const ports: any[] = typeof rawAccess.inputs.values === 'function'
          ? Array.from(rawAccess.inputs.values())
          : [];

        if (ports.length === 0 && typeof rawAccess.inputs.forEach === 'function') {
          rawAccess.inputs.forEach((port: any) => ports.push(port));
        }

        ports.forEach((port: any, portIdx: number) => {
          if (!port) return;
          const portClean = cleanNorm(port.name);
          const portNameLower = (port.name || '').trim().toLowerCase();
          const existing = list.find((item) => {
            if (item.id === port.id || (item.aliases && item.aliases.includes(port.id))) return true;
            const itemNameLower = (item.name || '').trim().toLowerCase();
            return Boolean(itemNameLower && portNameLower && itemNameLower === portNameLower);
          });

          if (existing) {
            if (!existing.aliases) existing.aliases = [existing.id];
            existing.aliases.push(port.id, `port-${portIdx}`, `input-${portIdx}`, String(portIdx), portClean);
            existing.aliases = Array.from(new Set(existing.aliases));
          } else if (!seenIds.has(port.id)) {
            seenIds.add(port.id);
            const aliases = [port.id, `port-${portIdx}`, `input-${portIdx}`, String(portIdx), portClean];
            list.push({
              id: port.id,
              name: port.name || `Dispositivo MIDI USB ${portIdx + 1}`,
              manufacturer: port.manufacturer || 'Genérico',
              type: 'input',
              state: port.state,
              connection: port.connection,
              isNative: false,
              aliases: Array.from(new Set(aliases)),
            });
          }
        });
      } catch {}
    }

    // 4. Unificação de controladoras multi-portas do mesmo teclado físico (ex: Oxygen 61 MKV com portas 1, 2, 3)
    const getBaseHardwareKey = (name: string): string => {
      let s = (name || '').trim();
      const parenMatch = s.match(/\(([^)]+)\)/);
      if (parenMatch && parenMatch[1].trim().length >= 3) {
        s = parenMatch[1].trim();
      }
      return cleanNorm(s);
    };

    const hardwareGroups = new Map<string, MIDIDeviceInfo[]>();
    for (const item of list) {
      const hwKey = getBaseHardwareKey(item.name);
      if (hwKey && hwKey.length >= 3) {
        let group = hardwareGroups.get(hwKey);
        if (!group) {
          group = [];
          hardwareGroups.set(hwKey, group);
        }
        group.push(item);
      }
    }

    // Para cada grupo de sub-portas do mesmo hardware físico, sincroniza todos os IDs e aliases reciprocamente
    hardwareGroups.forEach((group, hwKey) => {
      if (group.length > 1) {
        const allGroupIds: string[] = [];
        const allGroupAliases: string[] = [hwKey];
        group.forEach((dev) => {
          allGroupIds.push(dev.id);
          if (dev.aliases) allGroupAliases.push(...dev.aliases);
        });
        const unifiedAliases = Array.from(new Set([...allGroupIds, ...allGroupAliases]));
        group.forEach((dev) => {
          dev.aliases = unifiedAliases;
        });
      }
    });

    return list;
  }

  /** Re-lê as portas MIDI atuais (nativas CoreMIDI/WinMM e WebMidi) e notifica a UI */
  public refreshInputs(): MIDIDeviceInfo[] {
    const webMidiActive = WebMidi.enabled && WebMidi.inputs.length > 0;
    if (isTauriDesktop() && !webMidiActive) {
      const tauri = (window as any).__TAURI__;
      if (tauri?.invoke) {
        tauri.invoke('refresh_native_midi_devices').then((ports: any[]) => {
          this.nativeInputs = (ports || []).map((p) => ({
            id: p.id,
            name: p.name,
            manufacturer: 'Hardware Nativo (CoreMIDI/WinMM)',
            type: 'input' as const,
            state: 'connected',
            connection: 'open',
            isNative: true,
          }));
          this.notifyDevicesChange();
        }).catch(() => {});
      }
    }

    if (typeof (navigator as any)?.requestMIDIAccess === 'function') {
      (navigator as any).requestMIDIAccess({ sysex: false })
        .catch(() => (navigator as any).requestMIDIAccess().catch(() => null))
        .then((access: any) => {
          if (access) {
            this.rawMidiAccess = access;
            this.bindRawMidiAccess(access);
            this.notifyDevicesChange();
          }
        })
        .catch(() => {});
    }

    const currentAccess = this.rawMidiAccess || (WebMidi as any)?.midiAccess;
    if (currentAccess) {
      this.bindRawMidiAccess(currentAccess);
    }
    this.syncInputs();

    const list = this.getInputs();
    this.devicesChangeListeners.forEach((cb) => {
      try {
        cb(list);
      } catch (err) {
        console.error('[MidiService] Erro no DevicesChange callback:', err);
      }
    });
    return list;
  }

  /**
   * Confere se o evento de um controlador deve chegar à faixa.
   * Teclado virtual (sem deviceId) sempre passa.
   * Suporta casamento resiliente por ID, alias, índice de porta e tokens de hardware.
   */
  public deviceMatchesTrack(trackDeviceId: string | undefined, eventDeviceId?: string): boolean {
    // Teclado virtual na tela ou sem identificador de hardware passa sempre
    if (!eventDeviceId || eventDeviceId === 'computer') {
      return true;
    }

    const target = (trackDeviceId || '').trim();

    // Modo Omni na faixa: aceita todos os controladores conectados
    if (!target || target === 'all' || target === 'default') {
      return true;
    }

    // A trilha possui atribuição específica para um controlador:
    return this.isDeviceIdMatching(target, eventDeviceId);
  }

  /**
   * Verifica se o identificador esperado (target) corresponde ao dispositivo que gerou o evento (eventDeviceId)
   */
  public isDeviceIdMatching(target: string, eventDeviceId: string): boolean {
    if (!target || target === 'all' || target === 'default' || !eventDeviceId || eventDeviceId === 'computer') {
      return true;
    }

    // Casamento exato direto de ID
    if (target === eventDeviceId) return true;

    const inputs = this.getInputs();

    // 1. Procura se ambos os identificadores apontam para o mesmo dispositivo cadastrado na lista ou se compartilham aliases
    let matchedTargetDevice = inputs.find((d) => d.id === target || (d.aliases && d.aliases.includes(target)));
    let matchedEventDevice = inputs.find((d) => d.id === eventDeviceId || (d.aliases && d.aliases.includes(eventDeviceId)));

    if (!matchedTargetDevice && !matchedEventDevice) {
      for (const d of inputs) {
        const aliases = d.aliases || [d.id];
        if (d.id === target || aliases.includes(target)) matchedTargetDevice = d;
        if (d.id === eventDeviceId || aliases.includes(eventDeviceId)) matchedEventDevice = d;
      }
    }

    // Se ambos foram identificados no mesmo item de lista
    if (matchedTargetDevice && matchedEventDevice) {
      if (matchedTargetDevice.id === matchedEventDevice.id) return true;
      if (
        matchedTargetDevice.aliases?.includes(matchedEventDevice.id) ||
        matchedEventDevice.aliases?.includes(matchedTargetDevice.id)
      ) {
        return true;
      }
    }

    // 2. Resolução por tokens de marca/modelo (excluindo termos genéricos comuns a todos os teclados)
    const stopWords = new Set([
      'midi', 'usb', 'audio', 'device', 'dispositivo', 'port', 'porta', 'in', 'out',
      'input', 'output', 'generic', 'generico', 'controlador', 'controller', 'keyboard',
      'teclado', 'interface', 'linha', 'line', 'driver'
    ]);

    const cleanTokens = (s?: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !stopWords.has(w));

    const targetTokens = cleanTokens(matchedTargetDevice ? matchedTargetDevice.name : target);
    const eventTokens = cleanTokens(matchedEventDevice ? matchedEventDevice.name : eventDeviceId);

    if (targetTokens.length > 0 && eventTokens.length > 0) {
      const hasBrandOverlap = targetTokens.some((t) => eventTokens.includes(t));
      if (hasBrandOverlap) return true;
    }

    const normalize = (value?: string) =>
      (value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/^(midiin\d*|midiout\d*|linha|line\s*in|\d+[-_])\s*/g, '')
        .replace(/\s*\(\d+[-_]?[^)]*\)/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const targetNorm = normalize(matchedTargetDevice ? matchedTargetDevice.name : target);
    const eventNorm = normalize(matchedEventDevice ? matchedEventDevice.name : eventDeviceId);
    if (targetNorm && eventNorm && (targetNorm === eventNorm || targetNorm.includes(eventNorm) || eventNorm.includes(targetNorm))) {
      return true;
    }

    // Se ambos foram identificados como dispositivos DISTINTOS e com marcas/modelos totalmente diferentes:
    if (matchedTargetDevice && matchedEventDevice && matchedTargetDevice.id !== matchedEventDevice.id) {
      return false; // São dois controladores físicos diferentes confirmados (ex: AKM322 vs Oxygen 61)
    }

    // Se o dispositivo configurado na faixa não está mais conectado ou não foi identificado, permite que o controlador ativo toque
    if (!matchedTargetDevice) {
      return true;
    }

    // Se há 1 ou nenhum controlador conectado, aceita sempre para evitar silêncio
    if (inputs.length <= 1) {
      return true;
    }

    console.info('[MIDI Match] Dispositivo filtrado pela faixa (roteamento dedicado):', {
      targetDeviceId: target,
      eventDeviceId,
      targetName: matchedTargetDevice?.name,
      incomingName: matchedEventDevice?.name,
    });
    return false;
  }

  public getOutputs(): MIDIDeviceInfo[] {
    if (!WebMidi.enabled) return [];
    return WebMidi.outputs.map((output) => ({
      id: output.id,
      name: output.name || 'Saída MIDI',
      manufacturer: output.manufacturer || 'Genérico',
      type: 'output',
      state: output.state,
      connection: output.connection,
    }));
  }

  public getCurrentPitchBend(deviceId?: string): number {
    if (deviceId && this.currentPitchBend[deviceId] !== undefined) {
      return this.currentPitchBend[deviceId];
    }
    // Retorna o pitch bend do primeiro controlador ativo ou 0
    const keys = Object.keys(this.currentPitchBend);
    return keys.length > 0 ? this.currentPitchBend[keys[0]] : 0;
  }

  /**
   * Pânico MIDI: envia NoteOff para todas as notas ativas rastreadas e zera o Pitch Bend
   */
  public panic(): void {
    const active = Array.from(this.activeNotes);
    this.activeNotes.clear();

    active.forEach((noteKey) => {
      const parts = noteKey.split(':');
      const deviceId = parts[0];
      const channel = parseInt(parts[1], 10) || 1;
      const note = parseInt(parts[2], 10);
      if (!isNaN(note)) {
        this.dispatchNoteOff(note, deviceId, channel);
      }
    });

    Object.keys(this.currentPitchBend).forEach((devId) => {
      this.currentPitchBend[devId] = 0;
      this.dispatchPitchBend(0, devId, 1);
    });
  }

  // ─── Inscrições de Ouvintes ──────────────────────────────────────────────────

  public onNoteOn(callback: MidiNoteOnCallback): () => void {
    this.noteOnListeners.add(callback);
    return () => this.noteOnListeners.delete(callback);
  }

  public onNoteOff(callback: MidiNoteOffCallback): () => void {
    this.noteOffListeners.add(callback);
    return () => this.noteOffListeners.delete(callback);
  }

  public onPitchBend(callback: MidiPitchBendCallback): () => void {
    this.pitchBendListeners.add(callback);
    return () => this.pitchBendListeners.delete(callback);
  }

  public onControlChange(callback: MidiControlChangeCallback): () => void {
    this.controlChangeListeners.add(callback);
    return () => this.controlChangeListeners.delete(callback);
  }

  public onDevicesChange(callback: MidiDevicesChangeCallback): () => void {
    this.devicesChangeListeners.add(callback);
    // Notifica imediatamente com a lista atual
    callback(this.getInputs());
    return () => this.devicesChangeListeners.delete(callback);
  }
}

export const midiService = new MidiService();

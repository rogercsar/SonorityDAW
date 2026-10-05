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

  constructor() {
    if (isTauriDesktop()) {
      this.supported = true;
    }
    // Auto-iniciar em ambiente cliente se disponível
    if (typeof window !== 'undefined') {
      this.init().catch(() => {});
    }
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

        // 1. Tenta WebMidi.js com sysex: false (para não disparar prompt de segurança desnecessário e bloquear portas)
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
      const nativePorts: Array<{ id: string; name: string; port_index: number }> =
        await tauri.invoke('get_native_midi_devices');

      this.nativeInputs = (nativePorts || []).map((p) => ({
        id: p.id,
        name: p.name,
        manufacturer: 'Hardware Nativo (CoreMIDI/WinMM)',
        type: 'input',
        state: 'connected',
        connection: 'open',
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
      }

      console.info(`[Native MIDI] ${this.nativeInputs.length} dispositivo(s) MIDI nativo(s) reconhecido(s) via CoreMIDI/WinMM.`);
      return true;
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
  }

  private lastDispatchedNoteEvent = new Map<string, number>();

  private bindRawInputListener(port: any) {
    if (!port || port.type !== 'input' || this.boundRawInputs.has(port.id)) return;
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
        port.onmidimessage = handleMidiMessage;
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
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastDispatchedNoteEvent.get(key) || 0;
    if (now - last < 15) {
      return; // Ignora duplicatas idênticas disparadas simultaneamente por WebMidi + Raw API
    }
    this.lastDispatchedNoteEvent.set(key, now);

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
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastDispatchedNoteEvent.get(key) || 0;
    if (now - last < 15) {
      return;
    }
    this.lastDispatchedNoteEvent.set(key, now);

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

    // 1. Entradas de Hardware Nativo (CoreMIDI / WinMM)
    for (const d of this.nativeInputs) {
      if (!seenIds.has(d.id)) {
        seenIds.add(d.id);
        list.push(d);
      }
    }

    // 2. Entradas do WebMidi.js
    if (WebMidi.enabled && Array.isArray(WebMidi.inputs)) {
      for (const input of WebMidi.inputs) {
        if (!seenIds.has(input.id)) {
          seenIds.add(input.id);
          list.push({
            id: input.id,
            name: input.name || 'Controlador MIDI USB',
            manufacturer: input.manufacturer || 'Genérico',
            type: 'input',
            state: input.state,
            connection: input.connection,
            isNative: false,
          });
        }
      }
    }

    // 3. Entradas diretas do MIDIAccess nativo do navegador (captura portas secundárias/múltiplas)
    const rawAccess = this.rawMidiAccess || (WebMidi as any)?.midiAccess;
    if (rawAccess?.inputs) {
      try {
        const ports = typeof rawAccess.inputs.values === 'function'
          ? Array.from(rawAccess.inputs.values())
          : [];
        if (ports.length > 0) {
          ports.forEach((port: any) => {
            if (port && !seenIds.has(port.id)) {
              seenIds.add(port.id);
              list.push({
                id: port.id,
                name: port.name || 'Dispositivo MIDI USB',
                manufacturer: port.manufacturer || 'Genérico',
                type: 'input',
                state: port.state,
                connection: port.connection,
                isNative: false,
              });
            }
          });
        } else if (typeof rawAccess.inputs.forEach === 'function') {
          rawAccess.inputs.forEach((port: any) => {
            if (port && !seenIds.has(port.id)) {
              seenIds.add(port.id);
              list.push({
                id: port.id,
                name: port.name || 'Dispositivo MIDI USB',
                manufacturer: port.manufacturer || 'Genérico',
                type: 'input',
                state: port.state,
                connection: port.connection,
                isNative: false,
              });
            }
          });
        }
      } catch {}
    }

    return list;
  }

  /** Re-lê as portas MIDI atuais (nativas CoreMIDI/WinMM e WebMidi) e notifica a UI */
  public refreshInputs(): MIDIDeviceInfo[] {
    if (isTauriDesktop()) {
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
   * Teclado virtual (sem deviceId) sempre passa. IDs do WebMidi podem mudar
   * entre sessões, então também compara pelo nome do dispositivo.
   */
  public deviceMatchesTrack(trackDeviceId: string | undefined, eventDeviceId?: string): boolean {
    const target = (trackDeviceId || '').trim();
    if (!target || target === 'all' || target === 'default' || !eventDeviceId || eventDeviceId === 'computer') {
      return true;
    }

    const inputs = this.getInputs();
    // Se há apenas um ou nenhum controlador conectado, aceita sempre para evitar silêncio
    if (inputs.length <= 1) return true;

    const normalize = (value?: string) =>
      (value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    if (target === eventDeviceId) return true;

    const targetNorm = normalize(target);
    const eventNorm = normalize(eventDeviceId);
    if (!targetNorm || !eventNorm) return true;
    if (targetNorm === eventNorm) return true;
    if (targetNorm.includes(eventNorm) || eventNorm.includes(targetNorm)) return true;

    const selected = inputs.find((d) => normalize(d.id) === targetNorm || normalize(d.name) === targetNorm || normalize(d.name).includes(targetNorm) || targetNorm.includes(normalize(d.name)));
    const incoming = inputs.find((d) => normalize(d.id) === eventNorm || normalize(d.name) === eventNorm || normalize(d.name).includes(eventNorm) || eventNorm.includes(normalize(d.name)));

    if (selected && incoming) {
      const selectedName = normalize(selected.name);
      const incomingName = normalize(incoming.name);
      const match = selectedName === incomingName || selectedName.includes(incomingName) || incomingName.includes(selectedName);
      if (match) return true;
    }

    // Se o dispositivo configurado na faixa não está mais conectado, permite que o controlador ativo toque
    if (!selected) {
      return true;
    }

    console.info('[MIDI Match] Dispositivo filtrado pela faixa (roteamento dedicado):', {
      targetDeviceId: trackDeviceId,
      eventDeviceId,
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

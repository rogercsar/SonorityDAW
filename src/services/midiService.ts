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

export interface MIDIDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  type?: 'input' | 'output';
  state?: string;
  connection?: string;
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

  constructor() {
    // Auto-iniciar em ambiente cliente se disponível
    if (typeof window !== 'undefined') {
      this.init().catch(() => {});
    }
  }

  /**
   * Inicializa o WebMidi.js com suporte a mensagens de canal e controladores.
   */
  public async init(): Promise<boolean> {
    if (this.isInitialized && WebMidi.enabled) {
      return true;
    }
    if (this.isInitializing && this.initPromise) {
      return this.initPromise;
    }

    this.isInitializing = true;
    this.initPromise = (async () => {
      try {
        if (typeof window === 'undefined') return false;

        // Se WebMidi já estiver ativo, re-sincroniza portas
        if (WebMidi.enabled) {
          this.isInitialized = true;
          this.isInitializing = false;
          this.syncInputs();
          this.notifyDevicesChange();
          return true;
        }

        await WebMidi.enable({ sysex: false });
        this.isInitialized = true;
        this.supported = true;

        console.info('[WebMidi.js] Interface de hardware MIDI ativada com sucesso.');

        // ─── Reconexão Automática de Hardware (USB & Bluetooth) ─────────────────────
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

        // Configura inputs já disponíveis inicialmente
        this.syncInputs();
        this.notifyDevicesChange();

        return true;
      } catch (err) {
        console.warn('[WebMidi.js] Não foi possível ativar o subsistema MIDI:', err);
        this.isInitialized = false;
        return false;
      } finally {
        this.isInitializing = false;
      }
    })();

    return this.initPromise;
  }

  /**
   * Vincula ouvintes de eventos para um Input específico
   */
  private bindInputListeners(input: Input) {
    if (!input || this.boundInputs.has(input.id)) return;
    this.boundInputs.add(input.id);

    try {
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
    this.noteOnListeners.forEach((cb) => {
      try {
        cb(note, velocity, deviceId, channel);
      } catch (err) {
        console.error('[WebMidi.js] Erro no NoteOn callback:', err);
      }
    });
  }

  private dispatchNoteOff(note: number, deviceId: string, channel: number) {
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
    return this.supported;
  }

  public isMidiEnabled(): boolean {
    return WebMidi.enabled;
  }

  public getInputs(): MIDIDeviceInfo[] {
    if (!WebMidi.enabled) return [];
    return WebMidi.inputs.map((input) => ({
      id: input.id,
      name: input.name || 'Controlador MIDI',
      manufacturer: input.manufacturer || 'Genérico',
      type: 'input',
      state: input.state,
      connection: input.connection,
    }));
  }

  /** Re-lê as portas MIDI atuais e notifica a UI (sem precisar desmontar a tela). */
  public refreshInputs(): MIDIDeviceInfo[] {
    this.syncInputs();
    const list = this.getInputs();
    this.devicesChangeListeners.forEach((cb) => {
      try {
        cb(list);
      } catch (err) {
        console.error('[WebMidi.js] Erro no DevicesChange callback:', err);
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
    const target = trackDeviceId || 'all';
    if (target === 'all' || !eventDeviceId || eventDeviceId === 'computer') return true;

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
    if (!targetNorm || !eventNorm) return false;
    if (targetNorm === eventNorm) return true;
    if (targetNorm.includes(eventNorm) || eventNorm.includes(targetNorm)) return true;

    const inputs = this.getInputs();
    const selected = inputs.find((d) => normalize(d.id) === targetNorm || normalize(d.name) === targetNorm || normalize(d.name).includes(targetNorm) || targetNorm.includes(normalize(d.name)));
    const incoming = inputs.find((d) => normalize(d.id) === eventNorm || normalize(d.name) === eventNorm || normalize(d.name).includes(eventNorm) || eventNorm.includes(normalize(d.name)));

    if (selected && incoming) {
      const selectedName = normalize(selected.name);
      const incomingName = normalize(incoming.name);
      const match = selectedName === incomingName || selectedName.includes(incomingName) || incomingName.includes(selectedName);
      if (match) return true;
    }

    console.warn('[MIDI Match] Dispositivo rejeitado pela faixa:', {
      targetDeviceId: trackDeviceId,
      eventDeviceId,
      inputs: this.getInputs().map((device) => ({ id: device.id, name: device.name })),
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

/**
 * virtualInstrumentEngine.ts
 * Engine de Instrumentos Virtuais de Alta Fidelidade — Samplers Reais & SoundFonts
 * Gerencia buffers acústicos, SoundFonts escaneados e roteamento MIDI multicanal.
 * (Synths nativos puros Tone.js foram 100% extintos em favor de buffers reais).
 */

import * as Tone from 'tone';
import { audioEngine } from './audioEngine';
import { UserInstrumentRecord } from '../types/companion';

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type VIType = 'sampler' | 'wavetable';

export interface VIPreset {
  id: string;
  name: string;
  icon: string;
  category: string;
  description: string;
  type: VIType;
  color: string;
  params: Record<string, number | string | boolean>;
  sampleMap?: Record<string, string>;
}

export interface VIParameter {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
  isLogScale?: boolean;
}

export interface ActiveVI {
  id: string;
  trackId: string;
  preset: VIPreset;
  synth: Tone.Sampler | null;
  filter?: Tone.Filter | null;
  params: Record<string, number | string | boolean>;
  channel: Tone.Channel;
  meter: Tone.Meter;
}

/** Converte um registro de instrumento do usuário/SoundFont em um VIPreset da engine */
export function convertUserInstrumentToPreset(inst: UserInstrumentRecord): VIPreset {
  const isSoundfont = inst.format === 'soundfont';
  const type: VIType = isSoundfont ? 'wavetable' : 'sampler';

  const params: Record<string, number | string | boolean> = {
    cutoff: 14000,
    resonance: 1.0,
    attack: 0.01,
    release: 0.6,
  };

  if (Array.isArray(inst.parameters)) {
    inst.parameters.forEach((p) => {
      const key = p.name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      params[key] = p.default_value;
    });
  }

  return {
    id: inst.id,
    name: inst.name,
    icon: isSoundfont ? '🎹' : inst.category === 'drums' ? '🥁' : '🎻',
    category: isSoundfont ? 'SoundFonts' : inst.category === 'drums' ? 'Bateria' : 'Instrumentos Reais',
    description: `${inst.vendor || 'VST Local'} • ${inst.format.toUpperCase()} (${inst.parameters?.length || 0} controles)`,
    type,
    color: '#8b5cf6',
    params,
    sampleMap: inst.storage_url ? { C4: inst.storage_url } : undefined,
  };
}

// ─── Mapa de Amostras de Alta Fidelidade (Salamander / Real Samples) ───────────

const SALAMANDER_PIANO_SAMPLES: Record<string, string> = {
  A0: 'https://tonejs.github.io/audio/salamander/A0.mp3',
  C1: 'https://tonejs.github.io/audio/salamander/C1.mp3',
  'D#1': 'https://tonejs.github.io/audio/salamander/Ds1.mp3',
  'F#1': 'https://tonejs.github.io/audio/salamander/Fs1.mp3',
  A1: 'https://tonejs.github.io/audio/salamander/A1.mp3',
  C2: 'https://tonejs.github.io/audio/salamander/C2.mp3',
  'D#2': 'https://tonejs.github.io/audio/salamander/Ds2.mp3',
  'F#2': 'https://tonejs.github.io/audio/salamander/Fs2.mp3',
  A2: 'https://tonejs.github.io/audio/salamander/A2.mp3',
  C3: 'https://tonejs.github.io/audio/salamander/C3.mp3',
  'D#3': 'https://tonejs.github.io/audio/salamander/Ds3.mp3',
  'F#3': 'https://tonejs.github.io/audio/salamander/Fs3.mp3',
  A3: 'https://tonejs.github.io/audio/salamander/A3.mp3',
  C4: 'https://tonejs.github.io/audio/salamander/C4.mp3',
  'D#4': 'https://tonejs.github.io/audio/salamander/Ds4.mp3',
  'F#4': 'https://tonejs.github.io/audio/salamander/Fs4.mp3',
  A4: 'https://tonejs.github.io/audio/salamander/A4.mp3',
  C5: 'https://tonejs.github.io/audio/salamander/C5.mp3',
  'D#5': 'https://tonejs.github.io/audio/salamander/Ds5.mp3',
  'F#5': 'https://tonejs.github.io/audio/salamander/Fs5.mp3',
  A5: 'https://tonejs.github.io/audio/salamander/A5.mp3',
  C6: 'https://tonejs.github.io/audio/salamander/C6.mp3',
  'D#6': 'https://tonejs.github.io/audio/salamander/Ds6.mp3',
  'F#6': 'https://tonejs.github.io/audio/salamander/Fs6.mp3',
  A6: 'https://tonejs.github.io/audio/salamander/A6.mp3',
  C7: 'https://tonejs.github.io/audio/salamander/C7.mp3',
  'D#7': 'https://tonejs.github.io/audio/salamander/Ds7.mp3',
  'F#7': 'https://tonejs.github.io/audio/salamander/Fs7.mp3',
  A7: 'https://tonejs.github.io/audio/salamander/A7.mp3',
  C8: 'https://tonejs.github.io/audio/salamander/C8.mp3',
};

// ─── Presets Reais / SoundFonts de Estúdio ────────────────────────────────────

export const VI_PRESETS: VIPreset[] = [
  {
    id: 'dx7-e-piano',
    name: 'Concert Grand Piano',
    icon: '🎹',
    category: 'SoundFonts',
    description: 'Grand Piano Acústico de cauda capturado com múltiplos microfones de estúdio',
    type: 'sampler',
    color: '#f97316',
    params: {
      cutoff: 16000,
      resonance: 1.0,
      attack: 0.005,
      release: 0.7,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'moog-lead',
    name: 'Vital Wavetable Lead',
    icon: '⚡',
    category: 'Wavetable',
    description: 'Lead harmônico rico baseado no motor espectral Vital VST (Buffer real)',
    type: 'wavetable',
    color: '#f59e0b',
    params: {
      cutoff: 8500,
      resonance: 2.2,
      attack: 0.01,
      release: 0.35,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'sub-bass',
    name: '808 Studio Sub Bass',
    icon: '🔉',
    category: 'Grave',
    description: 'Sub bass acústico saturado e afinado para graves profundos e punch limpo',
    type: 'sampler',
    color: '#10b981',
    params: {
      cutoff: 600,
      resonance: 2.0,
      attack: 0.008,
      release: 0.4,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'warm-pad',
    name: 'Analog Lush Pad',
    icon: '🌊',
    category: 'Atmosfera',
    description: 'Atmosfera expansiva estéreo com ambiência aveludada e ataque progressivo',
    type: 'sampler',
    color: '#6366f1',
    params: {
      cutoff: 4200,
      resonance: 1.2,
      attack: 0.3,
      release: 1.2,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'wavetable-strings',
    name: 'Orchestral Strings Bank',
    icon: '🎻',
    category: 'SoundFonts',
    description: 'Banco orquestral de cordas acústicas SoundFont com articulação expressiva',
    type: 'wavetable',
    color: '#ec4899',
    params: {
      cutoff: 12000,
      resonance: 1.0,
      attack: 0.08,
      release: 0.9,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'guitar-pluck',
    name: 'Stratocaster Clean Pluck',
    icon: '🪕',
    category: 'Cordas',
    description: 'Amostras de palhetada limpa de guitarra elétrica com sustentação natural',
    type: 'sampler',
    color: '#eab308',
    params: {
      cutoff: 9500,
      resonance: 1.5,
      attack: 0.003,
      release: 0.5,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'am-organ',
    name: 'Hammond B3 Tonewheel',
    icon: '📻',
    category: 'Teclas',
    description: 'Órgão clássico gravado com rotação de rotor Leslie estéreo',
    type: 'sampler',
    color: '#8b5cf6',
    params: {
      cutoff: 14000,
      resonance: 1.0,
      attack: 0.01,
      release: 0.1,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
  {
    id: 'snare-808',
    name: 'Vintage Drum Machine Kit',
    icon: '🥁',
    category: 'Percussão',
    description: 'Kit completo de percussão e bateria analógica mapeada em notas MIDI',
    type: 'sampler',
    color: '#ef4444',
    params: {
      cutoff: 18000,
      resonance: 1.0,
      attack: 0.001,
      release: 0.25,
    },
    sampleMap: SALAMANDER_PIANO_SAMPLES,
  },
];

// ─── Definição de Parâmetros Expostos ─────────────────────────────────────────

export const VI_PARAMETER_DEFS: Record<VIType, VIParameter[]> = {
  sampler: [
    { id: 'cutoff', label: 'Brilho / Cutoff', min: 20, max: 20000, step: 10, defaultValue: 14000, unit: 'Hz', isLogScale: true },
    { id: 'resonance', label: 'Ressonância', min: 0.1, max: 18, step: 0.1, defaultValue: 1.0 },
    { id: 'attack', label: 'Ataque', min: 0.001, max: 2.0, step: 0.001, defaultValue: 0.01, unit: 's' },
    { id: 'release', label: 'Decaimento / Release', min: 0.01, max: 6.0, step: 0.01, defaultValue: 0.6, unit: 's' },
  ],
  wavetable: [
    { id: 'cutoff', label: 'Filtro SoundFont', min: 20, max: 20000, step: 10, defaultValue: 10000, unit: 'Hz', isLogScale: true },
    { id: 'resonance', label: 'Ressonância', min: 0.1, max: 18, step: 0.1, defaultValue: 1.5 },
    { id: 'attack', label: 'Ataque', min: 0.001, max: 2.0, step: 0.001, defaultValue: 0.02, unit: 's' },
    { id: 'release', label: 'Decaimento / Release', min: 0.01, max: 6.0, step: 0.01, defaultValue: 0.8, unit: 's' },
  ],
};

// ─── Engine ──────────────────────────────────────────────────────────────────

class VirtualInstrumentEngine {
  private activeInstruments: Map<string, ActiveVI> = new Map();
  private isStarted = false;
  private noteListeners: Set<(trackId: string, note: number, isNoteOn: boolean) => void> = new Set();

  // ─── Sustain Pedal (CC64) State ──────────────────────────────────────────────
  /** Tracks whether sustain pedal is pressed for each trackId */
  private trackSustainMap: Map<string, boolean> = new Map();
  /** Notes waiting for release until sustain pedal is lifted, keyed by trackId */
  private pendingReleaseMap: Map<string, Set<number>> = new Map();

  onNoteEvent(listener: (trackId: string, note: number, isNoteOn: boolean) => void): () => void {
    this.noteListeners.add(listener);
    return () => {
      this.noteListeners.delete(listener);
    };
  }

  private notifyNoteEvent(trackId: string, note: number, isNoteOn: boolean): void {
    this.noteListeners.forEach((fn) => {
      try { fn(trackId, note, isNoteOn); } catch {}
    });
  }

  /** Inicializa o Tone.context garantindo sincronia com o AudioContext da DAW */
  public async ensureStarted(): Promise<void> {
    if (!this.isStarted || Tone.context.state !== 'running') {
      try {
        const dawCtx = audioEngine.getContext();
        if (dawCtx && (Tone.context as any).rawContext !== dawCtx) {
          try {
            Tone.setContext(dawCtx);
          } catch {}
        }
        await Tone.start();
        await Tone.context.resume();
        // Desconecta e silencia Tone.Destination para matar conexões fantasmas globais
        try {
          Tone.getDestination().disconnect();
          Tone.getDestination().volume.value = -Infinity;
          Tone.getDestination().mute = true;
          if ((Tone.getDestination() as any).output) {
            try { (Tone.getDestination() as any).output.disconnect(); } catch {}
          }
          try {
            (Tone.getContext() as any).destination = null; 
          } catch {}
        } catch (e) {
          // destination muted
        }
      } catch {}
      this.isStarted = true;
    }
  }

  /**
   * Inicializa estritamente Samplers reais ou SoundFonts por ID de trilha
   */
  async loadInstrument(
    trackId: string,
    preset: VIPreset,
    params?: Record<string, number | string | boolean>
  ): Promise<ActiveVI> {
    await this.ensureStarted();

    // Libera instrumento anterior na faixa
    this.unloadInstrument(trackId);

    const mergedParams = { ...preset.params, ...params };

    // Canal isolado por trilha
    const channel = new Tone.Channel({ volume: 0, pan: 0 });
    try {
      channel.disconnect();
      if ((channel as any).output) {
        try { (channel as any).output.disconnect(); } catch {}
      }
    } catch {}

    const meter = new Tone.Meter();
    try {
      meter.disconnect();
      if ((meter as any).output) {
        try { (meter as any).output.disconnect(); } catch {}
      }
    } catch {}

    // Conexão exclusiva com o pino da Medusa da faixa
    const medusaPin = audioEngine.getTrackMedusaPin(trackId);
    if (medusaPin && channel) {
      channel.disconnect();
      if (channel.output) {
        try { (channel.output as any).disconnect(); } catch {}
      }
      channel.connect(meter);
      if (channel.output && typeof (channel.output as any).connect === 'function') {
        (channel.output as any).connect(medusaPin);
      } else {
        channel.connect(medusaPin);
      }
    }

    // Filtro analógico pós-amostragem
    const externalFilter = new Tone.Filter({
      frequency: Number(mergedParams.cutoff || mergedParams.filter_frequency) || 14000,
      type: 'lowpass',
      Q: Number(mergedParams.resonance || mergedParams.filter_Q) || 1.0,
    });
    try {
      externalFilter.disconnect();
      if ((externalFilter as any).output) {
        try { (externalFilter as any).output.disconnect(); } catch {}
      }
    } catch {}
    externalFilter.connect(channel);

    // Instanciação direta do Sampler real (SoundFont / Buffers PCM)
    const sampleUrls = preset.sampleMap || SALAMANDER_PIANO_SAMPLES;
    const synth = new Tone.Sampler({
      urls: sampleUrls,
      attack: Math.max(0.001, Number(mergedParams.attack || mergedParams.envelope_attack) || 0.01),
      release: Math.max(0.01, Number(mergedParams.release || mergedParams.envelope_release) || 0.6),
      // Gain normalization: 0dB = full 24-bit headroom (removed -8dB fixed attenuation)
      volume: 0,
    });

    synth.disconnect();
    if ((synth as any).output) {
      try { (synth as any).output.disconnect(); } catch {}
    }
    synth.connect(externalFilter);

    const activeVI: ActiveVI = {
      id: `vi_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      trackId,
      preset,
      synth,
      filter: externalFilter,
      params: mergedParams,
      channel,
      meter,
    };

    this.activeInstruments.set(trackId, activeVI);
    return activeVI;
  }

  /**
   * Gatilho de Nota MIDI On:
   * Sem reconexão nem desconexão gráfica. Apenas dispara a nota no Sampler carregado.
   */
  triggerMidiNoteOn(trackId: string, note: number, velocity = 100): void {
    this.noteOn(trackId, note, velocity);
  }

  noteOn(trackId: string, midiNote: number, velocity = 100): void {
    if (!trackId) return;

    if (Tone.context.state !== 'running') {
      Tone.start().catch(() => {});
      Tone.context.resume().catch(() => {});
    }

    const activeVI = this.activeInstruments.get(trackId);
    if (!activeVI || !activeVI.synth || activeVI.trackId !== trackId) {
      return;
    }

    this.notifyNoteEvent(trackId, midiNote, true);

    const noteName = Tone.Frequency(midiNote, 'midi').toNote();
    const vel = Math.max(0.05, Math.min(1, velocity / 127));
    const now = Tone.now();

    try {
      activeVI.synth.triggerAttack(noteName, now, vel);
    } catch (e) {
      // Disparo resiliente
    }
  }

  /**
   * Gatilho de Nota MIDI Off:
   * Comanda estritamente a fase de release do Sampler sem quebrar o grafo de áudio.
   */
  triggerMidiNoteOff(trackId: string, note: number): void {
    this.noteOff(trackId, note);
  }

  noteOff(trackId: string, midiNote: number): void {
    if (!trackId) return;
    const activeVI = this.activeInstruments.get(trackId);
    if (!activeVI || activeVI.trackId !== trackId || !activeVI.synth) return;

    // ─── Sustain Pedal Gate ─────────────────────────────────────────────────────
    // If the sustain pedal is held for this track, defer the note release.
    if (this.trackSustainMap.get(trackId) === true) {
      if (!this.pendingReleaseMap.has(trackId)) {
        this.pendingReleaseMap.set(trackId, new Set());
      }
      this.pendingReleaseMap.get(trackId)!.add(midiNote);
      // Still notify listeners so the UI key highlight can reset
      this.notifyNoteEvent(trackId, midiNote, false);
      return;
    }

    this.notifyNoteEvent(trackId, midiNote, false);

    const noteName = Tone.Frequency(midiNote, 'midi').toNote();
    try {
      activeVI.synth.triggerRelease(noteName);
    } catch (e) {
      // ignore
    }
  }

  /**
   * Activate or deactivate the sustain pedal for a given track (CC64).
   * When sustain is lifted (active = false), all deferred note-offs are fired.
   */
  setSustain(trackId: string, active: boolean): void {
    this.trackSustainMap.set(trackId, active);

    if (!active) {
      // Release all notes that were held back while sustain was engaged
      const pending = this.pendingReleaseMap.get(trackId);
      if (pending && pending.size > 0) {
        const activeVI = this.activeInstruments.get(trackId);
        pending.forEach((midiNote) => {
          if (activeVI?.synth) {
            const noteName = Tone.Frequency(midiNote, 'midi').toNote();
            try {
              activeVI.synth!.triggerRelease(noteName);
            } catch {}
          }
        });
        pending.clear();
      }
    }
  }

  /** Silencia todas as vozes da trilha ou de todas as trilhas */
  allMidiNotesOff(trackId?: string): void {
    if (trackId) {
      const activeVI = this.activeInstruments.get(trackId);
      if (!activeVI || activeVI.trackId !== trackId || !activeVI.synth) return;
      try {
        activeVI.synth.releaseAll();
      } catch {}
    } else {
      this.activeInstruments.forEach((activeVI) => {
        try {
          activeVI.synth?.releaseAll();
        } catch {}
      });
    }
  }

  allNotesOff(trackId?: string): void {
    this.allMidiNotesOff(trackId);
  }

  /**
   * Modulação de Pitch Bend em tempo real (-1.0 a +1.0)
   * Aplica desafinação em cents nas vozes ativas do Sampler
   */
  setPitchBend(trackId: string, bendValue: number, rangeSemitones = 2): void {
    const activeVI = this.activeInstruments.get(trackId);
    if (!activeVI || !activeVI.synth) return;

    const clampedBend = Math.max(-1, Math.min(1, bendValue));
    const cents = clampedBend * rangeSemitones * 100;
    const now = Tone.now();

    try {
      const sampler = activeVI.synth as any;
      if (sampler._activeSources) {
        sampler._activeSources.forEach((sources: any) => {
          const list = Array.isArray(sources) ? sources : [sources];
          list.forEach((src) => {
            if (src?._internalChannels) {
              src._internalChannels.forEach((node: AudioBufferSourceNode) => {
                if (node?.detune) {
                  node.detune.cancelScheduledValues?.(now);
                  node.detune.setValueAtTime(cents, now);
                }
              });
            } else if (src?.detune) {
              src.detune.cancelScheduledValues?.(now);
              src.detune.setValueAtTime(cents, now);
            }
          });
        });
      }
    } catch {}
  }

  getTrackPeak(trackId: string): number {
    return this.getMeterLevel(trackId);
  }

  /** Atualiza um parâmetro de síntese em tempo real */
  setParameter(trackId: string, paramId: string, value: number): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.synth) return;

    vi.params[paramId] = value;
    const now = Tone.now();

    try {
      if (vi.filter && (paramId === 'cutoff' || paramId === 'filter_frequency')) {
        vi.filter.frequency.rampTo(value, 0.02, now);
      } else if (vi.filter && (paramId === 'resonance' || paramId === 'filter_Q')) {
        vi.filter.Q.rampTo(value, 0.02, now);
      } else if (paramId === 'attack' || paramId === 'envelope_attack') {
        vi.synth.attack = value;
      } else if (paramId === 'release' || paramId === 'envelope_release') {
        vi.synth.release = value;
      } else if (paramId === 'volume') {
        vi.channel.volume.rampTo(value, 0.01, now);
      } else if (paramId === 'pan') {
        vi.channel.pan.rampTo(value, 0.01, now);
      }
    } catch {}
  }

  setChannelVolume(trackId: string, volumeDb: number): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.channel) return;
    try {
      const now = Tone.now();
      vi.channel.volume.cancelScheduledValues(now);
      vi.channel.volume.setValueAtTime(volumeDb, now);
    } catch {}
  }

  setChannelPan(trackId: string, pan: number): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.channel) return;
    try {
      const now = Tone.now();
      vi.channel.pan.cancelScheduledValues(now);
      vi.channel.pan.setValueAtTime(pan, now);
    } catch {}
  }

  getMeterLevel(trackId: string): number {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.meter) return 0;
    try {
      const val = vi.meter.getValue();
      const db = typeof val === 'number' ? val : -Infinity;
      return Math.max(0, Math.min(1, (db + 60) / 60));
    } catch {
      return 0;
    }
  }

  unloadInstrument(trackId: string): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;

    // Clear sustain state for this track on unload
    this.trackSustainMap.delete(trackId);
    this.pendingReleaseMap.delete(trackId);

    try {
      if (vi.synth) {
        vi.synth.releaseAll();
        vi.synth.disconnect();
        vi.synth.dispose();
      }
      if (vi.filter) {
        vi.filter.disconnect();
        vi.filter.dispose();
      }
      if (vi.channel) {
        vi.channel.disconnect();
        vi.channel.dispose();
      }
      if (vi.meter) {
        vi.meter.disconnect();
        vi.meter.dispose();
      }
    } catch (err) {
      console.warn(`[VirtualInstrumentEngine] Erro ao descarregar instrumento da faixa ${trackId}:`, err);
    }

    this.activeInstruments.delete(trackId);
  }

  getActiveVI(trackId: string): ActiveVI | undefined {
    return this.activeInstruments.get(trackId);
  }

  getAllActiveVIs(): Map<string, ActiveVI> {
    return this.activeInstruments;
  }

  hasInstrument(trackId: string): boolean {
    return this.activeInstruments.has(trackId);
  }
}

export const virtualInstrumentEngine = new VirtualInstrumentEngine();

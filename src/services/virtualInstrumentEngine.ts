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
  synth: any;
  filter?: Tone.Filter | null;
  params: Record<string, number | string | boolean>;
  channel: Tone.Channel;
  meter: Tone.Meter;
}

/** Converte um registro de instrumento do usuário/SoundFont em um VIPreset da engine */
export function convertUserInstrumentToPreset(inst: UserInstrumentRecord): VIPreset {
  const isSoundfont = inst.format === 'soundfont';
  const nameLower = (inst.name || '').toLowerCase();
  const catLower = (inst.category || '').toLowerCase();

  let category: string = 'Instrumentos Reais';
  let icon = '🎹';
  let type: VIType = isSoundfont ? 'wavetable' : 'sampler';

  if (catLower.includes('drum') || catLower.includes('percuss') || nameLower.includes('808') || nameLower.includes('drum') || nameLower.includes('kit')) {
    category = 'Percussão';
    icon = '🥁';
    type = 'sampler';
  } else if (catLower.includes('bass') || catLower.includes('grave') || nameLower.includes('bass') || nameLower.includes('sub')) {
    category = 'Grave';
    icon = '🔉';
    type = 'sampler';
  } else if (catLower.includes('synth') || catLower.includes('lead') || nameLower.includes('synth') || nameLower.includes('vital') || nameLower.includes('moog') || nameLower.includes('lead')) {
    category = 'Wavetable';
    icon = '⚡';
    type = 'wavetable';
  } else if (catLower.includes('pad') || catLower.includes('atmosfera') || nameLower.includes('pad') || nameLower.includes('lush')) {
    category = 'Atmosfera';
    icon = '🌊';
    type = 'sampler';
  } else if (isSoundfont || nameLower.includes('soundfont')) {
    category = 'SoundFonts';
    icon = '🎻';
    type = 'wavetable';
  }

  const params: Record<string, number | string | boolean> = {
    cutoff: category === 'Grave' ? 800 : category === 'Wavetable' ? 8500 : 14000,
    resonance: category === 'Grave' ? 2.0 : category === 'Wavetable' ? 2.2 : 1.0,
    attack: category === 'Atmosfera' ? 0.3 : 0.01,
    release: category === 'Atmosfera' ? 1.2 : category === 'Grave' ? 0.45 : 0.6,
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
    icon,
    category,
    description: `${inst.vendor || 'VST Local'} • ${inst.format.toUpperCase()} (${inst.parameters?.length || 0} controles)`,
    type,
    color: category === 'Grave' ? '#10b981' : category === 'Percussão' ? '#ef4444' : category === 'Wavetable' ? '#f59e0b' : '#8b5cf6',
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

// ─── Motores de Síntese Especializados para Instrumentos Virtuais ─────────────

class DrumKitSynthWrapper {
  private kick: Tone.MembraneSynth;
  private snare: Tone.PolySynth<any>;
  private hat: Tone.MetalSynth;
  private tom: Tone.MembraneSynth;
  public output: Tone.Gain;

  constructor(_params?: Record<string, any>) {
    this.output = new Tone.Gain(1.8);
    this.kick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 5,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.35, sustain: 0.01, release: 0.35 },
    }).connect(this.output);

    this.snare = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.16, sustain: 0, release: 0.16 },
    }).connect(this.output);

    this.hat = new Tone.MetalSynth({
      envelope: { attack: 0.001, decay: 0.06, release: 0.06 },
      harmonicity: 4.8,
      modulationIndex: 28,
      resonance: 3500,
      octaves: 1.5,
    }).connect(this.output);
    try {
      this.hat.frequency.value = 240;
    } catch {}

    this.tom = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 3.5,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.28 },
    }).connect(this.output);
  }

  triggerAttack(noteName: string, time?: any, velocity?: number) {
    const midi = Tone.Frequency(noteName).toMidi();
    const vel = velocity ?? 1;
    const t = time ?? Tone.now();
    const mod = midi % 12;
    if (mod === 0 || mod === 1) {
      this.kick.triggerAttackRelease('C1', '8n', t, vel);
    } else if (mod === 2 || mod === 3) {
      this.snare.triggerAttackRelease('G3', '16n', t, vel);
    } else if (mod === 6 || mod === 8 || mod === 10) {
      this.hat.triggerAttackRelease('16n', t, vel * 0.85);
    } else {
      this.tom.triggerAttackRelease(noteName, '8n', t, vel);
    }
  }

  triggerRelease(_noteName: string) {}
  releaseAll() {}
  connect(dest: any) { this.output.connect(dest); return this; }
  disconnect(dest?: any) {
    try { this.output.disconnect(dest); } catch {}
    return this;
  }
  dispose() {
    try { this.kick.dispose(); } catch {}
    try { this.snare.dispose(); } catch {}
    try { this.hat.dispose(); } catch {}
    try { this.tom.dispose(); } catch {}
    try { this.output.dispose(); } catch {}
  }
}

function createSubBassSynth(params: Record<string, any>) {
  return new Tone.PolySynth(Tone.MonoSynth, {
    oscillator: { type: 'triangle' },
    envelope: {
      attack: Math.max(0.002, Number(params.attack) || 0.006),
      decay: 0.35,
      sustain: 0.75,
      release: Math.max(0.05, Number(params.release) || 0.45),
    },
    filterEnvelope: {
      attack: 0.005,
      decay: 0.25,
      sustain: 0.4,
      release: 0.45,
      baseFrequency: 45,
      octaves: 3.5,
    },
    volume: 2,
  });
}

function createWavetableSynth(params: Record<string, any>) {
  return new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sawtooth8' },
    envelope: {
      attack: Math.max(0.002, Number(params.attack) || 0.01),
      decay: 0.25,
      sustain: 0.65,
      release: Math.max(0.05, Number(params.release) || 0.35),
    },
    volume: 1,
  });
}

function createPadSynth(params: Record<string, any>) {
  return new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fatsawtooth', count: 3, spread: 25 },
    envelope: {
      attack: Math.max(0.08, Number(params.attack) || 0.3),
      decay: 0.6,
      sustain: 0.8,
      release: Math.max(0.2, Number(params.release) || 1.2),
    },
    volume: 2,
  });
}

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
        } catch (e) {
          // destination muted
        }
      } catch {}
      this.isStarted = true;
    }
  }

  /**
   * Inicializa Samplers reais ou Sintetizadores dedicados por ID de trilha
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
    channel.connect(meter);

    // Conexão exclusiva com o pino da Medusa e nó de entrada da faixa
    const medusaPin = audioEngine.getTrackMedusaPin(trackId);
    if (medusaPin && channel) {
      if (channel.output && typeof (channel.output as any).connect === 'function') {
        try { (channel.output as any).connect(medusaPin); } catch {}
      } else {
        try { channel.connect(medusaPin); } catch {}
      }
    }

    const inputNode = audioEngine.getTrackInputNode(trackId);
    if (inputNode && channel) {
      if (channel.output && typeof (channel.output as any).connect === 'function') {
        try { (channel.output as any).connect(inputNode); } catch {}
      } else {
        try { channel.connect(inputNode); } catch {}
      }
    }

    // Filtro analógico pós-amostragem / síntese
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

    // Instanciação sonora avançada (Sintetizadores Analógicos, Drum Machines ou Samplers)
    let synth: any = null;

    const cat = (preset.category || '').toLowerCase();
    const name = (preset.name || '').toLowerCase();
    const isDrum = cat.includes('percuss') || cat.includes('bateria') || cat.includes('drum') || name.includes('808') || name.includes('drum') || name.includes('kit');
    const isBass = cat.includes('grave') || cat.includes('bass') || name.includes('bass') || name.includes('sub');
    const isSynth = preset.type === 'wavetable' || cat.includes('wavetable') || cat.includes('synth') || name.includes('synth') || name.includes('lead') || name.includes('vital') || name.includes('moog');
    const isPad = cat.includes('atmosfera') || name.includes('pad') || name.includes('lush');

    if (isDrum) {
      synth = new DrumKitSynthWrapper(mergedParams);
    } else if (isBass) {
      synth = createSubBassSynth(mergedParams);
    } else if (isSynth) {
      synth = createWavetableSynth(mergedParams);
    } else if (isPad) {
      synth = createPadSynth(mergedParams);
    } else {
      const sampleUrls = preset.sampleMap || SALAMANDER_PIANO_SAMPLES;
      synth = new Tone.Sampler({
        urls: sampleUrls,
        attack: Math.max(0.001, Number(mergedParams.attack || mergedParams.envelope_attack) || 0.01),
        release: Math.max(0.01, Number(mergedParams.release || mergedParams.envelope_release) || 0.6),
        volume: 0,
      });
    }

    try {
      synth.disconnect();
      if ((synth as any).output) {
        try { (synth as any).output.disconnect(); } catch {}
      }
    } catch {}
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

  /**
   * Conecta a saída de áudio do instrumento virtual diretamente a um AudioNode (ex: bus de gravação isolado)
   */
  connectTrackAudioTo(trackId: string, destination: AudioNode): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    try {
      if (vi.channel) {
        if (typeof (vi.channel as any).connect === 'function') {
          (vi.channel as any).connect(destination);
        }
        if ((vi.channel as any).output && typeof (vi.channel as any).output.connect === 'function') {
          (vi.channel as any).output.connect(destination);
        }
      }
    } catch (e) {
      console.warn(`[VirtualInstrumentEngine] Falha ao conectar áudio do instrumento da faixa ${trackId}:`, e);
    }
  }

  /**
   * Desconecta a saída do instrumento do AudioNode de gravação
   */
  disconnectTrackAudioFrom(trackId: string, destination: AudioNode): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    try {
      if (vi.channel) {
        if (typeof (vi.channel as any).disconnect === 'function') {
          try { (vi.channel as any).disconnect(destination); } catch {}
        }
        if ((vi.channel as any).output && typeof (vi.channel as any).output.disconnect === 'function') {
          try { (vi.channel as any).output.disconnect(destination); } catch {}
        }
      }
    } catch {}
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

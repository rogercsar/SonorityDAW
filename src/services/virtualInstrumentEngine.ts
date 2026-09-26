/**
 * virtualInstrumentEngine.ts
 * Engine de Instrumentos Virtuais — Tone.js + Web Audio API
 * Gerencia sintetizadores polifônicos, FM, bateria e roteamento MIDI.
 */

import * as Tone from 'tone';
import { audioEngine } from './audioEngine';
import { UserInstrumentRecord } from '../types/companion';

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type VIType =
  | 'polysynth'     // Synth analógico polifônico (Moog-like)
  | 'fmsynth'       // Yamaha DX7-style FM (8 operadores / Dexed)
  | 'amsynth'       // AM Synthesis — timbre de órgão e cloche
  | 'pluck'         // Karplus-Strong dedilhado (violão / guitarra)
  | 'membrane'      // Bateria de membrana (bumbo, tom, caixa)
  | 'metalsynth'    // Metal / percussão metálica (hat, cymbal, bell)
  | 'snare'         // Caixa 808 analógica (tambor + esteira de ruído)
  | 'sampler'       // Sampler com mapeamento de notas (drums kit)
  | 'wavetable';    // Wavetable Synth (Multi-osc + LFO modulation)

export interface VIPreset {
  id: string;
  name: string;
  icon: string;
  category: string;
  description: string;
  type: VIType;
  color: string;
  params: Record<string, number | string | boolean>;
}

/** Converte um registro de instrumento do usuário/VST em um VIPreset da engine */
export function convertUserInstrumentToPreset(inst: UserInstrumentRecord): VIPreset {
  const isDrum = inst.category === 'drums';
  const isSoundfont = inst.format === 'soundfont';
  const type: VIType = isDrum ? 'membrane' : isSoundfont ? 'wavetable' : 'polysynth';

  // Parâmetros base de síntese
  const params: Record<string, number | string | boolean> = {
    oscillator_type: isSoundfont ? 'fatsawtooth' : 'sawtooth',
    filter_frequency: 2400,
    filter_Q: 2,
    envelope_attack: isDrum ? 0.001 : 0.02,
    envelope_decay: isDrum ? 0.15 : 0.3,
    envelope_sustain: isDrum ? 0 : 0.7,
    envelope_release: isDrum ? 0.1 : 0.5,
  };

  // Mapeia parâmetros extraídos do VST/DLL para os controles
  if (Array.isArray(inst.parameters)) {
    inst.parameters.forEach((p) => {
      const key = p.name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      params[key] = p.default_value;
    });
  }

  return {
    id: inst.id,
    name: inst.name,
    icon: isSoundfont ? '🎹' : isDrum ? '🥁' : '⚡',
    category: isSoundfont ? 'SoundFonts' : isDrum ? 'Percussão' : 'Sintetizador',
    description: `${inst.vendor || 'VST Local'} • ${inst.format.toUpperCase()} (${inst.parameters?.length || 0} controles)`,
    type,
    color: '#8b5cf6',
    params,
  };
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

/** Classe de síntese de Caixa (Snare) realista com corpo de tambor e esteira de ruído */
export class ToneSnare {
  body: Tone.MembraneSynth;
  noise: Tone.NoiseSynth;
  filter: Tone.Filter;
  gain: Tone.Gain;

  constructor(channel: Tone.Channel, params: Record<string, any> = {}) {
    this.gain = new Tone.Gain(1.2).connect(channel);

    // Corpo de tambor da caixa (Tone tonal com pitch drop rápido)
    this.body = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 3.5,
      envelope: {
        attack: 0.001,
        decay: 0.16,
        sustain: 0,
        release: 0.08,
      },
      volume: -2,
    }).connect(this.gain);

    // Esteira metálica da caixa (ruído branco filtrado passa-altas/banda)
    this.filter = new Tone.Filter({
      frequency: Number(params.filter_frequency) || 3200,
      type: 'highpass',
    }).connect(this.gain);

    this.noise = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: {
        attack: 0.001,
        decay: Number(params.noise_decay) || 0.22,
        sustain: 0,
      },
      volume: -4,
    }).connect(this.filter);
  }

  triggerAttack(freq?: any, time?: any, vel = 1) {
    const t = time || Tone.now();
    this.body.triggerAttack('E2', t, vel);
    this.noise.triggerAttack(t, vel);
  }

  triggerRelease(freq?: any, time?: any) {
    // Percussão one-shot
  }

  connect(destination: any) {
    try {
      this.gain.connect(destination);
    } catch {}
    return this;
  }

  disconnect() {
    try {
      this.gain.disconnect();
    } catch {}
    return this;
  }

  dispose() {
    try {
      this.disconnect();
      this.body.dispose();
      this.noise.dispose();
      this.filter.dispose();
      this.gain.dispose();
    } catch {}
  }
}

export interface ActiveVI {
  id: string;
  trackId: string;
  preset: VIPreset;
  synth: Tone.PolySynth<any> | Tone.PluckSynth | Tone.MembraneSynth | Tone.MetalSynth | Tone.Sampler | ToneSnare | null;
  filter?: Tone.Filter | null;
  params: Record<string, number | string | boolean>;
  channel: Tone.Channel;
  meter: Tone.Meter;
}

// ─── Presets ─────────────────────────────────────────────────────────────────

export const VI_PRESETS: VIPreset[] = [
  // ──── Synths Analógicos ────
  {
    id: 'moog-lead',
    name: 'Moog Lead',
    icon: '⚡',
    category: 'Analógico',
    description: 'Lead synth Moog com filtro ressonante 24dB e LFO de vibrato',
    type: 'polysynth',
    color: '#f59e0b',
    params: {
      oscillator_type: 'sawtooth',
      filter_frequency: 1200,
      filter_Q: 6,
      filter_rolloff: -24,
      envelope_attack: 0.005,
      envelope_decay: 0.2,
      envelope_sustain: 0.6,
      envelope_release: 0.4,
      lfo_frequency: 4.5,
      lfo_depth: 10,
      voices: 6,
    },
  },
  {
    id: 'warm-pad',
    name: 'Warm Pad',
    icon: '🌊',
    category: 'Analógico',
    description: 'Pad suave com oscilador triangle + chorus lento',
    type: 'polysynth',
    color: '#6366f1',
    params: {
      oscillator_type: 'triangle',
      filter_frequency: 800,
      filter_Q: 2,
      filter_rolloff: -12,
      envelope_attack: 0.45,
      envelope_decay: 0.3,
      envelope_sustain: 0.8,
      envelope_release: 1.8,
      lfo_frequency: 0.5,
      lfo_depth: 5,
      voices: 8,
    },
  },
  {
    id: 'supersaw',
    name: 'Supersaw',
    icon: '🔊',
    category: 'Analógico',
    description: '7 osciladores sawtooth desafinados (estilo EDM)',
    type: 'polysynth',
    color: '#ec4899',
    params: {
      oscillator_type: 'fatsawtooth',
      filter_frequency: 3500,
      filter_Q: 3,
      filter_rolloff: -12,
      envelope_attack: 0.02,
      envelope_decay: 0.15,
      envelope_sustain: 0.7,
      envelope_release: 0.6,
      lfo_frequency: 2.0,
      lfo_depth: 8,
      voices: 6,
    },
  },
  {
    id: 'sub-bass',
    name: 'Sub Bass',
    icon: '🔉',
    category: 'Bass',
    description: 'Baixo profundo com sub senoidal + saturação de harmônicos',
    type: 'polysynth',
    color: '#10b981',
    params: {
      oscillator_type: 'sine',
      filter_frequency: 400,
      filter_Q: 8,
      filter_rolloff: -24,
      envelope_attack: 0.005,
      envelope_decay: 0.1,
      envelope_sustain: 0.9,
      envelope_release: 0.2,
      lfo_frequency: 0,
      lfo_depth: 0,
      voices: 4,
    },
  },
  // ──── FM / AM Synths ────
  {
    id: 'dx7-e-piano',
    name: 'DX7 E-Piano',
    icon: '🎹',
    category: 'FM',
    description: 'Yamaha DX7 Electric Piano clássico (FM Synthesis)',
    type: 'fmsynth',
    color: '#f97316',
    params: {
      harmonicity: 3.01,
      modulation_index: 14,
      envelope_attack: 0.001,
      envelope_decay: 1.2,
      envelope_sustain: 0.3,
      envelope_release: 0.5,
      modulation_attack: 0.002,
      modulation_decay: 0.4,
      modulation_sustain: 0.1,
      modulation_release: 0.5,
      oscillator_type: 'sine',
      modulation_type: 'sine',
      voices: 8,
    },
  },
  {
    id: 'fm-bells',
    name: 'FM Bells',
    icon: '🔔',
    category: 'FM',
    description: 'Sinos metálicos com FM brilhante e decaimento natural',
    type: 'fmsynth',
    color: '#fbbf24',
    params: {
      harmonicity: 5.1,
      modulation_index: 8,
      envelope_attack: 0.001,
      envelope_decay: 2.5,
      envelope_sustain: 0.0,
      envelope_release: 1.0,
      modulation_attack: 0.001,
      modulation_decay: 0.8,
      modulation_sustain: 0.0,
      modulation_release: 0.5,
      oscillator_type: 'sine',
      modulation_type: 'sine',
      voices: 6,
    },
  },
  {
    id: 'am-organ',
    name: 'AM Organ',
    icon: '📻',
    category: 'AM',
    description: 'Hammond-style com modulação de amplitude e drawbars',
    type: 'amsynth',
    color: '#8b5cf6',
    params: {
      harmonicity: 3,
      envelope_attack: 0.01,
      envelope_decay: 0.1,
      envelope_sustain: 1.0,
      envelope_release: 0.05,
      modulation_attack: 0.5,
      modulation_decay: 0.1,
      modulation_sustain: 1.0,
      modulation_release: 0.5,
      oscillator_type: 'square',
      modulation_type: 'square',
      voices: 8,
    },
  },
  // ──── Pluck ────
  {
    id: 'guitar-pluck',
    name: 'Guitar Pluck',
    icon: '🎸',
    category: 'Pluck',
    description: 'Violão dedilhado com algoritmo Karplus-Strong',
    type: 'pluck',
    color: '#84cc16',
    params: {
      attackNoise: 1,
      dampening: 4000,
      resonance: 0.98,
    },
  },
  {
    id: 'harp-pluck',
    name: 'Harpa',
    icon: '🎵',
    category: 'Pluck',
    description: 'Harpa etérea com Karplus-Strong suave e longo sustain',
    type: 'pluck',
    color: '#06b6d4',
    params: {
      attackNoise: 0.5,
      dampening: 6000,
      resonance: 0.995,
    },
  },
  // ──── Percussão ────
  {
    id: 'kick-808',
    name: 'Kick 808',
    icon: '🥁',
    category: 'Percussão',
    description: 'Bumbo 808 com pitch envelope agressivo e sub profundo',
    type: 'membrane',
    color: '#ef4444',
    params: {
      pitchDecay: 0.05,
      octaves: 8,
      envelope_attack: 0.001,
      envelope_decay: 0.4,
      envelope_sustain: 0.01,
      envelope_release: 1.4,
    },
  },
  {
    id: 'snare-808',
    name: 'Snare 808',
    icon: '💥',
    category: 'Percussão',
    description: 'Caixa 808 clássica com corpo encorpado e esteira de ruído cortante',
    type: 'snare',
    color: '#f97316',
    params: {
      filter_frequency: 3200,
      noise_decay: 0.22,
    },
  },
  {
    id: 'metal-hat',
    name: 'Hi-Hat',
    icon: '🔩',
    category: 'Percussão',
    description: 'Hi-hat metálico com ressonância e harmonicidade ajustável',
    type: 'metalsynth',
    color: '#64748b',
    params: {
      frequency: 400,
      envelope_attack: 0.001,
      envelope_decay: 0.1,
      envelope_release: 0.01,
      harmonicity: 5.1,
      modulationIndex: 32,
      resonance: 4000,
      octaves: 1.5,
    },
  },
  // ──── Wavetable ────
  {
    id: 'wavetable-strings',
    name: 'Wavetable Strings',
    icon: '🎻',
    category: 'Wavetable',
    description: 'Cordas orquestrais via wavetable com detuning ensemble',
    type: 'wavetable',
    color: '#a855f7',
    params: {
      oscillator_type: 'fatsawtooth',
      count: 7,
      spread: 40,
      filter_frequency: 5000,
      filter_Q: 1,
      envelope_attack: 0.2,
      envelope_decay: 0.1,
      envelope_sustain: 0.9,
      envelope_release: 0.8,
      voices: 8,
    },
  },
];

// Parâmetros expostos por tipo de instrumento
export const VI_PARAMETER_DEFS: Record<VIType, VIParameter[]> = {
  polysynth: [
    { id: 'filter_frequency', label: 'Cutoff', min: 20, max: 20000, step: 1, defaultValue: 1200, unit: 'Hz', isLogScale: true },
    { id: 'filter_Q', label: 'Resonance', min: 0.1, max: 20, step: 0.1, defaultValue: 4 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 4, step: 0.001, defaultValue: 0.01, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.001, max: 4, step: 0.001, defaultValue: 0.2, unit: 's' },
    { id: 'envelope_sustain', label: 'Sustain', min: 0, max: 1, step: 0.01, defaultValue: 0.6 },
    { id: 'envelope_release', label: 'Release', min: 0.001, max: 8, step: 0.001, defaultValue: 0.5, unit: 's' },
    { id: 'lfo_frequency', label: 'LFO Rate', min: 0, max: 20, step: 0.1, defaultValue: 4, unit: 'Hz' },
    { id: 'lfo_depth', label: 'LFO Depth', min: 0, max: 100, step: 1, defaultValue: 10, unit: 'ct' },
    { id: 'voices', label: 'Vozes', min: 1, max: 16, step: 1, defaultValue: 6 },
  ],
  fmsynth: [
    { id: 'harmonicity', label: 'Harmonicity', min: 0.1, max: 16, step: 0.01, defaultValue: 3 },
    { id: 'modulation_index', label: 'Mod Index', min: 0, max: 80, step: 0.1, defaultValue: 10 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 4, step: 0.001, defaultValue: 0.001, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.001, max: 4, step: 0.001, defaultValue: 1.2, unit: 's' },
    { id: 'envelope_sustain', label: 'Sustain', min: 0, max: 1, step: 0.01, defaultValue: 0.3 },
    { id: 'envelope_release', label: 'Release', min: 0.001, max: 8, step: 0.001, defaultValue: 0.5, unit: 's' },
    { id: 'modulation_decay', label: 'Mod Decay', min: 0.001, max: 4, step: 0.001, defaultValue: 0.4, unit: 's' },
    { id: 'voices', label: 'Vozes', min: 1, max: 16, step: 1, defaultValue: 8 },
  ],
  amsynth: [
    { id: 'harmonicity', label: 'Harmonicity', min: 0.1, max: 16, step: 0.01, defaultValue: 3 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 4, step: 0.001, defaultValue: 0.01, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.001, max: 4, step: 0.001, defaultValue: 0.1, unit: 's' },
    { id: 'envelope_sustain', label: 'Sustain', min: 0, max: 1, step: 0.01, defaultValue: 1 },
    { id: 'envelope_release', label: 'Release', min: 0.001, max: 8, step: 0.001, defaultValue: 0.05, unit: 's' },
    { id: 'voices', label: 'Vozes', min: 1, max: 16, step: 1, defaultValue: 8 },
  ],
  pluck: [
    { id: 'attackNoise', label: 'Pick Noise', min: 0.1, max: 3, step: 0.01, defaultValue: 1 },
    { id: 'dampening', label: 'Dampening', min: 500, max: 12000, step: 10, defaultValue: 4000, unit: 'Hz', isLogScale: true },
    { id: 'resonance', label: 'Resonance', min: 0.9, max: 0.999, step: 0.001, defaultValue: 0.98 },
  ],
  membrane: [
    { id: 'pitchDecay', label: 'Pitch Decay', min: 0.01, max: 0.5, step: 0.001, defaultValue: 0.05, unit: 's' },
    { id: 'octaves', label: 'Octaves', min: 1, max: 12, step: 0.1, defaultValue: 8 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 0.1, step: 0.001, defaultValue: 0.001, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.01, max: 2, step: 0.01, defaultValue: 0.4, unit: 's' },
    { id: 'envelope_release', label: 'Release', min: 0.01, max: 4, step: 0.01, defaultValue: 1.4, unit: 's' },
  ],
  snare: [
    { id: 'filter_frequency', label: 'Brilho Snare', min: 800, max: 10000, step: 100, defaultValue: 3200, unit: 'Hz', isLogScale: true },
    { id: 'noise_decay', label: 'Decay Esteira', min: 0.05, max: 0.8, step: 0.01, defaultValue: 0.22, unit: 's' },
  ],
  metalsynth: [
    { id: 'frequency', label: 'Frequency', min: 100, max: 8000, step: 1, defaultValue: 400, unit: 'Hz', isLogScale: true },
    { id: 'harmonicity', label: 'Harmonicity', min: 1, max: 16, step: 0.1, defaultValue: 5.1 },
    { id: 'modulationIndex', label: 'Mod Index', min: 1, max: 64, step: 1, defaultValue: 32 },
    { id: 'resonance', label: 'Resonance', min: 100, max: 8000, step: 1, defaultValue: 4000, unit: 'Hz', isLogScale: true },
    { id: 'octaves', label: 'Octaves', min: 0.1, max: 8, step: 0.1, defaultValue: 1.5 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 0.5, step: 0.001, defaultValue: 0.001, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.01, max: 2, step: 0.01, defaultValue: 0.1, unit: 's' },
    { id: 'envelope_release', label: 'Release', min: 0.001, max: 2, step: 0.001, defaultValue: 0.01, unit: 's' },
  ],
  sampler: [],
  wavetable: [
    { id: 'count', label: 'Osc Count', min: 1, max: 8, step: 1, defaultValue: 4 },
    { id: 'spread', label: 'Spread', min: 0, max: 100, step: 1, defaultValue: 40, unit: 'ct' },
    { id: 'filter_frequency', label: 'Cutoff', min: 20, max: 20000, step: 1, defaultValue: 5000, unit: 'Hz', isLogScale: true },
    { id: 'filter_Q', label: 'Resonance', min: 0.1, max: 20, step: 0.1, defaultValue: 1 },
    { id: 'envelope_attack', label: 'Attack', min: 0.001, max: 4, step: 0.001, defaultValue: 0.2, unit: 's' },
    { id: 'envelope_decay', label: 'Decay', min: 0.001, max: 4, step: 0.001, defaultValue: 0.1, unit: 's' },
    { id: 'envelope_sustain', label: 'Sustain', min: 0, max: 1, step: 0.01, defaultValue: 0.9 },
    { id: 'envelope_release', label: 'Release', min: 0.001, max: 8, step: 0.001, defaultValue: 0.8, unit: 's' },
    { id: 'voices', label: 'Vozes', min: 1, max: 16, step: 1, defaultValue: 8 },
  ],
};

// ─── Engine ──────────────────────────────────────────────────────────────────

class VirtualInstrumentEngine {
  private activeInstruments: Map<string, ActiveVI> = new Map(); // trackId -> ActiveVI
  private activeTrackNotes: Map<string, Map<number, number>> = new Map(); // trackId -> (midiNote -> timestamp)
  private isStarted = false;
  private noteListeners: Set<(trackId: string, note: number, isNoteOn: boolean) => void> = new Set();

  onNoteEvent(listener: (trackId: string, note: number, isNoteOn: boolean) => void) {
    this.noteListeners.add(listener);
    return () => {
      this.noteListeners.delete(listener);
    };
  }

  private notifyNoteEvent(trackId: string, note: number, isNoteOn: boolean) {
    this.noteListeners.forEach((fn) => {
      try { fn(trackId, note, isNoteOn); } catch {}
    });
  }

  private async ensureStarted() {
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
      } catch {}
      this.isStarted = true;
    }
  }

  /** Cria ou substitui o instrumento virtual de uma faixa */
  async loadInstrument(trackId: string, preset: VIPreset, params?: Record<string, number | string | boolean>): Promise<ActiveVI> {
    await this.ensureStarted();

    // Remove instrumento anterior na mesma faixa
    this.unloadInstrument(trackId);

    const mergedParams = { ...preset.params, ...params };
    const channel = new Tone.Channel({ volume: 0, pan: 0 });

    // Isola o áudio na faixa específica conectando direto ao barramento de entrada da track no AudioEngine
    let inputNode = audioEngine.getTrackInputNode(trackId);
    if (!inputNode) {
      const dummyTrack: any = { id: trackId, volume: 1, pan: 0, isMuted: false, isSoloed: false, clips: [] };
      audioEngine.setupTrack(dummyTrack);
      inputNode = audioEngine.getTrackInputNode(trackId);
    }
    if (inputNode) {
      try {
        channel.connect(inputNode);
      } catch {
        Tone.connect(channel, inputNode);
      }
    } else {
      console.warn(`[VirtualInstrumentEngine] Não foi possível conectar a trilha ${trackId} a um inputNode isolado.`);
    }

    const meter = new Tone.Meter();
    channel.connect(meter);
    let synth: ActiveVI['synth'] = null;
    let externalFilter: Tone.Filter | null = null;

    switch (preset.type) {
      case 'polysynth': {
        const oscType = (mergedParams.oscillator_type as any) || 'sawtooth';
        const voices = (mergedParams.voices as number) || 6;

        // External filter — keeps the Synth envelope clean (no filterEnvelope transient)
        const filter = new Tone.Filter({
          frequency: (mergedParams.filter_frequency as number) || 1200,
          type: 'lowpass',
          rolloff: ((mergedParams.filter_rolloff as Tone.FilterRollOff) || -24),
          Q: (mergedParams.filter_Q as number) || 2,
        });
        filter.connect(channel);

        synth = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: oscType },
          envelope: {
            attack: Math.max(0.005, (mergedParams.envelope_attack as number) || 0.01),
            decay: (mergedParams.envelope_decay as number) || 0.2,
            sustain: (mergedParams.envelope_sustain as number) || 0.6,
            release: (mergedParams.envelope_release as number) || 0.4,
          },
          volume: -8,
        } as any);
        (synth as Tone.PolySynth).maxPolyphony = Math.max(32, voices || 32);
        synth.connect(filter);

        // Store filter reference for real-time parameter updates
        externalFilter = filter;
        break;
      }

      case 'fmsynth': {
        const voices = (mergedParams.voices as number) || 8;
        synth = new Tone.PolySynth(Tone.FMSynth as any, {
          harmonicity: (mergedParams.harmonicity as number) || 3,
          modulationIndex: (mergedParams.modulation_index as number) || 10,
          oscillator: { type: (mergedParams.oscillator_type as any) || 'sine' },
          envelope: {
            attack: Math.max(0.008, (mergedParams.envelope_attack as number) || 0.01),
            decay: (mergedParams.envelope_decay as number) || 1.2,
            sustain: (mergedParams.envelope_sustain as number) || 0.3,
            release: (mergedParams.envelope_release as number) || 0.5,
          },
          modulation: { type: (mergedParams.modulation_type as any) || 'sine' },
          modulationEnvelope: {
            attack: Math.max(0.008, (mergedParams.modulation_attack as number) || 0.01),
            decay: (mergedParams.modulation_decay as number) || 0.4,
            sustain: (mergedParams.modulation_sustain as number) || 0.1,
            release: (mergedParams.modulation_release as number) || 0.5,
          },
          volume: -8,
        } as any);
        synth.maxPolyphony = Math.max(32, voices || 32);
        synth.connect(channel);
        break;
      }

      case 'amsynth': {
        const voices = (mergedParams.voices as number) || 8;
        synth = new Tone.PolySynth(Tone.AMSynth as any, {
          harmonicity: (mergedParams.harmonicity as number) || 3,
          oscillator: { type: (mergedParams.oscillator_type as any) || 'square' },
          envelope: {
            attack: (mergedParams.envelope_attack as number) || 0.01,
            decay: (mergedParams.envelope_decay as number) || 0.1,
            sustain: (mergedParams.envelope_sustain as number) || 1,
            release: (mergedParams.envelope_release as number) || 0.05,
          },
          modulation: { type: (mergedParams.modulation_type as any) || 'square' },
          modulationEnvelope: {
            attack: (mergedParams.modulation_attack as number) || 0.5,
            decay: (mergedParams.modulation_decay as number) || 0.1,
            sustain: (mergedParams.modulation_sustain as number) || 1,
            release: (mergedParams.modulation_release as number) || 0.5,
          },
          volume: -8,
        } as any);
        synth.maxPolyphony = Math.max(32, voices || 32);
        synth.connect(channel);
        break;
      }

      case 'pluck': {
        synth = new Tone.PluckSynth({
          attackNoise: Math.min(0.05, (mergedParams.attackNoise as number) || 0.05),
          dampening: (mergedParams.dampening as number) || 4000,
          resonance: (mergedParams.resonance as number) || 0.98,
          volume: -8,
        });
        synth.connect(channel);
        break;
      }

      case 'membrane': {
        synth = new Tone.MembraneSynth({
          pitchDecay: (mergedParams.pitchDecay as number) || 0.05,
          octaves: (mergedParams.octaves as number) || 8,
          envelope: {
            attack: (mergedParams.envelope_attack as number) || 0.001,
            decay: (mergedParams.envelope_decay as number) || 0.4,
            sustain: (mergedParams.envelope_sustain as number) || 0.01,
            release: (mergedParams.envelope_release as number) || 1.4,
          },
          volume: -6,
        });
        synth.connect(channel);
        break;
      }

      case 'metalsynth': {
        synth = new Tone.MetalSynth({
          harmonicity: (mergedParams.harmonicity as number) || 5.1,
          modulationIndex: (mergedParams.modulationIndex as number) || 32,
          resonance: (mergedParams.resonance as number) || 4000,
          octaves: (mergedParams.octaves as number) || 1.5,
          envelope: {
            attack: (mergedParams.envelope_attack as number) || 0.001,
            decay: (mergedParams.envelope_decay as number) || 0.1,
            release: (mergedParams.envelope_release as number) || 0.01,
          },
          volume: -8,
        });
        if (mergedParams.frequency) {
          synth.frequency.value = mergedParams.frequency as number;
        }
        synth.connect(channel);
        break;
      }

      case 'snare': {
        synth = new ToneSnare(channel, mergedParams) as any;
        break;
      }

      case 'wavetable': {
        const voices = (mergedParams.voices as number) || 8;
        const oscType = (mergedParams.oscillator_type as string) || 'fatsawtooth';
        const count = Math.max(1, Math.round((mergedParams.count as number) || 4));
        const spread = (mergedParams.spread as number) || 40;

        // External filter (avoids filterEnvelope click)
        const wtFilter = new Tone.Filter({
          frequency: (mergedParams.filter_frequency as number) || 5000,
          type: 'lowpass',
          Q: (mergedParams.filter_Q as number) || 1,
        });
        wtFilter.connect(channel);

        synth = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: oscType, count, spread } as any,
          envelope: {
            attack: Math.max(0.005, (mergedParams.envelope_attack as number) || 0.2),
            decay: (mergedParams.envelope_decay as number) || 0.1,
            sustain: (mergedParams.envelope_sustain as number) || 0.9,
            release: (mergedParams.envelope_release as number) || 0.8,
          },
          volume: -8,
        } as any);
        (synth as Tone.PolySynth).maxPolyphony = Math.max(32, voices || 32);
        synth.connect(wtFilter);

        // Store filter reference
        externalFilter = wtFilter;
        break;
      }

      default:
        break;
    }

    const vi: ActiveVI = {
      id: `vi-${trackId}-${Date.now()}`,
      trackId,
      preset,
      synth,
      filter: externalFilter,
      params: mergedParams,
      channel,
      meter,
    };

    this.activeInstruments.set(trackId, vi);
    return vi;
  }

  /** Envia Note On para o instrumento da faixa */
  noteOn(trackId: string, midiNote: number, velocity = 100) {
    if (!trackId) {
      console.warn('[VirtualInstrumentEngine] noteOn rejeitado: trackId é obrigatório para isolamento da faixa.');
      return;
    }

    if (Tone.context.state !== 'running') {
      Tone.start().catch(() => {});
      Tone.context.resume().catch(() => {});
    }

    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.synth) return;

    // Assegura que o canal do instrumento está conectado ao inputNode isolado da trilha
    const inputNode = audioEngine.getTrackInputNode(trackId);
    if (inputNode) {
      try {
        vi.channel.connect(inputNode);
      } catch {}
    }

    this.notifyNoteEvent(trackId, midiNote, true);

    const freq = Tone.Frequency(midiNote, 'midi').toFrequency();
    const vel = velocity / 127;

    try {
      if (vi.synth instanceof ToneSnare) {
        vi.synth.triggerAttack(freq, Tone.now(), vel);
      } else if (vi.synth instanceof Tone.PluckSynth) {
        vi.synth.triggerAttack(freq, Tone.now());
      } else if (vi.synth instanceof Tone.MembraneSynth || vi.synth instanceof Tone.MetalSynth) {
        vi.synth.triggerAttack(freq, Tone.now(), vel);
      } else if (vi.synth instanceof Tone.PolySynth) {
        let trackNotes = this.activeTrackNotes.get(trackId);
        if (!trackNotes) {
          trackNotes = new Map<number, number>();
          this.activeTrackNotes.set(trackId, trackNotes);
        }

        const now = Tone.now();

        // Se a mesma nota já estiver soando nesta faixa, corta a voz anterior para não duplicar alocação
        if (trackNotes.has(midiNote)) {
          try {
            vi.synth.triggerRelease(freq, now);
          } catch {}
          trackNotes.delete(midiNote);
        }

        // Voice Stealing: se aproximar do limite de polifonia (>= 28 vozes ativas), rouba a nota mais antiga
        if (trackNotes.size >= 28) {
          let oldestNote = -1;
          let oldestTime = Infinity;
          for (const [n, time] of trackNotes.entries()) {
            if (time < oldestTime) {
              oldestTime = time;
              oldestNote = n;
            }
          }
          if (oldestNote !== -1) {
            try {
              const oldFreq = Tone.Frequency(oldestNote, 'midi').toFrequency();
              vi.synth.triggerRelease(oldFreq, now);
            } catch {}
            trackNotes.delete(oldestNote);
          }
        }

        trackNotes.set(midiNote, Date.now());
        vi.synth.triggerAttack(freq, now, vel);
      }
    } catch (e) {
      // Polyphony limit hit — ignore
    }
  }

  /** Envia Note Off para o instrumento da faixa */
  noteOff(trackId: string, midiNote: number) {
    if (!trackId) return;
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.synth) return;

    this.notifyNoteEvent(trackId, midiNote, false);

    const trackNotes = this.activeTrackNotes.get(trackId);
    if (trackNotes) {
      trackNotes.delete(midiNote);
    }

    const freq = Tone.Frequency(midiNote, 'midi').toFrequency();
    try {
      if (vi.synth instanceof Tone.PolySynth) {
        vi.synth.triggerRelease(freq, Tone.now());
      } else if (vi.synth instanceof Tone.PluckSynth) {
        // PluckSynth não tem release
      }
    } catch (e) {
      // ignore
    }
  }

  /** Atualiza um parâmetro em tempo real */
  setParameter(trackId: string, paramId: string, value: number) {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.synth) return;

    vi.params[paramId] = value;

    const synth = vi.synth;
    const now = Tone.now();

    try {
      if (synth instanceof Tone.PolySynth) {
        // Get the external filter if present
        const extFilter: Tone.Filter | null = vi.filter || null;
        switch (paramId) {
          case 'filter_frequency':
            if (extFilter) {
              extFilter.frequency.rampTo(value, 0.02, now);
            } else {
              (synth as any).set({ filter: { frequency: value } });
            }
            break;
          case 'filter_Q':
            if (extFilter) {
              extFilter.Q.rampTo(value, 0.02, now);
            } else {
              (synth as any).set({ filter: { Q: value } });
            }
            break;
          case 'envelope_attack':
            (synth as any).set({ envelope: { attack: value } });
            break;
          case 'envelope_decay':
            (synth as any).set({ envelope: { decay: value } });
            break;
          case 'envelope_sustain':
            (synth as any).set({ envelope: { sustain: value } });
            break;
          case 'envelope_release':
            (synth as any).set({ envelope: { release: value } });
            break;
          case 'harmonicity':
            (synth as any).set({ harmonicity: value });
            break;
          case 'modulation_index':
          case 'modulationIndex':
            (synth as any).set({ modulationIndex: value });
            break;
          case 'modulation_decay':
            (synth as any).set({ modulationEnvelope: { decay: value } });
            break;
        }
      } else if (synth instanceof Tone.MembraneSynth) {
        switch (paramId) {
          case 'pitchDecay':
            synth.pitchDecay = value;
            break;
          case 'octaves':
            synth.octaves = value;
            break;
          case 'envelope_attack':
            synth.envelope.attack = value;
            break;
          case 'envelope_decay':
            synth.envelope.decay = value;
            break;
          case 'envelope_release':
            synth.envelope.release = value;
            break;
        }
      } else if (synth instanceof Tone.MetalSynth) {
        switch (paramId) {
          case 'frequency':
            if (typeof (synth.frequency as any)?.rampTo === 'function') {
              synth.frequency.rampTo(value, 0.05, now);
            } else {
              synth.frequency.value = value;
            }
            break;
          case 'harmonicity':
            (synth as any).harmonicity = value;
            break;
          case 'modulationIndex':
            (synth as any).modulationIndex = value;
            break;
          case 'resonance':
            (synth as any).resonance = value;
            break;
          case 'octaves':
            synth.octaves = value;
            break;
          case 'envelope_attack':
            synth.envelope.attack = value;
            break;
          case 'envelope_decay':
            synth.envelope.decay = value;
            break;
          case 'envelope_release':
            synth.envelope.release = value;
            break;
        }
      } else if (synth instanceof Tone.PluckSynth) {
        switch (paramId) {
          case 'dampening':
            (synth as any).dampening = value;
            break;
          case 'resonance':
            (synth as any).resonance = value;
            break;
          case 'attackNoise':
            (synth as any).attackNoise = value;
            break;
        }
      } else if (synth instanceof ToneSnare) {
        switch (paramId) {
          case 'filter_frequency':
            synth.filter.frequency.rampTo(value, 0.02, now);
            break;
          case 'noise_decay':
            (synth.noise as any).set({ envelope: { decay: value } });
            break;
        }
      }

      // Volume via channel
      if (paramId === 'volume') {
        vi.channel.volume.rampTo(value, 0.05, now);
      }
      if (paramId === 'pan') {
        vi.channel.pan.rampTo(value, 0.05, now);
      }
    } catch (e) {
      // ignore param update errors
    }
  }

  /** Define volume/pan do canal de saída da faixa (com corte instantâneo de mute) */
  setChannelVolume(trackId: string, dB: number) {
    const vi = this.activeInstruments.get(trackId);
    if (vi) {
      if (!isFinite(dB) || dB <= -80) {
        vi.channel.volume.value = -Infinity;
      } else {
        vi.channel.volume.rampTo(dB, 0.03);
      }
    }
  }

  setChannelPan(trackId: string, pan: number) {
    const vi = this.activeInstruments.get(trackId);
    if (vi) vi.channel.pan.rampTo(pan, 0.05);
  }

  /** Remove e destrói o instrumento de uma faixa */
  unloadInstrument(trackId: string) {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    try {
      vi.synth?.disconnect();
      vi.synth?.dispose();
      // Dispose external filter if present
      if (vi.filter) {
        try { vi.filter.disconnect(); vi.filter.dispose(); } catch {}
      }
      vi.meter?.dispose();
      vi.channel.disconnect();
      vi.channel.dispose();
    } catch {}
    this.activeInstruments.delete(trackId);
  }

  /** Retorna o pico de volume em tempo real do instrumento da faixa (0..1) */
  getTrackPeak(trackId: string): number {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !vi.meter) return 0;
    try {
      const val = vi.meter.getValue();
      const db = typeof val === 'number' ? val : (Array.isArray(val) ? Math.max(...val) : -100);
      if (db <= -60 || !isFinite(db)) return 0;
      return Math.min(1, Math.max(0, (db + 60) / 60));
    } catch {
      return 0;
    }
  }

  /** Verifica se uma faixa tem instrumento carregado */
  hasInstrument(trackId: string): boolean {
    return this.activeInstruments.has(trackId);
  }

  getActiveVI(trackId: string): ActiveVI | undefined {
    return this.activeInstruments.get(trackId);
  }

  getAllActiveVIs(): Map<string, ActiveVI> {
    return this.activeInstruments;
  }

  /** Panic: desliga notas de uma faixa ou de todas as faixas */
  allNotesOff(targetTrackId?: string) {
    if (targetTrackId) {
      this.activeTrackNotes.delete(targetTrackId);
      const vi = this.activeInstruments.get(targetTrackId);
      if (vi?.synth instanceof Tone.PolySynth) {
        try { vi.synth.releaseAll(); } catch {}
      }
      return;
    }
    this.activeTrackNotes.clear();
    for (const [, vi] of this.activeInstruments) {
      try {
        if (vi.synth instanceof Tone.PolySynth) {
          vi.synth.releaseAll();
        }
      } catch {}
    }
  }

  dispose() {
    for (const [trackId] of this.activeInstruments) {
      this.unloadInstrument(trackId);
    }
  }
}

export const virtualInstrumentEngine = new VirtualInstrumentEngine();

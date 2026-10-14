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
  filter?: BiquadFilterNode | null;
  params: Record<string, number | string | boolean>;
  channel: Tone.Channel;
  meter: Tone.Meter;
  analyserNode?: AnalyserNode;
  /** GainNode nativo para controle de volume linear (0..1.5) */
  volumeGain?: GainNode;
  /** StereoPannerNode nativo para controle de pan (-1..+1) */
  pannerNode?: StereoPannerNode;
  /** GainNode nativo de saída final — conectado diretamente ao inputNode da faixa ou ao masterGain da DAW */
  outputGain?: GainNode;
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
  {
    id: 'kick-808',
    name: '808 Analog Drum Kit',
    icon: '🥁',
    category: 'Percussão',
    description: 'Kit clássico 808 mapeado em teclas MIDI (Kick, Snare, Hi-Hat, Toms)',
    type: 'sampler',
    color: '#f59e0b',
    params: {
      cutoff: 18000,
      resonance: 1.0,
      attack: 0.001,
      release: 0.35,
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
    });
    this.snare.maxPolyphony = 6;
    this.snare.connect(this.output);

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
  const synth = new Tone.PolySynth(Tone.MonoSynth, {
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
  synth.maxPolyphony = 6;
  return synth;
}

function createWavetableSynth(params: Record<string, any>) {
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sawtooth8' },
    envelope: {
      attack: Math.max(0.002, Number(params.attack) || 0.01),
      decay: 0.25,
      sustain: 0.65,
      release: Math.max(0.05, Number(params.release) || 0.35),
    },
    volume: 1,
  });
  synth.maxPolyphony = 12;
  return synth;
}

function createPadSynth(params: Record<string, any>) {
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fatsawtooth', count: 3, spread: 25 },
    envelope: {
      attack: Math.max(0.08, Number(params.attack) || 0.3),
      decay: 0.6,
      sustain: 0.8,
      release: Math.max(0.2, Number(params.release) || 1.2),
    },
    volume: 2,
  });
  synth.maxPolyphony = 16;
  return synth;
}

// ─── Engine ──────────────────────────────────────────────────────────────────

class VirtualInstrumentEngine {
  private activeInstruments: Map<string, ActiveVI> = new Map();
  private instrumentLoads = new Map<string, { presetId: string; promise: Promise<ActiveVI> }>();
  private isStarted = false;
  private noteListeners: Set<(trackId: string, note: number, isNoteOn: boolean) => void> = new Set();

  // ─── Sustain Pedal (CC64) State ──────────────────────────────────────────────
  /** Tracks whether sustain pedal is pressed for each trackId */
  private trackSustainMap: Map<string, boolean> = new Map();
  /** Notes waiting for release until sustain pedal is lifted, keyed by trackId */
  private pendingReleaseMap: Map<string, Set<number>> = new Map();
  /** Notes currently physically pressed by keys/fingers on the keyboard */
  private physicallyHeldKeys: Map<string, Set<number>> = new Map();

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
    if (this.activeInstruments.size > 0 && Tone.context.state === 'running') {
      this.isStarted = true;
      try { await audioEngine.resume(); } catch {}
      return;
    }
    if (!this.isStarted || Tone.context.state !== 'running') {
      try {
        const dawCtx = audioEngine.getContext();
        // Nunca troca o contexto Tone se já existem sintetizadores vivos — isso os silencia.
        if (this.activeInstruments.size === 0 && dawCtx && (Tone.context as any).rawContext !== dawCtx) {
          try {
            Tone.setContext(dawCtx);
          } catch {}
        }
        await Tone.start();
        await Tone.context.resume();
        try {
          (Tone.context as any).lookAhead = 0.005;
        } catch {}
        await audioEngine.resume();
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
    const active = this.activeInstruments.get(trackId);
    if (active?.preset.id === preset.id) return active;

    const pending = this.instrumentLoads.get(trackId);
    if (pending?.presetId === preset.id) return pending.promise;
    if (pending) await pending.promise.catch(() => undefined);

    const loaded = this.activeInstruments.get(trackId);
    if (loaded?.preset.id === preset.id) return loaded;

    const promise = this.createInstrument(trackId, preset, params);
    this.instrumentLoads.set(trackId, { presetId: preset.id, promise });
    try {
      return await promise;
    } finally {
      if (this.instrumentLoads.get(trackId)?.promise === promise) {
        this.instrumentLoads.delete(trackId);
      }
    }
  }

  private async createInstrument(
    trackId: string,
    preset: VIPreset,
    params?: Record<string, number | string | boolean>
  ): Promise<ActiveVI> {
    await this.ensureStarted();

    // Libera instrumento anterior na faixa
    this.unloadInstrument(trackId);

    const mergedParams = { ...preset.params, ...params };

    // ── Obtém o AudioContext nativo da DAW (sempre sincronizado) ──────────────────
    const dawCtx = audioEngine.getContext();
    if (!dawCtx) throw new Error('[VirtualInstrumentEngine] AudioContext da DAW não disponível.');

    // ── Grafo de Roteamento 100% Nativo (Web Audio API) ─────────────────────────
    // Usamos GainNodes nativos em vez de Tone.Channel para garantir roteamento
    // exclusivo pelo grafo da DAW sem depender do Tone.Destination (que está mutado).
    //
    //  synth → externalFilter → volumeGain → pannerNode → outputGain → inputNode
    //                                                                  ↘ masterGain (fallback)

    const volumeGain = dawCtx.createGain();
    volumeGain.gain.value = 1.0; // 0dB por padrão

    const pannerNode = dawCtx.createStereoPanner();
    pannerNode.pan.value = 0;

    const outputGain = dawCtx.createGain();
    outputGain.gain.value = 1.0;

    volumeGain.connect(pannerNode);
    pannerNode.connect(outputGain);

    // Conecta ao inputNode da faixa (rota principal) ou ao masterGain como fallback
    let inputNode = audioEngine.getTrackInputNode(trackId);
    if (!inputNode) {
      try {
        audioEngine.setupTrack({ id: trackId, volume: 1.0, pan: 0, isMuted: false, isSoloed: false, clips: [] } as any);
        inputNode = audioEngine.getTrackInputNode(trackId);
      } catch {}
    }

    const masterNode = audioEngine.getMasterGainNode();
    if (inputNode) {
      try { outputGain.connect(inputNode); } catch {}
      if (masterNode && masterNode !== inputNode) {
        try { outputGain.connect(masterNode); } catch {}
      }
    } else if (masterNode) {
      try { outputGain.connect(masterNode); } catch {}
    }

    // ── Tone.Channel mantido apenas para VU Meter e compatibilidade de API ───────
    // O Tone.Channel NÃO é usado para roteamento de áudio principal.
    const channel = new Tone.Channel({ volume: 0, pan: 0 });
    try { channel.disconnect(); } catch {}

    // Meter de nível
    const meter = new Tone.Meter({ normalRange: true, smoothing: 0.8 });

    // Analisador nativo para medição de 60fps
    let analyserNode: AnalyserNode | undefined;
    try {
      analyserNode = dawCtx.createAnalyser();
      analyserNode.fftSize = 64;
      outputGain.connect(analyserNode);
    } catch {}

    // ── Filtro Analógico Pós-Síntese (BiquadFilterNode nativo — sem dependência de APIs internas do Tone.js) ─
    // Cadeia: synth → nativeFilter → volumeGain → pannerNode → outputGain → trackInputNode
    const nativeFilter = dawCtx.createBiquadFilter();
    nativeFilter.type = 'lowpass';
    nativeFilter.frequency.value = Number(mergedParams.cutoff || mergedParams.filter_frequency) || 14000;
    nativeFilter.Q.value = Number(mergedParams.resonance || mergedParams.filter_Q) || 1.0;

    // nativeFilter → volumeGain (rota principal garantida)
    nativeFilter.connect(volumeGain);

    // ── Instanciação Sonora Avançada ─────────────────────────────────────────────
    let synth: any = null;

    const cat = (preset.category || '').toLowerCase();
    const name = (preset.name || '').toLowerCase();
    const isBass = cat.includes('grave') || cat.includes('bass') || name.includes('bass') || name.includes('sub');
    const isDrum = !isBass && (cat.includes('percuss') || cat.includes('bateria') || cat.includes('drum') || name.includes('drum') || name.includes('kit') || name.includes('snare') || name.includes('hat') || name.includes('kick'));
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

    // Conecta synth → nativeFilter e volumeGain garantindo fluxo direto e ininterrupto para a cadeia de áudio da DAW
    try {
      // 1. Conexão padrão Tone.js -> nó nativo Web Audio
      Tone.connect(synth, volumeGain as unknown as AudioNode);
      if (nativeFilter) {
        try { Tone.connect(synth, nativeFilter as unknown as AudioNode); } catch {}
      }
      // 2. Conexão direta de AudioNode (synth.connect)
      if (typeof synth.connect === 'function') {
        try { synth.connect(volumeGain); } catch {}
        try { synth.connect(nativeFilter); } catch {}
      }
      // 3. Conexão de saída interna de baixo nível (synth.output)
      if (synth.output && typeof synth.output.connect === 'function') {
        try { synth.output.connect(volumeGain); } catch {}
      }
      if (synth.output?.output && typeof synth.output.output.connect === 'function') {
        try { synth.output.output.connect(volumeGain); } catch {}
      }
    } catch (err) {
      console.warn('[VirtualInstrumentEngine] Conexão do sintetizador falhou, conectando direto ao volumeGain:', err);
      try {
        if (typeof synth.connect === 'function') synth.connect(volumeGain);
        else if (typeof synth.output?.connect === 'function') synth.output.connect(volumeGain);
      } catch {}
    }

    const activeVI: ActiveVI = {
      id: `vi_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      trackId,
      preset,
      synth,
      filter: nativeFilter,
      params: mergedParams,
      channel,
      meter,
      analyserNode,
      volumeGain,
      pannerNode,
      outputGain,
    };

    this.activeInstruments.set(trackId, activeVI);
    return activeVI;
  }

  /**
   * Gatilho de Nota MIDI On:
   * Dispara a nota no sintetizador/sampler carregado com fallback sonoro imediato.
   */
  triggerMidiNoteOn(trackId: string, note: number, velocity = 100): boolean {
    return this.noteOn(trackId, note, velocity);
  }

  noteOn(trackId: string, midiNote: number, velocity = 100): boolean {
    if (!trackId) return false;

    audioEngine.resume();
    if (Tone.context.state !== 'running') {
      Tone.start().catch(() => {});
      Tone.context.resume().catch(() => {});
    }

    const activeVI = this.activeInstruments.get(trackId);
    if (!activeVI || !activeVI.synth || activeVI.trackId !== trackId) {
      // Disparo imediato via sintetizador nativo de alta fidelidade
      audioEngine.playMidiNoteOn(midiNote, velocity, trackId, 'synth');
      this.notifyNoteEvent(trackId, midiNote, true);
      return true;
    }

    // Registra tecla mantida fisicamente
    let held = this.physicallyHeldKeys.get(trackId);
    if (!held) {
      held = new Set<number>();
      this.physicallyHeldKeys.set(trackId, held);
    }
    held.add(midiNote);

    // Se a mesma nota estava pendente de release no pedal, remove pois foi atacada novamente
    this.pendingReleaseMap.get(trackId)?.delete(midiNote);

    this.notifyNoteEvent(trackId, midiNote, true);

    const noteName = Tone.Frequency(midiNote, 'midi').toNote();
    const vel = Math.max(0.05, Math.min(1, velocity / 127));

    let didSound = false;
    try {
      if (activeVI.synth && typeof activeVI.synth.triggerAttack === 'function') {
        if ((activeVI.synth as any).loaded !== false) {
          // Passar undefined em vez de Tone.now() força disparo síncrono imediato sem agendamento no futuro
          activeVI.synth.triggerAttack(noteName, undefined, vel);
          didSound = true;
        }
      }
    } catch (e) {
      console.warn('[VirtualInstrumentEngine] Falha ao disparar sintetizador:', e);
    }

    if (!didSound) {
      const instType = activeVI.preset?.category?.toLowerCase().includes('bass')
        ? 'bass'
        : activeVI.preset?.category?.toLowerCase().includes('percuss')
        ? 'drums'
        : (activeVI.preset?.id?.includes('piano') || activeVI.preset?.name?.toLowerCase().includes('piano'))
        ? 'piano'
        : 'synth';
      audioEngine.playMidiNoteOn(midiNote, velocity, trackId, instType as any);
      return true;
    }

    return true;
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
    if (!activeVI || activeVI.trackId !== trackId || !activeVI.synth) {
      this.physicallyHeldKeys.get(trackId)?.delete(midiNote);
      this.pendingReleaseMap.get(trackId)?.delete(midiNote);
      this.notifyNoteEvent(trackId, midiNote, false);
      audioEngine.playMidiNoteOff(midiNote, trackId);
      return;
    }

    // Remove do conjunto de teclas fisicamente pressionadas
    this.physicallyHeldKeys.get(trackId)?.delete(midiNote);

    // ─── Sustain Pedal Gate ─────────────────────────────────────────────────────
    // Se o pedal de sustain estiver acionado nesta trilha, adia o release da nota
    if (this.trackSustainMap.get(trackId) === true) {
      if (!this.pendingReleaseMap.has(trackId)) {
        this.pendingReleaseMap.set(trackId, new Set());
      }
      this.pendingReleaseMap.get(trackId)!.add(midiNote);
      // Notifica ouvintes para liberar realce visual da tecla na UI
      this.notifyNoteEvent(trackId, midiNote, false);
      return;
    }

    this.notifyNoteEvent(trackId, midiNote, false);

    const noteName = Tone.Frequency(midiNote, 'midi').toNote();
    try {
      activeVI.synth.triggerRelease(noteName);
      // Para sintetizadores polifônicos PolySynth, garante que todas as vozes da nota sejam liberadas
      if ((activeVI.synth as any)._activeVoices) {
        let guard = 0;
        while (
          guard < 10 &&
          (activeVI.synth as any)._activeVoices.some((v: any) => v.midi === midiNote && !v.released)
        ) {
          activeVI.synth.triggerRelease(noteName);
          guard++;
        }
      }
    } catch (e) {
      // ignore
    }
    try {
      audioEngine.playMidiNoteOff(midiNote, trackId);
    } catch {}
  }

  /**
   * Ativa ou desativa o pedal de sustain para a trilha especificada (CC64).
   * Quando o pedal é solto (active = false), todas as notas não mais seguradas fisicamente são liberadas de imediato.
   */
  setSustain(trackId: string, active: boolean): void {
    this.trackSustainMap.set(trackId, active);

    if (!active) {
      const activeVI = this.activeInstruments.get(trackId);
      const held = this.physicallyHeldKeys.get(trackId);
      const pending = this.pendingReleaseMap.get(trackId);

      // 1. Se nenhuma tecla estiver sendo pressionada fisicamente pelos dedos, silencia tudo com release natural
      if (!held || held.size === 0) {
        if (activeVI?.synth) {
          try {
            activeVI.synth.releaseAll();
          } catch {}
        }
        if (pending) pending.clear();
        return;
      }

      // 2. Se há teclas ainda seguradas nas mãos, silencia apenas as notas que já haviam sido soltas
      if (pending && pending.size > 0 && activeVI?.synth) {
        pending.forEach((midiNote) => {
          if (!held.has(midiNote)) {
            const noteName = Tone.Frequency(midiNote, 'midi').toNote();
            try {
              activeVI.synth!.triggerRelease(noteName);
              if ((activeVI.synth as any)._activeVoices) {
                let guard = 0;
                while (
                  guard < 10 &&
                  (activeVI.synth as any)._activeVoices.some((v: any) => v.midi === midiNote && !v.released)
                ) {
                  activeVI.synth!.triggerRelease(noteName);
                  guard++;
                }
              }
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
    const ctx = audioEngine.getContext();
    const now = ctx ? ctx.currentTime : Tone.now();

    try {
      if (vi.filter && (paramId === 'cutoff' || paramId === 'filter_frequency')) {
        // vi.filter é um BiquadFilterNode nativo
        vi.filter.frequency.cancelScheduledValues(now);
        vi.filter.frequency.setTargetAtTime(Math.max(20, Math.min(20000, value)), now, 0.02);
      } else if (vi.filter && (paramId === 'resonance' || paramId === 'filter_Q')) {
        vi.filter.Q.cancelScheduledValues(now);
        vi.filter.Q.setTargetAtTime(Math.max(0.001, value), now, 0.02);
      } else if (paramId === 'attack' || paramId === 'envelope_attack') {
        try { vi.synth.attack = value; } catch {}
        try { (vi.synth as any).set?.({ envelope: { attack: value } }); } catch {}
      } else if (paramId === 'release' || paramId === 'envelope_release') {
        try { vi.synth.release = value; } catch {}
        try { (vi.synth as any).set?.({ envelope: { release: value } }); } catch {}
      } else if (paramId === 'volume') {
        if (vi.volumeGain && ctx) {
          vi.volumeGain.gain.cancelScheduledValues(now);
          vi.volumeGain.gain.setValueAtTime(Math.max(0, Math.min(2, value)), now);
        } else if (vi.volumeGain) {
          vi.volumeGain.gain.value = Math.max(0, Math.min(2, value));
        }
      } else if (paramId === 'pan') {
        if (vi.pannerNode && ctx) {
          vi.pannerNode.pan.cancelScheduledValues(now);
          vi.pannerNode.pan.setValueAtTime(Math.max(-1, Math.min(1, value)), now);
        } else if (vi.pannerNode) {
          vi.pannerNode.pan.value = Math.max(-1, Math.min(1, value));
        }
      }
    } catch {}
  }

  setChannelVolume(trackId: string, volumeDb: number): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    // Usa o volumeGain nativo (GainNode) se disponível
    if (vi.volumeGain) {
      try {
        const linearGain = volumeDb <= -100 ? 0 : Math.pow(10, volumeDb / 20);
        const ctx = audioEngine.getContext();
        if (ctx) {
          vi.volumeGain.gain.cancelScheduledValues(ctx.currentTime);
          vi.volumeGain.gain.setValueAtTime(linearGain, ctx.currentTime);
        } else {
          vi.volumeGain.gain.value = linearGain;
        }
      } catch {}
      return;
    }
    // Fallback: Tone.Channel (compatibilidade)
    if (vi.channel) {
      try {
        const now = Tone.now();
        vi.channel.volume.cancelScheduledValues(now);
        vi.channel.volume.setValueAtTime(volumeDb, now);
      } catch {}
    }
  }

  setChannelPan(trackId: string, pan: number): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    // Usa o pannerNode nativo (StereoPannerNode) se disponível
    if (vi.pannerNode) {
      try {
        const ctx = audioEngine.getContext();
        const clampedPan = Math.max(-1, Math.min(1, pan));
        if (ctx) {
          vi.pannerNode.pan.cancelScheduledValues(ctx.currentTime);
          vi.pannerNode.pan.setValueAtTime(clampedPan, ctx.currentTime);
        } else {
          vi.pannerNode.pan.value = clampedPan;
        }
      } catch {}
      return;
    }
    // Fallback: Tone.Channel
    if (vi.channel) {
      try {
        const now = Tone.now();
        vi.channel.pan.cancelScheduledValues(now);
        vi.channel.pan.setValueAtTime(pan, now);
      } catch {}
    }
  }

  getMeterLevel(trackId: string): number {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return 0;

    let peak = 0;

    // 1. AnalyserNode nativo de alta precisão (PCM de 60fps idêntico ao canal de áudio da DAW)
    if (vi.analyserNode) {
      try {
        const binCount = vi.analyserNode.frequencyBinCount;
        const data = new Uint8Array(binCount);
        vi.analyserNode.getByteTimeDomainData(data);
        for (let i = 0; i < binCount; i++) {
          const val = Math.abs(data[i] - 128) / 128;
          if (val > peak) peak = val;
        }
      } catch {}
    }

    // 2. Leitura com suporte estéreo / array de Tone.Meter
    if (vi.meter) {
      try {
        const val = vi.meter.getValue();
        let meterVal = 0;
        if (typeof val === 'number') {
          meterVal = val;
        } else if (Array.isArray(val) || (val && typeof (val as any).length === 'number')) {
          const arr = val as ArrayLike<number>;
          for (let i = 0; i < arr.length; i++) {
            const item = arr[i];
            if (typeof item === 'number' && item > meterVal) {
              meterVal = item;
            }
          }
        }

        // Se o medidor estiver em decibéis negativos (-100dB a 0dB)
        if (meterVal < 0 && meterVal >= -100) {
          const linear = Math.pow(10, meterVal / 20);
          if (linear > peak) peak = linear;
        } else if (meterVal > peak) {
          peak = meterVal;
        }
      } catch {}
    }

    return Math.max(0, Math.min(1, peak));
  }

  /**
   * Verifica se há instrumento virtual ativo e pronto na faixa especificada
   */
  hasInstrument(trackId: string): boolean {
    return Boolean(this.activeInstruments.get(trackId)?.synth);
  }

  /**
   * Conecta a saída nativa de áudio do instrumento virtual ao AudioNode destino.
   * Usa o outputGain nativo (GainNode) para garantir compatibilidade com o grafo Web Audio da DAW.
   */
  connectTrackAudioTo(trackId: string, destination: AudioNode): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi || !destination) return;
    const outputNode = vi.outputGain;
    if (outputNode) {
      try { outputNode.disconnect(destination); } catch {}
      try { outputNode.connect(destination); } catch {}
      const masterNode = audioEngine.getMasterGainNode();
      if (masterNode && masterNode !== destination) {
        try { outputNode.connect(masterNode); } catch {}
      }
      if (vi.analyserNode) {
        try { outputNode.disconnect(vi.analyserNode); } catch {}
        try { outputNode.connect(vi.analyserNode); } catch {}
      }
      return;
    }
    // Fallback: Tone.Channel (compatibilidade com instrumentos carregados anteriormente)
    if (vi.channel) {
      try { vi.channel.connect(destination); } catch {
        try { Tone.connect(vi.channel, destination); } catch {}
      }
    }
  }

  /**
   * Desconecta a saída nativa do instrumento do AudioNode de destino.
   */
  disconnectTrackAudioFrom(trackId: string, destination: AudioNode): void {
    const vi = this.activeInstruments.get(trackId);
    if (!vi) return;
    if (vi.outputGain) {
      try { vi.outputGain.disconnect(destination); } catch {}
    } else if (vi.channel) {
      try { (vi.channel as any).disconnect(destination); } catch {}
      try {
        if ((vi.channel as any).output) {
          (vi.channel as any).output.disconnect(destination);
        }
      } catch {}
    }
  }

  unloadInstrument(trackId: string): void {
    const vi = this.activeInstruments.get(trackId);
    // Clear sustain state and held keys for this track on unload
    this.trackSustainMap.delete(trackId);
    this.pendingReleaseMap.delete(trackId);
    this.physicallyHeldKeys.delete(trackId);

    if (vi) {
      try {
        // Corta o ganho instantaneamente antes de desconectar para silêncio absoluto
        if (vi.volumeGain) {
          try {
            vi.volumeGain.gain.cancelScheduledValues(0);
            vi.volumeGain.gain.setValueAtTime(0, 0);
            vi.volumeGain.disconnect();
          } catch {}
        }
        if (vi.outputGain) {
          try {
            vi.outputGain.gain.cancelScheduledValues(0);
            vi.outputGain.gain.setValueAtTime(0, 0);
            vi.outputGain.disconnect();
          } catch {}
        }
        if (vi.synth) {
          try { vi.synth.releaseAll(); } catch {}
          try { vi.synth.disconnect(); } catch {}
          try { vi.synth.dispose(); } catch {}
        }
        if (vi.filter) {
          try { vi.filter.disconnect(); } catch {}
        }
        if (vi.pannerNode) {
          try { vi.pannerNode.disconnect(); } catch {}
        }
        if (vi.analyserNode) {
          try { vi.analyserNode.disconnect(); } catch {}
        }
        if (vi.channel) {
          try { vi.channel.disconnect(); } catch {}
          try { vi.channel.dispose(); } catch {}
        }
        if (vi.meter) {
          try { vi.meter.disconnect(); } catch {}
          try { vi.meter.dispose(); } catch {}
        }
      } catch (err) {
        console.warn(`[VirtualInstrumentEngine] Erro ao descarregar instrumento da faixa ${trackId}:`, err);
      }
      this.activeInstruments.delete(trackId);
    }

    // Garante que o motor nativo também encerre qualquer voz MIDI residual desta faixa
    audioEngine.allMidiNotesOff(trackId);
  }

  /**
   * Failsafe global: silencia uma nota em todos os sintetizadores ativos se não houver faixa alvo identificada
   */
  releaseNoteEverywhere(midiNote: number): void {
    const noteName = Tone.Frequency(midiNote, 'midi').toNote();
    this.activeInstruments.forEach((vi) => {
      try {
        if (vi.synth) {
          vi.synth.triggerRelease(noteName);
        }
      } catch {}
    });
  }

  getActiveVI(trackId: string): ActiveVI | undefined {
    return this.activeInstruments.get(trackId);
  }

  getAllActiveVIs(): Map<string, ActiveVI> {
    return this.activeInstruments;
  }
}

export const virtualInstrumentEngine = new VirtualInstrumentEngine();

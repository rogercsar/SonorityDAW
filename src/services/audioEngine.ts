import { AudioTrack, TrackPlugins } from '../types/daw';
import { uploadAudioToStorage } from './projectService';
import { loadAudioFromStorage } from './audioStorage';
import { isSupabaseConfigured } from './supabase';
import * as Tone from 'tone';


export interface TrackAudioNodes {
  inputNode: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  // Reverb/Delay (legacy bus)
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayMix: GainNode;
  dryMix: GainNode;
  // Advanced Delay (delay plugin tab)
  advDelayNode: DelayNode;
  advDelayFeedback: GainNode;
  advDelayFilter: BiquadFilterNode;
  advDelayWet: GainNode;
  advDelayDry: GainNode;
  // Distortion (Drive)
  distortionWaveShaper: WaveShaperNode;
  distortionToneFilter: BiquadFilterNode;
  distortionWet: GainNode;
  distortionDry: GainNode;
  // Flanger
  flangerDelay: DelayNode;
  flangerLfo: OscillatorNode;
  flangerLfoGain: GainNode;
  flangerFeedback: GainNode;
  flangerWet: GainNode;
  flangerDry: GainNode;
  // Vocal Mix Strip (Native Backing/Vocal Mix Chain)
  vocalHpf?: BiquadFilterNode;
  vocalBoxCut?: BiquadFilterNode;
  vocalPocketCut?: BiquadFilterNode;
  vocalAirShelf?: BiquadFilterNode;
  vocalComp?: DynamicsCompressorNode;
  // Harmony AI AudioWorklet Node
  harmonyNode?: AudioWorkletNode | null;
  // Output chain
  mixBus?: GainNode;
  panner: StereoPannerNode;
  sidechainGainNode: GainNode;
  fadeGainNode: GainNode;
  gainNode: GainNode;
  analyserNode: AnalyserNode;
  activeSources: AudioBufferSourceNode[];
}

export interface HarmonyTelemetry {
  inDb: number;
  outDb: number;
  sungPitchHz: number;
  sungMidiNote: number;
  pitchCertainty: number;
  compGrDb: number;
  deEssGrDb: number;
  detectedRoot: number;
  detectedScale: number;
  detectedKeyLocked: boolean;
  activeMidiNotes: number[];
  voiceTargetSemitones: number[];
}

/**
 * Identifica se um dispositivo é uma interface de áudio dedicada de estúdio
 * (e descarta microfones de webcam e Kinect).
 */
export function isStudioAudioInterface(device: MediaDeviceInfo): boolean {
  if (!device.label) return false;
  const l = device.label.toLowerCase();
  // Webcams e Kinect não são interfaces dedicadas de áudio
  if (l.includes('kinect') || l.includes('webcam') || l.includes('c920') || l.includes('camera')) {
    return false;
  }
  const studioKeywords = [
    'behringer', 'umc', 'umc404', 'umc202', 'um2', 'u-phoria',
    'focusrite', 'scarlett', 'audiobox', 'presonus', 'steinberg',
    'ur22', 'ur44', 'm-audio', 'air', 'universal audio', 'volt',
    'audient', 'evo', 'motu', 'arturia', 'minifuse', 'rodecaster',
    'komplete', 'linha', 'line in'
  ];
  return studioKeywords.some((kw) => l.includes(kw));
}

/**
 * Localiza de forma prioritária uma interface física de áudio (ex: Behringer UMC404HD),
 * impedindo que o navegador selecione o Kinect ou a Webcam por padrão.
 */
export function findBestAudioInputDevice(devices: MediaDeviceInfo[] = []): MediaDeviceInfo | undefined {
  if (!devices.length) return undefined;

  // Ignora aliases virtuais do Windows ('default', 'communications') para evitar alternância de stream
  const physicalDevices = devices.filter(
    (d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'
  );
  const pool = physicalDevices.length > 0 ? physicalDevices : devices;

  // 1. Prioriza interfaces de marcas conhecidas de estúdio (Behringer, Scarlett, etc.)
  const studioKeywords = [
    'behringer', 'umc', 'umc404', 'umc202', 'u-phoria',
    'focusrite', 'scarlett', 'presonus', 'audiobox',
    'steinberg', 'ur22', 'ur44', 'm-audio', 'volt',
    'audient', 'evo', 'motu', 'arturia', 'minifuse', 'rodecaster'
  ];
  for (const kw of studioKeywords) {
    const match = pool.find((d) => d.label && d.label.toLowerCase().includes(kw));
    if (match) return match;
  }

  // 2. Prioriza entradas de "Linha" (Line In) que tipicamente representam placas de áudio USB
  const lineMatch = pool.find((d) => d.label && (
    d.label.toLowerCase().includes('linha') || d.label.toLowerCase().includes('line in')
  ) && !d.label.toLowerCase().includes('kinect') && !d.label.toLowerCase().includes('webcam'));
  if (lineMatch) return lineMatch;

  // 3. Qualquer microfone/entrada que NÃO seja Kinect ou Webcam
  const nonCamMatch = pool.find((d) => d.label && (
    !d.label.toLowerCase().includes('kinect') &&
    !d.label.toLowerCase().includes('webcam') &&
    !d.label.toLowerCase().includes('c920') &&
    !d.label.toLowerCase().includes('camera')
  ));
  if (nonCamMatch) return nonCamMatch;

  // 4. Se só houver Kinect/Webcam, retorna o primeiro
  return pool[0];
}

/**
 * Localiza de forma inteligente um dispositivo real do navegador a partir de um ID,
 * nome de driver ASIO ou rótulo do sistema operacional.
 */
export function matchAudioDevice(
  target?: string,
  devices: MediaDeviceInfo[] = []
): MediaDeviceInfo | undefined {
  if (!target || !devices.length) return undefined;
  const targetLower = target.toLowerCase().trim();

  // 1. Casamento exato por deviceId
  let match = devices.find((d) => d.deviceId === target);
  if (match) return match;

  // 2. Casamento exato por label
  match = devices.find((d) => d.label && d.label.toLowerCase().trim() === targetLower);
  if (match) return match;

  // 3. Casamento por inclusão direta
  match = devices.find((d) => d.label && (
    d.label.toLowerCase().includes(targetLower) ||
    targetLower.includes(d.label.toLowerCase())
  ));
  if (match) return match;

  // 4. Se o alvo for uma interface de áudio (ou linha), prioriza marcas de estúdio
  const brandKeywords = [
    'behringer', 'umc', 'umc404', 'umc202', 'um2', 'u-phoria',
    'focusrite', 'scarlett', 'audiobox', 'presonus',
    'steinberg', 'ur22', 'ur44', 'm-audio', 'air',
    'universal audio', 'volt', 'audient', 'evo', 'motu', 'arturia',
    'minifuse', 'rodecaster', 'komplete', 'shure', 'yeti', 'quadcast', 'realtek'
  ];

  for (const kw of brandKeywords) {
    if (targetLower.includes(kw)) {
      match = devices.find((d) => d.label && d.label.toLowerCase().includes(kw));
      if (match) return match;
    }
  }

  // 5. Casamento de entrada de Linha
  if (targetLower.includes('linha') || targetLower.includes('line in')) {
    match = devices.find((d) => d.label && (
      d.label.toLowerCase().includes('linha') || d.label.toLowerCase().includes('line in')
    ) && !d.label.toLowerCase().includes('kinect') && !d.label.toLowerCase().includes('webcam'));
    if (match) return match;
  }

  // 6. Casamento por palavras relevantes (excluindo termos genéricos como asio/driver)
  const words = targetLower.replace(/[^a-z0-9]/g, ' ').split(/\s+/).filter((w) => w.length >= 4);
  for (const word of words) {
    if (['asio', 'driver', 'canais', 'canal', 'porta', 'input', 'output', 'padrao', 'audio'].includes(word)) continue;
    match = devices.find((d) => d.label && d.label.toLowerCase().includes(word));
    if (match) return match;
  }

  return undefined;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterSplitter: ChannelSplitterNode | null = null;
  private masterGainL: GainNode | null = null;
  private masterGainR: GainNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterMerger: ChannelMergerNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterL: number = 1.0;
  private masterR: number = 1.0;
  private masterPan: number = 0;
  private masterPanner: StereoPannerNode | null = null;
  private isMasterMuted: boolean = false;
  private isMasterSoloed: boolean = false;
  private trackNodesMap: Map<string, TrackAudioNodes> = new Map();
  // Matriz Central de Roteamento Dinâmica (Medusa / Patchbay)
  private patchbayNodes: Map<string, GainNode> = new Map();
  // Envios Auxiliares para Canais de Efeitos (sourceTrackId -> targetFxBusId -> GainNode)
  private fxSendNodes: Map<string, Map<string, GainNode>> = new Map();
  // Telemetria & AudioWorklet do Harmony AI por trilha
  private harmonyWorkletModule: Promise<boolean> | null = null;
  private harmonyWorkletReady: boolean = false;
  private harmonyTelemetryMap: Map<string, HarmonyTelemetry> = new Map();
  private harmonyTelemetryListeners: Map<string, Set<(t: HarmonyTelemetry) => void>> = new Map();
  private noiseBuffer: AudioBuffer | null = null;
  private selectedTrackId: string | null = null;
  private _gestureListenerAttached: boolean = false;

  public setSelectedTrack(trackId: string | null): void {
    this.selectedTrackId = trackId;
  }

  public getSelectedTrack(): string | null {
    return this.selectedTrackId;
  }

  public async ensureHarmonyWorklet(ctx: AudioContext): Promise<boolean> {
    if (this.harmonyWorkletReady) return true;
    if (!ctx.audioWorklet) return false;
    if (!this.harmonyWorkletModule) {
      this.harmonyWorkletModule = ctx.audioWorklet
        .addModule('/sonority-harmony.worklet.js')
        .then(() => {
          this.harmonyWorkletReady = true;
          return true;
        })
        .catch((err) => {
          console.warn('[AudioEngine] Falha ao carregar sonority-harmony.worklet.js:', err);
          this.harmonyWorkletModule = null;
          return false;
        });
    }
    return this.harmonyWorkletModule;
  }

  public setSustain(trackId: string, active: boolean): void {
    const nodes = this.trackNodesMap.get(trackId);
    if (nodes?.harmonyNode) {
      nodes.harmonyNode.port.postMessage({ type: 'sustain', down: active });
    }
  }
  
  private isPlaying: boolean = false;
  private isRecording: boolean = false;
  private recordingWorklet: AudioWorkletNode | null = null;
  private recordingWorkletSource: AudioNode | null = null;
  private recordingSilentGain: GainNode | null = null;
  private recordingWorkletModule: Promise<void> | null = null;
  private recordedAudioChunks: Array<{ left: Float32Array; right: Float32Array }> = [];
  private recordingSampleRate = 48000;
  private recordingChunkSequence = 0;
  private resolveRecordingFlush: (() => void) | null = null;
  private recordingInputStream: MediaStream | null = null;
  private cachedInputStream: MediaStream | null = null;
  private cachedInputStreamDeviceId: string | null = null;

  // Gravação isolada de instrumento virtual (sem abrir microfone acústico)
  private isInstrumentRecording: boolean = false;
  private instrumentRecordingTrackId: string | null = null;
  private instrumentRecordingBus: GainNode | null = null;
  private connectedTrackInputNode: AudioNode | null = null;

  public static readonly RECORDING_PEAK_INTERVAL = 0.05; // 50ms por amostra (20 amostras por segundo)
  
  private currentTime: number = 0;
  private playbackStartTime: number = 0;
  private bpm: number = 120;
  private isMetronomeActive: boolean = false;
  private metronomeTimer: number | null = null;
  private nextNoteTime: number = 0;
  private currentBeat: number = 0;

  private isLooping: boolean = false;
  private loopStart: number = 0;
  private loopEnd: number = 16; // default 16 seconds
  private lastPlayedTracks: AudioTrack[] = [];

  // Dedicated Metronome Channel Strip (Volume & Pan)
  private metronomeGain: GainNode | null = null;
  private metronomePanner: StereoPannerNode | null = null;
  private metronomeVolume: number = 0.8;
  private metronomePan: number = 0;
  private isMetronomeMuted: boolean = false;
  private isMetronomeSoloed: boolean = false;

  private onTimeUpdateCallback: ((time: number) => void) | null = null;
  private timeUpdateListeners: Set<(time: number) => void> = new Set();
  private animFrameId: number | null = null;

  // Real-time live audio recording visualization & multichannel routing
  private recordingAnalyser: AnalyserNode | null = null;
  private recordingSourceNode: MediaStreamAudioSourceNode | null = null;
  private recordingSplitterNode: ChannelSplitterNode | null = null;
  private recordingChannelMerger: ChannelMergerNode | null = null;
  private recordingDestinationNode: MediaStreamAudioDestinationNode | null = null;
  private liveRecordingPeaks: number[] = [];
  private liveRecordingTimer: number | null = null;
  private onRecordingPeakCallback: ((peaks: number[], currentLevel: number) => void) | null = null;

  private async ensureRecordingWorklet(ctx: AudioContext): Promise<void> {
    if (!ctx.audioWorklet) {
      throw new Error('Este navegador não oferece suporte a AudioWorklet para gravação.');
    }
    if (!this.recordingWorkletModule) {
      this.recordingWorkletModule = ctx.audioWorklet.addModule(
        new URL('sonority-recorder.worklet.js', document.baseURI).href
      ).catch((error) => {
        this.recordingWorkletModule = null;
        throw error;
      });
    }
    await this.recordingWorkletModule;
  }

  public init() {
    if (!this.ctx) {
      // Sincroniza AudioContext unificado entre Tone.js e o AudioEngine nativo
      const toneRaw = (Tone.getContext?.() as any)?.rawContext || (Tone.context as any)?.rawContext;
      if (toneRaw && toneRaw instanceof AudioContext && toneRaw.state !== 'closed') {
        this.ctx = toneRaw;
      } else {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        try {
          Tone.setContext(this.ctx);
          try { (Tone.context as any).lookAhead = 0.005; } catch {}
          // Desconecta o destination global de qualquer placa de som
          Tone.getDestination().disconnect();
          Tone.getDestination().volume.value = -Infinity;
          Tone.getDestination().mute = true;
          if ((Tone.getDestination() as any).output) {
            try { (Tone.getDestination() as any).output.disconnect(); } catch {}
          }
        } catch (e) {
          console.log("Saída global do Tone.js mutada com sucesso.");
        }
      }
      this.masterGain = this.ctx.createGain();
      this.masterPanner = this.ctx.createStereoPanner();
      this.masterPanner.pan.setValueAtTime(this.masterPan, this.ctx.currentTime);
      this.masterSplitter = this.ctx.createChannelSplitter(2);
      this.masterGainL = this.ctx.createGain();
      this.masterGainR = this.ctx.createGain();
      this.masterGainL.gain.setValueAtTime(this.masterL, this.ctx.currentTime);
      this.masterGainR.gain.setValueAtTime(this.masterR, this.ctx.currentTime);
      this.masterAnalyserL = this.ctx.createAnalyser();
      this.masterAnalyserR = this.ctx.createAnalyser();
      this.masterAnalyserL.fftSize = 256;
      this.masterAnalyserR.fftSize = 256;
      this.masterMerger = this.ctx.createChannelMerger(2);
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;

      this.masterGain.connect(this.masterPanner);
      this.masterPanner.connect(this.masterSplitter);
      this.masterSplitter.connect(this.masterGainL, 0);
      this.masterSplitter.connect(this.masterGainR, 1);
      this.masterGainL.connect(this.masterAnalyserL);
      this.masterGainR.connect(this.masterAnalyserR);
      this.masterGainL.connect(this.masterMerger, 0, 0);
      this.masterGainR.connect(this.masterMerger, 0, 1);
      this.masterMerger.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);

      // Dedicated Metronome Channel Strip
      this.metronomeGain = this.ctx.createGain();
      this.metronomeGain.gain.setValueAtTime(this.metronomeVolume, this.ctx.currentTime);
      this.metronomePanner = this.ctx.createStereoPanner();
      this.metronomePanner.pan.setValueAtTime(this.metronomePan, this.ctx.currentTime);
      this.metronomeGain.connect(this.metronomePanner);
      this.metronomePanner.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended' && !this._gestureListenerAttached) {
      this._gestureListenerAttached = true;
      const unlockAudio = () => {
        if (!this.ctx) return;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => {
            if (this.ctx?.state === 'running') {
              window.removeEventListener('pointerdown', unlockAudio, true);
              window.removeEventListener('click', unlockAudio, true);
              window.removeEventListener('keydown', unlockAudio, true);
              window.removeEventListener('touchstart', unlockAudio, true);
              this._gestureListenerAttached = false;
            }
          }).catch(() => {});
        } else if (this.ctx.state === 'running') {
          window.removeEventListener('pointerdown', unlockAudio, true);
          window.removeEventListener('click', unlockAudio, true);
          window.removeEventListener('keydown', unlockAudio, true);
          window.removeEventListener('touchstart', unlockAudio, true);
          this._gestureListenerAttached = false;
        }
      };
      window.addEventListener('pointerdown', unlockAudio, { capture: true });
      window.addEventListener('click', unlockAudio, { capture: true });
      window.addEventListener('keydown', unlockAudio, { capture: true });
      window.addEventListener('touchstart', unlockAudio, { capture: true });
    }
  }

  public async resumeContext(): Promise<void> {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        console.warn('AudioContext resume deferred until user interaction', err);
      }
    }
    // Ensure Tone.js is also unlocked (no-op if already running)
    try {
      const Tone = await import('tone');
      if (Tone.context.state !== 'running') {
        await Tone.start();
      }
    } catch { /* not critical */ }
  }

  public async ensureAudioReady(): Promise<AudioContext> {
    this.init();
    if (!this.ctx) {
      throw new Error('AudioContext não inicializado.');
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (error) {
        console.warn('[AudioEngine] Falha ao resumir AudioContext:', error);
      }
    }

    return this.ctx;
  }

  public getContext(): AudioContext {
    this.init();
    return this.ctx!;
  }

  public async resume(): Promise<void> {
    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {}
    }
  }

  public setTimeUpdateListener(cb: (time: number) => void) {
    this.onTimeUpdateCallback = cb;
  }

  public addTimeUpdateListener(cb: (time: number) => void): () => void {
    this.timeUpdateListeners.add(cb);
    return () => {
      this.timeUpdateListeners.delete(cb);
    };
  }

  // --- Master Volume & Stereo Split Control ---
  private masterVolume: number = 1.0;

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.ctx) {
      const eff = this.isMasterMuted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(eff, this.ctx.currentTime, 0.02);
    }
  }

  public setMasterLR(l: number, r: number) {
    this.masterL = Math.max(0, Math.min(1.5, l));
    this.masterR = Math.max(0, Math.min(1.5, r));
    if (this.masterGainL && this.masterGainR && this.ctx) {
      this.masterGainL.gain.setTargetAtTime(this.masterL, this.ctx.currentTime, 0.02);
      this.masterGainR.gain.setTargetAtTime(this.masterR, this.ctx.currentTime, 0.02);
    }
  }

  public getMasterLR(): { l: number; r: number } {
    return { l: this.masterL, r: this.masterR };
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMasterPan(pan: number) {
    this.masterPan = Math.max(-1, Math.min(1, pan));
    if (this.masterPanner && this.ctx) {
      this.masterPanner.pan.setTargetAtTime(this.masterPan, this.ctx.currentTime, 0.02);
    }
  }

  public getMasterPan(): number {
    return this.masterPan;
  }

  public setMasterMute(muted: boolean) {
    this.isMasterMuted = muted;
    if (this.masterGain && this.ctx) {
      const eff = muted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(eff, this.ctx.currentTime, 0.02);
    }
  }

  public getIsMasterMuted(): boolean {
    return this.isMasterMuted;
  }

  public setMasterSolo(soloed: boolean) {
    this.isMasterSoloed = soloed;
    if (soloed && this.isMasterMuted) {
      this.setMasterMute(false);
    }
  }

  public getIsMasterSoloed(): boolean {
    return this.isMasterSoloed;
  }

  public cleanupTrack(trackId: string) {
    try {
      this.allMidiNotesOff(trackId);
      this.patchbayNodes.get(trackId)?.disconnect();
      this.patchbayNodes.delete(trackId);
    } catch {}

    const existing = this.trackNodesMap.get(trackId);
    if (!existing) return;
    try {
      existing.activeSources?.forEach((s) => {
        try { s.stop(); s.disconnect(); } catch {}
      });
      if (existing.flangerLfo) {
        try { existing.flangerLfo.stop(); existing.flangerLfo.disconnect(); } catch {}
      }
      if (existing.gainNode) {
        try {
          existing.gainNode.gain.cancelScheduledValues(0);
          existing.gainNode.gain.setValueAtTime(0, 0);
        } catch {}
      }
      existing.inputNode?.disconnect();
      existing.sidechainGainNode?.disconnect();
      existing.fadeGainNode?.disconnect();
      existing.gainNode?.disconnect();
      existing.analyserNode?.disconnect();
    } catch {}
    this.trackNodesMap.delete(trackId);
  }

  public cleanupAllTracks() {
    Array.from(this.trackNodesMap.keys()).forEach((id) => this.cleanupTrack(id));
  }

  // --- Track Nodes Setup & Updates ---
  public setupTrack(track: AudioTrack, allTracks?: AudioTrack[]) {
    const ctx = this.getContext();
    const existing = this.trackNodesMap.get(track.id);

    if (existing) {
      if (existing.advDelayNode && existing.distortionWaveShaper && existing.flangerDelay) {
        this.updateTrackParams(track, allTracks);
        return;
      }
    }

    try {
      // Preserva o nó de entrada existente para manter a integridade dos sintetizadores/Tone.js conectados à faixa
      const inputNode = existing?.inputNode || ctx.createGain();
      try {
        inputNode.disconnect();
      } catch {}

      if (existing) {
        this.cleanupTrack(track.id);
      }
      const plugins = track.plugins || ({} as any);

      // EQ: Low Shelf, Peaking Mid, High Shelf
      const eq = plugins.eq || { enabled: false, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 8000 };
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = eq.lowFreq ?? 100;
      eqLow.gain.value = eq.enabled ? (eq.lowGain ?? 0) : 0;

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = eq.midFreq ?? 1000;
      eqMid.Q.value = eq.midQ ?? 1;
      eqMid.gain.value = eq.enabled ? (eq.midGain ?? 0) : 0;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = eq.highFreq ?? 8000;
      eqHigh.gain.value = eq.enabled ? (eq.highGain ?? 0) : 0;

      // Compressor: bypass transparente quando desabilitado (threshold 0dB, ratio 1:1) para não esmagar acordes
      const comp = plugins.compressor || { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 };
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = comp.enabled ? (comp.threshold ?? -20) : 0;
      compressor.ratio.value = comp.enabled ? (comp.ratio ?? 3) : 1;
      compressor.attack.value = comp.attack ?? 0.02;
      compressor.release.value = comp.release ?? 0.25;
      compressor.knee.value = comp.knee ?? 10;

      // Reverb/Delay bus (legacy reverb tab) com corte total de feedback se desabilitado
      const delayReverb = plugins.delayReverb || { enabled: false, delayTime: 0.3, feedback: 0.2, mix: 0.1 };
      const dryMix = ctx.createGain();
      const delayNode = ctx.createDelay(2.0);
      delayNode.delayTime.value = delayReverb.delayTime ?? 0.3;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = delayReverb.enabled ? Math.min(0.4, Math.max(0, delayReverb.feedback ?? 0.2)) : 0;
      const delayMix = ctx.createGain();
      delayMix.gain.value = delayReverb.enabled ? (delayReverb.mix ?? 0.1) : 0;

      // ── Advanced Delay com corte total de feedback se desabilitado (elimina ressonância metálica) ──
      const advDelay = plugins.delay || { enabled: false, delayMs: 250, feedback: 0.3, cutoff: 4000, mix: 0.15, syncToBpm: false };
      const delayMs = (advDelay.delayMs ?? 250) / 1000;
      const advDelayNode = ctx.createDelay(2.0);
      advDelayNode.delayTime.value = delayMs;
      const advDelayFeedback = ctx.createGain();
      advDelayFeedback.gain.value = advDelay.enabled ? Math.min(0.4, Math.max(0, advDelay.feedback ?? 0.3)) : 0;
      const advDelayFilter = ctx.createBiquadFilter();
      advDelayFilter.type = 'lowpass';
      advDelayFilter.frequency.value = advDelay.cutoff ?? 4000;
      const advDelayWet = ctx.createGain();
      advDelayWet.gain.value = advDelay.enabled ? (advDelay.mix ?? 0.2) : 0;
      const advDelayDry = ctx.createGain();
      advDelayDry.gain.value = 1;

      // ── Distortion / Drive ────────────────────────────────────────────────────
      const dist = plugins.distortion || { enabled: false, drive: 0, tone: 3000, mode: 'soft' as const };
      const distortionWaveShaper = ctx.createWaveShaper();
      distortionWaveShaper.curve = this.makeDistortionCurve(
        dist.enabled ? (dist.drive ?? 0) : 0,
        dist.mode ?? 'soft'
      );
      distortionWaveShaper.oversample = dist.enabled ? '2x' : 'none';
      const distortionToneFilter = ctx.createBiquadFilter();
      distortionToneFilter.type = 'lowpass';
      distortionToneFilter.frequency.value = dist.tone ?? 3000;
      const distortionWet = ctx.createGain();
      distortionWet.gain.value = dist.enabled ? 0.7 : 0;
      const distortionDry = ctx.createGain();
      distortionDry.gain.value = dist.enabled ? 0.3 : 1;

      // ── Flanger com corte total de feedback se desabilitado ──────────────────────
      const fl = plugins.flanger || { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.2 };
      const flangerDelay = ctx.createDelay(0.02);
      flangerDelay.delayTime.value = 0.003;
      const flangerLfo = ctx.createOscillator();
      flangerLfo.type = 'sine';
      flangerLfo.frequency.value = fl.rate ?? 0.5;
      const flangerLfoGain = ctx.createGain();
      flangerLfoGain.gain.value = (fl.depth ?? 0.5) * 0.003;
      const flangerFeedback = ctx.createGain();
      flangerFeedback.gain.value = fl.enabled ? Math.min(0.4, Math.max(0, fl.feedback ?? 0.3)) : 0;
      const flangerWet = ctx.createGain();
      flangerWet.gain.value = fl.enabled ? (fl.mix ?? 0.2) : 0;
      const flangerDry = ctx.createGain();
      flangerDry.gain.value = 1;
      flangerLfo.connect(flangerLfoGain);
      flangerLfoGain.connect(flangerDelay.delayTime);
      try { flangerLfo.start(); } catch {}

      // Panner & Volume
      const panner = ctx.createStereoPanner();
      panner.pan.value = track.pan ?? 0;

      const trackList = allTracks || this.lastPlayedTracks;
      const anySoloed = trackList.some((t) => t.isSoloed);
      const audible = anySoloed ? Boolean(track.isSoloed) : !track.isMuted;
      const initialGain = audible ? (track.volume ?? 1) : 0;

      // Nós dedicados para Sidechain Ducking e Fades de Áudio
      const sidechainGainNode = ctx.createGain();
      sidechainGainNode.gain.value = 1;

      const fadeGainNode = ctx.createGain();
      fadeGainNode.gain.value = 1;

      const gainNode = ctx.createGain();
      gainNode.gain.value = initialGain;

      const analyserNode = ctx.createAnalyser();
      analyserNode.fftSize = 512;
      analyserNode.smoothingTimeConstant = 0.1;

      // ── Vocal Mix Strip (Native Backing / Vocal Processing Chain) ──────────
      const vm = plugins.vocalMix || {
        enabled: false,
        proximity: 45,
        depth: 40,
        silkAir: 45,
        glue: 50,
        deEsserAmount: 55,
        inputGateDb: -52,
        outputLimiter: true,
      };
      const vmActive = Boolean(vm.enabled);
      const prox01 = (vm.proximity ?? 45) * 0.01;
      const dep01 = (vm.depth ?? 40) * 0.01;
      const silk01 = (vm.silkAir ?? 45) * 0.01;
      const glue01 = (vm.glue ?? 50) * 0.01;

      const vocalHpf = ctx.createBiquadFilter();
      vocalHpf.type = 'highpass';
      vocalHpf.frequency.value = vmActive ? 100 + prox01 * 120 : 20;
      vocalHpf.Q.value = 0.9;

      const vocalBoxCut = ctx.createBiquadFilter();
      vocalBoxCut.type = 'peaking';
      vocalBoxCut.frequency.value = 300;
      vocalBoxCut.Q.value = 1.5;
      vocalBoxCut.gain.value = vmActive ? (-1 - prox01 * 3.5) : 0;

      const vocalPocketCut = ctx.createBiquadFilter();
      vocalPocketCut.type = 'peaking';
      vocalPocketCut.frequency.value = 2500;
      vocalPocketCut.Q.value = 1.2;
      vocalPocketCut.gain.value = vmActive ? (-dep01 * 4.0) : 0;

      const vocalAirShelf = ctx.createBiquadFilter();
      vocalAirShelf.type = 'highshelf';
      vocalAirShelf.frequency.value = 11000;
      vocalAirShelf.gain.value = vmActive ? (silk01 * 4.0) : 0;

      const vocalComp = ctx.createDynamicsCompressor();
      vocalComp.threshold.value = vmActive ? (-8 - glue01 * 20) : 0;
      vocalComp.ratio.value = vmActive ? (4 + glue01 * 1.5) : 1;
      vocalComp.attack.value = 0.005;
      vocalComp.release.value = 0.06;
      vocalComp.knee.value = 6;

      // ── Harmony AI AudioWorkletNode (4-Voice Backing Generator) ────────────
      let harmonyNode: AudioWorkletNode | null = null;
      if (this.harmonyWorkletReady) {
        try {
          harmonyNode = new AudioWorkletNode(ctx, 'sonority-harmony-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          harmonyNode.port.onmessage = (ev) => {
            if (ev.data?.type === 'telemetry') {
              this.harmonyTelemetryMap.set(track.id, ev.data as HarmonyTelemetry);
              const listeners = this.harmonyTelemetryListeners.get(track.id);
              if (listeners) {
                listeners.forEach((cb) => cb(ev.data));
              }
            }
          };
          if (plugins.harmonyAI) {
            harmonyNode.port.postMessage({ type: 'settings', settings: plugins.harmonyAI });
          }
        } catch (err) {
          console.warn('[AudioEngine] Falha ao instanciar HarmonyNode:', err);
          harmonyNode = null;
        }
      } else {
        // Carrega o worklet em segundo plano e conecta automaticamente quando pronto
        this.ensureHarmonyWorklet(ctx).then((ok) => {
          if (!ok) return;
          const curNodes = this.trackNodesMap.get(track.id);
          if (!curNodes || curNodes.harmonyNode) return;
          try {
            const hNode = new AudioWorkletNode(ctx, 'sonority-harmony-processor', {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [2],
            });
            hNode.port.onmessage = (ev) => {
              if (ev.data?.type === 'telemetry') {
                this.harmonyTelemetryMap.set(track.id, ev.data as HarmonyTelemetry);
                const listeners = this.harmonyTelemetryListeners.get(track.id);
                if (listeners) {
                  listeners.forEach((cb) => cb(ev.data));
                }
              }
            };
            const pin = this.patchbayNodes.get(track.id);
            if (pin && curNodes.vocalHpf) {
              try { pin.disconnect(); } catch {}
              pin.connect(hNode);
              hNode.connect(curNodes.vocalHpf);
              curNodes.harmonyNode = hNode;
              if (track.plugins?.harmonyAI) {
                hNode.port.postMessage({ type: 'settings', settings: track.plugins.harmonyAI });
              }
            }
          } catch {}
        });
      }

      // ── Nó Unificador de Sub-Mix da Track (mixBus) ───────────────────────────
      const mixBus = ctx.createGain();

      // ── Matriz Central de Roteamento (Medusa/Patchbay) ────────────────────────
      if (!this.patchbayNodes.has(track.id)) {
        this.patchbayNodes.set(track.id, ctx.createGain());
      }
      const myPin = this.patchbayNodes.get(track.id)!;
      myPin.disconnect(); // Limpa fiações residuais

      if (harmonyNode) {
        myPin.connect(harmonyNode);
        harmonyNode.connect(vocalHpf);
      } else {
        myPin.connect(vocalHpf);
      }
      vocalHpf.connect(vocalBoxCut);
      vocalBoxCut.connect(vocalPocketCut);
      vocalPocketCut.connect(vocalAirShelf);
      vocalAirShelf.connect(vocalComp);
      vocalComp.connect(eqLow);

      // ── Connection Routing Estrito e Paralelo Sem Loops de Feedback ──────────
      inputNode.disconnect();
      inputNode.connect(myPin); // Passa obrigatoriamente pela Medusa antes do rack
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(compressor);

      // 1. Canal Limpo Único (Dry): Compressor -> dryMix -> mixBus
      compressor.connect(dryMix);
      dryMix.connect(mixBus);

      // 2. Reverb/Delay Legado (Wet em paralelo com loop controlado):
      compressor.connect(delayNode);       // Envia o sinal para o delay
      delayNode.connect(delayFeedback);    // O delay alimenta o ganho de feedback
      delayFeedback.connect(delayNode);    // O ganho de feedback alimenta o delay (Loop controlado!)
      delayNode.connect(delayMix);         // O delay envia o som processado (Wet)
      delayMix.connect(mixBus);            // O som com efeito vai para o mixBus unificado

      // 3. Advanced Delay (Wet em paralelo com loop controlado):
      compressor.connect(advDelayNode);
      advDelayNode.connect(advDelayFilter);
      advDelayFilter.connect(advDelayFeedback);
      advDelayFeedback.connect(advDelayNode); // Loop controlado e filtrado
      advDelayFilter.connect(advDelayWet);
      advDelayWet.connect(mixBus);

      // 4. Distortion / Drive (Wet em paralelo):
      if (dist.enabled) {
        compressor.connect(distortionWaveShaper);
        distortionWaveShaper.connect(distortionToneFilter);
        distortionToneFilter.connect(distortionWet);
        distortionWet.connect(mixBus);
      }

      // 5. Flanger (Wet em paralelo com loop controlado):
      if (fl.enabled) {
        compressor.connect(flangerDelay);
        flangerDelay.connect(flangerFeedback);
        flangerFeedback.connect(flangerDelay); // Loop controlado
        flangerDelay.connect(flangerWet);
        flangerWet.connect(mixBus);
      }

      // 6. Saída do mixBus para panner -> fadeGainNode -> gainNode -> analyserNode -> masterGain
      mixBus.connect(panner);
      panner.connect(fadeGainNode);
      fadeGainNode.connect(gainNode);
      gainNode.connect(analyserNode);
      analyserNode.connect(this.masterGain!);

      this.trackNodesMap.set(track.id, {
        inputNode,
        eqLow,
        eqMid,
        eqHigh,
        compressor,
        delayNode,
        delayFeedback,
        delayMix,
        dryMix,
        advDelayNode,
        advDelayFeedback,
        advDelayFilter,
        advDelayWet,
        advDelayDry,
        distortionWaveShaper,
        distortionToneFilter,
        distortionWet,
        distortionDry,
        flangerDelay,
        flangerLfo,
        flangerLfoGain,
        flangerFeedback,
        flangerWet,
        flangerDry,
        vocalHpf,
        vocalBoxCut,
        vocalPocketCut,
        vocalAirShelf,
        vocalComp,
        harmonyNode,
        mixBus,
        panner,
        sidechainGainNode,
        fadeGainNode,
        gainNode,
        analyserNode,
        activeSources: [],
      });
      if (allTracks && allTracks.length > 0) {
        this.syncFxSends(allTracks);
      }
    } catch (err) {
      console.warn(`[AudioEngine] Erro ao configurar canal ${track.id}:`, err);
    }
  }

  /**
   * Sincroniza os envios auxiliares (FX Sends) de múltiplos canais para Canais de Efeitos (fx-bus).
   */
  public syncFxSends(tracks: AudioTrack[]) {
    if (!this.ctx) return;

    // Desconecta envios antigos que não existem mais ou atualiza ganhos
    const fxBusIds = new Set(tracks.filter((t) => t.trackRole === 'fx-bus').map((t) => t.id));

    tracks.forEach((srcTrack) => {
      const srcNodes = this.trackNodesMap.get(srcTrack.id);
      if (!srcNodes?.gainNode) return;

      let sendMap = this.fxSendNodes.get(srcTrack.id);
      if (!sendMap) {
        sendMap = new Map();
        this.fxSendNodes.set(srcTrack.id, sendMap);
      }

      const activeSends = new Map<string, number>();
      if (srcTrack.trackRole !== 'fx-bus' && Array.isArray(srcTrack.fxSends)) {
        srcTrack.fxSends.forEach((s) => {
          if (s.targetTrackId && s.targetTrackId !== srcTrack.id && fxBusIds.has(s.targetTrackId) && s.amount > 0) {
            activeSends.set(s.targetTrackId, Math.max(0, Math.min(1.5, s.amount)));
          }
        });
      }

      // Remove envios desativados
      for (const [targetId, sendGain] of sendMap.entries()) {
        if (!activeSends.has(targetId)) {
          try { srcNodes.gainNode.disconnect(sendGain); } catch {}
          try { sendGain.disconnect(); } catch {}
          sendMap.delete(targetId);
        }
      }

      // Cria ou atualiza envios ativos
      for (const [targetId, amount] of activeSends.entries()) {
        const targetNodes = this.trackNodesMap.get(targetId);
        if (!targetNodes?.inputNode) continue;

        let sendGain = sendMap.get(targetId);
        if (!sendGain) {
          sendGain = this.ctx.createGain();
          sendGain.gain.value = amount;
          try {
            srcNodes.gainNode.connect(sendGain);
            sendGain.connect(targetNodes.inputNode);
          } catch {}
          sendMap.set(targetId, sendGain);
        } else {
          sendGain.gain.setTargetAtTime(amount, this.ctx.currentTime, 0.015);
        }
      }
    });
  }

  public getTrackMedusaPin(trackId: string): GainNode | null {
    if (!this.ctx) {
      this.init();
    }
    const ctx = this.getContext();
    if (!ctx) return null;
    if (!this.patchbayNodes.has(trackId)) {
      this.patchbayNodes.set(trackId, ctx.createGain());
    }
    return this.patchbayNodes.get(trackId) || null;
  }

  public getTrackInputNode(trackId: string): AudioNode | undefined {
    return this.trackNodesMap.get(trackId)?.inputNode;
  }

  public getMasterGainNode(): GainNode | null {
    return this.masterGain;
  }

  /**
   * 3. Método de Sidechain Dinâmico (triggerSidechainDucking)
   * Abaixa o volume da faixa alvo instantaneamente quando a faixa de origem
   * dispara um transiente e retorna suavemente baseado no tempo da semínima do BPM.
   */
  public triggerSidechainDucking(
    sourceTrackId: string,
    targetTrackId: string,
    reductionAmount: number = 0.3
  ): void {
    if (!this.ctx) return;
    const targetNodes = this.trackNodesMap.get(targetTrackId);
    if (!targetNodes || !targetNodes.sidechainGainNode) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const gainParam = targetNodes.sidechainGainNode.gain;

    const targetGain = Math.max(0, Math.min(1, reductionAmount));
    gainParam.cancelScheduledValues(now);
    gainParam.setValueAtTime(gainParam.value, now);
    gainParam.linearRampToValueAtTime(targetGain, now + 0.005);

    // Retorno suave baseado no tempo da semínima do BPM (60 / BPM)
    const quarterNoteSec = 60 / (this.bpm || 120);
    const releaseTime = Math.max(0.04, quarterNoteSec * 0.4);
    gainParam.setTargetAtTime(1.0, now + 0.015, releaseTime);
  }

  /**
   * PASSO 2: Motor Matemático de Fades por Bloco (applyClipFades)
   * Automatiza o ganho do fadeGainNode milimetricamente no tempo exato do contexto:
   * - Fade In: Começa em 0 em startTime e escala linearmente até 1 em startTime + fadeInDuration.
   * - Fade Out: Começa em 1 em (startTime + duration) - fadeOutDuration e decai até 0 em startTime + duration.
   */
  public applyClipFades(
    trackId: string,
    startTime: number,
    duration: number,
    fadeInDuration: number = 0.02,
    fadeOutDuration: number = 0.02
  ): void {
    if (!this.ctx) return;
    const nodes = this.trackNodesMap.get(trackId);
    if (!nodes || !nodes.fadeGainNode) return;

    const gainParam = nodes.fadeGainNode.gain;
    const clipEnd = startTime + duration;

    if (duration <= 0) return;

    // Impede que o fade ultrapasse metade da duração total do clipe
    const maxFade = duration / 2;
    const clampedIn = Math.max(0, Math.min(fadeInDuration, maxFade));
    const clampedOut = Math.max(0, Math.min(fadeOutDuration, maxFade));

    gainParam.cancelScheduledValues(Math.max(0, startTime - 0.01));

    // Fade In linear
    if (clampedIn > 0) {
      gainParam.setValueAtTime(0, startTime);
      gainParam.linearRampToValueAtTime(1.0, startTime + clampedIn);
    } else {
      gainParam.setValueAtTime(1.0, startTime);
    }

    // Fade Out linear
    if (clampedOut > 0 && clipEnd > startTime + clampedIn) {
      const fadeOutStart = Math.max(startTime + clampedIn, clipEnd - clampedOut);
      gainParam.setValueAtTime(1.0, fadeOutStart);
      gainParam.linearRampToValueAtTime(0, clipEnd);
      // Retorna para ganho unitário imediatamente após o término do clipe
      gainParam.setValueAtTime(1.0, clipEnd + 0.005);
    }
  }

  public resetClipFades(trackId: string): void {
    const nodes = this.trackNodesMap.get(trackId);
    if (!nodes || !nodes.fadeGainNode || !this.ctx) return;
    nodes.fadeGainNode.gain.cancelScheduledValues(0);
    nodes.fadeGainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
  }

  public updateTrackParams(track: AudioTrack, allTracks?: AudioTrack[]) {
    const nodes = this.trackNodesMap.get(track.id);
    if (!nodes || !this.ctx) return;

    const plugins = track.plugins || ({} as any);

    // ── Cálculo Isolado e Estrito de Ganho por Trilhas ──
    if (nodes.gainNode) {
      // Coleta a lista completa de tracks atualizada diretamente do estado da aplicação
      const trackList = allTracks || this.lastPlayedTracks;
      const anySoloed = trackList.some((t) => t.isSoloed);
      
      // Validação atômica e blindada de silenciamento:
      let audible = !track.isMuted;
      if (anySoloed) {
        audible = Boolean(track.isSoloed);
      }

      // Trava o targetGain estritamente ao volume específico desta trilha
      const targetGain = audible ? (track.volume ?? 1) : 0;
      
      // Aplica a rampa de forma limpa sem estalos
      nodes.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      nodes.gainNode.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.015);
    }

    // ── Sincronização Segura do Pan ──
    if (nodes.panner) {
      nodes.panner.pan.cancelScheduledValues(this.ctx.currentTime);
      nodes.panner.pan.setTargetAtTime(track.pan ?? 0, this.ctx.currentTime, 0.015);
    }

    // EQ
    const eq = plugins.eq;
    if (eq && nodes.eqLow) {
      nodes.eqLow.frequency.setTargetAtTime(eq.lowFreq ?? 100, this.ctx.currentTime, 0.02);
      nodes.eqLow.gain.setTargetAtTime(eq.enabled ? (eq.lowGain ?? 0) : 0, this.ctx.currentTime, 0.02);
    }
    if (eq && nodes.eqMid) {
      nodes.eqMid.frequency.setTargetAtTime(eq.midFreq ?? 1000, this.ctx.currentTime, 0.02);
      nodes.eqMid.gain.setTargetAtTime(eq.enabled ? (eq.midGain ?? 0) : 0, this.ctx.currentTime, 0.02);
      nodes.eqMid.Q.setTargetAtTime(eq.midQ ?? 1, this.ctx.currentTime, 0.02);
    }
    if (eq && nodes.eqHigh) {
      nodes.eqHigh.frequency.setTargetAtTime(eq.highFreq ?? 8000, this.ctx.currentTime, 0.02);
      nodes.eqHigh.gain.setTargetAtTime(eq.enabled ? (eq.highGain ?? 0) : 0, this.ctx.currentTime, 0.02);
    }

    // Compressor: se desabilitado, bypass transparente (threshold 0dB, ratio 1:1)
    const comp = plugins.compressor;
    if (nodes.compressor) {
      if (comp && comp.enabled) {
        nodes.compressor.threshold.setTargetAtTime(comp.threshold ?? -20, this.ctx.currentTime, 0.02);
        nodes.compressor.ratio.setTargetAtTime(comp.ratio ?? 3, this.ctx.currentTime, 0.02);
        nodes.compressor.attack.setTargetAtTime(comp.attack ?? 0.02, this.ctx.currentTime, 0.02);
        nodes.compressor.release.setTargetAtTime(comp.release ?? 0.25, this.ctx.currentTime, 0.02);
      } else {
        nodes.compressor.threshold.setTargetAtTime(0, this.ctx.currentTime, 0.02);
        nodes.compressor.ratio.setTargetAtTime(1, this.ctx.currentTime, 0.02);
      }
    }

    // Reverb/Delay com corte de feedback se desabilitado
    const delay = plugins.delayReverb;
    if (delay && nodes.delayNode && nodes.delayFeedback && nodes.delayMix) {
      nodes.delayNode.delayTime.setTargetAtTime(delay.delayTime ?? 0.3, this.ctx.currentTime, 0.02);
      const safeFeedback = delay.enabled ? Math.min(0.4, Math.max(0, delay.feedback ?? 0.2)) : 0;
      nodes.delayFeedback.gain.setTargetAtTime(safeFeedback, this.ctx.currentTime, 0.02);
      nodes.delayMix.gain.setTargetAtTime(delay.enabled ? (delay.mix ?? 0.1) : 0, this.ctx.currentTime, 0.02);
    }

    // Advanced Delay com corte total de feedback se desabilitado
    const advDelay = plugins.delay;
    if (advDelay && nodes.advDelayNode && nodes.advDelayFeedback && nodes.advDelayWet) {
      nodes.advDelayNode.delayTime.setTargetAtTime((advDelay.delayMs ?? 250) / 1000, this.ctx.currentTime, 0.02);
      const safeAdvFeedback = advDelay.enabled ? Math.min(0.4, Math.max(0, advDelay.feedback ?? 0.3)) : 0;
      nodes.advDelayFeedback.gain.setTargetAtTime(safeAdvFeedback, this.ctx.currentTime, 0.02);
      if (nodes.advDelayFilter) {
        nodes.advDelayFilter.frequency.setTargetAtTime(advDelay.cutoff ?? 4000, this.ctx.currentTime, 0.02);
      }
      nodes.advDelayWet.gain.setTargetAtTime(advDelay.enabled ? (advDelay.mix ?? 0.2) : 0, this.ctx.currentTime, 0.02);
    }

    // Distortion / Drive
    const dist = plugins.distortion;
    if (dist && nodes.distortionWaveShaper && nodes.distortionToneFilter && nodes.distortionWet) {
      nodes.distortionWaveShaper.curve = this.makeDistortionCurve(
        dist.enabled ? (dist.drive ?? 0) : 0, dist.mode ?? 'soft'
      );
      nodes.distortionToneFilter.frequency.setTargetAtTime(dist.tone ?? 3000, this.ctx.currentTime, 0.02);
      nodes.distortionWet.gain.setTargetAtTime(dist.enabled ? 0.7 : 0, this.ctx.currentTime, 0.02);
    }

    // Flanger com corte de feedback se desabilitado
    const fl = plugins.flanger;
    if (fl && nodes.flangerLfo && nodes.flangerFeedback && nodes.flangerWet) {
      nodes.flangerLfo.frequency.setTargetAtTime(fl.rate ?? 0.5, this.ctx.currentTime, 0.02);
      if (nodes.flangerLfoGain) {
        nodes.flangerLfoGain.gain.setTargetAtTime((fl.depth ?? 0.5) * 0.003, this.ctx.currentTime, 0.02);
      }
      const safeFlangerFeedback = fl.enabled ? Math.min(0.4, Math.max(0, fl.feedback ?? 0.3)) : 0;
      nodes.flangerFeedback.gain.setTargetAtTime(safeFlangerFeedback, this.ctx.currentTime, 0.02);
      nodes.flangerWet.gain.setTargetAtTime(fl.enabled ? (fl.mix ?? 0.2) : 0, this.ctx.currentTime, 0.02);
    }

    // Vocal Mix Strip (Native Backing / Vocal Processing Chain)
    const vm = plugins.vocalMix;
    if (nodes.vocalHpf && nodes.vocalBoxCut && nodes.vocalPocketCut && nodes.vocalAirShelf && nodes.vocalComp) {
      const vmActive = Boolean(vm?.enabled);
      const prox01 = ((vm?.proximity ?? 45) * 0.01);
      const dep01 = ((vm?.depth ?? 40) * 0.01);
      const silk01 = ((vm?.silkAir ?? 45) * 0.01);
      const glue01 = ((vm?.glue ?? 50) * 0.01);
      const tNow = this.ctx.currentTime;

      nodes.vocalHpf.frequency.setTargetAtTime(vmActive ? 100 + prox01 * 120 : 20, tNow, 0.02);
      nodes.vocalBoxCut.gain.setTargetAtTime(vmActive ? (-1 - prox01 * 3.5) : 0, tNow, 0.02);
      nodes.vocalPocketCut.gain.setTargetAtTime(vmActive ? (-dep01 * 4.0) : 0, tNow, 0.02);
      nodes.vocalAirShelf.gain.setTargetAtTime(vmActive ? (silk01 * 4.0) : 0, tNow, 0.02);
      nodes.vocalComp.threshold.setTargetAtTime(vmActive ? (-8 - glue01 * 20) : 0, tNow, 0.02);
      nodes.vocalComp.ratio.setTargetAtTime(vmActive ? (4 + glue01 * 1.5) : 1, tNow, 0.02);
    }

    // Harmony AI AudioWorklet Settings Sync
    if (plugins.harmonyAI && nodes.harmonyNode) {
      try {
        nodes.harmonyNode.port.postMessage({ type: 'settings', settings: plugins.harmonyAI });
      } catch {}
    }

    // Preservação isolada do histórico de tracks apenas quando allTracks for explicitamente fornecido
    if (allTracks && allTracks.length > 0) {
      this.lastPlayedTracks = allTracks;
      this.syncFxSends(allTracks);
    }
  }

  /**
   * Recalculates effective gain for ALL tracks considering solo state.
   * Must be called whenever isSoloed or isMuted changes on any track.
   */
  public updateSoloMuteRouting(tracks: AudioTrack[], immediate: boolean = false) {
    this.lastPlayedTracks = tracks;
    if (!this.ctx) return;
    const anySoloed = tracks.some((t) => t.isSoloed) || this.isMetronomeSoloed;
    tracks.forEach((track) => {
      const nodes = this.trackNodesMap.get(track.id);
      if (!nodes?.gainNode) return;
      // A track is audible if:
      // - it is soloed AND not muted, OR
      // - no track (and not the metronome) is soloed AND it is not muted
      const audible = anySoloed ? (Boolean(track.isSoloed) && !track.isMuted) : !track.isMuted;
      const targetGain = audible ? (track.volume ?? 1) : 0;
      if (immediate) {
        nodes.gainNode.gain.cancelScheduledValues(this.ctx!.currentTime);
        nodes.gainNode.gain.setValueAtTime(targetGain, this.ctx!.currentTime);
      } else {
        nodes.gainNode.gain.setTargetAtTime(targetGain, this.ctx!.currentTime, 0.02);
      }
    });

    if (this.metronomeGain) {
      const metronomeAudible = anySoloed
        ? (this.isMetronomeSoloed && !this.isMetronomeMuted)
        : !this.isMetronomeMuted;
      const targetMetronomeGain = metronomeAudible ? this.metronomeVolume : 0;
      if (immediate) {
        this.metronomeGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.metronomeGain.gain.setValueAtTime(targetMetronomeGain, this.ctx.currentTime);
      } else {
        this.metronomeGain.gain.setTargetAtTime(targetMetronomeGain, this.ctx.currentTime, 0.02);
      }
    }
  }

  // ── Distortion curve helper ────────────────────────────────────────────────
  private makeDistortionCurve(drive: number, mode: 'soft' | 'hard' | 'fuzz' = 'soft'): Float32Array<ArrayBuffer> {
    const n = 512;
    const buf = new ArrayBuffer(n * 4);
    const curve = new Float32Array(buf);
    const k = drive / 100;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      if (drive === 0) {
        curve[i] = x;
      } else if (mode === 'soft') {
        curve[i] = Math.tanh(x * (1 + k * 3));
      } else if (mode === 'hard') {
        curve[i] = Math.max(-1, Math.min(1, x * (1 + k * 4)));
      } else {
        // fuzz
        curve[i] = x > 0 ? 1 - Math.exp(-x * (1 + k * 3)) : -(1 - Math.exp(x * (1 + k * 3)));
      }
    }
    return curve as unknown as Float32Array<ArrayBuffer>;
  }

  public async play(tracks: AudioTrack[]) {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        console.warn('[AudioEngine] Context resume deferred:', err);
      }
    }
    try {
      if (typeof Tone !== 'undefined' && Tone.context && Tone.context.state !== 'running') {
        Tone.start().catch(() => {});
        Tone.context.resume().catch(() => {});
      }
    } catch {}
    if (this.isPlaying) {
      this.stopSources();
      this.isPlaying = false;
    }

    const maxClipEnd = tracks.reduce((max, t) => {
      return Math.max(max, t.clips.reduce((cMax, c) => Math.max(cMax, (c.startTime || 0) + (c.duration || 0)), 0));
    }, 0);

    // If playhead was at or past the end of the session, automatically rewind to start
    if (maxClipEnd > 0 && this.currentTime >= maxClipEnd - 0.05) {
      this.currentTime = 0;
    }

    this.lastPlayedTracks = tracks;
    const ctx = this.getContext();
    this.playbackStartTime = ctx.currentTime - this.currentTime;
    this.isPlaying = true;

    // Ensure master volume is applied
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.masterVolume ?? 1.0, ctx.currentTime);
    }

    // Apply solo/mute routing IMMEDIATELY before scheduling so non-solo tracks never leak on start/restart
    this.updateSoloMuteRouting(tracks, true);

    // Garante que qualquer clipe sem buffer em memória seja carregado e decodificado antes de disparar
    await Promise.all(
      tracks.flatMap((t) => t.clips || []).map(async (clip) => {
        if (!clip.audioBuffer && clip.audioUrl) {
          try {
            const blob = await loadAudioFromStorage(clip.audioUrl);
            if (blob) {
              const arrayBuf = await blob.arrayBuffer();
              const decoded = await this.getContext().decodeAudioData(arrayBuf);
              clip.audioBuffer = decoded;
            }
          } catch (err) {
            console.warn(`[AudioEngine] Falha ao decodificar áudio do clip "${clip.name}":`, err);
          }
        }
      })
    );

    // Schedule audio playback for each clip
    try {
      tracks.forEach(track => {
        this.setupTrack(track, tracks);
        const nodes = this.trackNodesMap.get(track.id);
        if (!nodes) return;

        // Stop any prior active sources
        nodes.activeSources.forEach(s => {
          try { s.stop(); s.disconnect(); } catch {}
        });
        nodes.activeSources = [];

        track.clips.forEach(clip => {
          if (!clip.audioBuffer) return;

          const clipStartOnTimeline = clip.startTime;
          const clipEndOnTimeline = clip.startTime + clip.duration;

          // Check if clip is within current playback window
          if (clipEndOnTimeline > this.currentTime) {
            try {
              const source = ctx.createBufferSource();
              source.buffer = clip.audioBuffer;
              if (typeof clip.playbackRate === 'number' && clip.playbackRate > 0) {
                source.playbackRate.value = clip.playbackRate;
              }
              if (typeof clip.detune === 'number') {
                source.detune.value = clip.detune;
              }

              // Nó de ganho dedicado por clipe para Fade In e Fade Out isolado e à prova de falhas
              const clipGainNode = ctx.createGain();
              source.connect(clipGainNode);
              clipGainNode.connect(nodes.inputNode);

              // Garante que nodes.inputNode esteja conectado ao rack de efeitos
              const myPin = this.patchbayNodes.get(track.id);
              if (myPin) {
                try { nodes.inputNode.connect(myPin); } catch {}
                try { myPin.connect(nodes.eqLow); } catch {}
              } else {
                try { nodes.inputNode.connect(nodes.eqLow); } catch {}
              }

              let when = 0;
              let offset = clip.offset ?? 0;
              let duration = clip.duration;

              if (this.currentTime <= clipStartOnTimeline) {
                when = ctx.currentTime + (clipStartOnTimeline - this.currentTime);
              } else {
                // Já dentro do clipe
                when = ctx.currentTime;
                const diff = this.currentTime - clipStartOnTimeline;
                offset += diff;
                duration -= diff;
              }

              // Salvaguarda de offset e duração nos limites do buffer
              const bufDur = clip.audioBuffer.duration;
              if (offset < 0) offset = 0;
              if (offset >= bufDur) return;
              const maxAvail = bufDur - offset;
              duration = Math.min(duration, maxAvail);

              if (duration > 0.001) {
                const fadeIn = clip.fadeIn || 0;
                const fadeOut = clip.fadeOut || 0;
                const gainParam = clipGainNode.gain;
                gainParam.setValueAtTime(1.0, Math.max(ctx.currentTime, when));

                // Fade In: parte de 0 até 1.0 no tempo programado
                if (fadeIn > 0 && this.currentTime <= clipStartOnTimeline) {
                  const clampedIn = Math.min(fadeIn, duration * 0.9);
                  gainParam.setValueAtTime(0.0001, when);
                  gainParam.linearRampToValueAtTime(1.0, when + clampedIn);
                }

                // Fade Out: decai suavemente de 1.0 até 0 no término do clipe
                if (fadeOut > 0) {
                  const clipEndTime = when + duration;
                  const clampedOut = Math.min(fadeOut, duration * 0.9);
                  const fadeOutStart = Math.max(when, clipEndTime - clampedOut);
                  if (fadeOutStart < clipEndTime) {
                    gainParam.setValueAtTime(1.0, fadeOutStart);
                    gainParam.linearRampToValueAtTime(0.0001, clipEndTime);
                  }
                }

                source.start(when, offset, duration);
                nodes.activeSources.push(source);
              }
            } catch (clipErr) {
              console.warn(`[AudioEngine] Erro ao iniciar clip "${clip.name}":`, clipErr);
            }
          }
        });
      });
      this.syncFxSends(tracks);
    } catch (err) {
      console.warn('[AudioEngine] Erro ao agendar reprodução:', err);
    }

    // Re-enforce solo/mute routing immediately
    this.updateSoloMuteRouting(tracks, true);

    if (this.isMetronomeActive) {
      this.startMetronome();
    }

    this.startPlaybackTicker();
  }

  public pause() {
    this.stopSources();
    this.isPlaying = false;
    this.stopMetronome();
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  public stop() {
    this.pause();
    this.currentTime = 0;
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(0);
    }
    this.timeUpdateListeners.forEach((cb) => {
      try { cb(0); } catch {}
    });
    // Ensure solo/mute state is ready for next playback
    if (this.lastPlayedTracks.length > 0) {
      this.updateSoloMuteRouting(this.lastPlayedTracks, true);
    }
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public seek(time: number, tracks?: AudioTrack[]) {
    const wasPlaying = this.isPlaying;
    const tracksToPlay = tracks || this.lastPlayedTracks;
    if (tracks) {
      this.lastPlayedTracks = tracks;
    }
    if (wasPlaying) {
      this.pause();
    }
    this.currentTime = Math.max(0, time);
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(this.currentTime);
    }
    this.timeUpdateListeners.forEach((cb) => {
      try { cb(this.currentTime); } catch {}
    });
    // If tracks are available, enforce routing immediately even when paused
    if (tracksToPlay && tracksToPlay.length > 0) {
      this.updateSoloMuteRouting(tracksToPlay, true);
    }
    if (wasPlaying && tracksToPlay && tracksToPlay.length > 0) {
      this.play(tracksToPlay);
    }
  }

  public onSeek(time: number, tracks?: AudioTrack[]) {
    this.seek(time, tracks);
  }

  // --- Loop Controls ---
  public setLoop(enabled: boolean, start?: number, end?: number) {
    this.isLooping = enabled;
    if (start !== undefined) this.loopStart = Math.max(0, start);
    if (end !== undefined) this.loopEnd = Math.max(this.loopStart + 0.1, end);
  }

  public setLoopRegion(start: number, end: number) {
    this.loopStart = Math.max(0, start);
    this.loopEnd = Math.max(this.loopStart + 0.1, end);
  }

  public toggleLoop(): boolean {
    this.isLooping = !this.isLooping;
    return this.isLooping;
  }

  public getIsLooping(): boolean {
    return this.isLooping;
  }

  public getLoopRegion(): { start: number; end: number } {
    return { start: this.loopStart, end: this.loopEnd };
  }

  private stopSources() {
    this.trackNodesMap.forEach(nodes => {
      nodes.activeSources.forEach(s => {
        try { s.stop(); s.disconnect(); } catch {}
      });
      nodes.activeSources = [];
      if (nodes.fadeGainNode && this.ctx) {
        try {
          nodes.fadeGainNode.gain.cancelScheduledValues(0);
          nodes.fadeGainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
        } catch {}
      }
    });
  }

  private startPlaybackTicker() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    const tick = () => {
      if (!this.isPlaying || !this.ctx) return;
      this.currentTime = Math.max(0, this.ctx.currentTime - this.playbackStartTime);

      if (this.isLooping && this.currentTime >= this.loopEnd) {
        this.seek(this.loopStart);
        return;
      }

      if (this.onTimeUpdateCallback) {
        this.onTimeUpdateCallback(this.currentTime);
      }
      this.timeUpdateListeners.forEach((cb) => {
        try { cb(this.currentTime); } catch {}
      });
      this.animFrameId = requestAnimationFrame(tick);
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  private masterPeakData: Uint8Array<ArrayBuffer> | null = null;
  private masterPeakDataL: Uint8Array<ArrayBuffer> | null = null;
  private masterPeakDataR: Uint8Array<ArrayBuffer> | null = null;
  private trackPeakScratch: Uint8Array<ArrayBuffer> | null = null;

  private getScratchBuffer(
    current: Uint8Array<ArrayBuffer> | null,
    size: number
  ): Uint8Array<ArrayBuffer> {
    if (!current || current.length !== size) {
      return new Uint8Array(size);
    }
    return current;
  }

  // --- Real-time Metering ---
  public getMasterPeak(): number {
    if (!this.masterAnalyser) return 0;
    const len = this.masterAnalyser.frequencyBinCount;
    this.masterPeakData = this.getScratchBuffer(this.masterPeakData, len);
    this.masterAnalyser.getByteTimeDomainData(this.masterPeakData);
    let max = 0;
    for (let i = 0; i < len; i++) {
      const val = Math.abs(this.masterPeakData[i] - 128) / 128;
      if (val > max) max = val;
    }
    return max;
  }

  public getMasterPeakLR(): { l: number; r: number } {
    let maxL = 0;
    let maxR = 0;
    if (this.masterAnalyserL) {
      const lenL = this.masterAnalyserL.frequencyBinCount;
      this.masterPeakDataL = this.getScratchBuffer(this.masterPeakDataL, lenL);
      this.masterAnalyserL.getByteTimeDomainData(this.masterPeakDataL);
      for (let i = 0; i < lenL; i++) {
        const val = Math.abs(this.masterPeakDataL[i] - 128) / 128;
        if (val > maxL) maxL = val;
      }
    }
    if (this.masterAnalyserR) {
      const lenR = this.masterAnalyserR.frequencyBinCount;
      this.masterPeakDataR = this.getScratchBuffer(this.masterPeakDataR, lenR);
      this.masterAnalyserR.getByteTimeDomainData(this.masterPeakDataR);
      for (let i = 0; i < lenR; i++) {
        const val = Math.abs(this.masterPeakDataR[i] - 128) / 128;
        if (val > maxR) maxR = val;
      }
    }
    return { l: maxL, r: maxR };
  }

  public getMasterAnalyser(): AnalyserNode | null {
    return this.masterAnalyser;
  }

  public getTrackPeak(trackId: string): number {
    let max = 0;
    const nodes = this.trackNodesMap.get(trackId);
    if (nodes) {
      const len = nodes.analyserNode.frequencyBinCount;
      this.trackPeakScratch = this.getScratchBuffer(this.trackPeakScratch, len);
      nodes.analyserNode.getByteTimeDomainData(this.trackPeakScratch);
      for (let i = 0; i < len; i++) {
        const val = Math.abs(this.trackPeakScratch[i] - 128) / 128;
        if (val > max) max = val;
      }
    }
    const inputAnalyser = this.trackInputAnalysers.get(trackId);
    if (inputAnalyser) {
      const len = inputAnalyser.frequencyBinCount;
      this.trackPeakScratch = this.getScratchBuffer(this.trackPeakScratch, len);
      inputAnalyser.getByteTimeDomainData(this.trackPeakScratch);
      for (let i = 0; i < len; i++) {
        const val = Math.abs(this.trackPeakScratch[i] - 128) / 128;
        if (val > max) max = val;
      }
    }
    const livePeak = this.getTrackLivePeak(trackId);
    return Math.max(max, livePeak);
  }

  /**
   * Returns the raw AnalyserNode for the given track (post-fader, post-gain).
   * Used by the VU meter hook to call getByteTimeDomainData at 60fps
   * without touching React state.
   */
  public getTrackAnalyser(trackId: string): AnalyserNode | null {
    return this.trackNodesMap.get(trackId)?.analyserNode || null;
  }

  /**
   * Returns the isolated TrackAudioNodes for the specified track ID.
   */
  public getTrackNodes(trackId: string): TrackAudioNodes | undefined {
    return this.trackNodesMap.get(trackId);
  }

  // --- Metronome ---
  public setBpm(bpm: number) {
    this.bpm = bpm;
  }

  private timeSignature: string = '4/4';
  private beatsPerMeasure: number = 4;
  private beatUnit: number = 4;
  private metronomeListeners: Set<() => void> = new Set();

  public subscribeMetronomeState(cb: () => void): () => void {
    this.metronomeListeners.add(cb);
    return () => {
      this.metronomeListeners.delete(cb);
    };
  }

  private notifyMetronomeState() {
    this.metronomeListeners.forEach((cb) => {
      try { cb(); } catch {}
    });
  }

  public setTimeSignature(ts: string) {
    const match = String(ts || '4/4').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
    const num = match ? Math.max(1, Math.min(16, parseInt(match[1], 10))) : 4;
    const den = match ? Math.max(1, Math.min(16, parseInt(match[2], 10))) : 4;
    this.timeSignature = `${num}/${den}`;
    this.beatsPerMeasure = num;
    this.beatUnit = den;
    this.currentBeat = 0;
    this.notifyMetronomeState();
  }

  public getTimeSignature(): string {
    return this.timeSignature;
  }

  public setMetronomeVolume(volume: number) {
    this.metronomeVolume = Math.max(0, Math.min(2, volume));
    this.updateSoloMuteRouting(this.lastPlayedTracks, false);
    this.notifyMetronomeState();
  }

  public getMetronomeVolume(): number {
    return this.metronomeVolume;
  }

  public setMetronomeMute(muted: boolean) {
    this.isMetronomeMuted = muted;
    this.updateSoloMuteRouting(this.lastPlayedTracks, true);
    this.notifyMetronomeState();
  }

  public getIsMetronomeMuted(): boolean {
    return this.isMetronomeMuted;
  }

  public setMetronomeSolo(soloed: boolean) {
    this.isMetronomeSoloed = soloed;
    this.updateSoloMuteRouting(this.lastPlayedTracks, true);
    this.notifyMetronomeState();
  }

  public getIsMetronomeSoloed(): boolean {
    return this.isMetronomeSoloed;
  }

  public setMetronomePan(pan: number) {
    this.metronomePan = Math.max(-1, Math.min(1, pan));
    if (this.metronomePanner && this.ctx) {
      this.metronomePanner.pan.setTargetAtTime(this.metronomePan, this.ctx.currentTime, 0.02);
    }
    this.notifyMetronomeState();
  }

  public getMetronomePan(): number {
    return this.metronomePan;
  }

  public toggleMetronome(): boolean {
    this.isMetronomeActive = !this.isMetronomeActive;
    if (this.isPlaying) {
      if (this.isMetronomeActive) {
        this.startMetronome();
      } else {
        this.stopMetronome();
      }
    }
    return this.isMetronomeActive;
  }

  public getIsMetronomeActive(): boolean {
    return this.isMetronomeActive;
  }

  public getAudioContext(): AudioContext {
    return this.getContext();
  }

  private startMetronome() {
    const ctx = this.getContext();
    this.nextNoteTime = ctx.currentTime;
    this.currentBeat = 0;
    this.scheduleMetronomeBeats();
  }

  private scheduleMetronomeBeats = () => {
    if (!this.isMetronomeActive || !this.isPlaying || !this.ctx) return;
    const secondsPerBeat = (60.0 / this.bpm) * (4 / this.beatUnit);

    while (this.nextNoteTime < this.ctx.currentTime + 0.1) {
      this.playMetronomeClick(this.nextNoteTime, this.currentBeat === 0);
      this.nextNoteTime += secondsPerBeat;
      this.currentBeat = (this.currentBeat + 1) % this.beatsPerMeasure;
    }

    this.metronomeTimer = window.setTimeout(this.scheduleMetronomeBeats, 25);
  };

  private playMetronomeClick(time: number, isAccent: boolean) {
    if (!this.ctx || this.isMetronomeMuted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.frequency.value = isAccent ? 1200 : 800;
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);

    osc.connect(gain);
    // Connect to dedicated metronome channel strip (Volume + Pan) instead of directly to master
    if (this.metronomeGain) {
      gain.connect(this.metronomeGain);
    } else if (this.masterGain) {
      gain.connect(this.masterGain);
    }

    osc.start(time);
    osc.stop(time + 0.05);
  }

  /**
   * Emite um bipe sintético curto e nítido para Contagem Regressiva (Count-in)
   * @param time Timestamp Web Audio opcional (padrão: currentTime)
   * @param isAccent Se true, tom agudo (1200Hz para beat 1); se false, tom grave (800Hz para beats 2, 3, 4)
   */
  public playCountInBeep(time?: number, isAccent: boolean = false) {
    const ctx = this.getContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => null);
    }
    const t = time !== undefined ? time : ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(isAccent ? 1200 : 800, t);
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

    osc.connect(gain);
    if (this.metronomeGain) {
      gain.connect(this.metronomeGain);
    } else if (this.masterGain) {
      gain.connect(this.masterGain);
    } else {
      gain.connect(ctx.destination);
    }

    osc.start(t);
    osc.stop(t + 0.06);
  }

  private stopMetronome() {
    if (this.metronomeTimer) {
      clearTimeout(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }

  private virtualSourceNode: AudioNode | null = null;
  private virtualLfoNode: AudioNode | null = null;
  private virtualStreamDestination: MediaStreamAudioDestinationNode | null = null;

  private getNoiseBuffer(): AudioBuffer {
    const ctx = this.getContext();
    if (!this.noiseBuffer) {
      const sampleRate = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  /**
   * Define o dispositivo de saída de áudio (Retorno nos Fones / Master)
   * utilizando setSinkId padrão da Web Audio API e Tone.js.
   */
  public async setOutputDevice(deviceId?: string): Promise<boolean> {
    let targetSink = (!deviceId || deviceId === 'default') ? '' : deviceId;
    let success = false;

    if (targetSink && typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const existsInBrowser = devices.some((d) => d.kind === 'audiooutput' && d.deviceId === targetSink);
        if (!existsInBrowser) {
          // Drivers nativos (ex: "UMC ASIO Driver") não são IDs válidos de setSinkId no navegador
          targetSink = '';
        }
      } catch {}
    }

    try {
      const ctx = this.getContext() as any;
      if (typeof ctx.setSinkId === 'function') {
        await ctx.setSinkId(targetSink);
        success = true;
      }
    } catch (err) {
      console.warn('[AudioEngine] Erro ao definir dispositivo de saída no AudioContext:', err);
    }

    try {
      const ToneModule = await import('tone');
      const rawCtx = (ToneModule?.context?.rawContext as any);
      if (rawCtx && typeof rawCtx.setSinkId === 'function') {
        await rawCtx.setSinkId(targetSink);
        success = true;
      }
    } catch {}

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('sonority_output_device', targetSink);
      } catch {}
    }

    return success;
  }

  public getOutputDevice(): string {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('sonority_output_device') || 'default';
      } catch {}
    }
    return 'default';
  }

  private sharedInputSourceNode: MediaStreamAudioSourceNode | null = null;
  private sharedInputSplitter: ChannelSplitterNode | null = null;
  private sharedInputStreamRef: MediaStream | null = null;
  private sharedInputChannelCount: number = 2;

  /**
   * Limpa o stream de entrada em cache, fechando faixas ativas para permitir alternar de interface física sem conflito de driver
   */
  public clearCachedInputStream() {
    if (this.sharedInputSplitter) {
      try { this.sharedInputSplitter.disconnect(); } catch {}
      this.sharedInputSplitter = null;
    }
    if (this.sharedInputSourceNode) {
      try { this.sharedInputSourceNode.disconnect(); } catch {}
      this.sharedInputSourceNode = null;
    }
    this.sharedInputStreamRef = null;
    if (this.cachedInputStream) {
      try {
        this.cachedInputStream.getTracks().forEach((t) => t.stop());
      } catch {}
      this.cachedInputStream = null;
      this.cachedInputStreamDeviceId = null;
    }
  }

  /**
   * Cria e retorna um GainNode isolado no canal físico solicitado (0, 1, 2, 3 ou undefined=estéreo),
   * compartilhando UM ÚNICO MediaStreamAudioSourceNode no AudioContext para evitar conflito no Chromium.
   */
  public async getHardwareInputNode(
    deviceId?: string,
    inputChannel?: number,
    options?: { bypassRawConstraints?: boolean }
  ): Promise<{
    node: GainNode;
    stream: MediaStream;
    channelCount: number;
    label: string;
  }> {
    const stream = await this.getAudioInputStream(deviceId, options);
    const ctx = this.getContext();

    if (this.sharedInputStreamRef !== stream || !this.sharedInputSourceNode) {
      if (this.sharedInputSplitter) {
        try { this.sharedInputSplitter.disconnect(); } catch {}
        this.sharedInputSplitter = null;
      }
      if (this.sharedInputSourceNode) {
        try { this.sharedInputSourceNode.disconnect(); } catch {}
        this.sharedInputSourceNode = null;
      }

      const source = ctx.createMediaStreamSource(stream);
      const audioTrack = stream.getAudioTracks()[0];
      const settings = audioTrack?.getSettings?.();
      const chCount = Math.max(2, settings?.channelCount || source.channelCount || 2);
      const totalOutputs = Math.max(4, Math.min(32, chCount));
      const splitter = ctx.createChannelSplitter(totalOutputs);
      source.connect(splitter);

      this.sharedInputSourceNode = source;
      this.sharedInputSplitter = splitter;
      this.sharedInputStreamRef = stream;
      this.sharedInputChannelCount = chCount;
    }

    const outNode = ctx.createGain();
    outNode.gain.value = 1.0;

    if (typeof inputChannel === 'number' && inputChannel >= 0 && this.sharedInputSplitter) {
      const maxIdx = Math.max(0, this.sharedInputSplitter.numberOfOutputs - 1);
      const selCh = Math.min(inputChannel, maxIdx);
      const merger = ctx.createChannelMerger(2);
      this.sharedInputSplitter.connect(merger, selCh, 0);
      this.sharedInputSplitter.connect(merger, selCh, 1);
      merger.connect(outNode);
      (outNode as any)._merger = merger;
    } else if (this.sharedInputSourceNode) {
      // Conexão direta do MediaStreamAudioSourceNode quando estéreo/padrão
      this.sharedInputSourceNode.connect(outNode);
    }

    const label = stream.getAudioTracks()[0]?.label || 'Interface de Áudio';
    return {
      node: outNode,
      stream,
      channelCount: this.sharedInputChannelCount,
      label,
    };
  }

  public disconnectHardwareNode(node: AudioNode | null | undefined): void {
    if (!node) return;
    const merger = (node as any)._merger as AudioNode | undefined;
    if (merger) {
      try { merger.disconnect(); } catch {}
      delete (node as any)._merger;
    }
    try { node.disconnect(); } catch {}
  }

  public getInputDiagnostics(): { ctxState: AudioContextState | 'uninitialized'; deviceLabel: string; channelCount: number } {
    const track = this.sharedInputStreamRef?.getAudioTracks()?.[0];
    return {
      ctxState: this.ctx ? this.ctx.state : 'uninitialized',
      deviceLabel: track?.label || 'Nenhum',
      channelCount: this.sharedInputChannelCount,
    };
  }

  /**
   * Define o dispositivo de entrada ativo e obtém o novo fluxo de áudio
   */
  public async setInputDevice(deviceId?: string): Promise<MediaStream | null> {
    this.clearCachedInputStream();
    if (!deviceId || deviceId === 'default') {
      return null;
    }
    try {
      return await this.getAudioInputStream(deviceId);
    } catch (err) {
      console.warn('[AudioEngine] Erro ao alternar dispositivo de entrada:', err);
      return null;
    }
  }

  // --- Audio Recording via Microphone/Interface or Isolated Virtual Instrument ---
  /**
   * Obtém o MediaStream de entrada de áudio de forma resiliente e com fidelidade profissional.
   * - Preserva canais multicanal/estéreo da interface física (evitando que o navegador force mono).
   * - Desativa cancelamento de eco (AEC), controle automático de ganho (AGC) e supressão de ruído (NS)
   *   do WebRTC, que destroem o sinal de guitarras, microfones de estúdio e linhas de instrumentos.
   * - Evita que falhas de restrição em uma interface selecionada causem fallback silencioso para outro dispositivo.
   */
  private pendingInputStreamPromise: Promise<MediaStream> | null = null;
  private inputBypassRawMode: boolean = false;

  public async retryInputWithStandardConstraints(deviceId?: string): Promise<MediaStream> {
    this.inputBypassRawMode = true;
    this.clearCachedInputStream();
    return this.getAudioInputStream(deviceId, { bypassRawConstraints: true });
  }

  public async getAudioInputStream(
    deviceId?: string,
    options?: { bypassRawConstraints?: boolean }
  ): Promise<MediaStream> {
    const normalizedId = (deviceId && deviceId !== 'default' && deviceId !== 'virtual') ? deviceId : undefined;
    const bypassRaw = options?.bypassRawConstraints ?? this.inputBypassRawMode;
    // Serializa todas as requisições de stream para evitar que chamadas paralelas fechem o stream uma da outra
    const previous = this.pendingInputStreamPromise;
    const run = async () => {
      if (previous) {
        try { await previous; } catch {}
      }
      return this._getAudioInputStreamInternal(normalizedId, bypassRaw);
    };
    const promise = run().finally(() => {
      if (this.pendingInputStreamPromise === promise) {
        this.pendingInputStreamPromise = null;
      }
    });
    this.pendingInputStreamPromise = promise;
    return promise;
  }

  private async _getAudioInputStreamInternal(deviceId?: string, bypassRaw: boolean = false): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Navegador não possui suporte à API navigator.mediaDevices.getUserMedia.');
    }

    const ctx = this.getContext();
    if (ctx.state === 'suspended') {
      // Tenta resumir suavemente; se o navegador exigir gesto, não quebra a execução
      ctx.resume().catch(() => {});
    }

    // 1. Resolução do ID do dispositivo (ou busca das preferências salvas)
    let targetDeviceId = (deviceId && deviceId !== 'virtual' && deviceId !== 'default')
      ? deviceId
      : undefined;

    if (!targetDeviceId && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('sonority_audio_settings');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.inputDeviceId && parsed.inputDeviceId !== 'default' && parsed.inputDeviceId !== 'virtual') {
            targetDeviceId = parsed.inputDeviceId;
          }
        }
        if (!targetDeviceId) {
          const nativeRaw = localStorage.getItem('sonority_native_audio_settings');
          if (nativeRaw) {
            const nativeParsed = JSON.parse(nativeRaw);
            if (nativeParsed?.inputDevice && nativeParsed.inputDevice !== 'default') {
              targetDeviceId = nativeParsed.inputDevice;
            }
          }
        }
      } catch {}
    }

    // 2. Enumera dispositivos para mapear ID, nomes e encontrar a melhor interface
    let resolvedDeviceId = targetDeviceId;
    let audioInputs: MediaDeviceInfo[] = [];

    if (navigator.mediaDevices.enumerateDevices) {
      try {
        let devs = await navigator.mediaDevices.enumerateDevices();
        audioInputs = devs.filter((d) => d.kind === 'audioinput');

        // Se os nomes das interfaces estiverem ocultos pelo navegador, faz probe rápido
        if (audioInputs.some((d) => !d.label)) {
          try {
            const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
            probe.getTracks().forEach((t) => t.stop());
            devs = await navigator.mediaDevices.enumerateDevices();
            audioInputs = devs.filter((d) => d.kind === 'audioinput');
          } catch {}
        }

        if (targetDeviceId) {
          const matched = matchAudioDevice(targetDeviceId, audioInputs);
          if (matched && matched.deviceId) {
            resolvedDeviceId = matched.deviceId;
          } else {
            // ID salvo expirou ou interface mudou de porta: seleciona a melhor interface física disponível
            const best = findBestAudioInputDevice(audioInputs);
            if (best && best.deviceId) {
              resolvedDeviceId = best.deviceId;
              targetDeviceId = undefined;
            }
          }
        } else {
          // Se nenhum dispositivo específico foi requisitado, busca automaticamente a interface
          // física de áudio (ex: BEHRINGER UMC404HD 192k) em vez de deixar o Windows escolher o Kinect
          const best = findBestAudioInputDevice(audioInputs);
          if (best && best.deviceId) {
            resolvedDeviceId = best.deviceId;
            console.info('[AudioEngine] Interface física prioritária selecionada automaticamente:', best.label);
          }
        }
      } catch {}
    }

    // Se já houver um stream ativo e saudável da interface física, reutiliza apenas se for exatamente o mesmo dispositivo
    if (this.cachedInputStream && this.cachedInputStream.active) {
      const liveTracks = this.cachedInputStream.getAudioTracks().filter((t) => t.readyState === 'live');
      if (liveTracks.length > 0) {
        const tr = liveTracks[0];
        const isSameDevice = resolvedDeviceId
          ? (this.cachedInputStreamDeviceId === resolvedDeviceId || tr.getSettings?.()?.deviceId === resolvedDeviceId)
          : true;
        if (isSameDevice) {
          const chCount = tr.getSettings?.()?.channelCount || 2;
          console.info(`[AudioEngine] Reutilizando stream de hardware ativo: "${tr.label}" (${chCount} canais físicos)`);
          return this.cachedInputStream;
        } else {
          console.info(`[AudioEngine] Alternando entrada física de "${tr.label}" para dispositivo selecionado: "${resolvedDeviceId}"`);
          this.clearCachedInputStream();
        }
      }
    }

    let stream: MediaStream | null = null;
    let lastError: any = null;

    const pureHardwareConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    if (resolvedDeviceId) {
      if (!bypassRaw) {
        // Tentativa 1: deviceId exato com sampleRate alinhado ao AudioContext e sem filtros WebRTC
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: { exact: resolvedDeviceId },
              sampleRate: { ideal: ctx.sampleRate },
              ...pureHardwareConstraints,
            },
          });
        } catch (err1) {
          lastError = err1;
        }
      }
      if (!stream) {
        // Tentativa 2: deviceId exato sem trava de sampleRate, mantendo áudio puro sem filtros WebRTC
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: { exact: resolvedDeviceId },
              sampleRate: { ideal: ctx.sampleRate },
              ...pureHardwareConstraints,
            },
          });
        } catch (err2) {
          lastError = err2;
          // Tentativa 3: deviceId flexível mantendo filtros WebRTC desativados
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                deviceId: resolvedDeviceId,
                ...pureHardwareConstraints,
              },
            });
          } catch (err3) {
            lastError = err3;
            console.warn('[AudioEngine] Falha ao abrir interface selecionada:', resolvedDeviceId, err3);
          }
        }
      }
    }

    // Se nenhum dispositivo específico foi selecionado (ou se todas as tentativas falharam)
    if (!stream) {
      if (resolvedDeviceId && targetDeviceId) {
        console.warn('[AudioEngine] O hardware de áudio selecionado (' + resolvedDeviceId + ') não pôde ser aberto:', lastError);
        // Não substitui silenciosamente pelo Kinect se o usuário escolheu uma interface específica
        throw lastError || new Error('Não foi possível conectar à interface de áudio selecionada. Verifique se outro aplicativo está utilizando-a exclusivamente.');
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...pureHardwareConstraints,
            channelCount: { ideal: 4, min: 1 },
          },
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (errFallback) {
          lastError = errFallback;
        }
      }
    }

    if (!stream) {
      throw lastError || new Error('Não foi possível inicializar o dispositivo de entrada de áudio.');
    }

    const firstTrack = stream.getAudioTracks()[0];
    const settings = firstTrack?.getSettings?.();
    console.info(
      `[AudioEngine] Stream obtido com sucesso: "${firstTrack?.label}" — Canais físicos: ${settings?.channelCount ?? 'desconhecido'} — SampleRate: ${settings?.sampleRate ?? 'desconhecido'}Hz`
    );

    // Salva em cache para reuso entre monitoramento de tracks e gravação simultânea
    this.cachedInputStream = stream;
    this.cachedInputStreamDeviceId = resolvedDeviceId || 'default';
    firstTrack?.addEventListener('ended', () => {
      if (this.cachedInputStream === stream) {
        this.cachedInputStream = null;
        this.cachedInputStreamDeviceId = null;
      }
    });

    return stream;
  }

  public async startRecording(
    inputDeviceId?: string,
    targetTrackId?: string,
    isInstrumentTrack?: boolean,
    inputChannel?: number
  ): Promise<{ isVirtual: boolean; error?: string; channelCount?: number }> {
    const ctx = await this.ensureAudioReady();
    if (!ctx) {
      throw new Error('AudioContext indisponível para gravação.');
    }

    try {
      await this.ensureRecordingWorklet(ctx);
    } catch (error) {
      throw new Error(
        error instanceof Error
          ? `AudioWorklet não pôde ser inicializado: ${error.message}`
          : 'AudioWorklet não pôde ser inicializado neste navegador.'
      );
    }

    let stream: MediaStream | null = null;
    let streamToRecord: MediaStream | null = null;
    let hardwareFeedNode: AudioNode | null = null;
    let isVirtual = false;
    let capturedError: string | undefined;
    let hardwareChannelCount = 2;

    this.liveRecordingPeaks = [];
    if (this.liveRecordingTimer) {
      clearInterval(this.liveRecordingTimer);
      this.liveRecordingTimer = null;
    }

    if (isInstrumentTrack) {
      // ── GRAVAÇÃO ISOLADA DE INSTRUMENTO VIRTUAL ──
      // Nunca abre o microfone físico para evitar capturar os alto-falantes e as outras pistas já gravadas.
      // Grava diretamente as vozes sintetizadas acionadas via MIDI/teclado.
      this.isInstrumentRecording = true;
      this.instrumentRecordingTrackId = targetTrackId || null;

      const bus = ctx.createGain();
      bus.gain.value = 1.0;
      this.instrumentRecordingBus = bus;

      // Conecta o bus do instrumento diretamente ao Analyser da gravação ao vivo
      this.recordingAnalyser = ctx.createAnalyser();
      this.recordingAnalyser.fftSize = 512;
      this.recordingAnalyser.smoothingTimeConstant = 0.2;
      bus.connect(this.recordingAnalyser);

      // Conecta o inputNode da trilha ao bus de gravação
      if (targetTrackId) {
        const inputNode = this.getTrackInputNode(targetTrackId);
        if (inputNode) {
          try {
            inputNode.connect(bus);
            this.connectedTrackInputNode = inputNode;
          } catch (e) {
            console.warn('[AudioEngine] Could not connect track inputNode to recording bus:', e);
          }
        }
      }
    } else {
      // ── GRAVAÇÃO DE INTERFACE FÍSICA DE ÁUDIO (Multicanal / Estéreo / Mono) ──
      this.isInstrumentRecording = false;
      this.instrumentRecordingTrackId = null;

      if (inputDeviceId !== 'virtual' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const hw = await this.getHardwareInputNode(inputDeviceId, inputChannel);
          stream = hw.stream;
          hardwareChannelCount = hw.channelCount;
          hardwareFeedNode = hw.node;

          this.recordingAnalyser = ctx.createAnalyser();
          this.recordingAnalyser.fftSize = 512;
          this.recordingAnalyser.smoothingTimeConstant = 0.25;
          hw.node.connect(this.recordingAnalyser);
        } catch (e: any) {
          capturedError = e?.message || 'Interface de áudio não acessível';
          console.warn('[AudioEngine] Falha ao capturar stream da interface física:', e);
        }
      }

      // Fallback virtual apenas se o hardware físico for inexistente ou rejeitado pelo SO
      if (!stream || !hardwareFeedNode) {
        isVirtual = true;
        const dest = ctx.createMediaStreamDestination();
        this.virtualStreamDestination = dest;

        const osc = ctx.createOscillator();
        const mainGain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(329.63, ctx.currentTime);
        mainGain.gain.setValueAtTime(0.08, ctx.currentTime);

        osc.connect(mainGain);
        mainGain.connect(dest);
        osc.start();

        this.virtualSourceNode = osc;
        stream = dest.stream;

        this.recordingSourceNode = ctx.createMediaStreamSource(stream);
        this.recordingAnalyser = ctx.createAnalyser();
        this.recordingAnalyser.fftSize = 512;
        this.recordingSourceNode.connect(this.recordingAnalyser);
        hardwareFeedNode = this.recordingSourceNode;
      }
    }

    const activeRecordingTrackId = targetTrackId || 'rec_stem';
    this.recordingInputStream = isInstrumentTrack ? null : stream;
    const captureSource: AudioNode | null = isInstrumentTrack
      ? this.instrumentRecordingBus
      : hardwareFeedNode;
    if (!captureSource) throw new Error('Não foi possível conectar a entrada ao gravador AudioWorklet.');

    const worklet = new AudioWorkletNode(ctx, 'sonority-recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
      processorOptions: { chunkSeconds: 3 },
    });
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0.00001;
    captureSource.connect(worklet);
    worklet.connect(silentGain);
    silentGain.connect(ctx.destination);

    this.recordingWorklet = worklet;
    this.recordingWorkletSource = captureSource;
    this.recordingSilentGain = silentGain;
    this.recordedAudioChunks = [];
    this.recordingSampleRate = ctx.sampleRate;
    this.recordingChunkSequence = 0;
    worklet.port.onmessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type === 'peak') {
        const peak = Math.min(1, Number(data.value) || 0);
        this.liveRecordingPeaks.push(peak);
        this.setTrackLivePeak(activeRecordingTrackId, peak);
        this.onRecordingPeakCallback?.(this.liveRecordingPeaks, peak);
      } else if (data?.type === 'chunk') {
        const left = data.left as Float32Array;
        const right = data.right as Float32Array;
        this.recordedAudioChunks.push({ left, right });
        this.recordingChunkSequence++;
        const chunkBuffer = ctx.createBuffer(2, left.length, data.sampleRate || ctx.sampleRate);
        chunkBuffer.getChannelData(0).set(left);
        chunkBuffer.getChannelData(1).set(right);
        if (isSupabaseConfigured) {
          const chunkName = `stem_${activeRecordingTrackId}_${Date.now()}_part${this.recordingChunkSequence}.wav`;
          uploadAudioToStorage(this.audioBufferToWavBlob(chunkBuffer), chunkName).catch((err) => {
            console.warn('[AudioEngine] Falha não-bloqueante no upload do chunk de áudio:', err);
          });
        }
      } else if (data?.type === 'flushed') {
        this.resolveRecordingFlush?.();
        this.resolveRecordingFlush = null;
      }
    };

    this.isRecording = true;

    return { isVirtual, error: capturedError, channelCount: hardwareChannelCount };
  }

  public async stopRecording(): Promise<{ blob: Blob; buffer: AudioBuffer; wasInstrument: boolean }> {
    const worklet = this.recordingWorklet;
    if (!worklet) throw new Error('AudioWorklet não foi inicializado.');
    if (this.liveRecordingTimer) {
      clearInterval(this.liveRecordingTimer);
      this.liveRecordingTimer = null;
    }

    const wasInstrument = this.isInstrumentRecording;
    const ctx = this.getContext();
    const cleanupRecordingGraph = () => {
      if (this.recordingWorkletSource && worklet) {
        try {
          if (this.recordingWorkletSource === this.instrumentRecordingBus) {
            this.recordingWorkletSource.disconnect(worklet);
          } else {
            this.recordingWorkletSource.disconnect();
          }
        } catch {}
      }
      try { worklet.port.close(); } catch {}
      try { worklet.disconnect(); } catch {}
      try { this.recordingSilentGain?.disconnect(); } catch {}
      this.recordingWorklet = null;
      this.recordingWorkletSource = null;
      this.recordingSilentGain = null;
      if (this.recordingInputStream && this.recordingInputStream !== this.cachedInputStream) {
        try {
          this.recordingInputStream.getTracks().forEach((track) => track.stop());
        } catch {}
      }
      this.recordingInputStream = null;
      if (this.recordingSourceNode) {
        try { this.recordingSourceNode.disconnect(); } catch {}
        this.recordingSourceNode = null;
      }
      if (this.recordingSplitterNode) {
        try { this.recordingSplitterNode.disconnect(); } catch {}
        this.recordingSplitterNode = null;
      }
      if (this.recordingChannelMerger) {
        try { this.recordingChannelMerger.disconnect(); } catch {}
        this.recordingChannelMerger = null;
      }
      if (this.recordingDestinationNode) {
        try {
          this.recordingDestinationNode.stream.getTracks().forEach((track) => track.stop());
          this.recordingDestinationNode.disconnect();
        } catch {}
        this.recordingDestinationNode = null;
      }
      this.recordingAnalyser = null;
      if (this.instrumentRecordingTrackId && this.instrumentRecordingBus) {
        const medusaPin = this.getTrackMedusaPin(this.instrumentRecordingTrackId);
        if (medusaPin) {
          try { medusaPin.disconnect(this.instrumentRecordingBus); } catch {}
        }
      }
      if (this.connectedTrackInputNode && this.instrumentRecordingBus) {
        try { this.connectedTrackInputNode.disconnect(this.instrumentRecordingBus); } catch {}
        this.connectedTrackInputNode = null;
      }
      if (this.instrumentRecordingBus) {
        try { this.instrumentRecordingBus.disconnect(); } catch {}
        this.instrumentRecordingBus = null;
      }
      this.isInstrumentRecording = false;
      this.instrumentRecordingTrackId = null;
      if (this.virtualSourceNode) {
        try {
          (this.virtualSourceNode as any).stop?.();
          this.virtualSourceNode.disconnect();
        } catch {}
        this.virtualSourceNode = null;
      }
      if (this.virtualLfoNode) {
        try {
          (this.virtualLfoNode as any).stop?.();
          this.virtualLfoNode.disconnect();
        } catch {}
        this.virtualLfoNode = null;
      }
      this.virtualStreamDestination = null;
      this.isRecording = false;
      this.resolveRecordingFlush = null;
    };

    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Timeout ao finalizar o buffer de gravação.')), 2000);
        this.resolveRecordingFlush = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        worklet.port.postMessage({ type: 'flush' });
      });

      const frameCount = this.recordedAudioChunks.reduce((total, chunk) => total + chunk.left.length, 0);
      if (frameCount === 0) throw new Error('A gravação não capturou áudio.');
      const buffer = ctx.createBuffer(2, frameCount, this.recordingSampleRate);
      const leftData = buffer.getChannelData(0);
      const rightData = buffer.getChannelData(1);
      let offset = 0;
      this.recordedAudioChunks.forEach((chunk) => {
        leftData.set(chunk.left, offset);
        rightData.set(chunk.right, offset);
        offset += chunk.left.length;
      });
      const blob = this.audioBufferToWavBlob(buffer);
      this.recordedAudioChunks = [];

      let finalBuffer = buffer;
      if (!wasInstrument && buffer.duration > 0.15) {
        const trimSamples = Math.floor(0.045 * buffer.sampleRate);
        if (trimSamples < buffer.length - 1000) {
          const trimmed = ctx.createBuffer(buffer.numberOfChannels, buffer.length - trimSamples, buffer.sampleRate);
          for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            trimmed.getChannelData(channel).set(buffer.getChannelData(channel).subarray(trimSamples));
          }
          finalBuffer = trimmed;
        }
      }

      cleanupRecordingGraph();
      return { blob, buffer: finalBuffer, wasInstrument };
    } catch (error) {
      this.recordedAudioChunks = [];
      cleanupRecordingGraph();
      throw error;
    }
  }

  public getRecordingAnalyser(): AnalyserNode | null {
    return this.recordingAnalyser;
  }

  // Mapa de analisadores de monitoramento de entrada em tempo real para faixas armadas
  private trackInputAnalysers: Map<string, AnalyserNode> = new Map();
  private trackLivePeaks: Map<string, number> = new Map();

  public setTrackInputMonitor(trackId: string, analyser: AnalyserNode | null) {
    if (analyser) {
      this.trackInputAnalysers.set(trackId, analyser);
    } else {
      this.trackInputAnalysers.delete(trackId);
    }
  }

  public getTrackInputAnalyser(trackId: string): AnalyserNode | null {
    return this.trackInputAnalysers.get(trackId) ?? null;
  }

  public setTrackLivePeak(trackId: string, peak: number) {
    if (peak > 0) {
      this.trackLivePeaks.set(trackId, peak);
    } else {
      this.trackLivePeaks.delete(trackId);
    }
  }

  public getTrackLivePeak(trackId: string): number {
    return this.trackLivePeaks.get(trackId) ?? 0;
  }

  public getLiveRecordingPeaks(): number[] {
    return this.liveRecordingPeaks;
  }

  public setRecordingPeakListener(callback: ((peaks: number[], currentLevel: number) => void) | null) {
    this.onRecordingPeakCallback = callback;
  }

  // --- Audio File Decoding & Waveform Peak Extraction ---
  public async decodeAudioFile(file: File): Promise<{ buffer: AudioBuffer; peaks: number[] }> {
    const ctx = this.getContext();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    const peaks = this.extractPeaks(buffer, 400); // 400 sample points for crisp waveform
    return { buffer, peaks };
  }

  public extractPeaks(buffer: AudioBuffer, numPoints: number = 400): number[] {
    const rawData = buffer.getChannelData(0);
    const step = Math.floor(rawData.length / numPoints);
    const peaks: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      let min = 1.0;
      let max = -1.0;
      const start = i * step;
      for (let j = 0; j < step; j++) {
        const datum = rawData[start + j];
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      peaks.push(Math.max(Math.abs(min), Math.abs(max)));
    }

    return peaks;
  }

  // --- Offline Rendering for AI Analysis and Export ---
  public async renderProjectOffline(
    tracks: AudioTrack[], 
    durationSeconds: number = 60,
    onProgress?: (ratio: number) => void,
    masterPlugins?: TrackPlugins
  ): Promise<AudioBuffer> {
    const sampleRate = 44100;
    const lengthInSamples = Math.ceil(durationSeconds * sampleRate);
    const offlineCtx = new OfflineAudioContext(2, lengthInSamples, sampleRate);

    const anySoloed = tracks.some((t) => t.isSoloed);

    // Master Bus offline chain (EQ + Glue Compressor + Limiter)
    const masterOut = offlineCtx.createGain();
    masterOut.gain.value = this.masterVolume ?? 1.0;

    if (masterPlugins) {
      const mEqLow = offlineCtx.createBiquadFilter();
      mEqLow.type = 'lowshelf';
      mEqLow.frequency.value = masterPlugins.eq?.lowFreq ?? 80;
      mEqLow.gain.value = masterPlugins.eq?.enabled ? (masterPlugins.eq.lowGain ?? 0) : 0;

      const mEqMid = offlineCtx.createBiquadFilter();
      mEqMid.type = 'peaking';
      mEqMid.frequency.value = masterPlugins.eq?.midFreq ?? 1000;
      mEqMid.Q.value = masterPlugins.eq?.midQ ?? 1;
      mEqMid.gain.value = masterPlugins.eq?.enabled ? (masterPlugins.eq.midGain ?? 0) : 0;

      const mEqHigh = offlineCtx.createBiquadFilter();
      mEqHigh.type = 'highshelf';
      mEqHigh.frequency.value = masterPlugins.eq?.highFreq ?? 10000;
      mEqHigh.gain.value = masterPlugins.eq?.enabled ? (masterPlugins.eq.highGain ?? 0) : 0;

      const mComp = offlineCtx.createDynamicsCompressor();
      if (masterPlugins.compressor?.enabled) {
        mComp.threshold.value = masterPlugins.compressor.threshold ?? -24;
        mComp.ratio.value = masterPlugins.compressor.ratio ?? 4;
        mComp.attack.value = masterPlugins.compressor.attack ?? 0.003;
        mComp.release.value = masterPlugins.compressor.release ?? 0.25;
      } else {
        mComp.threshold.value = 0;
        mComp.ratio.value = 1;
      }

      const mLimiter = offlineCtx.createDynamicsCompressor();
      if (masterPlugins.limiter?.enabled) {
        mLimiter.threshold.value = masterPlugins.limiter.ceiling ?? -0.3;
        mLimiter.ratio.value = 20;
        mLimiter.attack.value = 0.001;
        mLimiter.release.value = masterPlugins.limiter.release ?? 0.05;
        mLimiter.knee.value = 0;
      } else {
        mLimiter.threshold.value = 0;
        mLimiter.ratio.value = 1;
      }

      masterOut.connect(mEqLow);
      mEqLow.connect(mEqMid);
      mEqMid.connect(mEqHigh);
      mEqHigh.connect(mComp);
      mComp.connect(mLimiter);
      mLimiter.connect(offlineCtx.destination);
    } else {
      masterOut.connect(offlineCtx.destination);
    }

    // Build all track graphs first so FX Bus sends can link to target input nodes
    const offlineNodesMap = new Map<string, { inputNode: GainNode; trackGain: GainNode }>();

    tracks.forEach(track => {
      const audible = anySoloed ? Boolean(track.isSoloed) : !track.isMuted;
      if (!audible && track.trackRole !== 'fx-bus') return;

      const inputNode = offlineCtx.createGain();
      const trackGain = offlineCtx.createGain();
      trackGain.gain.value = audible ? (track.volume ?? 1) : 0;

      const panner = offlineCtx.createStereoPanner();
      panner.pan.value = track.pan ?? 0;

      // EQ
      const eq = track.plugins?.eq;
      const eqLow = offlineCtx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = eq?.lowFreq ?? 100;
      eqLow.gain.value = eq?.enabled ? (eq.lowGain ?? 0) : 0;

      const eqMid = offlineCtx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = eq?.midFreq ?? 1000;
      eqMid.gain.value = eq?.enabled ? (eq.midGain ?? 0) : 0;
      eqMid.Q.value = eq?.midQ ?? 1;

      const eqHigh = offlineCtx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = eq?.highFreq ?? 8000;
      eqHigh.gain.value = eq?.enabled ? (eq.highGain ?? 0) : 0;

      // Compressor
      const compCfg = track.plugins?.compressor;
      const comp = offlineCtx.createDynamicsCompressor();
      if (compCfg?.enabled) {
        comp.threshold.value = compCfg.threshold ?? -20;
        comp.ratio.value = compCfg.ratio ?? 3;
        comp.attack.value = compCfg.attack ?? 0.02;
        comp.release.value = compCfg.release ?? 0.25;
      } else {
        comp.threshold.value = 0;
        comp.ratio.value = 1;
      }

      const mixBus = offlineCtx.createGain();
      const dryGain = offlineCtx.createGain();
      dryGain.gain.value = 1;

      inputNode.connect(eqLow);
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(comp);
      comp.connect(dryGain);
      dryGain.connect(mixBus);

      // Delay / Reverb
      const dr = track.plugins?.delayReverb;
      if (dr?.enabled) {
        const dNode = offlineCtx.createDelay(2.0);
        dNode.delayTime.value = dr.delayTime ?? 0.3;
        const dFb = offlineCtx.createGain();
        dFb.gain.value = Math.min(0.45, Math.max(0, dr.feedback ?? 0.25));
        const dMix = offlineCtx.createGain();
        dMix.gain.value = dr.mix ?? 0.2;
        comp.connect(dNode);
        dNode.connect(dFb);
        dFb.connect(dNode);
        dNode.connect(dMix);
        dMix.connect(mixBus);
      }

      // Advanced Delay
      const adv = track.plugins?.delay;
      if (adv?.enabled) {
        const aNode = offlineCtx.createDelay(2.0);
        aNode.delayTime.value = (adv.delayMs ?? 250) / 1000;
        const aFilter = offlineCtx.createBiquadFilter();
        aFilter.type = 'lowpass';
        aFilter.frequency.value = adv.cutoff ?? 4000;
        const aFb = offlineCtx.createGain();
        aFb.gain.value = Math.min(0.45, Math.max(0, adv.feedback ?? 0.3));
        const aWet = offlineCtx.createGain();
        aWet.gain.value = adv.mix ?? 0.2;
        comp.connect(aNode);
        aNode.connect(aFilter);
        aFilter.connect(aFb);
        aFb.connect(aNode);
        aFilter.connect(aWet);
        aWet.connect(mixBus);
      }

      // Distortion
      const dist = track.plugins?.distortion;
      if (dist?.enabled) {
        const ws = offlineCtx.createWaveShaper();
        ws.curve = this.makeDistortionCurve(dist.drive ?? 20, dist.mode ?? 'soft');
        const tFilter = offlineCtx.createBiquadFilter();
        tFilter.type = 'lowpass';
        tFilter.frequency.value = dist.tone ?? 3000;
        const wGain = offlineCtx.createGain();
        wGain.gain.value = 0.6;
        comp.connect(ws);
        ws.connect(tFilter);
        tFilter.connect(wGain);
        wGain.connect(mixBus);
      }

      mixBus.connect(panner);
      panner.connect(trackGain);
      trackGain.connect(masterOut);
      offlineNodesMap.set(track.id, { inputNode, trackGain });

      // Schedule clips with Fade In / Fade Out / PlaybackRate / Detune
      track.clips.forEach(clip => {
        if (!clip.audioBuffer) return;
        const source = offlineCtx.createBufferSource();
        source.buffer = clip.audioBuffer;
        if (typeof clip.playbackRate === 'number' && clip.playbackRate > 0) {
          source.playbackRate.value = clip.playbackRate;
        }
        if (typeof clip.detune === 'number') {
          source.detune.value = clip.detune;
        }
        const clipGain = offlineCtx.createGain();
        clipGain.gain.setValueAtTime(1.0, Math.max(0, clip.startTime));
        if (clip.fadeIn && clip.fadeIn > 0) {
          const fi = Math.min(clip.fadeIn, clip.duration * 0.9);
          clipGain.gain.setValueAtTime(0.0001, clip.startTime);
          clipGain.gain.linearRampToValueAtTime(1.0, clip.startTime + fi);
        }
        if (clip.fadeOut && clip.fadeOut > 0) {
          const fo = Math.min(clip.fadeOut, clip.duration * 0.9);
          const foStart = Math.max(clip.startTime, clip.startTime + clip.duration - fo);
          clipGain.gain.setValueAtTime(1.0, foStart);
          clipGain.gain.linearRampToValueAtTime(0.0001, clip.startTime + clip.duration);
        }
        source.connect(clipGain);
        clipGain.connect(inputNode);
        source.start(clip.startTime, clip.offset, clip.duration);
      });
    });

    // Connect FX Bus auxiliary sends
    tracks.forEach((srcTrack) => {
      if (srcTrack.trackRole === 'fx-bus' || !srcTrack.fxSends) return;
      const srcNodes = offlineNodesMap.get(srcTrack.id);
      if (!srcNodes) return;
      srcTrack.fxSends.forEach((send) => {
        if (send.amount <= 0) return;
        const targetNodes = offlineNodesMap.get(send.targetTrackId);
        if (!targetNodes) return;
        const sendGain = offlineCtx.createGain();
        sendGain.gain.value = Math.max(0, Math.min(1.5, send.amount));
        srcNodes.trackGain.connect(sendGain);
        sendGain.connect(targetNodes.inputNode);
      });
    });

    if (onProgress) {
      let progress = 0;
      const interval = setInterval(() => {
        progress += 0.15;
        if (progress > 0.95) progress = 0.95;
        onProgress(progress);
      }, 100);

      const renderedBuffer = await offlineCtx.startRendering();
      clearInterval(interval);
      onProgress(1.0);
      return renderedBuffer;
    }

    return await offlineCtx.startRendering();
  }

  // --- Convert AudioBuffer to WAV File Blob ---
  public audioBufferToWavBlob(buffer: AudioBuffer): Blob {
    const numOfChan = buffer.numberOfChannels;
    const length = buffer.length * numOfChan * 2 + 44;
    const outBuffer = new ArrayBuffer(length);
    const view = new DataView(outBuffer);
    const channels: Float32Array[] = [];
    let sampleRate = buffer.sampleRate;
    let offset = 0;
    let pos = 0;

    function setUint16(data: number) {
      view.setUint16(pos, data, true);
      pos += 2;
    }
    function setUint32(data: number) {
      view.setUint32(pos, data, true);
      pos += 4;
    }

    // write WAVE header
    setUint32(0x46464952); // "RIFF"
    setUint32(length - 8); // file length - 8
    setUint32(0x45564157); // "WAVE"
    setUint32(0x20746d66); // "fmt " chunk
    setUint32(16); // length = 16
    setUint16(1); // PCM (uncompressed)
    setUint16(numOfChan);
    setUint32(sampleRate);
    setUint32(sampleRate * 2 * numOfChan); // avg. bytes/sec
    setUint16(numOfChan * 2); // block-align
    setUint16(16); // 16-bit
    setUint32(0x61746164); // "data" - chunk
    setUint32(length - pos - 4); // chunk length

    for (let i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }

    while (pos < length) {
      for (let i = 0; i < numOfChan; i++) {
        let sample = Math.max(-1, Math.min(1, channels[i][offset]));
        sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
        view.setInt16(pos, sample, true);
        pos += 2;
      }
      offset++;
    }

    return new Blob([outBuffer], { type: 'audio/wav' });
  }

  // --- Spectral Feature Extraction for AI Mix Assistant (Real 3-Band Crossover) ---
  public extractAudioFeatures(buffer: AudioBuffer): {
    rmsDb: number;
    peakDb: number;
    spectralBalance: { low: number; mid: number; high: number };
  } {
    const data = buffer.getChannelData(0);
    const fs = buffer.sampleRate || 48000;
    let sumSquares = 0;
    let peak = 0;

    // 1st-order crossover estimators: Low <= 250 Hz, Mid 250..4000 Hz, High >= 4000 Hz
    const alphaLow = 1 - Math.exp((-2 * Math.PI * 250) / fs);
    const alphaHigh = 1 - Math.exp((-2 * Math.PI * 4000) / fs);
    let lpLow = 0;
    let lpMid = 0;
    let sumLow = 0;
    let sumMid = 0;
    let sumHigh = 0;

    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      const absX = Math.abs(x);
      sumSquares += x * x;
      if (absX > peak) peak = absX;

      lpLow += alphaLow * (x - lpLow);
      lpMid += alphaHigh * (x - lpMid);
      const midBand = lpMid - lpLow;
      const highBand = x - lpMid;

      sumLow += lpLow * lpLow;
      sumMid += midBand * midBand;
      sumHigh += highBand * highBand;
    }

    const len = Math.max(1, data.length);
    const rms = Math.sqrt(sumSquares / len);
    const rmsDb = Math.max(-100, Math.round(20 * Math.log10(rms || 0.0001)));
    const peakDb = Math.max(-100, Math.round(20 * Math.log10(peak || 0.0001)));

    const lowDb = Math.max(-100, Math.round(20 * Math.log10(Math.sqrt(sumLow / len) || 0.0001)));
    const midDb = Math.max(-100, Math.round(20 * Math.log10(Math.sqrt(sumMid / len) || 0.0001)));
    const highDb = Math.max(-100, Math.round(20 * Math.log10(Math.sqrt(sumHigh / len) || 0.0001)));

    return {
      rmsDb,
      peakDb,
      spectralBalance: { low: lowDb, mid: midDb, high: highDb },
    };
  }

  // --- Native Harmony AI MIDI & Telemetry Control ---
  public sendHarmonyMidiNoteOn(targetTrackId: string, note: number, _velocity: number = 100): void {
    const nodes = this.trackNodesMap.get(targetTrackId);
    if (nodes?.harmonyNode) {
      nodes.harmonyNode.port.postMessage({ type: 'noteOn', note });
    }
  }

  public sendHarmonyMidiNoteOff(targetTrackId: string, note: number): void {
    const nodes = this.trackNodesMap.get(targetTrackId);
    if (nodes?.harmonyNode) {
      nodes.harmonyNode.port.postMessage({ type: 'noteOff', note });
    }
  }

  public allMidiNotesOff(targetTrackId?: string): void {
    if (targetTrackId) {
      const nodes = this.trackNodesMap.get(targetTrackId);
      if (nodes?.harmonyNode) {
        nodes.harmonyNode.port.postMessage({ type: 'allNotesOff' });
      }
      return;
    }
    this.trackNodesMap.forEach((nodes) => {
      if (nodes.harmonyNode) {
        nodes.harmonyNode.port.postMessage({ type: 'allNotesOff' });
      }
    });
  }

  public setPitchBend(targetTrackId: string, bendValue: number): void {
    const nodes = this.trackNodesMap.get(targetTrackId);
    if (nodes?.harmonyNode) {
      nodes.harmonyNode.port.postMessage({ type: 'pitchBend', value: Math.max(-1, Math.min(1, bendValue)) });
    }
  }

  public triggerHarmonyAutoKey(targetTrackId: string): void {
    const nodes = this.trackNodesMap.get(targetTrackId);
    if (nodes?.harmonyNode) {
      nodes.harmonyNode.port.postMessage({ type: 'triggerAutoKey' });
    }
  }

  public getHarmonyTelemetry(trackId: string): HarmonyTelemetry | null {
    return this.harmonyTelemetryMap.get(trackId) || null;
  }

  public onHarmonyTelemetry(trackId: string, cb: (t: HarmonyTelemetry) => void): () => void {
    let set = this.harmonyTelemetryListeners.get(trackId);
    if (!set) {
      set = new Set();
      this.harmonyTelemetryListeners.set(trackId, set);
    }
    set.add(cb);
    return () => {
      set?.delete(cb);
    };
  }

  public panic(): void {
    try { this.stop(); } catch {}
    try { this.stopSources(); } catch {}
    try { this.stopMetronome(); } catch {}
    try { this.allMidiNotesOff(); } catch {}
  }
}

// Singleton audio engine instance
export const audioEngine = new AudioEngine();
if (typeof window !== 'undefined') {
  (window as any).audioEngine = audioEngine;
}

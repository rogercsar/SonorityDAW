export interface AudioTrack {
  id: string;
  name: string;
  color: string;
  volume: number; // 0 to 1.5 (default 1.0 = 0dB)
  pan: number; // -1.0 (Left) to 1.0 (Right)
  isMuted: boolean;
  isSoloed: boolean;
  isArmed: boolean; // For recording
  isMonitoring?: boolean; // Monitoramento de entrada ao vivo (retorno nos fones)
  musicalKey?: string; // Tonalidade definida para a faixa
  musicalScale?: 'major' | 'minor' | 'chromatic' | 'pentatonic';
  bpm?: number; // Andamento usado pelas recomendações da faixa; clips continuam no relógio do projeto
  inputDeviceId?: string; // ID da interface de áudio ou microfone
  inputChannel?: number; // Canal físico da interface (0=Input 1, 1=Input 2, 2=Input 3, 3=Input 4)
  midiInputDeviceId?: string; // ID do dispositivo MIDI para controle de harmonias (Modo MIDI)
  groupId?: string; // ID do grupo/pasta (ex: 'group-song-1', 'group-drums')
  groupName?: string; // Nome legível do grupo
  groupColor?: string; // Cor do grupo
  clips: AudioClip[];
  takes?: AudioClip[][]; // Histórico de gravações passadas (Take Lanes)
  icon?: string; // Ícone personalizado da faixa (ex: 'drums.png' ou 'guitar.png')
  trackRole?: 'audio' | 'fx-bus' | 'instrument'; // 'fx-bus' = Canal de Efeitos; 'instrument' = Instrumento Virtual (VSTi / SF2)
  fxSends?: { targetTrackId: string; amount: number }[]; // Envios deste canal para Canais de Efeitos
  instrumentPlugin?: TrackInstrumentPlugin; // Instrumento virtual (VST2 / SoundFont .sf2) carregado no canal
  vstFxPlugin?: TrackInstrumentPlugin; // Efeito VST2/VST3 inserido no canal de entrada de áudio (ex: AmpliTube 4)
  vstFxChain?: TrackInstrumentPlugin[]; // Cadeia com múltiplos efeitos VST2/VST3 em série
  plugins: TrackPlugins;
}

export interface TrackInstrumentPlugin {
  id: string;
  name: string;
  filePath: string;
  format: 'vst2' | 'vst3' | 'soundfont' | string;
  enabled: boolean;
  parameters?: Record<number, number>;
  stateBase64?: string;
}

export interface MidiNoteEvent {
  id: string;
  note: number;
  velocity: number;
  startTime: number; // relative to clip start in seconds
  duration: number;
  channel?: number;
}

export interface AudioClip {
  id: string;
  trackId: string;
  name: string;
  startTime: number; // in seconds on timeline
  duration: number; // in seconds
  offset: number; // start offset within audio buffer
  audioBuffer?: AudioBuffer;
  audioUrl?: string;
  peaks?: number[]; // pre-calculated waveform peaks
  fadeIn?: number; // Fade In duration in seconds
  fadeOut?: number; // Fade Out duration in seconds
  playbackRate?: number; // Taxa de reprodução (0.5 a 2.0, padrão 1.0)
  detune?: number; // Afinação em cents (-1200 a +1200, padrão 0)
  isMidi?: boolean;
  midiNotes?: MidiNoteEvent[];
}

export interface TrackPlugins {
  eq: {
    enabled: boolean;
    lowGain: number; // -24 to +24 dB
    lowFreq: number; // 20 to 500 Hz
    midGain: number; // -24 to +24 dB
    midFreq: number; // 200 to 5000 Hz
    midQ: number; // 0.1 to 10
    highGain: number; // -24 to +24 dB
    highFreq: number; // 2000 to 20000 Hz
  };
  compressor: {
    enabled: boolean;
    threshold: number; // -60 to 0 dB
    ratio: number; // 1 to 20
    attack: number; // 0.001 to 1s
    release: number; // 0.01 to 1s
    knee: number; // 0 to 40 dB
  };
  delayReverb: {
    enabled: boolean;
    delayTime: number; // 0 to 1s
    feedback: number; // 0 to 0.95
    reverbDecay: number; // 0.1 to 5s
    mix: number; // 0 to 1 (dry/wet)
  };
  delay: {
    enabled: boolean;
    delayMs: number;   // 0 to 1000ms
    feedback: number;  // 0 to 0.95
    cutoff: number;    // 200 to 8000 Hz
    mix: number;       // 0 to 1
    syncToBpm: boolean;
  };
  distortion: {
    enabled: boolean;
    drive: number;     // 0 to 400
    tone: number;      // 200 to 8000 Hz
    mode: 'soft' | 'hard' | 'fuzz';
  };
  flanger: {
    enabled: boolean;
    rate: number;      // 0.1 to 10 Hz
    depth: number;     // 0 to 1
    feedback: number;  // 0 to 0.9
    mix: number;       // 0 to 1
  };
  limiter: {
    enabled: boolean;
    ceiling: number;   // -12 to 0 dB
    release: number;   // 0.01 to 1s
  };
  autotune?: {
    enabled: boolean;
    key: string;            // 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'
    scale: 'chromatic' | 'major' | 'minor' | 'pentatonic';
    speed: number;          // 0 to 50 ms (0 = Hard Robot Tune, 25 = Modern Pop, 50 = Natural)
    amount: number;         // 0 to 100 %
    humanize: number;       // 0 to 100 %
    formantCorrection: boolean;
    preset?: string;
  };
  harmonyAI?: HarmonyAIPluginSettings;
  vocalMix?: VocalMixPluginSettings;
}

export type HarmonyScaleType =
  | 'major'
  | 'natural_minor'
  | 'harmonic_minor'
  | 'dorian'
  | 'mixolydian'
  | 'pentatonic_major'
  | 'pentatonic_minor'
  | 'chromatic';

export interface HarmonyVoiceConfig {
  enabled: boolean;
  interval: number; // -24 to +24 semitones (diatonic degree mapped in Scale Mode)
  formant: number;  // -15 to +15 %
  level: number;    // 0 to 100 %
  pan: number;      // -100 to +100 %
  mute: boolean;
  solo: boolean;
}

export interface HarmonyAIPluginSettings {
  enabled: boolean;
  harmonyMode: 'scale' | 'midi';
  autoKey: boolean;
  rootKey: number; // 0 (C) to 11 (B)
  scaleType: HarmonyScaleType;
  leadGainDb: number;     // -60 to +12 dB
  wetOnly: boolean;       // 100% Wet (Aux/Send)
  inputGateDb: number;    // -80 to -24 dB
  backingsGainDb: number; // -24 to +12 dB
  reverbMix: number;      // 0 to 100 %
  proximity: number;      // 0 to 100 % (HPF 100-220Hz + 300Hz boxiness cut)
  depth: number;          // 0 to 100 % (2.5kHz pocket cut + 10-25ms pre-delay)
  silkAir: number;        // 0 to 100 % (11kHz shelf + Tape Saturation + Juno-106 Chorus)
  glue: number;           // 0 to 100 % (Log-dB Glue Compressor + Auto Makeup)
  humanize: number;       // 0 to 100 % (Micro-delay + organic detune)
  activePreset: number;   // -1 = Custom, 0..4 = Studio Presets
  voices: [HarmonyVoiceConfig, HarmonyVoiceConfig, HarmonyVoiceConfig, HarmonyVoiceConfig];
}

export interface VocalMixPluginSettings {
  enabled: boolean;
  proximity: number;    // 0 to 100 % (HPF 100-220Hz + 300Hz boxiness cut)
  depth: number;        // 0 to 100 % (2.5kHz pocket cut + 10-25ms pre-delay)
  silkAir: number;      // 0 to 100 % (11kHz shelf + Asymmetric Tape + Juno-106 BBD Chorus)
  glue: number;         // 0 to 100 % (LA-2A style Log-dB Soft-Knee Compressor)
  deEsserAmount: number;// 0 to 100 % (7kHz BPF sidechain -> 6kHz dynamic shelf)
  inputGateDb: number;  // -80 to -24 dB
  outputLimiter: boolean;
}

export interface TrackGroup {
  id: string;
  name: string;
  color?: string;
  collapsed?: boolean;
}

export interface TimelineMarker {
  id: string;
  name: string;
  time: number; // tempo em segundos na timeline
  color?: string;
}

export type VideoSourceType = 'local' | 'youtube' | 'url';

export interface VideoTrackData {
  id: string;
  name: string;
  sourceType: VideoSourceType;
  url: string;
  youtubeId?: string;
  startTime: number; // Offset na timeline (em segundos)
  duration: number;  // Duração do vídeo (em segundos)
  volume: number;    // Volume do áudio do vídeo (0 a 1)
  isMuted: boolean;  // Se o áudio do vídeo está silenciado
  isVisible: boolean; // Se a janela do monitor de vídeo está aberta
  isLooping?: boolean; // Se o vídeo deve tocar em repetição/loop contínuo
  opacity?: number;  // Opacidade da janela de vídeo
  thumbnailUrl?: string;
}

export interface ProjectLayoutSettings {
  pixelsPerSecond?: number;
  defaultTrackHeight?: number;
  trackHeights?: Record<string, number>;
  trackHeaderWidth?: number;
  collapsedGroups?: Record<string, boolean>;
  mixerHeight?: number;
  isMixerOpen?: boolean;
  isMixerCollapsed?: boolean;
  layoutMode?: 'standard' | 'vertical-console' | 'split-wings' | 'focus' | string;
  masterVolume?: number;
  masterPan?: number;
  isMasterMuted?: boolean;
}

export interface ProjectData {
  id: string;
  userId?: string;
  name: string;
  bpm: number;
  timeSignature: string; // "4/4"
  duration: number; // timeline total duration in seconds
  tracks: AudioTrack[];
  trackGroups?: TrackGroup[];
  markers?: TimelineMarker[]; // Marcadores de seções da timeline (Intro, Refrão, etc.)
  createdAt: string;
  updatedAt: string;
  projectMode?: 'vs' | 'recording'; // NEW: mode tag
  videoTrack?: VideoTrackData; // Trilha de sincronização de vídeo (Legada / Primeira)
  videoTracks?: VideoTrackData[]; // Múltiplas trilhas/canais de vídeo
  masterPlugins?: TrackPlugins; // Cadeia de plugins do Master Bus (EQ, Compressor, Limiter, etc.)
  layoutSettings?: ProjectLayoutSettings; // Dimensões das faixas, zoom, mixer e modo de layout salvos
}

export type VSSubTrackType = 'click' | 'guide' | 'drums' | 'bass' | 'keys' | 'guitar' | 'vocals' | 'other';

export interface VSSubTrack {
  id: string;
  name: string;
  originalFileName: string;
  audioUrl?: string;
  audioBuffer?: AudioBuffer;
  duration?: number;
  peaks?: number[];
  type?: VSSubTrackType;
  color?: string;
  volume?: number;
  pan?: number;
  isMuted?: boolean;
  isSoloed?: boolean;
}

// VS Mode: individual playback file item in a set (Stereo or Multitrack with multiple stems)
export interface VSTrackItem {
  id: string;
  name: string;
  originalFileName?: string;
  isMultitrack?: boolean;
  stems?: VSSubTrack[];
  audioUrl?: string;
  audioBuffer?: AudioBuffer;
  duration?: number; // seconds
  bpm?: number;
  key?: string;
  order: number;
  // Mixagem e controles de reprodução
  volume?: number;   // 0 to 1.5 (default 1.0)
  isMuted?: boolean;
  isSoloed?: boolean;
  peaks?: number[];  // Waveform peaks pré-calculados
}

// VS Mode: a full VS project (Medley / Playback set)
export interface VSProject {
  id: string;
  userId?: string;
  name: string;
  description?: string;
  tracks: VSTrackItem[];
  crossfadeDuration: number; // seconds
  masterBpm?: number;
  createdAt: string;
  updatedAt: string;
  videoTrack?: VideoTrackData;
  videoTracks?: VideoTrackData[];
}

export interface AudioDeviceSettings {
  sampleRate: number;
  bufferSize: number;
  inputDeviceId: string;
  outputDeviceId: string;
  theme: 'dark' | 'midnight' | 'cyberpunk' | 'light';
}

export interface AIMixRecommendation {
  overallAssessment: string;
  timingAdjustments?: {
    trackId: string;
    trackName: string;
    offsetSeconds: number;
    reason: string;
  }[];
  trackSuggestions: {
    trackId: string;
    trackName: string;
    musicalKey?: string;
    musicalScale?: string;
    bpm?: number;
    gainAdjustmentDb: number;
    recommendedPan: number;
    recommendedPlugins: Array<'eq' | 'compressor' | 'autotune' | 'delay-reverb' | 'delay' | 'distortion' | 'flanger' | 'limiter' | 'vst-fx'>;
    pluginSettings?: Partial<TrackPlugins>;
    eqSettings: {
      lowGain: number;
      midGain: number;
      highGain: number;
      lowFreq?: number;
      midFreq?: number;
      midQ?: number;
      highFreq?: number;
    };
    compressorSettings: {
      threshold: number;
      ratio: number;
      attack: number;
      release: number;
      knee?: number;
    };
    autotuneSettings?: {
      enabled: boolean;
      key: string;
      scale: 'chromatic' | 'major' | 'minor' | 'pentatonic';
      speed: number;
      amount: number;
      humanize: number;
      formantCorrection: boolean;
      preset?: string;
      detectedKey?: string;   // Auto-Key: tonalidade detectada automaticamente (ex: "A")
      detectedScale?: 'major' | 'minor'; // Auto-Scale: escala detectada (ex: "minor")
    };
    reverbSettings?: {
      enabled: boolean;
      delayTime: number;
      feedback: number;
      reverbDecay: number;
      mix: number;
    };
    notes: string;
  }[];
  masterSuggestions: {
    targetLufs: number;
    headroomDb: number;
    eqCurve: string;
    recommendedPlugins: Array<'eq' | 'compressor' | 'limiter' | 'delay-reverb'>;
    masterPluginSettings?: Partial<TrackPlugins>;
  };
}

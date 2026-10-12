export type InstrumentType = 'piano' | 'bass' | 'synth' | 'pad' | 'drums' | 'organ' | 'strings' | 'guitar';

export const INSTRUMENT_PRESETS: Record<
  InstrumentType, 
  { name: string; icon: string; category: string; description: string }
> = {
  piano: { name: 'Piano Acústico', icon: '🎹', category: 'Teclas', description: 'Grand Piano com harmônicos dinâmicos e ressonância natural' },
  bass: { name: 'Baixo Elétrico', icon: '🎸', category: 'Grave', description: 'Sub bass encorpado com punch e filtro analógico' },
  synth: { name: 'Lead Synth Analógico', icon: '⚡', category: 'Sintetizador', description: 'Dual Sawtooth com filtro passa-baixas ressonante 24dB' },
  pad: { name: 'Lush Warm Pad', icon: '🌊', category: 'Atmosfera', description: 'Multi-osciladores estéreo com chorus e ataque suave' },
  drums: { name: 'Bateria Eletrônica 808', icon: '🥁', category: 'Ritmo', description: 'Kit 808 mapeado em teclas MIDI (Kick C1, Snare D1, Hat F#1...)' },
  organ: { name: 'Órgão Hammond B3', icon: '📻', category: 'Vintage', description: 'Drawbars aditivos clássicos com efeito Leslie vibrato' },
  strings: { name: 'Cordas Orquestrais', icon: '🎻', category: 'Orquestra', description: 'Ensemble de cordas com ataque orquestral encorpado' },
  guitar: { name: 'Guitarra / Violão Pluck', icon: '🪕', category: 'Cordas', description: 'Timbre acústico dedilhado com decaimento orgânico' },
};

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
  instrument?: InstrumentType; // Instrumento virtual atribuído à faixa
  viPresetId?: string; // ID do preset de Instrumento Virtual (Tone.js)
  musicalKey?: string; // Tonalidade definida para a faixa
  musicalScale?: 'major' | 'minor' | 'chromatic' | 'pentatonic';
  bpm?: number; // Andamento usado pelas recomendações da faixa; clips continuam no relógio do projeto
  inputDeviceId?: string; // ID da interface de áudio ou microfone
  inputChannel?: number; // Canal físico da interface (0=Input 1, 1=Input 2, 2=Input 3, 3=Input 4)
  midiInputDeviceId?: string; // ID do dispositivo MIDI de entrada (ou 'all' para Omni)
  groupId?: string; // ID do grupo/pasta (ex: 'group-song-1', 'group-drums')
  groupName?: string; // Nome legível do grupo
  groupColor?: string; // Cor do grupo
  clips: AudioClip[];
  takes?: AudioClip[][]; // Histórico de gravações passadas (Take Lanes)
  icon?: string; // Ícone personalizado da faixa (ex: 'drums.png' ou 'guitar.png')
  plugins: TrackPlugins;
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

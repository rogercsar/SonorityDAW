import { HarmonyAIPluginSettings, HarmonyScaleType, VocalMixPluginSettings } from '../types/daw';

export const HARMONY_ROOT_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export const HARMONY_SCALE_OPTIONS: { value: HarmonyScaleType; label: string; intervals: number[] }[] = [
  { value: 'major', label: 'Maior (Natural)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { value: 'natural_minor', label: 'Menor (Natural)', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { value: 'harmonic_minor', label: 'Menor Harmônica', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { value: 'dorian', label: 'Dórica (R&B / Soul)', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { value: 'mixolydian', label: 'Mixolídia (Rock / Funk)', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { value: 'pentatonic_major', label: 'Pentatônica Maior', intervals: [0, 2, 4, 7, 9] },
  { value: 'pentatonic_minor', label: 'Pentatônica Menor', intervals: [0, 3, 5, 7, 10] },
  { value: 'chromatic', label: 'Cromática', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export const DEFAULT_HARMONY_AI_SETTINGS: HarmonyAIPluginSettings = {
  enabled: false,
  harmonyMode: 'scale',
  autoKey: false,
  rootKey: 0,
  scaleType: 'major',
  leadGainDb: 0,
  wetOnly: false,
  inputGateDb: -52,
  backingsGainDb: 0,
  reverbMix: 18,
  proximity: 45,
  depth: 40,
  silkAir: 45,
  glue: 50,
  humanize: 45,
  activePreset: -1,
  voices: [
    { enabled: true, interval: 4, formant: 4, level: 85, pan: -75, mute: false, solo: false },
    { enabled: true, interval: -3, formant: -4, level: 85, pan: 75, mute: false, solo: false },
    { enabled: true, interval: 7, formant: 6, level: 85, pan: -40, mute: false, solo: false },
    { enabled: true, interval: -12, formant: -6, level: 85, pan: 40, mute: false, solo: false },
  ],
};

export interface HarmonyStudioPreset {
  index: number;
  name: string;
  subtitle: string;
  patch: Partial<HarmonyAIPluginSettings>;
}

export const HARMONY_STUDIO_PRESETS: HarmonyStudioPreset[] = [
  {
    index: 0,
    name: 'Tight Double',
    subtitle: 'Pop / Trap',
    patch: {
      harmonyMode: 'scale',
      proximity: 50,
      depth: 30,
      silkAir: 45,
      glue: 55,
      humanize: 40,
      reverbMix: 16,
      leadGainDb: 0,
      backingsGainDb: 0,
      voices: [
        { enabled: true, interval: 0, formant: -2, level: 90, pan: -45, mute: false, solo: false },
        { enabled: true, interval: 0, formant: 2, level: 90, pan: 45, mute: false, solo: false },
        { enabled: true, interval: 12, formant: 3, level: 55, pan: -70, mute: false, solo: false },
        { enabled: true, interval: -12, formant: -4, level: 55, pan: 70, mute: false, solo: false },
      ],
    },
  },
  {
    index: 1,
    name: '90s R&B / Swing',
    subtitle: 'Silky, Glued & Wide',
    patch: {
      harmonyMode: 'scale',
      proximity: 60,
      depth: 55,
      silkAir: 75,
      glue: 65,
      humanize: 55,
      reverbMix: 26,
      leadGainDb: 0,
      backingsGainDb: 0,
      voices: [
        { enabled: true, interval: 4, formant: 3, level: 88, pan: -75, mute: false, solo: false },
        { enabled: true, interval: -3, formant: -3, level: 88, pan: 75, mute: false, solo: false },
        { enabled: true, interval: 7, formant: 4, level: 78, pan: -40, mute: false, solo: false },
        { enabled: true, interval: -12, formant: -5, level: 75, pan: 40, mute: false, solo: false },
      ],
    },
  },
  {
    index: 2,
    name: 'Gospel & Pop Choir',
    subtitle: 'Unison + 3ª + 5ª + 8ª',
    patch: {
      harmonyMode: 'scale',
      proximity: 55,
      depth: 48,
      silkAir: 60,
      glue: 60,
      humanize: 50,
      reverbMix: 24,
      leadGainDb: 0,
      backingsGainDb: 0,
      voices: [
        { enabled: true, interval: 0, formant: -1, level: 90, pan: -35, mute: false, solo: false },
        { enabled: true, interval: 4, formant: 2, level: 90, pan: 45, mute: false, solo: false },
        { enabled: true, interval: 7, formant: -2, level: 86, pan: -70, mute: false, solo: false },
        { enabled: true, interval: 12, formant: 3, level: 72, pan: 75, mute: false, solo: false },
      ],
    },
  },
  {
    index: 3,
    name: 'Rock / Indie Support',
    subtitle: 'Warm, Mid-Focused',
    patch: {
      harmonyMode: 'scale',
      proximity: 20,
      depth: 25,
      silkAir: 15,
      glue: 42,
      humanize: 35,
      reverbMix: 14,
      leadGainDb: 0,
      backingsGainDb: 0,
      voices: [
        { enabled: true, interval: 0, formant: 0, level: 90, pan: -35, mute: false, solo: false },
        { enabled: true, interval: -12, formant: -5, level: 90, pan: 40, mute: false, solo: false },
        { enabled: true, interval: 7, formant: -2, level: 75, pan: -65, mute: false, solo: false },
        { enabled: true, interval: 12, formant: 2, level: 65, pan: 65, mute: false, solo: false },
      ],
    },
  },
  {
    index: 4,
    name: 'Live MIDI Neo-Soul',
    subtitle: 'Keyboard Chord Control',
    patch: {
      harmonyMode: 'midi',
      proximity: 55,
      depth: 50,
      silkAir: 70,
      glue: 65,
      humanize: 50,
      reverbMix: 26,
      leadGainDb: 0,
      backingsGainDb: 0,
      voices: [
        { enabled: true, interval: 4, formant: -3, level: 88, pan: -65, mute: false, solo: false },
        { enabled: true, interval: -3, formant: -1, level: 88, pan: -25, mute: false, solo: false },
        { enabled: true, interval: 7, formant: 2, level: 88, pan: 25, mute: false, solo: false },
        { enabled: true, interval: -12, formant: 3, level: 88, pan: 65, mute: false, solo: false },
      ],
    },
  },
];

export const DEFAULT_VOCAL_MIX_SETTINGS: VocalMixPluginSettings = {
  enabled: false,
  proximity: 45,
  depth: 40,
  silkAir: 45,
  glue: 50,
  deEsserAmount: 55,
  inputGateDb: -52,
  outputLimiter: true,
};

// Types for Local Companion App, VST Inspection, ui_schema and Supabase Sync

export type PluginFormat = 'vst2' | 'vst3' | 'soundfont' | 'sample_pack' | 'custom';
export type PluginCategory = 'instrument' | 'effect' | 'synth' | 'drums' | 'other';
export type ControlType = 'knob' | 'slider' | 'toggle' | 'select' | 'button';

export interface UiControl {
  id: string;
  index: number;
  name: string;
  label?: string; // unit label e.g. "dB", "Hz", "%"
  type: ControlType;
  min: number;
  max: number;
  step: number;
  defaultValue: number | boolean | string;
  currentValue: number | boolean | string;
  unit?: string;
  isLogScale?: boolean;
  options?: string[]; // for 'select' controls
  group?: string; // e.g. "Oscillator 1", "Filter", "LFO"
}

export interface UiSection {
  id: string;
  title: string;
  description?: string;
  controls: UiControl[];
}

export interface UiSchema {
  plugin_name: string;
  vendor?: string;
  version?: string;
  unique_id?: string | number;
  category: PluginCategory;
  format: PluginFormat;
  sections: UiSection[];
  controls: UiControl[]; // Flattened or primary controls
}

export interface ScannedPluginItem {
  id: string;
  file_name: string;
  file_path: string;
  format: PluginFormat;
  category: PluginCategory;
  file_size_bytes: number;
  last_modified?: string;
  is_inspected: boolean;
  is_synced: boolean;
  vendor?: string;
  version?: string;
  unique_id?: string | number;
  parameter_count?: number;
  ui_schema?: UiSchema;
}

export interface VstParameterInfo {
  index: number;
  name: string;
  label: string; // unit e.g. "dB", "Hz", "%"
  display_text: string; // formatted text e.g. "-6.0 dB"
  default_value: number; // 0.0 to 1.0 (normalized) or scaled
  min: number;
  max: number;
  step: number;
  category?: string;
}

export interface VstInspectionResult {
  file_path: string;
  file_name: string;
  format: PluginFormat;
  name: string;
  vendor: string;
  version: string;
  unique_id: string;
  category: PluginCategory;
  inputs: number;
  outputs: number;
  parameter_count: number;
  parameters: VstParameterInfo[];
  ui_schema: UiSchema;
  chunk_data_base64?: string;
  sample_rate?: number;
  block_size?: number;
  inspected_via?: string;
}

export interface UserInstrumentRecord {
  id: string;
  user_id: string;
  name: string;
  format: PluginFormat;
  category: PluginCategory;
  vendor: string;
  version: string;
  unique_id: string;
  file_name: string;
  file_path?: string;
  file_size_bytes: number;
  storage_path?: string;
  storage_url?: string;
  ui_schema: UiSchema;
  parameters: VstParameterInfo[];
  metadata: Record<string, any>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NativeDeviceInfo {
  id: string;
  name: string;
  host_api: string; // "ASIO", "WASAPI", "CoreAudio", "ALSA"
  is_default_input: boolean;
  is_default_output: boolean;
  max_input_channels: number;
  max_output_channels: number;
  default_sample_rate: number;
  supported_sample_rates: number[];
  supported_buffer_sizes: number[];
}

export interface NativeAudioSettings {
  output_device_name?: string | null;
  input_device_name?: string | null;
  host_api?: string | null; // "ASIO" | "WASAPI" | "CoreAudio"
  sample_rate: number;      // 44100, 48000, 96000
  buffer_size: number;      // 64, 128, 256, 512
  direct_monitoring: boolean;
  input_gain?: number;      // 0.0 to 2.0
  master_volume?: number;   // 0.0 to 1.5
}

export interface NativeEngineStatus {
  is_running: boolean;
  active_host: string;
  active_output_device: string;
  active_input_device: string;
  sample_rate: number;
  buffer_size: number;
  latency_ms: number;
  output_peak_db: number;
  input_peak_db: number;
  direct_monitoring: boolean;
}

export interface NativeWsMessage {
  type: 'status' | 'meter' | 'recording_finished' | 'error';
  is_running?: boolean;
  active_host?: string;
  active_output_device?: string;
  active_input_device?: string;
  sample_rate?: number;
  buffer_size?: number;
  latency_ms?: number;
  output_peak_db?: number;
  input_peak_db?: number;
  channel_peaks?: number[];
  direct_monitoring?: boolean;
  samples_count?: number;
  audio_data?: number[];
  channels?: number[][];
  message?: string;
}

export interface ScanOptions {
  customPaths?: string[];
  scanVst2?: boolean;
  scanVst3?: boolean;
  scanSoundFonts?: boolean;
  scanWavSamples?: boolean;
  recursive?: boolean;
}

export function isPluginInstrument(item: {
  category?: string;
  format?: string;
  name?: string;
  file_name?: string;
}): boolean {
  if (!item) return false;
  const name = `${item.name || ''} ${item.file_name || ''}`.toLowerCase();
  const format = (item.format || '').toLowerCase();
  const cat = (item.category || '').toLowerCase();

  // Explicit formats that are always instruments
  if (format === 'soundfont' || format === 'sample_pack') return true;

  // Specific instrument categories
  if (cat === 'synth' || cat === 'drums' || cat === 'instrument') return true;

  // Keyword check for known instrument types / synth names
  const instrumentKeywords = [
    'synth', 'vital', 'sforzando', 'sfz', 'sf2', 'piano', 'keys', 'rhodes',
    'organ', 'string', 'brass', 'flute', 'bass', 'guitar', 'drum', 'kit',
    '808', '909', 'sampler', 'kontakt', 'omnisphere', 'nexus', 'spire',
    'sylenth', 'diva', 'zebra', 'wav', 'flac', 'rompler', 'vsti', 'instrument'
  ];

  if (instrumentKeywords.some((kw) => name.includes(kw))) {
    return true;
  }

  // If category is other/custom, but not effect
  return cat !== 'effect';
}

export function isPluginEffect(item: {
  category?: string;
  format?: string;
  name?: string;
  file_name?: string;
}): boolean {
  if (!item) return false;
  const format = (item.format || '').toLowerCase();
  if (format === 'soundfont' || format === 'sample_pack') return false;

  const name = `${item.name || ''} ${item.file_name || ''}`.toLowerCase();
  const cat = (item.category || '').toLowerCase();

  const effectKeywords = [
    'verb', 'reverb', 'delay', 'echo', 'chorus', 'flanger', 'phaser', 'eq',
    'equalizer', 'filter', 'q3', 'nova', 'compressor', 'comp', 'limiter',
    'limit', 'gate', 'saturation', 'distort', 'overdrive', 'autotune', 'tune',
    'pitch', 'mastering', 'maximizer', 'clipper', 'valhalla', 'fabfilter', 'tdr'
  ];

  if (effectKeywords.some((kw) => name.includes(kw))) {
    return true;
  }

  if (cat === 'effect' && !isPluginInstrument(item)) {
    return true;
  }

  return false;
}


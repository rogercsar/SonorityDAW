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

export interface ScanOptions {
  customPaths?: string[];
  scanVst2?: boolean;
  scanVst3?: boolean;
  scanSoundFonts?: boolean;
  scanWavSamples?: boolean;
  recursive?: boolean;
}

import { supabase, isSupabaseConfigured } from './supabase';
import {
  UserInstrumentRecord,
  VstInspectionResult,
  UiSchema,
  PluginCategory,
  isPluginInstrument,
} from '../types/companion';

const USER_INSTRUMENTS_KEY = 'recdaw_user_instruments_local';

type InstrumentChangeListener = (instruments: UserInstrumentRecord[]) => void;

class UserInstrumentsService {
  private listeners: Set<InstrumentChangeListener> = new Set();

  /**
   * Assina atualizações em tempo real dos instrumentos/VSTs locais e remotos
   */
  onInstrumentsChanged(listener: InstrumentChangeListener): () => void {
    this.listeners.add(listener);
    try {
      listener(this.getLocalCache());
    } catch (e) {
      console.warn('Erro ao notificar listener inicial:', e);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private isNotifying = false;

  private notifyListeners() {
    if (this.isNotifying) return;
    this.isNotifying = true;
    try {
      const current = this.getLocalCache();
      const currentListeners = Array.from(this.listeners);
      for (const listener of currentListeners) {
        try {
          listener(current);
        } catch (err) {
          console.error('Erro ao notificar ouvinte de instrumentos:', err);
        }
      }
    } finally {
      this.isNotifying = false;
    }
  }

  /**
   * Busca todos os instrumentos e VSTs do usuário autenticado no Supabase
   * Com fallback local e dados padrão de estúdio
   */
  async getUserInstruments(): Promise<UserInstrumentRecord[]> {
    if (isSupabaseConfigured) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          const { data, error } = await supabase
            .from('user_instruments')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false });

          if (!error && data && data.length > 0) {
            // Combina com presets padrão do estúdio para garantir catálogo completo
            const currentCache = this.getLocalCache();
            const supabaseIds = new Set(data.map((d: any) => d.id));
            const merged = [...(data as UserInstrumentRecord[])];

            // Preserva itens do cache local que ainda não foram pro Supabase
            currentCache.forEach((localItem) => {
              if (!supabaseIds.has(localItem.id)) {
                merged.push(localItem);
              }
            });

            this.saveLocalCache(merged);
            return merged;
          }
        }
      } catch (err) {
        console.warn('Erro ao consultar user_instruments no Supabase:', err);
      }
    }

    // Fallback: Cache local
    return this.getLocalCache();
  }

  /**
   * Salva ou sincroniza um plugin/instrumento inspecionado no Supabase e no Storage
   */
  async syncInspectionToSupabase(
    inspection: VstInspectionResult,
    options?: { fileBlob?: Blob; customName?: string }
  ): Promise<UserInstrumentRecord> {
    const recordId = `inst_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    let storagePath: string | undefined;
    let storageUrl: string | undefined;
    let userId = 'local-user';

    if (isSupabaseConfigured) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          userId = user.id;

          // Se fornecido um blob (ou arquivo), faz upload no bucket 'user-instruments'
          if (options?.fileBlob) {
            const fileName = inspection.file_name;
            const uploadKey = `${user.id}/${Date.now()}_${fileName}`;

            const { data: uploadData, error: uploadError } = await supabase.storage
              .from('user-instruments')
              .upload(uploadKey, options.fileBlob, {
                contentType: 'application/octet-stream',
                upsert: true,
              });

            if (!uploadError && uploadData) {
              storagePath = uploadKey;
              const { data: publicUrlData } = supabase.storage
                .from('user-instruments')
                .getPublicUrl(uploadKey);
              storageUrl = publicUrlData?.publicUrl;
            }
          }

          const record: Partial<UserInstrumentRecord> = {
            id: recordId,
            user_id: user.id,
            name: options?.customName || inspection.name,
            format: inspection.format,
            category: inspection.category,
            vendor: inspection.vendor,
            version: inspection.version,
            unique_id: inspection.unique_id,
            file_name: inspection.file_name,
            file_path: inspection.file_path,
            file_size_bytes: 0,
            storage_path: storagePath,
            storage_url: storageUrl,
            ui_schema: inspection.ui_schema,
            parameters: inspection.parameters,
            metadata: {
              inputs: inspection.inputs,
              outputs: inspection.outputs,
              parameter_count: inspection.parameter_count,
            },
            is_active: true,
          };

          const { data: inserted, error: insertError } = await supabase
            .from('user_instruments')
            .insert(record)
            .select()
            .single();

          if (!insertError && inserted) {
            const fullRecord = inserted as UserInstrumentRecord;
            this.addToLocalCache(fullRecord);
            return fullRecord;
          }
        }
      } catch (err) {
        console.warn('Erro ao sincronizar com Supabase:', err);
      }
    }

    // Cria registro local se não autenticado ou em caso de erro na nuvem
    const localRecord: UserInstrumentRecord = {
      id: recordId,
      user_id: userId,
      name: options?.customName || inspection.name,
      format: inspection.format,
      category: inspection.category,
      vendor: inspection.vendor,
      version: inspection.version,
      unique_id: inspection.unique_id,
      file_name: inspection.file_name,
      file_path: inspection.file_path,
      file_size_bytes: 0,
      storage_path: storagePath,
      storage_url: storageUrl,
      ui_schema: inspection.ui_schema,
      parameters: inspection.parameters,
      metadata: {
        inputs: inspection.inputs,
        outputs: inspection.outputs,
        parameter_count: inspection.parameter_count,
      },
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    this.addToLocalCache(localRecord);
    return localRecord;
  }

  /**
   * Atualiza o ui_schema ou parâmetros do instrumento
   */
  async updateInstrument(
    id: string,
    updates: Partial<UserInstrumentRecord>
  ): Promise<boolean> {
    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('user_instruments')
          .update({
            ...updates,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);

        if (!error) {
          this.updateLocalCacheItem(id, updates);
          return true;
        }
      } catch (err) {
        console.warn('Erro ao atualizar user_instrument:', err);
      }
    }

    this.updateLocalCacheItem(id, updates);
    return true;
  }

  /**
   * Remove instrumento
   */
  async deleteInstrument(id: string): Promise<boolean> {
    if (isSupabaseConfigured) {
      try {
        await supabase.from('user_instruments').delete().eq('id', id);
      } catch (err) {
        console.warn('Erro ao remover user_instrument:', err);
      }
    }

    const current = this.getLocalCache().filter((i) => i.id !== id);
    this.saveLocalCache(current);
    return true;
  }

  getLocalCache(): UserInstrumentRecord[] {
    try {
      const raw = localStorage.getItem(USER_INSTRUMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          let hasChanges = false;
          const normalized = parsed.map((item: UserInstrumentRecord) => {
            const nameCombined = (item.name + ' ' + (item.file_name || '')).toLowerCase();
            const isDrums = nameCombined.includes('drum') || nameCombined.includes('kit') || nameCombined.includes('beat') || nameCombined.includes('808');
            const isSynthOrPiano = nameCombined.includes('synth') || nameCombined.includes('lead') || nameCombined.includes('piano') || nameCombined.includes('keys');

            if (isDrums && item.category !== 'drums') {
              hasChanges = true;
              return {
                ...item,
                category: 'drums' as PluginCategory,
              };
            }

            if (item.category === 'effect' && (isPluginInstrument(item) || isSynthOrPiano)) {
              hasChanges = true;
              return {
                ...item,
                category: (isDrums ? 'drums' : isSynthOrPiano ? 'synth' : 'instrument') as PluginCategory,
              };
            }

            return item;
          });

          if (hasChanges) {
            try {
              localStorage.setItem(USER_INSTRUMENTS_KEY, JSON.stringify(normalized));
            } catch {}
          }
          return normalized;
        }
      }
    } catch {
      // ignore
    }

    // Inicializa catálogo padrão completo se vazio
    const defaults = this.getDefaultStudioPlugins();
    this.saveLocalCache(defaults);
    return defaults;
  }

  private saveLocalCache(instruments: UserInstrumentRecord[]): void {
    try {
      localStorage.setItem(USER_INSTRUMENTS_KEY, JSON.stringify(instruments));
    } catch {
      // ignore
    }
    this.notifyListeners();
  }

  private addToLocalCache(instrument: UserInstrumentRecord): void {
    const list = this.getLocalCache().filter((i) => i.id !== instrument.id && i.file_path !== instrument.file_path);
    list.unshift(instrument);
    this.saveLocalCache(list);
  }

  private updateLocalCacheItem(id: string, updates: Partial<UserInstrumentRecord>): void {
    const list = this.getLocalCache().map((i) => (i.id === id ? { ...i, ...updates } : i));
    this.saveLocalCache(list);
  }

  /**
   * Catálogo de fábrica com instrumentos e efeitos VST pré-configurados
   */
  private getDefaultStudioPlugins(): UserInstrumentRecord[] {
    return [
      {
        id: 'factory_inst_vital',
        user_id: 'factory',
        name: 'Vital Spectral Wavetable Synth',
        format: 'vst2',
        category: 'synth',
        vendor: 'Matt Tytel',
        version: '1.5.5',
        unique_id: 'vital_synth',
        file_name: 'VitalSynth_x64.dll',
        file_path: 'C:\\Program Files\\Vstplugins\\VitalSynth_x64.dll',
        file_size_bytes: 48234496,
        metadata: { inputs: 0, outputs: 2, parameter_count: 6 },
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        parameters: [
          { index: 0, name: 'Filter Cutoff', label: 'Hz', display_text: '2.4 kHz', default_value: 0.6, min: 20, max: 20000, step: 10, category: 'Filter' },
          { index: 1, name: 'Resonance', label: 'Q', display_text: '2.5 Q', default_value: 0.35, min: 0.1, max: 18, step: 0.1, category: 'Filter' },
          { index: 2, name: 'Osc 1 Wavetable Warp', label: '%', display_text: '45%', default_value: 0.45, min: 0, max: 100, step: 1, category: 'Oscillator' },
          { index: 3, name: 'Attack Time', label: 'ms', display_text: '12 ms', default_value: 0.05, min: 0.5, max: 2000, step: 1, category: 'Envelope' },
          { index: 4, name: 'Release Time', label: 'ms', display_text: '420 ms', default_value: 0.35, min: 10, max: 8000, step: 10, category: 'Envelope' },
          { index: 7, name: 'Reverb Mix', label: '%', display_text: '30%', default_value: 0.3, min: 0, max: 100, step: 1, category: 'FX' },
        ],
        ui_schema: {
          plugin_name: 'Vital Spectral Synth',
          vendor: 'Matt Tytel',
          version: '1.5.5',
          unique_id: 'vital_synth',
          category: 'synth',
          format: 'vst2',
          sections: [
            {
              id: 'filter',
              title: 'Filtro e Ressonância',
              controls: [
                { id: 'param_0', index: 0, name: 'Cutoff', label: 'Hz', type: 'knob', min: 20, max: 20000, step: 10, defaultValue: 2400, currentValue: 2400, unit: 'Hz', isLogScale: true, group: 'Filter' },
                { id: 'param_1', index: 1, name: 'Resonância', label: 'Q', type: 'knob', min: 0.1, max: 18, step: 0.1, defaultValue: 2.5, currentValue: 2.5, unit: 'Q', isLogScale: false, group: 'Filter' },
              ],
            },
            {
              id: 'envelope',
              title: 'Envelope ADSR',
              controls: [
                { id: 'param_3', index: 3, name: 'Attack', label: 'ms', type: 'knob', min: 0.5, max: 2000, step: 1, defaultValue: 12, currentValue: 12, unit: 'ms', isLogScale: false, group: 'Envelope' },
                { id: 'param_4', index: 4, name: 'Release', label: 'ms', type: 'knob', min: 10, max: 8000, step: 10, defaultValue: 420, currentValue: 420, unit: 'ms', isLogScale: false, group: 'Envelope' },
              ],
            },
          ],
          controls: [],
        },
      },
      {
        id: 'factory_inst_soundfont',
        user_id: 'factory',
        name: 'GeneralUser GS SoundFont Bank',
        format: 'soundfont',
        category: 'instrument',
        vendor: 'S. Christian Collins',
        version: '1.471',
        unique_id: 'generaluser_sf2',
        file_name: 'GeneralUser_GS_v1.471.sf2',
        file_path: 'C:\\Program Files\\Vstplugins\\SoundFonts\\GeneralUser_GS_v1.471.sf2',
        file_size_bytes: 31251968,
        metadata: { inputs: 0, outputs: 2, parameter_count: 3 },
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        parameters: [
          { index: 0, name: 'Cutoff Frequency', label: 'Hz', display_text: '8500 Hz', default_value: 0.7, min: 20, max: 20000, step: 10, category: 'Filter' },
          { index: 1, name: 'Release Time', label: 's', display_text: '0.5 s', default_value: 0.5, min: 0.01, max: 5.0, step: 0.01, category: 'Envelope' },
          { index: 2, name: 'Reverb Send', label: '%', display_text: '30%', default_value: 0.3, min: 0, max: 100, step: 1, category: 'Space' },
        ],
        ui_schema: {
          plugin_name: 'GeneralUser GS SoundFont',
          vendor: 'S. Christian Collins',
          version: '1.471',
          unique_id: 'generaluser_sf2',
          category: 'instrument',
          format: 'soundfont',
          sections: [
            {
              id: 'filter',
              title: 'Filtro SoundFont',
              controls: [
                { id: 'param_0', index: 0, name: 'Cutoff', label: 'Hz', type: 'knob', min: 20, max: 20000, step: 10, defaultValue: 8500, currentValue: 8500, unit: 'Hz', isLogScale: true, group: 'Filter' },
              ],
            },
          ],
          controls: [],
        },
      },
      {
        id: 'factory_inst_808',
        user_id: 'factory',
        name: 'Vintage 808 & Trap Drum Machine',
        format: 'sample_pack',
        category: 'drums',
        vendor: 'Roland Studio',
        version: '2.0',
        unique_id: 'vintage_808_kit',
        file_name: 'Vintage_Drum_Machine_Kit.wav',
        file_path: 'C:\\Program Files\\Vstplugins\\Samples\\Vintage_Drum_Machine_Kit.wav',
        file_size_bytes: 14857600,
        metadata: { inputs: 0, outputs: 2, parameter_count: 2 },
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        parameters: [
          { index: 0, name: 'Sub Punch Boost', label: 'dB', display_text: '+3 dB', default_value: 0.6, min: -12, max: 12, step: 0.5, category: 'Drums' },
          { index: 1, name: 'Decay Length', label: 'ms', display_text: '850 ms', default_value: 0.5, min: 100, max: 3000, step: 10, category: 'Drums' },
        ],
        ui_schema: {
          plugin_name: 'Vintage 808 Drum Machine',
          vendor: 'Roland Studio',
          version: '2.0',
          unique_id: 'vintage_808_kit',
          category: 'drums',
          format: 'sample_pack',
          sections: [],
          controls: [],
        },
      },
      {
        id: 'factory_fx_fabfilter',
        user_id: 'factory',
        name: 'FabFilter Pro-Q 3 Dynamic EQ',
        format: 'vst2',
        category: 'effect',
        vendor: 'FabFilter',
        version: '3.24',
        unique_id: 'ff_pro_q3',
        file_name: 'FabFilter_Pro_Q3.dll',
        file_path: 'C:\\Program Files\\Common Files\\VST3\\FabFilter_Pro_Q3.dll',
        file_size_bytes: 29360128,
        metadata: { inputs: 2, outputs: 2, parameter_count: 5 },
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        parameters: [
          { index: 0, name: 'High Cutoff', label: 'Hz', display_text: '16 kHz', default_value: 0.8, min: 20, max: 20000, step: 10, category: 'Filter' },
          { index: 1, name: 'Mid Band Q', label: 'Q', display_text: '1.4 Q', default_value: 0.3, min: 0.1, max: 18, step: 0.1, category: 'Filter' },
          { index: 2, name: 'Vocal Presence Gain', label: 'dB', display_text: '+2.5 dB', default_value: 0.65, min: -18, max: 18, step: 0.5, category: 'Bands' },
          { index: 7, name: 'Dry / Wet Mix', label: '%', display_text: '100%', default_value: 1.0, min: 0, max: 100, step: 1, category: 'Master' },
          { index: 8, name: 'Output Gain', label: 'dB', display_text: '0.0 dB', default_value: 0.5, min: -24, max: 12, step: 0.5, category: 'Master' },
        ],
        ui_schema: {
          plugin_name: 'FabFilter Pro-Q 3',
          vendor: 'FabFilter',
          version: '3.24',
          unique_id: 'ff_pro_q3',
          category: 'effect',
          format: 'vst2',
          sections: [
            {
              id: 'eq_curves',
              title: 'Curvas de Equalização Dinâmica',
              controls: [
                { id: 'param_0', index: 0, name: 'High Cutoff', label: 'Hz', type: 'knob', min: 20, max: 20000, step: 10, defaultValue: 16000, currentValue: 16000, unit: 'Hz', isLogScale: true, group: 'Filter' },
                { id: 'param_1', index: 1, name: 'Mid Band Q', label: 'Q', type: 'knob', min: 0.1, max: 18, step: 0.1, defaultValue: 1.4, currentValue: 1.4, unit: 'Q', isLogScale: false, group: 'Filter' },
                { id: 'param_2', index: 2, name: 'Vocal Presence', label: 'dB', type: 'knob', min: -18, max: 18, step: 0.5, defaultValue: 2.5, currentValue: 2.5, unit: 'dB', isLogScale: false, group: 'Bands' },
              ],
            },
            {
              id: 'output',
              title: 'Saída Master',
              controls: [
                { id: 'param_7', index: 7, name: 'Mix', label: '%', type: 'knob', min: 0, max: 100, step: 1, defaultValue: 100, currentValue: 100, unit: '%', isLogScale: false, group: 'Master' },
                { id: 'param_8', index: 8, name: 'Gain', label: 'dB', type: 'slider', min: -24, max: 12, step: 0.5, defaultValue: 0, currentValue: 0, unit: 'dB', isLogScale: false, group: 'Master' },
              ],
            },
          ],
          controls: [],
        },
      },
      {
        id: 'factory_fx_valhalla',
        user_id: 'factory',
        name: 'Valhalla VintageVerb Reverb',
        format: 'vst2',
        category: 'effect',
        vendor: 'Valhalla DSP',
        version: '2.2.0',
        unique_id: 'valhalla_vv',
        file_name: 'ValhallaVintageVerb_x64.dll',
        file_path: 'C:\\Program Files\\Vstplugins\\ValhallaVintageVerb_x64.dll',
        file_size_bytes: 19485760,
        metadata: { inputs: 2, outputs: 2, parameter_count: 5 },
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        parameters: [
          { index: 0, name: 'Decay Time', label: 's', display_text: '2.5 s', default_value: 0.5, min: 0.2, max: 20, step: 0.1, category: 'Reverb' },
          { index: 1, name: 'Pre-Delay', label: 'ms', display_text: '20 ms', default_value: 0.2, min: 0, max: 200, step: 1, category: 'Reverb' },
          { index: 2, name: 'Color / Damping', label: 'Hz', display_text: '6500 Hz', default_value: 0.6, min: 200, max: 18000, step: 50, category: 'Tone' },
          { index: 7, name: 'Mix Dry / Wet', label: '%', display_text: '35%', default_value: 0.35, min: 0, max: 100, step: 1, category: 'Master' },
          { index: 8, name: 'Output Trim', label: 'dB', display_text: '0.0 dB', default_value: 0.5, min: -24, max: 12, step: 0.5, category: 'Master' },
        ],
        ui_schema: {
          plugin_name: 'Valhalla VintageVerb',
          vendor: 'Valhalla DSP',
          version: '2.2.0',
          unique_id: 'valhalla_vv',
          category: 'effect',
          format: 'vst2',
          sections: [
            {
              id: 'reverb_engine',
              title: 'Algoritmo de Espaço e Decaimento',
              controls: [
                { id: 'param_0', index: 0, name: 'Decay', label: 's', type: 'knob', min: 0.2, max: 20, step: 0.1, defaultValue: 2.5, currentValue: 2.5, unit: 's', isLogScale: false, group: 'Reverb' },
                { id: 'param_1', index: 1, name: 'Pre-Delay', label: 'ms', type: 'knob', min: 0, max: 200, step: 1, defaultValue: 20, currentValue: 20, unit: 'ms', isLogScale: false, group: 'Reverb' },
                { id: 'param_2', index: 2, name: 'Color', label: 'Hz', type: 'knob', min: 200, max: 18000, step: 50, defaultValue: 6500, currentValue: 6500, unit: 'Hz', isLogScale: true, group: 'Tone' },
              ],
            },
            {
              id: 'master',
              title: 'Mix e Saída',
              controls: [
                { id: 'param_7', index: 7, name: 'Mix', label: '%', type: 'knob', min: 0, max: 100, step: 1, defaultValue: 35, currentValue: 35, unit: '%', isLogScale: false, group: 'Master' },
                { id: 'param_8', index: 8, name: 'Output', label: 'dB', type: 'slider', min: -24, max: 12, step: 0.5, defaultValue: 0, currentValue: 0, unit: 'dB', isLogScale: false, group: 'Master' },
              ],
            },
          ],
          controls: [],
        },
      },
    ];
  }
}

export const userInstrumentsService = new UserInstrumentsService();

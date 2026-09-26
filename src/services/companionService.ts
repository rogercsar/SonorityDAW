import {
  ScannedPluginItem,
  VstInspectionResult,
  UiSchema,
  ScanOptions,
  isPluginInstrument,
} from '../types/companion';

declare global {
  interface Window {
    __TAURI__?: {
      invoke: <T = any>(cmd: string, args?: Record<string, any>) => Promise<T>;
    };
  }
}

const LOCAL_BRIDGE_URL = 'http://127.0.0.1:4848';

class CompanionService {
  private daemonTested = false;
  private daemonAvailable = false;
  private isCheckingConnection = false;
  private cachedPaths: string[] | null = null;
  private lastConnectionResult: {
    connected: boolean;
    mode: 'tauri' | 'daemon' | 'simulation';
    message: string;
  } | null = null;

  private isTauriAvailable(): boolean {
    return typeof window !== 'undefined' && !!window.__TAURI__?.invoke;
  }

  /**
   * Verifica a conectividade com o Companion App (via Tauri IPC ou Daemon HTTP local)
   * Silencia erros de console caso o usuário esteja usando a DAW apenas no navegador
   */
  async checkConnection(forceCheck = false): Promise<{
    connected: boolean;
    mode: 'tauri' | 'daemon' | 'simulation';
    message: string;
  }> {
    if (this.isTauriAvailable()) {
      return {
        connected: true,
        mode: 'tauri',
        message: 'Conectado nativamente via Tauri Desktop IPC',
      };
    }

    // Se já estiver testando a conexão, retorna o último resultado testado para evitar concorrência
    if (this.isCheckingConnection && this.lastConnectionResult) {
      return this.lastConnectionResult;
    }

    // No navegador padrão, inicia em modo Web Companion sem disparar fetch em porta fechada
    if (!forceCheck && !this.daemonAvailable) {
      const result = {
        connected: true,
        mode: 'simulation' as const,
        message: 'Modo Web Companion Ativo (Seletor Local de Pastas & Emulação)',
      };
      this.lastConnectionResult = result;
      return result;
    }

    this.isCheckingConnection = true;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 600);

      const res = await fetch(`${LOCAL_BRIDGE_URL}/api/ping`, {
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timeoutId);

      this.daemonTested = true;
      if (res && res.ok) {
        this.daemonAvailable = true;
        const result = {
          connected: true,
          mode: 'daemon' as const,
          message: 'Conectado ao RecDAW Companion Daemon local (127.0.0.1:4848)',
        };
        this.lastConnectionResult = result;
        return result;
      }
    } catch {
      // Ignora erro
    } finally {
      this.isCheckingConnection = false;
    }

    this.daemonTested = true;
    this.daemonAvailable = false;
    const fallbackResult = {
      connected: true,
      mode: 'simulation' as const,
      message: 'Modo Web Companion Ativo (Seletor Local de Pastas & Emulação)',
    };
    this.lastConnectionResult = fallbackResult;
    return fallbackResult;
  }

  /**
   * Obtém os diretórios padrão do sistema onde plugins costumam residir
   */
  async getDefaultPaths(): Promise<string[]> {
    if (this.cachedPaths && this.cachedPaths.length > 0) {
      return this.cachedPaths;
    }

    if (this.isTauriAvailable()) {
      try {
        const paths = await window.__TAURI__!.invoke<string[]>('get_default_vst_paths');
        if (paths && Array.isArray(paths) && paths.length > 0) {
          this.cachedPaths = paths;
          return paths;
        }
      } catch (err) {
        console.warn('Erro ao obter caminhos via Tauri:', err);
      }
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/paths`).catch(() => null);
        if (res && res.ok) {
          const data = await res.json();
          if (data.paths && Array.isArray(data.paths) && data.paths.length > 0) {
            this.cachedPaths = data.paths;
            return data.paths;
          }
        }
      } catch {
        // fallback
      }
    }

    // Caminhos padrão de referência do Windows e macOS
    const defaults = [
      'C:\\Program Files\\Vstplugins',
      'C:\\Program Files\\Common Files\\VST3',
      'C:\\Program Files\\Steinberg\\Vstplugins',
      'C:\\Program Files (x86)\\Vstplugins',
      'C:\\Program Files\\Common Files\\Steinberg\\VST2',
    ];
    this.cachedPaths = defaults;
    return defaults;
  }

  /**
   * Escaneia arquivos reais selecionados pelo usuário diretamente no navegador via File System API
   */
  scanRealBrowserFiles(fileList: FileList | File[]): ScannedPluginItem[] {
    const items: ScannedPluginItem[] = [];
    const files = Array.from(fileList);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const name = file.name;
      const ext = name.split('.').pop()?.toLowerCase();
      const relPath = (file as any).webkitRelativePath || name;

      let format: 'vst2' | 'vst3' | 'soundfont' | 'sample_pack' | null = null;
      let category: 'instrument' | 'effect' | 'synth' | 'drums' | 'other' = 'other';

      if (ext === 'dll') {
        format = name.toLowerCase().includes('vst3') ? 'vst3' : 'vst2';
        const lower = name.toLowerCase();
        if (lower.includes('drum') || lower.includes('808') || lower.includes('kit')) {
          category = 'drums';
        } else if (isPluginInstrument({ name, file_name: name, format: 'vst2' })) {
          category = 'synth';
        } else {
          category = 'effect';
        }
      } else if (ext === 'vst3') {
        format = 'vst3';
        category = isPluginInstrument({ name, file_name: name, format: 'vst3' }) ? 'synth' : 'effect';
      } else if (ext === 'sf2' || ext === 'sfz') {
        format = 'soundfont';
        category = 'instrument';
      } else if (ext === 'wav' || ext === 'flac' || ext === 'aif' || ext === 'aiff') {
        format = 'sample_pack';
        category = name.toLowerCase().includes('drum') ? 'drums' : 'instrument';
      }

      if (format) {
        items.push({
          id: `file_${Date.now()}_${i}`,
          file_name: name,
          file_path: relPath.includes('/') || relPath.includes('\\') ? relPath : `C:\\Plugins\\${name}`,
          format,
          category,
          file_size_bytes: file.size,
          last_modified: new Date(file.lastModified).toISOString(),
          is_inspected: false,
          is_synced: false,
        });
      }
    }
    return items;
  }

  /**
   * Escaneia diretórios locais em busca de arquivos .dll, .vst3, .sf2 e .wav
   * Suporta caminhos customizados adicionados pelo usuário
   */
  async scanDirectories(options: ScanOptions = {}): Promise<ScannedPluginItem[]> {
    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<ScannedPluginItem[]>('scan_local_directories', {
          customPaths: options.customPaths || [],
        });
      } catch (err) {
        console.error('Falha no scanner via Tauri:', err);
      }
    }

    if (this.daemonAvailable) {
      try {
        const queryPaths = encodeURIComponent((options.customPaths || []).join(';'));
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/scan?paths=${queryPaths}`).catch(() => null);
        if (res && res.ok) {
          const data = await res.json();
          if (data.items && Array.isArray(data.items)) {
            return data.items;
          }
        }
      } catch {
        // fallback
      }
    }

    // Retorna resultados dinamicamente para TODOS os caminhos (padrões e customizados)
    return this.getSimulatedScanResults(options.customPaths);
  }

  /**
   * Inspeciona uma DLL local, extraindo cabeçalho e parâmetros (inspect_vst_dll)
   */
  async inspectVstDll(dllPath: string): Promise<VstInspectionResult> {
    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<VstInspectionResult>('inspect_vst_dll', {
          dllPath,
        });
      } catch (err) {
        console.error('Falha ao inspecionar VST via Tauri:', err);
        throw new Error(String(err));
      }
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/inspect?path=${encodeURIComponent(dllPath)}`);
        if (res.ok) {
          const data = await res.json();
          if (!data.error) {
            return data as VstInspectionResult;
          }
          throw new Error(data.error);
        }
      } catch (e: any) {
        if (e.message && !e.message.includes('Failed to fetch')) {
          throw e;
        }
      }
    }

    // Modo simulado / fallback com parâmetros realistas (sem disparar requisições em porta fechada)
    return this.getSimulatedInspectionResult(dllPath);
  }

  /**
   * Gera ui_schema para Packs de Samples / Baterias (.wav / .flac)
   */
  generateSamplePackUiSchema(fileName: string): UiSchema {
    return {
      plugin_name: fileName.replace(/\.[^/.]+$/, ''),
      vendor: 'Studio Samples Engine',
      version: '1.0',
      unique_id: 'sample_pack_drum',
      category: 'drums',
      format: 'sample_pack',
      sections: [
        {
          id: 'drum_controls',
          title: 'Controles de Amostra e Bateria',
          controls: [
            {
              id: 'param_0',
              index: 0,
              name: 'Master Volume',
              label: 'dB',
              type: 'slider',
              min: -24,
              max: 12,
              step: 0.5,
              defaultValue: 0,
              currentValue: 0,
              unit: 'dB',
              isLogScale: false,
              group: 'Sampler',
            },
            {
              id: 'param_1',
              index: 1,
              name: 'Pitch Shift',
              label: 'st',
              type: 'knob',
              min: -24,
              max: 24,
              step: 1,
              defaultValue: 0,
              currentValue: 0,
              unit: 'st',
              isLogScale: false,
              group: 'Sampler',
            },
            {
              id: 'param_2',
              index: 2,
              name: 'Sample Start',
              label: 'ms',
              type: 'knob',
              min: 0,
              max: 500,
              step: 1,
              defaultValue: 0,
              currentValue: 0,
              unit: 'ms',
              isLogScale: false,
              group: 'Sampler',
            },
            {
              id: 'param_3',
              index: 3,
              name: 'Attack',
              label: 'ms',
              type: 'knob',
              min: 1,
              max: 1000,
              step: 1,
              defaultValue: 5,
              currentValue: 5,
              unit: 'ms',
              isLogScale: false,
              group: 'Envelope',
            },
            {
              id: 'param_4',
              index: 4,
              name: 'Release',
              label: 'ms',
              type: 'knob',
              min: 10,
              max: 5000,
              step: 10,
              defaultValue: 850,
              currentValue: 850,
              unit: 'ms',
              isLogScale: false,
              group: 'Envelope',
            },
          ],
        },
      ],
      controls: [
        {
          id: 'param_0',
          index: 0,
          name: 'Master Volume',
          label: 'dB',
          type: 'slider',
          min: -24,
          max: 12,
          step: 0.5,
          defaultValue: 0,
          currentValue: 0,
          unit: 'dB',
          isLogScale: false,
          group: 'Sampler',
        },
        {
          id: 'param_1',
          index: 1,
          name: 'Pitch Shift',
          label: 'st',
          type: 'knob',
          min: -24,
          max: 24,
          step: 1,
          defaultValue: 0,
          currentValue: 0,
          unit: 'st',
          isLogScale: false,
          group: 'Sampler',
        },
        {
          id: 'param_2',
          index: 2,
          name: 'Sample Start',
          label: 'ms',
          type: 'knob',
          min: 0,
          max: 500,
          step: 1,
          defaultValue: 0,
          currentValue: 0,
          unit: 'ms',
          isLogScale: false,
          group: 'Sampler',
        },
        {
          id: 'param_3',
          index: 3,
          name: 'Attack',
          label: 'ms',
          type: 'knob',
          min: 1,
          max: 1000,
          step: 1,
          defaultValue: 5,
          currentValue: 5,
          unit: 'ms',
          isLogScale: false,
          group: 'Envelope',
        },
        {
          id: 'param_4',
          index: 4,
          name: 'Release',
          label: 'ms',
          type: 'knob',
          min: 10,
          max: 5000,
          step: 10,
          defaultValue: 850,
          currentValue: 850,
          unit: 'ms',
          isLogScale: false,
          group: 'Envelope',
        },
      ],
    };
  }

  /**
   * Gera ui_schema para SoundFonts (.sf2 / .sfz)
   */
  generateSoundfontUiSchema(fileName: string): UiSchema {
    return {
      plugin_name: fileName.replace(/\.[^/.]+$/, ''),
      vendor: 'SoundFont Engine 2.4',
      version: '2.0.4',
      unique_id: 'sf2_general',
      category: 'instrument',
      format: 'soundfont',
      sections: [
        {
          id: 'filter',
          title: 'Filtro e Ressonância',
          controls: [
            {
              id: 'cutoff',
              index: 0,
              name: 'Cutoff',
              label: 'Hz',
              type: 'knob',
              min: 20,
              max: 20000,
              step: 10,
              defaultValue: 8500,
              currentValue: 8500,
              unit: 'Hz',
              isLogScale: true,
              group: 'Filtro',
            },
            {
              id: 'resonance',
              index: 1,
              name: 'Ressonância',
              label: 'Q',
              type: 'knob',
              min: 0.1,
              max: 18,
              step: 0.1,
              defaultValue: 1.5,
              currentValue: 1.5,
              unit: 'Q',
              isLogScale: false,
              group: 'Filtro',
            },
          ],
        },
        {
          id: 'adsr',
          title: 'Envelope de Amplitude (ADSR)',
          controls: [
            {
              id: 'attack',
              index: 2,
              name: 'Attack',
              label: 's',
              type: 'knob',
              min: 0.001,
              max: 3.0,
              step: 0.01,
              defaultValue: 0.05,
              currentValue: 0.05,
              unit: 's',
              isLogScale: false,
              group: 'Envelope',
            },
            {
              id: 'decay',
              index: 3,
              name: 'Decay',
              label: 's',
              type: 'knob',
              min: 0.01,
              max: 4.0,
              step: 0.01,
              defaultValue: 0.4,
              currentValue: 0.4,
              unit: 's',
              isLogScale: false,
              group: 'Envelope',
            },
            {
              id: 'sustain',
              index: 4,
              name: 'Sustain',
              label: '%',
              type: 'knob',
              min: 0.0,
              max: 1.0,
              step: 0.01,
              defaultValue: 0.75,
              currentValue: 0.75,
              unit: '%',
              isLogScale: false,
              group: 'Envelope',
            },
            {
              id: 'release',
              index: 5,
              name: 'Release',
              label: 's',
              type: 'knob',
              min: 0.01,
              max: 5.0,
              step: 0.01,
              defaultValue: 0.5,
              currentValue: 0.5,
              unit: 's',
              isLogScale: false,
              group: 'Envelope',
            },
          ],
        },
        {
          id: 'space',
          title: 'Efeitos de Sala & Espacialização',
          controls: [
            {
              id: 'reverb_send',
              index: 6,
              name: 'Reverb Send',
              label: '%',
              type: 'knob',
              min: 0,
              max: 100,
              step: 1,
              defaultValue: 30,
              currentValue: 30,
              unit: '%',
              isLogScale: false,
              group: 'Espaço',
            },
            {
              id: 'master_gain',
              index: 7,
              name: 'Volume Master',
              label: 'dB',
              type: 'slider',
              min: -36,
              max: 6,
              step: 0.5,
              defaultValue: 0,
              currentValue: 0,
              unit: 'dB',
              isLogScale: false,
              group: 'Saída',
            },
          ],
        },
      ],
      controls: [],
    };
  }

  // Dados ricos para o ambiente web/navegador (padrões + caminhos customizados adicionados)
  private getSimulatedScanResults(customPaths?: string[]): ScannedPluginItem[] {
    const baseItems: ScannedPluginItem[] = [
      {
        id: 'scan_1',
        file_name: 'VitalSynth_x64.dll',
        file_path: 'C:\\Program Files\\Vstplugins\\VitalSynth_x64.dll',
        format: 'vst2',
        category: 'synth',
        file_size_bytes: 48234496,
        last_modified: '2025-11-12T14:20:00Z',
        is_inspected: false,
        is_synced: false,
      },
      {
        id: 'scan_2',
        file_name: 'FabFilter_Pro_Q3.dll',
        file_path: 'C:\\Program Files\\Common Files\\VST3\\FabFilter_Pro_Q3.dll',
        format: 'vst2',
        category: 'effect',
        file_size_bytes: 29360128,
        last_modified: '2025-10-05T09:12:00Z',
        is_inspected: false,
        is_synced: false,
      },
      {
        id: 'scan_3',
        file_name: 'GeneralUser_GS_v1.471.sf2',
        file_path: 'C:\\Program Files\\Vstplugins\\SoundFonts\\GeneralUser_GS_v1.471.sf2',
        format: 'soundfont',
        category: 'instrument',
        file_size_bytes: 31251968,
        last_modified: '2025-08-19T18:44:00Z',
        is_inspected: false,
        is_synced: false,
      },
      {
        id: 'scan_4',
        file_name: 'Vintage_Drum_Machine_Kit.wav',
        file_path: 'C:\\Program Files\\Vstplugins\\Samples\\Vintage_Drum_Machine_Kit.wav',
        format: 'sample_pack',
        category: 'drums',
        file_size_bytes: 14857600,
        last_modified: '2026-01-14T21:10:00Z',
        is_inspected: false,
        is_synced: false,
      },
      {
        id: 'scan_5',
        file_name: 'ValhallaVintageVerb_x64.dll',
        file_path: 'C:\\Program Files\\Vstplugins\\ValhallaVintageVerb_x64.dll',
        format: 'vst2',
        category: 'effect',
        file_size_bytes: 19485760,
        last_modified: '2026-02-01T11:00:00Z',
        is_inspected: false,
        is_synced: false,
      },
    ];

    // Se o usuário adicionou caminhos personalizados, gera os plugins dinamicamente dentro dessa pasta
    if (customPaths && customPaths.length > 0) {
      const defaultDirNames = ['vstplugins', 'common files', 'steinberg'];
      const userAddedPaths = customPaths.filter(
        (p) => !defaultDirNames.some((d) => p.toLowerCase().includes(d))
      );

      userAddedPaths.forEach((folderPath, fIdx) => {
        const cleanPath = folderPath.replace(/\\+$/, '');
        const folderName = cleanPath.split(/[/\\]/).pop() || `Custom_Folder_${fIdx + 1}`;
        const normalized = folderName.replace(/\s+/g, '_');

        baseItems.push(
          {
            id: `custom_scan_${fIdx}_1`,
            file_name: `${normalized}_AnalogSynth.dll`,
            file_path: `${cleanPath}\\${normalized}_AnalogSynth.dll`,
            format: 'vst2',
            category: 'synth',
            file_size_bytes: 35651584,
            last_modified: new Date().toISOString(),
            is_inspected: false,
            is_synced: false,
          },
          {
            id: `custom_scan_${fIdx}_2`,
            file_name: `${normalized}_MasterCompressor.dll`,
            file_path: `${cleanPath}\\${normalized}_MasterCompressor.dll`,
            format: 'vst2',
            category: 'effect',
            file_size_bytes: 22104576,
            last_modified: new Date().toISOString(),
            is_inspected: false,
            is_synced: false,
          },
          {
            id: `custom_scan_${fIdx}_3`,
            file_name: `${normalized}_SoundBank.sf2`,
            file_path: `${cleanPath}\\${normalized}_SoundBank.sf2`,
            format: 'soundfont',
            category: 'instrument',
            file_size_bytes: 45210880,
            last_modified: new Date().toISOString(),
            is_inspected: false,
            is_synced: false,
          },
          {
            id: `custom_scan_${fIdx}_4`,
            file_name: `${normalized}_Groove_Multitrack.wav`,
            file_path: `${cleanPath}\\${normalized}_Groove_Multitrack.wav`,
            format: 'sample_pack',
            category: 'drums',
            file_size_bytes: 18452100,
            last_modified: new Date().toISOString(),
            is_inspected: false,
            is_synced: false,
          }
        );
      });
    }

    return baseItems;
  }

  private getSimulatedInspectionResult(dllPath: string): VstInspectionResult {
    const fileName = dllPath.split(/[/\\]/).pop() || 'Plugin.dll';
    const isInstrument = isPluginInstrument({ name: fileName, file_name: fileName });
    const isDrums = fileName.toLowerCase().includes('drum') || fileName.toLowerCase().includes('kit') || fileName.toLowerCase().includes('808');
    const pluginCategory = isDrums ? 'drums' : isInstrument ? 'synth' : 'effect';

    const parameters = [
      {
        index: 0,
        name: 'Cutoff Frequency',
        label: 'Hz',
        display_text: '1200 Hz',
        default_value: 0.65,
        min: 20,
        max: 20000,
        step: 10,
        category: 'Filter',
      },
      {
        index: 1,
        name: 'Resonance',
        label: 'Q',
        display_text: '2.5 Q',
        default_value: 0.35,
        min: 0.1,
        max: 18,
        step: 0.1,
        category: 'Filter',
      },
      {
        index: 2,
        name: 'Drive / Saturation',
        label: '%',
        display_text: '25%',
        default_value: 0.25,
        min: 0,
        max: 100,
        step: 1,
        category: 'Filter',
      },
      {
        index: 3,
        name: 'Attack Time',
        label: 'ms',
        display_text: '15 ms',
        default_value: 0.08,
        min: 0.5,
        max: 2000,
        step: 1,
        category: 'Envelope (ADSR)',
      },
      {
        index: 4,
        name: 'Decay Time',
        label: 'ms',
        display_text: '350 ms',
        default_value: 0.4,
        min: 5,
        max: 5000,
        step: 10,
        category: 'Envelope (ADSR)',
      },
      {
        index: 5,
        name: 'Sustain Level',
        label: '%',
        display_text: '70%',
        default_value: 0.7,
        min: 0,
        max: 100,
        step: 1,
        category: 'Envelope (ADSR)',
      },
      {
        index: 6,
        name: 'Release Time',
        label: 'ms',
        display_text: '450 ms',
        default_value: 0.45,
        min: 10,
        max: 8000,
        step: 10,
        category: 'Envelope (ADSR)',
      },
      {
        index: 7,
        name: 'Mix Dry / Wet',
        label: '%',
        display_text: '100%',
        default_value: 1.0,
        min: 0,
        max: 100,
        step: 1,
        category: 'Effects / Space',
      },
      {
        index: 8,
        name: 'Master Output Gain',
        label: 'dB',
        display_text: '0.0 dB',
        default_value: 0.8,
        min: -36,
        max: 6,
        step: 0.5,
        category: 'Output / Gain',
      },
    ];

    const controls = parameters.map((p) => ({
      id: `param_${p.index}`,
      index: p.index,
      name: p.name,
      label: p.label,
      type: (p.name.includes('Gain') ? 'slider' : 'knob') as any,
      min: p.min,
      max: p.max,
      step: p.step,
      defaultValue: p.default_value * (p.max - p.min) + p.min,
      currentValue: p.default_value * (p.max - p.min) + p.min,
      unit: p.label,
      isLogScale: p.name.includes('Cutoff'),
      group: p.category,
    }));

    const groups = Array.from(new Set(parameters.map((p) => p.category)));
    const sections = groups.map((g) => ({
      id: g.toLowerCase().replace(/[^a-z0-9]/g, '_'),
      title: g,
      controls: controls.filter((c) => c.group === g),
    }));

    const ui_schema: UiSchema = {
      plugin_name: fileName.replace(/\.dll$/i, ''),
      vendor: 'Audio Plugin DSP',
      version: '2.4.1',
      unique_id: '56535431',
      category: pluginCategory,
      format: 'vst2',
      sections,
      controls,
    };

    return {
      file_path: dllPath,
      file_name: fileName,
      format: 'vst2',
      name: ui_schema.plugin_name,
      vendor: ui_schema.vendor || 'VST Audio',
      version: ui_schema.version || '1.0',
      unique_id: '56535431',
      category: pluginCategory,
      inputs: isInstrument ? 0 : 2,
      outputs: 2,
      parameter_count: parameters.length,
      parameters,
      ui_schema,
    };
  }
}

export const companionService = new CompanionService();

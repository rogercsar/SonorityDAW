import {
  ScannedPluginItem,
  VstInspectionResult,
  UiSchema,
  ScanOptions,
  isPluginInstrument,
  NativeDeviceInfo,
  NativeAudioSettings,
  NativeEngineStatus,
  NativeWsMessage,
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
  private ws: WebSocket | null = null;
  private wsConnecting = false;
  private wsSubscribers = new Set<(msg: NativeWsMessage) => void>();
  private currentNativeStatus: NativeEngineStatus | null = null;
  private pendingInputChannel: number | null = null;
  private pendingDirectMonitoring: boolean | null = null;
  private recordingResolve: ((data: number[]) => void) | null = null;
  private recordingChannelsResolve: ((result: { mono: number[]; channels: number[][] }) => void) | null = null;
  private tauriMeterTimer: number | null = null;
  private tauriMeterInFlight = false;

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

    // Se já testou e não encontrou, evita polling repetido a menos que forceCheck seja true
    if (!forceCheck && this.daemonTested && !this.daemonAvailable) {
      const result = {
        connected: false,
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
        if (!this.daemonAvailable) {
          this.cachedPaths = null;
        }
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
      connected: false,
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

    if (!this.daemonAvailable) {
      await this.checkConnection(true);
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

    // Caminhos padrão de referência do Windows e macOS (não cachear para permitir reconexão ao Companion)
    return [
      'C:\\Program Files\\Vstplugins',
      'C:\\Program Files\\Common Files\\VST3',
      'C:\\Program Files\\Steinberg\\Vstplugins',
      'C:\\Program Files (x86)\\Vstplugins',
      'C:\\Program Files\\Common Files\\Steinberg\\VST2',
    ];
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

    if (!this.daemonAvailable) {
      await this.checkConnection(true);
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
   * Suporta configuração rígida de áudio (44.1kHz / 48kHz, buffer 512) e chunk de preset
   */
  async inspectVstDll(
    dllPath: string,
    options?: {
      presetChunkBase64?: string;
      sampleRate?: number;
      blockSize?: number;
    }
  ): Promise<VstInspectionResult> {
    const sampleRate = options?.sampleRate || 44100;
    const blockSize = options?.blockSize || 512;
    const presetChunkBase64 = options?.presetChunkBase64;

    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<VstInspectionResult>('inspect_vst_dll', {
          dllPath,
          presetChunkBase64,
          sampleRate,
          blockSize,
        });
      } catch (err) {
        console.error('Falha ao inspecionar VST via Tauri:', err);
        throw new Error(String(err));
      }
    }

    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/inspect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: dllPath,
            preset_chunk_base64: presetChunkBase64,
            sample_rate: sampleRate,
            block_size: blockSize,
          }),
        });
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
   * Obtém o chunk de estado atual do VST carregado
   */
  async getVstChunk(sessionId: string): Promise<string> {
    if (this.isTauriAvailable()) {
      return await window.__TAURI__!.invoke<string>('vst_get_chunk', { sessionId });
    }
    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      const res = await fetch(`${LOCAL_BRIDGE_URL}/api/vst/chunk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const data = await res.json();
      return data.chunk_base64 || '';
    }
    return '';
  }

  /**
   * Aplica um chunk de estado bruto / preset salvo no plugin VST
   */
  async setVstChunk(sessionId: string, chunkBase64: string): Promise<void> {
    if (this.isTauriAvailable()) {
      await window.__TAURI__!.invoke('vst_set_chunk', { sessionId, chunkBase64 });
      return;
    }
    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      await fetch(`${LOCAL_BRIDGE_URL}/api/vst/chunk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, chunk_base64: chunkBase64 }),
      });
    }
  }

  /**
   * Processa bloco de áudio estéreo em ponto flutuante de 32 bits através do VST
   */
  async processVstAudioBlock(
    sessionId: string,
    inputLeft: number[],
    inputRight: number[]
  ): Promise<{ left_channel: number[]; right_channel: number[]; peak_db: number }> {
    if (this.isTauriAvailable()) {
      return await window.__TAURI__!.invoke('vst_process_block', {
        sessionId,
        inputLeft,
        inputRight,
      });
    }

    if (this.daemonAvailable) {
      const res = await fetch(`${LOCAL_BRIDGE_URL}/api/vst/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          input_left: inputLeft,
          input_right: inputRight,
        }),
      });
      return await res.json();
    }
    return { left_channel: inputLeft, right_channel: inputRight, peak_db: -96 };
  }

  // ════════════════════════════════════════════════════════════════════════════
  // ── MOTOR DE ÁUDIO NATIVO DE ULTRA-BAIXA LATÊNCIA (ASIO / WASAPI / COREAUDIO)
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Conecta o cliente WebSocket local (127.0.0.1:4849) apenas se o Companion App estiver ativo
   */
  async initWebSocket(forceCheck = false): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return true;
    }
    // Só tenta conectar WebSocket se comprovado que o daemon ou Tauri estão ativos
    if (!this.daemonAvailable && !this.isTauriAvailable()) {
      if (!forceCheck) {
        return false;
      }
      const conn = await this.checkConnection(true);
      if (conn.mode === 'simulation' || !this.daemonAvailable) {
        return false;
      }
    }

    this.wsConnecting = true;

    try {
      const wsUrl = 'ws://127.0.0.1:4849';
      const socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        this.ws = socket;
        this.wsConnecting = false;
        console.info('[CompanionService] Conectado ao WebSocket de Áudio Nativo (ws://127.0.0.1:4849)');
        this.sendWsMessage({ type: 'get_status' });
        if (this.pendingInputChannel !== null) {
          this.sendWsMessage({
            type: 'set_input_channel',
            input_channel: this.pendingInputChannel,
            channel: this.pendingInputChannel,
          });
        }
        if (this.pendingDirectMonitoring !== null) {
          this.sendWsMessage({
            type: 'set_direct_monitoring',
            enabled: this.pendingDirectMonitoring,
          });
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as NativeWsMessage;
          if (msg.type === 'status') {
            this.currentNativeStatus = {
              is_running: Boolean(msg.is_running),
              active_host: msg.active_host || 'Desconhecido',
              active_output_device: msg.active_output_device || 'Nenhum',
              active_input_device: msg.active_input_device || 'Nenhum',
              sample_rate: msg.sample_rate || 48000,
              buffer_size: msg.buffer_size || 128,
              latency_ms: msg.latency_ms || 2.6,
              output_peak_db: msg.output_peak_db ?? -96,
              input_peak_db: msg.input_peak_db ?? -96,
              direct_monitoring: Boolean(msg.direct_monitoring),
            };
          } else if (msg.type === 'recording_finished') {
            if (this.recordingResolve) {
              this.recordingResolve(msg.audio_data || []);
              this.recordingResolve = null;
            }
            if (this.recordingChannelsResolve) {
              this.recordingChannelsResolve({
                mono: msg.audio_data || [],
                channels: Array.isArray(msg.channels) ? msg.channels : [],
              });
              this.recordingChannelsResolve = null;
            }
          }
          this.wsSubscribers.forEach((cb) => {
            try {
              cb(msg);
            } catch (err) {
              console.error('[CompanionService] Erro no subscriber:', err);
            }
          });
        } catch {
          // ignore
        }
      };

      socket.onclose = () => {
        this.ws = null;
        this.wsConnecting = false;
      };

      socket.onerror = () => {
        this.wsConnecting = false;
        this.daemonAvailable = false;
      };

      return true;
    } catch {
      this.wsConnecting = false;
      return false;
    }
  }

  private startTauriMeterPolling() {
    if (!this.isTauriAvailable() || this.tauriMeterTimer !== null || typeof window === 'undefined') return;
    this.tauriMeterTimer = window.setInterval(async () => {
      if (this.tauriMeterInFlight || this.wsSubscribers.size === 0) return;
      this.tauriMeterInFlight = true;
      try {
        const status = await window.__TAURI__!.invoke<NativeEngineStatus>('get_native_audio_status');
        if (status) {
          this.currentNativeStatus = status;
          const msg: NativeWsMessage = {
            type: 'meter',
            ...status,
          };
          this.wsSubscribers.forEach((cb) => {
            try {
              cb(msg);
            } catch {}
          });
        }
      } catch {
        // Ignora erro transitório de IPC
      } finally {
        this.tauriMeterInFlight = false;
      }
    }, 40);
  }

  private stopTauriMeterPollingIfIdle() {
    if (this.wsSubscribers.size === 0 && this.tauriMeterTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.tauriMeterTimer);
      this.tauriMeterTimer = null;
    }
  }

  /**
   * Assina atualizações de telemetria, medidores VU e status do motor de áudio nativo
   */
  onNativeWsMessage(callback: (msg: NativeWsMessage) => void): () => void {
    this.wsSubscribers.add(callback);
    if (this.isTauriAvailable()) {
      this.startTauriMeterPolling();
    }
    if (this.currentNativeStatus) {
      callback({
        type: 'status',
        ...this.currentNativeStatus,
      });
    }
    return () => {
      this.wsSubscribers.delete(callback);
      this.stopTauriMeterPollingIfIdle();
    };
  }

  private sendWsMessage(payload: any): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  /**
   * Lista interfaces de áudio físicas e drivers (ASIO, WASAPI, CoreAudio, ALSA)
   */
  async getNativeAudioDevices(): Promise<NativeDeviceInfo[]> {
    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<NativeDeviceInfo[]>('get_native_audio_devices');
      } catch (err) {
        console.warn('Erro ao obter dispositivos nativos via Tauri:', err);
      }
    }

    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/native/devices`).catch(() => null);
        if (res && res.ok) {
          const data = await res.json();
          if (data.devices && Array.isArray(data.devices)) {
            return data.devices;
          }
        }
      } catch {
        // fallback
      }
    }

    // Catálogo padrão de dispositivos de estúdio (ASIO, WASAPI, CoreAudio)
    return [
      {
        id: 'ASIO:Behringer UMC ASIO Driver',
        name: 'Behringer UMC ASIO Driver (UMC404HD / UMC202HD)',
        host_api: 'ASIO',
        is_default_input: true,
        is_default_output: true,
        max_input_channels: 4,
        max_output_channels: 4,
        default_sample_rate: 48000,
        supported_sample_rates: [44100, 48000, 96000, 192000],
        supported_buffer_sizes: [64, 128, 256, 512],
      },
      {
        id: 'ASIO:Focusrite USB ASIO',
        name: 'Focusrite USB ASIO (Scarlett 2i2 / 4i4 / Solo)',
        host_api: 'ASIO',
        is_default_input: false,
        is_default_output: false,
        max_input_channels: 2,
        max_output_channels: 2,
        default_sample_rate: 48000,
        supported_sample_rates: [44100, 48000, 88200, 96000, 192000],
        supported_buffer_sizes: [64, 128, 256, 512, 1024],
      },
      {
        id: 'ASIO:ASIO4ALL v2',
        name: 'ASIO4ALL v2 (Universal Low-Latency Driver)',
        host_api: 'ASIO',
        is_default_input: false,
        is_default_output: false,
        max_input_channels: 2,
        max_output_channels: 2,
        default_sample_rate: 44100,
        supported_sample_rates: [44100, 48000, 96000],
        supported_buffer_sizes: [128, 256, 512],
      },
      {
        id: 'WASAPI:Alto-falantes (Realtek High Definition Audio)',
        name: 'Alto-falantes (Realtek High Definition Audio Exclusive)',
        host_api: 'WASAPI',
        is_default_input: false,
        is_default_output: true,
        max_input_channels: 0,
        max_output_channels: 2,
        default_sample_rate: 48000,
        supported_sample_rates: [44100, 48000],
        supported_buffer_sizes: [128, 256, 512],
      },
      {
        id: 'CoreAudio:Built-in Output',
        name: 'CoreAudio Built-in Studio Output (macOS)',
        host_api: 'CoreAudio',
        is_default_input: false,
        is_default_output: true,
        max_input_channels: 0,
        max_output_channels: 2,
        default_sample_rate: 48000,
        supported_sample_rates: [44100, 48000, 96000],
        supported_buffer_sizes: [64, 128, 256, 512],
      },
    ];
  }

  /**
   * Inicializa o motor de áudio nativo de hardware com buffer ultra-baixo (128 / 256 samples)
   */
  async startNativeAudio(settings: NativeAudioSettings): Promise<NativeEngineStatus> {
    if (this.isTauriAvailable()) {
      try {
        const status = await window.__TAURI__!.invoke<NativeEngineStatus>('start_native_audio_engine', { settings });
        this.currentNativeStatus = status;
        this.initWebSocket(false);
        return status;
      } catch (err) {
        console.error('Falha ao iniciar motor nativo via Tauri:', err);
      }
    }

    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/native/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(settings),
        });
        if (res.ok) {
          const status = await res.json();
          this.currentNativeStatus = status;
          return status;
        }
      } catch {
        // fallback via WebSocket
        this.sendWsMessage({
          type: 'configure_driver',
          host_api: settings.host_api,
          output_device_name: settings.output_device_name,
          input_device_name: settings.input_device_name,
          sample_rate: settings.sample_rate,
          buffer_size: settings.buffer_size,
          direct_monitoring: settings.direct_monitoring,
        });
      }
    }

    // No navegador padrão sem Companion Desktop ativo, opera no modo de alta fidelidade emulado
    const latency = ((settings.buffer_size / settings.sample_rate) * 1000);
    const simulatedStatus: NativeEngineStatus = {
      is_running: true,
      active_host: settings.host_api || 'ASIO',
      active_output_device: settings.output_device_name || 'Focusrite USB ASIO',
      active_input_device: settings.input_device_name || 'Focusrite USB ASIO (Input 1-2)',
      sample_rate: settings.sample_rate,
      buffer_size: settings.buffer_size,
      latency_ms: Number(latency.toFixed(2)),
      output_peak_db: -18.5,
      input_peak_db: -24.0,
      direct_monitoring: settings.direct_monitoring,
    };
    this.currentNativeStatus = simulatedStatus;
    return simulatedStatus;
  }

  /**
   * Encerra streams de áudio do driver de hardware
   */
  async stopNativeAudio(): Promise<void> {
    if (this.isTauriAvailable()) {
      try {
        await window.__TAURI__!.invoke('stop_native_audio_engine');
      } catch (err) {
        console.warn(err);
      }
    }
    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      await fetch(`${LOCAL_BRIDGE_URL}/api/native/stop`, { method: 'POST' }).catch(() => null);
    }
    if (this.currentNativeStatus) {
      this.currentNativeStatus.is_running = false;
    }
  }

  /**
   * Obtém o status em tempo real do motor de áudio nativo
   */
  async getNativeAudioStatus(): Promise<NativeEngineStatus> {
    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<NativeEngineStatus>('get_native_audio_status');
      } catch (err) {
        console.warn(err);
      }
    }
    if (!this.daemonAvailable) {
      await this.checkConnection(true);
    }

    if (this.daemonAvailable) {
      try {
        const res = await fetch(`${LOCAL_BRIDGE_URL}/api/native/status`).catch(() => null);
        if (res && res.ok) {
          return await res.json();
        }
      } catch {
        // fallback
      }
    }
    return this.currentNativeStatus || {
      is_running: false,
      active_host: 'Inativo',
      active_output_device: 'Nenhum',
      active_input_device: 'Nenhum',
      sample_rate: 48000,
      buffer_size: 128,
      latency_ms: 2.67,
      output_peak_db: -96,
      input_peak_db: -96,
      direct_monitoring: false,
    };
  }

  /**
   * Dispara nota MIDI diretamente no hardware de áudio nativo via WebSocket / Tauri IPC
   */
  sendNativeMidiNoteOn(note: number, velocity = 100, trackId?: string): void {
    const sent = this.sendWsMessage({
      type: 'midi_note_on',
      note,
      velocity,
      track_id: trackId,
    });

    if (!sent && this.isTauriAvailable()) {
      window.__TAURI__!.invoke('trigger_native_midi_note_on', { note, velocity }).catch(() => null);
    }
  }

  /**
   * Finaliza nota MIDI no hardware nativo
   */
  sendNativeMidiNoteOff(note: number, trackId?: string): void {
    const sent = this.sendWsMessage({
      type: 'midi_note_off',
      note,
      track_id: trackId,
    });

    if (!sent && this.isTauriAvailable()) {
      window.__TAURI__!.invoke('trigger_native_midi_note_off', { note }).catch(() => null);
    }
  }

  /**
   * Envia modulação de Pitch Bend ao motor nativo
   */
  sendNativePitchBend(value: number, trackId?: string): void {
    this.sendWsMessage({
      type: 'pitch_bend',
      value,
      track_id: trackId,
    });
  }

  /**
   * Silenciamento geral de emergência (MIDI Panic)
   */
  sendNativePanic(): void {
    this.sendWsMessage({ type: 'panic' });
    if (this.isTauriAvailable()) {
      // Para todas as notas
      for (let n = 0; n < 128; n++) {
        window.__TAURI__!.invoke('trigger_native_midi_note_off', { note: n }).catch(() => null);
      }
    }
  }

  /**
   * Liga ou desliga o Direct Monitoring (retorno sem atraso direto para os fones)
   */
  async setDirectMonitoring(enabled: boolean): Promise<void> {
    this.pendingDirectMonitoring = enabled;
    const sent = this.sendWsMessage({ type: 'set_direct_monitoring', enabled });
    if (!sent && this.daemonAvailable) {
      fetch(`${LOCAL_BRIDGE_URL}/api/native/direct_monitoring`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }).catch(() => null);
    }
    if (this.isTauriAvailable()) {
      await window.__TAURI__!.invoke('set_native_direct_monitoring', { enabled }).catch(() => null);
    }
    if (this.currentNativeStatus) {
      this.currentNativeStatus.direct_monitoring = enabled;
    }
  }

  /**
   * Seleciona o canal físico ativo (0=In 1, 1=In 2, 2=In 3, 3=In 4, -1=Estéreo) para monitoramento e gravação
   */
  setNativeInputChannel(inputChannel?: number): void {
    const ch = typeof inputChannel === 'number' ? inputChannel : -1;
    this.pendingInputChannel = ch;
    this.sendWsMessage({
      type: 'set_input_channel',
      input_channel: ch,
      channel: ch,
    });
    if (this.isTauriAvailable()) {
      window.__TAURI__!.invoke('set_native_input_channel', { inputChannel: ch }).catch(() => null);
    }
  }

  /**
   * Inicia gravação física de microfone/instrumentos direto na placa de som
   */
  async startNativeRecording(inputChannel?: number): Promise<void> {
    this.sendWsMessage({
      type: 'start_recording',
      input_channel: inputChannel ?? 0,
      channel: inputChannel ?? 0,
    });
    if (this.isTauriAvailable()) {
      await window.__TAURI__!.invoke('start_native_recording', {
        inputChannel: inputChannel ?? 0,
      }).catch(() => null);
    }
  }

  /**
   * Conclui a gravação física e captura o buffer de áudio em ponto flutuante de 32 bits
   */
  async stopNativeRecording(): Promise<number[]> {
    if (this.isTauriAvailable()) {
      try {
        return await window.__TAURI__!.invoke<number[]>('stop_native_recording');
      } catch (err) {
        console.warn('Erro ao finalizar gravação nativa:', err);
      }
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return new Promise<number[]>((resolve) => {
        this.recordingResolve = resolve;
        this.sendWsMessage({ type: 'stop_recording' });
        setTimeout(() => {
          if (this.recordingResolve) {
            this.recordingResolve([]);
            this.recordingResolve = null;
          }
        }, 4000);
      });
    }
    return [];
  }

  /**
   * Conclui a gravação física e retorna todos os canais gravados separadamente
   */
  async stopNativeRecordingMultichannel(): Promise<{ mono: number[]; channels: number[][] }> {
    if (this.isTauriAvailable()) {
      try {
        const channels = await window.__TAURI__!.invoke<number[][]>('stop_native_recording_multichannel');
        return { mono: channels[0] || [], channels: Array.isArray(channels) ? channels : [] };
      } catch (err) {
        console.warn('Erro ao finalizar gravação nativa multicanal:', err);
        const mono = await this.stopNativeRecording();
        return { mono, channels: [] };
      }
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return new Promise<{ mono: number[]; channels: number[][] }>((resolve) => {
        this.recordingChannelsResolve = resolve;
        this.sendWsMessage({ type: 'stop_recording' });
        setTimeout(() => {
          if (this.recordingChannelsResolve) {
            this.recordingChannelsResolve({ mono: [], channels: [] });
            this.recordingChannelsResolve = null;
          }
        }, 4000);
      });
    }
    return { mono: [], channels: [] };
  }

  /**
   * Conclui a gravação nativa no Desktop salvando arquivos WAV 32-bit Float diretamente no disco (padrão REAPER)
   */
  async stopNativeRecordingWavs(): Promise<{ wavPaths: string[]; sampleRate: number }> {
    if (this.isTauriAvailable()) {
      try {
        const res = await window.__TAURI__!.invoke<[string[], number]>('stop_native_recording_wavs');
        return {
          wavPaths: Array.isArray(res?.[0]) ? res[0] : [],
          sampleRate: typeof res?.[1] === 'number' ? res[1] : 48000,
        };
      } catch (err) {
        console.warn('Erro ao finalizar gravação nativa WAV:', err);
      }
    }
    return { wavPaths: [], sampleRate: 48000 };
  }

  /**
   * Carrega um instrumento virtual (VST2 .dll ou SoundFont .sf2) diretamente no canal nativo
   */
  async loadTrackInstrument(
    trackId: string,
    filePath: string,
    format: string,
    sampleRate = 48000
  ): Promise<{ ok: boolean; name?: string; error?: string }> {
    if (!this.isTauriAvailable()) {
      return { ok: false, error: 'Disponível no aplicativo Desktop Tauri.' };
    }
    try {
      const name = await window.__TAURI__!.invoke<string>('load_track_instrument', {
        trackId,
        filePath,
        format,
        sampleRate,
      });
      return { ok: true, name };
    } catch (err: any) {
      return { ok: false, error: typeof err === 'string' ? err : (err?.message || 'Erro ao carregar instrumento') };
    }
  }

  async unloadTrackInstrument(trackId: string): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('unload_track_instrument', { trackId }).catch(() => null);
  }

  async sendTrackMidi(trackId: string, status: number, data1: number, data2: number): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('send_track_midi', { trackId, status, data1, data2 }).catch(() => null);
  }

  async setTrackInstrumentParam(trackId: string, index: number, value: number): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('set_track_instrument_param', { trackId, index, value }).catch(() => null);
  }

  async setTrackInstrumentMix(
    trackId: string,
    volume: number,
    pan: number,
    muted: boolean,
    enabled: boolean
  ): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('set_track_instrument_mix', {
      trackId,
      volume,
      pan,
      muted,
      enabled,
    }).catch(() => null);
  }

  private lastInstrumentPeaks: Record<string, number> = {};
  private lastInstrumentPeaksAt = 0;
  private instrumentPeaksInFlight: Promise<Record<string, number>> | null = null;

  async getTrackInstrumentPeaks(): Promise<Record<string, number>> {
    if (!this.isTauriAvailable()) return {};
    const now = performance.now();
    if (now - this.lastInstrumentPeaksAt < 60) {
      return this.lastInstrumentPeaks;
    }
    if (this.instrumentPeaksInFlight) {
      return this.instrumentPeaksInFlight;
    }
    this.instrumentPeaksInFlight = (async () => {
      try {
        const res = await window.__TAURI__!.invoke<Record<string, number>>('get_track_instrument_peaks');
        this.lastInstrumentPeaks = res || {};
        this.lastInstrumentPeaksAt = performance.now();
        return this.lastInstrumentPeaks;
      } catch {
        return {};
      } finally {
        this.instrumentPeaksInFlight = null;
      }
    })();
    return this.instrumentPeaksInFlight;
  }

  async getTrackInstrumentDebug(trackId: string): Promise<{
    backend: string;
    render_calls: number;
    midi_rx_count: number;
    last_peak: number;
    last_error?: string | null;
  } | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      return await window.__TAURI__!.invoke('get_track_instrument_debug', { trackId });
    } catch {
      return null;
    }
  }

  async startInstrumentRecording(trackIds: string[]): Promise<void> {
    if (!this.isTauriAvailable() || trackIds.length === 0) return;
    await window.__TAURI__!.invoke('start_instrument_recording', { trackIds }).catch(() => null);
  }

  async stopInstrumentRecordingWavs(trackIds: string[]): Promise<Record<string, string>> {
    if (!this.isTauriAvailable() || trackIds.length === 0) return {};
    try {
      const res = await window.__TAURI__!.invoke<Record<string, string>>('stop_instrument_recording_wavs', { trackIds });
      return res || {};
    } catch {
      return {};
    }
  }

  async openTrackInstrumentEditor(trackId: string, pluginName?: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.isTauriAvailable()) {
      return { ok: false, error: 'Disponível apenas no aplicativo Desktop.' };
    }
    try {
      await window.__TAURI__!.invoke('open_track_instrument_editor', {
        trackId,
        pluginName: pluginName || null,
      });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: typeof err === 'string' ? err : (err?.message || 'Falha ao abrir janela do plugin') };
    }
  }

  // ==================== EFEITOS VST DE ENTRADA (GUITARRA / ÁUDIO AO VIVO) ====================

  async loadTrackVstFx(
    trackId: string,
    filePath: string,
    format: string,
    sampleRate = 48000,
    slotIndex = 0
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    if (!this.isTauriAvailable()) {
      return { ok: false, error: 'Disponível apenas no aplicativo Desktop.' };
    }
    try {
      const msg = await window.__TAURI__!.invoke<string>('load_track_vst_fx', {
        trackId,
        filePath,
        format,
        sampleRate,
        slotIndex,
      });
      return { ok: true, message: msg };
    } catch (err: any) {
      return { ok: false, error: typeof err === 'string' ? err : (err?.message || 'Falha ao carregar efeito VST') };
    }
  }

  async unloadTrackVstFx(trackId: string, slotIndex?: number): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('unload_track_vst_fx', { trackId, slotIndex: slotIndex ?? null }).catch(() => null);
  }

  async setTrackVstFxEnabled(trackId: string, enabled: boolean, slotIndex = 0): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('set_track_vst_fx_enabled', { trackId, enabled, slotIndex }).catch(() => null);
  }

  async setTrackVstFxParam(trackId: string, index: number, value: number, slotIndex = 0): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('set_track_vst_fx_param', { trackId, index, value, slotIndex }).catch(() => null);
  }

  async openTrackVstFxEditor(trackId: string, pluginName?: string, slotIndex = 0): Promise<{ ok: boolean; error?: string }> {
    if (!this.isTauriAvailable()) {
      return { ok: false, error: 'Disponível apenas no aplicativo Desktop.' };
    }
    try {
      await window.__TAURI__!.invoke('open_track_vst_fx_editor', {
        trackId,
        pluginName: pluginName || null,
        slotIndex,
      });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: typeof err === 'string' ? err : (err?.message || 'Falha ao abrir interface do efeito VST') };
    }
  }

  async processWavWithTrackVstFx(trackId: string, wavPath: string): Promise<string> {
    if (!this.isTauriAvailable()) return wavPath;
    try {
      const res = await window.__TAURI__!.invoke<string>('process_wav_with_track_vst_fx', {
        trackId,
        wavPath,
      });
      return res || wavPath;
    } catch (err) {
      console.warn('[CompanionService] Falha ao processar WAV com VST FX:', err);
      return wavPath;
    }
  }

  async setActiveMonitoringTracks(trackIds: string[]): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('set_active_monitoring_tracks', { trackIds }).catch(() => null);
  }

  async getNativeInputPitch(): Promise<{ freq: number; note: string; cents: number; clarity: number } | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      return await window.__TAURI__!.invoke('get_native_input_pitch');
    } catch {
      return null;
    }
  }

  async getTrackInstrumentState(trackId: string): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const res = await window.__TAURI__!.invoke<string>('get_track_instrument_state', { trackId });
      return res || null;
    } catch {
      return null;
    }
  }

  async setTrackInstrumentState(trackId: string, stateB64: string): Promise<void> {
    if (!this.isTauriAvailable() || !stateB64) return;
    await window.__TAURI__!.invoke('set_track_instrument_state', { trackId, stateB64 }).catch(() => null);
  }

  async getTrackVstFxState(trackId: string, slotIndex = 0): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const res = await window.__TAURI__!.invoke<string>('get_track_vst_fx_state', { trackId, slotIndex });
      return res || null;
    } catch {
      return null;
    }
  }

  async setTrackVstFxState(trackId: string, stateB64: string, slotIndex = 0): Promise<void> {
    if (!this.isTauriAvailable() || !stateB64) return;
    await window.__TAURI__!.invoke('set_track_vst_fx_state', { trackId, stateB64, slotIndex }).catch(() => null);
  }

  async syncActiveVstTracks(activeTrackIds: string[]): Promise<void> {
    if (!this.isTauriAvailable()) return;
    await window.__TAURI__!.invoke('sync_active_vst_tracks', { activeTrackIds }).catch(() => null);
  }

  async saveDesktopPluginLibrary(key: string, data: unknown): Promise<void> {
    if (!this.isTauriAvailable()) return;
    try {
      const jsonData = typeof data === 'string' ? data : JSON.stringify(data);
      await window.__TAURI__!.invoke('save_desktop_plugin_library', { key, jsonData });
    } catch {}
  }

  async loadDesktopPluginLibrary<T = unknown>(key: string): Promise<T | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const raw = await window.__TAURI__!.invoke<string>('load_desktop_plugin_library', { key });
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async getDesktopConfigPath(): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      return await window.__TAURI__!.invoke<string>('get_desktop_config_path');
    } catch {
      return null;
    }
  }

  async loadDesktopConfig(): Promise<Record<string, unknown> | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const raw = await window.__TAURI__!.invoke<string>('load_desktop_config');
      if (!raw) return null;
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  async saveDesktopConfig(config: Record<string, unknown>): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const jsonData = JSON.stringify(config, null, 2);
      return await window.__TAURI__!.invoke<string>('save_desktop_config', { jsonData });
    } catch {
      return null;
    }
  }

  async syncDesktopConfigFromStorage(): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    const keys = [
      'sonority_native_audio_settings',
      'sonority_audio_settings',
      'sonority_output_device',
      'sonority_custom_vst_paths',
      'sonority_recent_projects',
      'sonority_last_active_project',
      'sonority_ui_preferences',
    ];
    const snapshot: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (raw !== null) {
          try {
            snapshot[k] = JSON.parse(raw);
          } catch {
            snapshot[k] = raw;
          }
        }
      } catch {}
    }
    return this.saveDesktopConfig(snapshot);
  }

  async hydrateStorageFromDesktopConfig(): Promise<boolean> {
    if (!this.isTauriAvailable()) return false;
    const cfg = await this.loadDesktopConfig();
    if (!cfg) return false;
    let restored = false;
    for (const [k, v] of Object.entries(cfg)) {
      if (!k.startsWith('sonority_') || v === undefined || v === null) continue;
      try {
        if (localStorage.getItem(k) === null) {
          localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
          restored = true;
        }
      } catch {}
    }
    return restored;
  }

  async getLaunchSntFile(): Promise<string | null> {
    if (!this.isTauriAvailable()) return null;
    try {
      const res = await window.__TAURI__!.invoke<string | null>('get_launch_snt_file');
      return res || null;
    } catch {
      return null;
    }
  }

  async saveSntFile(filePath: string, jsonData: string): Promise<void> {
    if (!this.isTauriAvailable()) {
      throw new Error('saveSntFile disponível apenas no aplicativo Desktop.');
    }
    await window.__TAURI__!.invoke('save_snt_file', { filePath, jsonData });
  }

  async loadSntFile(filePath: string): Promise<string> {
    if (!this.isTauriAvailable()) {
      throw new Error('loadSntFile disponível apenas no aplicativo Desktop.');
    }
    return window.__TAURI__!.invoke<string>('load_snt_file', { filePath });
  }

  /**
   * Indica se o motor de áudio nativo de hardware está atualmente ativo
   */
  isNativeRunning(): boolean {
    return Boolean(this.currentNativeStatus?.is_running);
  }

  getCurrentNativeStatus() {
    return this.currentNativeStatus;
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

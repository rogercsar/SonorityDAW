import React, { useState, useEffect } from 'react';
import { AudioDeviceSettings } from '../../types/daw';
import { isSupabaseConfigured } from '../../services/supabase';
import {
  Sliders,
  X,
  Mic,
  Volume2,
  Database,
  Palette,
  Check,
  Zap,
  Radio,
  Headphones,
  Activity,
  Play,
  RefreshCw,
  Cpu,
} from 'lucide-react';
import { MIDIControllerSelector } from './MIDIControllerSelector';
import { companionService } from '../../services/companionService';
import { audioEngine, matchAudioDevice, isStudioAudioInterface } from '../../services/audioEngine';
import { NativeDeviceInfo, NativeEngineStatus } from '../../types/companion';

interface AudioSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AudioDeviceSettings;
  onUpdateSettings: (newSettings: AudioDeviceSettings) => void;
  selectedTrackId?: string | null;
}

export const AudioSettingsModal: React.FC<AudioSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  selectedTrackId,
}) => {
  const [activeTab, setActiveTab] = useState<'native' | 'standard' | 'midi' | 'theme'>('standard');
  const [localSettings, setLocalSettings] = useState<AudioDeviceSettings>(settings);
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Estados do Motor Nativo (ASIO / WASAPI / CoreAudio)
  const NATIVE_SETTINGS_STORAGE_KEY = 'sonority_native_audio_settings';

  const [nativeDevices, setNativeDevices] = useState<NativeDeviceInfo[]>([]);
  const [nativeStatus, setNativeStatus] = useState<NativeEngineStatus | null>(null);
  const [selectedHostApi, setSelectedHostApi] = useState<string>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.hostApi) return p.hostApi;
      }
    } catch {}
    return 'ASIO';
  });

  const [selectedNativeOut, setSelectedNativeOut] = useState<string>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.outputDeviceId && p.outputDeviceId !== 'default') return p.outputDeviceId;
        if (p.outputDevice && p.outputDevice !== 'default') return p.outputDevice;
      }
    } catch {}
    return (settings.outputDeviceId && settings.outputDeviceId !== 'default') ? settings.outputDeviceId : '';
  });

  const [selectedNativeIn, setSelectedNativeIn] = useState<string>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.inputDeviceId && p.inputDeviceId !== 'default') return p.inputDeviceId;
        if (p.inputDevice && p.inputDevice !== 'default') return p.inputDevice;
      }
    } catch {}
    return (settings.inputDeviceId && settings.inputDeviceId !== 'default') ? settings.inputDeviceId : '';
  });

  const [nativeBufferSize, setNativeBufferSize] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.bufferSize) return p.bufferSize;
      }
    } catch {}
    return 128;
  });

  const [nativeSampleRate, setNativeSampleRate] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.sampleRate) return p.sampleRate;
      }
    } catch {}
    return 48000;
  });

  const [directMonitoring, setDirectMonitoring] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('sonority_native_audio_settings');
      if (raw) {
        const p = JSON.parse(raw);
        if (p.directMonitoring !== undefined) return p.directMonitoring;
      }
    } catch {}
    return false;
  });

  const [isStartingNative, setIsStartingNative] = useState<boolean>(false);
  const [nativeMeter, setNativeMeter] = useState<{ outPeak: number; inPeak: number }>({
    outPeak: -96,
    inPeak: -96,
  });
  const [companionConn, setCompanionConn] = useState<{
    connected: boolean;
    mode: 'tauri' | 'daemon' | 'simulation';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setLocalSettings(settings);
    }
    if (settings.inputDeviceId && settings.inputDeviceId !== 'default') {
      setSelectedNativeIn((prev) => prev || settings.inputDeviceId);
    }
    if (settings.outputDeviceId && settings.outputDeviceId !== 'default') {
      setSelectedNativeOut((prev) => prev || settings.outputDeviceId);
    }
  }, [settings, isOpen]);

  // Carrega e restaura com precisão as preferências salvas no localStorage
  useEffect(() => {
    if (!isOpen) return;
    try {
      const savedGeneral = localStorage.getItem('sonority_audio_settings');
      if (savedGeneral) {
        const parsedGen = JSON.parse(savedGeneral);
        setLocalSettings((prev) => ({ ...prev, ...parsedGen }));
      }
      const savedNative = localStorage.getItem(NATIVE_SETTINGS_STORAGE_KEY);
      if (savedNative) {
        const parsed = JSON.parse(savedNative);
        if (parsed.hostApi) setSelectedHostApi(parsed.hostApi);
        if (parsed.outputDevice && parsed.outputDevice !== 'default') setSelectedNativeOut(parsed.outputDevice);
        else if (parsed.outputDeviceId && parsed.outputDeviceId !== 'default') setSelectedNativeOut(parsed.outputDeviceId);
        if (parsed.inputDevice && parsed.inputDevice !== 'default') setSelectedNativeIn(parsed.inputDevice);
        else if (parsed.inputDeviceId && parsed.inputDeviceId !== 'default') setSelectedNativeIn(parsed.inputDeviceId);
        if (parsed.bufferSize) setNativeBufferSize(parsed.bufferSize);
        if (parsed.sampleRate) setNativeSampleRate(parsed.sampleRate);
        if (parsed.directMonitoring !== undefined) setDirectMonitoring(parsed.directMonitoring);
      }
    } catch {}
  }, [isOpen]);

  // Sincroniza labels e deviceIds apenas quando selectedNativeIn/Out NÃO for um driver nativo e o modo não for ASIO
  useEffect(() => {
    if (selectedHostApi === 'ASIO' && nativeDevices.some((d) => d.host_api === 'ASIO')) return;
    if (inputDevices.length > 0 && selectedNativeIn) {
      const isNativeName = nativeDevices.some((d) => d.name === selectedNativeIn);
      if (isNativeName) return;
      const matched = matchAudioDevice(selectedNativeIn, inputDevices);
      if (matched && matched.deviceId && matched.deviceId !== selectedNativeIn) {
        setSelectedNativeIn(matched.deviceId);
        setLocalSettings((prev) => ({ ...prev, inputDeviceId: matched.deviceId }));
      }
    }
  }, [inputDevices, nativeDevices, selectedNativeIn, selectedHostApi]);

  useEffect(() => {
    if (selectedHostApi === 'ASIO' && nativeDevices.some((d) => d.host_api === 'ASIO')) return;
    if (outputDevices.length > 0 && selectedNativeOut) {
      const isNativeName = nativeDevices.some((d) => d.name === selectedNativeOut);
      if (isNativeName) return;
      const matched = matchAudioDevice(selectedNativeOut, outputDevices);
      if (matched && matched.deviceId && matched.deviceId !== selectedNativeOut) {
        setSelectedNativeOut(matched.deviceId);
        setLocalSettings((prev) => ({ ...prev, outputDeviceId: matched.deviceId }));
      }
    }
  }, [outputDevices, nativeDevices, selectedNativeOut, selectedHostApi]);

  useEffect(() => {
    if (!isOpen) return;

    // 0. Verifica conexão com o Companion App
    companionService.checkConnection(true).then((conn) => {
      setCompanionConn(conn);
      if (conn?.connected && conn.mode !== 'simulation') {
        setActiveTab('native');
        companionService.initWebSocket(true).catch(() => false);
      }
    });

    // 1. Enumera dispositivos do navegador com probe para revelar nomes reais
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      const loadDevices = async () => {
        try {
          let devices = await navigator.mediaDevices.enumerateDevices();
          let inputs = devices.filter((d) => d.kind === 'audioinput');
          let outputs = devices.filter((d) => d.kind === 'audiooutput');
          if (inputs.some((d) => !d.label)) {
            try {
              const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
              probe.getTracks().forEach((t) => t.stop());
              devices = await navigator.mediaDevices.enumerateDevices();
              inputs = devices.filter((d) => d.kind === 'audioinput');
              outputs = devices.filter((d) => d.kind === 'audiooutput');
            } catch {}
          }
          setInputDevices(inputs);
          setOutputDevices(outputs);
        } catch (err) {
          console.warn('[AudioSettingsModal] Falha ao enumerar dispositivos web:', err);
        }
      };
      loadDevices();
    }

    // 2. Enumera dispositivos de hardware nativo do Companion App (ASIO / WASAPI / CoreAudio)
    companionService.getNativeAudioDevices().then((devs) => {
      setNativeDevices(devs);
      const isPreferredHardware = (d: NativeDeviceInfo) => {
        const n = d.name.toLowerCase();
        return (
          !n.includes('asio4all') &&
          !n.includes('flexasio') &&
          !n.includes('jack') &&
          (n.includes('umc') || n.includes('behringer') || d.max_input_channels >= 4 || d.host_api === 'ASIO')
        );
      };
      const defaultOut =
        devs.find((d) => isPreferredHardware(d) && d.max_output_channels > 0) ||
        devs.find((d) => d.is_default_output) ||
        devs[0];
      const defaultIn =
        devs.find((d) => isPreferredHardware(d) && d.max_input_channels > 0) ||
        devs.find((d) => d.is_default_input) ||
        devs[0];
      const hwAsio = devs.find((d) => isPreferredHardware(d) && d.max_input_channels >= 4);
      const isGenericName = (val?: string) => {
        if (!val) return true;
        const l = val.toLowerCase();
        return l.includes('asio4all') || l.includes('flexasio');
      };
      const isAsioDeviceName = (val?: string) =>
        Boolean(val && devs.some((d) => d.host_api === 'ASIO' && d.name === val));
      setSelectedNativeOut((prev) =>
        hwAsio && (isGenericName(prev) || (selectedHostApi === 'ASIO' && !isAsioDeviceName(prev)))
          ? hwAsio.name
          : prev || defaultOut?.name || ''
      );
      setSelectedNativeIn((prev) =>
        hwAsio && (isGenericName(prev) || (selectedHostApi === 'ASIO' && !isAsioDeviceName(prev)))
          ? hwAsio.name
          : prev || defaultIn?.name || ''
      );
    });

    // 3. Obtém status atual do motor nativo apenas como fallback caso não haja preferências salvas
    companionService.getNativeAudioStatus().then((status) => {
      if (status) {
        setNativeStatus(status);
        let saved: any = null;
        try {
          const raw = localStorage.getItem(NATIVE_SETTINGS_STORAGE_KEY);
          if (raw) saved = JSON.parse(raw);
        } catch {}
        if (!saved?.bufferSize && status.buffer_size) setNativeBufferSize(status.buffer_size);
        if (!saved?.sampleRate && status.sample_rate) setNativeSampleRate(status.sample_rate);
        if (saved?.directMonitoring === undefined && status.direct_monitoring !== undefined) setDirectMonitoring(status.direct_monitoring);
        if (!saved?.hostApi && status.active_host) setSelectedHostApi(status.active_host);
        if (!saved?.outputDevice && !saved?.outputDeviceId && status.active_output_device && status.active_output_device !== 'Nenhum') {
          setSelectedNativeOut(status.active_output_device);
        }
        if (!saved?.inputDevice && !saved?.inputDeviceId && status.active_input_device && status.active_input_device !== 'Nenhum') {
          setSelectedNativeIn(status.active_input_device);
        }
      }
    });

    // 4. Assina telemetria do motor nativo (WebSocket ou Tauri IPC polling)
    const unsub = companionService.onNativeWsMessage((msg) => {
      if (msg.type === 'status') {
        setNativeStatus({
          is_running: Boolean(msg.is_running),
          active_host: msg.active_host || 'ASIO',
          active_output_device: msg.active_output_device || 'Nenhum',
          active_input_device: msg.active_input_device || 'Nenhum',
          sample_rate: msg.sample_rate || 48000,
          buffer_size: msg.buffer_size || 128,
          latency_ms: msg.latency_ms || 2.6,
          output_peak_db: msg.output_peak_db ?? -96,
          input_peak_db: msg.input_peak_db ?? -96,
          direct_monitoring: Boolean(msg.direct_monitoring),
        });
        setNativeMeter({
          outPeak: msg.output_peak_db ?? -96,
          inPeak: msg.input_peak_db ?? -96,
        });
      } else if (msg.type === 'meter') {
        setNativeMeter({
          outPeak: msg.output_peak_db ?? -96,
          inPeak: msg.input_peak_db ?? -96,
        });
      }
    });

    return () => {
      unsub();
    };
  }, [isOpen]);

  // Monitor de Entrada de Áudio ao Vivo no Modal (apenas quando o motor nativo NÃO está rodando)
  useEffect(() => {
    if (!isOpen) return;
    if (companionService.isNativeRunning() || nativeStatus?.is_running) {
      return;
    }

    let active = true;
    let sourceNode: GainNode | null = null;
    let analyserNode: AnalyserNode | null = null;
    let silentGain: GainNode | null = null;
    let animId: number;

    const setupLiveInputMeter = async () => {
      try {
        const targetDevId = (localSettings.inputDeviceId && localSettings.inputDeviceId !== 'default')
          ? localSettings.inputDeviceId
          : selectedNativeIn;

        const hw = await audioEngine.getHardwareInputNode(targetDevId);
        if (!active || !hw?.node) {
          if (hw?.node) audioEngine.disconnectHardwareNode(hw.node);
          return;
        }

        const ctx = audioEngine.getContext();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        sourceNode = hw.node;
        analyserNode = ctx.createAnalyser();
        analyserNode.fftSize = 256;
        analyserNode.smoothingTimeConstant = 0.2;
        sourceNode.connect(analyserNode);

        // Mantém o grafo de processamento de entrada ativo no Chromium sem vazar áudio nos monitores
        silentGain = ctx.createGain();
        silentGain.gain.value = 0.00001;
        analyserNode.connect(silentGain);
        silentGain.connect(ctx.destination);

        const dataArray = new Uint8Array(analyserNode.frequencyBinCount);

        const updateMeter = () => {
          if (!active) return;
          if (analyserNode) {
            analyserNode.getByteTimeDomainData(dataArray);
            let peak = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const val = Math.abs(dataArray[i] - 128) / 128;
              if (val > peak) peak = val;
            }

            const db = peak > 0.0001 ? 20 * Math.log10(peak) : -96;
            setNativeMeter((prev) => ({
              ...prev,
              inPeak: Math.max(-96, Math.min(0, db)),
            }));
          }
          animId = requestAnimationFrame(updateMeter);
        };

        animId = requestAnimationFrame(updateMeter);
      } catch (err) {
        console.warn('[AudioSettingsModal] Medidor de entrada ao vivo:', err);
      }
    };

    setupLiveInputMeter();

    return () => {
      active = false;
      cancelAnimationFrame(animId);
      if (silentGain) {
        try { silentGain.disconnect(); } catch {}
      }
      if (analyserNode) {
        try { analyserNode.disconnect(); } catch {}
      }
      if (sourceNode) {
        audioEngine.disconnectHardwareNode(sourceNode);
      }
      // Não interromper as faixas do stream compartilhado do audioEngine
    };
  }, [isOpen, localSettings.inputDeviceId, selectedNativeIn, nativeStatus?.is_running]);

  if (!isOpen) return null;

  const handleApplyNativeAudio = async () => {
    setIsStartingNative(true);
    try {
      const isNativeIn = nativeDevices.some((d) => d.name === selectedNativeIn);
      const isNativeOut = nativeDevices.some((d) => d.name === selectedNativeOut);
      const matchedIn = isNativeIn ? undefined : matchAudioDevice(selectedNativeIn, inputDevices);
      const matchedOut = isNativeOut ? undefined : matchAudioDevice(selectedNativeOut, outputDevices);

      const nativePrefs = {
        hostApi: selectedHostApi,
        outputDevice: isNativeOut ? selectedNativeOut : (matchedOut?.label || selectedNativeOut),
        outputDeviceId: isNativeOut ? selectedNativeOut : (matchedOut?.deviceId || selectedNativeOut),
        inputDevice: isNativeIn ? selectedNativeIn : (matchedIn?.label || selectedNativeIn),
        inputDeviceId: isNativeIn ? selectedNativeIn : (matchedIn?.deviceId || selectedNativeIn),
        bufferSize: nativeBufferSize,
        sampleRate: nativeSampleRate,
        directMonitoring,
      };

      // Sincroniza com as configurações gerais de áudio
      const updatedSettings: AudioDeviceSettings = {
        ...localSettings,
        inputDeviceId: matchedIn?.deviceId || selectedNativeIn || 'default',
        outputDeviceId: matchedOut?.deviceId || selectedNativeOut || 'default',
        sampleRate: nativeSampleRate,
        bufferSize: nativeBufferSize,
      };

      try {
        localStorage.setItem(NATIVE_SETTINGS_STORAGE_KEY, JSON.stringify(nativePrefs));
        localStorage.setItem('sonority_audio_settings', JSON.stringify(updatedSettings));
        if (updatedSettings.outputDeviceId && updatedSettings.outputDeviceId !== 'default') {
          localStorage.setItem('sonority_output_device', updatedSettings.outputDeviceId);
        }
        void companionService.syncDesktopConfigFromStorage();
      } catch {}

      audioEngine.clearCachedInputStream();
      if (updatedSettings.outputDeviceId) {
        audioEngine.setOutputDevice(updatedSettings.outputDeviceId).catch(() => {});
      }

      setLocalSettings(updatedSettings);
      onUpdateSettings(updatedSettings);

      const res = await companionService.startNativeAudio({
        host_api: selectedHostApi,
        output_device_name: nativePrefs.outputDevice || null,
        input_device_name: nativePrefs.inputDevice || null,
        sample_rate: nativeSampleRate,
        buffer_size: nativeBufferSize,
        direct_monitoring: directMonitoring,
      });
      setNativeStatus(res);
      window.dispatchEvent(new Event('sonority:audio-settings-changed'));
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 800);
    } catch (err) {
      console.error('Erro ao configurar driver nativo:', err);
    } finally {
      setIsStartingNative(false);
    }
  };

  const handleToggleDirectMonitoring = async () => {
    const nextVal = !directMonitoring;
    setDirectMonitoring(nextVal);
    await companionService.setDirectMonitoring(nextVal);
  };

  const handleTestNote = async () => {
    const nativeStatusNow = await companionService.getNativeAudioStatus().catch(() => null);
    const nativeActive = Boolean(nativeStatusNow?.is_running);

    if (nativeActive) {
      companionService.sendNativeMidiNoteOn(60, 110);
      setTimeout(() => {
        companionService.sendNativeMidiNoteOff(60);
      }, 350);
      return;
    }

    try {
      audioEngine.init();
      await audioEngine.resumeContext();
      const ctx = audioEngine.getContext();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 440;
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch (error) {
      console.warn('[AudioSettingsModal] Falha no teste de disparo local:', error);
    }
  };

  const handleSaveGeneral = () => {
    // 1. Salva preferências do motor nativo no localStorage preservando drivers ASIO selecionados
    const isNativeOut = nativeDevices.some((d) => d.name === selectedNativeOut);
    const isNativeIn = nativeDevices.some((d) => d.name === selectedNativeIn);
    const matchedOut = isNativeOut ? undefined : matchAudioDevice(selectedNativeOut, outputDevices);
    const matchedIn = isNativeIn ? undefined : matchAudioDevice(selectedNativeIn, inputDevices);

    const nativePrefs = {
      hostApi: selectedHostApi,
      outputDevice: isNativeOut ? selectedNativeOut : (matchedOut?.label || selectedNativeOut),
      outputDeviceId: isNativeOut ? selectedNativeOut : (matchedOut?.deviceId || selectedNativeOut),
      inputDevice: isNativeIn ? selectedNativeIn : (matchedIn?.label || selectedNativeIn),
      inputDeviceId: isNativeIn ? selectedNativeIn : (matchedIn?.deviceId || selectedNativeIn),
      bufferSize: nativeBufferSize,
      sampleRate: nativeSampleRate,
      directMonitoring,
    };

    // 2. Sincroniza dispositivos respeitando a aba ativa
    let updatedSettings = { ...localSettings };

    if (activeTab === 'native') {
      if (selectedNativeIn) {
        if (matchedIn) {
          updatedSettings.inputDeviceId = matchedIn.deviceId;
        } else {
          updatedSettings.inputDeviceId = selectedNativeIn;
        }
      }
      if (selectedNativeOut) {
        if (matchedOut) {
          updatedSettings.outputDeviceId = matchedOut.deviceId;
        } else {
          updatedSettings.outputDeviceId = selectedNativeOut;
        }
      }
      updatedSettings.sampleRate = nativeSampleRate;
      updatedSettings.bufferSize = nativeBufferSize;
    } else {
      // Na aba Geral / Web Audio, localSettings.inputDeviceId é a fonte da verdade
      if (updatedSettings.inputDeviceId && updatedSettings.inputDeviceId !== 'default') {
        const matched = inputDevices.find((d) => d.deviceId === updatedSettings.inputDeviceId);
        if (matched?.label) {
          nativePrefs.inputDevice = matched.label;
          nativePrefs.inputDeviceId = matched.deviceId;
          setSelectedNativeIn(matched.label);
        }
      }
      if (updatedSettings.outputDeviceId && updatedSettings.outputDeviceId !== 'default') {
        const matched = outputDevices.find((d) => d.deviceId === updatedSettings.outputDeviceId);
        if (matched?.label) {
          nativePrefs.outputDevice = matched.label;
          nativePrefs.outputDeviceId = matched.deviceId;
          setSelectedNativeOut(matched.label);
        }
      }
    }

    // Salva preferências atualizadas no localStorage
    try {
      localStorage.setItem('sonority_audio_settings', JSON.stringify(updatedSettings));
      localStorage.setItem(NATIVE_SETTINGS_STORAGE_KEY, JSON.stringify(nativePrefs));
      if (updatedSettings.outputDeviceId && updatedSettings.outputDeviceId !== 'default') {
        localStorage.setItem('sonority_output_device', updatedSettings.outputDeviceId);
      }
      void companionService.syncDesktopConfigFromStorage();
    } catch {}

    audioEngine.clearCachedInputStream();
    if (updatedSettings.outputDeviceId) {
      audioEngine.setOutputDevice(updatedSettings.outputDeviceId).catch(() => {});
    }

    setLocalSettings(updatedSettings);

    // 3. Atualiza configurações gerais e salva
    onUpdateSettings(updatedSettings);
    window.dispatchEvent(new Event('sonority:audio-settings-changed'));

    // 4. Se companion estiver ativo, envia para o backend
    if (companionConn?.connected) {
      companionService.startNativeAudio({
        host_api: selectedHostApi,
        output_device_name: nativePrefs.outputDevice || null,
        input_device_name: nativePrefs.inputDevice || null,
        sample_rate: nativeSampleRate,
        buffer_size: nativeBufferSize,
        direct_monitoring: directMonitoring,
      }).catch(() => null);
    }

    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  const latencyMs = ((localSettings.bufferSize / localSettings.sampleRate) * 1000).toFixed(1);
  const nativeLatencyMs = ((nativeBufferSize / nativeSampleRate) * 1000).toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-zinc-950 border border-zinc-900 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-900/60 bg-zinc-950/40 backdrop-blur-md flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                Preferências de Áudio & Studio
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  v2.0
                </span>
              </h3>
              <p className="text-xs text-zinc-400">
                Driver nativo ASIO/CoreAudio, latência e I/O de hardware
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-zinc-900/60 flex items-center gap-2 bg-zinc-950/60">
          <button
            onClick={() => setActiveTab('native')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'native'
                ? 'border-indigo-500 text-indigo-400 font-bold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Driver Nativo (ASIO / Hardware)
          </button>
          <button
            onClick={() => setActiveTab('standard')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'standard'
                ? 'border-indigo-500 text-indigo-400 font-bold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            Web Audio (Navegador)
          </button>
          <button
            onClick={() => setActiveTab('midi')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'midi'
                ? 'border-indigo-500 text-indigo-400 font-bold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            MIDI USB/Bluetooth
          </button>
          <button
            onClick={() => setActiveTab('theme')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'theme'
                ? 'border-indigo-500 text-indigo-400 font-bold'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            Tema & Cloud
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[72vh]">
          {/* TAB 1: MOTOR NATIVO (ASIO / WASAPI / COREAUDIO) */}
          {activeTab === 'native' && (
            <div className="space-y-4">
              {/* Native Status Card */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-950/40 via-zinc-900/60 to-purple-950/30 border border-indigo-500/20 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2.5 w-2.5">
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          nativeStatus?.is_running ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span
                        className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                          nativeStatus?.is_running ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                    </span>
                    <span className="text-xs font-bold text-zinc-200">
                      {nativeStatus?.is_running
                        ? `Motor Nativo Ativo: ${nativeStatus.active_host}`
                        : 'Motor Nativo Pronto para Inicialização'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-black/40 px-2.5 py-1 rounded-md border border-zinc-800 text-[11px] font-mono text-emerald-400">
                    <Zap className="w-3 h-3 text-amber-400" />
                    <span>Latência de Hardware: ~{nativeLatencyMs} ms</span>
                  </div>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">
                  O companion local processa o áudio através de bibliotecas de baixo nível em Rust
                  (CPAL) acopladas aos drivers físicos do sistema operacional, contornando a latência
                  e limitações de buffer do navegador web.
                </p>

                {/* Companion App Connection Mode Indicator */}
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-black/30 border border-zinc-800/80 text-[11px]">
                  <div className="flex items-center gap-2">
                    <Radio className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="text-zinc-300 font-medium">Link com Companion App:</span>
                  </div>
                  <span
                    className={`font-mono font-semibold ${
                      companionConn?.mode === 'tauri'
                        ? 'text-emerald-400'
                        : companionConn?.mode === 'daemon'
                        ? 'text-cyan-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {companionConn?.mode === 'tauri'
                      ? 'Tauri Desktop IPC (Conectado)'
                      : companionConn?.mode === 'daemon'
                      ? 'Companion Daemon (127.0.0.1:4848 / 4849)'
                      : 'Modo Web DAW (Aguardando Companion Desktop)'}
                  </span>
                </div>

                {/* Live VU Peak Meters */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                      <span>Saída Master (DAC)</span>
                      <span>
                        {nativeMeter.outPeak > -90
                          ? `${nativeMeter.outPeak.toFixed(1)} dBFS`
                          : '-∞ dB'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 via-cyan-400 to-indigo-500 transition-all duration-75"
                        style={{
                          width: `${Math.max(0, Math.min(100, ((nativeMeter.outPeak + 60) / 60) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full transition-colors ${
                            nativeMeter.inPeak > -60 ? 'bg-emerald-400 shadow-[0_0_5px_#34d399] animate-pulse' : 'bg-zinc-600'
                          }`}
                        />
                        Entrada de Linha/Mic
                      </span>
                      <span className={nativeMeter.inPeak > -60 ? 'text-emerald-400 font-bold' : ''}>
                        {nativeMeter.inPeak > -90
                          ? `${nativeMeter.inPeak.toFixed(1)} dBFS`
                          : '-∞ dB'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-75"
                        style={{
                          width: `${Math.max(0, Math.min(100, ((nativeMeter.inPeak + 60) / 60) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Host API Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between">
                  <span>Arquitetura do Driver do Sistema</span>
                  <span className="text-[10px] text-zinc-500 font-normal">
                    Recomendado: ASIO no Windows, CoreAudio no macOS
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'ASIO', label: 'ASIO (Ultra Baixa Latência)' },
                    { id: 'WASAPI', label: 'WASAPI Exclusive' },
                    { id: 'CoreAudio', label: 'CoreAudio (macOS)' },
                  ].map((api) => (
                    <button
                      key={api.id}
                      type="button"
                      onClick={() => {
                        setSelectedHostApi(api.id);
                        if (api.id === 'ASIO') {
                          const asioOut = nativeDevices.find((d) => d.host_api === 'ASIO' && d.max_output_channels > 0);
                          const asioIn = nativeDevices.find((d) => d.host_api === 'ASIO' && d.max_input_channels > 0);
                          if (asioOut) setSelectedNativeOut(asioOut.name);
                          if (asioIn) setSelectedNativeIn(asioIn.name);
                        } else if (api.id === 'WASAPI') {
                          const wasapiOut = nativeDevices.find((d) => d.host_api !== 'ASIO' && d.max_output_channels > 0);
                          const wasapiIn = nativeDevices.find((d) => d.host_api !== 'ASIO' && d.max_input_channels > 0);
                          if (wasapiOut) setSelectedNativeOut(wasapiOut.name);
                          if (wasapiIn) setSelectedNativeIn(wasapiIn.name);
                        }
                      }}
                      className={`py-2 px-2.5 rounded-xl text-xs font-medium text-left transition-all cursor-pointer ${
                        selectedHostApi === api.id
                          ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 font-bold shadow-sm'
                          : 'bg-zinc-900/30 border border-zinc-850 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {api.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Native Output Soundcard Device */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                  Placa de Som / Interface de Saída Dedicada
                </label>
                <select
                  value={selectedNativeOut}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedNativeOut(val);
                    const matched = matchAudioDevice(val, outputDevices);
                    if (matched) {
                      setLocalSettings((prev) => ({ ...prev, outputDeviceId: matched.deviceId }));
                    } else {
                      setLocalSettings((prev) => ({ ...prev, outputDeviceId: val }));
                    }
                  }}
                  className="bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2.5 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  {selectedNativeOut && !outputDevices.some((d) => d.deviceId === selectedNativeOut) && !nativeDevices.some((d) => d.name === selectedNativeOut) && (
                    <option value={selectedNativeOut}>
                      {selectedNativeOut} (Dispositivo Selecionado)
                    </option>
                  )}
                  {outputDevices.length > 0 && !(selectedHostApi === 'ASIO' && nativeDevices.some((d) => d.host_api === 'ASIO')) && (
                    <optgroup label="Dispositivos Físicos Conectados (Detectados)">
                      {outputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Saída de Áudio ${idx + 1}`} (Hardware Conectado)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Drivers ASIO / Hardware">
                    {[...nativeDevices]
                      .filter((d) => (d.max_output_channels > 0 || d.is_default_output) && (selectedHostApi !== 'ASIO' || !nativeDevices.some((x) => x.host_api === 'ASIO') || d.host_api === 'ASIO'))
                      .sort((a, b) => (b.host_api === 'ASIO' ? 1 : 0) - (a.host_api === 'ASIO' ? 1 : 0) || b.max_output_channels - a.max_output_channels)
                      .map((dev) => (
                        <option key={dev.id} value={dev.name}>
                          {dev.name} ({dev.host_api} - {dev.max_output_channels} canais)
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              {/* Native Input Device */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-cyan-400" />
                  Entrada Física da Placa (Microfone / Instrumentos)
                </label>
                <select
                  value={selectedNativeIn}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedNativeIn(val);
                    const matched = matchAudioDevice(val, inputDevices);
                    if (matched) {
                      setLocalSettings((prev) => ({ ...prev, inputDeviceId: matched.deviceId }));
                    } else {
                      setLocalSettings((prev) => ({ ...prev, inputDeviceId: val }));
                    }
                  }}
                  className="bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2.5 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  {selectedNativeIn && !inputDevices.some((d) => d.deviceId === selectedNativeIn) && !nativeDevices.some((d) => d.name === selectedNativeIn) && (
                    <option value={selectedNativeIn}>
                      {selectedNativeIn} (Dispositivo Selecionado)
                    </option>
                  )}
                  {inputDevices.length > 0 && !(selectedHostApi === 'ASIO' && nativeDevices.some((d) => d.host_api === 'ASIO')) && (
                    <optgroup label="Interfaces e Microfones Físicos Conectados (Detectados)">
                      {inputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Interface de Entrada ${idx + 1}`} (Hardware Conectado)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Drivers ASIO / Hardware">
                    {[...nativeDevices]
                      .filter((d) => (d.max_input_channels > 0 || d.is_default_input) && (selectedHostApi !== 'ASIO' || !nativeDevices.some((x) => x.host_api === 'ASIO') || d.host_api === 'ASIO'))
                      .sort((a, b) => (b.host_api === 'ASIO' ? 1 : 0) - (a.host_api === 'ASIO' ? 1 : 0) || b.max_input_channels - a.max_input_channels)
                      .map((dev) => (
                        <option key={dev.id} value={dev.name}>
                          {dev.name} ({dev.host_api} - {dev.max_input_channels} canais de entrada)
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              {/* Ultra-low Buffer Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-300">
                    Tamanho do Buffer de Hardware (Samples)
                  </label>
                  <span className="text-[11px] font-mono text-indigo-400">
                    Latência estimada: ~{nativeLatencyMs} ms
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { size: 64, label: '64 (~1.3ms)', desc: 'Extrema' },
                    { size: 128, label: '128 (~2.6ms)', desc: 'Recomendado' },
                    { size: 256, label: '256 (~5.3ms)', desc: 'Estável' },
                    { size: 512, label: '512 (~10.6ms)', desc: 'Mixagem' },
                  ].map((b) => (
                    <button
                      key={b.size}
                      type="button"
                      onClick={() => setNativeBufferSize(b.size)}
                      className={`p-2 rounded-xl text-center transition-all cursor-pointer ${
                        nativeBufferSize === b.size
                          ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 font-bold'
                          : 'bg-zinc-900/30 border border-zinc-850 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="text-xs font-mono">{b.label}</div>
                      <div className="text-[10px] text-zinc-500 font-normal">{b.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Sample Rate */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">
                  Taxa de Amostragem do Driver (Sample Rate)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[44100, 48000, 96000].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setNativeSampleRate(rate)}
                      className={`py-2 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                        nativeSampleRate === rate
                          ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 font-bold'
                          : 'bg-zinc-900/30 border border-zinc-850 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {(rate / 1000).toFixed(1)} kHz {rate === 48000 ? '(Estúdio)' : ''}
                    </button>
                  ))}
                </div>
              </div>

              {/* Direct Monitoring Toggle */}
              <div className="p-3.5 rounded-xl bg-zinc-900/40 border border-zinc-850 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                    <Headphones className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-200">
                      Monitoração Direta Sem Latência (Direct Monitoring)
                    </h4>
                    <p className="text-[11px] text-zinc-400 leading-snug">
                      Roteia a entrada do microfone/instrumento diretamente para os fones sem delay
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleDirectMonitoring}
                  className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                    directMonitoring ? 'bg-indigo-600' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${
                      directMonitoring ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Test & Action Controls */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleTestNote}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-300 flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Testar Disparo Nativo</span>
                </button>

                <button
                  type="button"
                  onClick={handleApplyNativeAudio}
                  disabled={isStartingNative}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 transition-all shadow-md shadow-indigo-600/20 cursor-pointer disabled:opacity-50"
                >
                  {isStartingNative ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Iniciando Driver...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Ativar Motor Nativo</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: WEB AUDIO (NAVEGADOR) */}
          {activeTab === 'standard' && (
            <div className="space-y-4">
              {/* Buffer Size & Latency */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-300">
                    Tamanho do Buffer Web Audio
                  </label>
                  <span className="text-[11px] font-mono text-indigo-400">
                    Latência aprox: ~{latencyMs} ms
                  </span>
                </div>
                <select
                  value={localSettings.bufferSize}
                  onChange={(e) =>
                    setLocalSettings({ ...localSettings, bufferSize: Number(e.target.value) })
                  }
                  className="bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  <option value={128}>128 Samples (Ultra Baixa Latência - CPU alta)</option>
                  <option value={256}>256 Samples (Gravação ao Vivo recomendada)</option>
                  <option value={512}>512 Samples (Balanceado Mix/Produção)</option>
                  <option value={1024}>1024 Samples (Mixagem Pesada & Plugins)</option>
                  <option value={2048}>2048 Samples (Masterização Máxima)</option>
                </select>
              </div>

              {/* Sample Rate */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">
                  Taxa de Amostragem (Sample Rate)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[44100, 48000, 96000].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setLocalSettings({ ...localSettings, sampleRate: rate })}
                      className={`py-2 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                        localSettings.sampleRate === rate
                          ? 'bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 font-bold'
                          : 'bg-zinc-900/20 border border-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {(rate / 1000).toFixed(1)} kHz
                    </button>
                  ))}
                </div>
              </div>

              {/* Audio Input Device */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-indigo-400" />
                  Dispositivo de Entrada do Navegador
                </label>
                <select
                  value={localSettings.inputDeviceId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocalSettings({ ...localSettings, inputDeviceId: val });
                    setSelectedNativeIn(val);
                  }}
                  className="bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  <option value="default">Padrão do Sistema Operacional</option>
                  {localSettings.inputDeviceId && localSettings.inputDeviceId !== 'default' && !inputDevices.some((d) => d.deviceId === localSettings.inputDeviceId) && (
                    <option value={localSettings.inputDeviceId}>
                      {localSettings.inputDeviceId} (Dispositivo Selecionado)
                    </option>
                  )}
                  {[...inputDevices]
                    .sort((a, b) => (isStudioAudioInterface(b) ? 1 : 0) - (isStudioAudioInterface(a) ? 1 : 0))
                    .map((dev) => {
                      const isStudio = isStudioAudioInterface(dev);
                      const label = dev.label || `Interface / Microfone (${dev.deviceId.slice(0, 8)})`;
                      return (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {isStudio ? `🎛️ ${label} (Interface de Áudio)` : `🎙️ ${label}`}
                        </option>
                      );
                    })}
                </select>
              </div>

              {/* Audio Output Device */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  Dispositivo de Saída do Navegador
                </label>
                <select
                  value={localSettings.outputDeviceId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocalSettings({ ...localSettings, outputDeviceId: val });
                    setSelectedNativeOut(val);
                  }}
                  className="bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  <option value="default">Padrão do Sistema Operacional</option>
                  {localSettings.outputDeviceId && localSettings.outputDeviceId !== 'default' && !outputDevices.some((d) => d.deviceId === localSettings.outputDeviceId) && (
                    <option value={localSettings.outputDeviceId}>
                      {localSettings.outputDeviceId} (Dispositivo Selecionado)
                    </option>
                  )}
                  {outputDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label || `Monitores / Alto-falantes (${dev.deviceId.slice(0, 8)})`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* TAB 3: MIDI CONTROLLERS */}
          {activeTab === 'midi' && (
            <div className="space-y-4">
              <MIDIControllerSelector selectedTrackId={selectedTrackId} />
            </div>
          )}

          {/* TAB 4: THEME & CLOUD */}
          {activeTab === 'theme' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-indigo-400" />
                  Tema do Workspace DAW
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'dark', label: 'Dark Studio (Padrão)' },
                    { id: 'midnight', label: 'Midnight Blue' },
                    { id: 'cyberpunk', label: 'Cyberpunk Neon' },
                    { id: 'light', label: 'Light Studio' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        const updated = { ...localSettings, theme: t.id as any };
                        setLocalSettings(updated);
                        onUpdateSettings(updated);
                      }}
                      className={`py-2 rounded-xl text-xs transition-all cursor-pointer ${
                        localSettings.theme === t.id
                          ? 'bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 font-bold'
                          : 'bg-zinc-900/20 border border-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Supabase Status Box */}
              <div className="bg-zinc-900/20 border border-zinc-900 rounded-xl p-3 flex items-center justify-between text-xs text-zinc-400">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-emerald-400" />
                  <div>
                    <span className="font-semibold text-zinc-300">Conexão Supabase: </span>
                    <span
                      className={
                        isSupabaseConfigured
                          ? 'text-emerald-400 font-mono font-bold'
                          : 'text-amber-400 font-mono'
                      }
                    >
                      {isSupabaseConfigured
                        ? 'Conectado ao Cloud'
                        : 'Modo Studio Local (Offline Ready)'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-900/60 bg-zinc-950/40 backdrop-blur-md flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-all cursor-pointer"
          >
            Fechar
          </button>
          <button
            onClick={handleSaveGeneral}
            className={`px-5 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
              savedSuccess
                ? 'bg-emerald-600 border border-emerald-500 text-white font-bold'
                : 'font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-sm shadow-indigo-600/5'
            }`}
          >
            {savedSuccess ? (
              <>
                <Check className="w-4 h-4 text-white" />
                <span>Salvo com Sucesso!</span>
              </>
            ) : (
              <span>Aplicar Preferências</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

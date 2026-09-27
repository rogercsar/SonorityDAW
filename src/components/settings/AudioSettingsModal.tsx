import React, { useState, useEffect } from 'react';
import { AudioDeviceSettings } from '../../types/daw';
import { isSupabaseConfigured } from '../../services/supabase';
import { Sliders, X, Mic, Volume2, Database, Palette, Check } from 'lucide-react';
import { MIDIControllerSelector } from './MIDIControllerSelector';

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
  const [localSettings, setLocalSettings] = useState<AudioDeviceSettings>(settings);
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!isOpen) return;

    // Enumera microfones e interfaces físicas conectadas (ex: Behringer UMC404HD)
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        setInputDevices(devices.filter((d) => d.kind === 'audioinput'));
        setOutputDevices(devices.filter((d) => d.kind === 'audiooutput'));
      }).catch((err) => {
        console.warn('[AudioSettingsModal] Falha ao enumerar dispositivos:', err);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    onUpdateSettings(localSettings);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  // Estimativa de latência do buffer DSP: bufferSize / sampleRate * 1000
  const latencyMs = ((localSettings.bufferSize / localSettings.sampleRate) * 1000).toFixed(1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="bg-zinc-950 border border-zinc-900 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-900/60 bg-zinc-950/40 backdrop-blur-md flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center">
              <Sliders className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Preferências de Áudio & Studio
              </h3>
              <p className="text-xs text-zinc-400">
                DSP engine, dispositivos I/O e personalização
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

        {/* Content */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
          {/* Buffer Size & Latency */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300">
                Tamanho do Buffer (Buffer Size)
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
              Dispositivo de Entrada (Interface / Microfone)
            </label>
            <select
              value={localSettings.inputDeviceId}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, inputDeviceId: e.target.value })
              }
              className="bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
            >
              <option value="default">Padrão do Sistema Operacional</option>
              {inputDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label || `Interface / Microfone (${dev.deviceId.slice(0, 8)})`}
                </option>
              ))}
            </select>
          </div>

          {/* Audio Output Device */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
              Dispositivo de Saída (Monitores / Fones)
            </label>
            <select
              value={localSettings.outputDeviceId}
              onChange={(e) =>
                setLocalSettings({ ...localSettings, outputDeviceId: e.target.value })
              }
              className="bg-zinc-900/40 border border-zinc-800 text-xs text-zinc-200 rounded-lg p-2 w-full transition-all focus:ring-1 focus:ring-indigo-500 outline-none"
            >
              <option value="default">Padrão do Sistema Operacional</option>
              {outputDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label || `Monitores / Alto-falantes (${dev.deviceId.slice(0, 8)})`}
                </option>
              ))}
            </select>
          </div>

          {/* Visual Theme Selection */}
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

          {/* MIDI Controllers Section */}
          <MIDIControllerSelector selectedTrackId={selectedTrackId} />

          {/* Supabase Status Box */}
          <div className="bg-zinc-900/20 border border-zinc-900 rounded-xl p-3 flex items-center justify-between text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <div>
                <span className="font-semibold text-zinc-300">Conexão Supabase: </span>
                <span className={isSupabaseConfigured ? 'text-emerald-400 font-mono font-bold' : 'text-amber-400 font-mono'}>
                  {isSupabaseConfigured ? 'Conectado ao Cloud' : 'Modo Studio Local (Offline Ready)'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-900/60 bg-zinc-950/40 backdrop-blur-md flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-all cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            className={`px-5 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
              savedSuccess
                ? 'bg-emerald-600 border border-emerald-500 text-white font-bold'
                : 'font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-sm shadow-indigo-600/5'
            }`}
          >
            {savedSuccess ? (
              <>
                <Check className="w-4 h-4 text-white" />
                <span>Preferências Salvas!</span>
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

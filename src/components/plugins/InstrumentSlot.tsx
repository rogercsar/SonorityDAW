import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AudioTrack, TrackInstrumentPlugin } from '../../types/daw';
import { UserInstrumentRecord, ScannedPluginItem, UiControl, isPluginEffect } from '../../types/companion';
import { Knob } from './common/Knob';
import { companionService } from '../../services/companionService';
import { audioEngine } from '../../services/audioEngine';
import { useMIDIDevices, midiService } from '../../hooks/useMIDI';
import {
  Piano,
  FolderSearch,
  ChevronDown,
  Power,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Volume2,
  ExternalLink,
} from 'lucide-react';

interface InstrumentSlotProps {
  track: AudioTrack;
  onUpdateTrack?: (track: AudioTrack) => void;
  onOpenScanner?: () => void;
}

interface NormalizedInstrumentItem {
  id: string;
  name: string;
  file_path: string;
  format: string;
  category: string;
  vendor?: string;
  controls: UiControl[];
}

const INSTRUMENT_CATEGORIES = new Set(['instrument', 'synth', 'drums', 'piano', 'bass', 'keys']);

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const DRUM_PADS = [
  { note: 36, label: 'Kick' },
  { note: 38, label: 'Snare' },
  { note: 39, label: 'Clap' },
  { note: 42, label: 'HiHat C' },
  { note: 46, label: 'HiHat O' },
  { note: 45, label: 'Tom' },
  { note: 49, label: 'Crash' },
  { note: 51, label: 'Ride' },
];

export const InstrumentSlot: React.FC<InstrumentSlotProps> = ({
  track,
  onUpdateTrack,
  onOpenScanner,
}) => {
  const { devices: midiDevices } = useMIDIDevices();
  const [lastMidiInfo, setLastMidiInfo] = useState<string>(() => midiService.getLastMidiEventInfo());

  useEffect(() => {
    return midiService.onLastMidiEvent((info) => setLastMidiInfo(info));
  }, []);
  const [library, setLibrary] = useState<NormalizedInstrumentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [showAllPlugins, setShowAllPlugins] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [octave, setOctave] = useState<number>(3);
  const [debugInfo, setDebugInfo] = useState<{
    backend: string;
    render_calls: number;
    midi_rx_count: number;
    last_peak: number;
    last_error?: string | null;
  } | null>(null);

  const loadLibrary = useCallback(() => {
    try {
      const merged = new Map<string, NormalizedInstrumentItem>();

      const rawUser = localStorage.getItem('sonority_user_vst_effects');
      if (rawUser) {
        const parsed: UserInstrumentRecord[] = JSON.parse(rawUser);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (!item.file_path || item.format === 'sample_pack') continue;
            merged.set(item.file_path.toLowerCase(), {
              id: item.id || item.file_path,
              name: item.name || item.ui_schema?.plugin_name || 'Instrumento',
              file_path: item.file_path,
              format: item.format || 'vst2',
              category: item.category || item.ui_schema?.category || 'instrument',
              vendor: item.vendor || item.ui_schema?.vendor,
              controls: item.ui_schema?.controls || [],
            });
          }
        }
      }

      const rawScanned = localStorage.getItem('sonority_scanned_plugins');
      if (rawScanned) {
        const parsed: ScannedPluginItem[] = JSON.parse(rawScanned);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (!item.file_path || item.format === 'sample_pack') continue;
            const key = item.file_path.toLowerCase();
            if (!merged.has(key)) {
              merged.set(key, {
                id: item.id || item.file_path,
                name: item.ui_schema?.plugin_name || item.file_name.replace(/\.[^/.]+$/, ''),
                file_path: item.file_path,
                format: item.format || 'vst2',
                category: item.category || item.ui_schema?.category || 'other',
                vendor: item.vendor,
                controls: item.ui_schema?.controls || [],
              });
            }
          }
        }
      }

      const allItems = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
      setLibrary(allItems);
      return allItems.length;
    } catch {
      setLibrary([]);
      return 0;
    }
  }, []);

  const runQuickScan = useCallback(async () => {
    setScanning(true);
    try {
      const results = await companionService.scanDirectories({
        scanVst2: true,
        scanVst3: true,
        scanSoundFonts: true,
        scanWavSamples: false,
      });
      if (Array.isArray(results) && results.length > 0) {
        localStorage.setItem('sonority_scanned_plugins', JSON.stringify(results));
        window.dispatchEvent(new Event('sonority:vst-library-updated'));
      }
      loadLibrary();
    } catch {
      // ignore
    } finally {
      setScanning(false);
    }
  }, [loadLibrary]);

  useEffect(() => {
    const count = loadLibrary();
    if (count === 0) {
      runQuickScan();
    }
    const handler = () => loadLibrary();
    window.addEventListener('sonority:vst-library-updated', handler);
    return () => window.removeEventListener('sonority:vst-library-updated', handler);
  }, [loadLibrary, runQuickScan]);

  const { detectedInstruments, otherPlugins } = useMemo(() => {
    const instr: NormalizedInstrumentItem[] = [];
    const others: NormalizedInstrumentItem[] = [];
    for (const item of library) {
      const cat = (item.category || '').toLowerCase();
      const isFxByName = isPluginEffect({ name: item.name, category: item.category as any });
      const isInstr =
        item.format === 'soundfont' ||
        (INSTRUMENT_CATEGORIES.has(cat) && !isFxByName) ||
        (cat !== 'effect' && !isFxByName);
      if (isInstr) {
        instr.push(item);
      } else {
        others.push(item);
      }
    }
    return { detectedInstruments: instr, otherPlugins: others };
  }, [library]);

  const visibleInstruments = showAllPlugins ? library : detectedInstruments;

  const currentPlugin = track.instrumentPlugin;

  useEffect(() => {
    if (!currentPlugin?.filePath) {
      setDebugInfo(null);
      return;
    }
    let cancelled = false;
    const poll = async () => {
      const info = await companionService.getTrackInstrumentDebug(track.id);
      if (!cancelled) setDebugInfo(info);
    };
    poll();
    const timer = window.setInterval(poll, 350);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [track.id, currentPlugin?.filePath]);

  const matchedItem = useMemo(() => {
    if (!currentPlugin) return undefined;
    return library.find(
      (i) =>
        i.id === currentPlugin.id ||
        i.file_path.toLowerCase() === currentPlugin.filePath.toLowerCase()
    );
  }, [library, currentPlugin]);

  const handleSelectInstrument = async (filePath: string) => {
    if (!filePath) {
      await companionService.unloadTrackInstrument(track.id);
      setStatusMsg(null);
      if (onUpdateTrack) {
        const { instrumentPlugin: _, ...rest } = track;
        onUpdateTrack(rest as AudioTrack);
      }
      return;
    }

    const item = library.find((i) => i.file_path === filePath);
    if (!item) return;

    setLoading(true);
    setStatusMsg(null);

    // Garante que o motor de áudio nativo (ASIO/WASAPI) esteja rodando para reproduzir o instrumento
    if (!companionService.isNativeRunning()) {
      try {
        const rawSettings = localStorage.getItem('sonority_native_audio_settings');
        const saved = rawSettings ? JSON.parse(rawSettings) : {};
        await companionService.startNativeAudio({
          host_api: saved?.hostApi || 'ASIO',
          output_device_name: saved?.outputDevice,
          input_device_name: saved?.inputDevice,
          sample_rate: saved?.sampleRate || 48000,
          buffer_size: saved?.bufferSize || 256,
          direct_monitoring: false,
        }).catch(() => null);
      } catch {}
    }

    const sampleRate = audioEngine.getContext()?.sampleRate || 48000;
    const res = await companionService.loadTrackInstrument(
      track.id,
      item.file_path,
      item.format,
      sampleRate
    );
    setLoading(false);

    if (!res.ok) {
      setStatusMsg({
        type: 'error',
        text: res.error || 'Falha ao carregar instrumento no motor nativo.',
      });
      return;
    }

    await companionService.setTrackInstrumentMix(
      track.id,
      track.volume,
      track.pan,
      track.isMuted,
      true
    );

    const nextPlugin: TrackInstrumentPlugin = {
      id: item.id,
      name: res.name || item.name,
      filePath: item.file_path,
      format: item.format,
      enabled: true,
      parameters: currentPlugin?.filePath === item.file_path ? currentPlugin.parameters : {},
    };

    onUpdateTrack?.({
      ...track,
      instrumentPlugin: nextPlugin,
    });

    setStatusMsg({
      type: 'ok',
      text: `${nextPlugin.name} carregado no motor nativo (${sampleRate} Hz).`,
    });
  };

  const handleToggleEnabled = async () => {
    if (!currentPlugin || !onUpdateTrack) return;
    const nextEnabled = !currentPlugin.enabled;
    onUpdateTrack({
      ...track,
      instrumentPlugin: { ...currentPlugin, enabled: nextEnabled },
    });
    await companionService.setTrackInstrumentMix(
      track.id,
      track.volume,
      track.pan,
      track.isMuted,
      nextEnabled
    );
  };

  const handleParamChange = (ctrl: UiControl, rawVal: number) => {
    if (!currentPlugin) return;
    const min = typeof ctrl.min === 'number' ? ctrl.min : 0;
    const max = typeof ctrl.max === 'number' ? ctrl.max : 1;
    const norm = max > min ? Math.max(0, Math.min(1, (rawVal - min) / (max - min))) : rawVal;

    companionService.setTrackInstrumentParam(track.id, ctrl.index, norm);
    onUpdateTrack?.({
      ...track,
      instrumentPlugin: {
        ...currentPlugin,
        parameters: {
          ...(currentPlugin.parameters || {}),
          [ctrl.index]: rawVal,
        },
      },
    });
  };

  const triggerNoteOn = (note: number) => {
    if (!currentPlugin?.enabled) return;
    setActiveNotes((prev) => new Set(prev).add(note));
    companionService.sendTrackMidi(track.id, 0x90, note, 100);
  };

  const triggerNoteOff = (note: number) => {
    setActiveNotes((prev) => {
      if (!prev.has(note)) return prev;
      const next = new Set(prev);
      next.delete(note);
      return next;
    });
    companionService.sendTrackMidi(track.id, 0x80, note, 0);
  };

  const isEnabled = Boolean(currentPlugin?.enabled);
  const controls = matchedItem?.controls?.slice(0, 12) || [];

  return (
    <div className="flex flex-col gap-4">
      {/* Barra Superior de Seleção e Controle */}
      <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleToggleEnabled}
            disabled={!currentPlugin}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800 transition-all ${
              currentPlugin
                ? 'hover:border-zinc-700 cursor-pointer'
                : 'opacity-40 cursor-not-allowed'
            }`}
            title={isEnabled ? 'Instrumento Ativo (Clique para Bypass)' : 'Instrumento em Bypass'}
          >
            <div
              className={`w-2 h-2 rounded-full transition-all border ${
                isEnabled
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border-emerald-400'
                  : 'bg-zinc-700 border-zinc-600'
              }`}
            />
            <Power className="w-3 h-3 text-zinc-400" />
            <span className="text-[10px] font-mono uppercase font-bold text-zinc-400">
              {isEnabled ? 'ATIVO' : 'BYPASS'}
            </span>
          </button>

          <div className="flex flex-col min-w-[220px]">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1">
              <Piano className="w-2.5 h-2.5 text-indigo-400" />
              Instrumento Virtual (VST2 / VST3 / SF2)
            </span>
            <div className="relative mt-0.5">
              <select
                value={currentPlugin?.filePath || ''}
                onChange={(e) => handleSelectInstrument(e.target.value)}
                disabled={loading}
                className="w-full bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-200 rounded-lg px-2.5 py-1.5 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500"
              >
                <option value="" className="bg-zinc-900 text-zinc-400">
                  {scanning
                    ? 'Escaneando instrumentos instalados...'
                    : visibleInstruments.length === 0
                    ? '-- Nenhum instrumento encontrado --'
                    : `-- Selecione um Instrumento (${visibleInstruments.length} disponíveis) --`}
                </option>
                {detectedInstruments.length > 0 && (
                  <optgroup label="Instrumentos Virtuais" className="bg-zinc-900 text-indigo-300">
                    {detectedInstruments.map((item) => (
                      <option key={item.file_path} value={item.file_path} className="bg-zinc-900 text-zinc-200">
                        [{item.format.toUpperCase()}] {item.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {showAllPlugins && otherPlugins.length > 0 && (
                  <optgroup label="Outros Plugins (Efeitos / Não Classificados)" className="bg-zinc-900 text-zinc-400">
                    {otherPlugins.map((item) => (
                      <option key={item.file_path} value={item.file_path} className="bg-zinc-900 text-zinc-200">
                        [{item.format.toUpperCase()}] {item.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {currentPlugin && (
            <button
              type="button"
              onClick={() => handleSelectInstrument('')}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] bg-zinc-900/40 hover:bg-red-950/40 text-zinc-400 hover:text-red-300 border border-zinc-800 hover:border-red-900/50 transition-colors cursor-pointer"
              title="Descarregar instrumento desta faixa"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remover</span>
            </button>
          )}

          <div className="flex flex-col min-w-[170px]">
            <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-wider flex items-center gap-1">
              <Piano className="w-2.5 h-2.5 text-indigo-400" />
              Controlador MIDI
            </span>
            <div className="relative mt-0.5">
              <select
                value={track.midiInputDeviceId || 'all'}
                onChange={(e) => onUpdateTrack?.({ ...track, midiInputDeviceId: e.target.value })}
                className="w-full bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-200 rounded-lg px-2.5 py-1.5 pr-7 appearance-none cursor-pointer focus:outline-none focus:border-indigo-500"
              >
                <option value="all" className="bg-zinc-900 text-zinc-300">
                  Todos os Dispositivos (Omni)
                </option>
                {midiDevices.map((dev) => (
                  <option key={dev.id} value={dev.id} className="bg-zinc-900 text-zinc-200">
                    {dev.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenScanner}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900/40 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 border border-zinc-800 transition-colors cursor-pointer"
          title="Escanear pastas de VSTs e SoundFonts (.sf2)"
        >
          <FolderSearch className="w-3.5 h-3.5 text-indigo-400" />
          <span>Gerenciar VSTs / SF2</span>
        </button>
      </div>

      {/* Feedback de carregamento / erro */}
      {loading && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-950/30 border border-indigo-800/40 text-xs text-indigo-200">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
          <span>Carregando instrumento no motor nativo...</span>
        </div>
      )}

      {statusMsg && !loading && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
            statusMsg.type === 'error'
              ? 'bg-red-950/30 border-red-800/50 text-red-200'
              : 'bg-emerald-950/30 border-emerald-800/40 text-emerald-200'
          }`}
        >
          {statusMsg.type === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Área Principal do Instrumento */}
      {currentPlugin ? (
        <div
          className={`bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col gap-4 transition-opacity ${
            isEnabled ? 'opacity-100' : 'opacity-50'
          }`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-zinc-900/60 gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                {currentPlugin.name}
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800/50 uppercase">
                {currentPlugin.format}
              </span>
              {currentPlugin.format !== 'soundfont' && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await companionService.openTrackInstrumentEditor(track.id, currentPlugin.name);
                    if (!res.ok && res.error) {
                      setStatusMsg({ type: 'error', text: res.error });
                    }
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold shadow-xs transition-colors cursor-pointer"
                  title="Abrir a janela gráfica nativa (GUI) do plugin VST"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Abrir Interface (GUI)</span>
                </button>
              )}
            </div>
            <span className="text-[10px] text-zinc-400 font-mono flex items-center gap-1.5">
              <Volume2 className="w-3 h-3 text-emerald-400" />
              Arme (REC) ou selecione a faixa para tocar via controlador MIDI
            </span>
          </div>

          {debugInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/50 border border-zinc-800/80 text-[10px] font-mono text-zinc-400">
              <span>
                Motor: <strong className="text-zinc-200">{companionService.isNativeRunning() ? 'Ativo' : 'Inativo'}</strong> · Backend:{' '}
                <strong className="text-indigo-300 uppercase">{debugInfo.backend}</strong> · Blocos:{' '}
                <strong className="text-zinc-200">{debugInfo.render_calls}</strong> · MIDI Rx:{' '}
                <strong className="text-emerald-300">{debugInfo.midi_rx_count}</strong> · Pico:{' '}
                <strong className="text-zinc-200">{debugInfo.last_peak.toFixed(3)}</strong>
              </span>
              {debugInfo.last_error && (
                <span className="text-red-400">Erro: {debugInfo.last_error}</span>
              )}
              {lastMidiInfo && (
                <span className="w-full text-[9.5px] text-zinc-500 truncate">
                  Último MIDI: <span className="text-zinc-300">{lastMidiInfo}</span>
                </span>
              )}
            </div>
          )}

          {/* Parâmetros do Plugin (se houver ui_schema) */}
          {controls.length > 0 ? (
            <div className="flex flex-wrap gap-5 p-3 bg-zinc-900/20 border border-zinc-900/60 rounded-xl">
              {controls.map((ctrl) => {
                const min = typeof ctrl.min === 'number' ? ctrl.min : 0;
                const max = typeof ctrl.max === 'number' ? ctrl.max : 1;
                const savedVal = currentPlugin.parameters?.[ctrl.index];
                const numDefault =
                  typeof ctrl.currentValue === 'number'
                    ? ctrl.currentValue
                    : typeof ctrl.defaultValue === 'number'
                    ? ctrl.defaultValue
                    : min;
                const val = typeof savedVal === 'number' ? savedVal : numDefault;

                return (
                  <Knob
                    key={ctrl.id || ctrl.index}
                    label={ctrl.name}
                    value={val}
                    min={min}
                    max={max}
                    step={ctrl.step || (max - min) / 100 || 0.01}
                    unit={ctrl.unit || ctrl.label || ''}
                    color="#818cf8"
                    onChange={(v) => handleParamChange(ctrl, v)}
                  />
                );
              })}
            </div>
          ) : (
            <div className="text-[11px] text-zinc-400 bg-zinc-900/20 border border-zinc-900/60 rounded-lg px-3 py-2.5">
              {currentPlugin.format === 'soundfont'
                ? 'SoundFont (.sf2) carregado com síntese polifônica nativa em tempo real (Preset 0).'
                : 'Instrumento pronto para receber eventos MIDI na faixa. Use seu controlador MIDI ou o teclado de teste abaixo.'}
            </div>
          )}

          {/* Mini Teclado de Audição Rápida + Drum Pads GM */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                Teclado de Audição Rápida (Oitava C{octave})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOctave((o) => Math.max(0, o - 1))}
                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                >
                  -8ª
                </button>
                <button
                  type="button"
                  onClick={() => setOctave((o) => Math.min(6, o + 1))}
                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                >
                  +8ª
                </button>
              </div>
            </div>

            {(() => {
              const baseNote = (octave + 1) * 12;
              const keys = Array.from({ length: 13 }, (_, idx) => {
                const note = Math.min(127, baseNote + idx);
                const name = NOTE_NAMES[note % 12];
                const oct = Math.floor(note / 12) - 1;
                return {
                  note,
                  label: `${name}${oct}`,
                  black: name.includes('#'),
                };
              });
              return (
                <div className="flex items-stretch gap-1 select-none">
                  {keys.map((k) => {
                    const isPressed = activeNotes.has(k.note);
                    return (
                      <button
                        key={k.note}
                        type="button"
                        onMouseDown={() => triggerNoteOn(k.note)}
                        onMouseUp={() => triggerNoteOff(k.note)}
                        onMouseLeave={() => triggerNoteOff(k.note)}
                        className={`flex-1 h-12 rounded-md border text-[10px] font-mono font-semibold flex items-end justify-center pb-1.5 transition-colors cursor-pointer ${
                          k.black
                            ? isPressed
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:bg-zinc-800'
                            : isPressed
                            ? 'bg-indigo-500 border-indigo-300 text-white'
                            : 'bg-zinc-200 border-zinc-400 text-zinc-900 hover:bg-white'
                        }`}
                      >
                        {k.label}
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-500 mr-1">
                Pads Bateria (GM):
              </span>
              {DRUM_PADS.map((pad) => {
                const isPressed = activeNotes.has(pad.note);
                return (
                  <button
                    key={pad.note}
                    type="button"
                    onMouseDown={() => triggerNoteOn(pad.note)}
                    onMouseUp={() => triggerNoteOff(pad.note)}
                    onMouseLeave={() => triggerNoteOff(pad.note)}
                    className={`px-2.5 py-1 rounded-md border text-[10px] font-mono font-semibold transition-colors cursor-pointer ${
                      isPressed
                        ? 'bg-indigo-600 border-indigo-400 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                    }`}
                    title={`Nota MIDI ${pad.note}`}
                  >
                    {pad.label} ({pad.note})
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-zinc-950/30 border border-dashed border-zinc-800 rounded-xl p-5 flex flex-col gap-3">
          <div className="text-center flex flex-col items-center gap-1.5">
            <Piano className="w-6 h-6 text-indigo-400/70" />
            <p className="text-xs font-medium text-zinc-300">
              {visibleInstruments.length > 0
                ? 'Clique em um instrumento abaixo para carregar nesta faixa'
                : 'Nenhum instrumento virtual encontrado na biblioteca'}
            </p>
            <p className="text-[11px] text-zinc-500 max-w-md">
              Suporta <span className="text-zinc-300 font-mono">.vst3</span> (VST3),{' '}
              <span className="text-zinc-300 font-mono">.dll</span> (VST2) e{' '}
              <span className="text-zinc-300 font-mono">.sf2</span> (SoundFont).
            </p>
            {otherPlugins.length > 0 && (
              <label className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAllPlugins}
                  onChange={(e) => setShowAllPlugins(e.target.checked)}
                  className="accent-indigo-500 cursor-pointer"
                />
                <span>Mostrar também outros plugins não classificados ({otherPlugins.length})</span>
              </label>
            )}
          </div>

          {visibleInstruments.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {visibleInstruments.map((item) => (
                <button
                  key={item.file_path}
                  type="button"
                  disabled={loading}
                  onClick={() => handleSelectInstrument(item.file_path)}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-900/60 hover:bg-indigo-950/40 border border-zinc-800 hover:border-indigo-500/50 text-left transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="text-xs font-medium text-zinc-200 truncate">
                    {item.name}
                  </span>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-indigo-300 shrink-0">
                    {item.format}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

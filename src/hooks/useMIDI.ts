import { useState, useEffect, useRef } from 'react';
import { virtualInstrumentEngine } from '../services/virtualInstrumentEngine';
import { audioEngine } from '../services/audioEngine';
import { AudioTrack } from '../types/daw';

// ─── MIDI Learn Map ───────────────────────────────────────────────────────────────────
/**
 * Maps a physical CC code to a DAW parameter target.
 * Each entry in the array applies to all tracks with a matching deviceId (or 'all').
 */
export type MidiLearnTarget = 'volume' | 'pan';
export interface MidiLearnEntry {
  ccNumber: number;         // e.g. 7, 10, 74…
  trackId: string;          // Target track ID
  target: MidiLearnTarget;  // 'volume' or 'pan'
}
/** Global, mutable MIDI Learn map. Call setMidiLearnMap() to update from UI. */
let midiLearnEntries: MidiLearnEntry[] = [];
export function getMidiLearnEntries(): MidiLearnEntry[] { return midiLearnEntries; }
export function setMidiLearnEntries(entries: MidiLearnEntry[]): void { midiLearnEntries = entries; }

export interface MIDIDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

// ─── Singleton MIDI Hardware Hub ─────────────────────────────────────────────
type MIDIMessageListener = (event: any, sourceDeviceId?: string) => void;
type DevicesChangeListener = (devices: MIDIDeviceInfo[]) => void;

let isMidiInitialized = false;
let globalDevices: MIDIDeviceInfo[] = [];
const midiMessageListeners = new Set<MIDIMessageListener>();
const devicesChangeListeners = new Set<DevicesChangeListener>();

function dispatchMIDIMessage(event: any, sourceDeviceId?: string) {
  for (const listener of midiMessageListeners) {
    try {
      listener(event, sourceDeviceId);
    } catch (err) {
      console.error('[Web MIDI] Erro no listener:', err);
    }
  }
}

function updateGlobalDevices(midiAccess: any) {
  const inputList: MIDIDeviceInfo[] = [];
  midiAccess.inputs.forEach((entry: any) => {
    inputList.push({
      id: entry.id,
      name: entry.name || 'Dispositivo Desconhecido',
      manufacturer: entry.manufacturer || 'Genérico',
    });
    // Conecta o despachante centralizado passando estritamente o ID do dispositivo de hardware
    entry.onmidimessage = (event: any) => dispatchMIDIMessage(event, entry.id);
  });
  globalDevices = inputList;
  devicesChangeListeners.forEach((cb) => cb(inputList));
}

function initGlobalMIDI() {
  if (isMidiInitialized || typeof navigator === 'undefined' || !(navigator as any).requestMIDIAccess) {
    return;
  }
  isMidiInitialized = true;
  (navigator as any).requestMIDIAccess().then(
    (midiAccess: any) => {
      updateGlobalDevices(midiAccess);
      midiAccess.onstatechange = () => updateGlobalDevices(midiAccess);
    },
    (err: any) => {
      console.warn('[Web MIDI] Acesso negado ou não suportado:', err);
    }
  );
}

/** Hook leve para listar dispositivos MIDI em componentes de UI sem interceptar notas */
export function useMIDIDevices() {
  const [devices, setDevices] = useState<MIDIDeviceInfo[]>(globalDevices);
  const [isSupported] = useState<boolean>(
    typeof navigator !== 'undefined' && Boolean((navigator as any).requestMIDIAccess)
  );

  useEffect(() => {
    initGlobalMIDI();
    if (globalDevices.length > 0) {
      setDevices(globalDevices);
    }
    const handler = (newDevices: MIDIDeviceInfo[]) => setDevices(newDevices);
    devicesChangeListeners.add(handler);
    return () => {
      devicesChangeListeners.delete(handler);
    };
  }, []);

  return { isSupported, devices };
}

/** Hook principal de controle MIDI com roteamento isolado multipista e prevenção de notas presas */
export function useMIDI(
  onNoteOn?: (note: number, velocity: number, deviceId?: string) => void,
  onNoteOff?: (note: number, deviceId?: string) => void,
  selectedTrackId?: string | null,
  tracks?: AudioTrack[]
) {
  const [devices, setDevices] = useState<MIDIDeviceInfo[]>(globalDevices);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [isSupported] = useState<boolean>(
    typeof navigator !== 'undefined' && Boolean((navigator as any).requestMIDIAccess)
  );
  const [lastNote, setLastNote] = useState<{ note: number; velocity: number; time: number } | null>(null);

  // Filtro de duplicação por hardware controller (chave deviceId:note)
  const activeNotesRef = useRef<Set<string>>(new Set());

  // Refs para manter callbacks e estados atualizados em tempo real sem reconectar listeners
  const onNoteOnRef = useRef(onNoteOn);
  onNoteOnRef.current = onNoteOn;
  const onNoteOffRef = useRef(onNoteOff);
  onNoteOffRef.current = onNoteOff;
  const selectedTrackIdRef = useRef(selectedTrackId);
  selectedTrackIdRef.current = selectedTrackId;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  // Silenciamento Preventivo ao Mudar de Track
  const prevTrackIdRef = useRef(selectedTrackId);
  useEffect(() => {
    const prevId = prevTrackIdRef.current;
    prevTrackIdRef.current = selectedTrackId;

    if (prevId && prevId !== selectedTrackId) {
      const prevTrack = tracksRef.current?.find((t) => t.id === prevId);
      if (prevTrack && !prevTrack.isArmed) {
        virtualInstrumentEngine.allMidiNotesOff(prevId);
        audioEngine.allMidiNotesOff(prevId);
      }
    }
  }, [selectedTrackId]);

  useEffect(() => {
    initGlobalMIDI();

    const handleDevicesChange = (list: MIDIDeviceInfo[]) => {
      setDevices(list);
      if (list.length > 0) {
        setSelectedDevice((prev) => prev || list[0].id);
      }
    };
    devicesChangeListeners.add(handleDevicesChange);
    if (globalDevices.length > 0) {
      handleDevicesChange(globalDevices);
    }

    const handleMIDIMessage: MIDIMessageListener = (event: any, sourceDeviceId?: string) => {
      if (!event?.data || event.data.length < 2) return;
      const [statusByte, data1, data2 = 0] = event.data;

      // Identifica o ID do dispositivo de hardware que gerou o sinal
      const deviceId: string | undefined = sourceDeviceId || event?.target?.id || undefined;

      // ─── Control Change (CC) Handler ───────────────────────────────────────────────
      const command = statusByte & 0xf0;
      if (command === 0xb0) {
        const ccNumber = data1;
        const ccValue  = data2;

        if (ccNumber === 64) {
          // ── CC64: Sustain Pedal ──
          // Route to all armed tracks or to the currently selected track
          const currentTracks = tracksRef.current || [];
          const currentSelectedId = selectedTrackIdRef.current;

          const targetTracks = currentTracks.filter((t) => {
            if (t.isArmed) return true;
            if (t.id === currentSelectedId) return true;
            return false;
          });

          const isDown = ccValue >= 64;
          if (targetTracks.length > 0) {
            targetTracks.forEach((t) => {
              virtualInstrumentEngine.setSustain(t.id, isDown);
            });
          } else if (currentSelectedId) {
            // Fallback: apply to selected track even if not armed
            virtualInstrumentEngine.setSustain(currentSelectedId, isDown);
          }
          return; // CC64 fully handled — skip Note On/Off logic below
        }

        // ── Other CCs: MIDI Learn ──
        // Look for a mapping entry that matches this CC number
        const matchingEntries = midiLearnEntries.filter((e) => e.ccNumber === ccNumber);
        if (matchingEntries.length > 0) {
          const normalizedValue = ccValue / 127; // 0.0 → 1.0
          matchingEntries.forEach((entry) => {
            if (entry.target === 'volume') {
              // Map 0–1 to -60dB–0dB (log scale)
              const db = normalizedValue <= 0 ? -Infinity : (normalizedValue - 1) * 60;
              virtualInstrumentEngine.setChannelVolume(entry.trackId, db);
              (audioEngine as any).setTrackVolume?.(entry.trackId, db);
            } else if (entry.target === 'pan') {
              // Map 0–1 to -1–1
              const pan = (normalizedValue * 2) - 1;
              virtualInstrumentEngine.setChannelPan(entry.trackId, pan);
            }
          });
        }

        // Forward CC to external callbacks if any are registered
        if (onNoteOnRef.current) {
          // not a note; do not fire note callbacks
        }
        return; // CC fully handled
      }

      // ─── Note On / Note Off Handler ───────────────────────────────────────────────
      const note     = data1;
      const velocity = data2;
      const isNoteOn = (command === 0x90 || statusByte === 0x90) && velocity > 0;
      const isNoteOff =
        command === 0x80 ||
        statusByte === 0x80 ||
        ((command === 0x90 || statusByte === 0x90) && velocity === 0);

      const activeNotes = activeNotesRef.current;
      const noteKey = `${deviceId || 'all'}:${note}`;

      if (isNoteOn) {
        // Se a mesma nota já estiver soando neste dispositivo, desliga a voz anterior para evitar empilhamento
        if (activeNotes.has(noteKey)) {
          if (onNoteOffRef.current) {
            onNoteOffRef.current(note, deviceId);
          }
          activeNotes.delete(noteKey);
        }

        activeNotes.add(noteKey);
        setLastNote({ note, velocity, time: Date.now() });

        if (onNoteOnRef.current) {
          onNoteOnRef.current(note, velocity, deviceId);
        }
      } else if (isNoteOff) {
        activeNotes.delete(noteKey);
        if (onNoteOffRef.current) {
          onNoteOffRef.current(note, deviceId);
        }
      }
    };

    midiMessageListeners.add(handleMIDIMessage);
    return () => {
      midiMessageListeners.delete(handleMIDIMessage);
      devicesChangeListeners.delete(handleDevicesChange);
    };
  }, []);

  return {
    isSupported,
    devices,
    selectedDevice,
    setSelectedDevice,
    lastNote,
  };
}

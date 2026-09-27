import { useState, useEffect, useRef } from 'react';
import { virtualInstrumentEngine } from '../services/virtualInstrumentEngine';
import { audioEngine } from '../services/audioEngine';
import { AudioTrack } from '../types/daw';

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
      const [statusByte, note, velocity = 0] = event.data;

      // Identifica o ID do dispositivo de hardware que gerou o sinal
      const deviceId: string | undefined = sourceDeviceId || event?.target?.id || undefined;

      const command = statusByte & 0xf0;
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

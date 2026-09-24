import { useState, useEffect, useCallback } from 'react';

export interface MIDIDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export function useMIDI(
  onNoteOn?: (note: number, velocity: number) => void,
  onNoteOff?: (note: number) => void
) {
  const [devices, setDevices] = useState<MIDIDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [lastNote, setLastNote] = useState<{ note: number; velocity: number; time: number } | null>(null);

  // Manipulador de mensagens MIDI recebidas
  const handleMIDIMessage = useCallback(
    (event: any) => {
      const [command, note, velocity] = event.data;
      // Command 144 a 159 (0x90) geralmente representam Note On (com velocity > 0)
      // Command 128 a 143 (0x80) representam Note Off (ou Note On com velocity 0)
      const isNoteOn = (command & 0xf0) === 0x90 && velocity > 0;
      const isNoteOff =
        (command & 0xf0) === 0x80 || ((command & 0xf0) === 0x90 && velocity === 0);

      if (isNoteOn) {
        setLastNote({ note, velocity, time: Date.now() });
        if (onNoteOn) {
          onNoteOn(note, velocity);
        }
      } else if (isNoteOff) {
        if (onNoteOff) {
          onNoteOff(note);
        }
      }
    },
    [onNoteOn, onNoteOff]
  );

  const updateDevices = useCallback((midiAccess: any) => {
    const inputList: MIDIDeviceInfo[] = [];

    midiAccess.inputs.forEach((entry: any) => {
      inputList.push({
        id: entry.id,
        name: entry.name || 'Dispositivo Desconhecido',
        manufacturer: entry.manufacturer || 'Genérico',
      });

      // Atribui o listener de mensagens para cada entrada disponível
      entry.onmidimessage = handleMIDIMessage;
    });

    setDevices(inputList);

    // Auto-select first device if none is selected
    if (inputList.length > 0) {
      setSelectedDevice((prev) => prev || inputList[0].id);
    }
  }, [handleMIDIMessage]);

  // Inicializar e escutar dispositivos MIDI (USB e Bluetooth emparelhados no OS)
  useEffect(() => {
    const nav = navigator as any;
    if (!nav.requestMIDIAccess) {
      setIsSupported(false);
      console.warn('Web MIDI API não é suportada neste navegador.');
      return;
    }

    nav.requestMIDIAccess().then(
      (midiAccess: any) => {
        updateDevices(midiAccess);

        // Ouve mudanças (conectar/desconectar dispositivos USB ou Bluetooth)
        midiAccess.onstatechange = () => updateDevices(midiAccess);
      },
      (err: any) => {
        console.error('Falha ao acessar dispositivos MIDI:', err);
      }
    );
  }, [updateDevices]);

  return {
    isSupported,
    devices,
    selectedDevice,
    setSelectedDevice,
    lastNote,
  };
}

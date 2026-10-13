import { useState, useEffect, useRef, useCallback } from 'react';
import { midiService, MIDIDeviceInfo } from '../services/midiService';
import { virtualInstrumentEngine } from '../services/virtualInstrumentEngine';
import { audioEngine } from '../services/audioEngine';
import { AudioTrack } from '../types/daw';

// Exporta o serviço e os tipos para uso direto em qualquer parte do sistema
export { midiService };
export type { MIDIDeviceInfo };

// ─── MIDI Learn Map ───────────────────────────────────────────────────────────────────
/**
 * Mapeia um código CC físico para um parâmetro da DAW.
 */
export type MidiLearnTarget = 'volume' | 'pan';
export interface MidiLearnEntry {
  ccNumber: number;         // ex: 7, 10, 74…
  trackId: string;          // ID da faixa alvo
  target: MidiLearnTarget;  // 'volume' ou 'pan'
}

let midiLearnEntries: MidiLearnEntry[] = [];
export function getMidiLearnEntries(): MidiLearnEntry[] { return midiLearnEntries; }
export function setMidiLearnEntries(entries: MidiLearnEntry[]): void { midiLearnEntries = entries; }

/**
 * Hook leve para listar controladores MIDI (USB e Bluetooth) em componentes de UI
 * Atualiza automaticamente via webmidi.js quando dispositivos são conectados/desconectados.
 */
export function useMIDIDevices() {
  const [devices, setDevices] = useState<MIDIDeviceInfo[]>(() => midiService.getInputs());
  const [isSupported] = useState<boolean>(() => midiService.isMidiSupported());
  const [isEnabled, setIsEnabled] = useState<boolean>(() => midiService.isMidiEnabled());

  useEffect(() => {
    let cancelled = false;
    const applyList = (updatedList: MIDIDeviceInfo[]) => {
      if (cancelled) return;
      setDevices(updatedList);
      setIsEnabled(midiService.isMidiEnabled());
    };

    midiService.init().then((ok) => {
      if (cancelled) return;
      setIsEnabled(ok && midiService.isMidiEnabled());
      applyList(midiService.refreshInputs());
      window.setTimeout(() => {
        if (!cancelled) applyList(midiService.refreshInputs());
      }, 250);
    });

    const unsubscribe = midiService.onDevicesChange(applyList);
    const onFocus = () => applyList(midiService.refreshInputs());
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return { isSupported, isEnabled, devices };
}

/**
 * Hook principal de controle e roteamento MIDI profissional
 * Utiliza webmidi.js para conexão limpa com teclado USB/Bluetooth,
 * tratamento de noteon, noteoff, pitch bend, CC64 (sustain) e reconexão em tempo real.
 */
export function useMIDI(
  onNoteOn?: (note: number, velocity: number, deviceId?: string) => void,
  onNoteOff?: (note: number, deviceId?: string) => void,
  selectedTrackId?: string | null,
  tracks?: AudioTrack[],
  onPitchBend?: (value: number, deviceId?: string) => void
) {
  const [devices, setDevices] = useState<MIDIDeviceInfo[]>(() => midiService.getInputs());
  const [selectedDevice, setSelectedDeviceState] = useState<string>(() => midiService.getPreferredInputDevice());
  const [isSupported] = useState<boolean>(() => midiService.isMidiSupported());
  const [isEnabled, setIsEnabled] = useState<boolean>(() => midiService.isMidiEnabled());
  const [lastNote, setLastNote] = useState<{ note: number; velocity: number; time: number } | null>(null);
  const [pitchBend, setPitchBend] = useState<number>(0);

  const setSelectedDevice = useCallback((id: string) => {
    midiService.setPreferredInputDevice(id);
    setSelectedDeviceState(id);
  }, []);

  // Refs para manter callbacks e estados sempre sincronizados sem desconectar ouvintes
  const onNoteOnRef = useRef(onNoteOn);
  onNoteOnRef.current = onNoteOn;
  const onNoteOffRef = useRef(onNoteOff);
  onNoteOffRef.current = onNoteOff;
  const onPitchBendRef = useRef(onPitchBend);
  onPitchBendRef.current = onPitchBend;
  const selectedTrackIdRef = useRef(selectedTrackId);
  selectedTrackIdRef.current = selectedTrackId;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const selectedDeviceRef = useRef(selectedDevice);
  selectedDeviceRef.current = selectedDevice;

  // Silenciamento preventivo ao alternar de faixa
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
    // Inicialização assíncrona do WebMidi.js
    midiService.init().then((ok) => {
      setIsEnabled(ok && midiService.isMidiEnabled());
      const inputs = midiService.getInputs();
      setDevices(inputs);
      setSelectedDeviceState(midiService.getPreferredInputDevice());
    });

    // 1. Escuta mudanças na lista de dispositivos (reconexão automática USB / Bluetooth)
    const unsubDevices = midiService.onDevicesChange((updatedList) => {
      setDevices(updatedList);
      setIsEnabled(midiService.isMidiEnabled());
      setSelectedDeviceState(midiService.getPreferredInputDevice());
    });

    // 2. Note On
    const unsubNoteOn = midiService.onNoteOn((note, velocity, deviceId) => {
      setLastNote({ note, velocity, time: Date.now() });

      if (onNoteOnRef.current) {
        onNoteOnRef.current(note, velocity, deviceId);
      } else {
        // Fallback: quando usado em modais ou sem callback customizado,
        // garante feedback sonoro imediato na trilha selecionada ou sintetizador de preview
        const targetId = selectedTrackIdRef.current || 'preview_track';
        try {
          audioEngine.init();
          audioEngine.resume();
          if (virtualInstrumentEngine.hasInstrument(targetId)) {
            virtualInstrumentEngine.triggerMidiNoteOn(targetId, note, velocity);
          } else {
            audioEngine.playMidiNoteOn(note, velocity, targetId, 'synth');
          }
        } catch {}
      }
    });

    // 3. Note Off
    const unsubNoteOff = midiService.onNoteOff((note, deviceId) => {
      if (onNoteOffRef.current) {
        onNoteOffRef.current(note, deviceId);
      } else {
        const targetId = selectedTrackIdRef.current || 'preview_track';
        try {
          if (virtualInstrumentEngine.hasInstrument(targetId)) {
            virtualInstrumentEngine.triggerMidiNoteOff(targetId, note);
          } else {
            audioEngine.playMidiNoteOff(note, targetId);
          }
        } catch {}
      }
    });

    // 4. Pitch Bend
    const unsubPitchBend = midiService.onPitchBend((bendVal, deviceId) => {
      setPitchBend(bendVal);

      // Notifica callback customizado
      if (onPitchBendRef.current) {
        onPitchBendRef.current(bendVal, deviceId);
      }

      // Aplica pitch bend à trilha atualmente ativa/selecionada ou armada
      const currentTracks = tracksRef.current || [];
      const currentSelected = selectedTrackIdRef.current;
      const targetTracks = currentTracks.filter((t) => t.isArmed || t.id === currentSelected);

      targetTracks.forEach((t) => {
        virtualInstrumentEngine.setPitchBend(t.id, bendVal);
        audioEngine.setPitchBend(t.id, bendVal);
      });
      if (targetTracks.length === 0 && currentSelected) {
        virtualInstrumentEngine.setPitchBend(currentSelected, bendVal);
        audioEngine.setPitchBend(currentSelected, bendVal);
      }
    });

    // 5. Control Change (Pedal CC64, MIDI Learn, etc.)
    const unsubCC = midiService.onControlChange((ccNumber, ccValue, _deviceId) => {
      if (ccNumber === 64) {
        // ── CC64: Pedal de Sustain ──
        const isSustainInverted = localStorage.getItem('sonority_sustain_inverted') === 'true';
        const isDown = isSustainInverted ? ccValue < 64 : ccValue >= 64;

        const currentTracks = tracksRef.current || [];
        const currentSelectedId = selectedTrackIdRef.current;

        // Pistas armadas ou selecionada
        const targetTracks = currentTracks.filter((t) => t.isArmed || t.id === currentSelectedId);

        if (targetTracks.length > 0) {
          targetTracks.forEach((t) => {
            virtualInstrumentEngine.setSustain(t.id, isDown);
            audioEngine.setSustain(t.id, isDown);
          });
        } else if (currentSelectedId) {
          virtualInstrumentEngine.setSustain(currentSelectedId, isDown);
          audioEngine.setSustain(currentSelectedId, isDown);
        }
        return;
      }

      // ── CC1: Modulation Wheel ──
      if (ccNumber === 1) {
        const modNormalized = ccValue / 127;
        const currentSelectedId = selectedTrackIdRef.current;
        if (currentSelectedId) {
          // Ajusta parâmetros sutis de filtro ou expressão
          const cutoff = 2000 + modNormalized * 12000;
          virtualInstrumentEngine.setParameter(currentSelectedId, 'cutoff', cutoff);
        }
        return;
      }

      // ── Outros CCs: MIDI Learn ──
      const matchingEntries = midiLearnEntries.filter((e) => e.ccNumber === ccNumber);
      if (matchingEntries.length > 0) {
        const normalizedValue = ccValue / 127;
        matchingEntries.forEach((entry) => {
          if (entry.target === 'volume') {
            const db = normalizedValue <= 0 ? -Infinity : (normalizedValue - 1) * 60;
            virtualInstrumentEngine.setChannelVolume(entry.trackId, db);
            (audioEngine as any).setTrackVolume?.(entry.trackId, db);
          } else if (entry.target === 'pan') {
            const pan = normalizedValue * 2 - 1;
            virtualInstrumentEngine.setChannelPan(entry.trackId, pan);
          }
        });
      }
    });

    return () => {
      unsubDevices();
      unsubNoteOn();
      unsubNoteOff();
      unsubPitchBend();
      unsubCC();
    };
  }, []);

  const panic = () => {
    midiService.panic();
    const currentSelectedId = selectedTrackIdRef.current;
    if (currentSelectedId) {
      virtualInstrumentEngine.allMidiNotesOff(currentSelectedId);
      audioEngine.allMidiNotesOff(currentSelectedId);
    }
  };

  const refreshDevices = () => {
    const list = midiService.refreshInputs();
    setDevices(list);
    return list;
  };

  return {
    isSupported,
    isEnabled,
    devices,
    selectedDevice,
    setSelectedDevice,
    lastNote,
    pitchBend,
    panic,
    refreshDevices,
  };
}

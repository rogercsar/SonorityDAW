import React from 'react';
import { useMIDI } from '../../hooks/useMIDI';
import { Piano, Radio, CheckCircle, AlertTriangle, Activity } from 'lucide-react';

interface MIDIControllerSelectorProps {
  onNoteOn?: (note: number, velocity: number) => void;
  onNoteOff?: (note: number) => void;
}

// Helper to convert MIDI note number (0-127) to musical pitch (e.g., 60 -> C4)
function getMidiNoteName(midiNumber: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(midiNumber / 12) - 1;
  const noteIndex = midiNumber % 12;
  return `${noteNames[noteIndex]}${octave}`;
}

export const MIDIControllerSelector: React.FC<MIDIControllerSelectorProps> = ({
  onNoteOn,
  onNoteOff,
}) => {
  const { isSupported, devices, selectedDevice, setSelectedDevice, lastNote } = useMIDI(
    onNoteOn,
    onNoteOff
  );

  if (!isSupported) {
    return (
      <div className="p-4 bg-rose-950/40 border border-rose-800/60 text-rose-300 rounded-xl text-xs flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 text-rose-400 mt-0.5" />
        <div>
          <span className="font-bold block">Web MIDI API Não Suportada</span>
          <span>
            Seu navegador atual não suporta conexões MIDI. Recomendamos o uso do Google Chrome, Microsoft Edge ou Opera.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-neutral-950/80 border border-neutral-800 p-4 rounded-xl text-neutral-100 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Piano className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-200">
            Controladores MIDI (USB & Bluetooth)
          </h4>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono">
          <Radio className={`w-3 h-3 ${devices.length > 0 ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'}`} />
          <span className={devices.length > 0 ? 'text-emerald-400 font-semibold' : 'text-neutral-500'}>
            {devices.length > 0 ? `${devices.length} Conectado(s)` : 'Aguardando Dispositivo'}
          </span>
        </div>
      </div>

      <p className="text-[11px] text-neutral-400 leading-relaxed">
        Conecte seu teclado via USB ou emparelhe via Bluetooth nas configurações do seu sistema operacional para acionar sintetizadores e instrumentos virtuais instantaneamente com latência zero.
      </p>

      {devices.length === 0 ? (
        <div className="text-xs text-amber-300/90 bg-amber-950/30 border border-amber-800/40 p-3 rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>Nenhum dispositivo MIDI detectado. Conecte um teclado ou ative o Bluetooth MIDI.</span>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="text-[11px] font-semibold text-neutral-400 block">
            Dispositivo MIDI de Entrada Ativo:
          </label>
          <select
            className="w-full bg-neutral-900 border border-neutral-700/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors"
            onChange={(e) => setSelectedDevice(e.target.value)}
            value={selectedDevice || ''}
          >
            <option value="" disabled>
              Selecione um controlador...
            </option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} ({device.manufacturer || 'USB/Bluetooth'})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Real-time MIDI Activity Monitor */}
      {lastNote && (
        <div className="p-2.5 rounded-lg bg-indigo-950/40 border border-indigo-800/50 flex items-center justify-between text-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
            <span className="text-neutral-400">Último Sinal Recebido:</span>
            <span className="font-mono font-bold text-white bg-indigo-900/60 px-2 py-0.5 rounded border border-indigo-700/40">
              {getMidiNoteName(lastNote.note)} (Nota {lastNote.note})
            </span>
          </div>
          <div className="font-mono text-[10px] text-neutral-400">
            Vel: <span className="text-emerald-400 font-bold">{lastNote.velocity}</span>/127
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { useMIDI } from '../../hooks/useMIDI';
import { Piano, Radio, AlertTriangle, Activity } from 'lucide-react';

interface MIDIControllerSelectorProps {
  onNoteOn?: (note: number, velocity: number) => void;
  onNoteOff?: (note: number) => void;
  selectedTrackId?: string | null;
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
  selectedTrackId,
}) => {
  const { isSupported, isEnabled, devices, selectedDevice, setSelectedDevice, lastNote, pitchBend, panic } = useMIDI(
    onNoteOn,
    onNoteOff,
    selectedTrackId
  );

  if (!isSupported) {
    return (
      <div className="p-4 bg-rose-950/20 border border-rose-900/40 text-rose-300 rounded-xl text-xs flex items-start gap-2.5">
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
    // Ajuste Estético Minimalista (Zinco)
    <div className="bg-zinc-900/20 border border-zinc-900 p-4 rounded-xl text-zinc-300 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Piano className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Controladores MIDI (USB & Bluetooth)
          </h4>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800/40">
            webmidi.js
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <Radio className={`w-3 h-3 ${devices.length > 0 ? 'text-emerald-400 animate-pulse' : 'text-zinc-500'}`} />
            <span className={devices.length > 0 ? 'text-emerald-400 font-semibold' : 'text-zinc-500'}>
              {devices.length > 0 ? `${devices.length} Conectado(s)` : isEnabled ? 'Aguardando Dispositivo' : 'Iniciando MIDI...'}
            </span>
          </div>
          {devices.length > 0 && (
            <button
              type="button"
              onClick={panic}
              className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-rose-900/40 text-zinc-400 hover:text-rose-300 border border-zinc-700 transition-colors cursor-pointer"
              title="Pânico MIDI: Silencia todas as vozes e reseta pitch bend imediatamente"
            >
              Panic
            </button>
          )}
        </div>
      </div>

      <p className="text-[11px] text-zinc-400 leading-relaxed">
        Conecte seu teclado via USB ou emparelhe via Bluetooth nas configurações do seu sistema operacional para acionar sintetizadores e instrumentos virtuais instantaneamente com latência zero e reconexão automática contínua.
      </p>

      {devices.length === 0 ? (
        <div className="text-xs text-amber-300/90 bg-amber-950/20 border border-amber-900/40 p-3 rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>Nenhum dispositivo MIDI detectado. Conecte um teclado USB ou ative o Bluetooth MIDI no sistema.</span>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="text-[11px] font-semibold text-zinc-400 block">
            Dispositivo MIDI de Entrada Ativo:
          </label>
          <select
            className="bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs px-3 py-2 w-full focus:outline-none focus:border-indigo-500/80 transition-colors cursor-pointer"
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {lastNote ? (
          <div className="p-2.5 rounded-lg bg-zinc-950/60 border border-zinc-850 flex items-center justify-between text-xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
              <span className="text-zinc-400">Última Nota:</span>
              <span className="font-mono font-bold text-zinc-100 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                {getMidiNoteName(lastNote.note)} (Nota {lastNote.note})
              </span>
            </div>
            <div className="font-mono text-[10px] text-zinc-400">
              Vel: <span className="text-emerald-400 font-bold">{lastNote.velocity}</span>/127
            </div>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-zinc-950/40 border border-zinc-900 text-xs text-zinc-600 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-zinc-600" />
            <span>Nenhuma tecla pressionada</span>
          </div>
        )}

        {/* Pitch Bend Indicator */}
        <div className="p-2.5 rounded-lg bg-zinc-950/60 border border-zinc-850 flex items-center justify-between text-xs">
          <span className="text-zinc-400">Pitch Bend:</span>
          <div className="flex items-center gap-2">
            <div className="w-20 h-2 bg-zinc-900 rounded-full overflow-hidden relative border border-zinc-800">
              <div
                className="absolute top-0 bottom-0 bg-indigo-500 rounded-full transition-all duration-75"
                style={{
                  left: pitchBend >= 0 ? '50%' : `${50 + pitchBend * 50}%`,
                  width: `${Math.abs(pitchBend) * 50}%`,
                }}
              />
            </div>
            <span className="font-mono text-[10px] text-zinc-300 w-10 text-right">
              {pitchBend > 0 ? `+${pitchBend.toFixed(2)}` : pitchBend.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Sustain Pedal Polarity Control */}
      <div className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-950/60 border border-zinc-850 text-xs">
        <div>
          <span className="font-semibold text-zinc-300 block">Polaridade do Pedal de Sustain (CC64)</span>
          <span className="text-[10px] text-zinc-500">Alterne se o som continuar embolando ao soltar o pedal físico</span>
        </div>
        <button
          type="button"
          onClick={() => {
            const current = localStorage.getItem('sonority_sustain_inverted') === 'true';
            localStorage.setItem('sonority_sustain_inverted', String(!current));
            // Força re-render
            setSelectedDevice((d) => d);
          }}
          className={`px-3 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
            localStorage.getItem('sonority_sustain_inverted') === 'true'
              ? 'bg-amber-950/80 border-amber-700 text-amber-300'
              : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white'
          }`}
        >
          {localStorage.getItem('sonority_sustain_inverted') === 'true' ? 'Invertido (Fechado)' : 'Padrão (Aberto)'}
        </button>
      </div>
    </div>
  );
};

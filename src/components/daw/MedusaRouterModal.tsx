import React, { useState, useEffect } from 'react';
import { AudioTrack } from '../../types/daw';
import { audioEngine } from '../../services/audioEngine';
import { Layers, X, Power, Activity, ShieldCheck, Cpu } from 'lucide-react';

interface MedusaRouterModalProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: AudioTrack[];
}

export const MedusaRouterModal: React.FC<MedusaRouterModalProps> = ({
  isOpen,
  onClose,
  tracks,
}) => {
  // Estado local sincronizado do ganho de cada jack (trackId -> boolean)
  const [pinStates, setPinStates] = useState<Record<string, boolean>>({});

  // Sincroniza o estado visual via useEffect ao abrir a janela
  useEffect(() => {
    if (!isOpen) return;

    const initialMap: Record<string, boolean> = {};
    tracks.forEach((track) => {
      const pin = audioEngine.getTrackMedusaPin(track.id);
      // Se o pino existe e gain.value > 0, está conectado (padrão é 1)
      const isConnected = pin ? pin.gain.value > 0 : true;
      initialMap[track.id] = isConnected;
    });

    setPinStates(initialMap);
  }, [isOpen, tracks]);

  if (!isOpen) return null;

  // Manipula o hardware digital direto no AudioEngine sem estalos (pops)
  const handleTogglePin = (trackId: string) => {
    const currentState = pinStates[trackId] ?? true;
    const nextState = !currentState;

    setPinStates((prev) => ({ ...prev, [trackId]: nextState }));

    const pin = audioEngine.getTrackMedusaPin(trackId);
    const ctx = audioEngine.getContext();
    if (pin && ctx) {
      pin.gain.setTargetAtTime(nextState ? 1 : 0, ctx.currentTime, 0.015);
    }
  };

  const connectedCount = Object.values(pinStates).filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in select-none">
      <div className="bg-zinc-950/90 backdrop-blur-md border border-zinc-900 rounded-2xl w-full max-w-lg p-5 shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-900/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shadow-inner">
              <Layers className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-zinc-100 tracking-tight">
                  Matriz Central de Roteamento
                </h3>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  MEDUSA DSP
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Isolamento rígido de entradas e barramentos por Track ID
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 flex items-center justify-center transition-all"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar */}
        <div className="flex items-center justify-between px-3 py-2 mt-4 rounded-xl bg-zinc-900/40 border border-zinc-850/80 text-[11px]">
          <div className="flex items-center gap-2 text-zinc-400">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pinos Ativos na Medusa:</span>
            <span className="font-mono font-bold text-zinc-200">
              {connectedCount} / {tracks.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-[10.5px]">Isolamento Atômico</span>
          </div>
        </div>

        {/* Matrix Table */}
        <div className="flex-1 overflow-y-auto mt-4 pr-1 space-y-2 custom-scrollbar">
          {tracks.length === 0 ? (
            <div className="py-12 text-center text-zinc-500 text-xs flex flex-col items-center gap-2">
              <Cpu className="w-6 h-6 text-zinc-600" />
              Nenhuma faixa criada no projeto ainda.
            </div>
          ) : (
            <div className="border border-zinc-900 rounded-xl overflow-hidden bg-zinc-950/60 divide-y divide-zinc-900/80">
              {/* Header da Tabela */}
              <div className="grid grid-cols-12 px-3 py-2 bg-zinc-900/40 text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
                <div className="col-span-5">Origem / Canal</div>
                <div className="col-span-4 text-center">Jack da Medusa</div>
                <div className="col-span-3 text-right">Switch</div>
              </div>

              {/* Linhas da Tabela */}
              {tracks.map((track, index) => {
                const isConnected = pinStates[track.id] ?? true;
                const originLabel = track.instrument
                  ? `VI: ${track.instrument.toUpperCase()}`
                  : track.viPresetId
                  ? `Preset: ${track.viPresetId}`
                  : 'Canal de Áudio';

                return (
                  <div
                    key={track.id}
                    className="grid grid-cols-12 items-center px-3 py-2.5 hover:bg-zinc-900/30 transition-colors"
                  >
                    {/* Coluna 1: Origem / Track */}
                    <div className="col-span-5 flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0 shadow-sm"
                        style={{ backgroundColor: track.color || '#6366f1' }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-200 truncate">
                          {track.name || `Faixa ${index + 1}`}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono truncate">
                          {originLabel}
                        </div>
                      </div>
                    </div>

                    {/* Coluna 2: Status do Jack */}
                    <div className="col-span-4 flex justify-center">
                      {isConnected ? (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-[0_0_6px_rgba(16,185,129,0.2)] flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          CONNECTED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-zinc-900 text-zinc-500 border border-zinc-800">
                          BYPASS
                        </span>
                      )}
                    </div>

                    {/* Coluna 3: Power Switch Plano */}
                    <div className="col-span-3 flex justify-end">
                      <button
                        onClick={() => handleTogglePin(track.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1.5 border cursor-pointer ${
                          isConnected
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 shadow-[0_0_8px_rgba(16,185,129,0.15)]'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                        title={isConnected ? 'Desconectar da Medusa (Bypass)' : 'Reconectar à Medusa'}
                      >
                        <Power
                          className={`w-3 h-3 ${
                            isConnected ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        />
                        <span>{isConnected ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-zinc-900/80 flex items-center justify-between text-[11px] text-zinc-500">
          <span>Bypass corta o sinal na raiz antes do fader e do rack de efeitos</span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-850 text-zinc-300 border border-zinc-800 text-xs font-medium transition-all"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

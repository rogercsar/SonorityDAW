import React from 'react';
import { 
  Play, 
  Pause, 
  Square, 
  Circle, 
  Repeat, 
  Volume2, 
  Sparkles, 
  Download, 
  Save, 
  Sliders, 
  User, 
  Home,
  Piano
} from 'lucide-react';

interface ToolbarProps {
  isPlaying: boolean;
  isRecording: boolean;
  bpm: number;
  currentTime: number;
  projectName: string;
  isMetronomeActive: boolean;
  midiDeviceCount?: number;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onToggleRecord: () => void;
  onChangeBpm: (bpm: number) => void;
  onToggleMetronome: () => void;
  onOpenAIMaster: () => void;
  onOpenExport: () => void;
  onSaveProject: () => void;
  projectMode?: 'vs' | 'recording';
  onBackToVS?: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onGoHome: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  isPlaying,
  isRecording,
  bpm,
  currentTime,
  projectName,
  isMetronomeActive,
  midiDeviceCount = 0,
  onPlay,
  onPause,
  onStop,
  onToggleRecord,
  onChangeBpm,
  onToggleMetronome,
  onOpenAIMaster,
  onOpenExport,
  onSaveProject,
  projectMode,
  onBackToVS,
  onOpenSettings,
  onOpenProfile,
  onGoHome,
}: ToolbarProps) => {
  // Format seconds to mm:ss:ms
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
  };

  return (
    <header className="h-14 bg-neutral-950 border-b border-neutral-800 px-4 flex items-center justify-between z-30 select-none shadow-md">
      {/* Brand & Project Name */}
      <div className="flex items-center gap-3">
        <button
          onClick={onGoHome}
          className="flex items-center gap-2 group cursor-pointer"
          title="Ir para a Página Inicial"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 group-hover:scale-105 transition-transform">
            <Volume2 className="w-4 h-4 text-white" />
          </div>
          <span className="font-extrabold text-sm tracking-tight text-white hidden md:inline">
            SONORITY<span className="text-indigo-400">.DAW</span>
          </span>
        </button>

        <div className="h-5 w-px bg-neutral-800 hidden md:block" />

        <div className="flex items-center gap-2 max-w-sm truncate">
          <span className="text-xs font-semibold text-neutral-200 truncate">
            {projectName}
          </span>
          {projectMode === 'vs' ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/40 shrink-0">
              MODO VS
            </span>
          ) : (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800/80 text-neutral-400 border border-neutral-700/50 shrink-0">
              ESTÚDIO
            </span>
          )}
        </div>

        {projectMode === 'vs' && onBackToVS && (
          <button
            onClick={onBackToVS}
            className="text-[11px] font-medium text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 px-2 py-1 rounded-lg border border-white/10 transition-colors hidden lg:flex items-center gap-1"
          >
            Voltar ao Setlist VS
          </button>
        )}
      </div>

      {/* Center: Transport Controls & Metronome */}
      <div className="flex items-center gap-3">
        {/* Time display */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1 font-mono text-xs font-bold text-indigo-400 tracking-wider shadow-inner">
          {formatTime(currentTime)}
        </div>

        {/* Transport buttons */}
        <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-1 shadow-inner gap-1">
          <button
            onClick={onStop}
            className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
            title="Parar (Stop)"
          >
            <Square className="w-4 h-4" />
          </button>

          {isPlaying ? (
            <button
              onClick={onPause}
              className="p-2 rounded-lg bg-indigo-600 text-white shadow-md hover:bg-indigo-500 transition-all"
              title="Pausar"
            >
              <Pause className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onPlay}
              className="p-2 rounded-lg bg-indigo-600 text-white shadow-md hover:bg-indigo-500 transition-all glow-indigo"
              title="Reproduzir (Play)"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </button>
          )}

          <button
            onClick={onToggleRecord}
            className={`p-2 rounded-lg transition-all ${
              isRecording
                ? 'bg-red-600 text-white animate-pulse shadow-lg shadow-red-600/30'
                : 'text-neutral-400 hover:text-red-400 hover:bg-neutral-800'
            }`}
            title="Gravar Microfone na Faixa Armada"
          >
            <Circle className={`w-4 h-4 ${isRecording ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* BPM Tempo Box */}
        <div className="flex items-center bg-neutral-900 border border-neutral-800 rounded-lg px-2.5 py-1 gap-1.5">
          <span className="text-[10px] font-bold text-neutral-500 uppercase">BPM</span>
          <input
            type="number"
            min="40"
            max="240"
            value={bpm}
            onChange={(e) => onChangeBpm(Number(e.target.value))}
            className="w-12 bg-transparent text-xs font-mono font-bold text-white outline-none text-center"
          />
        </div>

        {/* Metronome Button */}
        <button
          onClick={onToggleMetronome}
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all ${
            isMetronomeActive
              ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/50 shadow-sm'
              : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-neutral-200'
          }`}
          title="Ligar/Desligar Metrônomo"
        >
          <Repeat className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Metrônomo</span>
        </button>
      </div>

      {/* Right: AI Mix, Export, Save & User Navigation */}
      <div className="flex items-center gap-2">
        {/* AI Master Button */}
        <button
          onClick={onOpenAIMaster}
          className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:opacity-90 transition-all flex items-center gap-1.5 shadow-lg shadow-indigo-500/25 glow-indigo"
          title="Análise e Masterização por IA"
        >
          <Sparkles className="w-3.5 h-3.5 text-cyan-200 animate-spin" style={{ animationDuration: '6s' }} />
          <span>IA Smart Mix</span>
        </button>

        {/* Export / Render Button */}
        <button
          onClick={onOpenExport}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-900 text-neutral-200 border border-neutral-800 hover:bg-neutral-800 hover:border-neutral-700 transition-all flex items-center gap-1.5"
          title="Renderizar e Exportar Áudio"
        >
          <Download className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Exportar</span>
        </button>

        {/* Save Project */}
        <button
          onClick={onSaveProject}
          className="p-1.5 rounded-lg bg-neutral-900 text-neutral-300 border border-neutral-800 hover:text-white hover:bg-neutral-800 transition-colors"
          title="Salvar Projeto"
        >
          <Save className="w-4 h-4" />
        </button>

        <div className="h-5 w-px bg-neutral-800" />

        {/* MIDI Controller Status / Toggle */}
        <button
          onClick={onOpenSettings}
          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all ${
            midiDeviceCount > 0
              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-700/50 shadow-[0_0_8px_rgba(16,185,129,0.2)]'
              : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-neutral-200'
          }`}
          title={midiDeviceCount > 0 ? `${midiDeviceCount} Controlador(es) MIDI Conectado(s)` : 'Nenhum Controlador MIDI Detectado. Clique para configurar'}
        >
          <Piano className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {midiDeviceCount > 0 ? `MIDI (${midiDeviceCount})` : 'MIDI'}
          </span>
          {midiDeviceCount > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          )}
        </button>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          title="Configurações de Áudio e Tema"
        >
          <Sliders className="w-4 h-4" />
        </button>

        {/* Profile */}
        <button
          onClick={onOpenProfile}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
          title="Meu Perfil e Projetos"
        >
          <User className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};

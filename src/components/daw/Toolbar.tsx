import React, { useState, useRef, useEffect } from 'react';
import { 
  Volume2, 
  Sparkles, 
  Download, 
  Save, 
  Sliders, 
  User, 
  Piano,
  Menu,
  ChevronDown,
  Home,
  Cpu,
  Layers
} from 'lucide-react';

interface ToolbarProps {
  projectName?: string;
  midiDeviceCount?: number;
  onOpenAIMaster: () => void;
  onOpenExport: () => void;
  onSaveProject: () => void;
  onOpenMedusaRouter: () => void;
  projectMode?: 'vs' | 'recording';
  onBackToVS?: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onGoHome: () => void;
  onOpenCompanionScanner?: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  midiDeviceCount = 0,
  onOpenAIMaster,
  onOpenExport,
  onSaveProject,
  onOpenMedusaRouter,
  projectMode,
  onBackToVS,
  onOpenSettings,
  onOpenProfile,
  onGoHome,
  onOpenCompanionScanner,
}: ToolbarProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMenuOpen]);

  return (
    <header className="h-12 bg-zinc-950 border-b border-zinc-900 px-4 flex items-center justify-between z-30 select-none shadow-sm">
      {/* Brand & Mode Navigation */}
      <div className="flex items-center gap-3">
        <button
          onClick={onGoHome}
          className="flex items-center gap-2 group cursor-pointer"
          title="Ir para a Página Inicial"
        >
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 group-hover:scale-105 transition-transform">
            <Volume2 className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-extrabold text-xs tracking-tight text-zinc-100 hidden md:inline">
            SONORITY<span className="text-indigo-400">.DAW</span>
          </span>
        </button>

        {projectMode === 'vs' && onBackToVS && (
          <button
            onClick={onBackToVS}
            className="text-[10px] font-medium text-zinc-400 hover:text-zinc-200 bg-zinc-900/60 hover:bg-zinc-800 px-2 py-1 rounded-lg border border-zinc-850 transition-colors hidden lg:flex items-center gap-1"
          >
            Voltar ao Setlist VS
          </button>
        )}
      </div>

      {/* Right: Minimalist Actions & Studio Menu */}
      <div className="flex items-center gap-2" ref={menuRef}>
        {/* Quick Save */}
        <button
          onClick={onSaveProject}
          className="px-2.5 py-1 rounded-lg bg-zinc-900/40 text-zinc-400 border border-zinc-900 hover:border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900 transition-all flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          title="Salvar Projeto (Ctrl+S)"
        >
          <Save className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Salvar</span>
        </button>

        {/* Medusa Routing Matrix */}
        <button
          onClick={onOpenMedusaRouter}
          className="px-2.5 py-1 rounded-lg bg-zinc-900/40 text-zinc-400 border border-zinc-900 hover:border-zinc-800 hover:text-zinc-200 hover:bg-zinc-900 transition-all flex items-center gap-1.5 text-xs font-medium"
          title="Abrir Matriz de Roteamento (Medusa)"
        >
          <Layers className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Medusa</span>
        </button>

        {/* Minimalist Dropdown Menu Toggle */}
        <div className="relative">
          <button
            onClick={() => setIsMenuOpen(prev => !prev)}
            className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
              isMenuOpen
                ? 'bg-zinc-900 text-zinc-200 border-zinc-800 shadow-sm'
                : 'bg-zinc-900/40 text-zinc-400 border-zinc-900 hover:bg-zinc-900 hover:text-zinc-200 hover:border-zinc-800'
            }`}
            title="Menu de Ferramentas e Configurações"
          >
            <Menu className="w-3.5 h-3.5 text-zinc-400" />
            <span>Menu</span>
            {midiDeviceCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400" />
            )}
            <ChevronDown className={`w-3 h-3 text-zinc-400 transition-transform duration-150 ${isMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Minimalist Dropdown Floating Card */}
          {isMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-zinc-950/90 backdrop-blur-md border border-zinc-900 shadow-2xl p-1 z-50 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
              {/* Matriz Medusa */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenMedusaRouter();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
              >
                <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Layers className="w-3 h-3" />
                </div>
                <div className="flex flex-col">
                  <span className="font-medium text-zinc-200">Matriz de Roteamento</span>
                  <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Medusa / Patchbay DSP</span>
                </div>
              </button>

              {/* IA Smart Mix */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenAIMaster();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
              >
                <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Sparkles className="w-3 h-3" />
                </div>
                <div className="flex flex-col">
                  <span className="font-medium text-zinc-200">IA Smart Mix</span>
                  <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Masterização Inteligente</span>
                </div>
              </button>

              {/* VST Scanner & Companion Host */}
              {onOpenCompanionScanner && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenCompanionScanner();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                    <Cpu className="w-3 h-3" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-medium text-zinc-200">Scanner VST & Host</span>
                    <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Importar DLLs e SoundFonts</span>
                  </div>
                </button>
              )}

              {/* Export */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenExport();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-indigo-400 shrink-0 ml-1" />
                <div className="flex flex-col ml-0.5">
                  <span className="font-medium text-zinc-200">Exportar Áudio</span>
                  <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Renderizar WAV / MP3</span>
                </div>
              </button>

              <div className="h-px bg-zinc-900 my-0.5" />

              {/* MIDI Status & Settings */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Piano className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />
                  <span className="text-zinc-200">Controlador MIDI</span>
                </div>
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                  midiDeviceCount > 0
                    ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60'
                    : 'bg-zinc-900 text-zinc-500'
                }`}>
                  {midiDeviceCount > 0 ? `${midiDeviceCount} ON` : 'OFF'}
                </span>
              </button>

              {/* Settings */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5 text-cyan-400 shrink-0 ml-1" />
                <span className="text-zinc-200 ml-0.5">Configurações & Temas</span>
              </button>

              {/* Profile */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenProfile();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-amber-400 shrink-0 ml-1" />
                <span className="text-zinc-200 ml-0.5">Meu Perfil</span>
              </button>

              <div className="h-px bg-zinc-900 my-0.5" />

              {/* Home Navigation */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onGoHome();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-rose-400 transition-colors text-left cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 shrink-0 ml-1" />
                <span className="ml-0.5">Sair para o Início</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

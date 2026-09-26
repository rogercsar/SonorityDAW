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
  Cpu
} from 'lucide-react';

interface ToolbarProps {
  projectName?: string;
  midiDeviceCount?: number;
  onOpenAIMaster: () => void;
  onOpenExport: () => void;
  onSaveProject: () => void;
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
    <header className="h-14 bg-neutral-950 border-b border-neutral-800 px-4 flex items-center justify-between z-30 select-none shadow-md">
      {/* Brand & Mode Navigation */}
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

        {projectMode === 'vs' && onBackToVS && (
          <button
            onClick={onBackToVS}
            className="text-[11px] font-medium text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 px-2 py-1 rounded-lg border border-white/10 transition-colors hidden lg:flex items-center gap-1"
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
          className="px-2.5 py-1.5 rounded-lg bg-neutral-900 text-neutral-200 border border-neutral-800 hover:border-neutral-700 hover:text-white hover:bg-neutral-800 transition-all flex items-center gap-1.5 text-xs font-semibold shadow-xs"
          title="Salvar Projeto (Ctrl+S)"
        >
          <Save className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Salvar</span>
        </button>

        {/* Quick VST Scanner Button */}
        {onOpenCompanionScanner && (
          <button
            onClick={onOpenCompanionScanner}
            className="px-2.5 py-1.5 rounded-lg bg-neutral-900 text-neutral-200 border border-neutral-800 hover:border-neutral-700 hover:text-white hover:bg-neutral-800 transition-all flex items-center gap-1.5 text-xs font-semibold shadow-xs cursor-pointer"
            title="Abrir Scanner de VSTs Locais (Companion App)"
          >
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden md:inline">VST Host</span>
          </button>
        )}

        {/* Minimalist Dropdown Menu Toggle */}
        <div className="relative">
          <button
            onClick={() => setIsMenuOpen(prev => !prev)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-all shadow-xs ${
              isMenuOpen
                ? 'bg-neutral-800 text-white border-neutral-600 shadow-md ring-1 ring-neutral-700'
                : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:bg-neutral-800 hover:text-white hover:border-neutral-700'
            }`}
            title="Menu de Ferramentas e Configurações"
          >
            <Menu className="w-3.5 h-3.5 text-neutral-400" />
            <span>Menu</span>
            {midiDeviceCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            )}
            <ChevronDown className={`w-3 h-3 text-neutral-400 transition-transform duration-150 ${isMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Minimalist Dropdown Floating Card */}
          {isMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-neutral-900/95 backdrop-blur-md border border-neutral-800 shadow-2xl p-1.5 z-50 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
              {/* IA Smart Mix */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenAIMaster();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-neutral-800/80 hover:text-white transition-colors group text-left"
              >
                <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-sm">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col">
                  <span className="font-bold text-white">IA Smart Mix</span>
                  <span className="text-[10px] text-neutral-400 font-normal">Masterização Inteligente</span>
                </div>
              </button>

              {/* VST Scanner & Companion Host */}
              {onOpenCompanionScanner && (
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenCompanionScanner();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-neutral-800/80 hover:text-white transition-colors group text-left"
                >
                  <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shrink-0 shadow-sm">
                    <Cpu className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-bold text-white">Scanner VST & Host</span>
                    <span className="text-[10px] text-neutral-400 font-normal">Importar DLLs e SoundFonts</span>
                  </div>
                </button>
              )}

              {/* Export */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenExport();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/80 hover:text-white transition-colors text-left"
              >
                <Download className="w-4 h-4 text-indigo-400 shrink-0 ml-1" />
                <div className="flex flex-col ml-0.5">
                  <span className="font-medium text-neutral-100">Exportar Áudio</span>
                  <span className="text-[10px] text-neutral-400">Renderizar WAV / MP3</span>
                </div>
              </button>

              <div className="h-px bg-neutral-800 my-1" />

              {/* MIDI Status & Settings */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/80 hover:text-white transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Piano className="w-4 h-4 text-emerald-400 shrink-0 ml-1" />
                  <span className="text-neutral-200">Controlador MIDI</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                  midiDeviceCount > 0
                    ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/50'
                    : 'bg-neutral-800 text-neutral-400'
                }`}>
                  {midiDeviceCount > 0 ? `${midiDeviceCount} conectado` : 'Nenhum'}
                </span>
              </button>

              {/* Settings */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/80 hover:text-white transition-colors text-left"
              >
                <Sliders className="w-4 h-4 text-cyan-400 shrink-0 ml-1" />
                <span className="text-neutral-200 ml-0.5">Configurações & Temas</span>
              </button>

              {/* Profile */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenProfile();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800/80 hover:text-white transition-colors text-left"
              >
                <User className="w-4 h-4 text-amber-400 shrink-0 ml-1" />
                <span className="text-neutral-200 ml-0.5">Meu Perfil</span>
              </button>

              <div className="h-px bg-neutral-800 my-1" />

              {/* Home Navigation */}
              <button
                onClick={() => {
                  setIsMenuOpen(false);
                  onGoHome();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-400 hover:bg-neutral-800/80 hover:text-rose-400 transition-colors text-left"
              >
                <Home className="w-4 h-4 shrink-0 ml-1" />
                <span className="ml-0.5">Sair para o Início</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

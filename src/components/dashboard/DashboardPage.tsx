import React from 'react';
import { Music, Mic2, Zap, Cloud, Sliders, Cpu, User, Download } from 'lucide-react';

interface DashboardPageProps {
  user: any;
  onSelectMode: (mode: 'vs' | 'recording') => void;
  onLogout: () => void;
  onGoHome: () => void;
  onOpenProfile?: () => void;
}

export function DashboardPage({ user, onSelectMode, onLogout, onGoHome, onOpenProfile }: DashboardPageProps) {
  const displayName = user?.user_metadata?.name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Músico';

  return (
    <div className="dashboard-bg min-h-screen w-full flex flex-col">
      {/* Top nav */}
      <header className="flex items-center justify-between px-6 md:px-8 py-4 border-b border-white/10">
        <button onClick={onGoHome} className="flex items-center gap-2 group">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center">
            <Music size={16} className="text-white" />
          </div>
          <span className="font-extrabold text-sm tracking-tight text-white hidden md:inline">
            SONORITY<span className="text-indigo-400">.DAW</span>
          </span>
        </button>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <a
            href="/downloads/Sonority.DAW_0.2.0_x64-setup.exe"
            download="Sonority.DAW_0.2.0_x64-setup.exe"
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-indigo-200 transition-colors shadow-sm"
            title="Baixar instalador desktop para Windows (4.4 MB)"
          >
            <Download size={13} className="text-indigo-400" />
            <span className="font-semibold">Baixar Desktop</span>
          </a>

          {onOpenProfile && (
            <button
              onClick={onOpenProfile}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-white/20 text-neutral-200 hover:bg-white/10 transition-colors"
              title="Acessar Painel do Produtor e Downloads"
            >
              <User size={13} className="text-indigo-400" />
              <span>Meu Perfil</span>
            </button>
          )}

          <span className="text-sm text-neutral-400 hidden lg:inline">
            Olá, <span className="text-white font-medium">{displayName}</span>
          </span>

          <button
            onClick={onLogout}
            className="text-xs px-3 py-1.5 rounded-lg border border-white/20 text-neutral-300 hover:bg-white/10 transition-colors"
          >
            Sair
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="text-center mb-14">
          {/*<div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300 text-xs font-medium mb-4">
            <Zap size={12} />
            Plataforma DAW Web
          </div>*/}
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-3 tracking-tight">
            O que vamos fazer <span className="text-gradient-violet">hoje?</span>
          </h1>
          <p className="text-neutral-400 text-lg max-w-md mx-auto">
            Escolha o modo de trabalho e comece a criar.
          </p>
        </div>

        {/* Mode cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-2xl">
          {/* VS Mode Card */}
          <button
            id="btn-mode-vs"
            onClick={() => onSelectMode('vs')}
            className="mode-card group text-left"
          >
            <div className="mode-card-glow mode-card-glow-violet" />
            <div className="relative z-10">
              <div className="mode-card-icon bg-gradient-to-br from-violet-500 to-purple-700">
                <Music size={28} className="text-white" />
              </div>
              <h2 className="text-white text-xl font-bold mt-4 mb-2 group-hover:text-violet-200 transition-colors">
                Modo VS
              </h2>
              <p className="text-sm text-neutral-400 leading-relaxed mb-4">
                Medleys, playbacks e sets. Monte sequências de músicas com crossfade automático e controle de BPM.
              </p>
              <div className="flex flex-wrap gap-2">
                {['Playbacks', 'Medley', 'Crossfade', 'Ordem'].map((tag) => (
                  <span key={tag} className="tag tag-violet">{tag}</span>
                ))}
              </div>
            </div>
            <div className="mode-card-arrow">→</div>
          </button>

          {/* Recording Mode Card */}
          <button
            id="btn-mode-recording"
            onClick={() => onSelectMode('recording')}
            className="mode-card group text-left"
          >
            <div className="mode-card-glow mode-card-glow-cyan" />
            <div className="relative z-10">
              <div className="mode-card-icon bg-gradient-to-br from-cyan-500 to-teal-700">
                <Mic2 size={28} className="text-white" />
              </div>
              <h2 className="text-white text-xl font-bold mt-4 mb-2 group-hover:text-cyan-200 transition-colors">
                Modo Gravação
              </h2>
              <p className="text-sm text-neutral-400 leading-relaxed mb-4">
                Captação e produção musical completa. Multipistas, plugins DSP, IA de mixagem e masterização.
              </p>
              <div className="flex flex-wrap gap-2">
                {['Multipistas', 'Plugins DSP', 'IA Mix', 'Masterização'].map((tag) => (
                  <span key={tag} className="tag tag-cyan">{tag}</span>
                ))}
              </div>
            </div>
            <div className="mode-card-arrow">→</div>
          </button>
        </div>

        {/* Quick stats row */}
        <div className="flex items-center gap-8 mt-14 text-center">
          {[
            { icon: <Cloud size={18} />, label: 'Sincronizado na Nuvem', color: 'text-violet-400' },
            { icon: <Sliders size={18} />, label: 'Plugins DSP Nativos', color: 'text-cyan-400' },
            { icon: <Cpu size={18} />, label: 'IA de Mixagem', color: 'text-emerald-400' },
          ].map((item) => (
            <div key={item.label} className="flex flex-col items-center gap-1">
              <span className={item.color}>{item.icon}</span>
              <span className="text-xs text-neutral-500">{item.label}</span>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

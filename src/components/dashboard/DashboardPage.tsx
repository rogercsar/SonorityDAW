import React from 'react';
import { Music, Mic2, User, LogOut } from 'lucide-react';

interface DashboardPageProps {
  user: any;
  onSelectMode: (mode: 'vs' | 'recording') => void;
  onLogout: () => void;
  onGoHome: () => void;
  onOpenProfile?: () => void;
}

export function DashboardPage({ user, onSelectMode, onLogout, onGoHome, onOpenProfile }: DashboardPageProps) {
  const displayName = user?.user_metadata?.name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Músico';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0]?.toUpperCase() || '')
    .join('') || 'M';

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

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-2.5 pr-1">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center text-[11px] font-bold text-white shadow-sm">
              {initials}
            </div>
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-[10px] uppercase tracking-wider text-neutral-400">Produtor</span>
              <span className="text-xs font-semibold text-white max-w-[140px] truncate">{displayName}</span>
            </div>
          </div>

          <div className="h-5 w-px bg-white/10 hidden sm:block" />

          {onOpenProfile && (
            <button
              onClick={onOpenProfile}
              className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg text-neutral-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Acessar Painel do Produtor e Downloads"
            >
              <User size={13} className="text-indigo-400" />
              <span className="font-medium">Meu Perfil</span>
            </button>
          )}

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg text-neutral-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title="Sair da conta"
          >
            <LogOut size={13} />
            <span>Sair</span>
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
      </main>
    </div>
  );
}

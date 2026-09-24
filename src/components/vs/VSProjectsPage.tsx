import React, { useState, useEffect } from 'react';
import { VSProject } from '../../types/daw';
import {
  getStoredVSProjects,
  deleteVSProject,
  duplicateVSProject,
} from '../../services/vsProjectService';
import { VSNewProjectWizard } from './VSNewProjectWizard';
import { VSPlayer } from './VSPlayer';
import {
  Plus, Music, ChevronLeft, Trash2, Copy, Play,
  Clock, Calendar, MoreVertical, Zap
} from 'lucide-react';

interface VSProjectsPageProps {
  onBack: () => void;
}

type VSView = 'list' | 'new' | 'player';

export function VSProjectsPage({ onBack }: VSProjectsPageProps) {
  const [view, setView] = useState<VSView>('list');
  const [projects, setProjects] = useState<VSProject[]>([]);
  const [activeProject, setActiveProject] = useState<VSProject | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  useEffect(() => {
    setProjects(getStoredVSProjects());
  }, []);

  const handleSaveNew = (p: VSProject) => {
    setProjects(getStoredVSProjects());
    setActiveProject(p);
    setView('player');
  };

  const handleDelete = (id: string) => {
    deleteVSProject(id);
    setProjects(getStoredVSProjects());
    setMenuOpenId(null);
  };

  const handleDuplicate = (id: string) => {
    duplicateVSProject(id);
    setProjects(getStoredVSProjects());
    setMenuOpenId(null);
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch { return iso; }
  };

  const formatDuration = (tracks: VSProject['tracks']) => {
    const total = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
    const m = Math.floor(total / 60);
    const s = Math.floor(total % 60);
    return total > 0 ? `${m}m ${s}s` : '--';
  };

  if (view === 'new') {
    return <VSNewProjectWizard onSave={handleSaveNew} onCancel={() => setView('list')} />;
  }

  if (view === 'player' && activeProject) {
    return (
      <VSPlayer
        project={activeProject}
        onBack={() => setView('list')}
        onEditProject={(p) => {
          setActiveProject(p);
          setView('list');
        }}
      />
    );
  }

  return (
    <div className="dashboard-bg min-h-screen w-full flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={18} /> Dashboard
          </button>
          <span className="text-neutral-600">|</span>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center">
              <Music size={14} className="text-white" />
            </div>
            <h1 className="text-white font-bold">Modo VS</h1>
          </div>
        </div>
        <button
          id="btn-new-vs-project"
          onClick={() => setView('new')}
          className="flex items-center gap-2 text-sm bg-violet-600 hover:bg-violet-500 text-white px-4 py-2 rounded-xl font-medium transition-colors shadow-lg shadow-violet-500/20"
        >
          <Plus size={16} /> Novo Projeto de VS
        </button>
      </header>

      <main className="flex-1 p-6">
        {projects.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center h-full min-h-64 text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500/20 to-purple-500/20 border border-violet-500/30 flex items-center justify-center mb-4">
              <Music size={28} className="text-violet-400" />
            </div>
            <h2 className="text-white font-bold text-lg mb-2">Nenhum projeto de VS</h2>
            <p className="text-neutral-400 text-sm mb-6 max-w-xs">
              Crie seu primeiro projeto de VS para montar medleys e playbacks com crossfade automático.
            </p>
            <button
              onClick={() => setView('new')}
              className="flex items-center gap-2 text-sm bg-violet-600 hover:bg-violet-500 text-white px-5 py-2.5 rounded-xl font-medium transition-colors"
            >
              <Plus size={16} /> Criar primeiro projeto
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {/* New project quick card */}
            <button
              onClick={() => setView('new')}
              className="vs-project-card vs-project-card-new border-2 border-dashed border-white/15 hover:border-violet-500/60 flex flex-col items-center justify-center gap-3 group"
            >
              <div className="w-12 h-12 rounded-full bg-violet-500/10 group-hover:bg-violet-500/20 border border-violet-500/30 flex items-center justify-center transition-all">
                <Plus size={22} className="text-violet-400" />
              </div>
              <span className="text-sm text-neutral-400 group-hover:text-white transition-colors font-medium">
                Novo Projeto de VS
              </span>
            </button>

            {/* Project cards */}
            {projects.map((p) => (
              <div key={p.id} className="vs-project-card group relative">
                {/* Gradient header */}
                <div className="h-20 rounded-xl bg-gradient-to-br from-violet-600/30 to-purple-800/30 border border-violet-500/20 flex items-center justify-center mb-3">
                  <Music size={28} className="text-violet-400" />
                </div>

                <h3 className="text-white font-semibold text-sm mb-1 truncate">{p.name}</h3>
                {p.description && (
                  <p className="text-neutral-500 text-xs mb-2 truncate">{p.description}</p>
                )}

                <div className="flex items-center gap-3 text-xs text-neutral-500 mb-3">
                  <span className="flex items-center gap-1">
                    <Music size={11} /> {p.tracks.length} músicas
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock size={11} /> {formatDuration(p.tracks)}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-xs text-neutral-600 mb-4">
                  <Calendar size={10} /> {formatDate(p.updatedAt)}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { setActiveProject(p); setView('player'); }}
                    className="flex-1 flex items-center justify-center gap-1.5 text-xs bg-violet-600/80 hover:bg-violet-600 text-white py-2 rounded-lg transition-colors font-medium"
                  >
                    <Play size={13} /> Reproduzir
                  </button>
                  <div className="relative">
                    <button
                      onClick={() => setMenuOpenId(menuOpenId === p.id ? null : p.id)}
                      className="p-2 rounded-lg text-neutral-500 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <MoreVertical size={15} />
                    </button>
                    {menuOpenId === p.id && (
                      <div className="absolute right-0 bottom-full mb-1 w-36 bg-neutral-800 border border-white/10 rounded-xl shadow-xl overflow-hidden z-10">
                        <button
                          onClick={() => handleDuplicate(p.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/10 hover:text-white transition-colors"
                        >
                          <Copy size={13} /> Duplicar
                        </button>
                        <button
                          onClick={() => handleDelete(p.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 size={13} /> Excluir
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

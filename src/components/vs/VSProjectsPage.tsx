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
  Clock, Calendar, MoreVertical, Zap, Layers, Layout, Edit
} from 'lucide-react';

interface VSProjectsPageProps {
  onBack: () => void;
  onOpenProjectInDAW?: (project: VSProject) => void;
}

type VSView = 'list' | 'new' | 'edit' | 'player';

export function VSProjectsPage({ onBack, onOpenProjectInDAW }: VSProjectsPageProps) {
  const [view, setView] = useState<VSView>('list');
  const [projects, setProjects] = useState<VSProject[]>([]);
  const [activeProject, setActiveProject] = useState<VSProject | null>(null);
  const [editingProject, setEditingProject] = useState<VSProject | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  useEffect(() => {
    setProjects(getStoredVSProjects());
  }, []);

  const handleSaveNew = (p: VSProject, openInDAW?: boolean) => {
    setProjects(getStoredVSProjects());
    if (openInDAW && onOpenProjectInDAW) {
      onOpenProjectInDAW(p);
    } else {
      setActiveProject(p);
      setView('player');
    }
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

  const getTotalStemsCount = (tracks: VSProject['tracks']) => {
    return tracks.reduce((acc, t) => acc + (t.stems?.length || 1), 0);
  };

  if (view === 'new' || view === 'edit') {
    return (
      <VSNewProjectWizard 
        initialProject={view === 'edit' ? editingProject || undefined : undefined}
        onSave={handleSaveNew} 
        onCancel={() => {
          setView('list');
          setEditingProject(null);
        }} 
      />
    );
  }

  if (view === 'player' && activeProject) {
    return (
      <VSPlayer
        project={activeProject}
        onBack={() => setView('list')}
        onEditProject={(p) => {
          setEditingProject(p);
          setView('edit');
        }}
        onOpenInDAW={onOpenProjectInDAW}
      />
    );
  }

  return (
    <div className="dashboard-bg min-h-screen w-full flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-neutral-950/70 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={18} /> Dashboard
          </button>
          <span className="text-neutral-600">|</span>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/20">
              <Layers size={16} className="text-white" />
            </div>
            <div>
              <h1 className="text-white font-bold text-sm">Modo VS & Multitrack</h1>
              <p className="text-[10px] text-neutral-400">Playbacks, Stems e Setlists para Palco e Estúdio</p>
            </div>
          </div>
        </div>
        <button
          id="btn-new-vs-project"
          onClick={() => setView('new')}
          className="flex items-center gap-2 text-sm bg-violet-600 hover:bg-violet-500 text-white px-4 py-2 rounded-xl font-medium transition-colors shadow-lg shadow-violet-500/20 cursor-pointer"
        >
          <Plus size={16} /> Novo Projeto de VS
        </button>
      </header>

      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        {projects.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center h-full min-h-80 text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500/20 to-purple-500/20 border border-violet-500/30 flex items-center justify-center mb-4 shadow-xl">
              <Layers size={30} className="text-violet-400" />
            </div>
            <h2 className="text-white font-bold text-lg mb-2">Nenhum projeto de VS criado</h2>
            <p className="text-neutral-400 text-sm mb-6 max-w-md">
              Crie seu primeiro projeto de VS com suporte a faixas multitrack (Click, Guia, Bateria, Baixo, Teclas) e abra no formato de workstation DAW completo.
            </p>
            <button
              onClick={() => setView('new')}
              className="flex items-center gap-2 text-sm bg-violet-600 hover:bg-violet-500 text-white px-5 py-2.5 rounded-xl font-medium transition-colors shadow-lg shadow-violet-600/30 cursor-pointer"
            >
              <Plus size={16} /> Criar Primeiro Projeto VS
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-5">
            {/* New project quick card */}
            <button
              onClick={() => setView('new')}
              className="vs-project-card vs-project-card-new border-2 border-dashed border-white/15 hover:border-violet-500/60 bg-white/[0.02] hover:bg-violet-500/5 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 group transition-all min-h-[220px]"
            >
              <div className="w-12 h-12 rounded-xl bg-violet-500/10 group-hover:bg-violet-500/20 border border-violet-500/30 flex items-center justify-center transition-all">
                <Plus size={22} className="text-violet-400" />
              </div>
              <span className="text-sm text-neutral-400 group-hover:text-white transition-colors font-semibold">
                Novo Projeto de VS Multitrack
              </span>
            </button>

            {/* Project cards */}
            {projects.map((p) => {
              const totalStems = getTotalStemsCount(p.tracks);
              const hasMultitrack = p.tracks.some((t) => t.isMultitrack);

              return (
                <div 
                  key={p.id} 
                  className="bg-neutral-900/90 border border-white/10 hover:border-violet-500/40 rounded-2xl p-5 flex flex-col justify-between transition-all group hover:shadow-xl hover:shadow-violet-600/10 relative"
                >
                  <div>
                    {/* Header preview & badges */}
                    <div className="h-24 rounded-xl bg-gradient-to-br from-violet-600/20 via-purple-700/20 to-neutral-950 border border-violet-500/20 flex flex-col items-center justify-center mb-4 relative overflow-hidden">
                      <Layers size={28} className="text-violet-400 group-hover:scale-110 transition-transform" />
                      
                      <div className="absolute top-2 right-2 flex items-center gap-1.5">
                        {hasMultitrack ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/80 text-white shadow-sm">
                            Multitrack
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
                            Estéreo
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-white font-bold text-base mb-1 truncate">{p.name}</h3>
                    {p.description ? (
                      <p className="text-neutral-400 text-xs mb-3 line-clamp-2">{p.description}</p>
                    ) : (
                      <p className="text-neutral-500 text-xs mb-3 italic">Sem descrição adicional</p>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs text-neutral-400 bg-black/30 p-2.5 rounded-xl border border-white/5 mb-4">
                      <div className="flex items-center gap-1.5">
                        <Music size={13} className="text-violet-400" />
                        <span>{p.tracks.length} músicas</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Layers size={13} className="text-indigo-400" />
                        <span className="font-semibold text-white">{totalStems} pistas</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={13} className="text-neutral-500" />
                        <span>{formatDuration(p.tracks)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Zap size={13} className="text-amber-400" />
                        <span>{p.masterBpm || 120} BPM</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <div className="flex items-center gap-2">
                      {/* ABRIR NA DAW (Pistas de Áudio Carregadas) */}
                      {onOpenProjectInDAW && (
                        <button
                          onClick={() => onOpenProjectInDAW(p)}
                          className="flex-1 flex items-center justify-center gap-1.5 text-xs bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white py-2.5 rounded-xl transition-all font-bold shadow-md shadow-violet-600/20 cursor-pointer"
                          title="Abrir no formato de workstation DAW com todas as faixas e waveforms na timeline"
                        >
                          <Layout size={14} />
                          <span>Abrir na DAW (Pistas)</span>
                        </button>
                      )}

                      {/* Player de Palco */}
                      <button
                        onClick={() => { setActiveProject(p); setView('player'); }}
                        className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition-colors text-xs font-semibold flex items-center gap-1.5"
                        title="Abrir reprodutor de setlist simples"
                      >
                        <Play size={13} />
                        <span>Player</span>
                      </button>

                      {/* Editar Projeto */}
                      <button
                        onClick={() => { setEditingProject(p); setView('edit'); }}
                        className="px-2.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition-colors text-xs font-semibold flex items-center gap-1.5"
                        title="Editar Projeto (renomear, adicionar música, excluir, modificar BPMs)"
                      >
                        <Edit size={13} />
                        <span className="hidden sm:inline">Editar</span>
                      </button>

                      {/* Menu 3 Pontos */}
                      <div className="relative">
                        <button
                          onClick={() => setMenuOpenId(menuOpenId === p.id ? null : p.id)}
                          className="p-2.5 rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <MoreVertical size={16} />
                        </button>
                        {menuOpenId === p.id && (
                          <div className="absolute right-0 bottom-full mb-1 w-36 bg-neutral-800 border border-white/10 rounded-xl shadow-xl overflow-hidden z-20">
                            <button
                              onClick={() => { setEditingProject(p); setView('edit'); setMenuOpenId(null); }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/10 hover:text-white transition-colors"
                            >
                              <Edit size={13} /> Editar
                            </button>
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
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

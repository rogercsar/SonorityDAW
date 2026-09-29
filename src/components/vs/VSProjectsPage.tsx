import React, { useState, useEffect } from 'react';
import { VSProject } from '../../types/daw';
import {
  getStoredVSProjects,
  loadAllVSProjects,
  deleteVSProject,
  duplicateVSProject,
} from '../../services/vsProjectService';
import { VSNewProjectWizard } from './VSNewProjectWizard';
import { VSPlayer } from './VSPlayer';
import {
  Plus, Music, ChevronLeft, Trash2, Copy, Play,
  Clock, MoreVertical, Zap, Layers, Layout, Edit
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
    loadAllVSProjects().then((all) => {
      if (all && all.length > 0) {
        setProjects(all);
      }
    });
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
    <div className="bg-zinc-950 min-h-screen w-full flex flex-col text-zinc-100 select-none">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3 border-b border-zinc-900 bg-zinc-950/80 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} /> Dashboard
          </button>
          <span className="text-zinc-800">|</span>
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300">
              <Layers size={14} />
            </div>
            <div>
              <h1 className="text-zinc-200 font-semibold text-xs">Modo VS & Multitrack</h1>
              <p className="text-[10px] text-zinc-500 font-mono">Playbacks, Stems e Setlists para Palco e Estúdio</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          id="btn-new-vs-project"
          onClick={() => setView('new')}
          className="flex items-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg font-medium transition-colors shadow-sm cursor-pointer"
        >
          <Plus size={14} />
          <span>Novo Projeto de VS</span>
        </button>
      </header>

      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        {projects.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center min-h-80 text-center py-20 bg-zinc-950/40 border border-dashed border-zinc-900 rounded-2xl">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-zinc-400">
              <Layers size={22} />
            </div>
            <h2 className="text-zinc-200 font-semibold text-sm mb-1">Nenhum projeto de VS criado</h2>
            <p className="text-zinc-500 text-xs mb-5 max-w-md font-mono">
              Crie seu primeiro projeto de VS com suporte a faixas multitrack (Click, Guia, Bateria, Baixo, Teclas) e abra no formato de workstation DAW completo.
            </p>
            <button
              type="button"
              onClick={() => setView('new')}
              className="flex items-center gap-2 text-xs bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl font-medium transition-colors shadow-md shadow-indigo-600/10 cursor-pointer"
            >
              <Plus size={14} /> Criar Primeiro Projeto VS
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-4">
            {/* New project quick card */}
            <button
              type="button"
              onClick={() => setView('new')}
              className="border border-dashed border-zinc-850 hover:border-zinc-700 bg-zinc-950/40 hover:bg-zinc-900/20 rounded-2xl p-6 flex flex-col items-center justify-center gap-2.5 group transition-all min-h-[220px] cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-zinc-900 group-hover:bg-zinc-850 border border-zinc-800 flex items-center justify-center text-zinc-400 group-hover:text-zinc-200 transition-all">
                <Plus size={18} />
              </div>
              <span className="text-xs text-zinc-400 group-hover:text-zinc-200 transition-colors font-medium">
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
                  className="bg-zinc-900/40 border border-zinc-900 hover:border-zinc-800 rounded-2xl p-4 flex flex-col justify-between transition-all group relative"
                >
                  <div>
                    {/* Header preview & badges */}
                    <div className="h-20 rounded-xl bg-zinc-950/60 border border-zinc-900/80 flex flex-col items-center justify-center mb-3 relative overflow-hidden">
                      <Layers size={22} className="text-zinc-500 group-hover:text-zinc-300 transition-colors" />
                      
                      <div className="absolute top-2 right-2 flex items-center gap-1.5">
                        {hasMultitrack ? (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-300 border border-zinc-800">
                            Multitrack
                          </span>
                        ) : (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-zinc-900/80 text-zinc-500 border border-zinc-900">
                            Estéreo
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-zinc-200 font-semibold text-sm mb-0.5 truncate">{p.name}</h3>
                    {p.description ? (
                      <p className="text-zinc-500 text-xs mb-3 line-clamp-2">{p.description}</p>
                    ) : (
                      <p className="text-zinc-600 text-xs mb-3 italic">Sem descrição adicional</p>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-900 mb-3">
                      <div className="flex items-center gap-1.5">
                        <Music size={12} className="text-zinc-500" />
                        <span>{p.tracks.length} músicas</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Layers size={12} className="text-zinc-500" />
                        <span className="font-semibold text-zinc-300">{totalStems} pistas</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={12} className="text-zinc-500" />
                        <span>{formatDuration(p.tracks)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Zap size={12} className="text-zinc-500" />
                        <span>{p.masterBpm || 120} BPM</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="space-y-2 pt-2 border-t border-zinc-900/60">
                    <div className="flex items-center gap-1.5">
                      {/* ABRIR NA DAW */}
                      {onOpenProjectInDAW && (
                        <button
                          type="button"
                          onClick={() => onOpenProjectInDAW(p)}
                          className="flex-1 flex items-center justify-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white py-1.5 px-3 rounded-lg transition-all font-medium cursor-pointer"
                          title="Abrir no formato de workstation DAW com todas as faixas e waveforms na timeline"
                        >
                          <Layout size={13} />
                          <span>Abrir na DAW</span>
                        </button>
                      )}

                      {/* Player de Palco */}
                      <button
                        type="button"
                        onClick={() => { setActiveProject(p); setView('player'); }}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900/60 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 border border-zinc-800 transition-colors text-xs font-medium flex items-center gap-1 cursor-pointer"
                        title="Abrir reprodutor de setlist simples"
                      >
                        <Play size={12} />
                        <span>Player</span>
                      </button>

                      {/* Editar Projeto */}
                      <button
                        type="button"
                        onClick={() => { setEditingProject(p); setView('edit'); }}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900/60 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 border border-zinc-800 transition-colors text-xs font-medium flex items-center gap-1 cursor-pointer"
                        title="Editar Projeto (renomear, adicionar música, excluir, modificar BPMs)"
                      >
                        <Edit size={12} />
                        <span className="hidden sm:inline">Editar</span>
                      </button>

                      {/* Menu 3 Pontos */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setMenuOpenId(menuOpenId === p.id ? null : p.id)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
                        >
                          <MoreVertical size={14} />
                        </button>
                        {menuOpenId === p.id && (
                          <div className="absolute right-0 bottom-full mb-1 w-36 bg-zinc-950/90 backdrop-blur-md border border-zinc-900 rounded-xl shadow-2xl p-1 z-20 flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => { setEditingProject(p); setView('edit'); setMenuOpenId(null); }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit size={12} /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(p.id)}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Copy size={12} /> Duplicar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p.id)}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 size={12} /> Excluir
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

import React, { useState, useEffect } from 'react';
import { ProjectData } from '../../types/daw';
import { getDefaultDemoProject, saveProject, getStoredLocalProjects, loadUserProjects, deleteProject } from '../../services/projectService';
import {
  Plus, Mic2, ChevronLeft, Trash2, Copy, Play,
  Calendar, MoreVertical, Music2, Pencil, Check, X
} from 'lucide-react';

interface RecordingProjectsPageProps {
  onBack: () => void;
  onOpenProject: (p: ProjectData) => void;
}

export function RecordingProjectsPage({ onBack, onOpenProject }: RecordingProjectsPageProps) {
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const refreshProjects = async () => {
    try {
      const list = await loadUserProjects();
      const valid = (Array.isArray(list) ? list : []).filter(
        (p): p is ProjectData => Boolean(p && typeof p === 'object' && p.id)
      );
      setProjects(valid.filter((p) => p.projectMode === 'recording' || !p.projectMode));
    } catch (e) {
      console.warn('[RecordingProjectsPage] Erro ao carregar projetos:', e);
      setProjects([]);
    }
  };

  useEffect(() => {
    refreshProjects();
  }, []);

  const handleCreateNew = () => {
    const newProj: ProjectData = {
      id: `proj-${Date.now()}`,
      name: `Projeto ${new Date().toLocaleDateString('pt-BR')} ${(projects?.length ?? 0) + 1}`,
      bpm: 120,
      timeSignature: '4/4',
      duration: 32,
      projectMode: 'recording',
      tracks: [
        {
          id: `track-${Date.now()}-1`,
          name: 'Pista de Áudio 1',
          color: '#6366f1',
          volume: 1.0,
          pan: 0,
          isMuted: false,
          isSoloed: false,
          isArmed: false,
          clips: [],
          plugins: {
            eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 8000 },
            compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
            delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.25, reverbDecay: 1.5, mix: 0.2 },
            delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
            distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' as const },
            flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
            limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
          },
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveProject(newProj);
    onOpenProject(newProj);
  };

  const handleOpenDemo = () => {
    const demo = getDefaultDemoProject();
    onOpenProject(demo);
  };

  const handleDelete = async (id: string) => {
    await deleteProject(id);
    await refreshProjects();
    setMenuOpenId(null);
  };

  const handleDuplicate = async (p: ProjectData) => {
    const copy: ProjectData = {
      ...p,
      id: `proj-${Date.now()}`,
      name: `${p.name} (Cópia)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveProject(copy);
    await refreshProjects();
    setMenuOpenId(null);
  };

  const handleStartRename = (p: ProjectData) => {
    setEditingId(p.id);
    setEditingName(p.name || 'Projeto Sem Título');
    setMenuOpenId(null);
  };

  const handleSaveRename = async (p: ProjectData) => {
    const trimmed = editingName.trim();
    setEditingId(null);
    if (!trimmed || trimmed === p.name) return;
    await saveProject({
      ...p,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    });
    await refreshProjects();
  };

  const formatDate = (iso: string) => {
    try { return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }); }
    catch { return iso; }
  };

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
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500 to-teal-700 flex items-center justify-center">
              <Mic2 size={14} className="text-white" />
            </div>
            <h1 className="text-white font-bold">Modo Gravação</h1>
          </div>
        </div>
        <button
          id="btn-new-recording-project"
          onClick={handleCreateNew}
          className="flex items-center gap-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2 rounded-xl font-medium transition-colors shadow-lg shadow-cyan-500/20"
        >
          <Plus size={16} /> Novo Projeto
        </button>
      </header>

      <main className="flex-1 p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {/* New project */}
          <button
            onClick={handleCreateNew}
            className="vs-project-card vs-project-card-new border-2 border-dashed border-white/15 hover:border-cyan-500/60 flex flex-col items-center justify-center gap-3 group min-h-48"
          >
            <div className="w-12 h-12 rounded-full bg-cyan-500/10 group-hover:bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center transition-all">
              <Plus size={22} className="text-cyan-400" />
            </div>
            <span className="text-sm text-neutral-400 group-hover:text-white transition-colors font-medium">
              Novo Projeto em Branco
            </span>
          </button>

          {/* Saved projects */}
          {(projects || []).filter(Boolean).map((p, idx) => (
            <div key={p.id || `proj-${idx}`} className="vs-project-card group relative">
              <div className="h-20 rounded-xl bg-gradient-to-br from-cyan-600/20 to-teal-800/20 border border-cyan-500/20 flex items-center justify-center mb-3">
                <Mic2 size={28} className="text-cyan-400" />
              </div>

              {editingId === p.id ? (
                <div className="flex items-center gap-1.5 mb-1">
                  <input
                    type="text"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(p);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    autoFocus
                    className="flex-1 min-w-0 bg-neutral-900 border border-cyan-500/60 rounded-lg px-2 py-1 text-sm text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveRename(p)}
                    title="Salvar nome"
                    className="p-1 rounded-lg bg-cyan-600/80 hover:bg-cyan-500 text-white transition-colors"
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    title="Cancelar"
                    className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-neutral-300 transition-colors"
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h3
                    onDoubleClick={() => handleStartRename(p)}
                    title="Duplo clique para renomear"
                    className="text-white font-semibold text-sm truncate cursor-text"
                  >
                    {p.name || 'Projeto Sem Título'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleStartRename(p)}
                    title="Renomear projeto"
                    className="p-1 rounded text-neutral-500 hover:text-cyan-300 hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-all flex-shrink-0"
                  >
                    <Pencil size={12} />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-3 text-xs text-neutral-500 mb-3">
                <span className="flex items-center gap-1">
                  <Music2 size={11} /> {Array.isArray(p.tracks) ? p.tracks.length : 0} pistas
                </span>
                <span>{p.bpm ?? 120} BPM</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-neutral-600 mb-4">
                <Calendar size={10} /> {formatDate(p.updatedAt || p.createdAt || '')}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenProject(p)}
                  className="flex-1 flex items-center justify-center gap-1.5 text-xs bg-cyan-600/80 hover:bg-cyan-600 text-white py-2 rounded-lg transition-colors font-medium"
                >
                  <Play size={13} /> Abrir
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
                        onClick={() => handleStartRename(p)}
                        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/10 hover:text-white transition-colors"
                      >
                        <Pencil size={13} /> Renomear
                      </button>
                      <button
                        onClick={() => handleDuplicate(p)}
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
      </main>
    </div>
  );
}

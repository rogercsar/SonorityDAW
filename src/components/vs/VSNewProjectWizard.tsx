import React, { useState, useCallback } from 'react';
import { VSProject, VSTrackItem } from '../../types/daw';
import { createBlankVSProject, saveVSProject } from '../../services/vsProjectService';
import { uploadAudioToStorage } from '../../services/projectService';
import { audioEngine } from '../../services/audioEngine';
import {
  Upload, GripVertical, Trash2, Music, ChevronRight,
  ChevronLeft, Zap, Clock, Sliders, Check, X, Plus
} from 'lucide-react';

interface VSNewProjectWizardProps {
  onSave: (project: VSProject) => void;
  onCancel: () => void;
}

type WizardStep = 'name' | 'upload' | 'arrange' | 'settings' | 'done';

export function VSNewProjectWizard({ onSave, onCancel }: VSNewProjectWizardProps) {
  const [step, setStep] = useState<WizardStep>('name');
  const [project, setProject] = useState<VSProject>(createBlankVSProject('Novo VS'));
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const steps: { id: WizardStep; label: string }[] = [
    { id: 'name', label: 'Nome' },
    { id: 'upload', label: 'Arquivos' },
    { id: 'arrange', label: 'Ordem' },
    { id: 'settings', label: 'Config.' },
  ];
  const stepIndex = steps.findIndex((s) => s.id === step);

  // --- File upload handler ---
  const handleFilesDrop = useCallback(
    async (files: File[]) => {
      setIsUploading(true);
      setUploadError(null);
      const audioFiles = files.filter((f) => f.type.startsWith('audio/'));
      if (audioFiles.length === 0) {
        setUploadError('Nenhum arquivo de áudio válido encontrado.');
        setIsUploading(false);
        return;
      }
      const newItems: VSTrackItem[] = [];
      for (const file of audioFiles) {
        try {
          const url = URL.createObjectURL(file);
          const ctx = audioEngine.getContext();
          const arrayBuf = await file.arrayBuffer();
          const audioBuf = await ctx.decodeAudioData(arrayBuf);
          newItems.push({
            id: `vst-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            name: file.name.replace(/\.[^/.]+$/, ''),
            originalFileName: file.name,
            audioUrl: url,
            audioBuffer: audioBuf,
            duration: audioBuf.duration,
            bpm: undefined,
            key: undefined,
            order: project.tracks.length + newItems.length,
          });
        } catch {
          console.warn('Could not decode:', file.name);
        }
      }
      setProject((prev) => ({
        ...prev,
        tracks: [...prev.tracks, ...newItems],
      }));
      setIsUploading(false);
    },
    [project.tracks.length]
  );

  const handleInputFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleFilesDrop(Array.from(e.target.files));
  };

  const handleDropZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) handleFilesDrop(Array.from(e.dataTransfer.files));
  };

  // --- Drag-to-reorder ---
  const handleDragStart = (idx: number) => setDraggingIdx(idx);
  const handleDragEnter = (idx: number) => setDragOverIdx(idx);
  const handleDragEnd = () => {
    if (draggingIdx !== null && dragOverIdx !== null && draggingIdx !== dragOverIdx) {
      const reordered = [...project.tracks];
      const [moved] = reordered.splice(draggingIdx, 1);
      reordered.splice(dragOverIdx, 0, moved);
      setProject((prev) => ({
        ...prev,
        tracks: reordered.map((t, i) => ({ ...t, order: i })),
      }));
    }
    setDraggingIdx(null);
    setDragOverIdx(null);
  };

  const handleRemoveTrack = (id: string) => {
    setProject((prev) => ({ ...prev, tracks: prev.tracks.filter((t) => t.id !== id) }));
  };

  const handleUpdateTrackMeta = (id: string, field: 'name' | 'bpm' | 'key', value: any) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === id ? { ...t, [field]: value } : t)),
    }));
  };

  const handleFinish = () => {
    saveVSProject(project);
    onSave(project);
  };

  const formatDuration = (secs?: number) => {
    if (!secs) return '--:--';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const totalDuration = project.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-white font-bold text-lg">Novo Projeto de VS</h2>
            <p className="text-neutral-400 text-xs">{project.name || 'Sem nome'}</p>
          </div>
          <button onClick={onCancel} className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-white/10">
          {steps.map((s, i) => (
            <React.Fragment key={s.id}>
              <div
                className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full transition-all ${
                  i < stepIndex
                    ? 'bg-violet-500/20 text-violet-400'
                    : i === stepIndex
                    ? 'bg-violet-500 text-white'
                    : 'text-neutral-500'
                }`}
              >
                {i < stepIndex ? <Check size={10} /> : <span>{i + 1}</span>}
                {s.label}
              </div>
              {i < steps.length - 1 && <div className="flex-1 h-px bg-white/10" />}
            </React.Fragment>
          ))}
        </div>

        {/* Step content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* STEP 1: Name */}
          {step === 'name' && (
            <div className="space-y-4">
              <label className="block text-sm text-neutral-300 font-medium">Nome do Projeto</label>
              <input
                id="vs-project-name"
                className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 text-white text-base focus:outline-none focus:border-violet-500 transition-colors"
                placeholder="Ex: Show Gospel 2025"
                value={project.name}
                onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
                autoFocus
              />
              <label className="block text-sm text-neutral-300 font-medium mt-2">Descrição (opcional)</label>
              <textarea
                className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-violet-500 transition-colors resize-none"
                placeholder="Ex: Setlist para culto de louvor..."
                rows={3}
                value={project.description || ''}
                onChange={(e) => setProject((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
          )}

          {/* STEP 2: Upload */}
          {step === 'upload' && (
            <div className="space-y-4">
              <div
                onDrop={handleDropZone}
                onDragOver={(e) => e.preventDefault()}
                className="border-2 border-dashed border-white/20 rounded-2xl p-10 text-center hover:border-violet-500/60 hover:bg-violet-500/5 transition-all cursor-pointer group"
                onClick={() => document.getElementById('vs-file-input')?.click()}
              >
                <Upload size={32} className="mx-auto mb-3 text-neutral-500 group-hover:text-violet-400 transition-colors" />
                <p className="text-sm text-neutral-300 font-medium">Arraste arquivos de áudio aqui</p>
                <p className="text-xs text-neutral-500 mt-1">MP3, WAV, OGG, FLAC, M4A, AIFF</p>
                <input
                  id="vs-file-input"
                  type="file"
                  multiple
                  accept="audio/*"
                  className="hidden"
                  onChange={handleInputFiles}
                />
              </div>

              {isUploading && (
                <div className="flex items-center gap-2 text-sm text-violet-400">
                  <div className="animate-spin w-4 h-4 border-2 border-violet-400 border-t-transparent rounded-full" />
                  Processando áudios...
                </div>
              )}
              {uploadError && <p className="text-sm text-rose-400">{uploadError}</p>}

              {project.tracks.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs text-neutral-400 mb-2">{project.tracks.length} arquivo(s) adicionado(s)</p>
                  <div className="space-y-1.5">
                    {project.tracks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2 bg-white/5 rounded-lg px-3 py-2 text-sm">
                        <Music size={14} className="text-violet-400 shrink-0" />
                        <span className="text-white flex-1 truncate">{t.name}</span>
                        <span className="text-neutral-500 text-xs">{formatDuration(t.duration)}</span>
                        <button onClick={() => handleRemoveTrack(t.id)} className="text-neutral-500 hover:text-rose-400 transition-colors">
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={() => document.getElementById('vs-file-input')?.click()}
                className="flex items-center gap-2 text-xs text-violet-400 hover:text-violet-300 transition-colors"
              >
                <Plus size={14} /> Adicionar mais arquivos
              </button>
            </div>
          )}

          {/* STEP 3: Arrange */}
          {step === 'arrange' && (
            <div className="space-y-3">
              <p className="text-xs text-neutral-400">Arraste para reordenar as músicas do set.</p>
              {project.tracks.length === 0 ? (
                <p className="text-sm text-neutral-500 text-center py-8">Nenhum arquivo adicionado ainda.</p>
              ) : (
                <div className="space-y-2">
                  {project.tracks.map((t, i) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => handleDragStart(i)}
                      onDragEnter={() => handleDragEnter(i)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => e.preventDefault()}
                      className={`flex items-center gap-3 bg-white/5 border rounded-xl px-3 py-2.5 transition-all ${
                        dragOverIdx === i ? 'border-violet-500 bg-violet-500/10' : 'border-white/10'
                      } ${draggingIdx === i ? 'opacity-40' : ''}`}
                    >
                      <GripVertical size={16} className="text-neutral-500 cursor-grab shrink-0" />
                      <span className="text-xs text-neutral-500 w-5 text-center font-mono">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <input
                          className="w-full bg-transparent text-sm text-white font-medium focus:outline-none"
                          value={t.name}
                          onChange={(e) => handleUpdateTrackMeta(t.id, 'name', e.target.value)}
                        />
                      </div>
                      <span className="text-xs text-neutral-500 shrink-0">{formatDuration(t.duration)}</span>
                      <button onClick={() => handleRemoveTrack(t.id)} className="text-neutral-500 hover:text-rose-400 transition-colors shrink-0">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 pt-2 text-xs text-neutral-500 border-t border-white/10">
                <Clock size={12} />
                Duração total: <span className="text-white font-mono">{formatDuration(totalDuration)}</span>
              </div>
            </div>
          )}

          {/* STEP 4: Settings */}
          {step === 'settings' && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm text-neutral-300 font-medium mb-2">
                  <Sliders size={14} className="inline mr-1.5 text-violet-400" />
                  Crossfade entre músicas
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={project.crossfadeDuration}
                    onChange={(e) => setProject((p) => ({ ...p, crossfadeDuration: Number(e.target.value) }))}
                    className="flex-1 accent-violet-500"
                  />
                  <span className="text-white font-mono text-sm w-12 text-right">{project.crossfadeDuration}s</span>
                </div>
                <p className="text-xs text-neutral-500 mt-1">Tempo de fundido entre as músicas do set.</p>
              </div>

              <div>
                <label className="block text-sm text-neutral-300 font-medium mb-2">
                  <Zap size={14} className="inline mr-1.5 text-cyan-400" />
                  BPM Master (opcional)
                </label>
                <input
                  type="number"
                  min={60}
                  max={240}
                  placeholder="Detectar automaticamente"
                  value={project.masterBpm || ''}
                  onChange={(e) =>
                    setProject((p) => ({ ...p, masterBpm: e.target.value ? Number(e.target.value) : undefined }))
                  }
                  className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>

              <div className="bg-violet-500/10 border border-violet-500/20 rounded-xl p-4 text-sm">
                <p className="text-violet-300 font-medium mb-1">Resumo do VS</p>
                <p className="text-neutral-400">📁 {project.tracks.length} músicas</p>
                <p className="text-neutral-400">⏱ Duração total: {formatDuration(totalDuration)}</p>
                <p className="text-neutral-400">🎚 Crossfade: {project.crossfadeDuration}s</p>
                {project.masterBpm && <p className="text-neutral-400">🥁 BPM: {project.masterBpm}</p>}
              </div>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/10">
          <button
            onClick={() => {
              if (stepIndex === 0) onCancel();
              else setStep(steps[stepIndex - 1].id);
            }}
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            <ChevronLeft size={16} />
            {stepIndex === 0 ? 'Cancelar' : 'Voltar'}
          </button>

          {stepIndex < steps.length - 1 ? (
            <button
              onClick={() => setStep(steps[stepIndex + 1].id)}
              disabled={step === 'name' && !project.name.trim()}
              className="flex items-center gap-1.5 text-sm bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl font-medium transition-colors"
            >
              Próximo <ChevronRight size={16} />
            </button>
          ) : (
            <button
              onClick={handleFinish}
              disabled={project.tracks.length === 0}
              className="flex items-center gap-1.5 text-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl font-medium transition-colors"
            >
              <Check size={16} /> Gerar VS
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

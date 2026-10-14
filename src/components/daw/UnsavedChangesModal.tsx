import React, { useState, useEffect } from 'react';
import { AlertTriangle, Save, Trash2, X, Loader2, Music } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';

export interface UnsavedChangesModalProps {
  isOpen: boolean;
  projectName: string;
  title?: string;
  description?: string;
  confirmLabel?: string;
  discardLabel?: string;
  onSaveAndConfirm: () => Promise<void> | void;
  onDiscardAndConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  isOpen,
  projectName,
  title = 'Salvar alterações do projeto?',
  description,
  confirmLabel = 'Salvar e Fechar',
  discardLabel = 'Sair sem Salvar',
  onSaveAndConfirm,
  onDiscardAndConfirm,
  onCancel,
}) => {
  const [isSaving, setIsSaving] = useState(false);

  // Fecha no Escape
  useEscapeKey(onCancel, isOpen && !isSaving);

  // Atalho Enter para Salvar e Confirmar
  useEffect(() => {
    if (!isOpen || isSaving) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving]);

  if (!isOpen) return null;

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onSaveAndConfirm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = async () => {
    if (isSaving) return;
    await onDiscardAndConfirm();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150 select-none">
      <div
        className="bg-zinc-950/95 backdrop-blur-xl border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl flex flex-col gap-5 text-zinc-100 ring-1 ring-white/10"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-modal-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.25)] flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400 animate-pulse" />
            </div>
            <div>
              <h2 id="unsaved-modal-title" className="text-base font-semibold text-white tracking-tight">
                {title}
              </h2>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-300 bg-amber-500/15 border border-amber-500/25 px-2 py-0.5 rounded-md max-w-[260px] truncate">
                  <Music className="w-3 h-3 flex-shrink-0 text-amber-400" />
                  <span className="truncate">{projectName || 'Projeto sem nome'}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={onCancel}
            disabled={isSaving}
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded-lg hover:bg-zinc-800/60 transition-colors disabled:opacity-40"
            title="Cancelar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <p className="text-sm text-zinc-300 leading-relaxed">
          {description ||
            `Existem alterações não salvas no projeto "${projectName || 'atual'}". Se você fechar agora sem salvar, todo o progresso recente será perdido.`}
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-zinc-900">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 active:scale-[0.98] transition-all disabled:opacity-40"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleDiscard}
            disabled={isSaving}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{discardLabel}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 shadow-lg shadow-emerald-950/60 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

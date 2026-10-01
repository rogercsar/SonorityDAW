import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle, Info, AlertTriangle, HelpCircle, Edit3, X } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';

export type DialogType = 'info' | 'success' | 'warning' | 'error' | 'confirm' | 'prompt';

export interface DialogOptions {
  type?: DialogType;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  defaultValue?: string;
  placeholder?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  onPromptConfirm?: (value: string) => void;
}

interface CustomDialogProps {
  isOpen: boolean;
  options: DialogOptions | null;
  onClose: () => void;
}

export const CustomDialog: React.FC<CustomDialogProps> = ({
  isOpen,
  options,
  onClose,
}) => {
  const [promptInput, setPromptInput] = useState('');

  useEffect(() => {
    if (options?.type === 'prompt') {
      setPromptInput(options.defaultValue || '');
    }
  }, [options]);

  useEffect(() => {
    if (!isOpen || !options) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCancel();
        return;
      }

      if (event.key === 'Enter' && (options.type === 'confirm' || options.type === 'prompt')) {
        event.preventDefault();
        handleConfirm();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, options]);

  useEscapeKey(() => {
    options?.onCancel?.();
    onClose();
  }, isOpen && Boolean(options));

  if (!isOpen || !options) return null;

  const {
    type = 'info',
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    placeholder = 'Digite aqui...',
    onConfirm,
    onCancel,
    onPromptConfirm,
  } = options;

  const handleConfirm = () => {
    if (type === 'prompt') {
      if (onPromptConfirm) onPromptConfirm(promptInput);
    } else if (onConfirm) {
      onConfirm();
    }
    onClose();
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
    onClose();
  };

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-6 h-6 text-emerald-400" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6 text-amber-400" />;
      case 'error':
        return <AlertCircle className="w-6 h-6 text-rose-500" />;
      case 'prompt':
        return <Edit3 className="w-6 h-6 text-indigo-400" />;
      case 'confirm':
        return <HelpCircle className="w-6 h-6 text-indigo-400" />;
      default:
        return <Info className="w-6 h-6 text-cyan-400" />;
    }
  };

  const showCancelButton = type === 'confirm' || type === 'prompt';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 pb-3 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-neutral-800 flex-shrink-0">
            {getIcon()}
          </div>
          <div className="flex-1 min-w-0 pr-2">
            <h3 className="text-sm font-bold text-neutral-100">{title}</h3>
            <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed whitespace-pre-line">
              {message}
            </p>

            {/* Prompt input field */}
            {type === 'prompt' && (
              <div className="mt-3.5">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirm();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      handleCancel();
                    }
                  }}
                  placeholder={placeholder}
                  autoFocus
                  className="w-full bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs font-semibold text-white placeholder-neutral-500 outline-none shadow-inner transition-colors"
                />
              </div>
            )}
          </div>
          <button
            onClick={handleCancel}
            className="text-neutral-500 hover:text-neutral-300 p-1 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-neutral-950/60 border-t border-neutral-800/80 flex items-center justify-end gap-2.5">
          {showCancelButton && (
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white bg-neutral-800/80 hover:bg-neutral-800 border border-neutral-700/60 transition-colors"
            >
              {cancelText}
            </button>
          )}
          <button
            type="button"
            onClick={handleConfirm}
            className={`px-5 py-2 rounded-xl text-xs font-bold text-white shadow-lg transition-all ${
              type === 'error'
                ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/30'
                : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

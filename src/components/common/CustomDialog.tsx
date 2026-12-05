import React, { useState, useEffect, useRef, useId } from 'react';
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
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (options?.type === 'prompt') {
      setPromptInput(options.defaultValue || '');
    }
  }, [options]);

  // Focus management: save focus on open, restore on close, trap Tab
  useEffect(() => {
    if (!isOpen) return;
    previouslyFocusedElement.current = document.activeElement as HTMLElement | null;

    // Auto-focus input for prompt or confirm button for alerts/confirms
    const timer = setTimeout(() => {
      if (options?.type === 'prompt' && inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      } else if (confirmButtonRef.current) {
        confirmButtonRef.current.focus();
      }
    }, 50);

    const handleTabKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleTabKey);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleTabKey);
      if (previouslyFocusedElement.current && typeof previouslyFocusedElement.current.focus === 'function') {
        previouslyFocusedElement.current.focus();
      }
    };
  }, [isOpen, options?.type]);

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
        return <CheckCircle className="w-6 h-6 text-emerald-400" aria-hidden="true" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6 text-amber-400" aria-hidden="true" />;
      case 'error':
        return <AlertCircle className="w-6 h-6 text-rose-500" aria-hidden="true" />;
      case 'prompt':
        return <Edit3 className="w-6 h-6 text-indigo-400" aria-hidden="true" />;
      case 'confirm':
        return <HelpCircle className="w-6 h-6 text-indigo-400" aria-hidden="true" />;
      default:
        return <Info className="w-6 h-6 text-cyan-400" aria-hidden="true" />;
    }
  };

  const showCancelButton = type === 'confirm' || type === 'prompt';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="p-5 pb-3 flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-neutral-950/80 border border-neutral-800 flex-shrink-0">
            {getIcon()}
          </div>
          <div className="flex-1 min-w-0 pr-2">
            <h3 id={titleId} className="text-sm font-bold text-neutral-100">
              {title}
            </h3>
            <p id={descId} className="text-xs text-neutral-400 mt-1.5 leading-relaxed whitespace-pre-line">
              {message}
            </p>

            {/* Prompt input field */}
            {type === 'prompt' && (
              <div className="mt-3.5">
                <input
                  ref={inputRef}
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirm();
                    }
                  }}
                  placeholder={placeholder}
                  className="w-full bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs font-semibold text-white placeholder-neutral-500 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 shadow-inner transition-colors"
                />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Fechar diálogo"
            className="text-neutral-500 hover:text-neutral-300 p-1.5 rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400 outline-none"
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
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white bg-neutral-800/80 hover:bg-neutral-800 border border-neutral-700/60 transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400 outline-none"
            >
              {cancelText}
            </button>
          )}
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={handleConfirm}
            className={`px-5 py-2 rounded-xl text-xs font-bold text-white shadow-lg transition-all focus-visible:ring-2 focus-visible:ring-indigo-400 outline-none ${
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

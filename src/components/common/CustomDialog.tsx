import React from 'react';
import { AlertCircle, CheckCircle, Info, AlertTriangle, HelpCircle, X } from 'lucide-react';

export type DialogType = 'info' | 'success' | 'warning' | 'error' | 'confirm';

export interface DialogOptions {
  type?: DialogType;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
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
  if (!isOpen || !options) return null;

  const {
    type = 'info',
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    onConfirm,
    onCancel,
  } = options;

  const handleConfirm = () => {
    if (onConfirm) onConfirm();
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
      case 'confirm':
        return <HelpCircle className="w-6 h-6 text-indigo-400" />;
      default:
        return <Info className="w-6 h-6 text-cyan-400" />;
    }
  };

  const isConfirmType = type === 'confirm';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-neutral-900 dark:bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150">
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
          {isConfirmType && (
            <button
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white bg-neutral-800/80 hover:bg-neutral-800 border border-neutral-700/60 transition-colors"
            >
              {cancelText}
            </button>
          )}
          <button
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

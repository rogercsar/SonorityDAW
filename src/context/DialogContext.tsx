import React, { createContext, useContext, useState, ReactNode } from 'react';
import { CustomDialog, DialogOptions, DialogType } from '../components/common/CustomDialog';

interface DialogContextValue {
  showDialog: (options: DialogOptions) => void;
  showAlert: (title: string, message: string, type?: DialogType) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, onCancel?: () => void) => void;
  showPrompt: (
    title: string,
    message: string,
    defaultValue: string,
    onConfirm: (value: string) => void,
    onCancel?: () => void,
    placeholder?: string
  ) => void;
  closeDialog: () => void;
}

const DialogContext = createContext<DialogContextValue | undefined>(undefined);

export const DialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dialogOptions, setDialogOptions] = useState<DialogOptions | null>(null);

  const showDialog = (options: DialogOptions) => {
    setDialogOptions(options);
    setIsOpen(true);
  };

  const showAlert = (title: string, message: string, type: DialogType = 'info') => {
    showDialog({
      title,
      message,
      type,
      confirmText: 'Entendido',
    });
  };

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) => {
    showDialog({
      title,
      message,
      type: 'confirm',
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      onConfirm,
      onCancel,
    });
  };

  const showPrompt = (
    title: string,
    message: string,
    defaultValue: string,
    onConfirm: (value: string) => void,
    onCancel?: () => void,
    placeholder?: string
  ) => {
    showDialog({
      title,
      message,
      type: 'prompt',
      defaultValue,
      placeholder,
      confirmText: 'Salvar',
      cancelText: 'Cancelar',
      onPromptConfirm: onConfirm,
      onCancel,
    });
  };

  const closeDialog = () => {
    setIsOpen(false);
  };

  return (
    <DialogContext.Provider value={{ showDialog, showAlert, showConfirm, showPrompt, closeDialog }}>
      {children}
      <CustomDialog isOpen={isOpen} options={dialogOptions} onClose={closeDialog} />
    </DialogContext.Provider>
  );
};

export function useDialog(): DialogContextValue {
  const context = useContext(DialogContext);
  if (!context) {
    return {
      showDialog: () => {},
      showAlert: (title: string, message: string) => {
        if (typeof window !== 'undefined') window.alert(`${title}\n\n${message}`);
      },
      showConfirm: (title: string, message: string, onConfirm: () => void) => {
        if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) {
          onConfirm();
        }
      },
      showPrompt: (title: string, message: string, defaultValue: string, onConfirm: (value: string) => void) => {
        if (typeof window !== 'undefined') {
          const val = window.prompt(`${title}\n\n${message}`, defaultValue);
          if (val !== null) onConfirm(val);
        }
      },
      closeDialog: () => {},
    };
  }
  return context;
}

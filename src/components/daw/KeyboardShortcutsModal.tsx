import React from 'react';
import { Keyboard, X } from 'lucide-react';

export interface ShortcutItem {
  section?: string;
  key?: string;
  desc?: string;
}

export const SHORTCUTS_DATA: ShortcutItem[] = [
  { section: 'Transporte' },
  { key: 'Espaço', desc: 'Alternar Play / Pause' },
  { key: 'Esc', desc: 'Parar reprodução / Gravação' },
  { key: 'Home', desc: 'Voltar ao início (0:00)' },
  { key: 'End', desc: 'Ir ao final da timeline' },

  { section: 'Faixa Selecionada' },
  { key: 'M', desc: 'Silenciar faixa (Mute)' },
  { key: 'S', desc: 'Solar faixa (Solo)' },
  { key: 'R', desc: 'Armar gravação (Rec)' },
  { key: 'Ctrl + A', desc: 'Selecionar todas as faixas' },
  { key: 'Shift + Clique', desc: 'Selecionar intervalo contínuo' },
  { key: 'Ctrl/Alt + Clique', desc: 'Alternar seleção de faixa' },
  { key: 'Del / Backspace', desc: 'Excluir faixa(s) selecionada(s)' },

  { section: 'Bloco Selecionado' },
  { key: 'C', desc: 'Dividir no marcador (Split)' },
  { key: 'Del / Backspace', desc: 'Deletar bloco selecionado' },
  { key: 'Ctrl + C', desc: 'Copiar bloco' },
  { key: 'Ctrl + X', desc: 'Recortar bloco' },
  { key: 'Ctrl + V', desc: 'Colar bloco no marcador' },
  { key: 'Ctrl + D', desc: 'Duplicar bloco' },
  { key: 'Esc', desc: 'Desselecionar bloco' },

  { section: 'Projeto' },
  { key: 'Ctrl + S', desc: 'Salvar projeto' },
  { key: 'Ctrl + M', desc: 'Mostrar / Ocultar Mixer' },
  { key: 'Ctrl + Z', desc: 'Desfazer ação (Undo)' },
  { key: 'Ctrl + Y / Ctrl+Shift+Z', desc: 'Refazer ação (Redo)' },

  { section: 'Navegação & Ajuda' },
  { key: 'Ctrl + Scroll', desc: 'Zoom horizontal na timeline' },
  { key: '?', desc: 'Mostrar / Ocultar esta janela' },
];

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isFloating?: boolean;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
  isFloating = true,
}) => {
  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop transparente para capturar cliques fora e fechar suavemente */}
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div
        className={
          isFloating
            ? 'absolute top-12 right-3 z-50 w-80 bg-zinc-950 border border-zinc-900 rounded-xl shadow-2xl shadow-black/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150'
            : 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-80 bg-zinc-950 border border-zinc-900 rounded-xl shadow-2xl shadow-black/80 overflow-hidden animate-in fade-in zoom-in-95 duration-150'
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header com Paleta Dark Premium (Zinco) */}
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-zinc-900/60 border-b border-zinc-900">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
              Atalhos de Teclado
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60 transition-colors"
            title="Fechar (Esc ou ?)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Lista de Atalhos com Tipografia de Baixa Fadiga */}
        <div className="p-3 space-y-1 max-h-[440px] overflow-y-auto custom-scrollbar">
          {SHORTCUTS_DATA.map((item, idx) =>
            item.section ? (
              <div
                key={`sec_${idx}`}
                className="text-[9px] font-mono font-bold tracking-widest text-zinc-500 uppercase pt-2 pb-0.5 border-b border-zinc-900/60"
              >
                {item.section}
              </div>
            ) : (
              <div
                key={`item_${idx}`}
                className="flex items-center justify-between py-1 gap-2"
              >
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-[10px] text-zinc-300 shadow-sm whitespace-nowrap">
                  {item.key}
                </kbd>
                <span className="text-[11px] text-zinc-400 font-sans text-right truncate">
                  {item.desc}
                </span>
              </div>
            )
          )}
        </div>
      </div>
    </>
  );
};

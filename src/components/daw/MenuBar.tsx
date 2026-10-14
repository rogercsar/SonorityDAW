import React, { useState, useRef, useCallback, useEffect } from "react";
import ReactDOM from "react-dom";
import { useEscapeKey } from '../../hooks/useEscapeKey';

export interface MenuBarProps {
  projectName?: string;
  hasUnsavedChanges?: boolean;
  onCloseApp?: () => void;
  onSaveProject?: () => void;
  onSaveAsProject?: () => void;
  onNewProject?: () => void;
  onOpenProject?: () => void;
  onOpenExport?: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
  onGoHome?: () => void;
  onAddTrack?: () => void;
  onAddMidiTrack?: () => void;
  onAddDrumTrack?: () => void;
  onAddBassTrack?: () => void;
  onDeleteSelectedTrack?: () => void;
  onDuplicateSelectedTrack?: () => void;
  onMuteSelectedTrack?: () => void;
  onSoloSelectedTrack?: () => void;
  onArmSelectedTrack?: () => void;
  onOpenFXSelectedTrack?: () => void;
  onOpenVISelectedTrack?: () => void;
  onSelectAll?: () => void;
  onSelectNone?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onToggleGrid?: () => void;
  isGridVisible?: boolean;
  onOpenAIMaster?: () => void;
  onOpenMedusaRouter?: () => void;
  onOpenCompanionScanner?: () => void;
  onOpenImportVideo?: () => void;
  onOpenVideoSync?: () => void;
  onCreateGroup?: () => void;
  onToggleShortcuts?: () => void;
  midiDeviceCount?: number;
  layoutMode?: string;
  onChangeLayout?: (mode: "standard" | "split-wings" | "vertical-console") => void;
  isMixerOpen?: boolean;
  onToggleMixer?: () => void;
  onPlayPause?: () => void;
  onStop?: () => void;
  onPanic?: () => void;
  onShowAbout?: () => void;
  selectedTrackName?: string;
}

interface MenuItemDef {
  label?: string;
  shortcut?: string;
  action?: () => void;
  separator?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

interface MenuDef {
  label: string;
  items: MenuItemDef[];
}

const MenuItem: React.FC<{ item: MenuItemDef; onClose: () => void }> = ({ item, onClose }) => {
  if (item.separator) return <div className="h-px bg-zinc-700/60 my-0.5 mx-1" />;
  return (
    <button
      onMouseDown={(event) => {
        event.preventDefault();
        if (!item.disabled) {
          if (item.action) item.action();
          onClose();
        }
      }}
      disabled={item.disabled}
      className={
        "w-full flex items-center justify-between px-3 py-1 text-[13px] text-left transition-colors " +
        (item.disabled
          ? "text-zinc-600 cursor-not-allowed"
          : "text-zinc-300 hover:bg-[#3d6ea8] hover:text-white cursor-pointer")
      }
    >
      <div className="flex items-center gap-2 truncate pr-2">
        {item.checked !== undefined && (
          <span className="w-3 text-center text-[12px] text-zinc-200">{item.checked ? "✓" : ""}</span>
        )}
        <span className="truncate">{item.label}</span>
      </div>
      {item.shortcut && (
        <span className="text-[11px] text-zinc-500 font-mono ml-4 flex-shrink-0">{item.shortcut}</span>
      )}
    </button>
  );
};

interface MenuDropdownProps {
  label: string;
  items: MenuItemDef[];
  isOpen: boolean;
  onOpen: (label: string) => void;
  onClose: () => void;
  onCancelClose: () => void;
  onScheduleClose: () => void;
}

/**
 * MenuDropdown usa timer compartilhado e estado centralizado para que a navegação
 * horizontal entre menus seja fluida, sem fechamentos prematuros causados pelo menu anterior.
 */
const MenuDropdown: React.FC<MenuDropdownProps> = ({
  label,
  items,
  isOpen,
  onOpen,
  onClose,
  onCancelClose,
  onScheduleClose,
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const safeLeft = Math.max(4, Math.min(rect.left, window.innerWidth - 240));
      setPosition({ top: rect.bottom, left: safeLeft });
    }
  }, []);

  const handleOpen = useCallback(() => {
    updatePosition();
    onOpen(label);
  }, [updatePosition, onOpen, label]);

  useEffect(() => {
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen, updatePosition]);

  useEscapeKey(onClose, isOpen);

  return (
    <div className="relative h-full flex items-center">
      <button
        ref={buttonRef}
        onClick={() => (isOpen ? onClose() : handleOpen())}
        onMouseEnter={handleOpen}
        onMouseLeave={onScheduleClose}
        className={
          "h-full px-2.5 text-[14px] font-medium transition-colors cursor-pointer select-none flex items-center " +
          (isOpen ? "bg-[#3d6ea8] text-white" : "text-zinc-300 hover:bg-zinc-700/60 hover:text-white")
        }
      >
        {label}
      </button>
      {isOpen && position &&
        ReactDOM.createPortal(
          <div
            style={{ position: "fixed", top: position.top, left: position.left, zIndex: 99999 }}
            className="daw-menu-dropdown min-w-[220px] bg-[#1c1c1c] border border-[#3a3a3a] shadow-2xl py-1 flex flex-col rounded-b-xs"
            onMouseEnter={onCancelClose}
            onMouseLeave={onScheduleClose}
          >
            {items.map((item, index) => (
              <MenuItem key={index} item={item} onClose={onClose} />
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};

export const MenuBar: React.FC<MenuBarProps> = ({
  projectName,
  hasUnsavedChanges = false,
  onCloseApp,
  onSaveProject,
  onSaveAsProject,
  onNewProject,
  onOpenProject,
  onOpenExport,
  onOpenSettings,
  onOpenProfile,
  onGoHome,
  onAddTrack,
  onAddMidiTrack,
  onAddDrumTrack,
  onAddBassTrack,
  onDeleteSelectedTrack,
  onDuplicateSelectedTrack,
  onMuteSelectedTrack,
  onSoloSelectedTrack,
  onArmSelectedTrack,
  onOpenFXSelectedTrack,
  onOpenVISelectedTrack,
  onSelectAll,
  onSelectNone,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onToggleGrid,
  isGridVisible = true,
  onOpenAIMaster,
  onOpenMedusaRouter,
  onOpenCompanionScanner,
  onOpenImportVideo,
  onOpenVideoSync,
  onCreateGroup,
  onToggleShortcuts,
  midiDeviceCount = 0,
  isMixerOpen = true,
  onToggleMixer,
  onPlayPause,
  onStop,
  onPanic,
  onShowAbout,
  selectedTrackName,
}) => {
  // Estado centralizado e timer compartilhado:
  // Ao mover o cursor de um menu para o outro horizontalmente, o cancelClose()
  // cancela imediatamente o fechamento agendado do menu anterior, garantindo que
  // o novo menu permaneça aberto sem fechar sozinho.
  const [openMenuLabel, setOpenMenuLabel] = useState<string | null>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    leaveTimerRef.current = setTimeout(() => {
      setOpenMenuLabel(null);
    }, 180);
  }, [cancelClose]);

  const openMenu = useCallback((label: string) => {
    cancelClose();
    setOpenMenuLabel(label);
  }, [cancelClose]);

  const closeMenu = useCallback(() => {
    cancelClose();
    setOpenMenuLabel(null);
  }, [cancelClose]);

  // Limpa o timer pendente ao desmontar o componente
  useEffect(() => {
    return () => cancelClose();
  }, [cancelClose]);

  // Fecha o menu aberto caso o usuário clique fora da barra ou do dropdown
  useEffect(() => {
    if (!openMenuLabel) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.daw-menubar') || target?.closest('.daw-menu-dropdown')) {
        return;
      }
      closeMenu();
    };

    window.addEventListener('mousedown', handleMouseDown);
    return () => window.removeEventListener('mousedown', handleMouseDown);
  }, [openMenuLabel, closeMenu]);

  const menus: MenuDef[] = [
    {
      label: "Arquivo",
      items: [
        { label: "Novo projeto", shortcut: "Ctrl+N", action: onNewProject },
        { label: "Abrir projeto...", shortcut: "Ctrl+O", action: onOpenProject },
        { separator: true },
        { label: "Salvar projeto", shortcut: "Ctrl+S", action: onSaveProject },
        { label: "Salvar como...", shortcut: "Ctrl+Shift+S", action: onSaveAsProject || onSaveProject },
        { separator: true },
        { label: "Exportar áudio / renderizar...", shortcut: "Ctrl+Alt+R", action: onOpenExport },
        { separator: true },
        { label: "Voltar ao painel", action: onGoHome },
        ...(onCloseApp
          ? [
              { separator: true },
              { label: "Fechar aplicativo", shortcut: "Alt+F4", action: onCloseApp },
            ]
          : []),
      ],
    },
    {
      label: "Editar",
      items: [
        { label: "Desfazer", shortcut: "Ctrl+Z", action: onUndo, disabled: !canUndo },
        { label: "Refazer", shortcut: "Ctrl+Y", action: onRedo, disabled: !canRedo },
        { separator: true },
        { label: "Selecionar todas as faixas", shortcut: "Ctrl+A", action: onSelectAll },
        { label: "Desmarcar seleção", shortcut: "Escape", action: onSelectNone },
        { separator: true },
        { label: "Preferências de áudio e sistema...", action: onOpenSettings },
      ],
    },
    {
      label: "Exibir",
      items: [
        { label: "Exibir grade", checked: isGridVisible, action: onToggleGrid },
        { label: "Exibir mixer", checked: isMixerOpen, action: onToggleMixer },
        { separator: true },
        { label: "Matriz de roteamento (Medusa)", action: onOpenMedusaRouter },
        { label: "Monitor de sincronização de vídeo", action: onOpenVideoSync },
        { label: "Atalhos do teclado", shortcut: "?", action: onToggleShortcuts },
      ],
    },
    {
      label: "Inserir",
      items: [
        { label: "Adicionar faixa de áudio", shortcut: "Ctrl+T", action: onAddTrack },
        { label: "Adicionar faixa MIDI (sintetizador)", action: onAddMidiTrack || onAddTrack },
        { label: "Adicionar faixa de bateria (808 / kit)", action: onAddDrumTrack || onAddTrack },
        { label: "Adicionar faixa de baixo (subgrave)", action: onAddBassTrack || onAddTrack },
        { separator: true },
        { label: "Criar grupo de faixas...", action: onCreateGroup },
        { separator: true },
        { label: "Importar vídeo para sincronização...", action: onOpenImportVideo },
      ],
    },
    {
      label: "Faixa",
      items: [
        { label: selectedTrackName ? `Selecionada: \"${selectedTrackName}\"` : "Nenhuma faixa selecionada", disabled: true },
        { separator: true },
        { label: "Remover faixa selecionada", shortcut: "Del", action: onDeleteSelectedTrack },
        { label: "Duplicar faixa", shortcut: "Ctrl+D", action: onDuplicateSelectedTrack },
        { separator: true },
        { label: "Silenciar faixa", shortcut: "M", action: onMuteSelectedTrack },
        { label: "Ativar solo", shortcut: "S", action: onSoloSelectedTrack },
        { label: "Armar para gravação", shortcut: "R", action: onArmSelectedTrack },
        { separator: true },
        { label: "Abrir cadeia de efeitos...", action: onOpenFXSelectedTrack },
        { label: "Abrir instrumento virtual...", action: onOpenVISelectedTrack },
      ],
    },
    {
      label: "Opções",
      items: [
        { label: "Dispositivos de áudio e buffer...", action: onOpenSettings },
        { label: "Controladores e portas MIDI...", action: onOpenSettings },
        { separator: true },
        { label: "MIDI conectado: " + (midiDeviceCount > 0 ? midiDeviceCount + (midiDeviceCount === 1 ? " dispositivo" : " dispositivos") : "nenhum dispositivo"), disabled: true },
        { separator: true },
        { label: "Matriz de roteamento (Medusa)", action: onOpenMedusaRouter },
      ],
    },
    {
      label: "Ações",
      items: [
        { label: "Mixagem e masterização inteligentes com IA", action: onOpenAIMaster },
        { label: "Procurar plugins VST...", action: onOpenCompanionScanner },
        { separator: true },
        { label: "Reproduzir / pausar", shortcut: "Espaço", action: onPlayPause },
        { label: "Parar reprodução", shortcut: "Enter", action: onStop },
        { label: "Pânico (desligar notas / silenciar)", action: onPanic },
        { separator: true },
        { label: "Exportar áudio renderizado...", shortcut: "Ctrl+Alt+R", action: onOpenExport },
      ],
    },
    {
      label: "Ajuda",
      items: [
        { label: "Atalhos do teclado", action: onToggleShortcuts },
        { separator: true },
        { label: "Perfil e conta do usuário", action: onOpenProfile },
        { separator: true },
        { label: "Sobre e atualizações...", action: onShowAbout },
      ],
    },
  ];

  return (
    <div className="daw-menubar h-[30px] bg-[#1a1a1a] border-b border-[#2a2a2a] flex items-center gap-0 px-1 select-none flex-shrink-0 z-40">
      {menus.map((menu) => (
        <MenuDropdown
          key={menu.label}
          label={menu.label}
          items={menu.items}
          isOpen={openMenuLabel === menu.label}
          onOpen={openMenu}
          onClose={closeMenu}
          onCancelClose={cancelClose}
          onScheduleClose={scheduleClose}
        />
      ))}
      <div className="flex-1" />
      <span className="text-[9px] text-zinc-500 font-mono pr-2 hidden lg:flex items-center gap-1.5 select-none">
        {hasUnsavedChanges && (
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block animate-pulse" title="Alterações não salvas no projeto" />
        )}
        <span>{projectName ? `${projectName}${hasUnsavedChanges ? ' *' : ''} · ` : ""}48kHz · 24bit · 4/4</span>
      </span>
    </div>
  );
};

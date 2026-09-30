import React, { useState, useRef, useCallback } from "react";
import ReactDOM from "react-dom";
import { useEscapeKey } from '../../hooks/useEscapeKey';

export interface MenuBarProps {
  projectName?: string;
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
      onMouseDown={(e) => {
        e.preventDefault();
        if (!item.disabled && item.action) item.action();
        onClose();
      }}
      disabled={item.disabled}
      className={
        "w-full flex items-center justify-between px-3 py-[3px] text-[11px] text-left transition-colors " +
        (item.disabled
          ? "text-zinc-600 cursor-not-allowed"
          : "text-zinc-300 hover:bg-[#3d6ea8] hover:text-white cursor-pointer")
      }
    >
      <div className="flex items-center gap-2 truncate pr-2">
        {item.checked !== undefined && (
          <span className="w-3 text-center text-[10px] text-zinc-200">{item.checked ? "✓" : ""}</span>
        )}
        <span className="truncate">{item.label}</span>
      </div>
      {item.shortcut && (
        <span className="text-[9px] text-zinc-500 font-mono ml-4 flex-shrink-0">{item.shortcut}</span>
      )}
    </button>
  );
};

const MenuDropdown: React.FC<{ label: string; items: MenuItemDef[] }> = ({ label, items }) => {
  const [isOpen, setIsOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const cancelLeave = () => {
    if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
  };

  const scheduleClose = () => {
    leaveTimerRef.current = setTimeout(() => setIsOpen(false), 100);
  };

  const open = useCallback(() => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 1, left: r.left });
    }
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    cancelLeave();
    setIsOpen(false);
  }, []);

  useEscapeKey(close, isOpen);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={() => (isOpen ? close() : open())}
        onMouseEnter={() => {
          cancelLeave();
          open();
        }}
        onMouseLeave={scheduleClose}
        className={
          "px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer select-none " +
          (isOpen ? "bg-[#3d6ea8] text-white" : "text-zinc-300 hover:bg-zinc-700/60 hover:text-white")
        }
      >
        {label}
      </button>
      {isOpen && pos &&
        ReactDOM.createPortal(
          <div
            style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 99999 }}
            className="min-w-[220px] bg-[#1c1c1c] border border-[#3a3a3a] shadow-2xl py-1 flex flex-col rounded-b-xs"
            onMouseEnter={cancelLeave}
            onMouseLeave={scheduleClose}
          >
            {items.map((item, i) => (
              <MenuItem key={i} item={item} onClose={close} />
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};

export const MenuBar: React.FC<MenuBarProps> = ({
  projectName,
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
  layoutMode = "standard",
  onChangeLayout,
  isMixerOpen = true,
  onToggleMixer,
  onPlayPause,
  onStop,
  onPanic,
  onShowAbout,
  selectedTrackName,
}) => {
  const menus: MenuDef[] = [
    {
      label: "File",
      items: [
        { label: "New Project", shortcut: "Ctrl+N", action: onNewProject },
        { label: "Open Project...", shortcut: "Ctrl+O", action: onOpenProject },
        { separator: true },
        { label: "Save Project", shortcut: "Ctrl+S", action: onSaveProject },
        { label: "Save As...", shortcut: "Ctrl+Shift+S", action: onSaveAsProject || onSaveProject },
        { separator: true },
        { label: "Export Audio / Render...", shortcut: "Ctrl+Alt+R", action: onOpenExport },
        { separator: true },
        { label: "Exit to Dashboard", action: onGoHome },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", action: onUndo, disabled: !canUndo },
        { label: "Redo", shortcut: "Ctrl+Y", action: onRedo, disabled: !canRedo },
        { separator: true },
        { label: "Select All Tracks", shortcut: "Ctrl+A", action: onSelectAll },
        { label: "Deselect All", shortcut: "Escape", action: onSelectNone },
        { separator: true },
        { label: "Audio & System Preferences...", action: onOpenSettings },
      ],
    },
    {
      label: "View",
      items: [
        { label: "Show Grid", checked: isGridVisible, action: onToggleGrid },
        { label: "Show Mixer Console", checked: isMixerOpen, action: onToggleMixer },
        { separator: true },
        { label: "Layout: Standard", checked: layoutMode === "standard", action: () => onChangeLayout?.("standard") },
        { label: "Layout: Split Wings", checked: layoutMode === "split-wings", action: () => onChangeLayout?.("split-wings") },
        { label: "Layout: Vertical Console", checked: layoutMode === "vertical-console", action: () => onChangeLayout?.("vertical-console") },
        { separator: true },
        { label: "Routing Matrix (Medusa)", action: onOpenMedusaRouter },
        { label: "Video Sync Monitor", action: onOpenVideoSync },
        { label: "Keyboard Shortcuts Guide", shortcut: "?", action: onToggleShortcuts },
      ],
    },
    {
      label: "Insert",
      items: [
        { label: "Add Audio Track", shortcut: "Ctrl+T", action: onAddTrack },
        { label: "Add MIDI Track (Synthesizer)", action: onAddMidiTrack || onAddTrack },
        { label: "Add Drum Track (808 / Kit)", action: onAddDrumTrack || onAddTrack },
        { label: "Add Bass Track (Sub Bass)", action: onAddBassTrack || onAddTrack },
        { separator: true },
        { label: "Create Track Group...", action: onCreateGroup },
        { separator: true },
        { label: "Import Video Sync...", action: onOpenImportVideo },
      ],
    },
    {
      label: "Track",
      items: [
        {
          label: selectedTrackName ? `Selected: "${selectedTrackName}"` : "No Track Selected",
          disabled: true,
        },
        { separator: true },
        { label: "Remove Selected Track", shortcut: "Del", action: onDeleteSelectedTrack },
        { label: "Duplicate Track", shortcut: "Ctrl+D", action: onDuplicateSelectedTrack },
        { separator: true },
        { label: "Mute Track", shortcut: "M", action: onMuteSelectedTrack },
        { label: "Solo Track", shortcut: "S", action: onSoloSelectedTrack },
        { label: "Arm for Recording", shortcut: "R", action: onArmSelectedTrack },
        { separator: true },
        { label: "Open FX Chain...", action: onOpenFXSelectedTrack },
        { label: "Open Virtual Instrument...", action: onOpenVISelectedTrack },
      ],
    },
    {
      label: "Options",
      items: [
        { label: "Audio Devices & Buffer...", action: onOpenSettings },
        { label: "MIDI Controllers & Ports...", action: onOpenSettings },
        { separator: true },
        { label: "Connected MIDI: " + (midiDeviceCount > 0 ? midiDeviceCount + " device(s)" : "None"), disabled: true },
        { separator: true },
        { label: "Routing Matrix (Medusa)", action: onOpenMedusaRouter },
      ],
    },
    {
      label: "Actions",
      items: [
        { label: "AI Smart Mix & Master", action: onOpenAIMaster },
        { label: "Scan VST Plugins...", action: onOpenCompanionScanner },
        { separator: true },
        { label: "Play / Pause Transport", shortcut: "Space", action: onPlayPause },
        { label: "Stop Playback", shortcut: "Enter", action: onStop },
        { label: "Panic (All Notes Off / Silence)", action: onPanic },
        { separator: true },
        { label: "Export Rendered Audio...", shortcut: "Ctrl+Alt+R", action: onOpenExport },
      ],
    },
    {
      label: "Help",
      items: [
        { label: "Keyboard Shortcuts Guide", action: onToggleShortcuts },
        { separator: true },
        { label: "User Profile & Account", action: onOpenProfile },
        { separator: true },
        { label: "About SonorityDAW...", action: onShowAbout },
      ],
    },
  ];

  return (
    <div className="h-[22px] bg-[#1a1a1a] border-b border-[#2a2a2a] flex items-center gap-0 px-1 select-none flex-shrink-0 z-40">
      {menus.map((menu) => (
        <MenuDropdown key={menu.label} label={menu.label} items={menu.items} />
      ))}
      <div className="flex-1" />
      <span className="text-[9px] text-zinc-500 font-mono pr-2 hidden lg:block select-none">
        {projectName ? `${projectName} · ` : ""}48kHz · 24bit · 4/4
      </span>
    </div>
  );
};

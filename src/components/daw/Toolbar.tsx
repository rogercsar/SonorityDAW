import React from 'react';
import {
  Volume2,
  Layout,
  Undo2,
  Redo2,
  Scissors,
  Trash2,
  Anchor,
  MoveRight,
  Magnet,
  ZoomIn,
  ZoomOut,
  MoveVertical,
  Clipboard,
  FolderPlus,
  Plus,
  Timer,
} from 'lucide-react';
import { ActionTooltip } from '../common/ActionTooltip';

/** Workspace layout modes for the main DAW window */
export type LayoutMode = 'standard' | 'split-wings' | 'vertical-console';

export interface ToolbarProps {
  projectName?: string;
  projectMode?: 'vs' | 'recording';
  onBackToVS?: () => void;
  onGoHome?: () => void;
  /** Active workspace layout */
  layoutMode?: LayoutMode;
  /** Called when the user switches the workspace layout */
  onChangeLayout?: (mode: LayoutMode) => void;

  // ── Transport Bar Controls ("Barra de Tarefas") ──
  bpm?: number;
  onChangeBpm?: (bpm: number) => void;
  isMetronomeActive?: boolean;
  onToggleMetronome?: () => void;
  isCountInActive?: boolean;
  onToggleCountIn?: () => void;
  countInBeat?: number | null;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  isLoopActive?: boolean;
  onToggleLoop?: () => void;

  // ── Timeline Clip Edit & Snapping Tools ──
  selectedClipId?: string | null;
  onSplitClip?: () => void;
  onDeleteClip?: () => void;
  onSnapToPreviousClip?: () => void;
  onSnapToPlayhead?: () => void;
  isSnapEnabled?: boolean;
  onToggleSnap?: () => void;

  // ── Zoom & View Controls ──
  pixelsPerSecond?: number;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetZoom?: () => void;
  defaultTrackHeight?: number;
  onTrackHeightZoomIn?: () => void;
  onTrackHeightZoomOut?: () => void;
  onResetTrackHeight?: () => void;
  isGridVisible?: boolean;
  onToggleGrid?: () => void;

  // ── Track & Session Management ──
  clipboardClip?: { clip: { name: string }; trackId?: string } | null;
  onCreateGroup?: () => void;
  onAddTrack?: () => void;
  // ── Video Sync Props ──
  onOpenVideoSync?: () => void;
  onOpenImportVideo?: () => void;
  hasVideoTrack?: boolean;
  isVideoMonitorVisible?: boolean;
}

// ── Metronome Icon ─────────────────────────────────────────────────────────────
const MetronomeIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 21h16" />
    <path d="M6.5 21L10.2 4.4a1.2 1.2 0 0 1 1.16-.9h1.28a1.2 1.2 0 0 1 1.16.9L17.5 21" />
    <path d="M8.5 13.5h7" />
    <path d="M12 18l4.5-9" />
    <circle cx="15.2" cy="11.4" r="1.5" fill="currentColor" />
  </svg>
);

export const Toolbar: React.FC<ToolbarProps> = ({
  projectMode,
  onBackToVS,
  onGoHome,
  // Transport Controls
  bpm = 120,
  onChangeBpm,
  isMetronomeActive = false,
  onToggleMetronome,
  isCountInActive = false,
  onToggleCountIn,
  countInBeat = null,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  isLoopActive = false,
  onToggleLoop,
  // Timeline Clip Edit Tools
  selectedClipId = null,
  onSplitClip,
  onDeleteClip,
  onSnapToPreviousClip,
  onSnapToPlayhead,
  isSnapEnabled = true,
  onToggleSnap,
  // Zoom & View
  pixelsPerSecond = 40,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  defaultTrackHeight = 84,
  onTrackHeightZoomIn,
  onTrackHeightZoomOut,
  onResetTrackHeight,
  isGridVisible = true,
  onToggleGrid,
  // Track Management
  clipboardClip = null,
  onCreateGroup,
  onAddTrack,
}: ToolbarProps) => {
  const toolbarButtonBase = 'h-8 min-w-8 rounded-md text-zinc-300 transition-all duration-150 hover:bg-zinc-800/80 hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-indigo-400';
  const toolbarIconButton = `${toolbarButtonBase} flex items-center justify-center p-1.5`;
  const toolbarChipButton = 'h-8 rounded-md px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800/80 hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-indigo-400';

  return (
    <header
      className="h-12 bg-zinc-950 border-b border-zinc-900 px-2 sm:px-2.5 flex items-center gap-1.5 sm:gap-2 z-30 select-none shadow-sm w-full overflow-x-auto scrollbar-none flex-nowrap"
    >
      {/* Brand: Logo button ONLY */}
      <ActionTooltip label="Ir para a Página Inicial">
        <button
          onClick={onGoHome}
          aria-label="Ir para a Página Inicial"
          className="flex items-center group cursor-pointer flex-shrink-0 rounded-md p-1 transition-all hover:bg-zinc-800/80 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-sm shadow-indigo-500/20 group-hover:scale-105 transition-transform">
            <Volume2 className="w-4 h-4 text-white" />
          </div>
        </button>
      </ActionTooltip>

      {projectMode === 'vs' && onBackToVS && (
        <button
          onClick={onBackToVS}
          aria-label="Voltar para Modo VS"
          className={`${toolbarChipButton} hidden lg:flex items-center gap-1 flex-shrink-0 cursor-pointer`}
        >
          VS
        </button>
      )}

      {/* Divider */}
      <div className="h-5 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* BPM */}
      <div className="flex items-center gap-1.5 rounded-md bg-zinc-900/40 px-2.5 py-1.5 flex-shrink-0">
        <span className="text-[10px] font-black text-zinc-400 uppercase tracking-wider">BPM</span>
        <input
          type="number"
          min="40"
          max="240"
          value={bpm}
          aria-label="Andamento do projeto em Batidas Por Minuto"
          onChange={(e) => onChangeBpm?.(Number(e.target.value))}
          className="w-10 bg-transparent text-sm font-mono font-bold text-white outline-none focus-visible:ring-1 focus-visible:ring-indigo-400 rounded text-center"
        />
      </div>

      {/* Metronome */}
      <ActionTooltip label={isMetronomeActive ? "Desativar Metrônomo" : "Ativar Metrônomo"} shortcut="C">
        <button
          onClick={onToggleMetronome}
          aria-label="Metrônomo"
          className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
            isMetronomeActive
              ? 'bg-cyan-500/10 text-cyan-300'
              : 'text-zinc-300'
          }`}
        >
          <MetronomeIcon className="w-4 h-4" />
          {isMetronomeActive && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
        </button>
      </ActionTooltip>

      {/* Count-in Toggle */}
      {onToggleCountIn && (
        <ActionTooltip label="Contagem Regressiva (Count-in de 1 compasso)">
          <button
            onClick={onToggleCountIn}
            aria-label="Contagem Regressiva antes de Gravar"
            className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
              countInBeat !== null && countInBeat !== undefined
                ? 'bg-rose-500/10 text-rose-300 animate-pulse'
                : isCountInActive
                ? 'bg-amber-500/10 text-amber-300'
                : 'text-zinc-400'
            }`}
          >
            <Timer className="w-4 h-4" />
            <span className="text-[11px] font-bold tracking-tight">
              {countInBeat !== null && countInBeat !== undefined ? `${countInBeat}!` : '1234'}
            </span>
            {isCountInActive && countInBeat === null && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            )}
          </button>
        </ActionTooltip>
      )}

      {/* Loop Toggle */}
      {onToggleLoop && (
        <ActionTooltip label={isLoopActive ? "Desativar Loop" : "Ativar Reprodução em Loop"} shortcut="R">
          <button
            onClick={onToggleLoop}
            aria-label="Alternar modo Loop"
            className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
              isLoopActive
                ? 'bg-violet-500/10 text-violet-300'
                : 'text-zinc-300'
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="flex-shrink-0">
              <path d="M2 8C2 4.69 4.69 2 8 2c2.07 0 3.9.99 5.07 2.52" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
              <path d="M14 8c0 3.31-2.69 6-6 6-2.07 0-3.9-.99-5.07-2.52" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
              <polyline points="11,1 13.5,3 11,5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              <polyline points="5,11 2.5,13 5,15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            {isLoopActive && <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />}
          </button>
        </ActionTooltip>
      )}

      {/* Undo / Redo */}
      {onUndo && onRedo && (
        <div className="flex items-center rounded-md bg-zinc-900/40 p-1 flex-shrink-0">
          <ActionTooltip label="Desfazer" shortcut="Ctrl+Z">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Desfazer ação"
              className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-indigo-400"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          </ActionTooltip>
          <ActionTooltip label="Refazer" shortcut="Ctrl+Y">
            <button
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Refazer ação"
              className="p-1.5 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-indigo-400"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </ActionTooltip>
        </div>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Cortar & Excluir — apenas ícones compactos */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        <ActionTooltip label="Dividir Bloco Selecionado na Posição" shortcut="S">
          <button
            onClick={onSplitClip}
            disabled={!selectedClipId}
            aria-label="Dividir bloco de áudio selecionado"
            className={`${toolbarIconButton} ${
              selectedClipId
                ? 'text-zinc-100 hover:text-white'
                : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
            }`}
          >
            <Scissors className="w-4 h-4 text-cyan-400" />
          </button>
        </ActionTooltip>

        <ActionTooltip label="Excluir Bloco Selecionado" shortcut="Del">
          <button
            onClick={onDeleteClip}
            disabled={!selectedClipId}
            aria-label="Excluir bloco selecionado"
            className={`${toolbarIconButton} ${
              selectedClipId
                ? 'text-rose-400 hover:text-rose-300'
                : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
            }`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </ActionTooltip>
      </div>

      {/* Alignment & Anchors: Colar Anterior, No Marcador, Snap — apenas ícones compactos */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        <ActionTooltip label="Colar Bloco Imediatamente Após o Anterior">
          <button
            onClick={onSnapToPreviousClip}
            disabled={!selectedClipId}
            aria-label="Colar bloco imediatamente após o bloco anterior"
            className={`${toolbarIconButton} ${
              selectedClipId
                ? 'text-zinc-200 hover:text-white'
                : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
            }`}
          >
            <Anchor className="w-4 h-4 text-cyan-400" />
          </button>
        </ActionTooltip>

        <ActionTooltip label="Alinhar Bloco com o Marcador de Reprodução">
          <button
            onClick={onSnapToPlayhead}
            disabled={!selectedClipId}
            aria-label="Alinhar início do bloco com o marcador de reprodução"
            className={`${toolbarIconButton} ${
              selectedClipId
                ? 'text-zinc-200 hover:text-white'
                : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
            }`}
          >
            <MoveRight className="w-4 h-4 text-rose-400" />
          </button>
        </ActionTooltip>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        <ActionTooltip label={isSnapEnabled ? "Aderência Magnética Ativa" : "Ativar Aderência Magnética (Snap)"}>
          <button
            onClick={onToggleSnap}
            aria-label="Alternar aderência magnética (Snap)"
            className={`h-8 min-w-8 rounded-md text-zinc-300 transition-all duration-150 hover:bg-zinc-800/80 hover:text-white flex items-center justify-center gap-0.5 p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              isSnapEnabled ? 'text-cyan-400 bg-cyan-500/5' : ''
            }`}
          >
            <Magnet className={`w-4 h-4 ${isSnapEnabled ? 'text-cyan-400' : 'text-zinc-400'}`} />
            {isSnapEnabled && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
          </button>
        </ActionTooltip>
      </div>

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Zoom & View: H Zoom, V Zoom, Grade */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        {/* Horizontal Zoom */}
        <div className="flex items-center gap-1 px-1">
          <span className="text-[11px] font-mono text-zinc-500 font-bold">H</span>
          <ActionTooltip label="Reduzir Zoom Horizontal" shortcut="-">
            <button
              onClick={onZoomOut}
              disabled={pixelsPerSecond <= 8}
              aria-label="Reduzir zoom horizontal"
              className={`${toolbarIconButton} h-7 min-w-7 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </ActionTooltip>
          <ActionTooltip label="Duplo-clique para redefinir zoom para 100%">
            <span
              onDoubleClick={onResetZoom}
              className="text-[11px] font-mono text-zinc-300 w-9 text-center select-none cursor-pointer hover:text-white"
            >
              {Math.round((pixelsPerSecond / 40) * 100)}%
            </span>
          </ActionTooltip>
          <ActionTooltip label="Aumentar Zoom Horizontal" shortcut="+">
            <button
              onClick={onZoomIn}
              disabled={pixelsPerSecond >= 350}
              aria-label="Aumentar zoom horizontal"
              className={`${toolbarIconButton} h-7 min-w-7 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </ActionTooltip>
        </div>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        {/* Vertical Track Height Control */}
        <div className="flex items-center gap-1 rounded-md bg-zinc-900/40 px-1.5 py-1">
          <MoveVertical className="w-3 h-3 text-zinc-400 mx-0.5" />
          <ActionTooltip label="Reduzir Altura das Faixas">
            <button
              onClick={onTrackHeightZoomOut}
              disabled={defaultTrackHeight <= 64}
              aria-label="Reduzir altura das faixas"
              className={`${toolbarIconButton} h-6 min-w-6 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            >
              <ZoomOut className="w-3 h-3" />
            </button>
          </ActionTooltip>
          <ActionTooltip label="Duplo-clique para redefinir altura das faixas">
            <span
              onDoubleClick={onResetTrackHeight}
              className="text-[11px] font-mono text-zinc-300 w-8 text-center select-none cursor-pointer hover:text-white"
            >
              {defaultTrackHeight}
            </span>
          </ActionTooltip>
          <ActionTooltip label="Aumentar Altura das Faixas">
            <button
              onClick={onTrackHeightZoomIn}
              disabled={defaultTrackHeight >= 200}
              aria-label="Aumentar altura das faixas"
              className={`${toolbarIconButton} h-6 min-w-6 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </ActionTooltip>
        </div>
      </div>

      {/* Grid Toggle Button */}
      <ActionTooltip label={isGridVisible ? "Ocultar Grade Visual" : "Mostrar Grade Visual"}>
        <button
          onClick={onToggleGrid}
          aria-label="Alternar exibição da grade"
          className={`h-8 min-w-8 rounded-md p-1.5 transition-all flex-shrink-0 cursor-pointer hover:bg-zinc-800/80 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
            isGridVisible
              ? 'text-indigo-400 bg-indigo-500/10'
              : 'text-zinc-400'
          }`}
        >
          <Layout className="w-4 h-4" />
        </button>
      </ActionTooltip>

      {/* Clipboard indicator */}
      {clipboardClip && (
        <div
          className="flex items-center gap-1.5 px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-indigo-300 text-[11px] font-mono flex-shrink-0 shadow-xs"
          title={`Área de transferência: "${clipboardClip.clip.name}" — Ctrl+V para colar`}
        >
          <Clipboard className="w-3 h-3" />
          <span className="truncate max-w-[80px]">{clipboardClip.clip.name}</span>
        </div>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Criar Grupo */}
      {onCreateGroup && (
        <ActionTooltip label="Criar Grupo de Faixas (Pasta)">
          <button
            onClick={onCreateGroup}
            aria-label="Criar grupo de faixas"
            className={`${toolbarIconButton} text-zinc-300 hover:text-white`}
          >
            <FolderPlus className="w-4 h-4 text-violet-400" />
          </button>
        </ActionTooltip>
      )}

      {/* Nova Faixa */}
      {onAddTrack && (
        <ActionTooltip label="Adicionar Nova Faixa de Áudio">
          <button
            onClick={onAddTrack}
            aria-label="Adicionar nova faixa"
            className={`${toolbarIconButton} text-zinc-300 hover:text-white`}
          >
            <Plus className="w-4 h-4 text-indigo-400" />
          </button>
        </ActionTooltip>
      )}

    </header>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  Volume2,
  Layout,
  Play,
  Pause,
  Square,
  Circle,
  SkipBack,
  SkipForward,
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
  Film,
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';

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
  currentTime?: number;
  isPlaying?: boolean;
  isRecording?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onToggleRecord?: () => void;
  bpm?: number;
  onChangeBpm?: (bpm: number) => void;
  isMetronomeActive?: boolean;
  onToggleMetronome?: () => void;
  isCountInActive?: boolean;
  onToggleCountIn?: () => void;
  countInBeat?: number | null;
  onSeek?: (time: number) => void;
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
  layoutMode = 'standard',
  onChangeLayout,
  // Transport Controls
  currentTime = 0,
  isPlaying = false,
  isRecording = false,
  onPlay,
  onPause,
  onStop,
  onToggleRecord,
  bpm = 120,
  onChangeBpm,
  isMetronomeActive = false,
  onToggleMetronome,
  isCountInActive = false,
  onToggleCountIn,
  countInBeat = null,
  onSeek,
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
  onOpenVideoSync,
  onOpenImportVideo,
  hasVideoTrack = false,
  isVideoMonitorVisible = false,
}: ToolbarProps) => {
  const timeDisplayRef = useRef<HTMLDivElement>(null);

  // Smooth live RAF loop for playhead time display
  useEffect(() => {
    let rafId: number;
    let lastFormatted = '';
    const updateTime = () => {
      const cur = audioEngine.getCurrentTime() || currentTime;
      const mins = Math.floor(cur / 60);
      const secs = Math.floor(cur % 60);
      const ms = Math.floor((cur % 1) * 100);
      const formatted = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
      if (timeDisplayRef.current && formatted !== lastFormatted) {
        timeDisplayRef.current.textContent = formatted;
        lastFormatted = formatted;
      }
      rafId = requestAnimationFrame(updateTime);
    };
    rafId = requestAnimationFrame(updateTime);
    return () => cancelAnimationFrame(rafId);
  }, [currentTime]);

  const formatInitialTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
  };

  const toolbarButtonBase = 'h-7 min-w-7 rounded-md text-zinc-300 transition-all duration-150 hover:bg-zinc-800/80 hover:text-white';
  const toolbarIconButton = `${toolbarButtonBase} flex items-center justify-center p-1.5`;
  const toolbarChipButton = 'h-7 rounded-md px-2 py-1 text-[10px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800/80 hover:text-white';

  return (
    <header
      className="h-11 bg-zinc-950 border-b border-zinc-900 px-2 sm:px-2.5 flex items-center gap-1 sm:gap-1.5 z-30 select-none shadow-sm w-full overflow-x-auto scrollbar-none flex-nowrap"
    >
      {/* Brand: Logo button ONLY */}
      <button
        onClick={onGoHome}
        className="flex items-center group cursor-pointer flex-shrink-0 rounded-md p-1 transition-all hover:bg-zinc-800/80"
        title="Ir para a Página Inicial"
      >
        <div className="w-5.5 h-5.5 rounded-md bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-sm shadow-indigo-500/20 group-hover:scale-105 transition-transform">
          <Volume2 className="w-3 h-3 text-white" />
        </div>
      </button>

      {projectMode === 'vs' && onBackToVS && (
        <button
          onClick={onBackToVS}
          className={`${toolbarChipButton} hidden lg:flex items-center gap-1 flex-shrink-0 cursor-pointer`}
        >
          VS
        </button>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Time display */}
      <div
        ref={timeDisplayRef}
        className="h-7 min-w-[86px] flex items-center justify-center rounded-md bg-zinc-900/60 px-2.5 font-mono text-xs font-bold text-emerald-400 tracking-wider flex-shrink-0 select-none"
      >
        {formatInitialTime(currentTime)}
      </div>

      {/* Play / Stop / Record / Navigation */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        <button
          onClick={() => onSeek?.(0)}
          className={`${toolbarIconButton} text-zinc-400 hover:text-white`}
          title="Voltar ao Início da Timeline (Home)"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onStop}
          className={`${toolbarIconButton} text-zinc-400 hover:text-white`}
          title="Parar (Stop / Esc)"
        >
          <Square className="w-3.5 h-3.5" />
        </button>

        {isPlaying ? (
          <button
            onClick={onPause}
            className="h-7 min-w-7 rounded-md border border-emerald-500/40 bg-emerald-600 text-white shadow-md shadow-emerald-950/40 transition-all hover:bg-emerald-500 cursor-pointer flex items-center justify-center p-1.5"
            title="Pausar"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={onPlay}
            className="h-7 min-w-7 rounded-md border border-emerald-500/40 bg-emerald-600 text-white shadow-md shadow-emerald-950/40 transition-all hover:bg-emerald-500 cursor-pointer flex items-center justify-center p-1.5"
            title="Reproduzir (Play / Espaço)"
          >
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
        )}

        <button
          onClick={onToggleRecord}
          className={`h-7 min-w-7 rounded-md transition-all cursor-pointer flex items-center justify-center p-1.5 ${
            isRecording
              ? 'bg-rose-600 text-white animate-pulse'
              : 'text-zinc-300 hover:text-rose-400 hover:bg-zinc-800/80'
          }`}
          title="Gravar Microfone na Faixa Armada"
        >
          <Circle className={`w-3.5 h-3.5 ${isRecording ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* BPM */}
      <div className="flex items-center gap-1 rounded-md bg-zinc-900/40 px-2 py-1 flex-shrink-0">
        <span className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">BPM</span>
        <input
          type="number"
          min="40"
          max="240"
          value={bpm}
          onChange={(e) => onChangeBpm?.(Number(e.target.value))}
          className="w-8 bg-transparent text-xs font-mono font-bold text-white outline-none text-center"
        />
      </div>

      {/* Metronome */}
      <button
        onClick={onToggleMetronome}
        className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
          isMetronomeActive
            ? 'bg-cyan-500/10 text-cyan-300'
            : 'text-zinc-300'
        }`}
        title="Ligar/Desligar Metrônomo"
      >
        <MetronomeIcon className="w-3.5 h-3.5" />
        {isMetronomeActive && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
      </button>

      {/* Count-in Toggle */}
      {onToggleCountIn && (
        <button
          onClick={onToggleCountIn}
          className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
            countInBeat !== null && countInBeat !== undefined
              ? 'bg-rose-500/10 text-rose-300 animate-pulse'
              : isCountInActive
              ? 'bg-amber-500/10 text-amber-300'
              : 'text-zinc-400'
          }`}
          title={
            countInBeat !== null && countInBeat !== undefined
              ? `Contagem Regressiva Ativa: ${countInBeat}!`
              : isCountInActive
              ? 'Contagem Regressiva Ativa (1 compasso: 4, 3, 2, 1 antes de gravar)'
              : 'Ativar Contagem Regressiva (Count-in de 1 compasso)'
          }
        >
          <Timer className="w-3.5 h-3.5" />
          <span className="text-[10px] font-bold tracking-tight">
            {countInBeat !== null && countInBeat !== undefined ? `${countInBeat}!` : '1234'}
          </span>
          {isCountInActive && countInBeat === null && (
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          )}
        </button>
      )}

      {/* Loop Toggle */}
      {onToggleLoop && (
        <button
          onClick={onToggleLoop}
          className={`${toolbarChipButton} flex items-center gap-1.5 flex-shrink-0 cursor-pointer ${
            isLoopActive
              ? 'bg-violet-500/10 text-violet-300'
              : 'text-zinc-300'
          }`}
          title={isLoopActive ? 'Loop ativo — clique para desativar' : 'Ativar Loop'}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" className="flex-shrink-0">
            <path d="M2 8C2 4.69 4.69 2 8 2c2.07 0 3.9.99 5.07 2.52" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
            <path d="M14 8c0 3.31-2.69 6-6 6-2.07 0-3.9-.99-5.07-2.52" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
            <polyline points="11,1 13.5,3 11,5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <polyline points="5,11 2.5,13 5,15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {isLoopActive && <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />}
        </button>
      )}

      {/* Undo / Redo */}
      {onUndo && onRedo && (
        <div className="flex items-center rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            title="Desfazer (Ctrl+Z)"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            title="Refazer (Ctrl+Y)"
          >
            <Redo2 className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Cortar & Excluir — apenas ícones compactos */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        <button
          onClick={onSplitClip}
          disabled={!selectedClipId}
          className={`${toolbarIconButton} ${
            selectedClipId
              ? 'text-zinc-100 hover:text-white'
              : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
          }`}
          title="Dividir Bloco Selecionado na Posição do Marcador (Split / S)"
        >
          <Scissors className="w-3.5 h-3.5 text-cyan-400" />
        </button>

        <button
          onClick={onDeleteClip}
          disabled={!selectedClipId}
          className={`${toolbarIconButton} ${
            selectedClipId
              ? 'text-rose-400 hover:text-rose-300'
              : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
          }`}
          title="Excluir Bloco Selecionado (Del)"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Alignment & Anchors: Colar Anterior, No Marcador, Snap — apenas ícones compactos */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        <button
          onClick={onSnapToPreviousClip}
          disabled={!selectedClipId}
          className={`${toolbarIconButton} ${
            selectedClipId
              ? 'text-zinc-200 hover:text-white'
              : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
          }`}
          title="Colar bloco selecionado imediatamente após o bloco anterior (Âncora)"
        >
          <Anchor className="w-3.5 h-3.5 text-cyan-400" />
        </button>

        <button
          onClick={onSnapToPlayhead}
          disabled={!selectedClipId}
          className={`${toolbarIconButton} ${
            selectedClipId
              ? 'text-zinc-200 hover:text-white'
              : 'text-zinc-500/50 cursor-not-allowed border-zinc-800/60'
          }`}
          title="Alinhar início do bloco selecionado com o marcador"
        >
          <MoveRight className="w-3.5 h-3.5 text-rose-400" />
        </button>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        <button
          onClick={onToggleSnap}
          className={`h-7 min-w-7 rounded-md text-zinc-300 transition-all duration-150 hover:bg-zinc-800/80 hover:text-white flex items-center justify-center gap-0.5 p-1.5 ${
            isSnapEnabled ? 'text-cyan-400 bg-cyan-500/5' : ''
          }`}
          title={isSnapEnabled ? 'Âncoras magnéticas Ativas (Clique para desativar)' : 'Âncoras desativadas'}
        >
          <Magnet className={`w-3.5 h-3.5 ${isSnapEnabled ? 'text-cyan-400' : 'text-zinc-400'}`} />
          {isSnapEnabled && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
        </button>
      </div>

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Zoom & View: H Zoom, V Zoom, Grade */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 p-0.5 flex-shrink-0">
        {/* Horizontal Zoom */}
        <div className="flex items-center gap-1 px-1">
          <span className="text-[10px] font-mono text-zinc-500 font-bold">H</span>
          <button
            onClick={onZoomOut}
            disabled={pixelsPerSecond <= 8}
            className={`${toolbarIconButton} h-6 min-w-6 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            title="Reduzir Zoom Horizontal"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <span
            onDoubleClick={onResetZoom}
            className="text-[10px] font-mono text-zinc-300 w-8 text-center select-none cursor-pointer hover:text-white"
            title="Duplo clique para 100%"
          >
            {Math.round((pixelsPerSecond / 40) * 100)}%
          </span>
          <button
            onClick={onZoomIn}
            disabled={pixelsPerSecond >= 350}
            className={`${toolbarIconButton} h-6 min-w-6 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            title="Aumentar Zoom Horizontal (ou Ctrl+Scroll / Scroll na régua)"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
        </div>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        {/* Vertical Track Height Control */}
        <div className="flex items-center gap-0.5 rounded-md bg-zinc-900/40 px-1 py-0.5" title="Ajustar Altura das Faixas na Grade">
          <MoveVertical className="w-2.5 h-2.5 text-zinc-400 mx-0.5" />
          <button
            onClick={onTrackHeightZoomOut}
            disabled={defaultTrackHeight <= 64}
            className={`${toolbarIconButton} h-5 min-w-5 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            title="Reduzir Altura das Faixas (V-)"
          >
            <ZoomOut className="w-2.5 h-2.5" />
          </button>
          <span
            onDoubleClick={onResetTrackHeight}
            className="text-[10px] font-mono text-zinc-300 w-7 text-center select-none cursor-pointer hover:text-white"
            title="Duplo clique para redefinir para 96px"
          >
            {defaultTrackHeight}
          </span>
          <button
            onClick={onTrackHeightZoomIn}
            disabled={defaultTrackHeight >= 200}
            className={`${toolbarIconButton} h-5 min-w-5 text-zinc-400 disabled:opacity-25 disabled:cursor-not-allowed`}
            title="Aumentar Altura das Faixas (V+)"
          >
            <ZoomIn className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>

      {/* Grid Toggle Button */}
      <button
        onClick={onToggleGrid}
        className={`h-7 min-w-7 rounded-md p-1.5 transition-all flex-shrink-0 cursor-pointer hover:bg-zinc-800/80 ${
          isGridVisible
            ? 'text-indigo-400 bg-indigo-500/10'
            : 'text-zinc-400'
        }`}
        title="Mostrar / Ocultar Grade de Compassos (o snapping magnético continua ativo)"
      >
        <Layout className="w-3 h-3" />
      </button>

      {/* Clipboard indicator */}
      {clipboardClip && (
        <div
          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-indigo-300 text-[10px] font-mono flex-shrink-0 shadow-xs"
          title={`Área de transferência: "${clipboardClip.clip.name}" — Ctrl+V para colar`}
        >
          <Clipboard className="w-2.5 h-2.5" />
          <span className="truncate max-w-[60px]">{clipboardClip.clip.name}</span>
        </div>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Criar Grupo */}
      {onCreateGroup && (
        <button
          onClick={onCreateGroup}
          className={`${toolbarIconButton} text-zinc-300 hover:text-white`}
          title="Criar Grupo de Faixas (agrupa faixas selecionadas ou cria pasta)"
        >
          <FolderPlus className="w-3.5 h-3.5 text-violet-400" />
        </button>
      )}

      {/* Nova Faixa */}
      {onAddTrack && (
        <button
          onClick={onAddTrack}
          className={`${toolbarIconButton} text-zinc-300 hover:text-white`}
          title="Adicionar Nova Faixa"
        >
          <Plus className="w-3.5 h-3.5 text-indigo-400" />
        </button>
      )}

    </header>
  );
};

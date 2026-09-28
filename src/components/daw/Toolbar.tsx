import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import {
  Volume2,
  Sparkles,
  Download,
  Save,
  Sliders,
  User,
  Piano,
  Menu,
  ChevronDown,
  Home,
  Cpu,
  Layers,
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
  Keyboard,
  Timer,
  Film,
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';

/** Workspace layout modes for the main DAW window */
export type LayoutMode = 'standard' | 'split-wings' | 'vertical-console';

export interface ToolbarProps {
  projectName?: string;
  midiDeviceCount?: number;
  onOpenAIMaster?: () => void;
  onOpenExport?: () => void;
  onSaveProject?: () => void;
  onOpenMedusaRouter?: () => void;
  projectMode?: 'vs' | 'recording';
  onBackToVS?: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
  onGoHome?: () => void;
  onOpenCompanionScanner?: () => void;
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
  showShortcuts?: boolean;
  onToggleShortcuts?: () => void;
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
  midiDeviceCount = 0,
  onOpenAIMaster,
  onOpenExport,
  onSaveProject,
  onOpenMedusaRouter,
  projectMode,
  onBackToVS,
  onOpenSettings,
  onOpenProfile,
  onGoHome,
  onOpenCompanionScanner,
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
  defaultTrackHeight = 116,
  onTrackHeightZoomIn,
  onTrackHeightZoomOut,
  onResetTrackHeight,
  isGridVisible = true,
  onToggleGrid,
  // Track Management
  clipboardClip = null,
  onCreateGroup,
  onAddTrack,
  showShortcuts = false,
  onToggleShortcuts,
  onOpenVideoSync,
  onOpenImportVideo,
  hasVideoTrack = false,
  isVideoMonitorVisible = false,
}: ToolbarProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const timeDisplayRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMenuOpen]);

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

  return (
    <header
      className="h-11 bg-zinc-950 border-b border-zinc-900 px-2 sm:px-2.5 flex items-center gap-1 sm:gap-1.5 z-30 select-none shadow-sm w-full overflow-x-auto scrollbar-none flex-nowrap"
    >
      {/* Brand: Logo button ONLY */}
      <button
        onClick={onGoHome}
        className="flex items-center group cursor-pointer flex-shrink-0"
        title="Ir para a Página Inicial"
      >
        <div className="w-6.5 h-6.5 rounded-lg bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-md shadow-indigo-500/20 group-hover:scale-105 transition-transform">
          <Volume2 className="w-3.5 h-3.5 text-white" />
        </div>
      </button>

      {projectMode === 'vs' && onBackToVS && (
        <button
          onClick={onBackToVS}
          className="text-[10px] font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 px-1.5 py-0.5 rounded border border-zinc-800 hover:border-zinc-700 transition-colors flex-shrink-0 hidden lg:flex items-center gap-1 cursor-pointer"
        >
          VS
        </button>
      )}

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Time display */}
      <div
        ref={timeDisplayRef}
        className="bg-zinc-900 border border-zinc-800 rounded-md px-2.5 py-1 font-mono text-xs font-bold text-emerald-400 tracking-wider shadow-inner flex-shrink-0 select-none"
      >
        {formatInitialTime(currentTime)}
      </div>

      {/* Play / Stop / Record / Navigation */}
      <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-md p-0.5 shadow-xs gap-0.5 flex-shrink-0">
        <button
          onClick={() => onSeek?.(0)}
          className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          title="Voltar ao Início da Timeline (Home)"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onStop}
          className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          title="Parar (Stop / Esc)"
        >
          <Square className="w-3.5 h-3.5" />
        </button>

        {isPlaying ? (
          <button
            onClick={onPause}
            className="p-1.5 rounded bg-emerald-700 text-white shadow-md hover:bg-emerald-600 transition-all cursor-pointer"
            title="Pausar"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={onPlay}
            className="p-1.5 rounded bg-emerald-600 text-white shadow-md hover:bg-emerald-500 transition-all shadow-emerald-950/40 cursor-pointer"
            title="Reproduzir (Play / Espaço)"
          >
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
        )}

        <button
          onClick={onToggleRecord}
          className={`p-1.5 rounded transition-all cursor-pointer ${
            isRecording
              ? 'bg-rose-600 text-white animate-pulse shadow-lg shadow-rose-600/30'
              : 'text-zinc-300 hover:text-rose-400 hover:bg-zinc-800'
          }`}
          title="Gravar Microfone na Faixa Armada"
        >
          <Circle className={`w-3.5 h-3.5 ${isRecording ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* BPM */}
      <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-md px-2 py-1 gap-1 flex-shrink-0">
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
        className={`px-2 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer bg-zinc-900 hover:bg-zinc-800 ${
          isMetronomeActive
            ? 'text-cyan-400 border-cyan-500/50 shadow-xs'
            : 'text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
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
          className={`px-2 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer bg-zinc-900 hover:bg-zinc-800 ${
            countInBeat !== null && countInBeat !== undefined
              ? 'text-rose-400 border-rose-500 bg-rose-950/40 animate-pulse ring-1 ring-rose-500 shadow-md shadow-rose-950/50'
              : isCountInActive
              ? 'text-amber-400 border-amber-500/50 shadow-xs'
              : 'text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-white'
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
          className={`px-2 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer bg-zinc-900 hover:bg-zinc-800 ${
            isLoopActive
              ? 'text-violet-400 border-violet-500/50 shadow-xs'
              : 'text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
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
        <div className="flex items-center bg-zinc-900 rounded p-0.5 border border-zinc-800 shadow-xs flex-shrink-0">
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

      {/* Cortar & Excluir */}
      <div className="flex items-center bg-zinc-900 rounded p-0.5 border border-zinc-800 shadow-xs flex-shrink-0">
        <button
          onClick={onSplitClip}
          disabled={!selectedClipId}
          className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
            selectedClipId
              ? 'text-zinc-100 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-500/50 cursor-not-allowed'
          }`}
          title="Dividir Bloco Selecionado na Posição do Marcador (Split)"
        >
          <Scissors className="w-3 h-3 text-cyan-400" />
          <span className="hidden md:inline">Cortar</span>
        </button>

        <button
          onClick={onDeleteClip}
          disabled={!selectedClipId}
          className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
            selectedClipId
              ? 'text-rose-400 hover:text-rose-300 hover:bg-zinc-800'
              : 'text-zinc-500/50 cursor-not-allowed'
          }`}
          title="Excluir Bloco Selecionado (Del)"
        >
          <Trash2 className="w-3 h-3" />
          <span className="hidden md:inline">Excluir</span>
        </button>
      </div>

      {/* Alignment & Anchors: Colar Anterior, No Marcador, Snap */}
      <div className="flex items-center bg-zinc-900 rounded p-0.5 border border-zinc-800 shadow-xs flex-shrink-0">
        <button
          onClick={onSnapToPreviousClip}
          disabled={!selectedClipId}
          className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
            selectedClipId
              ? 'text-zinc-200 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-500/50 cursor-not-allowed'
          }`}
          title="Colar bloco selecionado imediatamente após o bloco anterior (Âncora)"
        >
          <Anchor className="w-3 h-3 text-cyan-400" />
          <span className="hidden lg:inline">Colar</span>
        </button>

        <button
          onClick={onSnapToPlayhead}
          disabled={!selectedClipId}
          className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
            selectedClipId
              ? 'text-zinc-200 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-500/50 cursor-not-allowed'
          }`}
          title="Alinhar início do bloco selecionado com o marcador"
        >
          <MoveRight className="w-3 h-3 text-rose-400" />
          <span className="hidden lg:inline">Marcador</span>
        </button>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        <button
          onClick={onToggleSnap}
          className={`px-1.5 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer hover:bg-zinc-800 ${
            isSnapEnabled
              ? 'text-cyan-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
          title={isSnapEnabled ? 'Âncoras magnéticas Ativas (Clique para desativar)' : 'Âncoras desativadas'}
        >
          <Magnet className={`w-3 h-3 ${isSnapEnabled ? 'text-cyan-400' : 'text-zinc-400'}`} />
          <span className="hidden sm:inline">Snap</span>
          {isSnapEnabled && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />}
        </button>
      </div>

      {/* Divider */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0" />

      {/* Zoom & View: H Zoom, V Zoom, Grade */}
      <div className="flex items-center bg-zinc-900 rounded p-0.5 border border-zinc-800 shadow-xs flex-shrink-0">
        {/* Horizontal Zoom */}
        <div className="flex items-center px-1">
          <span className="text-[10px] font-mono text-zinc-500 font-bold mr-1">H</span>
          <button
            onClick={onZoomOut}
            disabled={pixelsPerSecond <= 8}
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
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
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
            title="Aumentar Zoom Horizontal (ou Ctrl+Scroll / Scroll na régua)"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
        </div>

        <div className="h-3 w-px bg-zinc-800 mx-0.5" />

        {/* Vertical Track Height Control */}
        <div className="flex items-center gap-0.5 px-1 py-0.5 bg-zinc-950 border border-zinc-800 rounded shadow-inner" title="Ajustar Altura das Faixas na Grade">
          <MoveVertical className="w-2.5 h-2.5 text-zinc-400 mx-0.5" />
          <button
            onClick={onTrackHeightZoomOut}
            disabled={defaultTrackHeight <= 64}
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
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
            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
            title="Aumentar Altura das Faixas (V+)"
          >
            <ZoomIn className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>

      {/* Grid Toggle Button */}
      <button
        onClick={onToggleGrid}
        className={`p-1 rounded border transition-all flex-shrink-0 cursor-pointer bg-zinc-900 hover:bg-zinc-800 ${
          isGridVisible
            ? 'text-indigo-400 border-indigo-500/40 shadow-xs'
            : 'text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-zinc-200'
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
          className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-700 rounded text-[11px] font-medium flex items-center gap-1 shadow-xs transition-colors flex-shrink-0 cursor-pointer"
          title="Criar Grupo de Faixas (agrupa faixas selecionadas ou cria pasta)"
        >
          <FolderPlus className="w-3 h-3 text-violet-400" />
          <span className="hidden xl:inline">Criar Grupo</span>
        </button>
      )}

      {/* Nova Faixa */}
      {onAddTrack && (
        <button
          onClick={onAddTrack}
          className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded text-[11px] font-medium flex items-center gap-1 border border-zinc-800 hover:border-zinc-700 shadow-xs transition-colors cursor-pointer flex-shrink-0"
          title="Adicionar Nova Faixa"
        >
          <Plus className="w-3 h-3 text-indigo-400" />
          <span className="hidden sm:inline">Nova Faixa</span>
        </button>
      )}

      {/* Divider with auto margin to push actions cleanly right if space permits */}
      <div className="h-4 w-px bg-zinc-800 mx-0.5 flex-shrink-0 ml-auto" />

      {/* Quick Save */}
      <button
        onClick={onSaveProject}
        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-700 transition-all flex items-center gap-1 text-[11px] font-medium cursor-pointer flex-shrink-0 shadow-xs"
        title="Salvar Projeto (Ctrl+S)"
      >
        <Save className="w-3 h-3 text-indigo-400" />
        <span className="hidden sm:inline">Salvar</span>
      </button>

      {/* Medusa Routing Matrix */}
      <button
        onClick={onOpenMedusaRouter}
        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-700 transition-all flex items-center gap-1 text-[11px] font-medium flex-shrink-0 shadow-xs cursor-pointer"
        title="Abrir Matriz de Roteamento (Medusa)"
      >
        <Layers className="w-3 h-3 text-indigo-400" />
        <span className="hidden md:inline">Medusa</span>
      </button>

      {/* Keyboard Shortcuts Button */}
      {onToggleShortcuts && (
        <button
          onClick={onToggleShortcuts}
          className={`p-1 rounded border text-[11px] transition-colors cursor-pointer flex-shrink-0 bg-zinc-900 hover:bg-zinc-800 ${
            showShortcuts
              ? 'text-indigo-400 border-indigo-500/50 shadow-xs'
              : 'text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-white'
          }`}
          title="Atalhos de teclado (?)"
        >
          <Keyboard className="w-3 h-3" />
        </button>
      )}

      {/* Minimalist Dropdown Menu Toggle */}
      <div className="relative flex-shrink-0" ref={menuRef}>
        <button
          ref={menuBtnRef}
          onClick={() => {
            if (!isMenuOpen && menuBtnRef.current) {
              const rect = menuBtnRef.current.getBoundingClientRect();
              setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
            }
            setIsMenuOpen(prev => !prev);
          }}
          className={`px-2 py-0.5 rounded border text-[11px] font-medium flex items-center gap-1.5 transition-all cursor-pointer bg-zinc-900 hover:bg-zinc-800 border-zinc-800 hover:border-zinc-700 ${
            isMenuOpen
              ? 'text-white border-zinc-700 shadow-sm'
              : 'text-zinc-300 hover:text-white'
          }`}
          title="Menu de Ferramentas e Configurações"
        >
          <Menu className="w-3 h-3 text-zinc-400" />
          <span>Menu</span>
          {midiDeviceCount > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] border border-emerald-400" />
          )}
          <ChevronDown className={`w-2.5 h-2.5 text-zinc-400 transition-transform duration-150 ${isMenuOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Minimalist Dropdown — rendered via portal to escape overflow:hidden */}
      {isMenuOpen && menuPos && ReactDOM.createPortal(
        <div
          style={{ position: 'fixed', top: menuPos.top, right: menuPos.right, zIndex: 9999 }}
          className="w-56 rounded-xl bg-zinc-950/95 backdrop-blur-md border border-zinc-800 shadow-2xl p-1 flex flex-col gap-0.5"
          onMouseDown={e => e.stopPropagation()}
        >
          {/* Matriz Medusa */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenMedusaRouter?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
          >
            <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-xs">
              <Layers className="w-3 h-3" />
            </div>
            <div className="flex flex-col">
              <span className="font-medium text-zinc-200">Matriz de Roteamento</span>
              <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Medusa / Patchbay DSP</span>
            </div>
          </button>

          {/* IA Smart Mix */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenAIMaster?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
          >
            <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-xs">
              <Sparkles className="w-3 h-3" />
            </div>
            <div className="flex flex-col">
              <span className="font-medium text-zinc-200">IA Smart Mix</span>
              <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Masterização Inteligente</span>
            </div>
          </button>

          {/* VST Scanner & Companion Host */}
          {onOpenCompanionScanner && (
            <button
              onClick={() => {
                setIsMenuOpen(false);
                onOpenCompanionScanner();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors group text-left cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                <Cpu className="w-3 h-3" />
              </div>
              <div className="flex flex-col">
                <span className="font-medium text-zinc-200">Scanner VST & Host</span>
                <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Importar DLLs e SoundFonts</span>
              </div>
            </button>
          )}

          {/* Export */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenExport?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-indigo-400 shrink-0 ml-1" />
            <div className="flex flex-col ml-0.5">
              <span className="font-medium text-zinc-200">Exportar Áudio</span>
              <span className="text-[9px] text-zinc-500 font-mono mt-0.5">Renderizar WAV / MP3</span>
            </div>
          </button>

          <div className="h-px bg-zinc-800 my-0.5" />

          {/* MIDI Status & Settings */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenSettings?.();
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Piano className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />
              <span className="text-zinc-200">Controlador MIDI</span>
            </div>
            <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
              midiDeviceCount > 0
                ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60'
                : 'bg-zinc-900 text-zinc-500'
            }`}>
              {midiDeviceCount > 0 ? `${midiDeviceCount} ON` : 'OFF'}
            </span>
          </button>

          {/* Settings */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenSettings?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-cyan-400 shrink-0 ml-1" />
            <span className="text-zinc-200 ml-0.5">Configurações & Temas</span>
          </button>

          {/* Profile */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onOpenProfile?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200 transition-colors text-left cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-amber-400 shrink-0 ml-1" />
            <span className="text-zinc-200 ml-0.5">Meu Perfil</span>
          </button>

          <div className="h-px bg-zinc-800 my-0.5" />

          {/* Home Navigation */}
          <button
            onClick={() => {
              setIsMenuOpen(false);
              onGoHome?.();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-900/60 hover:text-rose-400 transition-colors text-left cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 shrink-0 ml-1" />
            <span className="ml-0.5">Sair para o Início</span>
          </button>
        </div>,
        document.body
      )}
    </header>
  );
};

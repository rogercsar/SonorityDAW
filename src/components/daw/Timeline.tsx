import React, { useRef, useState, useEffect, useCallback } from 'react';
import { AudioTrack, AudioClip, TrackGroup, TimelineMarker, VideoTrackData } from '../../types/daw';
import { TrackHeader } from './TrackHeader';
import { WaveformViewer } from './WaveformViewer';
import { LiveRecordingClip } from './LiveRecordingClip';
import { AudioClipControls } from './AudioClipControls';
import { 
  Plus, 
  Scissors, 
  Trash2, 
  Upload, 
  ZoomIn, 
  ZoomOut, 
  Magnet, 
  Anchor,
  Undo2,
  Redo2,
  Save,
  MoveRight,
  MoveVertical,
  Play,
  Pause,
  Square,
  Timer,
  Circle,
  Keyboard,
  Copy,
  Clipboard,
  SkipBack,
  SkipForward,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Pencil,
  Palette,
  Check,
  X,
  Layers,
  Bookmark,
  Layout,
  Film
} from 'lucide-react';
import { audioEngine } from '../../services/audioEngine';
import { videoSyncEngine } from '../../services/videoSyncEngine';
import { uploadAudioToStorage } from '../../services/projectService';
import { useDialog } from '../../context/DialogContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { TrackContextMenu, ContextMenuPosition } from './TrackContextMenu';
import { AddTrackModal } from './AddTrackModal';
import { Toolbar, LayoutMode } from './Toolbar';
import { VideoSyncMonitor } from './VideoSyncMonitor';
import { ImportVideoModal } from './ImportVideoModal';
import { VideoTrackHeader, VideoTimelineLane } from './VideoTrackLane';

export interface GroupInfo {
  id: string;
  name: string;
  color: string;
  trackIds: string[];
}

export type TimelineVisualItem =
  | { type: 'group-header'; group: GroupInfo; isCollapsed: boolean }
  | { type: 'track'; track: AudioTrack; group?: GroupInfo; isInGroup: boolean };

interface TimelineProps {
  tracks: AudioTrack[];
  markers?: TimelineMarker[];
  onUpdateMarkers?: (markers: TimelineMarker[]) => void;
  currentTime: number;
  bpm: number;
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (updated: AudioTrack) => void;
  onUpdateTracks?: (updatedTracks: AudioTrack[]) => void;
  onDeleteTrack: (trackId: string) => void;
  onDeleteTracks?: (trackIds: string[]) => void;
  onDuplicateTrack: (track: AudioTrack) => void;
  onAddTrackWithPreset: (config: {
    name: string;
    type: 'audio' | 'midi' | 'drums' | 'bass';
    color: string;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
  }) => void;
  trackGroups?: TrackGroup[];
  onUpdateTrackGroups?: (groups: TrackGroup[]) => void;
  onReorderTracks: (reorderedIds: string[]) => void;
  onSeek: (time: number) => void;
  onOpenPlugins: (track: AudioTrack) => void;
  onOpenVI?: (track: AudioTrack) => void;
  onToggleShortcuts?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onCommitHistory?: () => void;
  // Transport controls (unified toolbar)
  isPlaying?: boolean;
  isRecording?: boolean;
  recordingStartTime?: number | null;
  isMetronomeActive?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onToggleRecord?: () => void;
  onChangeBpm?: (bpm: number) => void;
  onToggleMetronome?: () => void;
  isCountInActive?: boolean;
  onToggleCountIn?: () => void;
  countInBeat?: number | null;
  /** Grid visibility toggle — shows/hides bar & beat lines without disabling magnetic snapping */
  isGridVisible?: boolean;
  onToggleGrid?: () => void;
  leftPanel?: React.ReactNode;
  rightPanel?: React.ReactNode;

  // ── Unified Studio Top Bar Props ──
  projectName?: string;
  midiDeviceCount?: number;
  projectMode?: 'vs' | 'recording';
  onBackToVS?: () => void;
  onOpenAIMaster?: () => void;
  onOpenExport?: () => void;
  onOpenMedusaRouter?: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
  onGoHome?: () => void;
  onOpenCompanionScanner?: () => void;
  layoutMode?: LayoutMode;
  onChangeLayout?: (mode: LayoutMode) => void;
  // ── Video Sync Props ──
  videoTrack?: VideoTrackData;
  onUpdateVideoTrack?: (updated: VideoTrackData | undefined) => void;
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
    {/* Base plate */}
    <path d="M4 21h16" />
    {/* Body pyramid */}
    <path d="M6.5 21L10.2 4.4a1.2 1.2 0 0 1 1.16-.9h1.28a1.2 1.2 0 0 1 1.16.9L17.5 21" />
    {/* Tempo scale bar */}
    <path d="M8.5 13.5h7" />
    {/* Swinging pendulum arm */}
    <path d="M12 18l4.5-9" />
    {/* Sliding weight */}
    <circle cx="15.2" cy="11.4" r="1.5" fill="currentColor" />
  </svg>
);


export const Timeline: React.FC<TimelineProps> = ({
  tracks,
  markers: propMarkers = [],
  onUpdateMarkers,
  currentTime,
  bpm,
  selectedTrackId,
  onSelectTrack,
  onUpdateTrack,
  onUpdateTracks,
  onDeleteTrack,
  onDeleteTracks,
  onDuplicateTrack,
  onAddTrackWithPreset,
  trackGroups = [],
  onUpdateTrackGroups,
  onReorderTracks,
  onSeek,
  onOpenPlugins,
  onOpenVI,
  onToggleShortcuts,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onCommitHistory,
  isPlaying = false,
  isRecording = false,
  recordingStartTime = null,
  isMetronomeActive = false,
  onPlay,
  onPause,
  onStop,
  onToggleRecord,
  onChangeBpm,
  onToggleMetronome,
  isCountInActive = false,
  onToggleCountIn,
  countInBeat = null,
  isGridVisible = true,
  onToggleGrid,
  leftPanel,
  rightPanel,
  // Studio Top Bar Props
  projectName,
  midiDeviceCount = 0,
  projectMode,
  onBackToVS,
  onOpenAIMaster,
  onOpenExport,
  onOpenMedusaRouter,
  onOpenSettings,
  onOpenProfile,
  onGoHome,
  onOpenCompanionScanner,
  layoutMode = 'standard',
  onChangeLayout,
  videoTrack,
  onUpdateVideoTrack,
}) => {
  const { showAlert, showConfirm, showPrompt } = useDialog();

  // ─── Video Sync Import Modal State ─────────────────────────────────────────
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);

  // ─── Timeline Section Markers State ──────────────────────────────────────────
  const [internalMarkers, setInternalMarkers] = useState<TimelineMarker[]>(propMarkers);
  useEffect(() => {
    if (propMarkers && propMarkers.length > 0) {
      setInternalMarkers(propMarkers);
    }
  }, [propMarkers]);

  const activeMarkers = propMarkers && propMarkers.length > 0 ? propMarkers : internalMarkers;

  const updateMarkersList = useCallback((newMarkers: TimelineMarker[]) => {
    setInternalMarkers(newMarkers);
    onUpdateMarkers?.(newMarkers);
  }, [onUpdateMarkers]);

  const handleMarkerTrackDoubleClick = (_e: React.MouseEvent<HTMLDivElement>) => {
    // Double-click on the sticky marker lane is unreliable due to ruler mousedown capturing.
    // Use the '+' button in the marker header or the track context menu instead.
  };

  /** Add a marker at the current playhead position — called from the left-panel '+' button */
  const handleAddMarkerAtPlayhead = () => {
    const count = activeMarkers.length + 1;
    const defaultSection =
      count === 1 ? 'Intro' :
      count === 2 ? 'Verso' :
      count === 3 ? 'Refrão' :
      count === 4 ? 'Ponte' :
      count === 5 ? 'Solo' : `Seção ${count}`;

    showPrompt(
      'Adicionar Marcador de Seção',
      `Defina o nome da seção na posição ${currentTime.toFixed(1)}s:`,
      defaultSection,
      (name) => {
        if (name && name.trim()) {
          const newMarker: TimelineMarker = {
            id: `marker-${Date.now()}`,
            name: name.trim(),
            time: currentTime,
          };
          const updated = [...activeMarkers, newMarker].sort((a, b) => a.time - b.time);
          updateMarkersList(updated);
        }
      }
    );
  };

  /** Add a marker at a specific time — called from track context menu */
  const handleAddMarkerAtTime = (atTime: number) => {
    const count = activeMarkers.length + 1;
    const defaultSection =
      count === 1 ? 'Intro' :
      count === 2 ? 'Verso' :
      count === 3 ? 'Refrão' :
      count === 4 ? 'Ponte' :
      count === 5 ? 'Solo' : `Seção ${count}`;

    showPrompt(
      'Adicionar Marcador de Seção',
      `Defina o nome da seção na posição ${atTime.toFixed(1)}s:`,
      defaultSection,
      (name) => {
        if (name && name.trim()) {
          const newMarker: TimelineMarker = {
            id: `marker-${Date.now()}`,
            name: name.trim(),
            time: atTime,
          };
          const updated = [...activeMarkers, newMarker].sort((a, b) => a.time - b.time);
          updateMarkersList(updated);
        }
      }
    );
  };

  const handleRemoveMarker = (markerId: string) => {
    const updated = activeMarkers.filter((m) => m.id !== markerId);
    updateMarkersList(updated);
  };

  const handleMarkerClick = (marker: TimelineMarker) => {
    onSeek(marker.time);
    audioEngine.onSeek?.(marker.time);
  };

  // ─── Take Lanes State & Promotion ─────────────────────────────────────────────
  const [expandedTakeTrackIds, setExpandedTakeTrackIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    tracks.forEach((t) => {
      if (t.takes && t.takes.length > 0) initial.add(t.id);
    });
    return initial;
  });

  const toggleTakeLanes = useCallback((trackId: string) => {
    setExpandedTakeTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  }, []);

  const handlePromoteTakeClip = useCallback((trackId: string, takeIdx: number, takeClip: AudioClip) => {
    const track = tracks.find((t) => t.id === trackId);
    if (!track) return;

    onCommitHistory?.();

    const clipStart = takeClip.startTime;
    const clipEnd = takeClip.startTime + takeClip.duration;

    const overlappingMainClips = track.clips.filter((c) => {
      const cEnd = c.startTime + c.duration;
      return c.startTime < clipEnd && cEnd > clipStart;
    });

    const currentTakes = track.takes ? [...track.takes] : [];
    if (currentTakes[takeIdx]) {
      const remainingTakeClips = currentTakes[takeIdx].filter((c) => c.id !== takeClip.id);
      if (overlappingMainClips.length > 0) {
        currentTakes[takeIdx] = [...remainingTakeClips, ...overlappingMainClips].sort((a, b) => a.startTime - b.startTime);
      } else {
        currentTakes[takeIdx] = remainingTakeClips;
      }
    }

    const nonOverlappingMainClips = track.clips.filter((c) => !overlappingMainClips.includes(c));
    const newMainClips = [...nonOverlappingMainClips, takeClip].sort((a, b) => a.startTime - b.startTime);

    onUpdateTrack({
      ...track,
      clips: newMainClips,
      takes: currentTakes,
    });

    showAlert(
      'Take Promovido',
      `O clipe "${takeClip.name}" foi promovido com sucesso para a linha principal da faixa!`,
      'success'
    );
  }, [tracks, onCommitHistory, onUpdateTrack, showAlert]);

  // Transport time formatter
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
  };
  // Zoom & Height State
  const [pixelsPerSecond, setPixelsPerSecond] = useState(40); // Zoom factor (8–350)
  const [defaultTrackHeight, setDefaultTrackHeight] = useState(84); // Altura vertical padrão da faixa (68–180px)
  const [trackHeights, setTrackHeights] = useState<Record<string, number>>({}); // Alturas individuais por faixa
  const [trackHeaderWidth, setTrackHeaderWidth] = useState(290); // Largura da coluna de faixas (180–480px)

  // Metronome Mute & Solo state
  const [isMetronomeMuted, setIsMetronomeMuted] = useState(audioEngine.getIsMetronomeMuted());
  const [isMetronomeSoloed, setIsMetronomeSoloed] = useState(audioEngine.getIsMetronomeSoloed());

  const getTrackHeight = useCallback((trackId: string) => {
    return trackHeights[trackId] ?? defaultTrackHeight;
  }, [trackHeights, defaultTrackHeight]);

  // Track Groups state & visual ordering
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroupCollapse = useCallback((groupId: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }, []);

  const visualItems = React.useMemo<TimelineVisualItem[]>(() => {
    const items: TimelineVisualItem[] = [];
    const processedGroupIds = new Set<string>();

    // 1. Process groups from trackGroups if defined
    if (trackGroups && trackGroups.length > 0) {
      for (const g of trackGroups) {
        if (!processedGroupIds.has(g.id)) {
          processedGroupIds.add(g.id);
          const groupTracks = tracks.filter((t) => t.groupId === g.id);
          const groupInfo: GroupInfo = {
            id: g.id,
            name: g.name,
            color: g.color || '#8b5cf6',
            trackIds: groupTracks.map((t) => t.id),
          };
          const isCollapsed = Boolean(collapsedGroups[g.id]);
          items.push({ type: 'group-header', group: groupInfo, isCollapsed });
          if (!isCollapsed) {
            for (const gt of groupTracks) {
              items.push({ type: 'track', track: gt, group: groupInfo, isInGroup: true });
            }
          }
        }
      }
    }

    // 2. Process tracks and any remaining groups
    for (const track of tracks) {
      if (!track.groupId) {
        items.push({ type: 'track', track, isInGroup: false });
      } else if (!processedGroupIds.has(track.groupId)) {
        processedGroupIds.add(track.groupId);
        const groupTracks = tracks.filter((t) => t.groupId === track.groupId);
        const groupInfo: GroupInfo = {
          id: track.groupId,
          name: track.groupName || 'Grupo',
          color: track.groupColor || '#8b5cf6',
          trackIds: groupTracks.map((t) => t.id),
        };
        const isCollapsed = Boolean(collapsedGroups[track.groupId]);
        items.push({ type: 'group-header', group: groupInfo, isCollapsed });
        if (!isCollapsed) {
          for (const gt of groupTracks) {
            items.push({ type: 'track', track: gt, group: groupInfo, isInGroup: true });
          }
        }
      }
    }
    return items;
  }, [tracks, trackGroups, collapsedGroups]);

  const existingGroups = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string }>();
    if (trackGroups) {
      trackGroups.forEach((g) => {
        map.set(g.id, { id: g.id, name: g.name, color: g.color || '#8b5cf6' });
      });
    }
    tracks.forEach((t) => {
      if (t.groupId) {
        if (!map.has(t.groupId)) {
          map.set(t.groupId, {
            id: t.groupId,
            name: t.groupName || 'Grupo',
            color: t.groupColor || '#8b5cf6',
          });
        }
      }
    });
    return Array.from(map.values());
  }, [tracks, trackGroups]);

  // Snapping & Anchors State
  const [isSnapEnabled, setIsSnapEnabled] = useState(true);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapLabel, setSnapLabel] = useState<string | null>(null);

  // Loop region state
  const [isLoopActive, setIsLoopActive] = useState(false);
  const [loopStart, setLoopStart] = useState(0);
  const [loopEnd, setLoopEnd] = useState(8); // default 8 seconds

  // Sync loop state to audioEngine whenever it changes
  useEffect(() => {
    audioEngine.setLoop(isLoopActive, loopStart, loopEnd);
  }, [isLoopActive, loopStart, loopEnd]);

  // Loop region dragging on ruler
  const [loopDrag, setLoopDrag] = useState<null | 'start' | 'end' | 'move'>(null);
  const loopDragStartXRef = useRef(0);
  const loopDragStartValRef = useRef({ start: 0, end: 8 });

  const handleLoopRegionMouseDown = (
    e: React.MouseEvent,
    handle: 'start' | 'end' | 'move'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setLoopDrag(handle);
    loopDragStartXRef.current = e.clientX;
    loopDragStartValRef.current = { start: loopStart, end: loopEnd };

    const onMove = (me: MouseEvent) => {
      const deltaX = me.clientX - loopDragStartXRef.current;
      const deltaSec = deltaX / pixelsPerSecondRef.current;
      const { start: s0, end: e0 } = loopDragStartValRef.current;
      if (handle === 'start') {
        const ns = Math.max(0, Math.min(e0 - 0.5, s0 + deltaSec));
        setLoopStart(ns);
      } else if (handle === 'end') {
        const ne = Math.max(s0 + 0.5, e0 + deltaSec);
        setLoopEnd(ne);
      } else {
        const dur = e0 - s0;
        const ns = Math.max(0, s0 + deltaSec);
        setLoopStart(ns);
        setLoopEnd(ns + dur);
      }
    };
    const onUp = () => {
      setLoopDrag(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Dynamic totalDuration: Expands with audio clips (essential for VS Mode playbacks which can be 5+ mins)
  const maxClipEndTime = tracks.reduce((max, track) => {
    const trackMax = track.clips.reduce(
      (tMax, c) => Math.max(tMax, (c.startTime || 0) + (c.duration || 0)),
      0
    );
    return Math.max(max, trackMax);
  }, 0);
  const totalDuration = Math.max(180, Math.ceil(maxClipEndTime + 60));
  const timelineWidth = Math.max(1200, totalDuration * pixelsPerSecond);

  // Transport Navigation Handlers
  const handleGoToStart = useCallback(() => {
    onSeek(0);
    if (timelineContainerRef.current) {
      timelineContainerRef.current.scrollLeft = 0;
    }
  }, [onSeek]);

  const handleGoToEnd = useCallback(() => {
    const target = maxClipEndTime > 0 ? maxClipEndTime : totalDuration;
    onSeek(target);
    if (timelineContainerRef.current) {
      const targetPx = target * pixelsPerSecond;
      const clientWidth = timelineContainerRef.current.clientWidth;
      timelineContainerRef.current.scrollLeft = Math.max(0, targetPx - clientWidth / 2);
    }
  }, [maxClipEndTime, totalDuration, onSeek, pixelsPerSecond]);

  // Horizontal Zoom Handlers (focados no marcador de reprodução)
  const handleZoomIn = () => applyZoomFocusPlayhead(true);
  const handleZoomOut = () => applyZoomFocusPlayhead(false);
  const handleResetZoom = () => {
    setPixelsPerSecond(40);
    pixelsPerSecondRef.current = 40;
    const container = timelineContainerRef.current;
    if (container) {
      const curTime = audioEngine.getCurrentTime() || currentTime;
      const clientWidth = container.clientWidth;
      container.scrollLeft = Math.max(0, curTime * 40 - clientWidth / 2);
    }
  };

  // Vertical Track Height Zoom Handlers
  const handleTrackHeightZoomIn = () => setDefaultTrackHeight((prev) => Math.min(180, prev + 20));
  const handleTrackHeightZoomOut = () => setDefaultTrackHeight((prev) => Math.max(68, prev - 20));

  // Drag-to-resize individual track height (ajusta SOMENTE a faixa selecionada)
  const resizingTrackIdRef = React.useRef<string | null>(null);
  const resizeStartYRef = React.useRef(0);
  const resizeStartHeightRef = React.useRef(96);

  const handleTrackResizeMouseDown = (e: React.MouseEvent, trackId: string) => {
    e.preventDefault();
    e.stopPropagation();
    resizingTrackIdRef.current = trackId;
    resizeStartYRef.current = e.clientY;
    resizeStartHeightRef.current = getTrackHeight(trackId);

    const handleMove = (moveEvent: MouseEvent) => {
      if (!resizingTrackIdRef.current) return;
      const deltaY = moveEvent.clientY - resizeStartYRef.current;
      const newHeight = Math.max(52, Math.min(260, resizeStartHeightRef.current + deltaY));
      setTrackHeights((prev) => ({
        ...prev,
        [resizingTrackIdRef.current!]: newHeight,
      }));
    };

    const handleUp = () => {
      resizingTrackIdRef.current = null;
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  // Drag-to-resize track header column width
  const isResizingWidthRef = React.useRef(false);
  const resizeStartXRef = React.useRef(0);
  const resizeStartWidthRef = React.useRef(256);

  const handleWidthResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isResizingWidthRef.current = true;
    resizeStartXRef.current = e.clientX;
    resizeStartWidthRef.current = trackHeaderWidth;

    const handleMove = (moveEvent: MouseEvent) => {
      if (!isResizingWidthRef.current) return;
      const deltaX = moveEvent.clientX - resizeStartXRef.current;
      const newWidth = Math.max(180, Math.min(480, resizeStartWidthRef.current + deltaX));
      setTrackHeaderWidth(newWidth);
    };

    const handleUp = () => {
      isResizingWidthRef.current = false;
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const timelineContainerRef = useRef<HTMLDivElement | null>(null);
  const trackHeadersRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetUploadTrackIdRef = useRef<string | null>(null);

  // ── Playhead & time-display: updated via direct DOM to avoid React re-renders on every RAF tick ──
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const timeDisplayRef = useRef<HTMLDivElement | null>(null);
  // Keep a local ref to pixelsPerSecond so the RAF callback always sees the latest zoom level
  const pixelsPerSecondRef = useRef(pixelsPerSecond);
  useEffect(() => {
    pixelsPerSecondRef.current = pixelsPerSecond;
    const curTime = audioEngine.getCurrentTime();
    const positionPx = curTime * pixelsPerSecond;
    const transformStr = `translateX(${positionPx}px)`;
    if (playheadRef.current) playheadRef.current.style.transform = transformStr;
    if (rulerPlayheadRef.current) rulerPlayheadRef.current.style.transform = transformStr;
  }, [pixelsPerSecond]);

  // 60fps continuous requestAnimationFrame loop updating needle transform and timeDisplay outside React
  useEffect(() => {
    let rafId: number;
    let lastFormattedTime = '';

    const formatTimeLocal = (seconds: number) => {
      const mins = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      const ms = Math.floor((seconds % 1) * 100);
      return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
    };

    const updateNeedles = () => {
      const curTime = audioEngine.getCurrentTime();
      const positionPx = curTime * pixelsPerSecondRef.current;
      const transformStr = `translateX(${positionPx}px)`;

      if (playheadRef.current) {
        playheadRef.current.style.transform = transformStr;
      }
      if (rulerPlayheadRef.current) {
        rulerPlayheadRef.current.style.transform = transformStr;
      }
      if (timeDisplayRef.current) {
        const formatted = formatTimeLocal(curTime);
        if (formatted !== lastFormattedTime) {
          timeDisplayRef.current.textContent = formatted;
          lastFormattedTime = formatted;
        }
      }

      // Auto-follow: acompanha a posição do marcador na timeline durante a reprodução
      if (audioEngine.getIsPlaying() && timelineContainerRef.current) {
        const container = timelineContainerRef.current;
        const scrollLeft = container.scrollLeft;
        const clientWidth = container.clientWidth;
        if (positionPx > scrollLeft + clientWidth - 60) {
          container.scrollLeft = positionPx - 80;
        } else if (positionPx < scrollLeft - 10) {
          container.scrollLeft = Math.max(0, positionPx - 80);
        }
      }

      rafId = requestAnimationFrame(updateNeedles);
    };

    rafId = requestAnimationFrame(updateNeedles);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Sync playhead DOM immediately when currentTime prop changes (seek, stop, ruler scrub)
  useEffect(() => {
    const positionPx = currentTime * pixelsPerSecondRef.current;
    const transformStr = `translateX(${positionPx}px)`;
    if (playheadRef.current) {
      playheadRef.current.style.transform = transformStr;
    }
    if (rulerPlayheadRef.current) {
      rulerPlayheadRef.current.style.transform = transformStr;
    }
    if (timeDisplayRef.current) {
      const mins = Math.floor(currentTime / 60);
      const secs = Math.floor(currentTime % 60);
      const ms = Math.floor((currentTime % 1) * 100);
      timeDisplayRef.current.textContent =
        `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
    }

    if (isPlaying && timelineContainerRef.current) {
      const container = timelineContainerRef.current;
      const scrollLeft = container.scrollLeft;
      const clientWidth = container.clientWidth;
      if (positionPx > scrollLeft + clientWidth - 60 || positionPx < scrollLeft) {
        container.scrollLeft = Math.max(0, positionPx - 80);
      }
    }
  }, [currentTime, isPlaying]);


  // Dragging Clips State
  const [draggingClip, setDraggingClip] = useState<{
    clipId: string;
    trackId: string;
    startX: number;
    initialStartTime: number;
    hasMoved?: boolean;
  } | null>(null);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const selectedClipIdsRef = useRef<Set<string>>(selectedClipIds);
  selectedClipIdsRef.current = selectedClipIds;

  // Marquee Selection com Botão Direito do Mouse
  const [marqueeRect, setMarqueeRect] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);
  const isRightDraggingRef = useRef(false);
  const rightDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const hasDraggedMarqueeRef = useRef(false);

  // Multi-track selection (Ctrl+A, Ctrl+Click, Shift+Click)
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const selectedTrackIdsRef = useRef<Set<string>>(selectedTrackIds);
  selectedTrackIdsRef.current = selectedTrackIds;
  const lastSelectedTrackIdRef = useRef<string | null>(null); // âncora para Shift+Click

  useEffect(() => {
    const selectAllTracks = () => {
      const ids = tracks.map((track) => track.id);
      setSelectedTrackIds(new Set(ids));
      lastSelectedTrackIdRef.current = ids[0] || null;
      onSelectTrack(ids[0] || '');
    };
    const clearTrackSelection = () => {
      setSelectedTrackIds(new Set());
      lastSelectedTrackIdRef.current = null;
      onSelectTrack('');
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
    };
    window.addEventListener('sonority:select-all-tracks', selectAllTracks);
    window.addEventListener('sonority:deselect-all', clearTrackSelection);
    return () => {
      window.removeEventListener('sonority:select-all-tracks', selectAllTracks);
      window.removeEventListener('sonority:deselect-all', clearTrackSelection);
    };
  }, [tracks, onSelectTrack]);

  // Multi-track selection handler (Windows Explorer style: Click, Ctrl+Click, Shift+Click, Alt+Click)
  const handleTrackClick = (e: React.MouseEvent, clickedTrackId: string) => {
    const isModifier = e.ctrlKey || e.metaKey || e.altKey;
    const isShift = e.shiftKey;

    if (isShift) {
      // Shift+Click: Seleção de intervalo contínuo a partir da âncora
      const anchorId = lastSelectedTrackIdRef.current || selectedTrackId || clickedTrackId;
      const anchorIdx = tracks.findIndex((t) => t.id === anchorId);
      const clickedIdx = tracks.findIndex((t) => t.id === clickedTrackId);

      if (anchorIdx !== -1 && clickedIdx !== -1) {
        const start = Math.min(anchorIdx, clickedIdx);
        const end = Math.max(anchorIdx, clickedIdx);
        const rangeIds = tracks.slice(start, end + 1).map((t) => t.id);

        if (isModifier) {
          // Alt/Ctrl + Shift: une com a seleção atual
          setSelectedTrackIds((prev) => {
            const next = new Set(prev);
            rangeIds.forEach((id) => next.add(id));
            return next;
          });
        } else {
          // Apenas Shift: seleciona o intervalo
          setSelectedTrackIds(new Set(rangeIds));
        }
      }
      onSelectTrack(clickedTrackId);
    } else if (isModifier) {
      // Ctrl+Click / Alt+Click: Toggle individual
      setSelectedTrackIds((prev) => {
        const next = new Set(prev);
        if (next.has(clickedTrackId)) {
          next.delete(clickedTrackId);
        } else {
          next.add(clickedTrackId);
        }
        return next;
      });
      lastSelectedTrackIdRef.current = clickedTrackId;
      onSelectTrack(clickedTrackId);
    } else {
      // Clique padrão: Seleciona apenas esta faixa
      setSelectedTrackIds(new Set([clickedTrackId]));
      lastSelectedTrackIdRef.current = clickedTrackId;
      onSelectTrack(clickedTrackId);
    }
  };

  // Clipboard state for copy/paste
  const [clipboardClip, setClipboardClip] = useState<{ clip: AudioClip; trackId: string } | null>(null);

  // Keyboard shortcut overlay state

  // Playhead Scrubbing State
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Right-click Context Menu State
  const [contextMenuState, setContextMenuState] = useState<{
    track: AudioTrack;
    position: ContextMenuPosition;
  } | null>(null);

  // Add Track Modal State
  const [isAddTrackOpen, setIsAddTrackOpen] = useState(false);
  const [addTrackModalMode, setAddTrackModalMode] = useState<'track' | 'group'>('track');
  const [addTrackTargetGroupId, setAddTrackTargetGroupId] = useState<string | undefined>(undefined);

  // Metronome Track Channel State (Volume & Pan)
  const [metronomeVol, setMetronomeVol] = useState(audioEngine.getMetronomeVolume());
  const [metronomePan, setMetronomePan] = useState(audioEngine.getMetronomePan());

  // --- Drag-and-drop track reordering via Grip handle only ---
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const dragSrcIdRef = useRef<string | null>(null);

  const handleTrackDragStart = (e: React.DragEvent, trackId: string) => {
    dragSrcIdRef.current = trackId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', trackId);
  };

  const handleTrackDragOver = (e: React.DragEvent, trackId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverTrackId(trackId);
  };

  const handleTrackDrop = (e: React.DragEvent, dropTargetId: string) => {
    e.preventDefault();
    const srcId = dragSrcIdRef.current;
    if (!srcId) {
      setDragOverTrackId(null);
      return;
    }
    const ids = tracks.map((t) => t.id);
    const movingIds = selectedTrackIdsRef.current.has(srcId) && selectedTrackIdsRef.current.size > 1
      ? ids.filter((id) => selectedTrackIdsRef.current.has(id))
      : [srcId];
    if (movingIds.includes(dropTargetId)) {
      setDragOverTrackId(null);
      dragSrcIdRef.current = null;
      return;
    }

    const remainingIds = ids.filter((id) => !movingIds.includes(id));
    const targetIndex = remainingIds.indexOf(dropTargetId);
    if (targetIndex === -1) return;
    const reordered = [...remainingIds];
    reordered.splice(targetIndex, 0, ...movingIds);
    onReorderTracks(reordered);
    setDragOverTrackId(null);
    dragSrcIdRef.current = null;
  };

  const handleTrackDragEnd = () => {
    setDragOverTrackId(null);
    dragSrcIdRef.current = null;
  };

  // Track Group Edit & Delete State
  const [editingGroup, setEditingGroup] = useState<GroupInfo | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupColor, setEditGroupColor] = useState('#8b5cf6');
  const [groupToDelete, setGroupToDelete] = useState<GroupInfo | null>(null);

  const hasOpenTimelineOverlay = Boolean(
    isVideoModalOpen || isAddTrackOpen || contextMenuState || editingGroup || groupToDelete
  );
  const closeTopTimelineOverlay = useCallback(() => {
    if (isVideoModalOpen) setIsVideoModalOpen(false);
    else if (isAddTrackOpen) setIsAddTrackOpen(false);
    else if (contextMenuState) setContextMenuState(null);
    else if (editingGroup) setEditingGroup(null);
    else if (groupToDelete) setGroupToDelete(null);
  }, [isVideoModalOpen, isAddTrackOpen, contextMenuState, editingGroup, groupToDelete]);
  useEscapeKey(closeTopTimelineOverlay, hasOpenTimelineOverlay);

  const PRESET_GROUP_COLORS = [
    '#8b5cf6', // Violeta
    '#6366f1', // Índigo
    '#3b82f6', // Azul
    '#06b6d4', // Ciano
    '#14b8a6', // Teal
    '#10b981', // Esmeralda
    '#84cc16', // Lima
    '#eab308', // Âmbar
    '#f97316', // Laranja
    '#ef4444', // Vermelho
    '#ec4899', // Rosa
    '#d946ef', // Fúcsia
  ];

  // --- Track Group Handlers ---
  const handleGroupMute = useCallback((groupTrackIds: string[]) => {
    const groupTracks = tracks.filter((t) => groupTrackIds.includes(t.id));
    const allMuted = groupTracks.every((t) => t.isMuted);
    groupTracks.forEach((t) => {
      onUpdateTrack({ ...t, isMuted: !allMuted });
    });
  }, [tracks, onUpdateTrack]);

  const handleGroupSolo = useCallback((groupTrackIds: string[]) => {
    const groupTracks = tracks.filter((t) => groupTrackIds.includes(t.id));
    const allSoloed = groupTracks.every((t) => t.isSoloed);
    groupTracks.forEach((t) => {
      onUpdateTrack({ ...t, isSoloed: !allSoloed });
    });
  }, [tracks, onUpdateTrack]);

  const handleOpenEditGroup = useCallback((group: GroupInfo) => {
    setEditingGroup(group);
    setEditGroupName(group.name);
    setEditGroupColor(group.color || '#8b5cf6');
  }, []);

  const handleSaveGroupEdit = useCallback(() => {
    if (!editingGroup) return;
    const trimmed = editGroupName.trim();
    if (!trimmed) {
      showAlert('Nome Obrigatório', 'Por favor, informe um nome para o grupo.', 'warning');
      return;
    }

    // 1. Atualizar faixas que pertencem ao grupo
    const groupTracks = tracks.filter((t) => t.groupId === editingGroup.id);
    const updatedGroupTracks = groupTracks.map((t) => ({
      ...t,
      groupName: trimmed,
      groupColor: editGroupColor,
    }));

    if (onUpdateTracks) {
      onUpdateTracks(updatedGroupTracks);
    } else {
      updatedGroupTracks.forEach((t) => onUpdateTrack(t));
    }

    // 2. Atualizar trackGroups
    if (onUpdateTrackGroups) {
      const currentGroups = trackGroups || [];
      const exists = currentGroups.some((g) => g.id === editingGroup.id);
      let updated: TrackGroup[];
      if (exists) {
        updated = currentGroups.map((g) =>
          g.id === editingGroup.id ? { ...g, name: trimmed, color: editGroupColor } : g
        );
      } else {
        updated = [...currentGroups, { id: editingGroup.id, name: trimmed, color: editGroupColor }];
      }
      onUpdateTrackGroups(updated);
    }

    setEditingGroup(null);
    showAlert('Grupo Atualizado', `O grupo foi atualizado para "${trimmed}".`, 'success');
  }, [editingGroup, editGroupName, editGroupColor, tracks, trackGroups, onUpdateTracks, onUpdateTrack, onUpdateTrackGroups, showAlert]);

  const handleExecuteUngroup = useCallback((groupId: string) => {
    const groupTracks = tracks.filter((t) => t.groupId === groupId);
    const ungroupedTracks = groupTracks.map((t) => ({
      ...t,
      groupId: undefined,
      groupName: undefined,
      groupColor: undefined,
    }));

    if (onUpdateTracks) {
      onUpdateTracks(ungroupedTracks);
    } else {
      ungroupedTracks.forEach((t) => onUpdateTrack(t));
    }

    if (onUpdateTrackGroups) {
      const currentGroups = trackGroups || [];
      onUpdateTrackGroups(currentGroups.filter((g) => g.id !== groupId));
    }

    setGroupToDelete(null);
    setEditingGroup(null);
    showAlert('Grupo Desagrupado', 'As faixas foram desagrupadas mantendo todas as gravações.', 'info');
  }, [tracks, onUpdateTracks, onUpdateTrack, onUpdateTrackGroups, trackGroups, showAlert]);

  const handleExecuteDeleteGroupAndTracks = useCallback((groupId: string) => {
    const groupTracks = tracks.filter((t) => t.groupId === groupId);
    const trackIds = groupTracks.map((t) => t.id);

    if (trackIds.length > 0) {
      if (onDeleteTracks) {
        onDeleteTracks(trackIds);
      } else {
        trackIds.forEach((id) => onDeleteTrack(id));
      }
    }

    if (onUpdateTrackGroups) {
      const currentGroups = trackGroups || [];
      onUpdateTrackGroups(currentGroups.filter((g) => g.id !== groupId));
    }

    setGroupToDelete(null);
    setEditingGroup(null);
    showAlert('Grupo Excluído', 'O grupo e suas faixas foram removidos da sessão.', 'info');
  }, [tracks, onDeleteTracks, onDeleteTrack, onUpdateTrackGroups, trackGroups, showAlert]);

  const handlePromptDeleteGroup = useCallback((group: GroupInfo) => {
    const groupTracks = tracks.filter((t) => t.groupId === group.id);
    if (groupTracks.length === 0) {
      // Se não tem faixas, remove diretamente de trackGroups
      if (onUpdateTrackGroups) {
        const currentGroups = trackGroups || [];
        onUpdateTrackGroups(currentGroups.filter((g) => g.id !== group.id));
      }
      showAlert('Grupo Removido', `O grupo vazio "${group.name}" foi removido com sucesso.`, 'info');
    } else {
      setGroupToDelete(group);
    }
  }, [tracks, trackGroups, onUpdateTrackGroups, showAlert]);

  const handleRenameGroup = useCallback((group: GroupInfo) => {
    handleOpenEditGroup(group);
  }, [handleOpenEditGroup]);

  const handleUngroup = useCallback((groupId: string) => {
    const gInfo = existingGroups.find((g) => g.id === groupId);
    if (gInfo) {
      handlePromptDeleteGroup({
        id: gInfo.id,
        name: gInfo.name,
        color: gInfo.color,
        trackIds: tracks.filter((t) => t.groupId === groupId).map((t) => t.id),
      });
    } else {
      handleExecuteUngroup(groupId);
    }
  }, [existingGroups, tracks, handlePromptDeleteGroup, handleExecuteUngroup]);

  const handleCreateGroup = useCallback(() => {
    setAddTrackModalMode('group');
    setAddTrackTargetGroupId(undefined);
    setIsAddTrackOpen(true);
  }, []);

  useEffect(() => {
    const openVideoImport = () => setIsVideoModalOpen(true);
    const openVideoMonitor = () => {
      if (videoTrack) onUpdateVideoTrack?.({ ...videoTrack, isVisible: true });
      else setIsVideoModalOpen(true);
    };
    const createGroup = () => handleCreateGroup();
    window.addEventListener('sonority:open-video-import', openVideoImport);
    window.addEventListener('sonority:open-video-monitor', openVideoMonitor);
    window.addEventListener('sonority:create-track-group', createGroup);
    return () => {
      window.removeEventListener('sonority:open-video-import', openVideoImport);
      window.removeEventListener('sonority:open-video-monitor', openVideoMonitor);
      window.removeEventListener('sonority:create-track-group', createGroup);
    };
  }, [handleCreateGroup, onUpdateVideoTrack, videoTrack]);

  // --- Synchronized Vertical Scrolling between Headers and Lanes ---
  const isSyncingScrollRef = useRef(false);

  const handleTimelineScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingScrollRef.current) return;
    isSyncingScrollRef.current = true;
    if (trackHeadersRef.current) {
      trackHeadersRef.current.scrollTop = e.currentTarget.scrollTop;
    }
    isSyncingScrollRef.current = false;
  };

  const handleHeadersScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingScrollRef.current) return;
    isSyncingScrollRef.current = true;
    if (timelineContainerRef.current) {
      timelineContainerRef.current.scrollTop = e.currentTarget.scrollTop;
    }
    isSyncingScrollRef.current = false;
  };

  // --- Zoom com Foco no Marcador de Posição (Playhead) ---
  const applyZoomFocusPlayhead = useCallback((isZoomIn: boolean) => {
    const container = timelineContainerRef.current;
    if (!container) return;

    const prevPps = pixelsPerSecondRef.current;
    const factor = isZoomIn ? 1.25 : 0.8;
    const nextPps = Math.min(350, Math.max(8, Math.round(prevPps * factor)));

    if (nextPps !== prevPps) {
      setPixelsPerSecond(nextPps);
      pixelsPerSecondRef.current = nextPps;

      const containerWidth = container.clientWidth;
      const currentScrollLeft = container.scrollLeft;
      const playheadTime = audioEngine.getCurrentTime() || currentTime;
      const playheadPx = playheadTime * prevPps;
      const playheadViewportX = playheadPx - currentScrollLeft;

      let targetScrollLeft: number;
      // Se o marcador estiver visível no viewport, mantém o marcador exatamente na mesma posição na tela
      if (playheadViewportX >= 0 && playheadViewportX <= containerWidth) {
        targetScrollLeft = playheadTime * nextPps - playheadViewportX;
      } else {
        // Se estiver fora da tela, centraliza o marcador no viewport
        targetScrollLeft = playheadTime * nextPps - containerWidth / 2;
      }

      requestAnimationFrame(() => {
        if (container) {
          container.scrollLeft = Math.max(0, targetScrollLeft);
        }
      });
    }
  }, [currentTime]);

  useEffect(() => {
    const container = timelineContainerRef.current;
    const ruler = rulerRef.current;
    const headers = trackHeadersRef.current;

    // 1. Zoom direto pelo scroll na Régua de Tempo (focado no marcador)
    const handleRulerWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      applyZoomFocusPlayhead(e.deltaY < 0);
    };

    // 2. Zoom na Timeline Grid — mouse wheel direto zooma focado no marcador; Ctrl+Shift ajusta altura das faixas
    const handleTimelineWheel = (e: WheelEvent) => {
      // Shift+Ctrl — zoom vertical das faixas
      if (e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 12 : -12;
        setDefaultTrackHeight((prev) => Math.min(220, Math.max(64, prev + delta)));
        return;
      }
      // Swipe horizontal do touchpad (deltaX > deltaY) — scroll horizontal livre
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !e.altKey) {
        return;
      }
      // Mouse wheel vertical — ZOOM IN/OUT com foco onde está o marcador de posição
      e.preventDefault();
      applyZoomFocusPlayhead(e.deltaY < 0);
    };

    // 3. Zoom vertical na coluna de faixas à esquerda com Ctrl + Scroll
    const handleHeadersWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 12 : -12;
        setDefaultTrackHeight((prev) => Math.min(220, Math.max(64, prev + delta)));
      }
    };

    if (ruler) {
      ruler.addEventListener('wheel', handleRulerWheel, { passive: false });
    }
    if (container) {
      container.addEventListener('wheel', handleTimelineWheel, { passive: false });
    }
    if (headers) {
      headers.addEventListener('wheel', handleHeadersWheel, { passive: false });
    }

    return () => {
      if (ruler) ruler.removeEventListener('wheel', handleRulerWheel);
      if (container) container.removeEventListener('wheel', handleTimelineWheel);
      if (headers) headers.removeEventListener('wheel', handleHeadersWheel);
    };
  }, [applyZoomFocusPlayhead]);

  // --- Smooth Scrubbing / Playhead Dragging ---
  const calculateTimeFromX = (clientX: number): number => {
    if (!timelineContainerRef.current) return 0;
    const rect = timelineContainerRef.current.getBoundingClientRect();
    const scrollLeft = timelineContainerRef.current.scrollLeft;
    const xPos = clientX - rect.left + scrollLeft;
    return Math.max(0, Number((xPos / pixelsPerSecond).toFixed(2)));
  };

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsScrubbing(true);
    const newTime = calculateTimeFromX(e.clientX);
    onSeek(newTime);
  };

  const handleTimelineLaneClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only seek if clicking empty lane space (not a clip)
    if ((e.target as HTMLElement).closest('.audio-clip-block')) return;
    const newTime = calculateTimeFromX(e.clientX);
    onSeek(newTime);
  };

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        const newTime = calculateTimeFromX(e.clientX);
        onSeek(newTime);
      }
    };

    const handleGlobalMouseUp = () => {
      if (isScrubbing) {
        setIsScrubbing(false);
      }
    };

    if (isScrubbing) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isScrubbing, onSeek]);

  // Global mousemove/mouseup listeners for Right-Click Marquee Drag Selection
  useEffect(() => {
    const handleGlobalWindowMouseMove = (e: MouseEvent) => {
      if (isRightDraggingRef.current && rightDragStartRef.current) {
        const dx = e.clientX - rightDragStartRef.current.x;
        const dy = e.clientY - rightDragStartRef.current.y;
        if (!hasDraggedMarqueeRef.current && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
          hasDraggedMarqueeRef.current = true;
        }
        if (hasDraggedMarqueeRef.current) {
          setMarqueeRect({
            startX: rightDragStartRef.current.x,
            startY: rightDragStartRef.current.y,
            currentX: e.clientX,
            currentY: e.clientY,
          });
        }
      }
    };

    const handleGlobalWindowMouseUp = (e: MouseEvent) => {
      if (isRightDraggingRef.current) {
        isRightDraggingRef.current = false;
        if (hasDraggedMarqueeRef.current && rightDragStartRef.current) {
          const minX = Math.min(rightDragStartRef.current.x, e.clientX);
          const maxX = Math.max(rightDragStartRef.current.x, e.clientX);
          const minY = Math.min(rightDragStartRef.current.y, e.clientY);
          const maxY = Math.max(rightDragStartRef.current.y, e.clientY);

          const clipElements = document.querySelectorAll('.audio-clip-block[data-clip-id]');
          const foundIds = new Set<string>(e.ctrlKey || e.metaKey ? selectedClipIdsRef.current : []);

          clipElements.forEach((el) => {
            const rect = el.getBoundingClientRect();
            const intersects = !(
              rect.right < minX ||
              rect.left > maxX ||
              rect.bottom < minY ||
              rect.top > maxY
            );
            if (intersects) {
              const id = el.getAttribute('data-clip-id');
              if (id) foundIds.add(id);
            }
          });

          setSelectedClipIds(foundIds);
          const firstId = Array.from(foundIds)[0] || null;
          setSelectedClipId(firstId);
        }
        setMarqueeRect(null);
        setTimeout(() => {
          hasDraggedMarqueeRef.current = false;
        }, 120);
      }
    };

    window.addEventListener('mousemove', handleGlobalWindowMouseMove);
    window.addEventListener('mouseup', handleGlobalWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleGlobalWindowMouseMove);
      window.removeEventListener('mouseup', handleGlobalWindowMouseUp);
    };
  }, []);

  // --- Measure Bars and Beats ---
  const secondsPerBeat = 60 / bpm;
  const beatsPerBar = 4;
  const secondsPerBar = secondsPerBeat * beatsPerBar;
  const totalBars = Math.ceil(totalDuration / secondsPerBar);

  // --- Clip Dragging Handlers with Magnetic Snap & Anchors ---
  const handleClipMouseDown = (
    e: React.MouseEvent,
    clip: AudioClip,
    trackId: string
  ) => {
    // Se clicou com botão direito, não arrastar para permitir marquee ou context menu
    if (e.button === 2) return;
    e.stopPropagation();

    const isModifier = e.ctrlKey || e.metaKey;
    if (isModifier) {
      // Ctrl + clique esquerdo alterna seleção individual de clips
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        if (next.has(clip.id)) {
          next.delete(clip.id);
        } else {
          next.add(clip.id);
        }
        if (clip.id === selectedClipId) {
          const remaining = Array.from(next);
          setSelectedClipId(remaining.length > 0 ? remaining[remaining.length - 1] : null);
        } else {
          setSelectedClipId(clip.id);
        }
        return next;
      });
      onSelectTrack(trackId);
      return;
    } else {
      // Clique normal (sem Ctrl): se o clipe já não estava na seleção, define só ele
      setSelectedClipIds((prev) => {
        if (!prev.has(clip.id)) {
          return new Set([clip.id]);
        }
        return prev;
      });
      setSelectedClipId(clip.id);
      onSelectTrack(trackId);
    }

    // Posiciona o marcador imediatamente onde o usuário clicou no bloco
    const clickTime = calculateTimeFromX(e.clientX);
    onSeek(clickTime);

    setDraggingClip({
      clipId: clip.id,
      trackId,
      startX: e.clientX,
      initialStartTime: clip.startTime,
      hasMoved: false,
    });
  };

  const handleUpdateClipFades = useCallback(
    (trackId: string, clipId: string, fadeIn: number, fadeOut: number) => {
      const track = tracks.find((t) => t.id === trackId);
      if (!track) return;

      const updatedClips = track.clips.map((c) =>
        c.id === clipId ? { ...c, fadeIn, fadeOut } : c
      );
      onUpdateTrack({ ...track, clips: updatedClips });
    },
    [tracks, onUpdateTrack]
  );

  const handleMouseMove = (e: React.MouseEvent) => {
    // 1. Arrastar botão direito do mouse para seleção de itens em retângulo (Marquee)
    if (isRightDraggingRef.current && rightDragStartRef.current) {
      const dx = e.clientX - rightDragStartRef.current.x;
      const dy = e.clientY - rightDragStartRef.current.y;
      if (!hasDraggedMarqueeRef.current && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        hasDraggedMarqueeRef.current = true;
      }
      if (hasDraggedMarqueeRef.current) {
        setMarqueeRect({
          startX: rightDragStartRef.current.x,
          startY: rightDragStartRef.current.y,
          currentX: e.clientX,
          currentY: e.clientY,
        });
      }
    }

    if (!draggingClip) return;
    const deltaX = e.clientX - draggingClip.startX;
    if (Math.abs(deltaX) > 2) {
      draggingClip.hasMoved = true;
    }
    const deltaTime = deltaX / pixelsPerSecond;
    let targetStartTime = Math.max(0, draggingClip.initialStartTime + deltaTime);

    const track = tracks.find((t) => t.id === draggingClip.trackId);
    if (!track) return;
    const currentClip = track.clips.find((c) => c.id === draggingClip.clipId);
    const clipDuration = currentClip ? currentClip.duration : 0;

    // Magnetic Anchors Logic
    if (isSnapEnabled && clipDuration > 0) {
      const snapThresholdSec = 14 / pixelsPerSecond; // ~14px tolerance
      let closestSnapTime: number | null = null;
      let minDiff = snapThresholdSec;
      let guideLabel: string | null = null;
      let guideX: number | null = null;

      // 1. Anchors to other clips on the same track (snap to start or end)
      const otherClips = track.clips.filter((c) => c.id !== draggingClip.clipId);
      for (const other of otherClips) {
        const otherStart = other.startTime;
        const otherEnd = other.startTime + other.duration;

        // Anchor A: Colar início deste bloco no fim do bloco anterior (Snap Start to Other End)
        const diffStartToOtherEnd = Math.abs(targetStartTime - otherEnd);
        if (diffStartToOtherEnd < minDiff) {
          minDiff = diffStartToOtherEnd;
          closestSnapTime = otherEnd;
          guideLabel = `Colado a "${other.name}"`;
          guideX = otherEnd * pixelsPerSecond;
        }

        // Anchor B: Colar fim deste bloco no início do próximo bloco (Snap End to Other Start)
        const diffEndToOtherStart = Math.abs(targetStartTime + clipDuration - otherStart);
        if (diffEndToOtherStart < minDiff) {
          minDiff = diffEndToOtherStart;
          closestSnapTime = Math.max(0, otherStart - clipDuration);
          guideLabel = `Colado a "${other.name}"`;
          guideX = otherStart * pixelsPerSecond;
        }

        // Anchor C: Alinhar início com início
        const diffStartToStart = Math.abs(targetStartTime - otherStart);
        if (diffStartToStart < minDiff) {
          minDiff = diffStartToStart;
          closestSnapTime = otherStart;
          guideLabel = `Alinhado com "${other.name}"`;
          guideX = otherStart * pixelsPerSecond;
        }
      }

      // 2. Playhead anchor
      if (Math.abs(targetStartTime - currentTime) < minDiff) {
        minDiff = Math.abs(targetStartTime - currentTime);
        closestSnapTime = currentTime;
        guideLabel = 'Marcador';
        guideX = currentTime * pixelsPerSecond;
      }
      if (Math.abs(targetStartTime + clipDuration - currentTime) < minDiff) {
        minDiff = Math.abs(targetStartTime + clipDuration - currentTime);
        closestSnapTime = Math.max(0, currentTime - clipDuration);
        guideLabel = 'Marcador';
        guideX = currentTime * pixelsPerSecond;
      }

      // 3. Bar beat anchor
      const nearestBar = Math.round(targetStartTime / secondsPerBar) * secondsPerBar;
      if (Math.abs(targetStartTime - nearestBar) < minDiff) {
        minDiff = Math.abs(targetStartTime - nearestBar);
        closestSnapTime = nearestBar;
        guideLabel = `Compasso ${Math.round(nearestBar / secondsPerBar) + 1}`;
        guideX = nearestBar * pixelsPerSecond;
      }

      if (closestSnapTime !== null) {
        targetStartTime = Number(closestSnapTime.toFixed(3));
        setSnapGuideX(guideX);
        setSnapLabel(guideLabel);
      } else {
        setSnapGuideX(null);
        setSnapLabel(null);
      }
    } else {
      setSnapGuideX(null);
      setSnapLabel(null);
    }

    const newStartTime = Math.max(0, Number(targetStartTime.toFixed(3)));
    const updatedClips = track.clips.map((c) =>
      c.id === draggingClip.clipId ? { ...c, startTime: newStartTime } : c
    );
    onUpdateTrack({ ...track, clips: updatedClips });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    // Finalização do arrasto de botão direito (Marquee Selection)
    if (isRightDraggingRef.current) {
      isRightDraggingRef.current = false;
      if (hasDraggedMarqueeRef.current && rightDragStartRef.current) {
        const minX = Math.min(rightDragStartRef.current.x, e.clientX);
        const maxX = Math.max(rightDragStartRef.current.x, e.clientX);
        const minY = Math.min(rightDragStartRef.current.y, e.clientY);
        const maxY = Math.max(rightDragStartRef.current.y, e.clientY);

        const clipElements = document.querySelectorAll('.audio-clip-block[data-clip-id]');
        const foundIds = new Set<string>(e.ctrlKey || e.metaKey ? selectedClipIdsRef.current : []);

        clipElements.forEach((el) => {
          const rect = el.getBoundingClientRect();
          const intersects = !(
            rect.right < minX ||
            rect.left > maxX ||
            rect.bottom < minY ||
            rect.top > maxY
          );
          if (intersects) {
            const id = el.getAttribute('data-clip-id');
            if (id) foundIds.add(id);
          }
        });

        setSelectedClipIds(foundIds);
        const firstId = Array.from(foundIds)[0] || null;
        setSelectedClipId(firstId);
      }
      setMarqueeRect(null);
      setTimeout(() => {
        hasDraggedMarqueeRef.current = false;
      }, 120);
    }

    if (draggingClip?.hasMoved) {
      onCommitHistory?.();
    }
    setDraggingClip(null);
    setSnapGuideX(null);
    setSnapLabel(null);
  };

  // --- Tool: Anchor/Glue Selected Clip to Previous Clip ---
  const handleSnapToPreviousClip = () => {
    if (!selectedClipId) return;
    onCommitHistory?.();
    for (const track of tracks) {
      const clipIndex = track.clips.findIndex((c) => c.id === selectedClipId);
      if (clipIndex >= 0) {
        const current = track.clips[clipIndex];
        const prevClips = track.clips
          .filter((c) => c.id !== current.id && c.startTime <= current.startTime)
          .sort((a, b) => b.startTime + b.duration - (a.startTime + a.duration));
        const newStartTime =
          prevClips.length > 0
            ? Number((prevClips[0].startTime + prevClips[0].duration).toFixed(3))
            : 0;
        const updatedClips = track.clips.map((c) =>
          c.id === current.id ? { ...c, startTime: newStartTime } : c
        );
        onUpdateTrack({ ...track, clips: updatedClips });
        break;
      }
    }
  };

  // --- Tool: Anchor/Glue Selected Clip to Playhead ---
  const handleSnapToPlayhead = () => {
    if (!selectedClipId) return;
    onCommitHistory?.();
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        const updatedClips = track.clips.map((c) =>
          c.id === clip.id ? { ...c, startTime: currentTime } : c
        );
        onUpdateTrack({ ...track, clips: updatedClips });
        break;
      }
    }
  };

function sliceAudioBuffer(
  buffer: AudioBuffer,
  startOffsetSec: number,
  durationSec: number
): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  const startSample = Math.max(0, Math.floor(startOffsetSec * sampleRate));
  const maxAvailable = Math.max(0, buffer.length - startSample);
  const requestedSamples = Math.floor(durationSec * sampleRate);
  const sampleCount = Math.max(1, Math.min(requestedSamples, maxAvailable));

  const offlineCtx = new (window.OfflineAudioContext || (window as any).webkitOfflineAudioContext)(
    numChannels,
    sampleCount,
    sampleRate
  );
  const newBuffer = offlineCtx.createBuffer(numChannels, sampleCount, sampleRate);

  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dest = newBuffer.getChannelData(ch);
    dest.set(src.subarray(startSample, startSample + sampleCount));
  }

  return newBuffer;
}

  // --- Tool: Split Clip at Playhead ---
  const handleSplitClip = () => {
    if (!selectedClipId) return;

    for (const track of tracks) {
      const clipIndex = track.clips.findIndex((c) => c.id === selectedClipId);
      if (clipIndex >= 0) {
        const clip = track.clips[clipIndex];
        const splitPoint = currentTime - clip.startTime;

        if (splitPoint > 0.1 && splitPoint < clip.duration - 0.1) {
          onCommitHistory?.();

          // 1. Divide os peaks proporcionalmente para que cada bloco exiba unicamente a sua forma de onda
          let firstPeaks: number[] | undefined;
          let secondPeaks: number[] | undefined;
          if (clip.peaks && clip.peaks.length > 1) {
            const ratio = splitPoint / clip.duration;
            const splitIdx = Math.max(1, Math.min(clip.peaks.length - 1, Math.round(clip.peaks.length * ratio)));
            firstPeaks = clip.peaks.slice(0, splitIdx);
            secondPeaks = clip.peaks.slice(splitIdx);
          }

          // 2. Divide fisicamente o AudioBuffer para isolar completamente o áudio de cada bloco
          let firstBuffer: AudioBuffer | undefined = clip.audioBuffer;
          let secondBuffer: AudioBuffer | undefined = clip.audioBuffer;
          let firstOffset = clip.offset;
          let secondOffset = clip.offset + splitPoint;

          if (clip.audioBuffer) {
            try {
              firstBuffer = sliceAudioBuffer(clip.audioBuffer, clip.offset, splitPoint);
              secondBuffer = sliceAudioBuffer(clip.audioBuffer, clip.offset + splitPoint, clip.duration - splitPoint);
              firstOffset = 0;
              secondOffset = 0;
            } catch (err) {
              console.warn('Erro ao particionar AudioBuffer, fallback para offset', err);
            }
          }

          const firstPart: AudioClip = {
            ...clip,
            id: `${clip.id}-part1-${Date.now()}`,
            name: `${clip.name} (A)`,
            duration: Number(splitPoint.toFixed(3)),
            offset: firstOffset,
            audioBuffer: firstBuffer,
            peaks: firstPeaks,
          };

          const secondPart: AudioClip = {
            ...clip,
            id: `${clip.id}-part2-${Date.now()}`,
            name: `${clip.name} (B)`,
            startTime: Number(currentTime.toFixed(3)),
            duration: Number((clip.duration - splitPoint).toFixed(3)),
            offset: secondOffset,
            audioBuffer: secondBuffer,
            peaks: secondPeaks,
          };

          const newClips = [...track.clips];
          newClips.splice(clipIndex, 1, firstPart, secondPart);
          onUpdateTrack({ ...track, clips: newClips });
          setSelectedClipId(secondPart.id);
        } else {
          showAlert(
            'Divisão de Bloco',
            'Posicione o marcador de reprodução dentro do bloco selecionado para cortá-lo.',
            'warning'
          );
        }
        break;
      } else if (track.takes) {
        let foundTake = false;
        for (let tIdx = 0; tIdx < track.takes.length; tIdx++) {
          const takeClipIndex = track.takes[tIdx].findIndex((c) => c.id === selectedClipId);
          if (takeClipIndex >= 0) {
            foundTake = true;
            const clip = track.takes[tIdx][takeClipIndex];
            const splitPoint = currentTime - clip.startTime;
            if (splitPoint > 0.1 && splitPoint < clip.duration - 0.1) {
              onCommitHistory?.();
              let firstPeaks: number[] | undefined;
              let secondPeaks: number[] | undefined;
              if (clip.peaks && clip.peaks.length > 1) {
                const ratio = splitPoint / clip.duration;
                const splitIdx = Math.max(1, Math.min(clip.peaks.length - 1, Math.round(clip.peaks.length * ratio)));
                firstPeaks = clip.peaks.slice(0, splitIdx);
                secondPeaks = clip.peaks.slice(splitIdx);
              }

              let firstBuffer: AudioBuffer | undefined = clip.audioBuffer;
              let secondBuffer: AudioBuffer | undefined = clip.audioBuffer;
              let firstOffset = clip.offset;
              let secondOffset = clip.offset + splitPoint;

              if (clip.audioBuffer) {
                try {
                  firstBuffer = sliceAudioBuffer(clip.audioBuffer, clip.offset, splitPoint);
                  secondBuffer = sliceAudioBuffer(clip.audioBuffer, clip.offset + splitPoint, clip.duration - splitPoint);
                  firstOffset = 0;
                  secondOffset = 0;
                } catch (err) {
                  console.warn('Erro ao particionar AudioBuffer no take', err);
                }
              }

              const firstPart: AudioClip = {
                ...clip,
                id: `${clip.id}-take-part1-${Date.now()}`,
                name: `${clip.name} (A)`,
                duration: Number(splitPoint.toFixed(3)),
                offset: firstOffset,
                audioBuffer: firstBuffer,
                peaks: firstPeaks,
              };

              const secondPart: AudioClip = {
                ...clip,
                id: `${clip.id}-take-part2-${Date.now()}`,
                name: `${clip.name} (B)`,
                startTime: Number(currentTime.toFixed(3)),
                duration: Number((clip.duration - splitPoint).toFixed(3)),
                offset: secondOffset,
                audioBuffer: secondBuffer,
                peaks: secondPeaks,
              };

              const newTakes = [...track.takes];
              const newTakeClips = [...newTakes[tIdx]];
              newTakeClips.splice(takeClipIndex, 1, firstPart, secondPart);
              newTakes[tIdx] = newTakeClips;
              onUpdateTrack({ ...track, takes: newTakes });
              setSelectedClipId(secondPart.id);
            }
            break;
          }
        }
        if (foundTake) break;
      }
    }
  };

  // --- Tool: Delete selected clip(s) ---
  const handleDeleteClip = useCallback(() => {
    if (selectedClipIds.size > 1) {
      showConfirm(
        'Excluir Blocos de Áudio',
        `Remover os ${selectedClipIds.size} clipes selecionados?`,
        () => {
          onCommitHistory?.();
          const updatedTracks = tracks.map((track) => ({
            ...track,
            clips: track.clips.filter((c) => !selectedClipIds.has(c.id)),
          }));
          if (onUpdateTracks) {
            onUpdateTracks(updatedTracks);
          } else {
            updatedTracks.forEach((t) => onUpdateTrack(t));
          }
          setSelectedClipIds(new Set());
          setSelectedClipId(null);
        }
      );
      return;
    }

    if (!selectedClipId) return;
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        showConfirm(
          'Excluir Bloco de Áudio',
          `Remover o clipe "${clip.name}" da trilha?`,
          () => {
            onCommitHistory?.();
            onUpdateTrack({
              ...track,
              clips: track.clips.filter((c) => c.id !== selectedClipId),
            });
            setSelectedClipIds(new Set());
            setSelectedClipId(null);
          }
        );
        break;
      }
    }
  }, [selectedClipId, selectedClipIds, tracks, onCommitHistory, onUpdateTrack, onUpdateTracks, showConfirm]);

  // --- Tool: Copy selected clip to clipboard ---
  const handleCopyClip = useCallback(() => {
    if (!selectedClipId) return;
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        setClipboardClip({ clip, trackId: track.id });
        break;
      }
    }
  }, [selectedClipId, tracks]);

  // --- Tool: Cut selected clip (copy + delete without confirm) ---
  const handleCutClip = useCallback(() => {
    if (!selectedClipId) return;
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        onCommitHistory?.();
        setClipboardClip({ clip, trackId: track.id });
        onUpdateTrack({ ...track, clips: track.clips.filter((c) => c.id !== selectedClipId) });
        setSelectedClipIds(new Set());
        setSelectedClipId(null);
        break;
      }
    }
  }, [selectedClipId, tracks, onCommitHistory, onUpdateTrack]);

  // --- Tool: Paste clipboard clip at playhead on same track ---
  const handlePasteClip = useCallback(() => {
    if (!clipboardClip) return;
    const targetTrack = tracks.find((t) => t.id === clipboardClip.trackId)
      ?? tracks.find((t) => t.id === selectedTrackId)
      ?? tracks[0];
    if (!targetTrack) return;
    onCommitHistory?.();
    const newClip: AudioClip = {
      ...clipboardClip.clip,
      id: `clip-paste-${Date.now()}`,
      name: `${clipboardClip.clip.name} (Cópia)`,
      startTime: currentTime,
      trackId: targetTrack.id,
    };
    onUpdateTrack({ ...targetTrack, clips: [...targetTrack.clips, newClip] });
    setSelectedClipIds(new Set([newClip.id]));
    setSelectedClipId(newClip.id);
  }, [clipboardClip, tracks, selectedTrackId, currentTime, onCommitHistory, onUpdateTrack]);

  // --- Tool: Duplicate selected clip (copy at startTime + duration) ---
  const handleDuplicateClip = useCallback(() => {
    if (!selectedClipId) return;
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        onCommitHistory?.();
        const newClip: AudioClip = {
          ...clip,
          id: `clip-dup-${Date.now()}`,
          name: `${clip.name} (Cópia)`,
          startTime: clip.startTime + clip.duration,
        };
        onUpdateTrack({ ...track, clips: [...track.clips, newClip] });
        setSelectedClipIds(new Set([newClip.id]));
        setSelectedClipId(newClip.id);
        break;
      }
    }
  }, [selectedClipId, tracks, onCommitHistory, onUpdateTrack]);

  // --- Global Keyboard Shortcuts for Clip Editing ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Trava estrita de segurança: nunca disparar se o foco estiver dentro de qualquer campo de texto
      const el = e.target as HTMLElement | null;
      if (
        !el ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable ||
        Boolean(el.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }

      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopyClip();
      } else if (ctrl && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        handleCutClip();
      } else if (ctrl && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePasteClip();
      } else if (ctrl && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateClip();
      } else if (ctrl && e.key.toLowerCase() === 'a') {
        // Ctrl+A = Selecionar todas as faixas
        e.preventDefault();
        const allIds = new Set(tracks.map((t) => t.id));
        setSelectedTrackIds(allIds);
        if (tracks.length > 0) {
          onSelectTrack(tracks[0].id);
          lastSelectedTrackIdRef.current = tracks[0].id;
        }
      } else if (!ctrl && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (selectedClipId || selectedClipIds.size > 0) {
          e.preventDefault();
          handleDeleteClip();
        } else {
          const currentSelected = selectedTrackIdsRef.current;
          const idsToDelete = currentSelected.size > 0
            ? Array.from(currentSelected)
            : selectedTrackId ? [selectedTrackId] : [];

          if (idsToDelete.length > 0) {
            e.preventDefault();
            if (idsToDelete.length === 1) {
              const track = tracks.find((t) => t.id === idsToDelete[0]);
              showConfirm(
                'Excluir Faixa',
                `Remover a faixa "${track?.name || 'selecionada'}"? Blocos e efeitos serão apagados.`,
                () => {
                  if (onDeleteTracks) {
                    onDeleteTracks(idsToDelete);
                  } else {
                    onDeleteTrack(idsToDelete[0]);
                  }
                  setSelectedTrackIds(new Set());
                }
              );
            } else {
              showConfirm(
                'Excluir Faixas Selecionadas',
                `Remover as ${idsToDelete.length} faixas selecionadas? Blocos e efeitos serão apagados.`,
                () => {
                  if (onDeleteTracks) {
                    onDeleteTracks(idsToDelete);
                  } else {
                    idsToDelete.forEach((id) => onDeleteTrack(id));
                  }
                  setSelectedTrackIds(new Set());
                }
              );
            }
          }
        }
      } else if (!ctrl && e.key.toLowerCase() === 'c') {
        // 'C' alone = Split/Cut at playhead (REAPER convention)
        if (selectedClipId) {
          e.preventDefault();
          handleSplitClip();
        }
      } else if (!ctrl && !e.altKey && !e.metaKey && e.key >= '1' && e.key <= '9') {
        // Marcadores de Seções da Timeline: Teclas 1 a 9 saltam instantaneamente o Playhead
        const markerIdx = parseInt(e.key, 10) - 1;
        const targetMarker = activeMarkers[markerIdx];
        if (targetMarker) {
          e.preventDefault();
          onSeek(targetMarker.time);
          audioEngine.onSeek?.(targetMarker.time);
        }
      } else if (e.key === 'Escape') {
        setSelectedClipId(null);
        setSelectedClipIds(new Set());
        setSelectedTrackIds(new Set()); // limpar multi-seleção
      } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        onToggleShortcuts?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCopyClip, handleCutClip, handlePasteClip, handleDuplicateClip, handleDeleteClip, handleSplitClip, selectedClipId, selectedClipIds, selectedTrackId, tracks, onSelectTrack, onDeleteTrack, onDeleteTracks, showConfirm, activeMarkers, onSeek]);

  // --- Audio Upload to Track ---
  const triggerAudioUpload = (trackId: string) => {
    targetUploadTrackIdRef.current = trackId;
    if (fileInputRef.current) fileInputRef.current.click();
  };

  const handleAudioFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const trackId = targetUploadTrackIdRef.current;
    if (!file || !trackId) return;

    try {
      const { buffer, peaks } = await audioEngine.decodeAudioFile(file);
      const storageUrl = await uploadAudioToStorage(file, file.name);

      const track = tracks.find((t) => t.id === trackId);
      if (!track) return;

      const newClip: AudioClip = {
        id: `clip-${Date.now()}`,
        trackId: track.id,
        name: file.name.replace(/\.[^/.]+$/, ''),
        startTime: currentTime,
        duration: buffer.duration,
        offset: 0,
        audioBuffer: buffer,
        audioUrl: storageUrl || undefined,
        peaks,
      };

      onUpdateTrack({
        ...track,
        clips: [...track.clips, newClip],
      });
      showAlert('Áudio Importado', `Arquivo "${file.name}" carregado com sucesso na faixa!`, 'success');
    } catch (err: any) {
      showAlert('Erro na Importação', `Não foi possível carregar o arquivo de áudio: ${err.message || err}`, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- Context Menu Triggers ---
  const handleOpenContextMenu = (e: React.MouseEvent, track: AudioTrack) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedTrackIdsRef.current.has(track.id)) {
      setSelectedTrackIds(new Set([track.id]));
      lastSelectedTrackIdRef.current = track.id;
    }
    onSelectTrack(track.id);
    setContextMenuState({
      track,
      position: { x: e.clientX, y: e.clientY },
    });
  };

  const handleTimelineContextMenu = (e: React.MouseEvent) => {
    if (hasDraggedMarqueeRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    // Se clicar dentro de uma linha de faixa ou bloco de áudio, o onContextMenu correspondente já tratou
    if ((e.target as HTMLElement).closest('.track-row-item')) return;
    if ((e.target as HTMLElement).closest('.audio-clip-block')) return;

    // Se o clique direito ocorreu em qualquer altura das faixas existentes, abre propriedades da respectiva faixa
    if (timelineContainerRef.current) {
      const containerRect = timelineContainerRef.current.getBoundingClientRect();
      const relativeY = e.clientY - containerRect.top + timelineContainerRef.current.scrollTop - 32;

      let accumulatedHeight = isMetronomeActive ? 68 : 0;
      if (isMetronomeActive && relativeY >= 0 && relativeY < 68) {
        return; // Faixa dedicada do metrônomo (não é uma faixa comum de áudio)
      }
      if (videoTrack) {
        if (relativeY >= accumulatedHeight && relativeY < accumulatedHeight + 54) {
          return; // Faixa dedicada de vídeo
        }
        accumulatedHeight += 54;
      }
      for (const track of tracks) {
        const h = getTrackHeight(track.id);
        if (relativeY >= accumulatedHeight && relativeY < accumulatedHeight + h) {
          handleOpenContextMenu(e, track);
          return;
        }
        accumulatedHeight += h;
      }
    }

    // Apenas no espaço vazio abaixo de todas as faixas existentes, abre modal de nova faixa
    setIsAddTrackOpen(true);
  };

  return (
    <div
      className="flex-1 flex flex-col bg-zinc-950 overflow-hidden relative select-none"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Hidden file input for audio uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleAudioFileInputChange}
      />

      {/* ─── Unified Studio Top Bar ─── */}
      <Toolbar
        projectName={projectName}
        projectMode={projectMode}
        onBackToVS={onBackToVS}
        onGoHome={onGoHome}
        layoutMode={layoutMode}
        onChangeLayout={onChangeLayout}
        currentTime={currentTime}
        isPlaying={isPlaying}
        isRecording={isRecording}
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onToggleRecord={onToggleRecord}
        bpm={bpm}
        onChangeBpm={onChangeBpm}
        isMetronomeActive={isMetronomeActive}
        onToggleMetronome={onToggleMetronome}
        isCountInActive={isCountInActive}
        onToggleCountIn={onToggleCountIn}
        countInBeat={countInBeat}
        onSeek={onSeek}
        onUndo={onUndo}
        onRedo={onRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        isLoopActive={isLoopActive}
        onToggleLoop={() => setIsLoopActive((v) => !v)}
        // Clip edit tools & snapping
        selectedClipId={selectedClipId}
        onSplitClip={handleSplitClip}
        onDeleteClip={handleDeleteClip}
        onSnapToPreviousClip={handleSnapToPreviousClip}
        onSnapToPlayhead={handleSnapToPlayhead}
        isSnapEnabled={isSnapEnabled}
        onToggleSnap={() => setIsSnapEnabled((v) => !v)}
        // Zoom & View
        pixelsPerSecond={pixelsPerSecond}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetZoom={handleResetZoom}
        defaultTrackHeight={defaultTrackHeight}
        onTrackHeightZoomIn={handleTrackHeightZoomIn}
        onTrackHeightZoomOut={handleTrackHeightZoomOut}
        onResetTrackHeight={() => {
          setDefaultTrackHeight(96);
          setTrackHeights({});
        }}
        isGridVisible={isGridVisible}
        onToggleGrid={onToggleGrid}
        // Track Management
        clipboardClip={clipboardClip}
        onCreateGroup={handleCreateGroup}
        onAddTrack={() => {
          setAddTrackModalMode('track');
          setAddTrackTargetGroupId(undefined);
          setIsAddTrackOpen(true);
        }}
        // Video Sync
        onOpenVideoSync={() => {
          if (videoTrack) {
            onUpdateVideoTrack?.({ ...videoTrack, isVisible: !videoTrack.isVisible });
          } else {
            setIsVideoModalOpen(true);
          }
        }}
        onOpenImportVideo={() => setIsVideoModalOpen(true)}
        hasVideoTrack={Boolean(videoTrack)}
        isVideoMonitorVisible={Boolean(videoTrack?.isVisible)}
      />

      {/* Main Timeline Viewport */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {leftPanel}

        {/* Left: Track Headers Column */}
        <div
          style={{ width: `${trackHeaderWidth}px` }}
          className="flex flex-col flex-shrink-0 bg-zinc-950 z-20 shadow-lg border-r border-zinc-800"
        >
          <div className="h-8 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between px-3">
            <span className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase">
              Faixas / Canais
            </span>
            <button
              onClick={() => {
                setAddTrackModalMode('track');
                setAddTrackTargetGroupId(undefined);
                setIsAddTrackOpen(true);
              }}
              className="text-zinc-400 hover:text-white p-0.5 transition-colors cursor-pointer"
              title="Adicionar Faixa"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Section Markers Lane Left Header (20px high in Zinc) */}
          <div className="h-5 bg-zinc-950 border-b border-zinc-900 flex items-center justify-between px-2 text-[9px] font-mono text-zinc-500 uppercase tracking-wider select-none flex-shrink-0">
            <span className="flex items-center gap-1.5">
              <Bookmark className="w-2.5 h-2.5 text-zinc-400" />
              <span>Marcadores</span>
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[8px] text-zinc-600 font-bold">1–9</span>
              <button
                onClick={handleAddMarkerAtPlayhead}
                className="ml-1 w-4 h-4 flex items-center justify-center rounded bg-zinc-800 hover:bg-indigo-600/60 border border-zinc-700 hover:border-indigo-500/60 text-zinc-400 hover:text-white transition-all"
                title="Adicionar marcador na posição atual do playhead (ou duplo clique na lane)"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>

          {/* Track Headers List — synchronized scroll with timeline lanes */}
          <div
            ref={trackHeadersRef}
            className="flex-1 overflow-y-auto overflow-x-hidden"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}
            onScroll={handleHeadersScroll}
            onContextMenu={(e) => {
              if ((e.target as HTMLElement).closest('.track-header-item')) return;
              e.preventDefault();
              setIsAddTrackOpen(true);
            }}
          >
            {/* Metronome Track Header (exibido apenas quando metrônomo ativado) */}
            {isMetronomeActive && (
              <div
                style={{ height: '68px' }}
                className="track-header-item border-b border-cyan-800/50 bg-gradient-to-r from-cyan-950/40 to-zinc-950 flex flex-col justify-between p-2 flex-shrink-0 relative select-none"
              >
                {/* Header row */}
                <div className="flex items-center justify-between min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MetronomeIcon className="w-3.5 h-3.5 text-cyan-400 animate-pulse flex-shrink-0" />
                    <span className="text-xs font-bold text-cyan-300 truncate">Metrônomo</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        const next = !isMetronomeMuted;
                        setIsMetronomeMuted(next);
                        audioEngine.setMetronomeMute(next);
                      }}
                      className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all ${
                        isMetronomeMuted ? 'bg-rose-600 text-white border-rose-500 shadow-sm' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
                      }`}
                      title="Mute do Metrônomo"
                    >M</button>
                    <button
                      onClick={() => {
                        const next = !isMetronomeSoloed;
                        setIsMetronomeSoloed(next);
                        audioEngine.setMetronomeSolo(next);
                      }}
                      className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all ${
                        isMetronomeSoloed ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-sm' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
                      }`}
                      title="Solo do Metrônomo"
                    >S</button>
                    <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-cyan-950/80 text-cyan-400 border border-cyan-800/60 uppercase tracking-widest font-black">
                      4/4
                    </span>
                  </div>
                </div>

                {/* Controles exclusivos: Volume e Pan */}
                <div className="grid grid-cols-2 gap-2 mt-1 bg-zinc-950/70 p-1.5 rounded-lg border border-cyan-900/30">
                  {/* Volume Slider */}
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center justify-between text-[8px] font-mono text-zinc-400">
                      <span className="font-bold text-cyan-400/80">VOL</span>
                      <span className="text-zinc-300">{Math.round(metronomeVol * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.02"
                      value={metronomeVol}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setMetronomeVol(val);
                        audioEngine.setMetronomeVolume(val);
                      }}
                      className="mixer-slider-cyan w-full"
                      title="Volume do Metrônomo"
                    />
                  </div>

                  {/* Pan Slider */}
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center justify-between text-[8px] font-mono text-zinc-400">
                      <span className="font-bold text-cyan-400/80">PAN</span>
                      <span className="text-zinc-300">
                        {metronomePan === 0 ? 'C' : metronomePan > 0 ? `R${Math.round(metronomePan * 100)}` : `L${Math.abs(Math.round(metronomePan * 100))}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.05"
                      value={metronomePan}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setMetronomePan(val);
                        audioEngine.setMetronomePan(val);
                      }}
                      onDoubleClick={() => {
                        setMetronomePan(0);
                        audioEngine.setMetronomePan(0);
                      }}
                      className="mixer-slider-cyan w-full"
                      title="Pan do Metrônomo (Duplo clique para Centro)"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Video Track Header (apenas se houver vídeo vinculado ao projeto) */}
            {videoTrack && (
              <VideoTrackHeader
                videoTrack={videoTrack}
                onUpdateVideoTrack={(vt) => onUpdateVideoTrack?.(vt)}
                onRemoveVideoTrack={() => {
                  videoSyncEngine.setVideoTrack(null);
                  onUpdateVideoTrack?.(undefined);
                }}
                onOpenImportModal={() => setIsVideoModalOpen(true)}
                onToggleMonitorVisibility={() => onUpdateVideoTrack?.({ ...videoTrack, isVisible: !videoTrack.isVisible })}
                height={54}
              />
            )}

            {visualItems.map((item) => {
              if (item.type === 'group-header') {
                return (
                  <div
                    key={`gh-${item.group.id}`}
                    style={{ height: '36px' }}
                    className="border-b border-zinc-800 bg-zinc-900/90 hover:bg-zinc-900 flex items-center justify-between px-2.5 flex-shrink-0 relative select-none transition-colors group cursor-pointer"
                    onClick={() => toggleGroupCollapse(item.group.id)}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleGroupCollapse(item.group.id);
                        }}
                        className="p-0.5 text-zinc-400 hover:text-white rounded transition-colors"
                        title={item.isCollapsed ? 'Expandir grupo de faixas' : 'Recolher grupo de faixas'}
                      >
                        {item.isCollapsed ? (
                          <ChevronRight size={14} className="text-zinc-400" />
                        ) : (
                          <ChevronDown size={14} className="text-violet-400" />
                        )}
                      </button>

                      {/* Cor do grupo - Clicável para abrir edição de cor e nome */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEditGroup(item.group);
                        }}
                        className="w-3 h-3 rounded-xs shrink-0 hover:scale-125 transition-transform cursor-pointer border border-white/20"
                        style={{ backgroundColor: item.group.color }}
                        title="Clique para editar cor e nome do grupo"
                      />

                      {/* Nome do grupo - Duplo clique para editar */}
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          handleOpenEditGroup(item.group);
                        }}
                        className="text-xs font-bold text-white truncate max-w-[110px] cursor-pointer hover:text-violet-300 transition-colors"
                        title={`${item.group.name} (Duplo clique para editar)`}
                      >
                        {item.group.name}
                      </span>
                      <span className="text-[9px] font-mono text-zinc-400 bg-zinc-800 px-1 py-0.2 rounded shrink-0">
                        {item.group.trackIds.length}
                      </span>
                    </div>

                    {/* Group quick actions */}
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {/* Adicionar faixa ao grupo */}
                      <button
                        onClick={() => {
                          setAddTrackTargetGroupId(item.group.id);
                          setAddTrackModalMode('track');
                          setIsAddTrackOpen(true);
                        }}
                        className="w-4 h-4 flex items-center justify-center rounded text-[8px] font-black bg-zinc-800 text-violet-400 hover:text-white hover:bg-violet-600/50 border border-violet-700/60 transition-colors"
                        title={`Adicionar faixa dentro de "${item.group.name}"`}
                      >
                        <Plus size={11} />
                      </button>

                      {/* Editar nome e cor do grupo */}
                      <button
                        onClick={() => handleOpenEditGroup(item.group)}
                        className="w-4 h-4 flex items-center justify-center rounded text-[8px] bg-zinc-800 text-zinc-400 hover:text-violet-300 hover:bg-violet-600/30 border border-zinc-700/60 transition-colors"
                        title="Editar nome e cor do grupo"
                      >
                        <Pencil size={9} />
                      </button>

                      {/* Mute em todas as faixas do grupo */}
                      <button
                        onClick={() => handleGroupMute(item.group.trackIds)}
                        className="w-4 h-4 flex items-center justify-center rounded text-[8px] font-black bg-zinc-800 text-zinc-400 hover:text-rose-400 border border-zinc-700/60 transition-colors"
                        title="Mute em todas as faixas do grupo"
                      >
                        M
                      </button>

                      {/* Solo em todas as faixas do grupo */}
                      <button
                        onClick={() => handleGroupSolo(item.group.trackIds)}
                        className="w-4 h-4 flex items-center justify-center rounded text-[8px] font-black bg-zinc-800 text-zinc-400 hover:text-amber-400 border border-zinc-700/60 transition-colors"
                        title="Solo em todas as faixas do grupo"
                      >
                        S
                      </button>

                      {/* Excluir/Desagrupar Grupo */}
                      <button
                        onClick={() => handlePromptDeleteGroup(item.group)}
                        className="w-4 h-4 flex items-center justify-center rounded text-[8px] bg-zinc-800 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/20 border border-zinc-700/60 transition-colors"
                        title="Opções de exclusão do grupo"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                );
              }

              const track = item.track;
              const h = getTrackHeight(track.id);
              const isTrackSelected = selectedTrackIds.has(track.id) || (selectedTrackIds.size === 0 && track.id === selectedTrackId);
              return (
                <React.Fragment key={track.id}>
                  <div
                    style={{ height: `${h}px` }}
                    className={`track-header-item relative flex flex-col justify-between transition-all ${
                      dragOverTrackId === track.id ? 'ring-2 ring-inset ring-indigo-400' : ''
                    }`}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                    onDragEnd={handleTrackDragEnd}
                  >
                    {/* Left indicator for grouped tracks */}
                    {item.isInGroup && (
                      <div
                        className="absolute left-0 top-0 bottom-0 w-1 z-10 pointer-events-none"
                        style={{ backgroundColor: item.group?.color || '#8b5cf6' }}
                      />
                    )}
                    {/* Drag-over indicator bar */}
                    {dragOverTrackId === track.id && (
                      <div className="absolute top-0 left-0 right-0 h-0.5 bg-indigo-400 z-10 pointer-events-none" />
                    )}
                    <div className="w-full h-full min-h-0 overflow-hidden">
                      <TrackHeader
                        track={track}
                        trackIndex={tracks.findIndex(t => t.id === track.id) + 1}
                        height={h}
                        isSelected={isTrackSelected}
                        isDragging={dragSrcIdRef.current === track.id}
                        onSelect={(e) => handleTrackClick(e, track.id)}
                        onUpdateTrack={onUpdateTrack}
                        onDeleteTrack={onDeleteTrack}
                        onOpenPlugins={onOpenPlugins}
                        onOpenVI={onOpenVI}
                        onContextMenu={handleOpenContextMenu}
                        onDragStart={handleTrackDragStart}
                        isActive={isPlaying || isRecording}
                        takesCount={track.takes?.length}
                        isTakesExpanded={expandedTakeTrackIds.has(track.id)}
                        onToggleTakes={() => toggleTakeLanes(track.id)}
                      />
                    </div>
                    {/* Track Height Resize Handle (específico para esta faixa) */}
                    <div
                      onMouseDown={(e) => handleTrackResizeMouseDown(e, track.id)}
                      onDoubleClick={() => setTrackHeights((prev) => {
                        const next = { ...prev };
                        delete next[track.id];
                        return next;
                      })}
                      className="absolute -bottom-1 left-0 right-0 h-2 cursor-row-resize flex items-center justify-center transition-colors group z-20 hover:bg-indigo-500/40"
                      title={`Arraste para ajustar altura DESTA faixa (${h}px) — duplo clique para restaurar`}
                    >
                      <div className="w-10 h-0.5 rounded-full bg-transparent group-hover:bg-indigo-400 transition-colors" />
                    </div>
                  </div>

                  {/* Secondary Take Lanes Sub-Headers in Left Column */}
                  {expandedTakeTrackIds.has(track.id) && track.takes?.map((takeClips, takeIdx) => (
                    <div
                      key={`take-hdr-${track.id}-${takeIdx}`}
                      style={{ height: '36px' }}
                      className="border-b border-dashed border-zinc-900/60 bg-zinc-950/70 flex items-center justify-between px-3 text-[9px] font-mono text-zinc-400 select-none flex-shrink-0"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-600 flex-shrink-0" />
                        <span className="font-semibold text-zinc-300 truncate">Take {takeIdx + 1}</span>
                        <span className="text-[8px] text-zinc-600">({takeClips.length})</span>
                      </div>
                      <span className="text-[8px] text-zinc-600 font-mono">Secundária</span>
                    </div>
                  ))}
                </React.Fragment>
              );
            })}
            {/* Empty zone: right-click hint */}
            {tracks.length > 0 || visualItems.length > 0 ? (
              <div
                className="h-8 flex items-center justify-center text-[10px] text-neutral-700 cursor-default"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setAddTrackModalMode('track');
                  setAddTrackTargetGroupId(undefined);
                  setIsAddTrackOpen(true);
                }}
              >
                Clique direito para adicionar faixa
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center text-zinc-500 gap-2.5 my-auto">
                <span className="text-xs font-medium text-neutral-400">Nenhuma faixa na sessão</span>
                <button
                  type="button"
                  onClick={() => {
                    setAddTrackModalMode('track');
                    setAddTrackTargetGroupId(undefined);
                    setIsAddTrackOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                >
                  <Plus size={13} /> Adicionar Faixa
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Track Column Width Resizer Divider */}
        <div
          onMouseDown={handleWidthResizeMouseDown}
          onDoubleClick={() => setTrackHeaderWidth(290)}
          className="w-1 hover:w-1.5 bg-zinc-800 hover:bg-cyan-500/80 cursor-col-resize flex-shrink-0 transition-all z-20"
          title="Arraste para ajustar largura da coluna de faixas (duplo clique para 290px)"
        />

        {/* Right: Scrollable Timeline Grid */}
        <div
          ref={timelineContainerRef}
          onScroll={handleTimelineScroll}
          onContextMenu={handleTimelineContextMenu}
          onMouseDown={(e) => {
            if (e.button === 2) {
              isRightDraggingRef.current = true;
              rightDragStartRef.current = { x: e.clientX, y: e.clientY };
              hasDraggedMarqueeRef.current = false;
            } else if (e.button === 0 && !e.ctrlKey && !e.metaKey) {
              const target = e.target as HTMLElement;
              if (!target.closest('.audio-clip-block') && !target.closest('button') && !target.closest('input')) {
                setSelectedClipIds(new Set());
                setSelectedClipId(null);
              }
            }
          }}
          className="flex-1 flex flex-col overflow-auto relative bg-zinc-950"
        >
          {/* Time Ruler with Drag Scrubbing */}
          <div
            ref={rulerRef}
            onMouseDown={handleRulerMouseDown}
            className="h-8 bg-zinc-900/95 border-b border-zinc-800 sticky top-0 z-20 cursor-ew-resize relative select-none shadow-sm flex-shrink-0"
            style={{ width: `${timelineWidth}px` }}
            title="Arraste ou clique para mover o marcador | Role o scroll do mouse para Zoom In/Out"
          >
            {/* Bar & Second Marks */}
            {Array.from({ length: totalBars }).map((_, barIdx) => {
              const xPos = barIdx * secondsPerBar * pixelsPerSecond;
              return (
                <div
                  key={barIdx}
                  className="absolute top-0 bottom-0 border-l border-zinc-800/90 pl-1 flex items-center text-[10px] font-mono text-zinc-400 pointer-events-none"
                  style={{ left: `${xPos}px` }}
                >
                  <span className="font-bold text-zinc-300">{barIdx + 1}</span>
                  <span className="text-[8px] text-zinc-500 ml-1.5">
                    {(barIdx * secondsPerBar).toFixed(0)}s
                  </span>
                </div>
              );
            })}

            {/* ── Loop Region Overlay ─── */}
            {isLoopActive && (
              <>
                {/* Shaded region */}
                <div
                  className="absolute top-0 bottom-0 bg-violet-500/20 border-x border-violet-500/60 pointer-events-none z-10"
                  style={{
                    left: `${loopStart * pixelsPerSecond}px`,
                    width: `${(loopEnd - loopStart) * pixelsPerSecond}px`,
                  }}
                />
                {/* Loop label */}
                <div
                  className="absolute top-1 text-[9px] font-bold text-violet-300 bg-violet-900/80 px-1.5 py-0.5 rounded pointer-events-none z-20 select-none"
                  style={{ left: `${loopStart * pixelsPerSecond + 4}px` }}
                >
                  LOOP {(loopEnd - loopStart).toFixed(1)}s
                </div>
                {/* Start handle */}
                <div
                  onMouseDown={(e) => handleLoopRegionMouseDown(e, 'start')}
                  className="absolute top-0 bottom-0 w-2 cursor-ew-resize z-30 group"
                  style={{ left: `${loopStart * pixelsPerSecond - 4}px` }}
                  title="Arrastar início do loop"
                >
                  <div className="w-1.5 h-full bg-violet-400 group-hover:bg-violet-300 rounded-sm mx-auto transition-colors" />
                </div>
                {/* Move handle (center drag) */}
                <div
                  onMouseDown={(e) => handleLoopRegionMouseDown(e, 'move')}
                  className="absolute top-0 h-3 cursor-grab active:cursor-grabbing z-25"
                  style={{
                    left: `${loopStart * pixelsPerSecond + 8}px`,
                    width: `${Math.max(0, (loopEnd - loopStart) * pixelsPerSecond - 16)}px`,
                  }}
                  title="Arrastar região de loop"
                />
                {/* End handle */}
                <div
                  onMouseDown={(e) => handleLoopRegionMouseDown(e, 'end')}
                  className="absolute top-0 bottom-0 w-2 cursor-ew-resize z-30 group"
                  style={{ left: `${loopEnd * pixelsPerSecond - 4}px` }}
                  title="Arrastar fim do loop"
                >
                  <div className="w-1.5 h-full bg-violet-400 group-hover:bg-violet-300 rounded-sm mx-auto transition-colors" />
                </div>
              </>
            )}

            {/* ── Ruler Playhead Marker Knob & Line ─── */}
            <div
              ref={rulerPlayheadRef}
              className="absolute top-0 bottom-0 pointer-events-none z-30"
              style={{ left: 0, transform: `translateX(${currentTime * pixelsPerSecond}px)` }}
            >
              <div className="w-3.5 h-3.5 bg-red-500 rotate-45 -ml-[6.5px] -mt-1 shadow-sm border border-zinc-300/40 pointer-events-none" />
              <div className="w-px h-full bg-red-500/80 pointer-events-none" />
            </div>
          </div>

          {/* Section Markers Lane (20px high in Zinc) */}
          <div
            className="h-5 bg-zinc-950 border-b border-zinc-900 sticky top-8 z-20 relative select-none cursor-default flex-shrink-0 overflow-hidden"
            style={{ width: `${timelineWidth}px` }}
            title="Use o botão '+' no painel esquerdo ou o menu de contexto da faixa para adicionar marcadores"
          >
            {activeMarkers.map((marker, idx) => (
              <div
                key={marker.id}
                onClick={(e) => {
                  e.stopPropagation();
                  handleMarkerClick(marker);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRemoveMarker(marker.id);
                }}
                className="timeline-marker-badge absolute top-0.5 bottom-0.5 bg-zinc-900 border border-zinc-850 text-zinc-300 font-mono text-[9px] px-1.5 py-0.5 rounded cursor-pointer hover:border-zinc-700 hover:text-white flex items-center gap-1 shadow-xs transition-colors z-25 group"
                style={{ left: `${marker.time * pixelsPerSecond}px` }}
                title={`${marker.name} (${marker.time.toFixed(1)}s) — Atalho '${idx + 1}' para saltar | Botão direito para remover`}
              >
                <span className="text-[8px] font-bold text-zinc-500 group-hover:text-zinc-300">{idx + 1}.</span>
                <span className="truncate max-w-[85px]">{marker.name}</span>
              </div>
            ))}
          </div>


          {/* Track Lanes Container — Full height grid background */}
          <div
            onClick={handleTimelineLaneClick}
            className="flex-1 relative cursor-crosshair min-h-[calc(100%-2rem)]"
            style={{ width: `${timelineWidth}px` }}
          >
            {/* Grid beat & bar lines background (Subtle dark gray vertical guide lines) */}
            {(isGridVisible ?? true) && (
              <div className="absolute inset-0 pointer-events-none min-h-full flex overflow-hidden">
                {Array.from({ length: totalBars }).map((_, barIdx) => {
                  const xPos = barIdx * secondsPerBar * pixelsPerSecond;
                  const isEvenBar = barIdx % 2 === 0;
                  return (
                    <React.Fragment key={barIdx}>
                      {/* Alternate Bar Column Subtle Tint for visual depth */}
                      {isEvenBar && (
                        <div
                          className="absolute top-0 bottom-0 bg-zinc-900/[0.22] pointer-events-none"
                          style={{
                            left: `${xPos}px`,
                            width: `${secondsPerBar * pixelsPerSecond}px`,
                          }}
                        />
                      )}
                      {/* Major Bar Line (cinza escuro sutil) */}
                      <div
                        className="absolute top-0 bottom-0 border-l border-zinc-800/80 pointer-events-none z-0"
                        style={{ left: `${xPos}px` }}
                      />
                      {/* Beat subdivisions within bar (cinza escuro suave) */}
                      {Array.from({ length: beatsPerBar - 1 }).map((_, beatIdx) => {
                        const beatX = xPos + (beatIdx + 1) * secondsPerBeat * pixelsPerSecond;
                        return (
                          <div
                            key={`beat-${barIdx}-${beatIdx}`}
                            className="absolute top-0 bottom-0 border-l border-zinc-900/80 pointer-events-none z-0"
                            style={{ left: `${beatX}px` }}
                          />
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {/* Magnetic Anchor Guideline (Glowing Cyan Line when Snapped) */}
            {snapGuideX !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-30 pointer-events-none shadow-[0_0_12px_rgba(6,182,212,1)]"
                style={{ left: `${snapGuideX}px` }}
              >
                <div className="sticky top-2 left-1.5 px-2 py-0.5 bg-cyan-500 text-neutral-950 font-bold font-mono text-[9px] rounded shadow-lg whitespace-nowrap">
                  ⚓ {snapLabel || 'Âncora'}
                </div>
              </div>
            )}

            {/* Playhead Vertical Line — position driven by DOM ref (zero React re-renders during playback) */}
            <div
              ref={playheadRef}
              onMouseDown={handleRulerMouseDown}
              className="absolute top-0 bottom-0 w-px bg-red-500 z-30 cursor-ew-resize shadow-[0_0_8px_rgba(239,68,68,0.7)]"
              style={{ left: 0, transform: `translateX(${currentTime * pixelsPerSecond}px)` }}
            >
              {/* Playhead Top Knob Indicator */}
              <div
                className="w-3.5 h-3.5 bg-red-500 rotate-45 -ml-[6.5px] -mt-1.5 shadow-sm rounded-xs cursor-ew-resize transition-transform hover:scale-110 border border-zinc-300/40"
                title="Marcador de reprodução"
              />
            </div>

            {/* Metronome Track Lane (exibida apenas quando metrônomo ativado) */}
            {isMetronomeActive && (
              <div
                style={{ height: '68px', width: `${timelineWidth}px` }}
                className="border-b border-zinc-900 bg-cyan-500/5 relative overflow-hidden flex items-center select-none"
              >
                {/* Rhythmic beat pulses visualization along timeline */}
                {Array.from({ length: totalBars }).map((_, barIdx) => {
                  const barX = barIdx * secondsPerBar * pixelsPerSecond;
                  return (
                    <div
                      key={`metro-bar-${barIdx}`}
                      className="absolute top-0 bottom-0 flex items-center"
                      style={{ left: `${barX}px`, width: `${secondsPerBar * pixelsPerSecond}px` }}
                    >
                      {/* Beat 1 Accent Marker */}
                      <div className="absolute left-1 top-2 bottom-2 flex flex-col items-center justify-between py-1 border-l-2 border-cyan-400/60 pl-1 pointer-events-none">
                        <span className="text-[8px] font-mono font-bold text-cyan-300">▲ {barIdx + 1}</span>
                        <span className="text-[7.5px] font-mono text-cyan-500/80">ACCENT</span>
                      </div>

                      {/* Beats 2, 3, 4 Dots */}
                      {Array.from({ length: beatsPerBar - 1 }).map((_, beatIdx) => {
                        const beatX = (beatIdx + 1) * secondsPerBeat * pixelsPerSecond;
                        return (
                          <div
                            key={`metro-beat-${barIdx}-${beatIdx}`}
                            className="absolute top-1/2 -translate-y-1/2 flex flex-col items-center gap-1 pointer-events-none"
                            style={{ left: `${beatX}px` }}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-500/20 text-zinc-500" />
                            <span className="text-[7px] font-mono text-zinc-500">{beatIdx + 2}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Video Sync Track Lane */}
            {videoTrack && (
              <VideoTimelineLane
                videoTrack={videoTrack}
                onUpdateVideoTrack={(vt) => onUpdateVideoTrack?.(vt)}
                onOpenMonitor={() => onUpdateVideoTrack?.({ ...videoTrack, isVisible: true })}
                pixelsPerSecond={pixelsPerSecond}
                timelineWidth={timelineWidth}
                height={54}
              />
            )}

            {/* Track Rows & Group Lanes */}
            {visualItems.map((item) => {
              if (item.type === 'group-header') {
                return (
                  <div
                    key={`gl-${item.group.id}`}
                    style={{
                      height: '36px',
                      width: `${timelineWidth}px`,
                      backgroundColor: `${item.group.color}14`,
                    }}
                    className="border-b border-zinc-800/80 relative flex items-center overflow-hidden select-none cursor-pointer group hover:bg-white/[0.04] transition-colors"
                    onClick={() => toggleGroupCollapse(item.group.id)}
                    title={item.isCollapsed ? 'Grupo recolhido — clique para expandir faixas' : 'Clique para recolher grupo de faixas'}
                  >
                    {/* Mini summary pills of clips in this group */}
                    {tracks
                      .filter((t) => item.group.trackIds.includes(t.id))
                      .flatMap((t) => t.clips.map((c) => ({ ...c, trackColor: t.color })))
                      .map((clip) => {
                        const left = clip.startTime * pixelsPerSecond;
                        const width = Math.max(16, clip.duration * pixelsPerSecond);
                        return (
                          <div
                            key={`mini-clip-${clip.id}`}
                            className="absolute top-1.5 bottom-1.5 opacity-40 rounded-sm border border-zinc-800/40 text-[8px] font-mono text-zinc-300 font-medium truncate flex items-center shadow-xs px-1.5"
                            style={{
                              left: `${left}px`,
                              width: `${width}px`,
                              backgroundColor: clip.trackColor || item.group.color,
                            }}
                            title={`${clip.name} (${clip.duration.toFixed(1)}s)`}
                          >
                            <span className="truncate">{clip.name}</span>
                          </div>
                        );
                      })}
                    {item.isCollapsed && (
                      <div className="absolute right-4 text-[10px] text-zinc-400 font-mono bg-zinc-950/80 px-2 py-0.5 rounded border border-zinc-900 pointer-events-none">
                        {item.group.trackIds.length} faixas recolhidas (áudio ativo)
                      </div>
                    )}
                  </div>
                );
              }

              const track = item.track;
              const h = getTrackHeight(track.id);
              const waveformHeight = Math.max(20, h - 36);
              const isTrackSelected = selectedTrackIds.has(track.id) || (selectedTrackIds.size === 0 && track.id === selectedTrackId);
              return (
                <React.Fragment key={track.id}>
                  <div
                    onClick={(e) => handleTrackClick(e, track.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleOpenContextMenu(e, track);
                  }}
                  className={`track-row-item border-b relative transition-all duration-150 ${
                    isTrackSelected
                      ? 'border-zinc-700/80'
                      : 'border-zinc-800/60 hover:bg-zinc-900/10'
                  }`}
                  style={{
                    height: `${h}px`,
                    backgroundColor: isTrackSelected ? `${track.color}14` : undefined,
                  }}
                >
                  {/* Selected Track subtle left accent indicator stripe */}
                  {isTrackSelected && (
                    <div
                      className="absolute left-0 top-0 bottom-0 w-1 pointer-events-none z-10"
                      style={{ backgroundColor: track.color }}
                    />
                  )}

                  {/* Audio Upload Drop/Click Overlay if track has no clips */}
                  {track.clips.length === 0 && !(isRecording && track.isArmed) && (
                    <button
                      onClick={() => triggerAudioUpload(track.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleOpenContextMenu(e, track);
                      }}
                      className="absolute inset-3 border-2 border-dashed border-zinc-800 hover:border-zinc-700 rounded-xl flex items-center justify-center gap-2 text-xs text-zinc-500 hover:text-zinc-300 transition-all bg-zinc-900/30 group"
                    >
                      <Upload className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform" />
                      <span>Clique para carregar áudio (.wav, .mp3) ou clique com botão direito para ferramentas</span>
                    </button>
                  )}

                  {/* Audio Clips */}
                  {track.clips.map((clip) => {
                    const clipLeft = clip.startTime * pixelsPerSecond;
                    const clipWidth = Math.max(36, clip.duration * pixelsPerSecond);
                    const isClipSelected = selectedClipIds.has(clip.id) || clip.id === selectedClipId;

                    return (
                      <div
                        key={clip.id}
                        data-clip-id={clip.id}
                        onMouseDown={(e) => handleClipMouseDown(e, clip, track.id)}
                        onContextMenu={(e) => {
                          if (hasDraggedMarqueeRef.current) {
                            e.preventDefault();
                            e.stopPropagation();
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          handleOpenContextMenu(e, track);
                        }}
                        className={`audio-clip-block group absolute top-1 bottom-1 rounded-md overflow-hidden cursor-grab active:cursor-grabbing border border-zinc-800/80 bg-zinc-900/50 backdrop-blur-sm shadow-md transition-all duration-150 select-none flex flex-col justify-between ${
                          isClipSelected
                            ? 'ring-2 ring-indigo-400 border-indigo-400 shadow-xl brightness-110 z-20'
                            : 'hover:border-zinc-700/80 hover:shadow-lg'
                        }`}
                        style={{
                          left: `${clipLeft}px`,
                          width: `${clipWidth}px`,
                          background: `linear-gradient(180deg, ${track.color}14 0%, rgba(24, 24, 27, 0.65) 100%)`,
                        }}
                      >
                        {/* ── Borda Superior Fina e Nítida ── */}
                        <div
                          className="absolute top-0 left-0 right-0 h-px pointer-events-none z-30 bg-white/10"
                        />

                        {/* ── Alças de Seleção / Manipulação Orgânicas Arredondadas ── */}
                        {/* Alça Esquerda */}
                        <div
                          className="absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-6 rounded-full bg-zinc-700/60 group-hover:bg-zinc-400 transition-all z-30 cursor-ew-resize opacity-60 group-hover:opacity-100 flex items-center justify-center pointer-events-none"
                          title="Alça de início da faixa"
                        >
                          <div className="w-0.5 h-2.5 rounded-full bg-white/80" />
                        </div>

                        {/* Alça Direita */}
                        <div
                          className="absolute right-1 top-1/2 -translate-y-1/2 w-1.5 h-6 rounded-full bg-zinc-700/60 group-hover:bg-zinc-400 transition-all z-30 cursor-ew-resize opacity-60 group-hover:opacity-100 flex items-center justify-center pointer-events-none"
                          title="Alça de fim da faixa"
                        >
                          <div className="w-0.5 h-2.5 rounded-full bg-white/80" />
                        </div>

                        {/* ── Barra de Título do Clip (Ableton Live Style: Monoespaçada e Minúscula) ── */}
                        <div
                          className="h-4.5 px-2 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/70 select-none z-10 transition-colors flex-shrink-0"
                          style={{
                            backdropFilter: 'blur(8px)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-1">
                            <span
                              className="w-1.5 h-1.5 rounded-full flex-shrink-0 opacity-80"
                              style={{ backgroundColor: track.color }}
                            />
                            <span className="truncate font-mono text-[10px] text-zinc-400 lowercase group-hover:text-zinc-200 transition-colors">
                              {clip.name.toLowerCase()}
                            </span>
                          </div>
                          <span className="font-mono text-[9px] text-zinc-500 flex-shrink-0 px-1">
                            {clip.duration.toFixed(1)}s
                          </span>
                        </div>

                        {/* ── Waveform Canvas Area com Padding Interno Sutil ── */}
                        <div className="flex-1 min-h-0 flex items-center justify-center px-1.5 py-0.5 relative">
                          <WaveformViewer
                            peaks={clip.peaks}
                            audioBuffer={clip.audioBuffer}
                            offset={clip.offset ?? 0}
                            duration={clip.duration}
                            color={track.color}
                            width={Math.max(20, clipWidth - 12)}
                            height={waveformHeight}
                          />
                          {/* ── Alças e Curvas Arrastáveis de Fade In / Fade Out ── */}
                          <AudioClipControls
                            clip={clip}
                            trackId={track.id}
                            pixelsPerSecond={pixelsPerSecond}
                            height={waveformHeight}
                            clipWidth={clipWidth}
                            onUpdateClipFades={(clipId, fadeIn, fadeOut) =>
                              handleUpdateClipFades(track.id, clipId, fadeIn, fadeOut)
                            }
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* Real-time Live Audio Recording Visualizer Clip */}
                  {isRecording && track.isArmed && (
                    <LiveRecordingClip
                      track={track}
                      recordingStartTime={recordingStartTime ?? currentTime}
                      pixelsPerSecond={pixelsPerSecond}
                      height={h}
                    />
                  )}
                </div>

                {/* Secondary Take Lanes (Histórico de Gravações Visuais) */}
                {expandedTakeTrackIds.has(track.id) && track.takes?.map((takeClips, takeIdx) => (
                  <div
                    key={`take-lane-${track.id}-${takeIdx}`}
                    style={{ height: '36px', width: `${timelineWidth}px` }}
                    className="bg-zinc-950/40 border-t border-dashed border-zinc-900/60 p-1 relative select-none flex items-center overflow-hidden"
                  >
                    {takeClips.map((clip) => {
                      const clipLeft = clip.startTime * pixelsPerSecond;
                      const clipWidth = Math.max(36, clip.duration * pixelsPerSecond);
                      const isClipSelected = selectedClipIds.has(clip.id) || clip.id === selectedClipId;
                      return (
                        <div
                          key={clip.id}
                          data-clip-id={clip.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (e.ctrlKey || e.metaKey) {
                              setSelectedClipIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(clip.id)) next.delete(clip.id);
                                else next.add(clip.id);
                                return next;
                              });
                            } else {
                              setSelectedClipIds(new Set([clip.id]));
                            }
                            setSelectedClipId(clip.id);
                            onSelectTrack(track.id);
                          }}
                          className={`audio-clip-block group absolute top-1 bottom-1 rounded border border-zinc-850 bg-zinc-900/70 px-2 flex items-center justify-between cursor-pointer transition-all shadow-xs ${
                            isClipSelected ? 'border-indigo-400 ring-2 ring-indigo-400 bg-zinc-800 text-white z-20 brightness-110' : 'hover:border-zinc-700 text-zinc-300'
                          }`}
                          style={{
                            left: `${clipLeft}px`,
                            width: `${clipWidth}px`,
                          }}
                          title={`${clip.name} (${clip.duration.toFixed(1)}s) - Clique para selecionar | Cortar (C)`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                            <span className="text-[8px] font-mono text-zinc-400 group-hover:text-zinc-200 truncate">
                              {clip.name}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePromoteTakeClip(track.id, takeIdx, clip);
                            }}
                            className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[8px] font-mono uppercase tracking-wider flex items-center gap-1 transition-all shadow-sm cursor-pointer ml-1"
                            title="Promover este trecho gravado para a linha principal de áudio"
                          >
                            Promover
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </React.Fragment>
            );
            })}
            {/* Empty zone spacer to match trackHeadersRef empty zone */}
            {tracks.length > 0 && (
              <div
                className="h-8 pointer-events-none"
                style={{ width: `${timelineWidth}px` }}
              />
            )}
          </div>
        </div>

        {rightPanel}
      </div>

      {/* Right Click Track Context Menu */}
      {contextMenuState && (
        <TrackContextMenu
          track={contextMenuState.track}
          position={contextMenuState.position}
          onClose={() => setContextMenuState(null)}
          onRename={() => {
            const track = contextMenuState.track;
            showPrompt(
              'Renomear Faixa',
              'Digite o novo nome para esta faixa:',
              track.name,
              (newName) => {
                if (newName && newName.trim()) {
                  onUpdateTrack({ ...track, name: newName.trim() });
                }
              }
            );
          }}
          onChangeColor={(color) => {
            onUpdateTrack({ ...contextMenuState.track, color });
          }}
          onDuplicate={(track) => {
            onDuplicateTrack(track);
            showAlert('Faixa Duplicada', `A faixa "${track.name}" foi clonada com sucesso com todos os efeitos e clips!`, 'success');
          }}
          onSplit={handleSplitClip}
          onOpenPlugins={(track) => onOpenPlugins(track)}
          onToggleMute={(track) => onUpdateTrack({ ...track, isMuted: !track.isMuted })}
          onToggleSolo={(track) => onUpdateTrack({ ...track, isSoloed: !track.isSoloed })}
          onToggleArm={(track) => onUpdateTrack({ ...track, isArmed: !track.isArmed })}
          onImportAudio={() => triggerAudioUpload(contextMenuState.track.id)}
          onDelete={(track) => {
            const isMulti = selectedTrackIds.has(track.id) && selectedTrackIds.size > 1;
            const idsToDelete = isMulti ? Array.from(selectedTrackIds) : [track.id];
            if (idsToDelete.length > 1) {
              showConfirm(
                'Excluir Faixas Selecionadas',
                `Tem certeza de que deseja excluir as ${idsToDelete.length} faixas selecionadas?`,
                () => {
                  if (onDeleteTracks) {
                    onDeleteTracks(idsToDelete);
                  } else {
                    idsToDelete.forEach((id) => onDeleteTrack(id));
                  }
                  setSelectedTrackIds(new Set());
                }
              );
            } else {
              showConfirm(
                'Excluir Faixa',
                `Tem certeza de que deseja excluir a faixa "${track.name}"?`,
                () => {
                  if (onDeleteTracks) {
                    onDeleteTracks([track.id]);
                  } else {
                    onDeleteTrack(track.id);
                  }
                  setSelectedTrackIds((prev) => {
                    const next = new Set(prev);
                    next.delete(track.id);
                    return next;
                  });
                }
              );
            }
          }}
          existingGroups={existingGroups}
          onGroupTrack={(track) => {
            const isMulti = selectedTrackIds.has(track.id) && selectedTrackIds.size > 1;
            if (!isMulti) {
              setSelectedTrackIds(new Set([track.id]));
            }
            setAddTrackModalMode('group');
            setAddTrackTargetGroupId(undefined);
            setIsAddTrackOpen(true);
          }}
          onUngroupTrack={(track) => {
            const isMulti = selectedTrackIds.has(track.id) && selectedTrackIds.size > 1;
            const targetIds = isMulti ? Array.from(selectedTrackIds) : [track.id];
            const updated = tracks.filter((t) => targetIds.includes(t.id)).map((t) => ({
              ...t,
              groupId: undefined,
              groupName: undefined,
              groupColor: undefined,
            }));
            if (onUpdateTracks) {
              onUpdateTracks(updated);
            } else {
              updated.forEach((t) => onUpdateTrack(t));
            }
            showAlert('Faixa Removida do Grupo', `${targetIds.length > 1 ? `${targetIds.length} faixas foram removidas` : `A faixa "${track.name}" foi removida`} do grupo.`, 'info');
          }}
          onMoveToGroup={(groupId, groupName, groupColor) => {
            const isMulti = selectedTrackIds.has(contextMenuState.track.id) && selectedTrackIds.size > 1;
            const targetIds = isMulti ? Array.from(selectedTrackIds) : [contextMenuState.track.id];
            const updated = tracks.filter((t) => targetIds.includes(t.id)).map((t) => ({
              ...t,
              groupId,
              groupName,
              groupColor,
            }));
            if (onUpdateTracks) {
              onUpdateTracks(updated);
            } else {
              updated.forEach((t) => onUpdateTrack(t));
            }
            showAlert('Faixa(s) Movida(s)', `${targetIds.length > 1 ? `${targetIds.length} faixas foram movidas` : 'Faixa movida'} para o grupo "${groupName}".`, 'success');
          }}
          selectedCount={selectedTrackIds.has(contextMenuState.track.id) ? selectedTrackIds.size : 1}
          onAddMarker={() => handleAddMarkerAtTime(currentTime)}
        />
      )}

      {/* Add Track Modal */}
      <AddTrackModal
        isOpen={isAddTrackOpen}
        onClose={() => {
          setIsAddTrackOpen(false);
          setAddTrackTargetGroupId(undefined);
          setAddTrackModalMode('track');
        }}
        existingGroups={existingGroups}
        initialGroupId={addTrackTargetGroupId}
        initialMode={addTrackModalMode}
        selectedTrackIds={Array.from(selectedTrackIds)}
        selectedTrackNames={tracks.filter((t) => selectedTrackIds.has(t.id)).map((t) => t.name)}
        onOpenImportVideo={() => setIsVideoModalOpen(true)}
        onAddTrack={(config) => {
          onAddTrackWithPreset(config);
          if (config.groupId && config.groupName && onUpdateTrackGroups) {
            const currentGroups = trackGroups ? [...trackGroups] : [];
            if (!currentGroups.some((g) => g.id === config.groupId)) {
              onUpdateTrackGroups([
                ...currentGroups,
                {
                  id: config.groupId,
                  name: config.groupName,
                  color: config.groupColor || '#8b5cf6',
                  collapsed: false,
                },
              ]);
            }
          }
          showAlert(
            config.groupId ? 'Faixa Adicionada ao Grupo' : 'Faixa Criada',
            config.groupId
              ? `A faixa "${config.name}" foi adicionada ao grupo "${config.groupName || 'Grupo'}".`
              : `A faixa "${config.name}" foi adicionada à sua sessão.`,
            'success'
          );
        }}
        onCreateGroup={(groupConfig) => {
          const newGroupId = groupConfig.id || `group-${Date.now()}`;
          const newGroup: TrackGroup = {
            id: newGroupId,
            name: groupConfig.name,
            color: groupConfig.color,
            collapsed: false,
          };
          const currentGroups = trackGroups ? [...trackGroups] : [];
          const updatedGroups = currentGroups.some((g) => g.id === newGroupId)
            ? currentGroups.map((g) => (g.id === newGroupId ? newGroup : g))
            : [...currentGroups, newGroup];

          if (onUpdateTrackGroups) {
            onUpdateTrackGroups(updatedGroups);
          }

          if (groupConfig.targetTrackIds && groupConfig.targetTrackIds.length > 0) {
            const tracksToUpdate = tracks
              .filter((t) => groupConfig.targetTrackIds!.includes(t.id))
              .map((t) => ({
                ...t,
                groupId: newGroupId,
                groupName: groupConfig.name,
                groupColor: groupConfig.color,
              }));
            if (onUpdateTracks) {
              onUpdateTracks(tracksToUpdate);
            } else {
              tracksToUpdate.forEach((t) => onUpdateTrack(t));
            }
            setSelectedTrackIds(new Set());
          }

          showAlert('Grupo Criado', `O grupo "${groupConfig.name}" foi criado com sucesso!`, 'success');
        }}
      />

      {/* Modal de Edição de Nome e Cor do Grupo */}
      {editingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-5 py-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center shadow-md transition-colors"
                  style={{ backgroundColor: editGroupColor }}
                >
                  <Palette size={15} className="text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Editar Grupo de Faixas</h3>
                  <p className="text-[11px] text-neutral-400">Personalize o nome e a cor do grupo</p>
                </div>
              </div>
              <button
                onClick={() => setEditingGroup(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
              {/* Nome do grupo */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Nome do Grupo
                </label>
                <input
                  type="text"
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveGroupEdit();
                    if (e.key === 'Escape') setEditingGroup(null);
                  }}
                  autoFocus
                  placeholder="Ex: Guitarras, Bateria, Vozes..."
                  className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>

              {/* Seletor de Cores */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Cor do Grupo
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {PRESET_GROUP_COLORS.map((c) => {
                    const isSelected = editGroupColor.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditGroupColor(c)}
                        className={`h-9 rounded-xl flex items-center justify-center transition-all ${
                          isSelected
                            ? 'ring-2 ring-white scale-105 shadow-lg'
                            : 'hover:scale-105 opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                        title={c}
                      >
                        {isSelected && <Check size={14} className="text-white drop-shadow-md" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Prévia do cabeçalho */}
              <div>
                <span className="block text-[11px] font-semibold text-neutral-400 mb-1.5">Prévia</span>
                <div
                  className="px-3 py-2 rounded-xl border border-white/10 flex items-center gap-2"
                  style={{ backgroundColor: `${editGroupColor}18` }}
                >
                  <div className="w-3 h-3 rounded-xs" style={{ backgroundColor: editGroupColor }} />
                  <span className="text-xs font-bold text-white truncate">
                    {editGroupName.trim() || 'Nome do Grupo'}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400 bg-neutral-800/80 px-1.5 py-0.5 rounded ml-auto">
                    {editingGroup.trackIds.length} faixas
                  </span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const g = editingGroup;
                  setEditingGroup(null);
                  handlePromptDeleteGroup(g);
                }}
                className="text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                Excluir Grupo
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveGroupEdit}
                  className="px-4 py-1.5 text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-xl shadow-lg shadow-violet-600/30 transition-all flex items-center gap-1.5"
                >
                  <Check size={13} />
                  Salvar Alterações
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Exclusão / Desagrupamento do Grupo */}
      {groupToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-md p-4 select-none">
          <div className="bg-zinc-950 border border-zinc-900 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl shadow-black/80 flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-zinc-900/60 bg-zinc-950/40 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center">
                  <Trash2 size={14} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">Gerenciar Exclusão de Grupo</h3>
                  <p className="text-[10px] text-zinc-500 font-mono">Grupo "{groupToDelete.name}"</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGroupToDelete(null)}
                className="p-1 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-3">
              <p className="text-xs text-zinc-400 leading-relaxed font-mono">
                Este grupo possui <strong className="text-zinc-200">{groupToDelete.trackIds.length} faixa(s)</strong> vinculadas. Escolha a ação desejada:
              </p>

              {/* Opção 1: Desagrupar mantendo faixas */}
              <button
                type="button"
                onClick={() => handleExecuteUngroup(groupToDelete.id)}
                className="w-full p-3 rounded-xl border border-zinc-800 hover:border-zinc-700 bg-zinc-900/40 hover:bg-zinc-900 transition-all text-left flex items-start gap-3 group cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0 mt-0.5 text-zinc-400">
                  <Folder size={14} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-zinc-200 group-hover:text-zinc-100 transition-colors">
                    Apenas Desagrupar Faixas
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 font-mono leading-tight">
                    Remove o grupo da sessão, mantendo todas as {groupToDelete.trackIds.length} faixas e gravações intactas na timeline.
                  </div>
                </div>
              </button>

              {/* Opção 2: Excluir grupo e todas as faixas */}
              <button
                type="button"
                onClick={() => handleExecuteDeleteGroupAndTracks(groupToDelete.id)}
                className="w-full p-3 rounded-xl border border-rose-900/40 hover:border-rose-500/60 bg-rose-950/20 hover:bg-rose-950/40 transition-all text-left flex items-start gap-3 group cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-rose-600/20 border border-rose-500/30 flex items-center justify-center shrink-0 mt-0.5 text-rose-400">
                  <Trash2 size={14} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-rose-300 group-hover:text-rose-200 transition-colors">
                    Excluir Grupo e TODAS as Faixas
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 font-mono leading-tight">
                    Apaga permanentemente o grupo e remove todas as suas {groupToDelete.trackIds.length} faixas e áudios da sessão.
                  </div>
                </div>
              </button>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-zinc-900/60 bg-zinc-950/40 flex justify-end">
              <button
                type="button"
                onClick={() => setGroupToDelete(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Retângulo de Seleção em Bloco (Marquee Box com Botão Direito do Mouse) */}
      {marqueeRect && (
        <div
          className="fixed pointer-events-none z-50 border-2 border-indigo-400 bg-indigo-500/20 rounded shadow-md backdrop-blur-[0.5px]"
          style={{
            left: `${Math.min(marqueeRect.startX, marqueeRect.currentX)}px`,
            top: `${Math.min(marqueeRect.startY, marqueeRect.currentY)}px`,
            width: `${Math.abs(marqueeRect.currentX - marqueeRect.startX)}px`,
            height: `${Math.abs(marqueeRect.currentY - marqueeRect.startY)}px`,
          }}
        />
      )}

      {/* Video Sync Floating Monitor */}
      {videoTrack && videoTrack.isVisible && (
        <VideoSyncMonitor
          videoTrack={videoTrack}
          onUpdateVideoTrack={(vt) => onUpdateVideoTrack?.(vt)}
          onClose={() => onUpdateVideoTrack?.({ ...videoTrack, isVisible: false })}
          currentTime={currentTime}
        />
      )}

      {/* Video Import Modal */}
      <ImportVideoModal
        isOpen={isVideoModalOpen}
        onClose={() => setIsVideoModalOpen(false)}
        onImport={(vt) => {
          onUpdateVideoTrack?.(vt);
          videoSyncEngine.setVideoTrack(vt);
        }}
        currentVideoTrack={videoTrack}
      />
    </div>
  );
};

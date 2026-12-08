import React, { useRef, useState, useEffect, useCallback } from 'react';
import { AudioTrack, AudioClip, TrackGroup, TimelineMarker, VideoTrackData, ProjectLayoutSettings } from '../../types/daw';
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
import { storeProjectAudio } from '../../services/projectService';
import { useDialog } from '../../context/DialogContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { TrackContextMenu, ContextMenuPosition } from './TrackContextMenu';
import { AddTrackModal } from './AddTrackModal';
import { TrackAppearanceModal } from './TrackAppearanceModal';
import { SoundPropertiesModal } from './SoundPropertiesModal';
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
  projectId?: string;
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
    type: 'audio' | 'backs' | 'guitar' | 'bass' | 'midi' | 'drums' | 'fx-bus';
    color: string;
    count?: number;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
  }) => void;
  trackGroups?: TrackGroup[];
  onUpdateTrackGroups?: (groups: TrackGroup[]) => void;
  onReorderTracks: (reorderedIds: string[]) => void;
  onSeek: (time: number) => void;
  onOpenPlugins: (track: AudioTrack) => void;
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
  projectTabs?: { id: string; name: string; hasUnsavedChanges?: boolean }[];
  activeProjectTabId?: string;
  onSelectProjectTab?: (id: string) => void;
  onCloseProjectTab?: (id: string) => void;
  onCreateProjectTab?: () => void;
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
  layoutSettings?: ProjectLayoutSettings;
  onUpdateLayoutSettings?: (patch: Partial<ProjectLayoutSettings>) => void;
  // ── Video Sync Props ──
  videoTrack?: VideoTrackData;
  videoTracks?: VideoTrackData[];
  onUpdateVideoTrack?: (updated: VideoTrackData | undefined) => void;
  onUpdateVideoTracks?: (updatedTracks: VideoTrackData[]) => void;
  onImportFiles?: (files: FileList | File[]) => void;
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
  projectId,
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
  projectTabs = [],
  activeProjectTabId,
  onSelectProjectTab,
  onCloseProjectTab,
  onCreateProjectTab,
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
  layoutSettings,
  onUpdateLayoutSettings,
  videoTrack,
  videoTracks,
  onUpdateVideoTrack,
  onUpdateVideoTracks,
  onImportFiles,
}) => {
  const { showAlert, showConfirm, showPrompt } = useDialog();

  // ─── Video Sync Import Modal & Editing State ─────────────────────────────────────────
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [editingVideoTrack, setEditingVideoTrack] = useState<VideoTrackData | null>(null);

  // ─── Track Appearance & Musical Properties Modal States ──────────────────────────────
  const [appearanceTrack, setAppearanceTrack] = useState<AudioTrack | null>(null);
  const [soundPropertiesTrack, setSoundPropertiesTrack] = useState<AudioTrack | null>(null);

  // ─── Active Video Tracks (Multi-channel support) ──────────────────────────────────
  const activeVideoTracks = React.useMemo<VideoTrackData[]>(() => {
    if (videoTracks && videoTracks.length > 0) return videoTracks;
    if (videoTrack) return [videoTrack];
    return [];
  }, [videoTracks, videoTrack]);

  const handleUpdateSingleVideoTrack = useCallback((updated: VideoTrackData) => {
    const list = activeVideoTracks.length > 0 ? activeVideoTracks : (videoTrack ? [videoTrack] : []);
    const idx = list.findIndex((t) => t.id === updated.id);
    let next: VideoTrackData[];
    if (idx >= 0) {
      next = [...list];
      next[idx] = updated;
    } else {
      next = [...list, updated];
    }
    if (onUpdateVideoTracks) {
      onUpdateVideoTracks(next);
    } else if (onUpdateVideoTrack) {
      onUpdateVideoTrack(next[0]);
    }
  }, [activeVideoTracks, videoTrack, onUpdateVideoTracks, onUpdateVideoTrack]);

  const handleRemoveSingleVideoTrack = useCallback((trackId: string) => {
    const list = activeVideoTracks.length > 0 ? activeVideoTracks : (videoTrack ? [videoTrack] : []);
    const next = list.filter((t) => t.id !== trackId);
    videoSyncEngine.unregisterVideoElement(trackId);
    videoSyncEngine.setVideoTracks(next);
    if (onUpdateVideoTracks) {
      onUpdateVideoTracks(next);
    } else if (onUpdateVideoTrack) {
      onUpdateVideoTrack(next[0] || undefined);
    }
  }, [activeVideoTracks, videoTrack, onUpdateVideoTracks, onUpdateVideoTrack]);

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
  const [pixelsPerSecond, setPixelsPerSecond] = useState(() => layoutSettings?.pixelsPerSecond ?? 40); // Zoom factor (8–350)
  const [defaultTrackHeight, setDefaultTrackHeight] = useState(() => layoutSettings?.defaultTrackHeight ?? 84); // Altura vertical padrão da faixa (68–180px)
  const [trackHeights, setTrackHeights] = useState<Record<string, number>>(() => layoutSettings?.trackHeights ?? {}); // Alturas individuais por faixa
  const [trackHeaderWidth, setTrackHeaderWidth] = useState(() => layoutSettings?.trackHeaderWidth ?? 290); // Largura da coluna de faixas (180–480px)

  // Metronome Mute & Solo state
  const [isMetronomeMuted, setIsMetronomeMuted] = useState(audioEngine.getIsMetronomeMuted());
  const [isMetronomeSoloed, setIsMetronomeSoloed] = useState(audioEngine.getIsMetronomeSoloed());

  const getTrackHeight = useCallback((trackId: string) => {
    return trackHeights[trackId] ?? defaultTrackHeight;
  }, [trackHeights, defaultTrackHeight]);

  // Track Groups state & visual ordering
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => layoutSettings?.collapsedGroups ?? {});

  // Hidrata dimensões e zoom ao trocar/abrir projeto e persiste alterações no projeto (com debounce para arrastes suaves)
  const lastHydratedLayoutProjectIdRef = useRef<string | undefined>(projectId);
  const skipNextLayoutSyncRef = useRef(true);

  useEffect(() => {
    if (projectId === lastHydratedLayoutProjectIdRef.current) return;
    lastHydratedLayoutProjectIdRef.current = projectId;
    skipNextLayoutSyncRef.current = true;
    setPixelsPerSecond(layoutSettings?.pixelsPerSecond ?? 40);
    setDefaultTrackHeight(layoutSettings?.defaultTrackHeight ?? 84);
    setTrackHeights(layoutSettings?.trackHeights ?? {});
    setTrackHeaderWidth(layoutSettings?.trackHeaderWidth ?? 290);
    setCollapsedGroups(layoutSettings?.collapsedGroups ?? {});
  }, [projectId, layoutSettings]);

  useEffect(() => {
    if (!onUpdateLayoutSettings) return;
    if (skipNextLayoutSyncRef.current) {
      skipNextLayoutSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      onUpdateLayoutSettings({
        pixelsPerSecond,
        defaultTrackHeight,
        trackHeights,
        trackHeaderWidth,
        collapsedGroups,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [pixelsPerSecond, defaultTrackHeight, trackHeights, trackHeaderWidth, collapsedGroups, onUpdateLayoutSettings]);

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

  const [extraScrollWidth, setExtraScrollWidth] = useState(0);

  // Dynamic totalDuration & infinite expanding timeline width
  const maxClipEndTime = tracks.reduce((max, track) => {
    const trackMax = track.clips.reduce(
      (tMax, c) => Math.max(tMax, (c.startTime || 0) + (c.duration || 0)),
      0
    );
    return Math.max(max, trackMax);
  }, 0);

  const baseWidthNeeded = Math.max(
    25000,
    (maxClipEndTime + 600) * pixelsPerSecond,
    (currentTime + 600) * pixelsPerSecond,
    extraScrollWidth
  );
  const totalDuration = baseWidthNeeded / pixelsPerSecond;
  const timelineWidth = baseWidthNeeded;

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
  const markerLanePlayheadRef = useRef<HTMLDivElement | null>(null);
  const timeDisplayRef = useRef<HTMLDivElement | null>(null);

  // ── Mouse hover time needle & floating badge: direct DOM para fluidez total sem re-render do React ──
  const hoverCursorRef = useRef<HTMLDivElement | null>(null);
  const hoverBadgeRef = useRef<HTMLDivElement | null>(null);
  const hoverTimeTextRef = useRef<HTMLSpanElement | null>(null);
  const hoverBarBeatTextRef = useRef<HTMLSpanElement | null>(null);

  // Keep a local ref to pixelsPerSecond so the RAF callback always sees the latest zoom level
  const pixelsPerSecondRef = useRef(pixelsPerSecond);
  useEffect(() => {
    pixelsPerSecondRef.current = pixelsPerSecond;
    const curTime = audioEngine.getCurrentTime();
    const positionPx = curTime * pixelsPerSecond;
    const transformStr = `translateX(${positionPx}px)`;
    if (playheadRef.current) playheadRef.current.style.transform = transformStr;
    if (rulerPlayheadRef.current) rulerPlayheadRef.current.style.transform = transformStr;
    if (markerLanePlayheadRef.current) markerLanePlayheadRef.current.style.transform = transformStr;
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
      if (markerLanePlayheadRef.current) {
        markerLanePlayheadRef.current.style.transform = transformStr;
      }
      if (timeDisplayRef.current) {
        const formatted = formatTimeLocal(curTime);
        if (formatted !== lastFormattedTime) {
          timeDisplayRef.current.textContent = formatted;
          lastFormattedTime = formatted;
        }
      }

      // Auto-follow: acompanha a posição do marcador na timeline durante a reprodução
      const isCurrentlyPlaying = audioEngine.getIsPlaying() || isPlayingRef.current;
      if (isCurrentlyPlaying && timelineContainerRef.current) {
        const container = timelineContainerRef.current;
        const scrollLeft = container.scrollLeft;
        const clientWidth = container.clientWidth;
        if (positionPx > scrollLeft + clientWidth - 80) {
          container.scrollLeft = positionPx - 100;
        } else if (positionPx < scrollLeft) {
          container.scrollLeft = Math.max(0, positionPx - 100);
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
    if (markerLanePlayheadRef.current) {
      markerLanePlayheadRef.current.style.transform = transformStr;
    }
    if (timeDisplayRef.current) {
      const mins = Math.floor(currentTime / 60);
      const secs = Math.floor(currentTime % 60);
      const ms = Math.floor((currentTime % 1) * 100);
      timeDisplayRef.current.textContent =
        `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${ms.toString().padStart(2, '0')}`;
    }

    if (timelineContainerRef.current) {
      const container = timelineContainerRef.current;
      const scrollLeft = container.scrollLeft;
      const clientWidth = container.clientWidth;
      if (positionPx > scrollLeft + clientWidth - 60 || positionPx < scrollLeft) {
        container.scrollLeft = Math.max(0, positionPx - Math.max(80, clientWidth / 4));
      }
    }
  }, [currentTime, isPlaying]);


  // Dragging Clips State
  // initialPositions maps clipId -> { trackId, startTime } for ALL selected clips during a drag
  const [draggingClip, setDraggingClip] = useState<{
    clipId: string;
    trackId: string;
    startX: number;
    startScrollLeft?: number;
    initialStartTime: number;
    hasMoved?: boolean;
    initialPositions?: Record<string, { trackId: string; startTime: number }>;
  } | null>(null);
  // Ref espelho para que handleMouseMove sempre leia o valor fresco (sem closure stale)
  const draggingClipRef = useRef<typeof draggingClip>(null);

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
  const rightDragStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const hasDraggedMarqueeRef = useRef(false);
  // Posição atual do mouse durante marquee (para o loop de auto-scroll)
  const marqueeMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeScrollRafRef = useRef<number | null>(null);

  // Multi-track selection (Ctrl+A, Ctrl+Click, Shift+Click)
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const selectedTrackIdsRef = useRef<Set<string>>(selectedTrackIds);
  selectedTrackIdsRef.current = selectedTrackIds;
  const lastSelectedTrackIdRef = useRef<string | null>(null); // âncora para Shift+Click

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const onCommitHistoryRef = useRef(onCommitHistory);
  onCommitHistoryRef.current = onCommitHistory;
  const onUpdateTracksRef = useRef(onUpdateTracks);
  onUpdateTracksRef.current = onUpdateTracks;
  const onUpdateTrackRef = useRef(onUpdateTrack);
  onUpdateTrackRef.current = onUpdateTrack;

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
    if (e.dataTransfer.types.includes('Files')) {
      e.dataTransfer.dropEffect = 'copy';
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    setDragOverTrackId(trackId);
  };

  const handleTrackDrop = (e: React.DragEvent, dropTargetId: string) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setDragOverTrackId(null);
      onImportFiles?.(e.dataTransfer.files);
      return;
    }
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

  const handleTrackPointerDown = (e: React.PointerEvent, trackId: string) => {
    if (e.button !== 0) return;
    dragSrcIdRef.current = trackId;
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch { }

    const onPointerMove = (moveEv: PointerEvent) => {
      const el = document.elementFromPoint(moveEv.clientX, moveEv.clientY);
      const row = el?.closest('[data-track-id]');
      const targetId = row?.getAttribute('data-track-id');
      if (targetId && targetId !== dragSrcIdRef.current) {
        setDragOverTrackId(targetId);
      } else {
        setDragOverTrackId(null);
      }
    };

    const onPointerUp = (upEv: PointerEvent) => {
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      try {
        target.releasePointerCapture(upEv.pointerId);
      } catch { }

      const el = document.elementFromPoint(upEv.clientX, upEv.clientY);
      const row = el?.closest('[data-track-id]');
      const dropTargetId = row?.getAttribute('data-track-id');
      const srcId = dragSrcIdRef.current;
      if (srcId && dropTargetId && srcId !== dropTargetId) {
        const ids = tracks.map((t) => t.id);
        const movingIds = selectedTrackIdsRef.current.has(srcId) && selectedTrackIdsRef.current.size > 1
          ? ids.filter((id) => selectedTrackIdsRef.current.has(id))
          : [srcId];
        if (!movingIds.includes(dropTargetId)) {
          const remainingIds = ids.filter((id) => !movingIds.includes(id));
          const targetIndex = remainingIds.indexOf(dropTargetId);
          if (targetIndex !== -1) {
            const reordered = [...remainingIds];
            reordered.splice(targetIndex, 0, ...movingIds);
            onReorderTracks(reordered);
          }
        }
      }
      setDragOverTrackId(null);
      dragSrcIdRef.current = null;
    };

    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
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
    const target = e.currentTarget;
    if (!isSyncingScrollRef.current && trackHeadersRef.current) {
      isSyncingScrollRef.current = true;
      trackHeadersRef.current.scrollTop = target.scrollTop;
      isSyncingScrollRef.current = false;
    }
    const visibleRightEdge = target.scrollLeft + target.clientWidth;
    if (visibleRightEdge + 3000 > timelineWidth) {
      setExtraScrollWidth(Math.max(timelineWidth, visibleRightEdge) + 15000);
    }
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

  const handleTimelineMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isScrubbing || isRightDraggingRef.current || draggingClipRef.current) {
      if (hoverCursorRef.current) hoverCursorRef.current.style.display = 'none';
      return;
    }
    if (!hoverCursorRef.current) return;

    const laneRect = e.currentTarget.getBoundingClientRect();
    const xPos = Math.max(0, e.clientX - laneRect.left);
    const yPos = Math.max(0, e.clientY - laneRect.top);

    const time = xPos / pixelsPerSecond;
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    const ms = Math.floor((time % 1) * 100);
    const timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;

    // Compasso e tempo (bar.beat)
    const secPerBeat = 60 / (bpm || 120);
    const totalBeats = time / secPerBeat;
    const bar = Math.floor(totalBeats / 4) + 1;
    const beat = Math.floor(totalBeats % 4) + 1;
    const barBeatStr = `Comp. ${bar}.${beat}`;

    const containerRect = timelineContainerRef.current?.getBoundingClientRect();
    const isNearRightEdge = containerRect
      ? (e.clientX > containerRect.right - 140)
      : (e.clientX > window.innerWidth - 160);

    hoverCursorRef.current.style.display = 'block';
    hoverCursorRef.current.style.transform = `translateX(${xPos}px)`;

    if (hoverBadgeRef.current) {
      hoverBadgeRef.current.style.top = `${Math.max(6, yPos - 14)}px`;
      if (isNearRightEdge) {
        hoverBadgeRef.current.style.left = '-8px';
        hoverBadgeRef.current.style.transform = 'translateX(-100%)';
      } else {
        hoverBadgeRef.current.style.left = '8px';
        hoverBadgeRef.current.style.transform = 'translateX(0)';
      }
    }
    if (hoverTimeTextRef.current) {
      hoverTimeTextRef.current.textContent = timeStr;
    }
    if (hoverBarBeatTextRef.current) {
      hoverBarBeatTextRef.current.textContent = barBeatStr;
    }
  };

  const handleTimelineMouseLeave = () => {
    if (hoverCursorRef.current) {
      hoverCursorRef.current.style.display = 'none';
    }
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
    // RAF loop de auto-scroll durante o arraste do marquee
    const startMarqueeScrollLoop = () => {
      const scrollStep = () => {
        if (!isRightDraggingRef.current || !hasDraggedMarqueeRef.current) {
          marqueeScrollRafRef.current = null;
          return;
        }
        const container = timelineContainerRef.current;
        const mousePos = marqueeMousePosRef.current;
        if (!container || !mousePos) {
          marqueeScrollRafRef.current = requestAnimationFrame(scrollStep);
          return;
        }

        const rect = container.getBoundingClientRect();
        const EDGE_ZONE = 64; // px de borda para ativar scroll
        const MAX_SPEED = 18; // px por frame no máximo

        let dx = 0;
        let dy = 0;

        // Horizontal: borda direita
        if (mousePos.x > rect.right - EDGE_ZONE) {
          dx = Math.min(MAX_SPEED, ((mousePos.x - (rect.right - EDGE_ZONE)) / EDGE_ZONE) * MAX_SPEED);
        }
        // Horizontal: borda esquerda
        else if (mousePos.x < rect.left + EDGE_ZONE) {
          dx = -Math.min(MAX_SPEED, (((rect.left + EDGE_ZONE) - mousePos.x) / EDGE_ZONE) * MAX_SPEED);
        }

        // Vertical: borda inferior
        if (mousePos.y > rect.bottom - EDGE_ZONE) {
          dy = Math.min(MAX_SPEED, ((mousePos.y - (rect.bottom - EDGE_ZONE)) / EDGE_ZONE) * MAX_SPEED);
        }
        // Vertical: borda superior
        else if (mousePos.y < rect.top + EDGE_ZONE) {
          dy = -Math.min(MAX_SPEED, (((rect.top + EDGE_ZONE) - mousePos.y) / EDGE_ZONE) * MAX_SPEED);
        }

        if (dx !== 0 || dy !== 0) {
          container.scrollLeft += dx;
          container.scrollTop += dy;
          // Atualiza o marqueeRect ajustando o startX/startY relativo ao delta de scroll
          if (rightDragStartRef.current && hasDraggedMarqueeRef.current) {
            const deltaScrollX = container.scrollLeft - rightDragStartRef.current.scrollLeft;
            const deltaScrollY = container.scrollTop - rightDragStartRef.current.scrollTop;
            const effectiveStartX = rightDragStartRef.current.x - deltaScrollX;
            const effectiveStartY = rightDragStartRef.current.y - deltaScrollY;

            setMarqueeRect({
              startX: effectiveStartX,
              startY: effectiveStartY,
              currentX: mousePos.x,
              currentY: mousePos.y,
            });
          }
        }

        marqueeScrollRafRef.current = requestAnimationFrame(scrollStep);
      };
      if (marqueeScrollRafRef.current === null) {
        marqueeScrollRafRef.current = requestAnimationFrame(scrollStep);
      }
    };

    const stopMarqueeScrollLoop = () => {
      if (marqueeScrollRafRef.current !== null) {
        cancelAnimationFrame(marqueeScrollRafRef.current);
        marqueeScrollRafRef.current = null;
      }
    };

    const handleGlobalWindowMouseMove = (e: MouseEvent) => {
      // ── Clip Dragging ──
      const drag = draggingClipRef.current;
      if (drag) {
        const container = timelineContainerRef.current;
        const currentScrollLeft = container?.scrollLeft || 0;
        const scrollDiff = currentScrollLeft - (drag.startScrollLeft || 0);
        const totalDeltaX = (e.clientX - drag.startX) + scrollDiff;

        if (Math.abs(totalDeltaX) > 2) {
          drag.hasMoved = true;
        }

        // Auto-scroll durante o arraste de clipes
        if (container) {
          const rect = container.getBoundingClientRect();
          const EDGE_ZONE = 60;
          if (e.clientX > rect.right - EDGE_ZONE) {
            container.scrollLeft += 14;
          } else if (e.clientX < rect.left + EDGE_ZONE) {
            container.scrollLeft -= 14;
          }
        }

        const deltaTime = totalDeltaX / pixelsPerSecondRef.current;
        const isMultiDrag = drag.initialPositions && Object.keys(drag.initialPositions).length > 1;

        if (isMultiDrag && drag.initialPositions) {
          const positions = drag.initialPositions;
          const anchorInitial = positions[drag.clipId]?.startTime ?? drag.initialStartTime;
          let anchorTargetTime = Math.max(0, anchorInitial + deltaTime);

          const snappedDelta = anchorTargetTime - anchorInitial;
          const minInitial = Math.min(...Object.values(positions).map((p) => p.startTime));
          const effectiveDelta = minInitial + snappedDelta < 0 ? -minInitial : snappedDelta;

          const trackUpdatesMap = new Map<string, AudioClip[]>();
          for (const track of tracksRef.current) {
            const hasSelected = track.clips.some((c) => positions[c.id]);
            if (hasSelected) {
              const updatedClips = track.clips.map((c) => {
                const pos = positions[c.id];
                if (pos) {
                  return { ...c, startTime: Math.max(0, Number((pos.startTime + effectiveDelta).toFixed(3))) };
                }
                return c;
              });
              trackUpdatesMap.set(track.id, updatedClips);
            }
          }

          if (onUpdateTracksRef.current) {
            const updatedTracks = tracksRef.current.map((t) =>
              trackUpdatesMap.has(t.id) ? { ...t, clips: trackUpdatesMap.get(t.id)! } : t
            );
            onUpdateTracksRef.current(updatedTracks);
          } else if (onUpdateTrackRef.current) {
            for (const [tId, clips] of trackUpdatesMap) {
              const t = tracksRef.current.find((tr) => tr.id === tId);
              if (t) onUpdateTrackRef.current({ ...t, clips });
            }
          }
        } else {
          const targetStartTime = Math.max(0, drag.initialStartTime + deltaTime);
          const newStartTime = Number(targetStartTime.toFixed(3));
          const track = tracksRef.current.find((t) => t.id === drag.trackId);
          if (track && onUpdateTrackRef.current) {
            const updatedClips = track.clips.map((c) =>
              c.id === drag.clipId ? { ...c, startTime: newStartTime } : c
            );
            onUpdateTrackRef.current({ ...track, clips: updatedClips });
          }
        }
      }

      // ── Marquee Selection ──
      if (isRightDraggingRef.current && rightDragStartRef.current) {
        marqueeMousePosRef.current = { x: e.clientX, y: e.clientY };
        const dx = e.clientX - rightDragStartRef.current.x;
        const dy = e.clientY - rightDragStartRef.current.y;
        if (!hasDraggedMarqueeRef.current && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
          hasDraggedMarqueeRef.current = true;
          startMarqueeScrollLoop();
        }
        if (hasDraggedMarqueeRef.current) {
          const container = timelineContainerRef.current;
          const deltaScrollX = (container?.scrollLeft || 0) - rightDragStartRef.current.scrollLeft;
          const deltaScrollY = (container?.scrollTop || 0) - rightDragStartRef.current.scrollTop;
          const effectiveStartX = rightDragStartRef.current.x - deltaScrollX;
          const effectiveStartY = rightDragStartRef.current.y - deltaScrollY;

          setMarqueeRect({
            startX: effectiveStartX,
            startY: effectiveStartY,
            currentX: e.clientX,
            currentY: e.clientY,
          });
        }
      }
    };

    const handleGlobalWindowMouseUp = (e: MouseEvent) => {
      // Finaliza clip drag se estivesse ativo
      if (draggingClipRef.current) {
        if (draggingClipRef.current.hasMoved) {
          onCommitHistoryRef.current?.();
        }
        setDraggingClip(null);
        draggingClipRef.current = null;
        setSnapGuideX(null);
        setSnapLabel(null);
      }

      // Finaliza marquee drag se estivesse ativo
      if (isRightDraggingRef.current) {
        isRightDraggingRef.current = false;
        stopMarqueeScrollLoop();
        marqueeMousePosRef.current = null;
        if (hasDraggedMarqueeRef.current && rightDragStartRef.current) {
          const container = timelineContainerRef.current;
          const deltaScrollX = (container?.scrollLeft || 0) - rightDragStartRef.current.scrollLeft;
          const deltaScrollY = (container?.scrollTop || 0) - rightDragStartRef.current.scrollTop;
          const effectiveStartX = rightDragStartRef.current.x - deltaScrollX;
          const effectiveStartY = rightDragStartRef.current.y - deltaScrollY;

          const minX = Math.min(effectiveStartX, e.clientX);
          const maxX = Math.max(effectiveStartX, e.clientX);
          const minY = Math.min(effectiveStartY, e.clientY);
          const maxY = Math.max(effectiveStartY, e.clientY);

          const clipElements = document.querySelectorAll('.audio-clip-block[data-clip-id]');
          const foundClipIds = new Set<string>(e.ctrlKey || e.metaKey ? selectedClipIdsRef.current : []);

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
              if (id) foundClipIds.add(id);
            }
          });

          setSelectedClipIds(foundClipIds);
          const firstId = Array.from(foundClipIds)[0] || null;
          setSelectedClipId(firstId);

          // Seleciona faixas (tracks) se o retângulo abranger as faixas
          const trackElements = document.querySelectorAll('.track-row-item[data-track-id]');
          const foundTrackIds = new Set<string>(e.ctrlKey || e.metaKey ? selectedTrackIdsRef.current : []);

          trackElements.forEach((el) => {
            const rect = el.getBoundingClientRect();
            const intersectsY = !(rect.bottom < minY || rect.top > maxY);
            if (intersectsY) {
              const id = el.getAttribute('data-track-id');
              if (id) foundTrackIds.add(id);
            }
          });

          if (foundTrackIds.size > 0) {
            setSelectedTrackIds(foundTrackIds);
          }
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
      stopMarqueeScrollLoop();
    };
  }, []);

  // --- Measure Bars and Beats ---
  const secondsPerBeat = 60 / (bpm || 120);
  const beatsPerBar = 4;
  const secondsPerBar = secondsPerBeat * beatsPerBar;
  const totalBars = Math.ceil(timelineWidth / (secondsPerBar * pixelsPerSecond)) + 10;

  // --- Clip Dragging Handlers with Magnetic Snap & Anchors ---
  const handleClipMouseDown = (
    e: React.MouseEvent,
    clip: AudioClip,
    trackId: string
  ) => {
    if (e.button === 2) return; // botão direito: reservado para marquee / context menu
    e.stopPropagation();
    e.preventDefault();

    const isModifier = e.ctrlKey || e.metaKey;

    // ── Calcula o NOVO conjunto de ids selecionados de forma síncrona ──
    let nextSelectedIds: Set<string>;
    if (isModifier) {
      // Ctrl+Click: toggle individual sem limpar os outros
      nextSelectedIds = new Set(selectedClipIdsRef.current);
      if (nextSelectedIds.has(clip.id)) {
        nextSelectedIds.delete(clip.id);
      } else {
        nextSelectedIds.add(clip.id);
      }
    } else {
      // Clique simples: mantém a seleção atual se o clipe já estiver dentro
      // (para poder arrastar múltiplos); senão, seleciona só este
      if (selectedClipIdsRef.current.has(clip.id)) {
        nextSelectedIds = new Set(selectedClipIdsRef.current);
      } else {
        nextSelectedIds = new Set([clip.id]);
      }
    }

    // Aplica a seleção no estado React
    setSelectedClipIds(nextSelectedIds);
    setSelectedClipId(clip.id);
    onSelectTrack(trackId);

    // Se Ctrl+Click removeu o próprio clipe, não inicia arraste
    if (!nextSelectedIds.has(clip.id)) return;

    // Posiciona o marcador imediatamente onde o usuário clicou
    const clickTime = calculateTimeFromX(e.clientX);
    onSeek(clickTime);

    // Captura posições iniciais de TODOS os clipes do novo conjunto selecionado
    const initialPositions: Record<string, { trackId: string; startTime: number }> = {};
    const currentTracks = tracksRef.current;
    for (const t of currentTracks) {
      for (const c of t.clips) {
        if (nextSelectedIds.has(c.id)) {
          initialPositions[c.id] = { trackId: t.id, startTime: c.startTime };
        }
      }
    }

    const dragState = {
      clipId: clip.id,
      trackId,
      startX: e.clientX,
      startScrollLeft: timelineContainerRef.current?.scrollLeft || 0,
      initialStartTime: clip.startTime,
      hasMoved: false,
      initialPositions,
    };
    setDraggingClip(dragState);
    draggingClipRef.current = dragState;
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
    // Lê o estado de drag do ref (sempre atualizado, sem closure stale)
    const drag = draggingClipRef.current;
    if (!drag) return;
    const deltaX = e.clientX - drag.startX;
    if (Math.abs(deltaX) > 2) {
      drag.hasMoved = true;
    }
    const deltaTime = deltaX / pixelsPerSecond;

    const isMultiDrag = drag.initialPositions && Object.keys(drag.initialPositions).length > 1;

    if (isMultiDrag && drag.initialPositions) {
      // ── MULTI-CLIP DRAG: move todos os clipes selecionados pelo mesmo delta ──
      const positions = drag.initialPositions;

      // Calcula o deslocamento alvo para o clipe âncora e aplica snap nele
      const anchorInitial = positions[drag.clipId]?.startTime ?? drag.initialStartTime;
      let anchorTargetTime = Math.max(0, anchorInitial + deltaTime);

      const track = tracks.find((t) => t.id === drag.trackId);
      const currentClip = track?.clips.find((c) => c.id === drag.clipId);
      const clipDuration = currentClip ? currentClip.duration : 0;

      // Snap magnético aplicado apenas no clipe âncora
      if (isSnapEnabled && clipDuration > 0 && track) {
        const snapThresholdSec = 14 / pixelsPerSecond;
        let closestSnapTime: number | null = null;
        let minDiff = snapThresholdSec;
        let guideLabel: string | null = null;
        let guideX: number | null = null;

        const selectedIdsSet = new Set(Object.keys(positions));
        const otherClips = track.clips.filter((c) => !selectedIdsSet.has(c.id));
        for (const other of otherClips) {
          const otherEnd = other.startTime + other.duration;
          const diffA = Math.abs(anchorTargetTime - otherEnd);
          if (diffA < minDiff) { minDiff = diffA; closestSnapTime = otherEnd; guideLabel = `Colado a "${other.name}"`; guideX = otherEnd * pixelsPerSecond; }
          const diffB = Math.abs(anchorTargetTime + clipDuration - other.startTime);
          if (diffB < minDiff) { minDiff = diffB; closestSnapTime = Math.max(0, other.startTime - clipDuration); guideLabel = `Colado a "${other.name}"`; guideX = other.startTime * pixelsPerSecond; }
          const diffC = Math.abs(anchorTargetTime - other.startTime);
          if (diffC < minDiff) { minDiff = diffC; closestSnapTime = other.startTime; guideLabel = `Alinhado com "${other.name}"`; guideX = other.startTime * pixelsPerSecond; }
        }
        if (Math.abs(anchorTargetTime - currentTime) < minDiff) { minDiff = Math.abs(anchorTargetTime - currentTime); closestSnapTime = currentTime; guideLabel = 'Marcador'; guideX = currentTime * pixelsPerSecond; }
        const nearestBar = Math.round(anchorTargetTime / secondsPerBar) * secondsPerBar;
        if (Math.abs(anchorTargetTime - nearestBar) < minDiff) { closestSnapTime = nearestBar; guideLabel = `Compasso ${Math.round(nearestBar / secondsPerBar) + 1}`; guideX = nearestBar * pixelsPerSecond; }
        if (closestSnapTime !== null) { anchorTargetTime = Number(closestSnapTime.toFixed(3)); setSnapGuideX(guideX); setSnapLabel(guideLabel); }
        else { setSnapGuideX(null); setSnapLabel(null); }
      } else {
        setSnapGuideX(null);
        setSnapLabel(null);
      }

      // Delta real após snap (pode diferir do deltaTime bruto)
      const snappedDelta = anchorTargetTime - anchorInitial;

      // Garante que nenhum clipe vai abaixo de 0
      const minInitial = Math.min(...Object.values(positions).map((p) => p.startTime));
      const effectiveDelta = minInitial + snappedDelta < 0 ? -minInitial : snappedDelta;

      // Aplica o delta a cada faixa que tem clipes selecionados
      const trackUpdatesMap = new Map<string, AudioClip[]>();
      for (const track of tracks) {
        const hasSelected = track.clips.some((c) => positions[c.id]);
        if (hasSelected) {
          const updatedClips = track.clips.map((c) => {
            const pos = positions[c.id];
            if (pos) {
              return { ...c, startTime: Math.max(0, Number((pos.startTime + effectiveDelta).toFixed(3))) };
            }
            return c;
          });
          trackUpdatesMap.set(track.id, updatedClips);
        }
      }

      if (onUpdateTracks) {
        const updatedTracks = tracks.map((t) =>
          trackUpdatesMap.has(t.id) ? { ...t, clips: trackUpdatesMap.get(t.id)! } : t
        );
        onUpdateTracks(updatedTracks);
      } else {
        for (const [tId, clips] of trackUpdatesMap) {
          const t = tracks.find((tr) => tr.id === tId);
          if (t) onUpdateTrack({ ...t, clips });
        }
      }
      return;
    }

    // ── SINGLE CLIP DRAG (comportamento original) ──
    let targetStartTime = Math.max(0, drag.initialStartTime + deltaTime);

    const track = tracks.find((t) => t.id === drag.trackId);
    if (!track) return;
    const currentClip = track.clips.find((c) => c.id === drag.clipId);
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
      c.id === drag.clipId ? { ...c, startTime: newStartTime } : c
    );
    onUpdateTrack({ ...track, clips: updatedClips });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (draggingClipRef.current?.hasMoved) {
      onCommitHistory?.();
    }
    setDraggingClip(null);
    draggingClipRef.current = null;
    setSnapGuideX(null);
    setSnapLabel(null);
  };

  // --- Tool: Anchor/Glue Selected Clip(s) to Previous Clip ---
  const handleSnapToPreviousClip = () => {
    const idsToSnap = selectedClipIds.size > 0 ? selectedClipIds : selectedClipId ? new Set([selectedClipId]) : new Set<string>();
    if (idsToSnap.size === 0) return;
    onCommitHistory?.();

    const updatedTracks = tracks.map((track) => {
      const clipsToSnap = track.clips.filter((c) => idsToSnap.has(c.id));
      if (clipsToSnap.length === 0) return track;

      const sortedSelectedClips = [...clipsToSnap].sort((a, b) => a.startTime - b.startTime);
      const updatedClips = [...track.clips];

      for (const target of sortedSelectedClips) {
        const currentTargetIdx = updatedClips.findIndex((c) => c.id === target.id);
        const prevClips = updatedClips
          .filter((c) => c.id !== target.id && c.startTime + c.duration <= updatedClips[currentTargetIdx].startTime + 0.001)
          .sort((a, b) => (b.startTime + b.duration) - (a.startTime + a.duration));

        const newStartTime = prevClips.length > 0
          ? Number((prevClips[0].startTime + prevClips[0].duration).toFixed(3))
          : 0;

        if (currentTargetIdx >= 0) {
          updatedClips[currentTargetIdx] = { ...updatedClips[currentTargetIdx], startTime: newStartTime };
        }
      }
      return { ...track, clips: updatedClips };
    });

    if (onUpdateTracks) {
      onUpdateTracks(updatedTracks);
    } else {
      updatedTracks.forEach((t, i) => {
        if (t !== tracks[i]) onUpdateTrack(t);
      });
    }
  };

  // --- Tool: Anchor/Glue Selected Clip(s) to Playhead ---
  const handleSnapToPlayhead = () => {
    const idsToSnap = selectedClipIds.size > 0 ? selectedClipIds : selectedClipId ? new Set([selectedClipId]) : new Set<string>();
    if (idsToSnap.size === 0) return;
    onCommitHistory?.();

    let minStartTime = Infinity;
    for (const track of tracks) {
      for (const clip of track.clips) {
        if (idsToSnap.has(clip.id) && clip.startTime < minStartTime) {
          minStartTime = clip.startTime;
        }
      }
    }
    if (minStartTime === Infinity) return;
    const delta = currentTime - minStartTime;

    const updatedTracks = tracks.map((track) => {
      const hasSelected = track.clips.some((c) => idsToSnap.has(c.id));
      if (!hasSelected) return track;
      const updatedClips = track.clips.map((c) =>
        idsToSnap.has(c.id) ? { ...c, startTime: Math.max(0, Number((c.startTime + delta).toFixed(3))) } : c
      );
      return { ...track, clips: updatedClips };
    });

    if (onUpdateTracks) {
      onUpdateTracks(updatedTracks);
    } else {
      updatedTracks.forEach((t, i) => {
        if (t !== tracks[i]) onUpdateTrack(t);
      });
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

  // --- Tool: Duplicate selected clip(s) (copy at startTime + duration) ---
  const handleDuplicateClip = useCallback(() => {
    const idsToDup = selectedClipIds.size > 1 ? selectedClipIds : selectedClipId ? new Set([selectedClipId]) : new Set<string>();
    if (idsToDup.size === 0) return;
    onCommitHistory?.();

    const now = Date.now();
    const newIds = new Set<string>();
    const updatedTracks = tracks.map((track) => {
      const clipsToDup = track.clips.filter((c) => idsToDup.has(c.id));
      if (clipsToDup.length === 0) return track;
      const newClips = clipsToDup.map((clip, i) => {
        const newId = `clip-dup-${now}-${i}-${clip.id}`;
        newIds.add(newId);
        return {
          ...clip,
          id: newId,
          name: `${clip.name} (Cópia)`,
          startTime: clip.startTime + clip.duration,
        };
      });
      return { ...track, clips: [...track.clips, ...newClips] };
    });

    if (onUpdateTracks) {
      onUpdateTracks(updatedTracks);
    } else {
      updatedTracks.forEach((t, i) => {
        if (t !== tracks[i]) onUpdateTrack(t);
      });
    }
    setSelectedClipIds(newIds);
    setSelectedClipId(Array.from(newIds)[0] ?? null);
  }, [selectedClipId, selectedClipIds, tracks, onCommitHistory, onUpdateTrack, onUpdateTracks]);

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
      } else if (e.key === 'Home' || e.code === 'Home') {
        e.preventDefault();
        handleGoToStart();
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
  }, [handleCopyClip, handleCutClip, handlePasteClip, handleDuplicateClip, handleDeleteClip, handleSplitClip, selectedClipId, selectedClipIds, selectedTrackId, tracks, onSelectTrack, onDeleteTrack, onDeleteTracks, showConfirm, activeMarkers, onSeek, handleGoToStart]);

  // --- Audio Upload to Track ---
  const processAudioFile = async (file: File, trackId: string) => {
    try {
      const { buffer, peaks } = await audioEngine.decodeAudioFile(file);
      const storageUrl = await storeProjectAudio(file, file.name, projectId || '_library');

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
    }
  };

  const triggerAudioUpload = async (trackId: string) => {
    targetUploadTrackIdRef.current = trackId;

    const isTauriRuntime = typeof window !== 'undefined' && !!(window as any).__TAURI__;

    if (isTauriRuntime) {
      try {
        const { open } = await import('@tauri-apps/api/dialog');
        const { readBinaryFile } = await import('@tauri-apps/api/fs');

        const selected = await open({
          multiple: false,
          directory: false,
          title: 'Selecionar arquivo de áudio',
          filters: [{
            name: 'Audio files',
            extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'aiff', 'aif'],
          }],
        });

        if (!selected || typeof selected !== 'string') return;

        const fileName = selected.split(/[\\/]/).pop() || 'audio-import';
        const binary = await readBinaryFile(selected);
        const fileBuffer = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength) as ArrayBuffer;
        const file = new File([fileBuffer], fileName, { type: 'audio/*' });
        await processAudioFile(file, trackId);
        return;
      } catch (error) {
        console.warn('[Timeline] Falha ao abrir seletor nativo Tauri, usando fallback do navegador:', error);
      }
    }

    if (fileInputRef.current) fileInputRef.current.click();
  };

  const handleAudioFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const trackId = targetUploadTrackIdRef.current;
    if (!file || !trackId) return;

    await processAudioFile(file, trackId);

    if (fileInputRef.current) fileInputRef.current.value = '';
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
        bpm={bpm}
        onChangeBpm={onChangeBpm}
        isMetronomeActive={isMetronomeActive}
        onToggleMetronome={onToggleMetronome}
        isCountInActive={isCountInActive}
        onToggleCountIn={onToggleCountIn}
        countInBeat={countInBeat}
        onUndo={onUndo}
        onRedo={onRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        isLoopActive={isLoopActive}
        onToggleLoop={() => setIsLoopActive((v) => !v)}
        // Clip edit tools & snapping — active quando há 1+ clipes selecionados
        selectedClipId={selectedClipId ?? (selectedClipIds.size > 0 ? Array.from(selectedClipIds)[0] : null)}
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
          if (activeVideoTracks.length > 0) {
            const anyVisible = activeVideoTracks.some((vt) => vt.isVisible);
            const updated = activeVideoTracks.map((vt) => ({ ...vt, isVisible: !anyVisible }));
            if (onUpdateVideoTracks) onUpdateVideoTracks(updated);
            else if (onUpdateVideoTrack) onUpdateVideoTrack(updated[0]);
          } else {
            setEditingVideoTrack(null);
            setIsVideoModalOpen(true);
          }
        }}
        onOpenImportVideo={() => {
          setEditingVideoTrack(null);
          setIsVideoModalOpen(true);
        }}
        hasVideoTrack={activeVideoTracks.length > 0}
        isVideoMonitorVisible={activeVideoTracks.some((vt) => vt.isVisible)}
      />

      {projectTabs.length > 0 && (
        <div className="daw-project-tabs flex h-[28px] flex-shrink-0 items-center overflow-x-auto border-b border-zinc-800 px-2">
          {projectTabs.map((tab) => {
            const isActive = tab.id === activeProjectTabId;
            return (
              <div key={tab.id} className={`daw-project-tab group flex h-full max-w-[220px] min-w-[96px] items-center border-r ${isActive ? 'is-active' : ''}`}>
                <button
                  type="button"
                  title={tab.hasUnsavedChanges ? `${tab.name} * (alterações não salvas)` : tab.name}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectProjectTab?.(tab.id)}
                  className="min-w-0 flex-1 truncate px-3 text-left text-[12px]"
                >
                  {tab.name}
                  {tab.hasUnsavedChanges && (
                    <span className="text-amber-400 font-bold" aria-label="Alterações não salvas"> *</span>
                  )}
                </button>
                {projectTabs.length > 1 && (
                  <button
                    type="button"
                    title={`Fechar ${tab.name}`}
                    aria-label={`Fechar ${tab.name}`}
                    onClick={() => onCloseProjectTab?.(tab.id)}
                    className="daw-project-tab-close mr-1 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-sm opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            title="Novo projeto"
            aria-label="Novo projeto"
            onClick={onCreateProjectTab}
            className="daw-project-tab-add ml-1 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-sm"
          >
            <Plus size={14} />
          </button>
        </div>
      )}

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
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setEditingVideoTrack(null);
                  setIsVideoModalOpen(true);
                }}
                className="text-zinc-400 hover:text-red-400 p-0.5 transition-colors cursor-pointer"
                title="Adicionar Canal de Vídeo / Importar Vídeo"
              >
                <Film size={14} />
              </button>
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
                      className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all ${isMetronomeMuted ? 'bg-rose-600 text-white border-rose-500 shadow-sm' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
                        }`}
                      title="Mute do Metrônomo"
                    >M</button>
                    <button
                      onClick={() => {
                        const next = !isMetronomeSoloed;
                        setIsMetronomeSoloed(next);
                        audioEngine.setMetronomeSolo(next);
                      }}
                      className={`w-5 h-5 flex items-center justify-center rounded text-[8px] font-black border transition-all ${isMetronomeSoloed ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-sm' : 'bg-zinc-800 text-zinc-400 hover:text-white border-zinc-700/60'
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

            {/* Video Track Headers (múltiplos canais de vídeo) */}
            {activeVideoTracks.map((vt) => (
              <VideoTrackHeader
                key={vt.id}
                videoTrack={vt}
                onUpdateVideoTrack={(updated) => handleUpdateSingleVideoTrack(updated)}
                onRemoveVideoTrack={() => handleRemoveSingleVideoTrack(vt.id)}
                onOpenImportModal={() => {
                  setEditingVideoTrack(vt);
                  setIsVideoModalOpen(true);
                }}
                onToggleMonitorVisibility={() => {
                  handleUpdateSingleVideoTrack({ ...vt, isVisible: !vt.isVisible });
                }}
                height={54}
              />
            ))}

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
                    data-track-id={track.id}
                    style={{ height: `${h}px` }}
                    className={`track-header-item relative flex flex-col justify-between transition-all ${dragOverTrackId === track.id ? 'ring-2 ring-inset ring-indigo-400' : ''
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
                    <div className="w-full h-full min-h-0 overflow-hidden relative z-20 pointer-events-auto">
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
                        onContextMenu={handleOpenContextMenu}
                        onDragStart={handleTrackDragStart}
                        onPointerReorderStart={handleTrackPointerDown}
                        isActive={isPlaying || isRecording}
                        takesCount={track.takes?.length}
                        isTakesExpanded={expandedTakeTrackIds.has(track.id)}
                        onToggleTakes={() => toggleTakeLanes(track.id)}
                      />
                    </div>
                    {/* Track Height Resize Handle (específico para esta faixa no cabeçalho) */}
                    <div
                      onMouseDown={(e) => handleTrackResizeMouseDown(e, track.id)}
                      onDoubleClick={() => setTrackHeights((prev) => {
                        const next = { ...prev };
                        delete next[track.id];
                        return next;
                      })}
                      className="absolute -bottom-[3px] left-0 right-0 h-[6px] cursor-row-resize flex items-center justify-center transition-colors group z-10 hover:bg-indigo-500/40 pointer-events-auto"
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
            {/* Exactly 1 empty track slot after the last track */}
            {tracks.length > 0 || visualItems.length > 0 ? (
              <div
                className="w-full border-b border-dashed border-zinc-800/80 hover:border-zinc-700 bg-zinc-950/40 hover:bg-zinc-900/30 flex items-center justify-center gap-2 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer select-none flex-shrink-0"
                style={{ height: `${defaultTrackHeight}px` }}
                onClick={() => {
                  setAddTrackModalMode('track');
                  setAddTrackTargetGroupId(undefined);
                  setIsAddTrackOpen(true);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setAddTrackModalMode('track');
                  setAddTrackTargetGroupId(undefined);
                  setIsAddTrackOpen(true);
                }}
                title="Clique para adicionar uma nova faixa"
              >
                <Plus size={14} className="text-zinc-500" />
                <span className="text-xs font-medium">Nova Faixa</span>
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
              rightDragStartRef.current = {
                x: e.clientX,
                y: e.clientY,
                scrollLeft: timelineContainerRef.current?.scrollLeft || 0,
                scrollTop: timelineContainerRef.current?.scrollTop || 0,
              };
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
              <div
                className="w-3.5 h-3.5 bg-red-500 rotate-45 -ml-[6.5px] shadow-md border border-white/60 pointer-events-none"
                style={{ marginTop: '5px' }}
              />
              <div className="w-0.5 h-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] pointer-events-none" />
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

            {/* Continuous Playhead Needle passing through Section Markers Lane */}
            <div
              ref={markerLanePlayheadRef}
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 pointer-events-none z-30 shadow-[0_0_8px_rgba(239,68,68,0.9)]"
              style={{ left: 0, transform: `translateX(${currentTime * pixelsPerSecond}px)` }}
            />
          </div>


          {/* Track Lanes Container — Grid background strictly over active tracks and the single empty track lane */}
          <div
            onClick={handleTimelineLaneClick}
            onMouseMove={handleTimelineMouseMove}
            onMouseLeave={handleTimelineMouseLeave}
            className="relative cursor-crosshair flex-shrink-0"
            style={{
              width: `${timelineWidth}px`,
            }}
          >
            {/* Grid beat & bar lines background (Subtle dark gray vertical guide lines) */}
            {(isGridVisible ?? true) && (
              <div className="absolute inset-0 pointer-events-none min-h-full h-full overflow-hidden">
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

            {/* Video Sync Track Lanes (múltiplos canais de vídeo) */}
            {activeVideoTracks.map((vt) => (
              <VideoTimelineLane
                key={vt.id}
                videoTrack={vt}
                onUpdateVideoTrack={(updated) => handleUpdateSingleVideoTrack(updated)}
                onOpenMonitor={() => handleUpdateSingleVideoTrack({ ...vt, isVisible: true })}
                pixelsPerSecond={pixelsPerSecond}
                timelineWidth={timelineWidth}
                height={54}
              />
            ))}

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
                      if (hasDraggedMarqueeRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      handleOpenContextMenu(e, track);
                    }}
                    data-track-id={track.id}
                    className={`track-row-item border-b relative transition-all duration-150 ${isTrackSelected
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

                    {/* Track Height Resize Handle (Timeline lane) */}
                    <div
                      onMouseDown={(e) => handleTrackResizeMouseDown(e, track.id)}
                      onDoubleClick={() => setTrackHeights((prev) => {
                        const next = { ...prev };
                        delete next[track.id];
                        return next;
                      })}
                      className="absolute -bottom-[3px] left-0 right-0 h-[6px] cursor-row-resize z-20 hover:bg-indigo-500/40 group transition-colors"
                      title={`Arraste para ajustar altura DESTA faixa (${h}px) — duplo clique para restaurar`}
                    />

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
                          className={`audio-clip-block group absolute top-1 bottom-1 rounded-md overflow-hidden cursor-grab active:cursor-grabbing border border-zinc-800/80 bg-zinc-900/50 backdrop-blur-sm shadow-md transition-all duration-150 select-none flex flex-col justify-between ${isClipSelected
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
                            className={`audio-clip-block group absolute top-1 bottom-1 rounded border border-zinc-850 bg-zinc-900/70 px-2 flex items-center justify-between cursor-pointer transition-all shadow-xs ${isClipSelected ? 'border-indigo-400 ring-2 ring-indigo-400 bg-zinc-800 text-white z-20 brightness-110' : 'hover:border-zinc-700 text-zinc-300'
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
            {/* Exactly 1 empty track lane slot after the last track */}
            {tracks.length > 0 && (
              <div
                className="w-full border-b border-dashed border-zinc-800/60 hover:bg-zinc-900/10 relative transition-colors cursor-crosshair flex-shrink-0"
                style={{ height: `${defaultTrackHeight}px`, width: `${timelineWidth}px` }}
                onClick={handleTimelineLaneClick}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                  }
                }}
                onDrop={(e) => {
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    onImportFiles?.(e.dataTransfer.files);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setAddTrackModalMode('track');
                  setAddTrackTargetGroupId(undefined);
                  setIsAddTrackOpen(true);
                }}
                title="Espaço para nova faixa — clique para posicionar o marcador, solte arquivos de áudio/vídeo ou botão direito para adicionar faixa"
              />
            )}

            {/* Magnetic Anchor Guideline (Glowing Cyan Line when Snapped) */}
            {snapGuideX !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-40 pointer-events-none shadow-[0_0_12px_rgba(6,182,212,1)]"
                style={{ left: `${snapGuideX}px` }}
              >
                <div className="sticky top-2 left-1.5 px-2 py-0.5 bg-cyan-500 text-neutral-950 font-bold font-mono text-[9px] rounded shadow-lg whitespace-nowrap">
                  ⚓ {snapLabel || 'Âncora'}
                </div>
              </div>
            )}

            {/* Mouse Hover Time Hairline & Floating Badge */}
            <div
              ref={hoverCursorRef}
              className="absolute top-0 bottom-0 pointer-events-none z-45"
              style={{ left: 0, display: 'none' }}
            >
              {/* Vertical hairline sutil com brilho ciano suave */}
              <div className="w-[1px] h-full bg-cyan-400/50 border-r border-dashed border-cyan-400/70 shadow-[0_0_8px_rgba(6,182,212,0.4)]" />

              {/* Floating Time Pill Badge */}
              <div
                ref={hoverBadgeRef}
                className="absolute px-2 py-0.5 rounded-sm shadow-xl font-mono text-[9px] font-bold text-white bg-zinc-900/95 border border-cyan-500/50 backdrop-blur-md flex items-center gap-1.5 whitespace-nowrap select-none pointer-events-none"
                style={{ top: 8, left: 6 }}
              >
                <span ref={hoverTimeTextRef} className="text-cyan-300 font-black">
                  00:00.00
                </span>
                <span className="text-zinc-600 font-normal">|</span>
                <span ref={hoverBarBeatTextRef} className="text-zinc-300 font-medium">
                  Comp. 1.1
                </span>
              </div>
            </div>

            {/* Playhead Vertical Line — strictly on top of all tracks and clips (z-50) */}
            <div
              ref={playheadRef}
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-50 pointer-events-none shadow-[0_0_10px_rgba(239,68,68,1)]"
              style={{ left: 0, transform: `translateX(${currentTime * pixelsPerSecond}px)` }}
            />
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
          onOpenAppearance={() => {
            setAppearanceTrack(contextMenuState.track);
            setContextMenuState(null);
          }}
          onOpenSoundProperties={() => {
            setSoundPropertiesTrack(contextMenuState.track);
            setContextMenuState(null);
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
                        className={`h-9 rounded-xl flex items-center justify-center transition-all ${isSelected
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

      {/* Video Sync Floating Monitors (múltiplos canais de vídeo) */}
      {activeVideoTracks.filter((vt) => vt.isVisible).map((vt) => (
        <VideoSyncMonitor
          key={vt.id}
          videoTrack={vt}
          onUpdateVideoTrack={(updated) => handleUpdateSingleVideoTrack(updated)}
          onClose={() => handleUpdateSingleVideoTrack({ ...vt, isVisible: false })}
          currentTime={currentTime}
        />
      ))}

      {/* Video Import Modal */}
      <ImportVideoModal
        isOpen={isVideoModalOpen}
        projectId={projectId}
        onClose={() => {
          setIsVideoModalOpen(false);
          setEditingVideoTrack(null);
        }}
        onImport={(vt) => {
          if (editingVideoTrack) {
            handleUpdateSingleVideoTrack(vt);
          } else {
            const next = [...activeVideoTracks, vt];
            if (onUpdateVideoTracks) {
              onUpdateVideoTracks(next);
            } else if (onUpdateVideoTrack) {
              onUpdateVideoTrack(next[0]);
            }
            videoSyncEngine.setVideoTracks(next);
          }
          setEditingVideoTrack(null);
          setIsVideoModalOpen(false);
        }}
        currentVideoTrack={editingVideoTrack || undefined}
      />

      {/* Track Appearance Modal (Cor & Ícones Pequenos) */}
      {appearanceTrack && (
        <TrackAppearanceModal
          isOpen={Boolean(appearanceTrack)}
          onClose={() => setAppearanceTrack(null)}
          track={appearanceTrack}
          onSave={(color, icon) => {
            onUpdateTrack({ ...appearanceTrack, color, icon });
            setAppearanceTrack(null);
          }}
        />
      )}

      {/* Musical Properties Modal */}
      {soundPropertiesTrack && (
        <SoundPropertiesModal
          isOpen={Boolean(soundPropertiesTrack)}
          onClose={() => setSoundPropertiesTrack(null)}
          track={soundPropertiesTrack}
          onUpdateTrack={(updated) => {
            onUpdateTrack(updated);
            setSoundPropertiesTrack(updated);
          }}
        />
      )}
    </div>
  );
};

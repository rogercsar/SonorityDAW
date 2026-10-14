import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { ProjectData, AudioTrack, AudioClip, TrackPlugins, AudioDeviceSettings, AIMixRecommendation, VSProject, INSTRUMENT_PRESETS, InstrumentType, VideoTrackData } from './types/daw';
import { audioEngine } from './services/audioEngine';
import { videoSyncEngine } from './services/videoSyncEngine';
import { getDefaultDemoProject, createEmptyProject, saveProject, getStoredLocalProjects, loadUserProjects, saveUserProfile, fetchUserProfile, deleteProject, storeProjectAudio, loadAudioFromStorage, getProjectFingerprint } from './services/projectService';
import { convertVSProjectToDAW, getVSBufferCache, setVSBufferCache } from './services/vsProjectService';
import { supabase, isSupabaseConfigured } from './services/supabase';
import { isTauriDesktop, listDesktopUserProfiles, saveDesktopUserProfile } from './services/desktopStorage';
import { storeLocalVideo } from './services/videoStorageService';
import { Music } from 'lucide-react';

// Pages
const LandingPage = lazy(() => import('./components/landing/LandingPage').then((module) => ({ default: module.LandingPage })));
const DashboardPage = lazy(() => import('./components/dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const VSProjectsPage = lazy(() => import('./components/vs/VSProjectsPage').then((module) => ({ default: module.VSProjectsPage })));
const RecordingProjectsPage = lazy(() => import('./components/recording/RecordingProjectsPage').then((module) => ({ default: module.RecordingProjectsPage })));

// DAW Studio Components
import type { LayoutMode } from './components/daw/Toolbar';
const Toolbar = lazy(() => import('./components/daw/Toolbar').then((module) => ({ default: module.Toolbar })));
const Timeline = lazy(() => import('./components/daw/Timeline').then((module) => ({ default: module.Timeline })));
const Mixer = lazy(() => import('./components/daw/Mixer').then((module) => ({ default: module.Mixer })));
const PluginRack = lazy(() => import('./components/plugins/PluginRack').then((module) => ({ default: module.PluginRack })));
const AIMasterModal = lazy(() => import('./components/ai/AIMasterModal').then((module) => ({ default: module.AIMasterModal })));
const ExportModal = lazy(() => import('./components/export/ExportModal').then((module) => ({ default: module.ExportModal })));
const AudioSettingsModal = lazy(() => import('./components/settings/AudioSettingsModal').then((module) => ({ default: module.AudioSettingsModal })));
const MedusaRouterModal = lazy(() => import('./components/daw/MedusaRouterModal').then((module) => ({ default: module.MedusaRouterModal })));
const AuthModal = lazy(() => import('./components/auth/AuthModal').then((module) => ({ default: module.AuthModal })));
const CountInOverlay = lazy(() => import('./components/daw/CountInOverlay').then((module) => ({ default: module.CountInOverlay })));
const KeyboardShortcutsModal = lazy(() => import('./components/daw/KeyboardShortcutsModal').then((module) => ({ default: module.KeyboardShortcutsModal })));
const ProfileView = lazy(() => import('./components/profile/ProfileView').then((module) => ({ default: module.ProfileView })));
import { useMIDI, midiService } from './hooks/useMIDI';
import { useEscapeKey } from './hooks/useEscapeKey';
import { useDialog } from './context/DialogContext';
const AboutUpdatesModal = lazy(() => import('./components/common/AboutUpdatesModal').then((module) => ({ default: module.AboutUpdatesModal })));
import { virtualInstrumentEngine, VI_PRESETS, convertUserInstrumentToPreset } from './services/virtualInstrumentEngine';
import { userInstrumentsService } from './services/userInstrumentsService';
const VirtualInstrumentRack = lazy(() => import('./components/instruments/VirtualInstrumentRack').then((module) => ({ default: module.VirtualInstrumentRack })));
const CompanionScannerModal = lazy(() => import('./components/instruments/CompanionScannerModal').then((module) => ({ default: module.CompanionScannerModal })));
import { companionService } from './services/companionService';
import { ScannedPluginItem } from './types/companion';
const MenuBar = lazy(() => import('./components/daw/MenuBar').then((module) => ({ default: module.MenuBar })));
const TelaoView = lazy(() => import('./components/daw/TelaoView').then((module) => ({ default: module.TelaoView })));
const UnsavedChangesModal = lazy(() => import('./components/daw/UnsavedChangesModal').then((module) => ({ default: module.UnsavedChangesModal })));

// Navigation view type
type AppView = 'landing' | 'dashboard' | 'vs' | 'recording' | 'studio' | 'profile' | 'telao';
const LAST_ACTIVE_PROJECT_KEY = 'sonority_last_project_id';

function getAudioTrackChanges(current: AudioTrack, updated: AudioTrack): Partial<AudioTrack> {
  return Object.fromEntries(
    Object.entries(updated).filter(([key, value]) => !Object.is(current[key as keyof AudioTrack], value))
  ) as Partial<AudioTrack>;
}

function isInstrumentTrack(track: AudioTrack | undefined | null): boolean {
  if (!track) return false;
  return Boolean(track.viPresetId || track.instrument || virtualInstrumentEngine.hasInstrument(track.id));
}

function resolveMidiTargetTracks(
  tracks: AudioTrack[],
  activeVITrackId: string | null,
  selectedTrackId: string | null,
): AudioTrack[] {
  if (activeVITrackId) {
    const openRack = tracks.find((t) => t.id === activeVITrackId);
    if (openRack) return [openRack];
  }

  const armedInstruments = tracks.filter((t) => t.isArmed && isInstrumentTrack(t));
  if (armedInstruments.length > 0) return armedInstruments;

  if (selectedTrackId) {
    const selected = tracks.find((t) => t.id === selectedTrackId);
    if (selected && isInstrumentTrack(selected)) return [selected];
  }

  const firstInstrument = tracks.find((t) => isInstrumentTrack(t));
  return firstInstrument ? [firstInstrument] : [];
}

const COMPUTER_PIANO_KEYS: Record<string, number> = {
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11,
  k: 12, o: 13, l: 14, p: 15,
};

function getMostRecentProject(projects: ProjectData[]): ProjectData | undefined {
  const activeId = localStorage.getItem(LAST_ACTIVE_PROJECT_KEY);
  return projects.find((saved) => saved.id === activeId) ||
    [...projects].sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''))[0];
}

function getInitialProject(): ProjectData {
  try {
    const projects = getStoredLocalProjects();
    return getMostRecentProject(projects) || getDefaultDemoProject();
  } catch {
    return getDefaultDemoProject();
  }
}

function getProjectEndTime(project: ProjectData): number {
  return project.tracks.reduce((projectEnd, track) => {
    const trackEnd = track.clips.reduce(
      (end, clip) => Math.max(end, (clip.startTime || 0) + (clip.duration || 0)),
      0,
    );
    return Math.max(projectEnd, trackEnd);
  }, 0);
}

async function restoreProjectAudioBuffers(project: ProjectData): Promise<ProjectData> {
  const demo = project.id === 'demo-project-01' ? getDefaultDemoProject() : null;
  const tracks = await Promise.all((project.tracks || []).map(async (track, trackIndex) => {
    const restoreClips = async (clips: AudioClip[], fallbackClips: AudioClip[] = []) => Promise.all(clips.map(async (clip, clipIndex) => {
      let audioBuffer = clip.audioBuffer || getVSBufferCache(clip.id) || getVSBufferCache(clip.trackId);
      if (!audioBuffer && clip.audioUrl) {
        try {
          const blob = await loadAudioFromStorage(clip.audioUrl);
          if (blob) {
            const arrayBuf = await blob.arrayBuffer();
            audioBuffer = await audioEngine.getAudioContext().decodeAudioData(arrayBuf);
            setVSBufferCache(clip.id, audioBuffer);
            setVSBufferCache(clip.trackId, audioBuffer);
          }
        } catch (err) {
          console.warn(`[Project] Falha ao carregar áudio do clip "${clip.name}":`, err);
        }
      }
      const finalBuffer = audioBuffer || fallbackClips[clipIndex]?.audioBuffer;
      const peaks = (clip.peaks && clip.peaks.length > 0)
        ? clip.peaks
        : finalBuffer
        ? audioEngine.extractPeaks(finalBuffer, 400)
        : fallbackClips[clipIndex]?.peaks || [];

      return {
        ...clip,
        audioBuffer: finalBuffer,
        peaks,
      };
    }));
    const clips = await restoreClips(track.clips || [], demo?.tracks[trackIndex]?.clips || []);
    const takes = track.takes
      ? await Promise.all(track.takes.map((take) => restoreClips(take)))
      : undefined;
    return { ...track, isArmed: false, clips, takes };
  }));
  return { ...project, tracks };
}

function mergeRestoredAudioBuffers(current: ProjectData, restored: ProjectData): ProjectData {
  const restoredClips = new Map<string, AudioClip>();
  for (const track of restored.tracks) {
    for (const clip of [...track.clips, ...(track.takes || []).flat()]) {
      restoredClips.set(clip.id, clip);
    }
  }

  const restoreClips = (clips: AudioClip[]) => clips.map((clip) => {
    const restoredClip = restoredClips.get(clip.id);
    return restoredClip
      ? {
          ...clip,
          audioBuffer: restoredClip.audioBuffer,
          peaks: clip.peaks?.length ? clip.peaks : restoredClip.peaks,
        }
      : clip;
  });

  return {
    ...current,
    tracks: current.tracks.map((track) => ({
      ...track,
      clips: restoreClips(track.clips),
      takes: track.takes?.map(restoreClips),
    })),
  };
}

export const isDesktopApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as any).__TAURI_IPC__ ||
    (window as any).__TAURI__ ||
    window.location.origin.includes('tauri://') ||
    window.location.origin.includes('tauri.localhost')
  );
};

export function App() {
  const { showAlert, showConfirm, showPrompt } = useDialog();
  const [isCompanionScannerOpen, setIsCompanionScannerOpen] = useState(false);

  // ─── Startup Plugin Pre-scan ──────────────────────────────────────────────────
  const [startupScanDone, setStartupScanDone] = useState(() => {
    try { return Boolean(localStorage.getItem('sonority_startup_scan_done')); } catch { return false; }
  });
  const [startupScanRunning, setStartupScanRunning] = useState(false);
  const [startupScanProgress, setStartupScanProgress] = useState(0);
  const [startupScanCount, setStartupScanCount] = useState(0);
  // ─── Navigation ─────────────────────────────────────────────────────────────
  const isDesktop = isDesktopApp();

  const [currentView, setCurrentView] = useState<AppView>(() => {
    try {
      // Se a URL explicitamente pede telão, abre telão
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('view') === 'telao' || window.location.hash.includes('telao')) {
          return 'telao';
        }
      }

      const isDesktopEnv = isDesktopApp();
      const storedUser = localStorage.getItem('sonority_user');
      const storedView = localStorage.getItem('sonority_current_view') as AppView;

      // Se não veio view=telao na URL, limpa 'telao' do storage para nunca prender o usuário
      if (storedView === 'telao') {
        try { localStorage.removeItem('sonority_current_view'); } catch {}
      }

      if (storedUser) {
        if (storedView && storedView !== 'landing' && storedView !== 'telao') return storedView;
        return 'dashboard';
      }

      // No instalador desktop (Tauri), nunca exibe landing page; abre direto na tela de cadastro/login
      if (isDesktopEnv) {
        return 'dashboard';
      }

      return 'landing';
    } catch {
      return 'landing';
    }
  });

  // Listener para troca de rota via URL direta (ex: telão)
  useEffect(() => {
    const handleUrlChange = () => {
      if (typeof window === 'undefined') return;
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('view') === 'telao' || window.location.hash.includes('telao')) {
        setCurrentView('telao');
      } else if (currentView === 'telao') {
        setCurrentView('studio');
      }
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [currentView]);

  // ─── Auth ────────────────────────────────────────────────────────────────────
  const [user, setUser] = useState<any>(() => {
    try {
      const stored = localStorage.getItem('sonority_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    // Nunca persistir 'telao' como visualização padrão para não travar a aplicação no reload
    if (currentView && currentView !== 'telao') {
      localStorage.setItem('sonority_current_view', currentView);
    }
    // Parar reprodução e resetar reprodução imediatamente ao sair da DAW/estúdio
    if (currentView !== 'studio' && currentView !== 'telao') {
      try {
        audioEngine.stop();
      } catch { }
      setIsPlaying(false);
    }
  }, [currentView]);

  // Inicializa o link WebSocket com o Companion App e motor nativo de áudio
  useEffect(() => {
    companionService.initWebSocket();
    if (isTauriDesktop()) {
      companionService.startNativeAudio({
        host_api: undefined,
        output_device_name: undefined,
        input_device_name: undefined,
        sample_rate: 48000,
        buffer_size: 128,
        direct_monitoring: false,
        input_gain: 1.0,
        master_volume: 1.0,
      }).then((status) => {
        console.info(`[App.tsx] Motor Nativo de Baixa Latência Ativado: ${status.active_output_device} (${status.latency_ms}ms, Buffer ${status.buffer_size})`);
      }).catch((e) => {
        console.warn('[App.tsx] Falha ao iniciar motor nativo:', e);
      });
    }
  }, []);

  // ─── Startup Plugin Pre-scan (roda na primeira abertura ou ao forçar rescan) ──
  useEffect(() => {
    if (startupScanDone) return; // já escaneou antes — não escanear novamente
    if (!isDesktop) {
      setStartupScanDone(true);
      return;
    }
    let cancelled = false;
    const runScan = async () => {
      setStartupScanRunning(true);
      setStartupScanProgress(0);
      try {
        // Simula progresso enquanto a busca real ocorre
        const progressInterval = setInterval(() => {
          setStartupScanProgress((p) => Math.min(p + Math.random() * 15, 90));
        }, 180);

        const results: ScannedPluginItem[] = await companionService.scanDirectories({
          scanVst2: true,
          scanVst3: true,
          scanSoundFonts: true,
          scanWavSamples: false,
        });

        clearInterval(progressInterval);
        if (cancelled) return;

        setStartupScanProgress(100);
        setStartupScanCount(results.length);

        // Armazena resultados no localStorage para uso posterior pelos racks
        try {
          localStorage.setItem('sonority_scanned_plugins', JSON.stringify(results));
          localStorage.setItem('sonority_startup_scan_done', '1');
        } catch {}

        setTimeout(() => {
          if (!cancelled) {
            setStartupScanDone(true);
            setStartupScanRunning(false);
          }
        }, 1200);
      } catch {
        if (!cancelled) {
          setStartupScanDone(true);
          setStartupScanRunning(false);
        }
      }
    };

    // Pequeno delay para não bloquear a renderização inicial
    const timer = setTimeout(runScan, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [startupScanDone]);

  // ─── AudioContext unlock on first user gesture ────────────────────────────────
  // Browsers block AudioContext from starting until a user gesture. We register a
  // one-time listener here so the context is created + resumed on the very first
  // interaction, silencing the "was not allowed to start" console warnings.
  useEffect(() => {
    const unlock = () => {
      audioEngine.init();
      audioEngine.resumeContext().catch(() => {});
    };
    window.addEventListener('click', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    window.addEventListener('touchstart', unlock, { once: true, capture: true });
    return () => {
      window.removeEventListener('click', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
      window.removeEventListener('touchstart', unlock, { capture: true });
    };
  }, []);

  // ─── Project State ───────────────────────────────────────────────────────────
  const [project, setProject] = useState<ProjectData>(() => getInitialProject());
  const [openProjectTabs, setOpenProjectTabs] = useState<ProjectData[]>(() => [project]);
  const [activeProjectTabId, setActiveProjectTabId] = useState(project.id);
  const [savedProjectsList, setSavedProjectsList] = useState<ProjectData[]>([]);
  const [asyncStatus, setAsyncStatus] = useState<{ kind: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isImportingMedia, setIsImportingMedia] = useState(false);
  const projectRef = useRef(project);

  useEffect(() => {
    if (!asyncStatus) return;

    const timeout = window.setTimeout(() => {
      setAsyncStatus(null);
    }, asyncStatus.kind === 'error' ? 5000 : 3500);

    return () => window.clearTimeout(timeout);
  }, [asyncStatus]);
  projectRef.current = project;

  // ─── Unsaved Changes Tracking & Clean Exit ────────────────────────────────────
  const savedFingerprintsMapRef = useRef<Record<string, string>>({
    [project.id]: getProjectFingerprint(project),
  });
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const hasUnsavedChangesRef = useRef(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;
  const isForceClosingRef = useRef(false);

  const [unsavedPromptConfig, setUnsavedPromptConfig] = useState<{
    isOpen: boolean;
    projectName: string;
    title?: string;
    description?: string;
    confirmLabel?: string;
    discardLabel?: string;
    onProceed: () => void | Promise<void>;
  } | null>(null);

  // Monitora alterações no projeto ativo em relação ao último snapshot salvo
  useEffect(() => {
    if (!savedFingerprintsMapRef.current[project.id]) {
      savedFingerprintsMapRef.current[project.id] = getProjectFingerprint(project);
      setHasUnsavedChanges(false);
      return;
    }
    const currentFp = getProjectFingerprint(project);
    const isDirty = currentFp !== savedFingerprintsMapRef.current[project.id];
    setHasUnsavedChanges(isDirty);
  }, [project]);

  const handleRequestCloseApp = useCallback(() => {
    if (hasUnsavedChangesRef.current) {
      setUnsavedPromptConfig({
        isOpen: true,
        projectName: projectRef.current.name,
        title: 'Salvar alterações do projeto?',
        description: `Existem alterações não salvas no projeto "${projectRef.current.name}". Deseja salvar antes de fechar o aplicativo?`,
        confirmLabel: 'Salvar e Fechar',
        discardLabel: 'Sair sem Salvar',
        onProceed: async () => {
          isForceClosingRef.current = true;
          if (isTauriDesktop()) {
            const { appWindow } = await import('@tauri-apps/api/window');
            await appWindow.close();
          } else {
            window.close();
          }
        },
      });
    } else {
      isForceClosingRef.current = true;
      if (isTauriDesktop()) {
        import('@tauri-apps/api/window').then(({ appWindow }) => appWindow.close());
      } else {
        window.close();
      }
    }
  }, []);

  // Intercepta fechamento de janela no Desktop (Tauri)
  useEffect(() => {
    if (!isTauriDesktop()) return;

    let unlistenFn: (() => void) | undefined;
    import('@tauri-apps/api/window')
      .then(({ appWindow }) => {
        return appWindow.onCloseRequested((event) => {
          if (isForceClosingRef.current) {
            return;
          }
          if (hasUnsavedChangesRef.current) {
            event.preventDefault();
            handleRequestCloseApp();
          }
        });
      })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch((err) => {
        console.warn('[App] Erro ao registrar escuta de fechamento de janela:', err);
      });

    return () => {
      if (unlistenFn) unlistenFn();
    };
  }, [handleRequestCloseApp]);

  // Alerta no navegador Web padrão caso haja alterações não salvas ao fechar aba
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isTauriDesktop() && hasUnsavedChangesRef.current) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const handleSaveAndConfirmUnsaved = async () => {
    if (!unsavedPromptConfig) return;
    setAsyncStatus({ kind: 'info', message: 'Salvando projeto…' });
    const res = await saveProject(projectRef.current);
    if (res.error) {
      setAsyncStatus({ kind: 'error', message: res.error });
      showAlert('Erro ao salvar projeto', res.error, 'error');
      return;
    }
    savedFingerprintsMapRef.current[projectRef.current.id] = getProjectFingerprint(projectRef.current);
    setHasUnsavedChanges(false);
    const proceed = unsavedPromptConfig.onProceed;
    setUnsavedPromptConfig(null);
    await proceed();
  };

  const handleDiscardAndConfirmUnsaved = async () => {
    if (!unsavedPromptConfig) return;
    const proceed = unsavedPromptConfig.onProceed;
    setUnsavedPromptConfig(null);
    await proceed();
  };

  useEffect(() => {
    setOpenProjectTabs((tabs) => tabs.map((tab) => tab.id === activeProjectTabId ? project : tab));
  }, [project, activeProjectTabId]);

  const activateProjectTab = (nextProject: ProjectData) => {
    handleStop();
    audioEngine.cleanupAllTracks();
    virtualInstrumentEngine.allNotesOff();
    setOpenProjectTabs((tabs) => {
      const existing = tabs.some((tab) => tab.id === nextProject.id);
      return existing
        ? tabs.map((tab) => tab.id === nextProject.id ? nextProject : tab)
        : [...tabs, nextProject];
    });
    if (!savedFingerprintsMapRef.current[nextProject.id]) {
      savedFingerprintsMapRef.current[nextProject.id] = getProjectFingerprint(nextProject);
    }
    const currentFp = getProjectFingerprint(nextProject);
    setHasUnsavedChanges(currentFp !== savedFingerprintsMapRef.current[nextProject.id]);
    setActiveProjectTabId(nextProject.id);
    setProject(nextProject);
    setSelectedTrackId(nextProject.tracks[0]?.id || null);
    setUndoStack([]);
    setRedoStack([]);
    localStorage.setItem(LAST_ACTIVE_PROJECT_KEY, nextProject.id);
  };

  const handleCreateProjectTab = () => {
    const nextProject = createEmptyProject();
    activateProjectTab(nextProject);
    setCurrentView('studio');
  };

  const handleNewProjectRequested = () => {
    if (hasUnsavedChangesRef.current) {
      setUnsavedPromptConfig({
        isOpen: true,
        projectName: project.name,
        title: 'Salvar projeto atual?',
        description: `O projeto "${project.name}" possui alterações não salvas. Deseja salvar antes de iniciar um novo projeto?`,
        confirmLabel: 'Salvar e Criar Novo',
        discardLabel: 'Criar sem Salvar',
        onProceed: () => {
          handleCreateProjectTab();
        },
      });
    } else {
      handleCreateProjectTab();
    }
  };

  const handleOpenProjectRequested = () => {
    if (hasUnsavedChangesRef.current) {
      setUnsavedPromptConfig({
        isOpen: true,
        projectName: project.name,
        title: 'Salvar alterações do projeto?',
        description: `O projeto "${project.name}" possui alterações não salvas. Deseja salvar antes de abrir outro projeto?`,
        confirmLabel: 'Salvar e Abrir',
        discardLabel: 'Abrir sem Salvar',
        onProceed: () => {
          navigateTo(project.projectMode === 'vs' ? 'vs' : 'recording');
        },
      });
    } else {
      navigateTo(project.projectMode === 'vs' ? 'vs' : 'recording');
    }
  };

  const handleGoHomeRequested = () => {
    if (hasUnsavedChangesRef.current) {
      setUnsavedPromptConfig({
        isOpen: true,
        projectName: project.name,
        title: 'Salvar alterações do projeto?',
        description: `O projeto "${project.name}" possui alterações não salvas. Deseja salvar antes de voltar ao painel inicial?`,
        confirmLabel: 'Salvar e Voltar',
        discardLabel: 'Voltar sem Salvar',
        onProceed: () => {
          navigateTo('dashboard');
        },
      });
    } else {
      navigateTo('dashboard');
    }
  };

  const handleCloseProjectTab = (projectId: string) => {
    if (openProjectTabs.length < 2) return;
    const target = openProjectTabs.find((tab) => tab.id === projectId);
    if (!target) return;

    const isCurrentActive = projectId === activeProjectTabId;
    const targetFp = isCurrentActive ? getProjectFingerprint(project) : getProjectFingerprint(target);
    const savedFp = savedFingerprintsMapRef.current[projectId];
    const isDirty = targetFp !== savedFp;

    const doClose = () => {
      const closingIndex = openProjectTabs.findIndex((tab) => tab.id === projectId);
      const remainingTabs = openProjectTabs.filter((tab) => tab.id !== projectId);
      setOpenProjectTabs(remainingTabs);
      delete savedFingerprintsMapRef.current[projectId];
      if (projectId === activeProjectTabId) {
        const nextTab = remainingTabs[Math.min(closingIndex, remainingTabs.length - 1)];
        activateProjectTab(nextTab);
      }
    };

    if (isDirty) {
      setUnsavedPromptConfig({
        isOpen: true,
        projectName: target.name,
        title: 'Fechar aba do projeto?',
        description: `A aba "${target.name}" possui alterações não salvas. Deseja salvar antes de fechar esta aba?`,
        confirmLabel: 'Salvar e Fechar Aba',
        discardLabel: 'Fechar sem Salvar',
        onProceed: doClose,
      });
    } else {
      doClose();
    }
  };

  // ─── DAW Playback ─────────────────────────────────────────────────────────────
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartTime, setRecordingStartTime] = useState<number | null>(null);
  const recordingStartTimeRef = useRef<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isMetronomeActive, setIsMetronomeActive] = useState(false);

  useEffect(() => {
    let lastStateUpdateTime = 0;
    const unsubscribe = audioEngine.addTimeUpdateListener((time) => {
      const isAudPlaying = audioEngine.getIsPlaying();
      const now = performance.now();
      // O playhead e o relógio da timeline já rodam a 60fps diretamente no DOM via RAF.
      // Throttlamos a atualização do estado React para ~150ms durante playback contínuo
      // para evitar re-renderizar a árvore de componentes da DAW 60 vezes por segundo.
      if (!isAudPlaying || now - lastStateUpdateTime >= 150) {
        lastStateUpdateTime = now;
        setCurrentTime(time);
      }
    });
    return unsubscribe;
  }, []);

  // ─── Count-in (Contagem Regressiva Pré-Gravação) ──────────────────────────────
  const [isCountInEnabled, setIsCountInEnabled] = useState(true);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const countInTimersRef = useRef<number[]>([]);
  const isCountingInRef = useRef(false);

  // ─── Selection ───────────────────────────────────────────────────────────────
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(() => project.tracks[0]?.id || null);
  const [activePluginTrack, setActivePluginTrack] = useState<AudioTrack | null>(null);
  const [activeVITrack, setActiveVITrack] = useState<AudioTrack | null>(null);
  const selectedTrackIdRef = useRef(selectedTrackId);
  selectedTrackIdRef.current = selectedTrackId;
  const activeVITrackIdRef = useRef<string | null>(activeVITrack?.id ?? null);
  activeVITrackIdRef.current = activeVITrack?.id ?? null;
  const [aiTargetTrack, setAiTargetTrack] = useState<AudioTrack | null>(null);
  const [masterVolume, setMasterVolume] = useState(1.0);

  // ─── Master Bus virtual track (for Master FX chain) ──────────────────────────
  const [masterTrack, setMasterTrack] = useState<AudioTrack>(() => ({
    id: 'master-bus',
    name: '🎚 Master Bus',
    color: '#6366f1',
    volume: 1.0,
    pan: 0,
    isMuted: false,
    isSoloed: false,
    isArmed: false,
    clips: [],
    plugins: {
      eq: { enabled: false, lowGain: 0, lowFreq: 80, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 10000 },
      compressor: { enabled: false, threshold: -24, ratio: 4, attack: 0.003, release: 0.25, knee: 10 },
      delayReverb: { enabled: false, delayTime: 0.25, feedback: 0.3, reverbDecay: 2, mix: 0.15 },
      delay: { enabled: false, delayMs: 250, feedback: 0.3, cutoff: 4000, mix: 0.15, syncToBpm: true },
      distortion: { enabled: false, drive: 0, tone: 3000, mode: 'soft' },
      flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.2 },
      limiter: { enabled: true, ceiling: -0.3, release: 0.05 },
    },
  }));

  const handleUpdateMasterPlugins = (trackId: string, plugins: TrackPlugins) => {
    if (trackId !== 'master-bus') return;
    setMasterTrack((prev) => ({ ...prev, plugins }));
    // Keep activePluginTrack in sync if open
    setActivePluginTrack((prev) => prev?.id === 'master-bus' ? { ...prev, plugins } : prev);
  };

  // ─── Settings ────────────────────────────────────────────────────────────────
  const [audioSettings, setAudioSettings] = useState<AudioDeviceSettings>(() => {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('sonority_audio_settings') : null;
    const saved = raw ? JSON.parse(raw) : null;
    const savedTheme = saved?.theme || localStorage.getItem('sonority_theme');

    return {
      sampleRate: Number(saved?.sampleRate) || 48000,
      bufferSize: Number(saved?.bufferSize) || 512,
      inputDeviceId: saved?.inputDeviceId || 'default',
      outputDeviceId: saved?.outputDeviceId || 'default',
      theme: ['dark', 'midnight', 'cyberpunk', 'light'].includes(savedTheme) ? savedTheme : 'dark',
    };
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sonority_audio_settings', JSON.stringify(audioSettings));
      localStorage.setItem('sonority_theme', audioSettings.theme);
    }

    document.documentElement.classList.remove('theme-light', 'theme-midnight', 'theme-cyberpunk');
    if (audioSettings.theme !== 'dark') {
      document.documentElement.classList.add(`theme-${audioSettings.theme}`);
    }
  }, [audioSettings]);

  // ─── Modals ───────────────────────────────────────────────────────────────────
  const [isAIMasterOpen, setIsAIMasterOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMixerOpen, setIsMixerOpen] = useState(true);
  const [isMedusaRouterOpen, setIsMedusaRouterOpen] = useState(false);
  const [isKeyboardShortcutsOpen, setIsKeyboardShortcutsOpen] = useState(false);
  const [isAboutUpdatesOpen, setIsAboutUpdatesOpen] = useState(false);
  const [isGridVisible, setIsGridVisible] = useState(true);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('standard');
  const [authModalConfig, setAuthModalConfig] = useState<{ isOpen: boolean; mode: 'login' | 'register' }>(() => {
    const isDesktopEnv = isDesktopApp();
    const storedUser = typeof window !== 'undefined' ? localStorage.getItem('sonority_user') : null;
    return {
      // No app desktop instalado, abre a tela de cadastro/login imediatamente se não estiver autenticado
      isOpen: Boolean(isDesktopEnv && !storedUser),
      mode: 'login',
    };
  });

  const hasOpenAppOverlay = Boolean(
    unsavedPromptConfig?.isOpen || authModalConfig.isOpen || isCompanionScannerOpen || isMedusaRouterOpen ||
    isSettingsOpen || isExportOpen || isAIMasterOpen || isKeyboardShortcutsOpen || activePluginTrack || activeVITrack
  );
  const closeTopAppOverlay = useCallback(() => {
    if (unsavedPromptConfig?.isOpen) setUnsavedPromptConfig(null);
    else if (isKeyboardShortcutsOpen) setIsKeyboardShortcutsOpen(false);
    else if (authModalConfig.isOpen) setAuthModalConfig({ isOpen: false, mode: 'login' });
    else if (isCompanionScannerOpen) setIsCompanionScannerOpen(false);
    else if (isMedusaRouterOpen) setIsMedusaRouterOpen(false);
    else if (isSettingsOpen) setIsSettingsOpen(false);
    else if (isExportOpen) setIsExportOpen(false);
    else if (isAIMasterOpen) {
      setIsAIMasterOpen(false);
      setAiTargetTrack(null);
    } else if (activePluginTrack) setActivePluginTrack(null);
    else if (activeVITrack) setActiveVITrack(null);
  }, [unsavedPromptConfig?.isOpen, isKeyboardShortcutsOpen, authModalConfig.isOpen, isCompanionScannerOpen, isMedusaRouterOpen, isSettingsOpen, isExportOpen, isAIMasterOpen, activePluginTrack, activeVITrack]);
  useEscapeKey(closeTopAppOverlay, hasOpenAppOverlay);

  // ─── MIDI Integration (Enhanced Hardware & Virtual Controller) ───────────
  const getTargetTracksForMidiEvent = useCallback(
    (deviceId?: string): AudioTrack[] => {
      // 1. Se a janela de Instrumento Virtual modal estiver aberta:
      // O usuário está auditando e configurando essa faixa específica na tela
      if (activeVITrack) {
        const found = project.tracks.find((t) => t.id === activeVITrack.id) || activeVITrack;
        if (midiService.deviceMatchesTrack(found.midiInputDeviceId, deviceId)) {
          return [found];
        }
      }

      // 2. Faixas atribuídas explicitamente para este controlador (não 'all'/'default'):
      const explicitlyMapped = project.tracks.filter((t) => {
        const assigned = (t.midiInputDeviceId || '').trim();
        return (
          assigned &&
          assigned !== 'all' &&
          assigned !== 'default' &&
          midiService.deviceMatchesTrack(assigned, deviceId)
        );
      });

      if (explicitlyMapped.length > 0) {
        // Se alguma das faixas dedicadas estiver armada com REC, prioriza faixas armadas
        const armedExplicit = explicitlyMapped.filter((t) => t.isArmed);
        return armedExplicit.length > 0 ? armedExplicit : explicitlyMapped;
      }

      // 3. Faixas armadas com REC compatíveis com este dispositivo
      const armedCompatible = project.tracks.filter(
        (t) => t.isArmed && midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
      if (armedCompatible.length > 0) {
        return armedCompatible;
      }

      // 4. Faixa atualmente selecionada na timeline se for compatível
      if (selectedTrackId) {
        const selected = project.tracks.find((t) => t.id === selectedTrackId);
        if (selected && midiService.deviceMatchesTrack(selected.midiInputDeviceId, deviceId)) {
          return [selected];
        }
      }

      // 5. Primeira faixa com instrumento virtual compatível com o dispositivo
      const firstCompatibleVI = project.tracks.find(
        (t) =>
          Boolean(t.viPresetId || t.instrument || virtualInstrumentEngine.hasInstrument(t.id)) &&
          midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
      if (firstCompatibleVI) {
        return [firstCompatibleVI];
      }

      // 6. Qualquer faixa no projeto que seja compatível com o dispositivo
      const anyCompatible = project.tracks.filter((t) =>
        midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
      if (anyCompatible.length > 0) {
        return [anyCompatible[0]];
      }

      // 7. Fallback final: se a faixa selecionada for compatível ou estiver em modo Omni
      if (selectedTrackId) {
        const selected = project.tracks.find((t) => t.id === selectedTrackId);
        if (selected && midiService.deviceMatchesTrack(selected.midiInputDeviceId, deviceId)) {
          return [selected];
        }
      }

      // Se nenhuma faixa é compatível com o hardware que disparou, não envia para faixa incorreta
      return [];
    },
    [project.tracks, activeVITrack, selectedTrackId]
  );

  const handleMidiNoteOn = useCallback(
    (note: number, velocity: number, deviceId?: string) => {
      // 1. Garante inicialização e retomada do contexto de áudio em qualquer plataforma
      try {
        audioEngine.init();
        audioEngine.resume();
        virtualInstrumentEngine.ensureStarted().catch(() => {});
      } catch {}

      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      console.info(`[App.tsx] handleMidiNoteOn: note=${note}, vel=${velocity}, dev="${deviceId || 'computer'}", destinos=[${targetTracks.map((t) => t.name).join(', ')}]`);
      if (targetTracks.length === 0) return;

      targetTracks.forEach((track) => {
        // Se a faixa estiver mutada, silêncio absoluto
        if (track.isMuted) return;

        // Se houver alguma faixa em SOLO e esta não for solo, silêncio absoluto
        const anySoloed = project.tracks.some((t) => t.isSoloed);
        if (anySoloed && !track.isSoloed) return;

        // Garante nós de áudio apenas se ainda não existirem
        if (!audioEngine.getTrackNodes(track.id)) {
          audioEngine.setupTrack(track, project.tracks);
        }

        // 1. Envia nota diretamente para o motor nativo de hardware (ASIO/CoreAudio)
        companionService.sendNativeMidiNoteOn(note, velocity, track.id);

        const presetId = (track.viPresetId || '').toLowerCase();
        const fallbackInstrument = track.instrument ||
          (presetId.includes('bass') ? 'bass' : presetId.includes('piano') ? 'piano' :
            presetId.includes('drum') ? 'drums' : presetId.includes('pad') ? 'pad' :
            presetId.includes('organ') || presetId.includes('org') ? 'organ' :
            presetId.includes('string') || presetId.includes('corda') ? 'strings' :
            presetId.includes('guitar') || presetId.includes('viol') ? 'guitar' : 'synth');

        // Se o preset estiver pronto no virtualInstrumentEngine, dispara por ele
        if (virtualInstrumentEngine.hasInstrument(track.id)) {
          const played = virtualInstrumentEngine.triggerMidiNoteOn(track.id, note, velocity);
          if (played) return;
        }

        // Fallback imediato via sintetizador polifônico do AudioEngine para latência zero
        audioEngine.playMidiNoteOn(note, velocity, track.id, fallbackInstrument);

        // Se a faixa possui preset ou instrumento, carrega assincronamente em segundo plano para próximas notas
        if (track.viPresetId) {
          let preset = VI_PRESETS.find((p) => p.id === track.viPresetId);
          if (!preset) {
            const userInst = userInstrumentsService.getLocalCache().find((i) => i.id === track.viPresetId);
            if (userInst) preset = convertUserInstrumentToPreset(userInst);
          }
          if (preset) {
            virtualInstrumentEngine.loadInstrument(track.id, preset).catch(() => {});
          }
        }
      });
    },
    [project.tracks, getTargetTracksForMidiEvent]
  );

  const handleMidiNoteOff = useCallback(
    (note: number, deviceId?: string) => {
      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      console.info(`[App.tsx] handleMidiNoteOff: note=${note}, dev="${deviceId || 'computer'}", destinos=[${targetTracks.map((t) => t.name).join(', ')}]`);

      if (targetTracks.length === 0) {
        // Failsafe global: se não houve casamento de trilha específica, silencia a nota no AudioEngine e VI
        audioEngine.playMidiNoteOff(note);
        if (selectedTrackId) {
          virtualInstrumentEngine.triggerMidiNoteOff(selectedTrackId, note);
        }
        return;
      }

      targetTracks.forEach((track) => {
        // Finaliza nota no motor nativo de hardware
        companionService.sendNativeMidiNoteOff(note, track.id);

        if (virtualInstrumentEngine.hasInstrument(track.id)) {
          virtualInstrumentEngine.triggerMidiNoteOff(track.id, note);
        }
        // Failsafe duplo: sempre limpa voz no sintetizador nativo do AudioEngine
        audioEngine.playMidiNoteOff(note, track.id);
      });
    },
    [getTargetTracksForMidiEvent, selectedTrackId]
  );

  const handleMidiPitchBend = useCallback(
    (bendValue: number, deviceId?: string) => {
      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      targetTracks.forEach((track) => {
        companionService.sendNativePitchBend(bendValue, track.id);
        virtualInstrumentEngine.setPitchBend(track.id, bendValue);
        audioEngine.setPitchBend(track.id, bendValue);
      });
    },
    [getTargetTracksForMidiEvent]
  );

  const { devices: midiDevices } = useMIDI(handleMidiNoteOn, handleMidiNoteOff, selectedTrackId, project.tracks, handleMidiPitchBend);

  // 2. Silenciamento Preventivo ao Mudar de Track:
  const prevSelectedTrackIdRef = useRef<string | null>(selectedTrackId);

  useEffect(() => {
    const prevTrackId = prevSelectedTrackIdRef.current;
    prevSelectedTrackIdRef.current = selectedTrackId;

    if (prevTrackId && prevTrackId !== selectedTrackId) {
      const prevTrack = project.tracks.find((t) => t.id === prevTrackId);
      // Se houver notas MIDI soando na trilha anterior que não está armada, silencia em lote
      if (prevTrack && !prevTrack.isArmed) {
        virtualInstrumentEngine.allMidiNotesOff(prevTrackId);
        audioEngine.allMidiNotesOff(prevTrackId);
      }
    }

    // Sincroniza a trilha selecionada com o AudioEngine para controle de barramento de hardware
    audioEngine.setSelectedTrack(selectedTrackId);
  }, [selectedTrackId, project.tracks]);

  // Garante barramentos e nós de áudio isolados para todas as pistas desde o início
  useEffect(() => {
    if (project?.tracks) {
      project.tracks.forEach((t) => {
        audioEngine.setupTrack(t, project.tracks);
        // Pre-carrega instrumentos virtuais para faixas que possuem instrumentos configurados
        if (t.viPresetId || t.instrument) {
          const mapping: Record<string, string> = {
            synth: 'moog-lead',
            piano: 'dx7-e-piano',
            bass: 'sub-bass',
            pad: 'warm-pad',
            organ: 'am-organ',
            strings: 'wavetable-strings',
            guitar: 'guitar-pluck',
            drums: 'snare-808',
          };
          const pId = t.viPresetId || (t.instrument ? mapping[t.instrument] || 'moog-lead' : null);
          if (pId) {
            let preset = VI_PRESETS.find((p) => p.id === pId);
            if (!preset) {
              const userInst = userInstrumentsService.getLocalCache().find((i) => i.id === pId);
              if (userInst) preset = convertUserInstrumentToPreset(userInst);
            }
            if (preset && !virtualInstrumentEngine.getActiveVI(t.id)) {
              virtualInstrumentEngine.loadInstrument(t.id, preset).catch(() => { });
            }
          }
        }
      });
      audioEngine.updateSoloMuteRouting(project.tracks, true);
    }
  }, [project.id, project.tracks.map((track) => `${track.id}:${track.viPresetId || track.instrument || ''}`).join('|')]);

  // ─── Auth side effects & Cloud/Offline Sync ───────────────────────────────────
  useEffect(() => {
    // 1. Restauração imediata de perfil local / offline
    try {
      const storedUser = localStorage.getItem('sonority_user');
      if (storedUser) {
        setUser(JSON.parse(storedUser));
      } else if (isTauriDesktop()) {
        listDesktopUserProfiles().then((profiles) => {
          if (profiles.length > 0) {
            const latest = profiles[0];
            const offlineUser = {
              id: latest.id,
              email: latest.email,
              user_metadata: { full_name: latest.fullName, avatar_url: latest.avatarUrl },
              offline_mode: true,
              offlineProfileFolder: latest.localProfileFolder,
            };
            setUser(offlineUser);
            localStorage.setItem('sonority_user', JSON.stringify(offlineUser));
          }
        }).catch(() => {});
      }
    } catch {}

    // 2. Carregar projetos locais imediatamente (offline-first)
    loadUserProjects().then((projects) => {
      if (projects && projects.length > 0) {
        setSavedProjectsList(projects);
      }
    }).catch(() => {
      const fallbackList = getStoredLocalProjects();
      if (fallbackList.length > 0) setSavedProjectsList(fallbackList);
    });

    const syncUserData = async (currentUser: any) => {
      let finalUser = currentUser;
      if (isSupabaseConfigured && currentUser?.id && navigator.onLine) {
        try {
          const profile = await fetchUserProfile(currentUser.id);
          if (profile?.full_name) {
            finalUser = {
              ...currentUser,
              user_metadata: {
                ...(currentUser.user_metadata || {}),
                full_name: profile.full_name,
                name: profile.full_name,
              },
            };
          }
        } catch (e) {
          console.warn('[Sync] Erro ao buscar perfil na nuvem:', e);
        }
      }

      setUser(finalUser);
      localStorage.setItem('sonority_user', JSON.stringify(finalUser));

      if (isTauriDesktop() && finalUser) {
        saveDesktopUserProfile(finalUser).catch(() => {});
      }

      // Re-sincroniza lista de projetos
      try {
        const projects = await loadUserProjects();
        if (projects && projects.length > 0) {
          setSavedProjectsList(projects);
        }
      } catch (e) {
        console.warn('[Sync] Erro ao carregar projetos:', e);
      }
    };

    if (isSupabaseConfigured) {
      if (navigator.onLine) {
        supabase.auth.getSession().then(({ data, error }) => {
          if (error) {
            void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            return;
          }
          if (data?.session?.user) {
            syncUserData(data.session.user);
          }
        }).catch(() => {
          void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        });
      }

      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user) {
          syncUserData(session.user);
        } else if (event === 'SIGNED_OUT') {
          // Apenas limpa usuário se foi um logout explícito
          setUser(null);
          localStorage.removeItem('sonority_user');
        }
      });
      return () => subscription.unsubscribe();
    }
  }, []);

  // Restaurar o último projeto aberto quando a DAW for recarregada.
  useEffect(() => {
    let cancelled = false;
    loadUserProjects().then(async (list) => {
      if (cancelled) return;
      if (list?.length) setSavedProjectsList(list);
      if (currentView !== 'studio' || !list?.length) return;
      const activeProject = getMostRecentProject(list);
      if (!activeProject) return;
      const restored = await restoreProjectAudioBuffers(activeProject);
      if (cancelled) return;
      localStorage.setItem(LAST_ACTIVE_PROJECT_KEY, activeProject.id);
      setProject(restored);
      setOpenProjectTabs([restored]);
      setActiveProjectTabId(restored.id);
      setSelectedTrackId(restored.tracks[0]?.id || null);
    }).catch((err) => console.warn('[Project] Falha ao restaurar projeto ativo:', err));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    audioEngine.setBpm(project.bpm);
  }, [project.bpm]);

  // ─── Undo / Redo History ──────────────────────────────────────────────────────
  const [undoStack, setUndoStack] = useState<ProjectData[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectData[]>([]);

  const commitToHistory = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-35), project]);
    setRedoStack([]);
  }, [project]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [project, ...prev]);
    setUndoStack((prev) => prev.slice(0, prev.length - 1));
    setProject(previous);
  }, [undoStack, project]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[0];
    setUndoStack((prev) => [...prev, project]);
    setRedoStack((prev) => prev.slice(1));
    setProject(next);
  }, [redoStack, project]);

  // ─── Transport & Recording Control ───────────────────────────────────────────
  const isRecordingRef = useRef(isRecording);
  const recordingTrackIdRef = useRef<string | null>(null);
  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Sincroniza configuração de vídeo com o motor Master Clock
  useEffect(() => {
    const allVideoTracks = project.videoTracks && project.videoTracks.length > 0
      ? project.videoTracks
      : (project.videoTrack ? [project.videoTrack] : []);
    videoSyncEngine.setVideoTracks(allVideoTracks);
  }, [project.videoTrack, project.videoTracks]);

  const stopAndSaveRecording = useCallback(async () => {
    try {
      const recStart = recordingStartTimeRef.current ?? currentTime;
      const targetTrackPre =
        (recordingTrackIdRef.current ? project.tracks.find((t) => t.id === recordingTrackIdRef.current) : null) ||
        project.tracks.find((t) => t.isArmed);
      const isTargetInstrument = Boolean(
        targetTrackPre?.instrument ||
        targetTrackPre?.viPresetId ||
        (targetTrackPre && virtualInstrumentEngine.hasInstrument(targetTrackPre.id))
      );
      if (!isTargetInstrument) {
        companionService.stopNativeRecording().catch(() => null);
      }
      const { blob, buffer } = await audioEngine.stopRecording();
      setIsRecording(false);
      isRecordingRef.current = false;
      setRecordingStartTime(null);
      recordingStartTimeRef.current = null;
      const recordedTrackId = recordingTrackIdRef.current;
      recordingTrackIdRef.current = null;
      if (recordedTrackId || project.tracks.length > 0) {
        const peaks = audioEngine.extractPeaks(buffer);
        const clipId = `clip-rec-${Date.now()}`;
        const audioUrl = blob?.size
          ? await storeProjectAudio(blob, `${clipId}.wav`, project.id)
          : undefined;
        const now = new Date();
        const timeTag = `${now.getHours().toString().padStart(2, '0')}${now.getMinutes().toString().padStart(2, '0')}${now.getSeconds().toString().padStart(2, '0')}`;
        setProject((prev) => {
          const targetTrack = prev.tracks.find((t) => t.id === recordedTrackId) ||
            prev.tracks.find((t) => t.isArmed) || prev.tracks[0];
          if (!targetTrack) return prev;

          const takeIndex = ((targetTrack.takes?.length || 0) + 1).toString().padStart(2, '0');
          const clipTitle = targetTrack.instrument || targetTrack.viPresetId
            ? `rec_${targetTrack.viPresetId || targetTrack.instrument}_take_${takeIndex}.wav`
            : `audio_take_${takeIndex}_${timeTag}.wav`;
          const newClip: AudioClip = {
            id: clipId,
            trackId: targetTrack.id,
            name: clipTitle.toLowerCase(),
            startTime: recStart,
            duration: buffer.duration,
            offset: 0,
            audioBuffer: buffer,
            audioUrl: audioUrl || undefined,
            peaks,
          };
          const recEnd = recStart + buffer.duration;
          const overlappingClips = targetTrack.clips.filter((clip) =>
            clip.startTime < recEnd && clip.startTime + clip.duration > recStart
          );
          const updatedTakes = [...(targetTrack.takes || [])];
          if (overlappingClips.length > 0) updatedTakes.push(overlappingClips);
          const nonOverlapping = targetTrack.clips.filter((clip) => !overlappingClips.includes(clip));
          const updatedClips = [...nonOverlapping, newClip].sort((a, b) => a.startTime - b.startTime);

          return {
            ...prev,
            tracks: prev.tracks.map((track) => track.id === targetTrack.id
              ? { ...track, clips: updatedClips, takes: updatedTakes }
              : track),
          };
        });
      }
    } catch (err: any) {
      console.error(`Erro ao salvar gravação: ${err.message || err}`);
      setIsRecording(false);
      isRecordingRef.current = false;
      setRecordingStartTime(null);
      recordingStartTimeRef.current = null;
    }
  }, [currentTime, project.tracks]);

  const handlePlay = useCallback(() => {
    audioEngine.play(project.tracks);
    videoSyncEngine.onDAWPlay(audioEngine.getCurrentTime());
    setIsPlaying(true);
  }, [project.tracks]);

  // Cancela contagem regressiva em andamento
  const cancelCountIn = useCallback(() => {
    countInTimersRef.current.forEach((t) => clearTimeout(t));
    countInTimersRef.current = [];
    isCountingInRef.current = false;
    setCountInBeat(null);
  }, []);

  const handlePause = useCallback(async () => {
    cancelCountIn();
    videoSyncEngine.onDAWPause();
    audioEngine.pause();
    setIsPlaying(false);

    if (isRecordingRef.current) {
      void stopAndSaveRecording();
    }
  }, [cancelCountIn, stopAndSaveRecording]);

  const handleStop = useCallback(async () => {
    cancelCountIn();
    videoSyncEngine.onDAWStop();
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentTime(0);

    if (isRecordingRef.current) {
      void stopAndSaveRecording();
    }
  }, [cancelCountIn, stopAndSaveRecording]);

  // Always stop audio when navigating away from studio
  const navigateTo = useCallback((view: AppView) => {
    cancelCountIn();
    if (view !== 'studio') {
      audioEngine.pause();
      setIsPlaying(false);
    }
    // No app desktop instalado, nunca redireciona para a landing page
    if (isDesktop && view === 'landing') {
      setCurrentView('dashboard');
    } else {
      setCurrentView(view);
    }
  }, [cancelCountIn, isDesktop]);

  const handleSeek = useCallback(
    (time: number) => {
      audioEngine.seek(time, project.tracks);
      videoSyncEngine.onDAWSeek(time, isPlaying);
      setCurrentTime(time);
    },
    [project.tracks, isPlaying]
  );

  const handleResetToStart = useCallback(() => {
    handleSeek(0);
    setCurrentTime(0);
  }, [handleSeek]);

  const handleToggleMetronome = () => {
    setIsMetronomeActive(audioEngine.toggleMetronome());
  };

  // ─── Recording Core Logic ─────────────────────────────────────────────────────
  const startActualRecording = useCallback(async () => {
    try {
      // Usa apenas a pista explicitamente armada pelo usuário (botão REC vermelho)
      let armedTrack = project.tracks.find(t => t.isArmed);
      if (!armedTrack) {
        showAlert(
          'Nenhuma pista armada para gravação',
          'Clique no botão REC (●) de uma pista antes de iniciar a gravação.',
          'info'
        );
        return;
      }

      const recStart = currentTime;
      recordingStartTimeRef.current = recStart;
      setRecordingStartTime(recStart);

      const isInstrumentTrack = Boolean(
        armedTrack?.instrument ||
        armedTrack?.viPresetId ||
        (armedTrack && virtualInstrumentEngine.hasInstrument(armedTrack.id))
      );
      recordingTrackIdRef.current = armedTrack?.id || null;

      const recResult = await audioEngine.startRecording(
        armedTrack?.inputDeviceId,
        armedTrack?.id,
        isInstrumentTrack,
        armedTrack?.inputChannel
      );
      // Inicia gravação física de microfones da placa no motor nativo SOMENTE se NÃO for instrumento virtual
      if (!isInstrumentTrack) {
        companionService.startNativeRecording().catch(() => null);
      }

      setIsRecording(true);
      isRecordingRef.current = true;
      if (!isPlaying) handlePlay();

      if (recResult?.isVirtual && !isInstrumentTrack) {
        showAlert(
          'Entrada de Áudio de Teste',
          'Nenhum microfone físico foi encontrado no seu computador (Requested device not found). Uma entrada virtual sintetizada foi iniciada automaticamente para você poder gravar, visualizar as ondas sonoras e testar todas as funções da DAW!',
          'info'
        );
      }
    } catch (err: any) {
      console.error(`Erro ao iniciar gravação: ${err.message || err}`);
      setRecordingStartTime(null);
      recordingStartTimeRef.current = null;
      showAlert(
        'Erro ao Iniciar Gravação',
        `Não foi possível iniciar a gravação: ${err.message || err}`,
        'error'
      );
    }
  }, [currentTime, handlePlay, isPlaying, project.tracks, showAlert]);

  // Rotina de Contagem Regressiva sincronizada ao BPM (Web Audio + visual)
  const startCountIn = useCallback(() => {
    cancelCountIn();
    isCountingInRef.current = true;

    const bpm = project.bpm || 120;
    const intervalSec = 60 / bpm;
    const intervalMs = intervalSec * 1000;

    const audioCtx = audioEngine.getAudioContext();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => null);
    }
    const startAudioTime = audioCtx.currentTime + 0.04;

    // Sequência de 4 batidas de 1 compasso inteiro: 4 -> 3 -> 2 -> 1
    // Batida 1 (dígito 4): Tom agudo (1200Hz)
    // Batidas 2, 3, 4 (dígitos 3, 2, 1): Tom mais grave (800Hz)
    const beats = [4, 3, 2, 1];

    beats.forEach((beatNumber, index) => {
      const isAccent = index === 0;
      const scheduledAudioTime = startAudioTime + (index * intervalSec);

      // Emite o bipe do click no tempo ultra-preciso do Web Audio
      audioEngine.playCountInBeep(scheduledAudioTime, isAccent);

      // Atualiza o estado visual na UI em sincronia
      const visualDelayMs = Math.max(0, (index * intervalMs) + 40);
      const timer = window.setTimeout(() => {
        if (!isCountingInRef.current) return;
        setCountInBeat(beatNumber);
      }, visualDelayMs);

      countInTimersRef.current.push(timer);
    });

    // Ao término do último beat da contagem, dispara imediatamente a gravação real
    const finishDelayMs = Math.max(0, (beats.length * intervalMs) + 40);
    const finishTimer = window.setTimeout(() => {
      if (!isCountingInRef.current) return;
      isCountingInRef.current = false;
      setCountInBeat(null);
      startActualRecording();
    }, finishDelayMs);

    countInTimersRef.current.push(finishTimer);
  }, [project.bpm, cancelCountIn, startActualRecording]);

  const handleToggleRecord = async () => {
    // Se o usuário clicar em Record durante a contagem regressiva, cancela
    if (isCountingInRef.current) {
      cancelCountIn();
      return;
    }

    if (isRecording) {
      await stopAndSaveRecording();
    } else {
      // Se a contagem regressiva estiver ativa, dispara o Count-in de 1 compasso
      if (isCountInEnabled) {
        startCountIn();
      } else {
        await startActualRecording();
      }
    }
  };

  // ─── Track Management ─────────────────────────────────────────────────────────
  const handleUpdateTrack = useCallback((updated: AudioTrack) => {
    const currentTrack = project.tracks.find((track) => track.id === updated.id);
    if (!currentTrack) return;
    const changes = getAudioTrackChanges(currentTrack, updated);
    const applyChanges = (tracks: AudioTrack[]) => tracks.map((track) =>
      track.id === updated.id ? { ...track, ...changes } : track
    );
    const updatedTracks = applyChanges(project.tracks);
    setProject((prev) => ({ ...prev, tracks: applyChanges(prev.tracks) }));
    audioEngine.updateTrackParams(updated, updatedTracks);
    audioEngine.updateSoloMuteRouting(updatedTracks, true);
    if (activePluginTrack?.id === updated.id) setActivePluginTrack(updated);
    if (activeVITrack?.id === updated.id) setActiveVITrack(updated);

    // Se mudou o instrumento virtual da faixa, carrega imediatamente na engine
    if (updated.viPresetId) {
      const vi = virtualInstrumentEngine.getActiveVI(updated.id);
      if (!vi || vi.preset.id !== updated.viPresetId) {
        let preset = VI_PRESETS.find((p) => p.id === updated.viPresetId);
        if (!preset) {
          const userInst = userInstrumentsService.getLocalCache().find((i) => i.id === updated.viPresetId);
          if (userInst) {
            preset = convertUserInstrumentToPreset(userInst);
          }
        }
        if (preset) {
          virtualInstrumentEngine.loadInstrument(updated.id, preset);
        }
      }
    }

    // Quando a faixa é ARMADA para gravação, pré-carrega o instrumento virtual imediatamente
    // para que a primeira nota MIDI não tenha latência nem recorra ao sintetizador de fallback.
    if (updated.isArmed && !currentTrack.isArmed) {
      const instrumentPresetId = updated.viPresetId || (() => {
        const mapping: Record<string, string> = {
          synth: 'moog-lead', piano: 'dx7-e-piano', bass: 'sub-bass',
          pad: 'warm-pad', organ: 'am-organ', strings: 'wavetable-strings',
          guitar: 'guitar-pluck', drums: 'snare-808',
        };
        return updated.instrument ? mapping[updated.instrument] || 'moog-lead' : null;
      })();
      if (instrumentPresetId && !virtualInstrumentEngine.hasInstrument(updated.id)) {
        let preset = VI_PRESETS.find((p) => p.id === instrumentPresetId);
        if (!preset) {
          const userInst = userInstrumentsService.getLocalCache().find((i) => i.id === instrumentPresetId);
          if (userInst) preset = convertUserInstrumentToPreset(userInst);
        }
        if (preset) {
          virtualInstrumentEngine.loadInstrument(updated.id, preset).catch(() => {});
        }
      }
    }

    // Isola e sincroniza o ganho de TODAS as faixas na engine de instrumentos virtuais
    const anySoloed = updatedTracks.some((t) => t.isSoloed);
    updatedTracks.forEach((t) => {
      const isMuted = t.isMuted || (anySoloed && !t.isSoloed);
      const vol = typeof t.volume === 'number' && !isNaN(t.volume) ? t.volume : 1.0;
      const db = isMuted || vol <= 0.001 ? -Infinity : 20 * Math.log10(vol);
      const pan = typeof t.pan === 'number' && !isNaN(t.pan) ? t.pan : 0;
      virtualInstrumentEngine.setChannelVolume(t.id, db);
      virtualInstrumentEngine.setChannelPan(t.id, pan);
    });
  }, [project.tracks, activePluginTrack, activeVITrack]);

  const handleUpdateTracks = useCallback((updatedList: AudioTrack[]) => {
    if (!updatedList || updatedList.length === 0) return;
    const updatedMap = new Map(updatedList.flatMap((updated) => {
      const current = project.tracks.find((track) => track.id === updated.id);
      return current ? [[updated.id, getAudioTrackChanges(current, updated)] as const] : [];
    }));
    const applyChanges = (tracks: AudioTrack[]) => tracks.map((track) => {
      const changes = updatedMap.get(track.id);
      return changes ? { ...track, ...changes } : track;
    });
    const nextTracks = applyChanges(project.tracks);
    const anySoloed = nextTracks.some((t) => t.isSoloed);
    nextTracks.forEach((t) => {
      const isMuted = t.isMuted || (anySoloed && !t.isSoloed);
      const db = isMuted || t.volume <= 0.001 ? -Infinity : 20 * Math.log10(t.volume);
      virtualInstrumentEngine.setChannelVolume(t.id, db);
      virtualInstrumentEngine.setChannelPan(t.id, t.pan);
    });
    setProject((prev) => ({ ...prev, tracks: applyChanges(prev.tracks) }));
    updatedList.forEach((updated) => {
      audioEngine.updateTrackParams(updated, nextTracks);
    });
    audioEngine.updateSoloMuteRouting(nextTracks, true);
  }, [project.tracks]);


  const handleUpdateTrackPlugins = (trackId: string, plugins: TrackPlugins) => {
    const track = project.tracks.find((t) => t.id === trackId);
    if (!track) return;
    handleUpdateTrack({ ...track, plugins });
  };

  const handleAddTrack = (config?: {
    name: string;
    type: 'audio' | 'midi' | 'drums' | 'bass';
    color: string;
    count?: number;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
  }) => {
    commitToHistory();
    const count = Math.max(1, Math.min(32, config?.count || 1));
    const colors = ['#6366f1', '#10b981', '#06b6d4', '#f43f5e', '#f59e0b', '#8b5cf6'];

    // Atribui o instrumento adequado baseado no tipo selecionado no modal
    let defaultInstrument: InstrumentType | undefined;
    let defaultVIPresetId: string | undefined;
    if (config?.type === 'midi') {
      defaultInstrument = 'synth';
      defaultVIPresetId = 'moog-lead';
    } else if (config?.type === 'drums') {
      defaultInstrument = 'drums';
      defaultVIPresetId = 'kick-808';
    } else if (config?.type === 'bass') {
      defaultInstrument = 'bass';
      defaultVIPresetId = 'sub-bass';
    }

    const newTracks: AudioTrack[] = [];
    const baseTrackNumber = project.tracks.length + 1;

    for (let i = 0; i < count; i++) {
      const currentNumber = baseTrackNumber + i;
      const baseName = config?.name?.trim() || 'Pista de Áudio';
      const name = count > 1 ? `${baseName} ${i + 1}` : (config?.name || `Pista de Áudio ${currentNumber}`);
      const color = config?.color ?? colors[(currentNumber - 1) % colors.length];

      newTracks.push({
        id: `track-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        color,
        volume: 1.0,
        pan: 0,
        isMuted: false,
        isSoloed: false,
        isArmed: i === 0 && Boolean(defaultVIPresetId || defaultInstrument),
        instrument: defaultInstrument,
        viPresetId: defaultVIPresetId,
        groupId: config?.groupId,
        groupName: config?.groupName,
        groupColor: config?.groupColor,
        clips: [],
        plugins: {
          eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1.0, highGain: 0, highFreq: 8000 },
          compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
          delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.25, reverbDecay: 1.5, mix: 0.2 },
          delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
          distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' as const },
          flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
          limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
        },
      });
    }

    setProject((prev) => {
      let updatedGroups = prev.trackGroups ? [...prev.trackGroups] : [];
      if (config?.groupId && config.groupName && !updatedGroups.some((g) => g.id === config.groupId)) {
        updatedGroups.push({
          id: config.groupId,
          name: config.groupName,
          color: config.groupColor || '#8b5cf6',
          collapsed: false,
        });
      }
      return {
        ...prev,
        tracks: [...prev.tracks.map((t) => ({ ...t, isArmed: false })), ...newTracks],
        trackGroups: updatedGroups,
      };
    });
    if (newTracks.length > 0) {
      setSelectedTrackId(newTracks[0].id);
    }
  };

  const handleImportMediaFiles = useCallback(async (files: FileList | File[] | string[]) => {
    if (!files || (Array.isArray(files) && files.length === 0) || ('length' in files && files.length === 0)) return;

    const filesArray: Array<{ name: string; file: File; isVideo: boolean }> = [];

    // Normaliza arquivos do evento (Web HTML5 File ou Caminhos de Arquivo Desktop Tauri)
    const rawList = Array.from(files as any);
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      if (typeof item === 'string') {
        try {
          const filePath = item;
          const fileName = filePath.split(/[/\\]/).pop() || 'midia_importada';
          const isVideo = /\.(mp4|webm|mov|mkv|m4v|avi|wmv)$/i.test(fileName);
          const isAudio = /\.(wav|mp3|ogg|flac|aac|m4a|wma|aiff|aif)$/i.test(fileName);
          if (!isVideo && !isAudio) continue;

          if (isTauriDesktop()) {
            const { readBinaryFile } = await import('@tauri-apps/api/fs');
            const bytes = await readBinaryFile(filePath);
            const mimeType = isVideo ? 'video/mp4' : 'audio/wav';
            const f = new File([new Uint8Array(bytes).buffer as ArrayBuffer], fileName, { type: mimeType });
            filesArray.push({ name: fileName, file: f, isVideo });
          }
        } catch (err) {
          console.error('[ImportMedia] Falha ao ler arquivo nativo no desktop:', err);
        }
      } else if (item instanceof File) {
        const isVideo = item.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v|avi|wmv)$/i.test(item.name);
        const isAudio = item.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|aac|m4a|wma|aiff|aif)$/i.test(item.name);
        if (isVideo || isAudio) {
          filesArray.push({ name: item.name, file: item, isVideo });
        }
      }
    }

    if (filesArray.length === 0) {
      showAlert('Formato não suportado', 'Arraste arquivos de áudio (.wav, .mp3, .flac, .ogg, .m4a) ou vídeo (.mp4, .mov, .webm).', 'warning');
      return;
    }

    commitToHistory();
    setIsImportingMedia(true);

    try {
      const colors = ['#6366f1', '#10b981', '#06b6d4', '#f43f5e', '#f59e0b', '#8b5cf6', '#ec4899', '#3b82f6'];
      const newAudioTracks: AudioTrack[] = [];
      const newVideoTracks: VideoTrackData[] = [];
      const baseCount = project.tracks.length;

      for (let idx = 0; idx < filesArray.length; idx++) {
        const { name, file, isVideo } = filesArray[idx];
        const cleanName = name.replace(/\.[^/.]+$/, '');
        const trackId = `track-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        const color = colors[(baseCount + idx) % colors.length];

        let audioBuffer: AudioBuffer | null = null;
        let peaks: number[] = [];
        let duration = 0;

        // Tenta decodificar o stream de áudio (funciona para arquivos de áudio e vídeos com trilha sonora)
        try {
          const decoded = await audioEngine.decodeAudioFile(file);
          audioBuffer = decoded.buffer;
          peaks = decoded.peaks;
          duration = audioBuffer.duration;
        } catch (decodeErr) {
          console.warn(`[ImportMedia] Não foi possível decodificar áudio de ${name}:`, decodeErr);
          if (!isVideo) continue;
        }

        // Armazena áudio persistentemente no projeto
        let storedAudioUrl: string | null = null;
        if (audioBuffer) {
          try {
            storedAudioUrl = await storeProjectAudio(file, name, project.id);
          } catch (saveErr) {
            console.warn('[ImportMedia] Falha ao persistir áudio do arquivo:', saveErr);
          }
        }

        // Se há áudio decodificado, cria a pista de áudio com o clipe correspondente
        if (audioBuffer) {
          const clipId = `clip-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
          const clip: AudioClip = {
            id: clipId,
            trackId,
            name: cleanName,
            startTime: 0,
            duration,
            offset: 0,
            audioBuffer,
            audioUrl: storedAudioUrl || undefined,
            peaks,
          };

          const newTrack: AudioTrack = {
            id: trackId,
            name: cleanName,
            color,
            volume: 1.0,
            pan: 0,
            isMuted: false,
            isSoloed: false,
            isArmed: false,
            clips: [clip],
            plugins: {
              eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1.0, highGain: 0, highFreq: 8000 },
              compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
              delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.25, reverbDecay: 1.5, mix: 0.2 },
              delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
              distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' },
              flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
              limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
            },
          };
          newAudioTracks.push(newTrack);
        }

        // Se for um arquivo de vídeo, armazena e cria a trilha de vídeo sincronizada
        if (isVideo) {
          try {
            const videoUrl = await storeLocalVideo(file, project.id);
            const videoDur = duration > 0 ? duration : 120;
            const vt: VideoTrackData = {
              id: `vt-${Date.now()}-${idx}`,
              name: cleanName,
              sourceType: 'local',
              url: videoUrl,
              startTime: 0,
              duration: videoDur,
              volume: 0.8,
              isMuted: true, // silenciado no player de vídeo para usar o áudio direto da pista da DAW
              isVisible: true,
            };
            newVideoTracks.push(vt);
          } catch (vidErr) {
            console.warn('[ImportMedia] Falha ao registrar trilha de vídeo:', vidErr);
          }
        }
      }

      if (newAudioTracks.length === 0 && newVideoTracks.length === 0) {
        showAlert('Aviso', 'Não foi possível extrair dados válidos dos arquivos selecionados.', 'warning');
        return;
      }

      setProject((prev) => {
        const existingVideoTracks = prev.videoTracks && prev.videoTracks.length > 0
          ? [...prev.videoTracks]
          : (prev.videoTrack ? [prev.videoTrack] : []);
        const mergedVideoTracks = [...existingVideoTracks, ...newVideoTracks];

        return {
          ...prev,
          tracks: [...prev.tracks.map((t) => ({ ...t, isArmed: false })), ...newAudioTracks],
          videoTracks: mergedVideoTracks,
          videoTrack: mergedVideoTracks[0] || prev.videoTrack,
        };
      });

      if (newAudioTracks.length > 0) {
        setSelectedTrackId(newAudioTracks[0].id);
      }

      const totalCount = newAudioTracks.length;
      const vidCount = newVideoTracks.length;
      let msg = `${totalCount} ${totalCount === 1 ? 'pista criada' : 'pistas criadas'} com sucesso!`;
      if (vidCount > 0) {
        msg += ` (${vidCount} ${vidCount === 1 ? 'vídeo sincronizado' : 'vídeos sincronizados'})`;
      }
      showAlert('Mídia Importada', msg, 'success');
    } catch (err) {
      console.error('[ImportMedia] Erro geral ao importar:', err);
      showAlert('Erro ao importar', 'Ocorreu um erro ao processar os arquivos arrastados.', 'error');
    } finally {
      setIsImportingMedia(false);
    }
  }, [commitToHistory, project.id, project.tracks.length, showAlert]);

  // Listener nativo do Tauri para arrastar e soltar arquivos na janela Desktop
  useEffect(() => {
    if (!isTauriDesktop()) return;

    let unlisten: (() => void) | undefined;
    let isMounted = true;

    import('@tauri-apps/api/event').then(({ listen }) => {
      if (!isMounted) return;
      listen<string[]>('tauri://file-drop', (event) => {
        if (event.payload && event.payload.length > 0) {
          handleImportMediaFiles(event.payload);
        }
      }).then((fn) => {
        unlisten = fn;
      });
    }).catch((err) => {
      console.warn('[Tauri] Listener tauri://file-drop indisponível:', err);
    });

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
    };
  }, [handleImportMediaFiles]);


  const handleSelectTrack = useCallback((trackId: string) => {
    setSelectedTrackId(trackId);
  }, []);

  const handleOpenInstrumentRack = useCallback((track: AudioTrack) => {
    setSelectedTrackId(track.id);
    setActiveVITrack(track);
  }, []);

  const handleDuplicateTrack = (track: AudioTrack) => {
    commitToHistory();
    const dupe: AudioTrack = {
      ...track,
      id: `track-${Date.now()}`,
      name: `${track.name} (Cópia)`,
      clips: track.clips.map((c) => ({ ...c, id: `clip-${Date.now()}-${Math.random().toString(36).slice(2)}` })),
    };
    setProject((prev) => ({ ...prev, tracks: [...prev.tracks, dupe] }));
    setSelectedTrackId(dupe.id);
  };

  const handleDeleteTrack = (trackId: string) => {
    commitToHistory();
    virtualInstrumentEngine.unloadInstrument(trackId);
    audioEngine.cleanupTrack(trackId);
    const updated = project.tracks.filter((t) => t.id !== trackId);
    setProject((prev) => ({ ...prev, tracks: updated }));
    if (selectedTrackId === trackId) setSelectedTrackId(updated[0]?.id || null);
    if (activePluginTrack?.id === trackId) setActivePluginTrack(null);
    if (activeVITrack?.id === trackId) setActiveVITrack(null);
  };

  const handleDeleteTracks = (trackIds: string[]) => {
    commitToHistory();
    const idSet = new Set(trackIds);
    trackIds.forEach((id) => {
      virtualInstrumentEngine.unloadInstrument(id);
      audioEngine.cleanupTrack(id);
    });
    const updated = project.tracks.filter((t) => !idSet.has(t.id));
    setProject((prev) => ({ ...prev, tracks: updated }));
    if (selectedTrackId && idSet.has(selectedTrackId)) {
      setSelectedTrackId(updated[0]?.id || null);
    }
    if (activePluginTrack && idSet.has(activePluginTrack.id)) {
      setActivePluginTrack(null);
    }
    if (activeVITrack && idSet.has(activeVITrack.id)) {
      setActiveVITrack(null);
    }
  };

  const handleReorderTracks = (reorderedIds: string[]) => {
    commitToHistory();
    const trackMap = new Map(project.tracks.map(t => [t.id, t]));
    const reordered = reorderedIds.map(id => trackMap.get(id)).filter(Boolean) as typeof project.tracks;
    setProject(prev => ({ ...prev, tracks: reordered }));
  };

  // ─── Project Save/Load ────────────────────────────────────────────────────────
  const handleSaveProject = useCallback(async () => {
    localStorage.setItem(LAST_ACTIVE_PROJECT_KEY, project.id);
    setAsyncStatus({ kind: 'info', message: 'Salvando projeto…' });

    const res = await saveProject(project);
    if (res.error) {
      console.warn('[Save] Aviso ao salvar:', res.error);
      setAsyncStatus({ kind: 'error', message: res.error });
      showAlert('Erro ao salvar projeto', res.error, 'error');
    } else if (res.warning) {
      setAsyncStatus({ kind: 'warning', message: res.warning });
      showAlert('Salvo localmente', res.warning, 'warning');
      savedFingerprintsMapRef.current[project.id] = getProjectFingerprint(project);
      setHasUnsavedChanges(false);
    } else {
      setAsyncStatus({ kind: 'success', message: 'Projeto salvo com sucesso.' });
      savedFingerprintsMapRef.current[project.id] = getProjectFingerprint(project);
      setHasUnsavedChanges(false);
    }

    try {
      const updated = await loadUserProjects();
      setSavedProjectsList(updated.length > 0 ? updated : [project]);
    } catch (err) {
      console.warn('[Save] Falha ao recarregar projetos:', err);
    }
  }, [project, showAlert]);

  // ─── Keyboard shortcuts (Spacebar, Ctrl+Z, Ctrl+Y, Ctrl+S, R, M, S, Esc, Home, End, Ctrl+M) ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Trava estrita de segurança: nunca disparar atalhos da DAW se o usuário estiver digitando
      const target = e.target as HTMLElement | null;
      const isInput =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

      // Se o foco estiver em campo de texto, permite salvar com Ctrl+S, mas bloqueia os demais
      if (isInput) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          handleSaveProject();
        }
        return;
      }

      const ctrl = e.ctrlKey || e.metaKey;

      if (e.code === 'Space') {
        e.preventDefault();
        if (isPlaying || isRecordingRef.current) {
          handlePause();
        } else {
          handlePlay();
        }
      } else if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (ctrl && e.key.toLowerCase() === 'y') ||
        (ctrl && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedo();
      } else if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
      } else if (!ctrl && e.key.toLowerCase() === 'r') {
        // R = Toggle Arm (Record) on selected track
        e.preventDefault();
        if (selectedTrackId) {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (track) handleUpdateTrack({ ...track, isArmed: !track.isArmed });
        }
      } else if (!ctrl && e.key.toLowerCase() === 'm') {
        // M = Toggle Mute on selected track
        e.preventDefault();
        if (selectedTrackId) {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (track) handleUpdateTrack({ ...track, isMuted: !track.isMuted });
        }
      } else if (!ctrl && e.key.toLowerCase() === 's') {
        // S = Toggle Solo on selected track
        e.preventDefault();
        if (selectedTrackId) {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (track) handleUpdateTrack({ ...track, isSoloed: !track.isSoloed });
        }
      } else if (e.key === 'Escape') {
        // Escape = Cancel count-in or stop playback / recording
        if (isCountingInRef.current) {
          e.preventDefault();
          cancelCountIn();
          return;
        }
        if (isPlaying || isRecording) {
          e.preventDefault();
          handleStop();
        }
      } else if (e.key === 'Home' || e.code === 'Home') {
        // Home = Return to start (time = 0)
        e.preventDefault();
        handleResetToStart();
      } else if (e.key === 'End' || e.code === 'End') {
        // End = Go to end of timeline / last clip
        e.preventDefault();
        const maxEnd = project.tracks.reduce((max, track) => {
          const trackMax = track.clips.reduce(
            (tMax, c) => Math.max(tMax, (c.startTime || 0) + (c.duration || 0)),
            0
          );
          return Math.max(max, trackMax);
        }, 0);
        handleSeek(maxEnd);
      } else if (ctrl && e.key.toLowerCase() === 'm') {
        // Ctrl+M = Toggle Mixer Panel
        e.preventDefault();
        setIsMixerOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isPlaying,
    isRecording,
    selectedTrackId,
    project.tracks,
    handleUndo,
    handleRedo,
    handlePlay,
    handlePause,
    handleStop,
    handleSeek,
    handleSaveProject,
    handleUpdateTrack,
  ]);

  const openProjectInStudio = (projectToOpen: ProjectData) => {
    const initialProject = {
      ...projectToOpen,
      projectMode: projectToOpen.projectMode || 'recording',
    };
    activateProjectTab(initialProject);
    setCurrentView('studio');

    void restoreProjectAudioBuffers(initialProject).then((restored) => {
      const currentProject = projectRef.current;
      if (currentProject.id !== initialProject.id) return;
      setProject(mergeRestoredAudioBuffers(currentProject, restored));
    }).catch((error) => {
      console.warn('[Project] Falha ao restaurar áudio em segundo plano:', error);
    });
  };

  const handleOpenProjectFromList = (p: ProjectData) => {
    openProjectInStudio(p);
  };

  const handleOpenVSProjectInDAW = (vsProj: VSProject) => {
    openProjectInStudio(convertVSProjectToDAW(vsProj));
  };

  const handleDeleteProjectFromList = async (projectId: string) => {
    // 1. Atualização otimista imediata na UI
    setSavedProjectsList((prev) =>
      prev.filter((p) => {
        if (!p.id && !p.name?.trim()) return false;
        if (projectId && (p.id === projectId || p.name === projectId)) return false;
        return true;
      })
    );

    // 2. Se o projeto apagado for o atualmente carregado no estúdio, restaura o projeto demo
    if (project.id === projectId || project.name === projectId) {
      setProject(getDefaultDemoProject());
    }

    // 3. Persiste a exclusão no storage e Supabase
    await deleteProject(projectId);

    // 4. Sincroniza lista final filtrando registros corrompidos
    try {
      const updated = await loadUserProjects();
      const valid = updated.filter((p) => p && (p.name?.trim() || (p.tracks && p.tracks.length > 0) || (p.id && p.id !== 'undefined')));
      setSavedProjectsList(valid);
    } catch {}
  };

  const handleRenameProjectFromList = async (projectId: string, newName: string) => {
    const list = getStoredLocalProjects().map((p) => (p.id === projectId ? { ...p, name: newName, updatedAt: new Date().toISOString() } : p));
    localStorage.setItem('sonority_web_projects', JSON.stringify(list));
    setSavedProjectsList(list);
    const target = list.find((p) => p.id === projectId);
    if (target) {
      await saveProject(target);
    }
    if (project.id === projectId) setProject((prev) => ({ ...prev, name: newName }));
  };

  // ─── AI Mix & Master ──────────────────────────────────────────────────────────
  const handleApplyAIMixRecommendations = (rec: AIMixRecommendation) => {
    const updatedTracks = project.tracks.map((track) => {
      const sug = rec.trackSuggestions.find((s) => s.trackId === track.id);
      if (!sug) return track;
      const gainMultiplier = Math.pow(10, sug.gainAdjustmentDb / 20);

      const ep = track.plugins;
      const newPlugins: TrackPlugins = {
        ...ep,
        eq: {
          ...ep.eq,
          enabled: true,
          lowGain: sug.eqSettings?.lowGain ?? sug.pluginSettings?.eq?.lowGain ?? 0,
          lowFreq: sug.pluginSettings?.eq?.lowFreq ?? ep.eq?.lowFreq ?? 100,
          midGain: sug.eqSettings?.midGain ?? sug.pluginSettings?.eq?.midGain ?? 0,
          midFreq: sug.pluginSettings?.eq?.midFreq ?? ep.eq?.midFreq ?? 1000,
          midQ: sug.pluginSettings?.eq?.midQ ?? ep.eq?.midQ ?? 1.0,
          highGain: sug.eqSettings?.highGain ?? sug.pluginSettings?.eq?.highGain ?? 0,
          highFreq: sug.pluginSettings?.eq?.highFreq ?? ep.eq?.highFreq ?? 8000,
        },
        compressor: {
          ...ep.compressor,
          enabled: true,
          threshold: sug.compressorSettings?.threshold ?? sug.pluginSettings?.compressor?.threshold ?? -18,
          ratio: sug.compressorSettings?.ratio ?? sug.pluginSettings?.compressor?.ratio ?? 3,
          attack: sug.compressorSettings?.attack ?? sug.pluginSettings?.compressor?.attack ?? 0.02,
          release: sug.compressorSettings?.release ?? sug.pluginSettings?.compressor?.release ?? 0.2,
          knee: 10,
        },
        delay: ep.delay || { enabled: false, delayMs: 250, feedback: 0.3, cutoff: 4000, mix: 0.2, syncToBpm: true },
        flanger: ep.flanger || { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.2 },
        delayReverb: sug.pluginSettings?.delayReverb
          ? {
            enabled: sug.pluginSettings.delayReverb.enabled,
            delayTime: sug.pluginSettings.delayReverb.delayTime ?? 0.25,
            feedback: sug.pluginSettings.delayReverb.feedback ?? 0.2,
            reverbDecay: sug.pluginSettings.delayReverb.reverbDecay ?? 1.8,
            mix: sug.pluginSettings.delayReverb.mix ?? 0.15,
          }
          : ep.delayReverb,
        distortion: sug.pluginSettings?.distortion
          ? {
            enabled: sug.pluginSettings.distortion.enabled,
            drive: sug.pluginSettings.distortion.drive ?? 15,
            tone: sug.pluginSettings.distortion.tone ?? 3500,
            mode: sug.pluginSettings.distortion.mode ?? 'soft',
          }
          : ep.distortion,
        limiter: sug.pluginSettings?.limiter
          ? {
            enabled: sug.pluginSettings.limiter.enabled,
            ceiling: sug.pluginSettings.limiter.ceiling ?? -0.3,
            release: sug.pluginSettings.limiter.release ?? 0.05,
          }
          : ep.limiter,
        autotune: sug.autotuneSettings
          ? {
            enabled: sug.autotuneSettings.enabled,
            key: sug.autotuneSettings.key || 'C',
            scale: (sug.autotuneSettings.scale as any) || 'major',
            speed: sug.autotuneSettings.speed ?? 20,
            amount: sug.autotuneSettings.amount ?? 85,
            humanize: sug.autotuneSettings.humanize ?? 25,
            formantCorrection: true,
            preset: 'IA Calibrada',
          }
          : ep.autotune,
      };

      return {
        ...track,
        volume: Number(Math.min(1.5, Math.max(0, track.volume * gainMultiplier)).toFixed(2)),
        pan: sug.recommendedPan !== undefined ? sug.recommendedPan : track.pan,
        plugins: newPlugins,
      };
    });

    setProject((prev) => ({ ...prev, tracks: updatedTracks }));
    updatedTracks.forEach((t) => audioEngine.updateTrackParams(t, updatedTracks));

    // Aplica plugins do Master Bus recomendados pela IA (Cola de Buss, Air EQ, True Peak Limiter)
    if (rec.masterSuggestions?.masterPluginSettings) {
      const ms = rec.masterSuggestions.masterPluginSettings;
      setMasterTrack((prev) => {
        const updatedPlugins: TrackPlugins = {
          ...prev.plugins,
          eq: ms.eq ? { ...prev.plugins.eq, ...ms.eq, enabled: true } : prev.plugins.eq,
          compressor: ms.compressor ? { ...prev.plugins.compressor, ...ms.compressor, enabled: true } : prev.plugins.compressor,
          limiter: ms.limiter ? { ...prev.plugins.limiter, ...ms.limiter, enabled: true } : prev.plugins.limiter,
        };
        return {
          ...prev,
          plugins: updatedPlugins,
        };
      });
    }

    showAlert(
      'IA Mix & Master Aplicada',
      'Cadeia de plugins inteligente (AutoTune, EQ, Compressor, Reverb, Saturação e Limiter) calibrada com sucesso para todas as faixas e Master Bus!',
      'success'
    );
  };

  // ─── Auth helpers ─────────────────────────────────────────────────────────────
  const handleLogout = () => {
    if (isSupabaseConfigured) supabase.auth.signOut();
    localStorage.removeItem('sonority_user');
    localStorage.removeItem('sonority_current_view');
    setUser(null);
    if (isDesktop) {
      setCurrentView('dashboard');
      setAuthModalConfig({ isOpen: true, mode: 'login' });
    } else {
      setCurrentView('landing');
    }
  };

  const handleLoginSuccess = (u: any) => {
    localStorage.setItem('sonority_user', JSON.stringify(u));
    setUser(u);
    if (isTauriDesktop() && u) {
      saveDesktopUserProfile(u).catch(() => {});
    }
    setAuthModalConfig({ isOpen: false, mode: 'login' });
    setCurrentView('dashboard');
  };

  // ─── Routing ──────────────────────────────────────────────────────────────────

  const appFallback = (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 text-neutral-200">
      <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-3 text-xs font-medium text-zinc-100 shadow-lg">
        <span className="inline-flex h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        Carregando estrutura da aplicação…
      </div>
    </div>
  );

  const renderAsyncStatus = asyncStatus ? (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-4 top-4 z-[1000] flex max-w-sm items-center gap-2 rounded-xl border px-3 py-2 text-xs shadow-lg backdrop-blur transition-all duration-200 ${
        asyncStatus.kind === 'success'
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          : asyncStatus.kind === 'warning'
            ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            : asyncStatus.kind === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          asyncStatus.kind === 'success'
            ? 'bg-emerald-400'
            : asyncStatus.kind === 'warning'
              ? 'bg-amber-400'
              : asyncStatus.kind === 'error'
                ? 'bg-rose-400'
                : 'bg-indigo-400 animate-pulse'
        }`}
      />
      <span>{asyncStatus.message}</span>
    </div>
  ) : null;

  // Landing Page (Exibida apenas na versão Web do navegador; no Desktop vai direto para o Login/Dashboard)
  if (currentView === 'landing') {
    if (isDesktop) {
      return (
        <>
          {renderAsyncStatus}
          <Suspense fallback={appFallback}>
            <DashboardPage
              user={user}
              onSelectMode={(mode) => navigateTo(mode)}
              onLogout={handleLogout}
              onGoHome={() => navigateTo('dashboard')}
              onOpenProfile={() => navigateTo('profile')}
            />
          </Suspense>
          <Suspense fallback={null}>
            <AuthModal
              isOpen={!user || authModalConfig.isOpen}
              initialMode={authModalConfig.mode}
              onClose={() => setAuthModalConfig({ isOpen: false, mode: 'login' })}
              onSuccess={handleLoginSuccess}
            />
          </Suspense>
        </>
      );
    }

    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <LandingPage
            onOpenStudio={() => {
              if (user) {
                setCurrentView('dashboard');
              } else {
                setAuthModalConfig({ isOpen: true, mode: 'login' });
              }
            }}
            onOpenAuth={(mode) => setAuthModalConfig({ isOpen: true, mode })}
            user={user}
          />
        </Suspense>
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalConfig.isOpen}
            initialMode={authModalConfig.mode}
            onClose={() => setAuthModalConfig({ isOpen: false, mode: 'login' })}
            onSuccess={handleLoginSuccess}
          />
        </Suspense>
      </>
    );
  }

  // Dashboard - Mode selection
  if (currentView === 'dashboard') {
    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <DashboardPage
            user={user}
            onSelectMode={(mode) => navigateTo(mode)}
            onLogout={handleLogout}
            onGoHome={() => navigateTo(isDesktop ? 'dashboard' : 'landing')}
            onOpenProfile={() => navigateTo('profile')}
          />
        </Suspense>
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalConfig.isOpen || Boolean(isDesktop && !user)}
            initialMode={authModalConfig.mode}
            onClose={() => setAuthModalConfig({ isOpen: false, mode: 'login' })}
            onSuccess={handleLoginSuccess}
          />
        </Suspense>
      </>
    );
  }

  // VS Projects
  if (currentView === 'vs') {
    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <VSProjectsPage
            onBack={() => navigateTo('dashboard')}
            onOpenProjectInDAW={handleOpenVSProjectInDAW}
          />
        </Suspense>
      </>
    );
  }

  // Recording Projects
  if (currentView === 'recording') {
    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <RecordingProjectsPage
            onBack={() => navigateTo('dashboard')}
            onOpenProject={(p) => {
              handleOpenProjectFromList(p);
            }}
          />
        </Suspense>
      </>
    );
  }

  // Telão / Segunda Tela / Projetor
  if (currentView === 'telao') {
    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <TelaoView
            onBackToStudio={() => {
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('view');
                window.history.pushState({}, '', url.pathname + (url.search ? url.search : ''));
              } catch {}
              setCurrentView('studio');
            }}
          />
        </Suspense>
      </>
    );
  }

  // User Profile
  if (currentView === 'profile') {
    return (
      <>
        {renderAsyncStatus}
        <Suspense fallback={appFallback}>
          <ProfileView
            user={user}
            projects={savedProjectsList.filter(p => p.projectMode !== 'vs')}
            onOpenProject={handleOpenProjectFromList}
            onCreateNewProject={() => {
              handleStop();
              const newProj: ProjectData = {
                id: `proj-${Date.now()}`,
                name: `Projeto Sem Título ${savedProjectsList.length + 1}`,
                bpm: 120,
                timeSignature: '4/4',
                duration: 32,
                projectMode: 'recording',
                tracks: [
                  {
                    id: `track-${Date.now()}-1`,
                    name: 'Pista de Áudio 1',
                    color: '#6366f1',
                    volume: 1.0,
                    pan: 0,
                    isMuted: false,
                    isSoloed: false,
                    isArmed: false,
                    clips: [],
                    plugins: {
                      eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 8000 },
                      compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
                      delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.25, reverbDecay: 1.5, mix: 0.2 },
                      delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
                      distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' as const },
                      flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
                      limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
                    },
                  },
                ],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              setProject(newProj);
              setCurrentView('studio');
            }}
            onDeleteProject={handleDeleteProjectFromList}
            onRenameProject={handleRenameProjectFromList}
            onBackToStudio={() => setCurrentView('studio')}
            onLogout={handleLogout}
            onUpdateUserName={async (newName) => {
              setUser((prev: any) => {
                if (!prev) return prev;
                const updated = {
                  ...prev,
                  user_metadata: {
                    ...(prev.user_metadata || {}),
                    full_name: newName,
                    name: newName,
                  },
                };
                try { localStorage.setItem('sonority_user', JSON.stringify(updated)); } catch { }
                return updated;
              });

              if (user?.id) {
                await saveUserProfile(user.id, newName);
              }
            }}
            onUpdateAvatar={async (newAvatarUrl) => {
              setUser((prev: any) => {
                if (!prev) return prev;
                const updated = {
                  ...prev,
                  user_metadata: {
                    ...(prev.user_metadata || {}),
                    avatar_url: newAvatarUrl,
                  },
                };
                try { localStorage.setItem('sonority_user', JSON.stringify(updated)); } catch { }
                return updated;
              });
            }}
          />
        </Suspense>
      </>
    );
  }

  // DAW Studio (default / recording mode)
  const selectedTrack = project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0];

  return (
    <>
      {renderAsyncStatus}
      <div
        className={`h-full w-full max-h-screen max-w-full flex flex-col bg-neutral-950 text-neutral-100 overflow-hidden select-none ${audioSettings.theme === 'light'
            ? 'theme-light'
            : audioSettings.theme === 'cyberpunk'
              ? 'theme-cyberpunk'
              : audioSettings.theme === 'midnight'
                ? 'theme-midnight'
                : 'theme-reaper'
          }`}
      >
      {/* ── Plugin Pre-scan Startup Overlay ──────────────────────────────────── */}
      {startupScanRunning && (
        <div className="fixed inset-0 z-[9999] flex items-end justify-center pb-6 pointer-events-none">
          <div className="bg-zinc-900/95 border border-zinc-700 rounded-xl shadow-2xl px-5 py-3 flex flex-col gap-2 min-w-[300px] max-w-[400px] pointer-events-auto">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
              <span className="text-xs font-bold text-zinc-200">Escaneando plugins VST...</span>
              <span className="ml-auto text-[10px] font-mono text-zinc-500">{Math.round(startupScanProgress)}%</span>
            </div>
            <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-600 to-cyan-500 rounded-full transition-all duration-300"
                style={{ width: `${startupScanProgress}%` }}
              />
            </div>
            <p className="text-[10px] text-zinc-500 font-mono">
              {startupScanProgress >= 100
                ? `✓ ${startupScanCount} plugins encontrados`
                : 'Buscando VST2, VST3 e SoundFonts...'}
            </p>
          </div>
        </div>
      )}

      {/* ── REAPER-style Menu Bar ─────────────────────────────────────────────── */}
      <MenuBar
        projectName={project.name}
        hasUnsavedChanges={hasUnsavedChanges}
        onCloseApp={handleRequestCloseApp}
        selectedTrackName={selectedTrack?.name}
        onSaveProject={handleSaveProject}
        onSaveAsProject={() => {
          showPrompt(
            'Salvar Como',
            'Digite o nome da cópia do projeto:',
            `${project.name} (Cópia)`,
            async (newName) => {
              if (newName && newName.trim()) {
                const newProj: ProjectData = {
                  ...project,
                  id: `proj-${Date.now()}`,
                  name: newName.trim(),
                };
                activateProjectTab(newProj);
                await saveProject(newProj);
                const updated = await loadUserProjects();
                setSavedProjectsList(updated.length > 0 ? updated : [newProj]);
                showAlert('Projeto Salvo', `Projeto salvo com sucesso como "${newName.trim()}".`);
              }
            }
          );
        }}
        onNewProject={handleNewProjectRequested}
        onOpenProject={handleOpenProjectRequested}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenProfile={() => navigateTo('profile')}
        onGoHome={handleGoHomeRequested}
        onAddTrack={() => handleAddTrack()}
        onAddMidiTrack={() => handleAddTrack({ name: 'Sintetizador', type: 'midi', color: '#8b5cf6' })}
        onAddDrumTrack={() => handleAddTrack({ name: 'Bateria', type: 'drums', color: '#f59e0b' })}
        onAddBassTrack={() => handleAddTrack({ name: 'Baixo', type: 'bass', color: '#10b981' })}
        onDeleteSelectedTrack={() => {
          if (selectedTrack) {
            showConfirm(
              'Excluir Faixa',
              `Remover a faixa "${selectedTrack.name}"?`,
              () => handleDeleteTrack(selectedTrack.id)
            );
          }
        }}
        onDuplicateSelectedTrack={() => {
          if (selectedTrack) handleDuplicateTrack(selectedTrack);
        }}
        onMuteSelectedTrack={() => {
          if (selectedTrack) handleUpdateTrack({ ...selectedTrack, isMuted: !selectedTrack.isMuted });
        }}
        onSoloSelectedTrack={() => {
          if (selectedTrack) handleUpdateTrack({ ...selectedTrack, isSoloed: !selectedTrack.isSoloed });
        }}
        onArmSelectedTrack={() => {
          if (selectedTrack) handleUpdateTrack({ ...selectedTrack, isArmed: !selectedTrack.isArmed });
        }}
        onOpenFXSelectedTrack={() => {
          if (selectedTrack) setActivePluginTrack(selectedTrack);
        }}
        onOpenVISelectedTrack={() => {
          if (selectedTrack) handleOpenInstrumentRack(selectedTrack);
        }}
        onSelectAll={() => {
          window.dispatchEvent(new Event('sonority:select-all-tracks'));
        }}
        onSelectNone={() => window.dispatchEvent(new Event('sonority:deselect-all'))}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onToggleGrid={() => setIsGridVisible((v) => !v)}
        isGridVisible={isGridVisible}
        onOpenAIMaster={() => setIsAIMasterOpen(true)}
        onOpenMedusaRouter={() => setIsMedusaRouterOpen(true)}
        onOpenCompanionScanner={() => setIsCompanionScannerOpen(true)}
        onCreateGroup={() => window.dispatchEvent(new Event('sonority:create-track-group'))}
        onOpenImportVideo={() => window.dispatchEvent(new Event('sonority:open-video-import'))}
        onOpenVideoSync={() => window.dispatchEvent(new Event('sonority:open-video-monitor'))}
        midiDeviceCount={midiDevices.length}
        layoutMode={layoutMode}
        onChangeLayout={setLayoutMode}
        isMixerOpen={isMixerOpen}
        onToggleMixer={() => setIsMixerOpen((v) => !v)}
        onPlayPause={() => {
          if (isPlaying) handleStop();
          else handlePlay();
        }}
        onStop={handleStop}
        onPanic={() => audioEngine.panic()}
        onShowAbout={() => {
          setIsAboutUpdatesOpen(true);
        }}
        onToggleShortcuts={() => setIsKeyboardShortcutsOpen((open) => !open)}
      />

      {/* ── Workspace: dynamic layout shell ─────────────────────────────── */}
      <div 
        className="flex-1 flex flex-col overflow-hidden min-h-0 relative"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            setIsDraggingFiles(true);
          }
        }}
        onDragEnter={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingFiles(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setIsDraggingFiles(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDraggingFiles(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleImportMediaFiles(e.dataTransfer.files);
          }
        }}
      >
        <Timeline
          projectId={project.id}
          projectName={project.name}
          projectTabs={openProjectTabs}
          activeProjectTabId={activeProjectTabId}
          onSelectProjectTab={(id) => {
            const selectedTab = openProjectTabs.find((tab) => tab.id === id);
            if (selectedTab) activateProjectTab(selectedTab);
          }}
          onCloseProjectTab={handleCloseProjectTab}
          onCreateProjectTab={handleCreateProjectTab}
          midiDeviceCount={midiDevices.length}
          projectMode={project.projectMode}
          onBackToVS={() => navigateTo('vs')}
          onOpenAIMaster={() => setIsAIMasterOpen(true)}
          onOpenExport={() => setIsExportOpen(true)}
          onOpenMedusaRouter={() => setIsMedusaRouterOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenProfile={() => navigateTo('profile')}
          onGoHome={() => navigateTo('dashboard')}
          onOpenCompanionScanner={() => setIsCompanionScannerOpen(true)}
          layoutMode={layoutMode}
          onChangeLayout={setLayoutMode}
          tracks={project.tracks}
          markers={project.markers}
          onUpdateMarkers={(markers) => setProject((prev) => ({ ...prev, markers }))}
          trackGroups={project.trackGroups}
          onUpdateTrackGroups={(groups) => setProject((prev) => ({ ...prev, trackGroups: groups }))}
          currentTime={currentTime}
          bpm={project.bpm}
          selectedTrackId={selectedTrackId}
          onSelectTrack={handleSelectTrack}
          onUpdateTrack={handleUpdateTrack}
          onUpdateTracks={handleUpdateTracks}
          onDeleteTrack={handleDeleteTrack}
          onDeleteTracks={handleDeleteTracks}
          onDuplicateTrack={handleDuplicateTrack}
          onAddTrackWithPreset={handleAddTrack}
          onReorderTracks={handleReorderTracks}
          onSeek={handleSeek}
          onOpenPlugins={(track) => setActivePluginTrack(track)}
          onOpenVI={handleOpenInstrumentRack}
          onToggleShortcuts={() => setIsKeyboardShortcutsOpen((open) => !open)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          onCommitHistory={commitToHistory}
          isPlaying={isPlaying}
          isRecording={isRecording}
          recordingStartTime={recordingStartTime}
          isMetronomeActive={isMetronomeActive}
          isCountInActive={isCountInEnabled}
          onToggleCountIn={() => setIsCountInEnabled((v) => !v)}
          countInBeat={countInBeat}
          onChangeBpm={(bpm) => setProject((prev) => ({ ...prev, bpm }))}
          onToggleMetronome={handleToggleMetronome}
          isGridVisible={isGridVisible}
          onToggleGrid={() => setIsGridVisible((v) => !v)}
          videoTrack={project.videoTrack || (project.videoTracks && project.videoTracks[0])}
          videoTracks={project.videoTracks && project.videoTracks.length > 0 ? project.videoTracks : (project.videoTrack ? [project.videoTrack] : [])}
          onUpdateVideoTrack={(vt) => {
            setProject((prev) => {
              const currentList = prev.videoTracks && prev.videoTracks.length > 0 ? [...prev.videoTracks] : (prev.videoTrack ? [prev.videoTrack] : []);
              if (!vt) {
                return { ...prev, videoTrack: undefined, videoTracks: [] };
              }
              const existingIdx = currentList.findIndex((t) => t.id === vt.id);
              let updatedList: VideoTrackData[];
              if (existingIdx >= 0) {
                updatedList = [...currentList];
                updatedList[existingIdx] = vt;
              } else {
                updatedList = [...currentList, vt];
              }
              return {
                ...prev,
                videoTrack: updatedList[0],
                videoTracks: updatedList,
              };
            });
          }}
          onUpdateVideoTracks={(tracks) => {
            setProject((prev) => ({
              ...prev,
              videoTracks: tracks,
              videoTrack: tracks[0] || undefined,
            }));
          }}
          onImportFiles={handleImportMediaFiles}
          leftPanel={
            layoutMode === 'split-wings' && isMixerOpen ? (
              <div className="h-full w-[260px] flex-shrink-0 border-r border-white/10 bg-[linear-gradient(180deg,rgba(17,24,39,0.96),rgba(9,9,11,0.98))] shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] overflow-hidden flex flex-col ring-1 ring-inset ring-white/5">
                <div className="flex-1 min-h-0 overflow-hidden bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.12),transparent_42%)]">
                  <Mixer
                    tracks={project.tracks}
                    masterVolume={masterVolume}
                    onUpdateMasterVolume={(v) => { setMasterVolume(v); audioEngine.setMasterVolume(v); }}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={handleSelectTrack}
                    onUpdateTrack={handleUpdateTrack}
                    onOpenPlugins={(track) => setActivePluginTrack(track)}
                    onOpenVI={handleOpenInstrumentRack}
                    onOpenMasterFX={() => setActivePluginTrack(masterTrack)}
                    isMetronomeActive={isMetronomeActive}
                    currentTime={currentTime}
                    isPlaying={isPlaying}
                    isRecording={isRecording}
                    onPlay={handlePlay}
                    onPause={handlePause}
                    onStop={handleStop}
                    onToggleRecord={handleToggleRecord}
                    onSkipToStart={handleResetToStart}
                    onSkipToEnd={() => handleSeek(getProjectEndTime(project))}
                    compactTransportControls
                  />
                </div>
              </div>
            ) : undefined
          }
          rightPanel={
            (layoutMode === 'vertical-console' || layoutMode === 'split-wings') && isMixerOpen ? (
              <div className={`h-full flex-shrink-0 border-l border-white/10 bg-[linear-gradient(180deg,rgba(17,24,39,0.96),rgba(9,9,11,0.98))] shadow-[inset_1px_0_0_rgba(255,255,255,0.05)] overflow-hidden ring-1 ring-inset ring-white/5 ${layoutMode === 'vertical-console' ? 'w-[300px]' : 'w-[200px]'}`}>
                <div className="h-full w-full min-h-0 overflow-hidden">
                  <Mixer
                    tracks={project.tracks}
                    masterVolume={masterVolume}
                    onUpdateMasterVolume={(v) => { setMasterVolume(v); audioEngine.setMasterVolume(v); }}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={handleSelectTrack}
                    onUpdateTrack={handleUpdateTrack}
                    onOpenPlugins={(track) => setActivePluginTrack(track)}
                    onOpenVI={handleOpenInstrumentRack}
                    onOpenMasterFX={() => setActivePluginTrack(masterTrack)}
                    isMetronomeActive={isMetronomeActive}
                    masterOnly
                    showTransportControls={layoutMode === 'vertical-console'}
                    currentTime={currentTime}
                    isPlaying={isPlaying}
                    isRecording={isRecording}
                    onPlay={handlePlay}
                    onPause={handlePause}
                    onStop={handleStop}
                    onToggleRecord={handleToggleRecord}
                    onSkipToStart={handleResetToStart}
                    onSkipToEnd={() => handleSeek(getProjectEndTime(project))}
                  />
                </div>
              </div>
            ) : undefined
          }
        />

        {/* BOTTOM MIXER — standard layout only */}
        {layoutMode === 'standard' && isMixerOpen && (
          <Mixer
            tracks={project.tracks}
            masterVolume={masterVolume}
            onUpdateMasterVolume={(v) => { setMasterVolume(v); audioEngine.setMasterVolume(v); }}
            selectedTrackId={selectedTrackId}
            onSelectTrack={handleSelectTrack}
            onUpdateTrack={handleUpdateTrack}
            onOpenPlugins={(track) => setActivePluginTrack(track)}
            onOpenVI={handleOpenInstrumentRack}
            onOpenMasterFX={() => setActivePluginTrack(masterTrack)}
            isMetronomeActive={isMetronomeActive}
            currentTime={currentTime}
            isPlaying={isPlaying}
            isRecording={isRecording}
            onPlay={handlePlay}
            onPause={handlePause}
            onStop={handleStop}
            onToggleRecord={handleToggleRecord}
            onSkipToStart={handleResetToStart}
            onSkipToEnd={() => handleSeek(getProjectEndTime(project))}
          />
        )}

        {/* Drag & Drop Visual Overlay */}
        {isDraggingFiles && (
          <div className="absolute inset-0 z-50 bg-indigo-950/85 backdrop-blur-md flex flex-col items-center justify-center border-2 border-dashed border-indigo-400 rounded-xl m-2 pointer-events-none animate-in fade-in duration-150 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-indigo-300 shadow-2xl mb-3 animate-bounce">
              <Music size={32} />
            </div>
            <h3 className="text-xl font-bold text-white tracking-wide">Solte seus arquivos de Áudio ou Vídeo</h3>
            <p className="text-xs text-indigo-200/90 mt-1 max-w-md text-center">
              Pistas e clipes serão criados automaticamente (.wav, .mp3, .flac, .ogg, .mp4, .mov, etc.)
            </p>
          </div>
        )}

        {/* Indicador de processamento de mídia */}
        {isImportingMedia && (
          <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl bg-zinc-900/95 border border-indigo-500/50 text-white text-xs font-semibold shadow-2xl shadow-indigo-950/60 backdrop-blur-md">
            <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
            <span>Processando e decodificando arquivos de mídia...</span>
          </div>
        )}
      </div>
      {/* ── End Workspace ─────────────────────────────────────────────── */}

      <Suspense fallback={null}>
        {activePluginTrack && (
          <PluginRack
            track={activePluginTrack}
            onUpdateTrackPlugins={
              activePluginTrack.id === 'master-bus'
                ? handleUpdateMasterPlugins
                : handleUpdateTrackPlugins
            }
            onOpenAIAnalysis={(track) => {
              setAiTargetTrack(track);
              setIsAIMasterOpen(true);
            }}
            onUpdateTrack={handleUpdateTrack}
            onClose={() => setActivePluginTrack(null)}
          />
        )}

        {activeVITrack && (
          <VirtualInstrumentRack
            track={activeVITrack}
            selectedTrackId={selectedTrackId || activeVITrack.id}
            onClose={() => setActiveVITrack(null)}
            onUpdateTrack={(updated) => {
              handleUpdateTrack(updated);
              setActiveVITrack(updated);
            }}
          />
        )}

        <AIMasterModal
          tracks={project.tracks}
          bpm={project.bpm}
          isOpen={isAIMasterOpen}
          targetTrack={aiTargetTrack}
          onClose={() => {
            setIsAIMasterOpen(false);
            setAiTargetTrack(null);
          }}
          onApplyRecommendations={handleApplyAIMixRecommendations}
        />

        <ExportModal
          tracks={project.tracks}
          projectName={project.name}
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
        />

        <AudioSettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          settings={audioSettings}
          onUpdateSettings={(s) => {
            setAudioSettings(s);
            if (s.inputDeviceId && s.inputDeviceId !== 'default') {
              setProject((prev) => ({
                ...prev,
                tracks: prev.tracks.map((t) => {
                  if (t.id === selectedTrackId || t.isArmed || !t.inputDeviceId) {
                    return { ...t, inputDeviceId: s.inputDeviceId };
                  }
                  return t;
                }),
              }));
            }
          }}
          selectedTrackId={selectedTrackId}
        />

        <AuthModal
          isOpen={authModalConfig.isOpen}
          initialMode={authModalConfig.mode}
          onClose={() => setAuthModalConfig({ isOpen: false, mode: 'login' })}
          onSuccess={handleLoginSuccess}
        />

        <CompanionScannerModal
          isOpen={isCompanionScannerOpen}
          onClose={() => setIsCompanionScannerOpen(false)}
        />

        <MedusaRouterModal
          isOpen={isMedusaRouterOpen}
          onClose={() => setIsMedusaRouterOpen(false)}
          tracks={project.tracks}
        />

        {countInBeat !== null && (
          <CountInOverlay
            currentBeat={countInBeat}
            totalBeats={4}
            bpm={project.bpm || 120}
            onCancel={cancelCountIn}
          />
        )}
        <KeyboardShortcutsModal
          isOpen={isKeyboardShortcutsOpen}
          onClose={() => setIsKeyboardShortcutsOpen(false)}
        />
        <AboutUpdatesModal
          isOpen={isAboutUpdatesOpen}
          onClose={() => setIsAboutUpdatesOpen(false)}
        />
        {unsavedPromptConfig && (
          <UnsavedChangesModal
            isOpen={unsavedPromptConfig.isOpen}
            projectName={unsavedPromptConfig.projectName}
            title={unsavedPromptConfig.title}
            description={unsavedPromptConfig.description}
            confirmLabel={unsavedPromptConfig.confirmLabel}
            discardLabel={unsavedPromptConfig.discardLabel}
            onSaveAndConfirm={handleSaveAndConfirmUnsaved}
            onDiscardAndConfirm={handleDiscardAndConfirmUnsaved}
            onCancel={() => setUnsavedPromptConfig(null)}
          />
        )}
      </Suspense>
    </div>
    </>
  );
}

export default App;

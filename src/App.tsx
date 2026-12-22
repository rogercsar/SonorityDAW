import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { ProjectData, AudioTrack, AudioClip, TrackPlugins, AudioDeviceSettings, AIMixRecommendation, VSProject, VideoTrackData, ProjectLayoutSettings, MidiNoteEvent } from './types/daw';
import { DEFAULT_HARMONY_AI_SETTINGS, DEFAULT_VOCAL_MIX_SETTINGS } from './utils/pluginDefaults';
import { audioEngine } from './services/audioEngine';
import { videoSyncEngine } from './services/videoSyncEngine';
import { getDefaultDemoProject, createEmptyProject, saveProject, getStoredLocalProjects, loadUserProjects, saveUserProfile, fetchUserProfile, deleteProject, storeProjectAudio, loadAudioFromStorage, getProjectFingerprint, exportProjectToSnt, importProjectFromSnt } from './services/projectService';
import { convertVSProjectToDAW, getVSBufferCache, setVSBufferCache, clearVSBufferCache } from './services/vsProjectService';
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
const MidiPianoRollModal = lazy(() => import('./components/modals/MidiPianoRollModal').then((module) => ({ default: module.MidiPianoRollModal })));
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

function isHarmonyMidiTrack(track: AudioTrack | undefined | null): boolean {
  if (!track) return false;
  return Boolean(track.plugins?.harmonyAI?.enabled && track.plugins.harmonyAI.harmonyMode === 'midi');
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
  const restoreClips = async (clips: AudioClip[], fallbackClips: AudioClip[] = []): Promise<AudioClip[]> => {
    const out: AudioClip[] = [];
    for (let idx = 0; idx < clips.length; idx += 2) {
      const batch = clips.slice(idx, idx + 2);
      const restoredBatch = await Promise.all(batch.map(async (clip, batchOffset) => {
        const clipIndex = idx + batchOffset;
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
      out.push(...restoredBatch);
    }
    return out;
  };

  const tracks: AudioTrack[] = [];
  const rawTracks = project.tracks || [];
  for (let trackIndex = 0; trackIndex < rawTracks.length; trackIndex++) {
    const track = rawTracks[trackIndex];
    const clips = await restoreClips(track.clips || [], demo?.tracks[trackIndex]?.clips || []);
    let takes: AudioClip[][] | undefined = undefined;
    if (track.takes) {
      takes = [];
      for (const take of track.takes) {
        takes.push(await restoreClips(take));
      }
    }
    tracks.push({ ...track, isArmed: false, clips, takes });
  }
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
        try { localStorage.removeItem('sonority_current_view'); } catch { }
      }

      if (storedUser) {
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

  // Inicializa o link WebSocket com o Companion App e restaura preferências nativas salvas
  useEffect(() => {
    companionService.initWebSocket(true);
    companionService.checkConnection(true).then(async (conn) => {
      if (!conn?.connected || conn.mode === 'simulation') return;
      try {
        const raw = localStorage.getItem('sonority_native_audio_settings');
        const saved = raw ? JSON.parse(raw) : {};
        let outDev: string | null = saved?.outputDevice || null;
        let inDev: string | null = saved?.inputDevice || null;
        let activeHostApi: string = saved?.hostApi || 'ASIO';
        const isGenericOrWdm = (name?: string | null) => {
          if (!name) return true;
          const nl = name.toLowerCase();
          return nl.includes('asio4all') || nl.includes('flexasio') || nl.includes('linha (') || nl.includes('alto-falantes');
        };

        if (!outDev || !inDev || isGenericOrWdm(outDev) || isGenericOrWdm(inDev)) {
          const devs = await companionService.getNativeAudioDevices().catch(() => []);
          const hwAsio = devs.find((d) => {
            const n = d.name.toLowerCase();
            return (
              d.host_api === 'ASIO' &&
              !n.includes('asio4all') &&
              !n.includes('flexasio') &&
              !n.includes('jack') &&
              (n.includes('umc') || n.includes('behringer') || d.max_input_channels >= 4)
            );
          });
          if (hwAsio && (!saved?.hostApi || saved.hostApi === 'ASIO')) {
            outDev = hwAsio.name;
            inDev = hwAsio.name;
            activeHostApi = 'ASIO';
            localStorage.setItem(
              'sonority_native_audio_settings',
              JSON.stringify({
                ...saved,
                hostApi: 'ASIO',
                outputDevice: hwAsio.name,
                outputDeviceId: hwAsio.name,
                inputDevice: hwAsio.name,
                inputDeviceId: hwAsio.name,
              })
            );
          }
        }

        if (inDev || outDev || activeHostApi) {
          companionService.startNativeAudio({
            host_api: activeHostApi,
            output_device_name: outDev,
            input_device_name: inDev,
            sample_rate: saved?.sampleRate || 48000,
            buffer_size: saved?.bufferSize || 256,
            direct_monitoring: false,
          }).then(() => {
            if (currentView === 'studio') {
              syncProjectInstruments(project.tracks, saved?.sampleRate || 48000);
            }
          }).catch(() => null);
        }
      } catch {}
    }).catch(() => null);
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
          window.dispatchEvent(new Event('sonority:vst-library-updated'));
        } catch { }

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
      audioEngine.resumeContext().catch(() => { });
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

  // Mantém o Direct Monitoring ASIO estritamente sincronizado com o botão de Monitor e Solo das faixas
  const anySoloedTrack = project.tracks.some((t) => Boolean(t.isSoloed));
  const monitoringTrackIds = project.tracks
    .filter((t) => (anySoloedTrack ? Boolean(t.isSoloed) : !Boolean(t.isMuted)) && Boolean(t.isMonitoring))
    .map((t) => t.id);
  const monitoringTrackKey = monitoringTrackIds.join(',');
  const anyTrackMonitoring = monitoringTrackIds.length > 0;
  useEffect(() => {
    companionService.setDirectMonitoring(anyTrackMonitoring).catch(() => null);
    companionService.setActiveMonitoringTracks(monitoringTrackKey ? monitoringTrackKey.split(',') : []).catch(() => null);
  }, [anyTrackMonitoring, monitoringTrackKey]);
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

  const snapshotProjectVstStates = useCallback(async (proj: ProjectData): Promise<ProjectData> => {
    if (!isTauriDesktop()) return proj;
    const nextTracks = await Promise.all(
      proj.tracks.map(async (t) => {
        let updated = t;
        if (t.instrumentPlugin?.filePath) {
          const instState = await companionService.getTrackInstrumentState(t.id);
          if (instState) {
            updated = {
              ...updated,
              instrumentPlugin: {
                ...t.instrumentPlugin,
                stateBase64: instState,
              },
            };
          }
        }
        const fxChain = t.vstFxChain && t.vstFxChain.length > 0
          ? t.vstFxChain
          : (t.vstFxPlugin?.filePath ? [t.vstFxPlugin] : []);
        if (fxChain.length > 0) {
          const nextChain = await Promise.all(
            fxChain.map(async (fx, slotIdx) => {
              if (!fx.filePath) return fx;
              const fxState = await companionService.getTrackVstFxState(t.id, slotIdx);
              return fxState ? { ...fx, stateBase64: fxState } : fx;
            })
          );
          updated = {
            ...updated,
            vstFxPlugin: nextChain[0],
            vstFxChain: nextChain,
          };
        }
        return updated;
      })
    );
    return { ...proj, tracks: nextTracks };
  }, []);

  const handleSaveAndConfirmUnsaved = async () => {
    if (!unsavedPromptConfig) return;
    setAsyncStatus({ kind: 'info', message: 'Salvando projeto…' });
    const projectToSave = await snapshotProjectVstStates(projectRef.current);
    const res = await saveProject(projectToSave);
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

  useEffect(() => {
    if (!isTauriDesktop()) return;
    (async () => {
      await companionService.hydrateStorageFromDesktopConfig();
      let updated = false;
      if (!localStorage.getItem('sonority_scanned_plugins')) {
        const scanned = await companionService.loadDesktopPluginLibrary('scanned_plugins');
        if (Array.isArray(scanned) && scanned.length > 0) {
          localStorage.setItem('sonority_scanned_plugins', JSON.stringify(scanned));
          updated = true;
        }
      }
      if (!localStorage.getItem('sonority_user_vst_effects')) {
        const userFx = await companionService.loadDesktopPluginLibrary('user_vst_effects');
        if (Array.isArray(userFx) && userFx.length > 0) {
          localStorage.setItem('sonority_user_vst_effects', JSON.stringify(userFx));
          updated = true;
        }
      }
      if (updated) {
        window.dispatchEvent(new Event('sonority:vst-library-updated'));
      }
    })();
  }, []);

  const syncProjectInstruments = useCallback((tracks: AudioTrack[], sampleRate?: number) => {
    const sr = sampleRate || audioEngine.getContext()?.sampleRate || 48000;
    void (async () => {
      // Pequeno yield para não competir com a renderização inicial da UI
      await new Promise((r) => setTimeout(r, 250));
      await companionService.syncActiveVstTracks(tracks.map((t) => t.id));
      for (const t of tracks) {
        if (t.instrumentPlugin?.filePath) {
          const res = await companionService.loadTrackInstrument(
            t.id,
            t.instrumentPlugin.filePath,
            t.instrumentPlugin.format,
            sr
          );
          if (res.ok) {
            if (t.instrumentPlugin.stateBase64) {
              await companionService.setTrackInstrumentState(t.id, t.instrumentPlugin.stateBase64);
            }
            await companionService.setTrackInstrumentMix(
              t.id,
              t.volume,
              t.pan,
              t.isMuted,
              Boolean(t.instrumentPlugin.enabled)
            );
            if (!t.instrumentPlugin.stateBase64 && t.instrumentPlugin.parameters) {
              Object.entries(t.instrumentPlugin.parameters).forEach(([idxStr, val]) => {
                const idx = Number(idxStr);
                if (!Number.isNaN(idx) && typeof val === 'number') {
                  companionService.setTrackInstrumentParam(t.id, idx, val);
                }
              });
            }
          }
        }
        const fxChain = t.vstFxChain && t.vstFxChain.length > 0
          ? t.vstFxChain
          : (t.vstFxPlugin?.filePath ? [t.vstFxPlugin] : []);
        for (let slotIdx = 0; slotIdx < fxChain.length; slotIdx++) {
          const fx = fxChain[slotIdx];
          if (!fx?.filePath) continue;
          const fxRes = await companionService.loadTrackVstFx(
            t.id,
            fx.filePath,
            fx.format,
            sr,
            slotIdx
          );
          if (fxRes.ok) {
            if (fx.stateBase64) {
              await companionService.setTrackVstFxState(t.id, fx.stateBase64, slotIdx);
            }
            await companionService.setTrackVstFxEnabled(t.id, Boolean(fx.enabled), slotIdx);
            if (!fx.stateBase64 && fx.parameters) {
              Object.entries(fx.parameters).forEach(([idxStr, val]) => {
                const idx = Number(idxStr);
                if (!Number.isNaN(idx) && typeof val === 'number') {
                  companionService.setTrackVstFxParam(t.id, idx, val, slotIdx);
                }
              });
            }
          }
        }
      }
    })();
  }, []);

  const activateProjectTab = (nextProject: ProjectData) => {
    handleStop();
    if (projectRef.current?.id && projectRef.current.id !== nextProject.id) {
      clearVSBufferCache();
    }
    audioEngine.cleanupAllTracks();
    syncProjectInstruments(nextProject.tracks);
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
    const nextLayout = (nextProject.layoutSettings?.layoutMode as LayoutMode) || 'standard';
    const nextMixerOpen = nextProject.layoutSettings?.isMixerOpen ?? true;
    const nextMasterVol = typeof nextProject.layoutSettings?.masterVolume === 'number' ? nextProject.layoutSettings.masterVolume : 1.0;
    const nextMasterPan = typeof nextProject.layoutSettings?.masterPan === 'number' ? nextProject.layoutSettings.masterPan : 0;
    const nextMasterMuted = Boolean(nextProject.layoutSettings?.isMasterMuted);
    setLayoutMode(nextLayout);
    setIsMixerOpen(nextMixerOpen);
    setMasterVolume(nextMasterVol);
    audioEngine.setMasterVolume(nextMasterVol);
    audioEngine.setMasterPan(nextMasterPan);
    audioEngine.setMasterMute(nextMasterMuted);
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
  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem('sonority_auto_check_updates');
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });
  const handleToggleAutoCheckUpdates = useCallback(() => {
    setAutoCheckUpdates((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sonority_auto_check_updates', String(next));
      } catch {}
      return next;
    });
  }, []);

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
  const selectedTrackIdRef = useRef(selectedTrackId);
  selectedTrackIdRef.current = selectedTrackId;
  const [computerOctave, setComputerOctave] = useState<number>(4);
  const activeComputerNotesRef = useRef<Map<string, number>>(new Map());
  const [aiTargetTrack, setAiTargetTrack] = useState<AudioTrack | null>(null);
  const [masterVolume, setMasterVolume] = useState<number>(() =>
    typeof project.layoutSettings?.masterVolume === 'number' ? project.layoutSettings.masterVolume : 1.0
  );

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
    setProject((prev) => ({ ...prev, masterPlugins: plugins }));
    // Keep activePluginTrack in sync if open
    setActivePluginTrack((prev) => prev?.id === 'master-bus' ? { ...prev, plugins } : prev);
  };

  // Sincroniza plugins salvos do Master Bus ao abrir ou trocar de projeto
  useEffect(() => {
    if (project.masterPlugins) {
      setMasterTrack((prev) => ({ ...prev, plugins: project.masterPlugins! }));
    }
  }, [project.id]);

  // ─── Settings ────────────────────────────────────────────────────────────────
  const [audioSettings, setAudioSettings] = useState<AudioDeviceSettings>(() => {
    let saved: any = null;
    let nativeSaved: any = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('sonority_audio_settings');
        if (raw) saved = JSON.parse(raw);
      } catch { }
      try {
        const nativeRaw = localStorage.getItem('sonority_native_audio_settings');
        if (nativeRaw) nativeSaved = JSON.parse(nativeRaw);
      } catch { }
    }
    const savedTheme = saved?.theme || (typeof window !== 'undefined' ? localStorage.getItem('sonority_theme') : null);

    return {
      sampleRate: Number(saved?.sampleRate) || Number(nativeSaved?.sampleRate) || 48000,
      bufferSize: Number(saved?.bufferSize) || Number(nativeSaved?.bufferSize) || 512,
      inputDeviceId: saved?.inputDeviceId || nativeSaved?.inputDeviceId || nativeSaved?.inputDevice || 'default',
      outputDeviceId: saved?.outputDeviceId || nativeSaved?.outputDeviceId || nativeSaved?.outputDevice || 'default',
      theme: ['dark', 'midnight', 'cyberpunk', 'light'].includes(savedTheme) ? savedTheme : 'dark',
    };
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sonority_audio_settings', JSON.stringify(audioSettings));
      localStorage.setItem('sonority_theme', audioSettings.theme);
      if (audioSettings.outputDeviceId && audioSettings.outputDeviceId !== 'default') {
        audioEngine.setOutputDevice(audioSettings.outputDeviceId).catch(() => { });
      }
    }

    document.documentElement.classList.remove('theme-light', 'theme-midnight', 'theme-cyberpunk');
    if (audioSettings.theme !== 'dark') {
      document.documentElement.classList.add(`theme-${audioSettings.theme}`);
    }
  }, [audioSettings]);

  // ─── Modals ───────────────────────────────────────────────────────────────────
  const [isAIMasterOpen, setIsAIMasterOpen] = useState(false);
  const [pianoRollTarget, setPianoRollTarget] = useState<{ trackId: string; clipId: string } | null>(null);
  const [midiOverdub, setMidiOverdub] = useState<boolean>(true);
  const recordedMidiNotesRef = useRef<Record<string, MidiNoteEvent[]>>({});
  const activeMidiNotesStartRef = useRef<Map<string, { startTime: number; velocity: number }>>(new Map());
  const midiPlaybackTimersRef = useRef<number[]>([]);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMixerOpen, setIsMixerOpen] = useState<boolean>(() => project.layoutSettings?.isMixerOpen ?? true);
  const [isMedusaRouterOpen, setIsMedusaRouterOpen] = useState(false);
  const [isKeyboardShortcutsOpen, setIsKeyboardShortcutsOpen] = useState(false);
  const [isAboutUpdatesOpen, setIsAboutUpdatesOpen] = useState(false);
  const [isGridVisible, setIsGridVisible] = useState(true);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() =>
    (project.layoutSettings?.layoutMode as LayoutMode) || 'standard'
  );

  const handleUpdateLayoutSettings = useCallback((patch: Partial<ProjectLayoutSettings>) => {
    setProject((prev) => ({
      ...prev,
      layoutSettings: {
        ...(prev.layoutSettings || {}),
        ...patch,
      },
    }));
  }, []);

  const handleChangeLayoutMode = useCallback((mode: LayoutMode) => {
    setLayoutMode(mode);
    handleUpdateLayoutSettings({ layoutMode: mode });
  }, [handleUpdateLayoutSettings]);

  const handleToggleMixerOpen = useCallback(() => {
    setIsMixerOpen((prev) => {
      const next = !prev;
      handleUpdateLayoutSettings({ isMixerOpen: next });
      return next;
    });
  }, [handleUpdateLayoutSettings]);

  const handleUpdateMasterVolume = useCallback((v: number) => {
    setMasterVolume(v);
    audioEngine.setMasterVolume(v);
    handleUpdateLayoutSettings({ masterVolume: v });
  }, [handleUpdateLayoutSettings]);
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
    isSettingsOpen || isExportOpen || isAIMasterOpen || isKeyboardShortcutsOpen || activePluginTrack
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
  }, [unsavedPromptConfig?.isOpen, isKeyboardShortcutsOpen, authModalConfig.isOpen, isCompanionScannerOpen, isMedusaRouterOpen, isSettingsOpen, isExportOpen, isAIMasterOpen, activePluginTrack]);
  useEscapeKey(closeTopAppOverlay, hasOpenAppOverlay);

  // ─── MIDI Integration (Harmony AI Live Chord Control & Hardware) ───────────
  const getTargetTracksForMidiEvent = useCallback(
    (deviceId?: string): AudioTrack[] => {
      if (activePluginTrack) {
        const found = project.tracks.find((t) => t.id === activePluginTrack.id) || activePluginTrack;
        if (isHarmonyMidiTrack(found) && midiService.deviceMatchesTrack(found.midiInputDeviceId, deviceId)) {
          return [found];
        }
      }

      const harmonyMidiTracks = project.tracks.filter(
        (t) => isHarmonyMidiTrack(t) && (t.isArmed || t.id === selectedTrackId) && midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
      if (harmonyMidiTracks.length > 0) {
        return harmonyMidiTracks;
      }

      return project.tracks.filter(
        (t) => isHarmonyMidiTrack(t) && midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
    },
    [project.tracks, activePluginTrack, selectedTrackId]
  );

  const getTargetNativeInstrumentTracks = useCallback(
    (deviceId?: string): AudioTrack[] => {
      const hasInst = (t: AudioTrack) => Boolean(t.instrumentPlugin?.enabled && t.instrumentPlugin?.filePath);
      if (activePluginTrack) {
        const found = project.tracks.find((t) => t.id === activePluginTrack.id) || activePluginTrack;
        if (hasInst(found) && midiService.deviceMatchesTrack(found.midiInputDeviceId, deviceId)) {
          return [found];
        }
      }
      return project.tracks.filter(
        (t) =>
          hasInst(t) &&
          (t.isArmed || t.id === selectedTrackId) &&
          midiService.deviceMatchesTrack(t.midiInputDeviceId, deviceId)
      );
    },
    [project.tracks, activePluginTrack, selectedTrackId]
  );

  const handleMidiNoteOn = useCallback(
    (note: number, velocity: number, deviceId?: string) => {
      try {
        audioEngine.init();
        audioEngine.resume();
      } catch { }

      const anySoloed = project.tracks.some((t) => t.isSoloed);
      const nativeTargets = getTargetNativeInstrumentTracks(deviceId);
      nativeTargets.forEach((track) => {
        if (track.isMuted) return;
        if (anySoloed && !track.isSoloed) return;
        const vel = Math.max(1, Math.min(127, Math.round(velocity)));
        companionService.sendTrackMidi(
          track.id,
          0x90,
          note,
          vel
        );
        if (isRecordingRef.current) {
          const relTime = Math.max(0, audioEngine.getCurrentTime() - (recordingStartTimeRef.current ?? 0));
          activeMidiNotesStartRef.current.set(`${track.id}:${note}`, { startTime: relTime, velocity: vel });
        }
      });

      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      if (targetTracks.length === 0) return;

      targetTracks.forEach((track) => {
        if (track.isMuted) return;
        if (anySoloed && !track.isSoloed) return;

        if (!audioEngine.getTrackNodes(track.id)) {
          audioEngine.setupTrack(track, project.tracks);
        }
        audioEngine.sendHarmonyMidiNoteOn(track.id, note, velocity);
      });
    },
    [project.tracks, getTargetTracksForMidiEvent, getTargetNativeInstrumentTracks]
  );

  const handleMidiNoteOff = useCallback(
    (note: number, deviceId?: string) => {
      const nativeTargets = getTargetNativeInstrumentTracks(deviceId);
      nativeTargets.forEach((track) => {
        companionService.sendTrackMidi(track.id, 0x80, note, 0);
        if (isRecordingRef.current) {
          const key = `${track.id}:${note}`;
          const active = activeMidiNotesStartRef.current.get(key);
          if (active) {
            activeMidiNotesStartRef.current.delete(key);
            const relEnd = Math.max(active.startTime + 0.05, audioEngine.getCurrentTime() - (recordingStartTimeRef.current ?? 0));
            const list = recordedMidiNotesRef.current[track.id] || [];
            list.push({
              id: `mn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              note,
              velocity: active.velocity,
              startTime: Number(active.startTime.toFixed(4)),
              duration: Number((relEnd - active.startTime).toFixed(4)),
              channel: 1,
            });
            recordedMidiNotesRef.current[track.id] = list;
          }
        }
      });

      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      if (targetTracks.length === 0) {
        audioEngine.allMidiNotesOff();
        return;
      }

      targetTracks.forEach((track) => {
        audioEngine.sendHarmonyMidiNoteOff(track.id, note);
      });
    },
    [getTargetTracksForMidiEvent, getTargetNativeInstrumentTracks]
  );

  const handleMidiPitchBend = useCallback(
    (bendValue: number, deviceId?: string) => {
      const anySoloed = project.tracks.some((t) => t.isSoloed);
      const nativeTargets = getTargetNativeInstrumentTracks(deviceId);
      if (nativeTargets.length > 0) {
        const bend14 = Math.max(0, Math.min(16383, Math.round((bendValue + 1) * 8191.5)));
        const lsb = bend14 & 0x7f;
        const msb = (bend14 >> 7) & 0x7f;
        nativeTargets.forEach((track) => {
          if (track.isMuted) return;
          if (anySoloed && !track.isSoloed) return;
          companionService.sendTrackMidi(track.id, 0xe0, lsb, msb);
        });
      }

      const targetTracks = getTargetTracksForMidiEvent(deviceId);
      targetTracks.forEach((track) => {
        audioEngine.setPitchBend(track.id, bendValue);
      });
    },
    [project.tracks, getTargetTracksForMidiEvent, getTargetNativeInstrumentTracks]
  );

  const handleMidiControlChange = useCallback(
    (ccNumber: number, ccValue: number, deviceId?: string) => {
      const anySoloed = project.tracks.some((t) => t.isSoloed);
      const nativeTargets = getTargetNativeInstrumentTracks(deviceId);
      nativeTargets.forEach((track) => {
        if (track.isMuted) return;
        if (anySoloed && !track.isSoloed) return;
        companionService.sendTrackMidi(
          track.id,
          0xb0,
          ccNumber & 0x7f,
          Math.max(0, Math.min(127, Math.round(ccValue)))
        );
      });
    },
    [project.tracks, getTargetNativeInstrumentTracks]
  );

  const { devices: midiDevices } = useMIDI(
    handleMidiNoteOn,
    handleMidiNoteOff,
    selectedTrackId,
    project.tracks,
    handleMidiPitchBend,
    handleMidiControlChange
  );

  // 2. Silenciamento Preventivo ao Mudar de Track:
  const prevSelectedTrackIdRef = useRef<string | null>(selectedTrackId);

  useEffect(() => {
    const prevTrackId = prevSelectedTrackIdRef.current;
    prevSelectedTrackIdRef.current = selectedTrackId;

    if (prevTrackId && prevTrackId !== selectedTrackId) {
      const prevTrack = project.tracks.find((t) => t.id === prevTrackId);
      if (prevTrack && !prevTrack.isArmed) {
        audioEngine.allMidiNotesOff(prevTrackId);
      }
    }

    audioEngine.setSelectedTrack(selectedTrackId);
  }, [selectedTrackId, project.tracks]);

  // Garante barramentos e nós de áudio isolados para todas as pistas desde o início
  useEffect(() => {
    if (project?.tracks) {
      project.tracks.forEach((t) => {
        audioEngine.setupTrack(t, project.tracks);
      });
      audioEngine.updateSoloMuteRouting(project.tracks, true);
    }
  }, [project.id, project.tracks.length]);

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
        }).catch(() => { });
      }
    } catch { }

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
        saveDesktopUserProfile(finalUser).catch(() => { });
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
            void supabase.auth.signOut({ scope: 'local' }).catch(() => { });
            return;
          }
          if (data?.session?.user) {
            syncUserData(data.session.user);
          }
        }).catch(() => {
          void supabase.auth.signOut({ scope: 'local' }).catch(() => { });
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

  useEffect(() => {
    audioEngine.setTimeSignature(project.timeSignature || '4/4');
  }, [project.timeSignature]);

  useEffect(() => {
    return audioEngine.subscribeMetronomeState(() => {
      const ts = audioEngine.getTimeSignature();
      setProject((prev) => (prev.timeSignature || '4/4') === ts ? prev : { ...prev, timeSignature: ts });
    });
  }, []);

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
  const recordingTrackIdsRef = useRef<string[]>([]);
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
      const armedIdsBeforeStop =
        recordingTrackIdsRef.current.length > 0
          ? recordingTrackIdsRef.current
          : project.tracks.filter((t) => t.isArmed && t.trackRole !== 'fx-bus').map((t) => t.id);
      const instTrackIds = armedIdsBeforeStop.filter((tid) => {
        const t = project.tracks.find((tr) => tr.id === tid);
        return t && (t.trackRole === 'instrument' || Boolean(t.instrumentPlugin?.enabled));
      });
      const audioTrackIds = armedIdsBeforeStop.filter((tid) => !instTrackIds.includes(tid));
      const instWavMap =
        isTauriDesktop() && instTrackIds.length > 0
          ? await companionService.stopInstrumentRecordingWavs(instTrackIds).catch(() => ({} as Record<string, string>))
          : ({} as Record<string, string>);

      const nativeRunning = companionService.isNativeRunning();
      const desktopNativeWavs = isTauriDesktop() && nativeRunning && audioTrackIds.length > 0
        ? await companionService.stopNativeRecordingWavs().catch(() => ({ wavPaths: [] as string[], sampleRate: 48000 }))
        : { wavPaths: [] as string[], sampleRate: 48000 };
      const hasDiskWavs = desktopNativeWavs.wavPaths.some((p) => Boolean(p)) || Object.keys(instWavMap).length > 0;

      const nativeRecPromise = hasDiskWavs
        ? Promise.resolve({ mono: [] as number[], channels: [] as number[][] })
        : companionService
            .stopNativeRecordingMultichannel()
            .catch(() => ({ mono: [] as number[], channels: [] as number[][] }));
      const webRec = nativeRunning && hasDiskWavs
        ? { blob: new Blob(), buffer: audioEngine.getContext().createBuffer(2, 1, 48000) }
        : await audioEngine.stopRecording();
      const nativeRec = await nativeRecPromise;
      const nativeSamples = nativeRec.mono || [];
      const nativeChannels = nativeRec.channels || [];

      let { blob, buffer } = webRec;
      let webPeak = 0;
      const ch0 = buffer.getChannelData(0);
      const step = Math.max(1, Math.floor(ch0.length / 2000));
      for (let i = 0; i < ch0.length; i += step) {
        const v = Math.abs(ch0[i]);
        if (v > webPeak) webPeak = v;
      }
      const useNativeAudio = hasDiskWavs || webPeak < 0.0005 || nativeRunning;
      const nativeStatus = companionService.getCurrentNativeStatus();
      const sr = desktopNativeWavs.sampleRate || nativeStatus?.sample_rate || buffer.sampleRate || 48000;
      const ctx = audioEngine.getContext();

      if (useNativeAudio && nativeSamples.length > 0 && nativeChannels.length === 0) {
        const durMono = nativeSamples.length / sr;
        const durStereo = nativeSamples.length / 2 / sr;
        const isInterleavedStereo =
          nativeSamples.length >= 2 &&
          nativeSamples.length % 2 === 0 &&
          Math.abs(durStereo - buffer.duration) < Math.abs(durMono - buffer.duration);

        const frameCount = isInterleavedStereo ? nativeSamples.length / 2 : nativeSamples.length;
        if (frameCount > 0) {
          const nativeBuffer = ctx.createBuffer(2, frameCount, sr);
          const left = nativeBuffer.getChannelData(0);
          const right = nativeBuffer.getChannelData(1);
          if (isInterleavedStereo) {
            for (let i = 0; i < frameCount; i++) {
              left[i] = nativeSamples[i * 2];
              right[i] = nativeSamples[i * 2 + 1];
            }
          } else {
            for (let i = 0; i < frameCount; i++) {
              const s = nativeSamples[i];
              left[i] = s;
              right[i] = s;
            }
          }
          buffer = nativeBuffer;
          blob = audioEngine.audioBufferToWavBlob(nativeBuffer);
          console.info('[Recording] Áudio nativo salvo:', {
            sr,
            frameCount,
            isInterleavedStereo,
            webDuration: Number(buffer.duration.toFixed(3)),
            nativeDuration: Number((frameCount / sr).toFixed(3)),
          });
        }
      }

      setIsRecording(false);
      isRecordingRef.current = false;
      setRecordingStartTime(null);
      recordingStartTimeRef.current = null;
      const recordedTrackId = recordingTrackIdRef.current;
      const recordedTrackIds = [...recordingTrackIdsRef.current];
      recordingTrackIdRef.current = null;
      recordingTrackIdsRef.current = [];

      const targetIds = recordedTrackIds.length > 0
        ? recordedTrackIds
        : (recordedTrackId
          ? [recordedTrackId]
          : project.tracks.filter((t) => t.isArmed && t.trackRole !== 'fx-bus').map((t) => t.id));
      const resolvedTrackIds = targetIds.length > 0
        ? targetIds
        : (project.tracks[0] ? [project.tracks[0].id] : []);

      if (resolvedTrackIds.length > 0) {
        const now = new Date();
        const timeTag = `${now.getHours().toString().padStart(2, '0')}${now.getMinutes().toString().padStart(2, '0')}${now.getSeconds().toString().padStart(2, '0')}`;
        const baseTs = Date.now();
        const clipsByTrack = new Map<string, AudioClip>();

        for (let idx = 0; idx < resolvedTrackIds.length; idx++) {
          const trackId = resolvedTrackIds[idx];
          const trackObj = project.tracks.find((t) => t.id === trackId);
          let trackBuffer = buffer;
          let trackBlob = blob;

          if (instWavMap[trackId]) {
            try {
              const { readBinaryFile } = await import('@tauri-apps/api/fs');
              const binary = await readBinaryFile(instWavMap[trackId]);
              const ab = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength) as ArrayBuffer;
              const wavBlob = new Blob([ab], { type: 'audio/wav' });
              const decoded = await ctx.decodeAudioData(ab.slice(0));
              trackBuffer = decoded;
              trackBlob = wavBlob;
            } catch (instWavErr) {
              console.warn('[Recording] Falha ao ler WAV do instrumento virtual:', instWavErr);
            }
          } else if (hasDiskWavs) {
            const chIdx = typeof trackObj?.inputChannel === 'number' && trackObj.inputChannel >= 0
              ? trackObj.inputChannel
              : 0;
            let wavPath = desktopNativeWavs.wavPaths[chIdx] || desktopNativeWavs.wavPaths.find(Boolean) || '';
            const hasEnabledFx = (trackObj?.vstFxChain?.some((s) => s.enabled) ?? false) || Boolean(trackObj?.vstFxPlugin?.enabled);
            if (wavPath && hasEnabledFx) {
              wavPath = await companionService.processWavWithTrackVstFx(trackId, wavPath);
            }
            if (wavPath) {
              try {
                const { readBinaryFile } = await import('@tauri-apps/api/fs');
                const binary = await readBinaryFile(wavPath);
                const ab = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength) as ArrayBuffer;
                const wavBlob = new Blob([ab], { type: 'audio/wav' });
                const decoded = await ctx.decodeAudioData(ab.slice(0));
                trackBuffer = decoded;
                trackBlob = wavBlob;
              } catch (wavErr) {
                console.warn('[Recording] Falha ao ler WAV 32-bit float nativo:', wavErr);
              }
            }
          } else if (useNativeAudio && nativeChannels.length > 0) {
            const chIdx = typeof trackObj?.inputChannel === 'number' && trackObj.inputChannel >= 0
              ? trackObj.inputChannel
              : 0;
            const chSamples = nativeChannels[chIdx] || nativeChannels[0] || [];
            if (chSamples.length > 0) {
              const monoBuf = ctx.createBuffer(2, chSamples.length, sr);
              const l = monoBuf.getChannelData(0);
              const r = monoBuf.getChannelData(1);
              for (let i = 0; i < chSamples.length; i++) {
                const s = chSamples[i];
                l[i] = s;
                r[i] = s;
              }
              trackBuffer = monoBuf;
              trackBlob = audioEngine.audioBufferToWavBlob(monoBuf);
            }
          }

          const peaks = audioEngine.extractPeaks(trackBuffer);
          const clipId = `clip-rec-${baseTs}-${idx}`;
          const audioUrl = trackBlob?.size
            ? await storeProjectAudio(trackBlob, `${clipId}.wav`, project.id)
            : undefined;
          const takeIndex = ((trackObj?.takes?.length || 0) + 1).toString().padStart(2, '0');
          const clipTitle = `audio_take_${takeIndex}_${timeTag}.wav`;
          const capturedMidiNotes = recordedMidiNotesRef.current[trackId] || [];
          delete recordedMidiNotesRef.current[trackId];
          const isInstTrack = Boolean(trackObj && (trackObj.trackRole === 'instrument' || trackObj.instrumentPlugin?.enabled));
          clipsByTrack.set(trackId, {
            id: clipId,
            trackId,
            name: isInstTrack ? `midi_take_${takeIndex}_${timeTag}` : clipTitle.toLowerCase(),
            startTime: recStart,
            duration: trackBuffer.duration,
            offset: 0,
            audioBuffer: trackBuffer,
            audioUrl: audioUrl || undefined,
            peaks,
            isMidi: isInstTrack,
            midiNotes: isInstTrack ? capturedMidiNotes : undefined,
          });
        }

        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((track) => {
            const newClip = clipsByTrack.get(track.id);
            if (!newClip) return track;
            const recEnd = recStart + newClip.duration;
            const overlappingClips = track.clips.filter((clip) =>
              clip.startTime < recEnd && clip.startTime + clip.duration > recStart
            );
            // Overdub MIDI: mescla as novas notas com o clipe MIDI existente na mesma faixa
            if (midiOverdub && newClip.isMidi && overlappingClips.length > 0) {
              const targetClip = overlappingClips[0];
              const existingNotes = Array.isArray(targetClip.midiNotes) ? targetClip.midiNotes : [];
              const offsetDiff = newClip.startTime - targetClip.startTime;
              const shiftedNewNotes = (newClip.midiNotes || []).map((n) => ({
                ...n,
                startTime: Math.max(0, Number((n.startTime + offsetDiff).toFixed(4))),
              }));
              const mergedClip: AudioClip = {
                ...targetClip,
                isMidi: true,
                duration: Math.max(targetClip.duration, recEnd - targetClip.startTime),
                midiNotes: [...existingNotes, ...shiftedNewNotes],
                // Limpa audioBuffer/audioUrl antigo para reproduzir o conjunto mesclado via MIDI em tempo real
                audioBuffer: undefined,
                audioUrl: undefined,
              };
              const updatedClips = track.clips.map((c) => (c.id === targetClip.id ? mergedClip : c));
              return { ...track, clips: updatedClips };
            }
            const updatedTakes = [...(track.takes || [])];
            if (overlappingClips.length > 0) updatedTakes.push(overlappingClips);
            const nonOverlapping = track.clips.filter((clip) => !overlappingClips.includes(clip));
            const updatedClips = [...nonOverlapping, newClip].sort((a, b) => a.startTime - b.startTime);
            return { ...track, clips: updatedClips, takes: updatedTakes };
          }),
        }));
      }
    } catch (err: any) {
      console.error(`Erro ao salvar gravação: ${err.message || err}`);
      setIsRecording(false);
      isRecordingRef.current = false;
      setRecordingStartTime(null);
      recordingStartTimeRef.current = null;
    }
  }, [currentTime, project.tracks, midiOverdub]);

  const clearMidiPlaybackTimers = useCallback(() => {
    midiPlaybackTimersRef.current.forEach((id) => window.clearTimeout(id));
    midiPlaybackTimersRef.current = [];
  }, []);

  const handlePlay = useCallback(() => {
    clearMidiPlaybackTimers();
    const startOffset = audioEngine.getCurrentTime();
    audioEngine.play(project.tracks);
    videoSyncEngine.onDAWPlay(startOffset);
    setIsPlaying(true);

    // Agenda notas MIDI de clipes editados no Piano Roll / Drum Map (ou sem áudio pré-renderizado)
    const anySoloed = project.tracks.some((t) => t.isSoloed);
    project.tracks.forEach((track) => {
      if (track.isMuted) return;
      if (anySoloed && !track.isSoloed) return;
      if (!track.instrumentPlugin?.enabled) return;
      (track.clips || []).forEach((clip) => {
        if (!clip.midiNotes || clip.midiNotes.length === 0) return;
        if (clip.audioBuffer || clip.audioUrl) return;
        clip.midiNotes.forEach((mn) => {
          const absOn = clip.startTime + mn.startTime;
          const absOff = absOn + Math.max(0.05, mn.duration);
          if (absOn >= startOffset) {
            const delayOn = (absOn - startOffset) * 1000;
            const delayOff = (absOff - startOffset) * 1000;
            midiPlaybackTimersRef.current.push(
              window.setTimeout(() => {
                companionService.sendTrackMidi(track.id, 0x90, mn.note, mn.velocity);
              }, delayOn)
            );
            midiPlaybackTimersRef.current.push(
              window.setTimeout(() => {
                companionService.sendTrackMidi(track.id, 0x80, mn.note, 0);
              }, delayOff)
            );
          }
        });
      });
    });
  }, [project.tracks, clearMidiPlaybackTimers]);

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
    clearMidiPlaybackTimers();
    videoSyncEngine.onDAWStop();
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentTime(0);

    if (isRecordingRef.current) {
      void stopAndSaveRecording();
    }
  }, [cancelCountIn, clearMidiPlaybackTimers, stopAndSaveRecording]);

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
      // Captura todas as pistas armadas pelo usuário (botão REC vermelho)
      const armedTracks = project.tracks.filter(t => t.isArmed && t.trackRole !== 'fx-bus');
      const armedTrack = armedTracks[0];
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

      const armedInstIds = armedTracks
        .filter((t) => t.trackRole === 'instrument' || Boolean(t.instrumentPlugin?.enabled))
        .map((t) => t.id);
      const armedAudioTracks = armedTracks.filter((t) => !armedInstIds.includes(t.id));
      const isInstrumentTrack = armedAudioTracks.length === 0 && armedInstIds.length > 0;

      recordingTrackIdRef.current = armedTrack?.id || null;
      recordingTrackIdsRef.current = armedTracks.map(t => t.id);

      if (armedInstIds.length > 0) {
        await companionService.startInstrumentRecording(armedInstIds).catch(() => null);
      }

      const nativeRunning = companionService.isNativeRunning();
      let recResult: { isVirtual?: boolean } | undefined;
      if (armedAudioTracks.length > 0) {
        const firstAudio = armedAudioTracks[0];
        if (nativeRunning) {
          // No Desktop com motor nativo (ASIO/WASAPI), evita abrir getUserMedia em paralelo no WebView2
          await companionService.startNativeRecording(firstAudio?.inputChannel).catch(() => null);
        } else {
          recResult = await audioEngine.startRecording(
            firstAudio?.inputDeviceId,
            firstAudio?.id,
            false,
            firstAudio?.inputChannel
          );
          companionService.startNativeRecording(firstAudio?.inputChannel).catch(() => null);
        }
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
    if (updated.instrumentPlugin?.filePath) {
      const anySoloed = updatedTracks.some((t) => t.isSoloed);
      const effectiveMuted = updated.isMuted || (anySoloed && !updated.isSoloed);
      companionService.setTrackInstrumentMix(
        updated.id,
        updated.volume,
        updated.pan,
        effectiveMuted,
        Boolean(updated.instrumentPlugin.enabled)
      );
    }
    if (activePluginTrack?.id === updated.id) setActivePluginTrack(updated);
  }, [project.tracks, activePluginTrack]);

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
    setProject((prev) => ({ ...prev, tracks: applyChanges(prev.tracks) }));
    updatedList.forEach((updated) => {
      audioEngine.updateTrackParams(updated, nextTracks);
      if (updated.instrumentPlugin?.filePath) {
        const anySoloed = nextTracks.some((t) => t.isSoloed);
        const effectiveMuted = updated.isMuted || (anySoloed && !updated.isSoloed);
        companionService.setTrackInstrumentMix(
          updated.id,
          updated.volume,
          updated.pan,
          effectiveMuted,
          Boolean(updated.instrumentPlugin.enabled)
        );
      }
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
    type: 'audio' | 'backs' | 'guitar' | 'bass' | 'midi' | 'drums' | 'fx-bus';
    color: string;
    count?: number;
    groupId?: string;
    groupName?: string;
    groupColor?: string;
  }) => {
    commitToHistory();
    const count = Math.max(1, Math.min(32, config?.count || 1));
    const colors = ['#6366f1', '#10b981', '#06b6d4', '#f43f5e', '#f59e0b', '#8b5cf6'];
    const isBacksTrack = config?.type === 'backs';
    const isFxBusTrack = config?.type === 'fx-bus';
    const isInstrumentTrack = config?.type === 'midi';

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
        isArmed: isFxBusTrack ? false : i === 0,
        isMonitoring: false,
        trackRole: isFxBusTrack ? 'fx-bus' : isInstrumentTrack ? 'instrument' : 'audio',
        inputDeviceId: (isFxBusTrack || isInstrumentTrack) ? undefined : (audioSettings.inputDeviceId && audioSettings.inputDeviceId !== 'default' ? audioSettings.inputDeviceId : undefined),
        midiInputDeviceId: isInstrumentTrack ? 'all' : undefined,
        groupId: config?.groupId,
        groupName: config?.groupName,
        groupColor: config?.groupColor,
        clips: [],
        plugins: {
          eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1.0, highGain: 0, highFreq: 8000 },
          compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
          delayReverb: { enabled: isFxBusTrack, delayTime: 0.3, feedback: 0.25, reverbDecay: 2.2, mix: isFxBusTrack ? 0.8 : 0.2 },
          delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
          distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' as const },
          flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
          limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
          harmonyAI: { ...DEFAULT_HARMONY_AI_SETTINGS, enabled: isBacksTrack },
          vocalMix: { ...DEFAULT_VOCAL_MIX_SETTINGS, enabled: isBacksTrack },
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
      if (isInstrumentTrack) {
        setActivePluginTrack(newTracks[0]);
      }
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
    audioEngine.cleanupTrack(trackId);
    const updated = project.tracks.filter((t) => t.id !== trackId);
    setProject((prev) => ({ ...prev, tracks: updated }));
    if (selectedTrackId === trackId) setSelectedTrackId(updated[0]?.id || null);
    if (activePluginTrack?.id === trackId) setActivePluginTrack(null);
  };

  const handleDeleteTracks = (trackIds: string[]) => {
    commitToHistory();
    const idSet = new Set(trackIds);
    trackIds.forEach((id) => {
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
  };

  const handleReorderTracks = useCallback((reorderedIds: string[]) => {
    commitToHistory();
    setProject((prev) => {
      const trackMap = new Map(prev.tracks.map((t) => [t.id, t]));
      const reordered = reorderedIds.map((id) => trackMap.get(id)).filter(Boolean) as typeof prev.tracks;
      return reordered.length > 0 ? { ...prev, tracks: reordered } : prev;
    });
  }, [commitToHistory]);

  // ─── Project Save/Load ────────────────────────────────────────────────────────
  const handleSaveProject = useCallback(async () => {
    localStorage.setItem(LAST_ACTIVE_PROJECT_KEY, project.id);
    void companionService.syncDesktopConfigFromStorage();
    setAsyncStatus({ kind: 'info', message: 'Salvando projeto…' });

    const projectToSave = await snapshotProjectVstStates(project);
    const res = await saveProject(projectToSave);
    if (res.error) {
      console.warn('[Save] Aviso ao salvar:', res.error);
      setAsyncStatus({ kind: 'error', message: res.error });
      showAlert('Erro ao salvar projeto', res.error, 'error');
    } else if (res.warning) {
      setAsyncStatus({ kind: 'warning', message: res.warning });
      showAlert('Salvo localmente', res.warning, 'warning');
      savedFingerprintsMapRef.current[projectToSave.id] = getProjectFingerprint(projectToSave);
      setHasUnsavedChanges(false);
    } else {
      setAsyncStatus({ kind: 'success', message: 'Projeto salvo com sucesso.' });
      savedFingerprintsMapRef.current[projectToSave.id] = getProjectFingerprint(projectToSave);
      setHasUnsavedChanges(false);
    }

    try {
      const updated = await loadUserProjects();
      setSavedProjectsList(updated.length > 0 ? updated : [projectToSave]);
    } catch (err) {
      console.warn('[Save] Falha ao recarregar projetos:', err);
    }
  }, [project, showAlert, snapshotProjectVstStates]);

  const handleSaveAsSnt = useCallback(async () => {
    setAsyncStatus({ kind: 'info', message: 'Exportando projeto (.snt)…' });
    const projectToExport = await snapshotProjectVstStates(project);
    const res = await exportProjectToSnt(projectToExport);
    if (res.canceled) {
      setAsyncStatus(null);
      return;
    }
    if (!res.ok) {
      setAsyncStatus({ kind: 'error', message: res.error || 'Erro ao salvar arquivo .snt' });
      showAlert('Erro ao salvar (.snt)', res.error || 'Não foi possível exportar o arquivo .snt.', 'error');
      return;
    }
    setAsyncStatus({ kind: 'success', message: 'Arquivo .snt salvo com sucesso.' });
    showAlert('Arquivo .snt salvo', `Projeto exportado com sucesso${res.filePath ? ` em:\n${res.filePath}` : '.'}`);
  }, [project, showAlert, snapshotProjectVstStates]);

  const handleOpenSntFile = useCallback(async (explicitPath?: string) => {
    setAsyncStatus({ kind: 'info', message: 'Abrindo arquivo .snt…' });
    const res = await importProjectFromSnt(explicitPath);
    if (res.canceled) {
      setAsyncStatus(null);
      return;
    }
    if (!res.ok || !res.project) {
      setAsyncStatus({ kind: 'error', message: res.error || 'Erro ao abrir arquivo .snt' });
      showAlert('Erro ao abrir (.snt)', res.error || 'Não foi possível carregar o arquivo .snt.', 'error');
      return;
    }
    openProjectInStudio(res.project);
    setSavedProjectsList((prev) => {
      const exists = prev.some((p) => p.id === res.project!.id);
      return exists ? prev.map((p) => (p.id === res.project!.id ? res.project! : p)) : [res.project!, ...prev];
    });
    setAsyncStatus({ kind: 'success', message: `Projeto "${res.project.name}" aberto.` });
  }, [showAlert]);

  // ─── Keyboard shortcuts & Virtual Computer Piano (A-P keys, Z/X octave, Spacebar, Ctrl+Z, etc.) ──
  useEffect(() => {
    const isInstActive = Boolean(
      (selectedTrackId && isHarmonyMidiTrack(project.tracks.find((t) => t.id === selectedTrackId))) ||
      project.tracks.some((t) => t.isArmed && isHarmonyMidiTrack(t))
    );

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
      const keyLower = e.key.toLowerCase();

      // ── Teclado Virtual de Piano (QWERTY) para Faixas de Instrumentos ──
      // Se houver instrumento ativo, selecionado ou armado, toca notas MIDI com latência zero
      if (isInstActive && !ctrl && !e.altKey) {
        if (keyLower === 'z' && !e.shiftKey) {
          e.preventDefault();
          setComputerOctave((prev) => Math.max(1, prev - 1));
          return;
        }
        if (keyLower === 'x' && !e.shiftKey) {
          e.preventDefault();
          setComputerOctave((prev) => Math.min(7, prev + 1));
          return;
        }

        if (keyLower in COMPUTER_PIANO_KEYS && !e.shiftKey) {
          e.preventDefault();
          if (!e.repeat && !activeComputerNotesRef.current.has(keyLower)) {
            const noteOffset = COMPUTER_PIANO_KEYS[keyLower];
            const midiNote = (computerOctave + 1) * 12 + noteOffset;
            activeComputerNotesRef.current.set(keyLower, midiNote);
            handleMidiNoteOn(midiNote, 100, 'computer');
          }
          return;
        }
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (isPlaying || isRecordingRef.current) {
          handlePause();
        } else {
          handlePlay();
        }
      } else if (ctrl && keyLower === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (ctrl && keyLower === 'y') ||
        (ctrl && e.shiftKey && keyLower === 'z')
      ) {
        e.preventDefault();
        handleRedo();
      } else if (ctrl && keyLower === 's') {
        e.preventDefault();
        handleSaveProject();
      } else if ((!ctrl && keyLower === 'r' && !isInstActive) || (e.shiftKey && keyLower === 'r')) {
        // R (ou Shift+R) = Toggle Arm (Record) on selected track
        e.preventDefault();
        if (selectedTrackId) {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (track) handleUpdateTrack({ ...track, isArmed: !track.isArmed });
        }
      } else if ((!ctrl && keyLower === 'm' && !isInstActive) || (e.shiftKey && keyLower === 'm')) {
        // M (ou Shift+M) = Toggle Mute on selected track
        e.preventDefault();
        if (selectedTrackId) {
          const track = project.tracks.find((t) => t.id === selectedTrackId);
          if (track) handleUpdateTrack({ ...track, isMuted: !track.isMuted });
        }
      } else if ((!ctrl && keyLower === 's' && !isInstActive) || (e.shiftKey && keyLower === 's')) {
        // S (ou Shift+S) = Toggle Solo on selected track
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
      } else if (ctrl && keyLower === 'm') {
        // Ctrl+M = Toggle Mixer Panel
        e.preventDefault();
        setIsMixerOpen((prev) => !prev);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
      if (isInput) return;

      const keyLower = e.key.toLowerCase();
      const midiNote = activeComputerNotesRef.current.get(keyLower);
      if (midiNote !== undefined) {
        activeComputerNotesRef.current.delete(keyLower);
        handleMidiNoteOff(midiNote, 'computer');
      }
    };

    const handleWindowBlur = () => {
      if (activeComputerNotesRef.current.size > 0) {
        activeComputerNotesRef.current.forEach((midiNote) => {
          handleMidiNoteOff(midiNote, 'computer');
        });
        activeComputerNotesRef.current.clear();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [
    isPlaying,
    isRecording,
    selectedTrackId,
    project.tracks,
    computerOctave,
    handleUndo,
    handleRedo,
    handlePlay,
    handlePause,
    handleStop,
    handleSeek,
    handleSaveProject,
    handleUpdateTrack,
    handleMidiNoteOn,
    handleMidiNoteOff,
    cancelCountIn,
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

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let cancelled = false;
    (async () => {
      const launchSntPath = await companionService.getLaunchSntFile();
      if (!launchSntPath || cancelled) return;
      setAsyncStatus({ kind: 'info', message: 'Abrindo arquivo .snt…' });
      const res = await importProjectFromSnt(launchSntPath);
      if (cancelled) return;
      if (res.ok && res.project) {
        openProjectInStudio(res.project);
        setSavedProjectsList((prev) => {
          const exists = prev.some((p) => p.id === res.project!.id);
          return exists ? prev.map((p) => (p.id === res.project!.id ? res.project! : p)) : [res.project!, ...prev];
        });
        setAsyncStatus({ kind: 'success', message: `Projeto "${res.project.name}" aberto.` });
      } else {
        setAsyncStatus({ kind: 'error', message: res.error || 'Falha ao abrir arquivo .snt' });
        showAlert('Erro ao abrir (.snt)', res.error || 'Não foi possível abrir o arquivo .snt.', 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
    } catch { }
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
      const timingAdj = rec.timingAdjustments?.find((a) => a.trackId === track.id);
      const nextClips = timingAdj && timingAdj.offsetSeconds !== 0
        ? track.clips.map((c) => ({
            ...c,
            startTime: Math.max(0, Number((c.startTime + timingAdj.offsetSeconds).toFixed(4))),
          }))
        : track.clips;
      const sug = rec.trackSuggestions.find((s) => s.trackId === track.id);
      if (!sug) {
        return timingAdj ? { ...track, clips: nextClips } : track;
      }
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
        clips: nextClips,
        plugins: newPlugins,
      };
    });

    let nextMasterPlugins: TrackPlugins | undefined = project.masterPlugins;
    // Aplica plugins do Master Bus recomendados pela IA (Cola de Buss, Air EQ, True Peak Limiter)
    if (rec.masterSuggestions?.masterPluginSettings) {
      const ms = rec.masterSuggestions.masterPluginSettings;
      nextMasterPlugins = {
        ...masterTrack.plugins,
        eq: ms.eq ? { ...masterTrack.plugins.eq, ...ms.eq, enabled: true } : masterTrack.plugins.eq,
        compressor: ms.compressor ? { ...masterTrack.plugins.compressor, ...ms.compressor, enabled: true } : masterTrack.plugins.compressor,
        limiter: ms.limiter ? { ...masterTrack.plugins.limiter, ...ms.limiter, enabled: true } : masterTrack.plugins.limiter,
      };
      setMasterTrack((prev) => ({
        ...prev,
        plugins: nextMasterPlugins!,
      }));
    }

    const nextProject: ProjectData = {
      ...project,
      tracks: updatedTracks,
      ...(nextMasterPlugins ? { masterPlugins: nextMasterPlugins } : {}),
    };
    setProject(nextProject);
    setOpenProjectTabs((prev) => prev.map((t) => (t.id === nextProject.id ? nextProject : t)));
    updatedTracks.forEach((t) => audioEngine.updateTrackParams(t, updatedTracks));
    if (activePluginTrack) {
      if (activePluginTrack.id === 'master-bus' && nextMasterPlugins) {
        setActivePluginTrack({ ...masterTrack, plugins: nextMasterPlugins });
      } else {
        const refreshed = updatedTracks.find((t) => t.id === activePluginTrack.id);
        if (refreshed) setActivePluginTrack(refreshed);
      }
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
      saveDesktopUserProfile(u).catch(() => { });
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
      className={`fixed right-4 top-4 z-[1000] flex max-w-sm items-center gap-2 rounded-xl border px-3 py-2 text-xs shadow-lg backdrop-blur transition-all duration-200 ${asyncStatus.kind === 'success'
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          : asyncStatus.kind === 'warning'
            ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            : asyncStatus.kind === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
        }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${asyncStatus.kind === 'success'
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
              } catch { }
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
          onOpenSntFile={() => { void handleOpenSntFile(); }}
          onSaveAsSnt={() => { void handleSaveAsSnt(); }}
          recentProjects={(savedProjectsList.length > 0 ? savedProjectsList : getStoredLocalProjects())
            .slice()
            .sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''))
            .slice(0, 8)
            .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt }))}
          onOpenRecentProject={(projectId) => {
            const all = savedProjectsList.length > 0 ? savedProjectsList : getStoredLocalProjects();
            const found = all.find((p) => p.id === projectId);
            if (found) {
              activateProjectTab(found);
            }
          }}
          onOpenExport={() => setIsExportOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenProfile={() => navigateTo('profile')}
          onGoHome={handleGoHomeRequested}
          onAddTrack={() => handleAddTrack()}
          onAddBacksTrack={() => handleAddTrack({ name: 'Backing Vocals AI', type: 'backs', color: '#ec4899' })}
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
          onClearAllSolos={() => {
            const soloed = project.tracks.filter((t) => t.isSoloed);
            if (soloed.length > 0) {
              handleUpdateTracks(soloed.map((t) => ({ ...t, isSoloed: false })));
            }
          }}
          onArmSelectedTrack={() => {
            if (selectedTrack) handleUpdateTrack({ ...selectedTrack, isArmed: !selectedTrack.isArmed });
          }}
          onOpenFXSelectedTrack={() => {
            if (selectedTrack) setActivePluginTrack(selectedTrack);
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
          onToggleMetronome={handleToggleMetronome}
          isMetronomeActive={isMetronomeActive}
          onGoToStart={() => handleSeek(0)}
          autoCheckUpdates={autoCheckUpdates}
          onToggleAutoCheckUpdates={handleToggleAutoCheckUpdates}
          onOpenAIMaster={() => setIsAIMasterOpen(true)}
          onOpenMedusaRouter={() => setIsMedusaRouterOpen(true)}
          onOpenCompanionScanner={() => setIsCompanionScannerOpen(true)}
          onCreateGroup={() => window.dispatchEvent(new Event('sonority:create-track-group'))}
          onOpenImportVideo={() => window.dispatchEvent(new Event('sonority:open-video-import'))}
          onOpenVideoSync={() => window.dispatchEvent(new Event('sonority:open-video-monitor'))}
          midiDeviceCount={midiDevices.length}
          layoutMode={layoutMode}
          onChangeLayout={handleChangeLayoutMode}
          isMixerOpen={isMixerOpen}
          onToggleMixer={handleToggleMixerOpen}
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
            projectTabs={openProjectTabs.map((tab) => ({
              id: tab.id,
              name: tab.id === project.id ? project.name : tab.name,
              hasUnsavedChanges: tab.id === project.id
                ? hasUnsavedChanges
                : (savedFingerprintsMapRef.current[tab.id] !== undefined &&
                   getProjectFingerprint(tab) !== savedFingerprintsMapRef.current[tab.id]),
            }))}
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
            onOpenPianoRoll={(track, clip) => setPianoRollTarget({ trackId: track.id, clipId: clip.id })}
            midiOverdub={midiOverdub}
            onToggleMidiOverdub={() => setMidiOverdub((v) => !v)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenProfile={() => navigateTo('profile')}
            onGoHome={() => navigateTo('dashboard')}
            onOpenCompanionScanner={() => setIsCompanionScannerOpen(true)}
            layoutMode={layoutMode}
            onChangeLayout={handleChangeLayoutMode}
            layoutSettings={project.layoutSettings}
            onUpdateLayoutSettings={handleUpdateLayoutSettings}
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
            timeSignature={project.timeSignature || '4/4'}
            onChangeTimeSignature={(ts) => setProject((prev) => ({ ...prev, timeSignature: ts }))}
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
                      projectId={project.id}
                      layoutSettings={project.layoutSettings}
                      onUpdateLayoutSettings={handleUpdateLayoutSettings}
                      tracks={project.tracks}
                      masterVolume={masterVolume}
                      onUpdateMasterVolume={handleUpdateMasterVolume}
                      selectedTrackId={selectedTrackId}
                      onSelectTrack={handleSelectTrack}
                      onUpdateTrack={handleUpdateTrack}
                      onOpenPlugins={(track) => setActivePluginTrack(track)}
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
                      projectId={project.id}
                      layoutSettings={project.layoutSettings}
                      onUpdateLayoutSettings={handleUpdateLayoutSettings}
                      tracks={project.tracks}
                      masterVolume={masterVolume}
                      onUpdateMasterVolume={handleUpdateMasterVolume}
                      selectedTrackId={selectedTrackId}
                      onSelectTrack={handleSelectTrack}
                      onUpdateTrack={handleUpdateTrack}
                      onOpenPlugins={(track) => setActivePluginTrack(track)}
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
              projectId={project.id}
              layoutSettings={project.layoutSettings}
              onUpdateLayoutSettings={handleUpdateLayoutSettings}
              tracks={project.tracks}
              masterVolume={masterVolume}
              onUpdateMasterVolume={handleUpdateMasterVolume}
              selectedTrackId={selectedTrackId}
              onSelectTrack={handleSelectTrack}
              onUpdateTrack={handleUpdateTrack}
              onOpenPlugins={(track) => setActivePluginTrack(track)}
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
              allTracks={project.tracks}
              onUpdateTracks={handleUpdateTracks}
              onClose={() => setActivePluginTrack(null)}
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

          <MidiPianoRollModal
            isOpen={Boolean(pianoRollTarget)}
            track={pianoRollTarget ? (project.tracks.find((t) => t.id === pianoRollTarget.trackId) || null) : null}
            clip={pianoRollTarget ? (project.tracks.find((t) => t.id === pianoRollTarget.trackId)?.clips.find((c) => c.id === pianoRollTarget.clipId) || null) : null}
            bpm={project.bpm}
            onClose={() => setPianoRollTarget(null)}
            onSaveClipNotes={(trackId, clipId, notes) => {
              setProject((prev) => ({
                ...prev,
                tracks: prev.tracks.map((t) => {
                  if (t.id !== trackId) return t;
                  return {
                    ...t,
                    clips: t.clips.map((c) =>
                      c.id === clipId
                        ? { ...c, isMidi: true, midiNotes: notes, audioBuffer: undefined, audioUrl: undefined }
                        : c
                    ),
                  };
                }),
              }));
            }}
          />

          <ExportModal
            tracks={project.tracks}
            masterPlugins={masterTrack.plugins}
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
              audioEngine.clearCachedInputStream();
              if (s.outputDeviceId) {
                audioEngine.setOutputDevice(s.outputDeviceId).catch(() => { });
              }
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

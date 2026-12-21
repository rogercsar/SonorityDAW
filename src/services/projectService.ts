import { ProjectData, AudioTrack, AudioClip } from '../types/daw';
import { retryWithBackoff, getErrorMessage } from '../utils/retry';
import { supabase, isSupabaseConfigured, getSupabaseStatus } from './supabase';
import { audioEngine } from './audioEngine';
import { deleteDesktopProject, isDesktopMediaUrl, isTauriDesktop, loadDesktopDocuments, saveDesktopDocument } from './desktopStorage';
import { companionService } from './companionService';

import { storeLocalAudio, loadAudioFromStorage, isLocalAudioUrl, LOCAL_AUDIO_PREFIX } from './audioStorage';
export { storeLocalAudio, loadAudioFromStorage, isLocalAudioUrl };

const LOCAL_STORAGE_KEY = 'sonority_web_projects';

export function createEmptyProject(name = 'Novo Projeto'): ProjectData {
  const now = new Date().toISOString();
  return {
    id: `proj-${Date.now()}`,
    name,
    bpm: 120,
    timeSignature: '4/4',
    duration: 120,
    tracks: [],
    trackGroups: [],
    markers: [],
    projectMode: 'recording',
    createdAt: now,
    updatedAt: now,
  };
}


// ─── Audio Clip Demo Generation ──────────────────────────────────────────────

export function createDemoAudioClip(
  ctx: BaseAudioContext,
  trackType: 'drum' | 'bass' | 'lead' | 'pad'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 8;
  const buffer = ctx.createBuffer(2, sampleRate * duration, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  if (trackType === 'drum') {
    for (let t = 0; t < sampleRate * duration; t++) {
      const sec = t / sampleRate;
      const beat = (sec * 2) % 1;
      const kickEnv = Math.max(0, 1 - beat * 5);
      const kickFreq = 120 * Math.max(0.1, 1 - beat * 4);
      const kick = Math.sin(2 * Math.PI * kickFreq * beat) * kickEnv * 0.7;
      const hatBeat = (sec * 4) % 1;
      const hatEnv = Math.max(0, 1 - hatBeat * 8);
      const noise = (Math.random() * 2 - 1) * hatEnv * 0.15;
      const sample = kick + noise;
      left[t] = sample;
      right[t] = sample;
    }
  } else if (trackType === 'bass') {
    const notes = [110, 130.81, 146.83, 174.61];
    for (let t = 0; t < sampleRate * duration; t++) {
      const sec = t / sampleRate;
      const noteIdx = Math.floor(sec * 0.5) % notes.length;
      const noteFreq = notes[noteIdx];
      const env = Math.max(0, 1 - ((sec * 2) % 1) * 1.5);
      const val = (Math.sin(2 * Math.PI * noteFreq * sec) + 0.3 * Math.sin(4 * Math.PI * noteFreq * sec)) * env * 0.4;
      left[t] = val;
      right[t] = val;
    }
  } else if (trackType === 'lead') {
    const arp = [440, 523.25, 659.25, 783.99];
    for (let t = 0; t < sampleRate * duration; t++) {
      const sec = t / sampleRate;
      const arpIdx = Math.floor(sec * 4) % arp.length;
      const freq = arp[arpIdx];
      const env = Math.max(0, 1 - ((sec * 4) % 1) * 2);
      const val = Math.sin(2 * Math.PI * freq * sec) * env * 0.25;
      left[t] = val * 0.8;
      right[t] = val * 0.6;
    }
  } else {
    for (let t = 0; t < sampleRate * duration; t++) {
      const sec = t / sampleRate;
      const val = (
        Math.sin(2 * Math.PI * 220 * sec) * 0.1 +
        Math.sin(2 * Math.PI * 277.18 * sec) * 0.1 +
        Math.sin(2 * Math.PI * 329.63 * sec) * 0.1
      );
      left[t] = val;
      right[t] = val;
    }
  }

  return buffer;
}

// ─── Lazy-cached Demo Project ─────────────────────────────────────────────────
// AudioBuffers are heavy objects. Creating them on every useState() init causes
// serious memory pressure. Cache the project so it's generated at most once.
let _cachedDemoProject: ProjectData | null = null;

export function getDefaultDemoProject(): ProjectData {
  // Return lightweight struct without AudioBuffers on first call if OfflineAudioContext unavailable
  if (_cachedDemoProject) return _cachedDemoProject;

  try {
    const OfflineCtxClass = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!OfflineCtxClass) throw new Error('OfflineAudioContext not available');

    const ctx = new OfflineCtxClass(2, 44100 * 8, 44100);
    const drumBuffer = createDemoAudioClip(ctx, 'drum');
    const bassBuffer = createDemoAudioClip(ctx, 'bass');
    const leadBuffer = createDemoAudioClip(ctx, 'lead');
    const padBuffer = createDemoAudioClip(ctx, 'pad');

    const drumPeaks = audioEngine.extractPeaks(drumBuffer);
    const bassPeaks = audioEngine.extractPeaks(bassBuffer);
    const leadPeaks = audioEngine.extractPeaks(leadBuffer);
    const padPeaks = audioEngine.extractPeaks(padBuffer);

    _cachedDemoProject = {
      id: 'demo-project-01',
      name: 'Cybernetic Neon Pulse (Demo)',
      bpm: 120,
      timeSignature: '4/4',
      duration: 32,
      tracks: [
        {
          id: 'track-drums',
          name: 'Drums 808 Beat',
          color: '#f59e0b',
          volume: 0.85,
          pan: 0,
          isMuted: false,
          isSoloed: false,
          isArmed: false,
          clips: [
            { id: 'clip-1', trackId: 'track-drums', name: '808 Groove Beat', startTime: 0, duration: 8, offset: 0, audioBuffer: drumBuffer, peaks: drumPeaks },
            { id: 'clip-2', trackId: 'track-drums', name: '808 Groove Beat (Rep)', startTime: 8, duration: 8, offset: 0, audioBuffer: drumBuffer, peaks: drumPeaks },
          ],
          plugins: {
            eq: { enabled: true, lowGain: 3, lowFreq: 60, midGain: -2, midFreq: 500, midQ: 1, highGain: 2, highFreq: 9000 },
            compressor: { enabled: true, threshold: -16, ratio: 4, attack: 0.005, release: 0.15, knee: 10 },
            delayReverb: { enabled: false, delayTime: 0.2, feedback: 0.2, reverbDecay: 1.5, mix: 0.1 },
            delay: { enabled: false, delayMs: 250, feedback: 0.2, cutoff: 4000, mix: 0.1, syncToBpm: true },
            distortion: { enabled: false, drive: 20, tone: 3000, mode: 'soft' },
            flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.2, mix: 0.2 },
            limiter: { enabled: true, ceiling: -0.5, release: 0.05 },
          },
        },
        {
          id: 'track-1',
          name: 'Deep Bassline',
          color: '#10b981',
          volume: 0.9,
          pan: 0,
          isMuted: false,
          isSoloed: false,
          isArmed: false,
          clips: [
            { id: 'clip-3', trackId: 'track-1', name: 'Analog Sub Bass', startTime: 0, duration: 8, offset: 0, audioBuffer: bassBuffer, peaks: bassPeaks },
            { id: 'clip-4', trackId: 'track-1', name: 'Analog Sub Bass (Rep)', startTime: 8, duration: 8, offset: 0, audioBuffer: bassBuffer, peaks: bassPeaks },
          ],
          plugins: {
            eq: { enabled: true, lowGain: 2, lowFreq: 100, midGain: -1, midFreq: 600, midQ: 1.2, highGain: -4, highFreq: 5000 },
            compressor: { enabled: true, threshold: -20, ratio: 4, attack: 0.01, release: 0.2, knee: 10 },
            delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.1, reverbDecay: 1, mix: 0.05 },
            delay: { enabled: false, delayMs: 300, feedback: 0.2, cutoff: 3000, mix: 0.15, syncToBpm: false },
            distortion: { enabled: false, drive: 80, tone: 800, mode: 'soft' },
            flanger: { enabled: false, rate: 0.3, depth: 0.4, feedback: 0.2, mix: 0.3 },
            limiter: { enabled: false, ceiling: -1, release: 0.08 },
          },
        },
        {
          id: 'track-3',
          name: 'Lead Synth Arp',
          color: '#06b6d4',
          volume: 0.75,
          pan: 0.2,
          isMuted: false,
          isSoloed: false,
          isArmed: false,
          clips: [
            { id: 'clip-5', trackId: 'track-3', name: 'Arpeggiator Motif', startTime: 4, duration: 8, offset: 0, audioBuffer: leadBuffer, peaks: leadPeaks },
          ],
          plugins: {
            eq: { enabled: true, lowGain: -3, lowFreq: 250, midGain: 1.5, midFreq: 2400, midQ: 1.5, highGain: 2, highFreq: 10000 },
            compressor: { enabled: false, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.3, knee: 8 },
            delayReverb: { enabled: true, delayTime: 0.25, feedback: 0.2, reverbDecay: 1.5, mix: 0.15 },
            delay: { enabled: false, delayMs: 250, feedback: 0.2, cutoff: 5000, mix: 0.15, syncToBpm: true },
            distortion: { enabled: false, drive: 30, tone: 4000, mode: 'soft' },
            flanger: { enabled: false, rate: 1.0, depth: 0.6, feedback: 0.2, mix: 0.2 },
            limiter: { enabled: false, ceiling: -2, release: 0.1 },
          },
        },
        {
          id: 'track-4',
          name: 'Ambient Warm Pad',
          color: '#a78bfa',
          volume: 0.65,
          pan: -0.25,
          isMuted: false,
          isSoloed: false,
          isArmed: false,
          clips: [
            { id: 'clip-6', trackId: 'track-4', name: 'Harmonic Texture', startTime: 0, duration: 8, offset: 0, audioBuffer: padBuffer, peaks: padPeaks },
            { id: 'clip-7', trackId: 'track-4', name: 'Harmonic Texture (Rep)', startTime: 8, duration: 8, offset: 0, audioBuffer: padBuffer, peaks: padPeaks },
          ],
          plugins: {
            eq: { enabled: true, lowGain: -2, lowFreq: 200, midGain: 0.5, midFreq: 1200, midQ: 0.7, highGain: 1, highFreq: 8000 },
            compressor: { enabled: false, threshold: -24, ratio: 2, attack: 0.05, release: 0.5, knee: 12 },
            delayReverb: { enabled: true, delayTime: 0.35, feedback: 0.25, reverbDecay: 1.8, mix: 0.2 },
            delay: { enabled: false, delayMs: 350, feedback: 0.2, cutoff: 2000, mix: 0.2, syncToBpm: false },
            distortion: { enabled: false, drive: 20, tone: 2000, mode: 'soft' },
            flanger: { enabled: false, rate: 0.2, depth: 0.4, feedback: 0.2, mix: 0.2 },
            limiter: { enabled: false, ceiling: -3, release: 0.15 },
          },
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (e) {
    // Fallback: return empty-buffers project when OfflineAudioContext is unavailable
    _cachedDemoProject = {
      id: 'demo-project-01',
      name: 'Cybernetic Neon Pulse (Demo)',
      bpm: 120,
      timeSignature: '4/4',
      duration: 32,
      tracks: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  return _cachedDemoProject!;
}

// ─── Serialization helpers ────────────────────────────────────────────────────

/**
 * Strip AudioBuffer objects (non-serializable) before saving.
 * AudioUrl references remain so clips can be reloaded on next open.
 */
function serializeProject(project: ProjectData): ProjectData {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => ({
        ...c,
        audioBuffer: undefined,
      })),
      takes: t.takes?.map((take) => take.map((clip) => ({ ...clip, audioBuffer: undefined }))),
    })),
  };
}

/**
 * Retorna uma assinatura determinística do estado do projeto,
 * omitindo timestamps automáticos (updatedAt) e dados não serializáveis (audioBuffer),
 * para detecção precisa e instantânea de alterações não salvas (dirty state).
 */
export function getProjectFingerprint(project: ProjectData | null | undefined): string {
  if (!project) return '';
  try {
    const clean = {
      id: project.id,
      name: project.name,
      bpm: project.bpm,
      timeSignature: project.timeSignature,
      duration: project.duration,
      projectMode: project.projectMode,
      masterPlugins: project.masterPlugins,
      layoutSettings: project.layoutSettings,
      markers: (project.markers || []).map((m) => ({ id: m.id, name: m.name, time: m.time, color: m.color })),
      trackGroups: (project.trackGroups || []).map((g) => ({ id: g.id, name: g.name, color: g.color, collapsed: g.collapsed })),
      tracks: (project.tracks || []).map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        volume: t.volume,
        pan: t.pan,
        isMuted: t.isMuted,
        isSoloed: t.isSoloed,
        isArmed: t.isArmed,
        inputDeviceId: t.inputDeviceId,
        inputChannel: t.inputChannel,
        midiInputDeviceId: t.midiInputDeviceId,
        trackRole: t.trackRole,
        fxSends: t.fxSends,
        instrumentPlugin: t.instrumentPlugin,
        vstFxPlugin: t.vstFxPlugin,
        vstFxChain: t.vstFxChain,
        plugins: t.plugins,
        clips: (t.clips || []).map((c) => ({
          id: c.id,
          name: c.name,
          startTime: c.startTime,
          duration: c.duration,
          offset: c.offset,
          audioUrl: c.audioUrl,
          fadeIn: c.fadeIn,
          fadeOut: c.fadeOut,
          isMidi: c.isMidi,
          midiNotes: c.midiNotes,
        })),
        takes: (t.takes || []).map((take) =>
          take.map((c) => ({
            id: c.id,
            name: c.name,
            startTime: c.startTime,
            duration: c.duration,
            offset: c.offset,
            audioUrl: c.audioUrl,
          }))
        ),
      })),
      videoTrack: project.videoTrack
        ? {
            id: project.videoTrack.id,
            name: project.videoTrack.name,
            startTime: project.videoTrack.startTime,
            url: project.videoTrack.url,
          }
        : undefined,
      videoTracks: (project.videoTracks || []).map((v) => ({
        id: v.id,
        name: v.name,
        startTime: v.startTime,
        url: v.url,
      })),
    };
    return JSON.stringify(clean);
  } catch {
    return '';
  }
}

// ─── Local Storage ────────────────────────────────────────────────────────────

export function getStoredLocalProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const list: ProjectData[] = JSON.parse(raw);
    return (Array.isArray(list) ? list : []).map((p) => ({
      ...p,
      tracks: Array.isArray(p?.tracks) ? p.tracks : [],
    }));
  } catch {
    return [];
  }
}

async function loadLocalProjects(): Promise<ProjectData[]> {
  const browserProjects = getStoredLocalProjects();
  if (!isTauriDesktop()) return browserProjects;

  const desktopProjects = await loadDesktopDocuments<ProjectData>('project.json');
  const projectsById = new Map(desktopProjects.map((project) => [project.id, project]));

  for (const browserProject of browserProjects) {
    const desktopProject = projectsById.get(browserProject.id);
    if (!desktopProject) {
      projectsById.set(browserProject.id, browserProject);
      await saveDesktopDocument(browserProject.id, 'project.json', browserProject);
    } else if (Date.parse(browserProject.updatedAt || '') > Date.parse(desktopProject.updatedAt || '')) {
      projectsById.set(browserProject.id, browserProject);
      await saveDesktopDocument(browserProject.id, 'project.json', browserProject);
    }
  }

  const projects = [...projectsById.values()].sort(
    (a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '')
  );
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects));
  return projects;
}

function storeLocalProject(project: ProjectData): void {
  const serialized = serializeProject(project);
  const localProjects = getStoredLocalProjects();
  const existingIdx = localProjects.findIndex((p) => p.id === project.id);
  if (existingIdx >= 0) {
    localProjects[existingIdx] = serialized;
  } else {
    localProjects.unshift(serialized);
  }
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localProjects));
}

// ─── Supabase – User Profile ──────────────────────────────────────────────────

/** Upsert user profile (full_name) in `profiles` table */
export async function saveUserProfile(userId: string, fullName: string, avatarUrl?: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase.from('profiles').upsert(
      {
        id: userId,
        full_name: fullName,
        ...(avatarUrl !== undefined ? { avatar_url: avatarUrl } : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    // Also update auth user metadata so it shows everywhere
    await supabase.auth.updateUser({ data: { full_name: fullName } });
  } catch (err) {
    console.warn('[Supabase] saveUserProfile error:', err);
  }
}

/** Fetch user profile from `profiles` table */
export async function fetchUserProfile(userId: string): Promise<{ full_name?: string; avatar_url?: string } | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('full_name, avatar_url')
      .eq('id', userId)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

// Cache whether the Supabase 'projects' table has the 'project_data' JSONB column
let hasProjectDataColumn: boolean | null = null;

export function resetProjectSchemaCacheState(): void {
  hasProjectDataColumn = null;
}

function isMissingProjectDataColumnError(err: any): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  const details = (err.details || '').toLowerCase();
  return (
    msg.includes('project_data') ||
    details.includes('project_data') ||
    msg.includes('schema cache') ||
    err.code === 'PGRST204' ||
    err.code === '42703'
  );
}

// ─── Supabase – Projects ──────────────────────────────────────────────────────

/** Save projects to the native desktop folder or localStorage plus Supabase in the web app. */
export async function saveProject(project: ProjectData): Promise<{ success: boolean; error?: string; warning?: string; localOnly?: boolean }> {
  try {
    const isDesktop = isTauriDesktop();
    // Persist local audio for both the main lanes and alternate takes (skipping already-persisted clips).
    if (project.tracks && Array.isArray(project.tracks)) {
      for (const track of project.tracks) {
        const clips = [...(track.clips || []), ...(track.takes || []).flat()];
        for (const clip of clips) {
          if (isDesktop && clip.audioUrl && isDesktopMediaUrl(clip.audioUrl)) {
            continue;
          }
          if (!isDesktop && clip.audioUrl && !clip.audioUrl.startsWith('blob:')) {
            continue;
          }
          try {
            if (isDesktop && clip.audioUrl && !isDesktopMediaUrl(clip.audioUrl)) {
              const remoteAudio = await loadAudioFromStorage(clip.audioUrl);
              if (remoteAudio) clip.audioUrl = await storeLocalAudio(remoteAudio, project.id);
            } else if (clip.audioBuffer && (!clip.audioUrl || clip.audioUrl.startsWith('blob:'))) {
              const blob = audioEngine.audioBufferToWavBlob(clip.audioBuffer);
              clip.audioUrl = await storeLocalAudio(blob, project.id);
            }
          } catch (error) {
            console.warn(`[ProjectService] Erro ao persistir áudio do clip ${clip.name}:`, error);
          }
        }
      }
    }

    // No Desktop, salva diretamente em arquivo nativo (project.json) e atualiza cache local de forma segura
    if (isDesktop) {
      await saveDesktopDocument(project.id, 'project.json', serializeProject(project));
      try {
        storeLocalProject(project);
      } catch {}
      return { success: true, localOnly: true };
    }

    // 1. Always write local copy first (fast, offline-safe)
    storeLocalProject(project);

    // 2. Sync full project JSON to Supabase with retry + graceful local fallback
    const supabaseStatus = getSupabaseStatus();
    if (!supabaseStatus.configured) {
      return {
        success: true,
        localOnly: true,
        warning: `${supabaseStatus.reason ?? 'Supabase não configurado.'} O projeto foi salvo apenas localmente.`,
      };
    }

    try {
      const { data: { user } } = await retryWithBackoff(() => supabase.auth.getUser(), {
        retries: 2,
        initialDelayMs: 300,
        shouldRetry: (error) => {
          const message = getErrorMessage(error).toLowerCase();
          return !message.includes('auth') && !message.includes('not found');
        },
      });

      if (!user) {
        return {
          success: true,
          localOnly: true,
          warning: 'Usuário não autenticado; o projeto foi salvo apenas localmente.',
        };
      }

      const serialized = serializeProject(project);
      let savedToCloud = false;

      // Attempt full JSONB snapshot if column is supported or status is still unknown
      if (hasProjectDataColumn !== false) {
        const { error } = await retryWithBackoff(() => supabase.from('projects').upsert(
          {
            id: project.id,
            user_id: user.id,
            name: project.name,
            bpm: project.bpm,
            time_signature: project.timeSignature,
            duration_seconds: project.duration,
            project_mode: project.projectMode ?? 'recording',
            project_data: serialized as any,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        ), {
          retries: 2,
          initialDelayMs: 400,
          shouldRetry: (error) => {
            const message = getErrorMessage(error).toLowerCase();
            return !message.includes('permission denied') && !message.includes('schema cache');
          },
        });

        if (!error) {
          hasProjectDataColumn = true;
          savedToCloud = true;
        } else if (isMissingProjectDataColumnError(error)) {
          console.warn(
            '[Supabase] Coluna "project_data" ainda não existe na tabela "projects".\n' +
            'Salvando metadados básicos no Supabase e mantendo os canais e áudios salvos localmente.\n' +
            'Para habilitar o salvamento em nuvem completo, execute no SQL Editor do Supabase:\n' +
            'ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS project_data JSONB DEFAULT \'{}\'::jsonb;\n' +
            'NOTIFY pgrst, \'reload schema\';'
          );
          hasProjectDataColumn = false;
        } else {
          console.warn('[Supabase] saveProject cloud sync warning:', error.message);
          return {
            success: true,
            localOnly: true,
            warning: `Projeto salvo localmente. A sincronização com o Supabase falhou: ${error.message}`,
          };
        }
      }

      // Fallback: save standard metadata without project_data column so project is still tracked
      if (!savedToCloud && hasProjectDataColumn === false) {
        const { error: metaError } = await retryWithBackoff(() => supabase.from('projects').upsert(
          {
            id: project.id,
            user_id: user.id,
            name: project.name,
            bpm: project.bpm,
            time_signature: project.timeSignature,
            duration_seconds: project.duration,
            project_mode: project.projectMode ?? 'recording',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        ), {
          retries: 2,
          initialDelayMs: 400,
          shouldRetry: (error) => {
            const message = getErrorMessage(error).toLowerCase();
            return !message.includes('permission denied') && !message.includes('schema cache');
          },
        });

        if (metaError && !isMissingProjectDataColumnError(metaError)) {
          console.warn('[Supabase] saveProject metadata fallback warning:', metaError.message);
          return {
            success: true,
            localOnly: true,
            warning: `Projeto salvo localmente. A sincronização de metadados falhou: ${metaError.message}`,
          };
        }
      }

      return { success: true };
    } catch (e: any) {
      const message = getErrorMessage(e);
      console.warn('[Supabase] Falha ao sincronizar nuvem, mantido local:', message);
      return {
        success: true,
        localOnly: true,
        warning: `Projeto salvo localmente. A nuvem ficou indisponível: ${message}`,
      };
    }
  } catch (err: any) {
    return { success: false, error: getErrorMessage(err) };
  }
}

/**
 * Load all projects for the current user from Supabase.
 * Falls back to localStorage if Supabase is not configured or user not logged in.
 */
export async function loadUserProjects(): Promise<ProjectData[]> {
  const localProjects = await loadLocalProjects();
  if (!isSupabaseConfigured) {
    return localProjects;
  }

  try {
    const { data: { user } } = await retryWithBackoff(() => supabase.auth.getUser(), {
      retries: 2,
      initialDelayMs: 300,
      shouldRetry: (error) => {
        const message = getErrorMessage(error).toLowerCase();
        return !message.includes('auth') && !message.includes('not found');
      },
    });

    if (!user) {
      return localProjects;
    }

    // 1. Try querying with project_data if not known to be missing
    if (hasProjectDataColumn !== false) {
      const { data, error } = await retryWithBackoff(() => supabase
        .from('projects')
        .select('project_data, id, name, bpm, time_signature, duration_seconds, project_mode, created_at, updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false }), {
        retries: 2,
        initialDelayMs: 300,
        shouldRetry: (retryError) => {
          const message = getErrorMessage(retryError).toLowerCase();
          return !message.includes('permission denied') && !message.includes('schema cache');
        },
      });

      if (!error && data && data.length > 0) {
        hasProjectDataColumn = true;
        const remoteProjects: ProjectData[] = [];
        const localProjectsById = new Map(localProjects.map((project) => [project.id, project]));

        for (const row of data) {
          const p = (row.project_data && typeof row.project_data === 'object') ? row.project_data : {};
          const id = row.id || p.id;
          const name = (row.name || p.name || '').trim();
          const tracks = Array.isArray(p.tracks) ? p.tracks : [];

          if (!name && tracks.length === 0) {
            if (row.id) {
              void supabase.from('projects').delete().eq('id', row.id);
            }
            continue;
          }

          const remoteProject: ProjectData = {
            ...p,
            id: id || `proj-${Date.now()}`,
            name: name || 'Projeto Sem Título',
            bpm: Number(p.bpm || row.bpm) || 120,
            timeSignature: p.timeSignature || row.time_signature || '4/4',
            duration: Number(p.duration || row.duration_seconds) || 180,
            projectMode: p.projectMode || row.project_mode || 'recording',
            tracks,
            createdAt: p.createdAt || row.created_at || new Date().toISOString(),
            updatedAt: p.updatedAt || row.updated_at || new Date().toISOString(),
          };
          const localProject = localProjectsById.get(remoteProject.id);
          const localTime = localProject ? Date.parse(localProject.updatedAt || '') : 0;
          const remoteTime = Date.parse(remoteProject.updatedAt || '');
          const preferLocal = Boolean(
            localProject &&
            (localTime >= remoteTime || (remoteProject.tracks.length === 0 && localProject.tracks.length > 0))
          );
          remoteProjects.push(preferLocal ? localProject! : remoteProject);
        }

        const remoteIds = new Set(remoteProjects.map((project) => project.id));
        const mergedProjects = [
          ...remoteProjects,
          ...localProjects.filter((project) => !remoteIds.has(project.id)),
        ].sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''));
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(mergedProjects));
        return mergedProjects;
      } else if (isMissingProjectDataColumnError(error)) {
        hasProjectDataColumn = false;
      }
    }

    if (hasProjectDataColumn === false) {
      const { data, error } = await retryWithBackoff(() => supabase
        .from('projects')
        .select('id, name, bpm, time_signature, duration_seconds, project_mode, created_at, updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false }), {
        retries: 2,
        initialDelayMs: 300,
        shouldRetry: (retryError) => {
          const message = getErrorMessage(retryError).toLowerCase();
          return !message.includes('permission denied') && !message.includes('schema cache');
        },
      });

      if (!error && data && data.length > 0) {
        const localMap = new Map(localProjects.map((p) => [p.id, p]));

        const merged: ProjectData[] = [];
        for (const row of data) {
          const name = (row.name || '').trim();
          if (!name && !localMap.has(row.id)) {
            if (row.id) {
              void supabase.from('projects').delete().eq('id', row.id);
            }
            continue;
          }

          const local = localMap.get(row.id);
          if (local) {
            const localTime = Date.parse(local.updatedAt || '');
            const remoteTime = Date.parse(row.updated_at || '');
            if (localTime >= remoteTime) {
              merged.push(local);
            } else {
              merged.push({
                ...local,
                name: name || local.name,
                bpm: row.bpm || local.bpm,
                timeSignature: row.time_signature || local.timeSignature,
                duration: Number(row.duration_seconds) || local.duration,
                projectMode: row.project_mode || local.projectMode,
                createdAt: row.created_at || local.createdAt,
                updatedAt: row.updated_at || local.updatedAt,
              });
            }
          } else {
            merged.push({
              id: row.id,
              name: name || 'Projeto Sem Título',
              bpm: Number(row.bpm) || 120,
              timeSignature: row.time_signature || '4/4',
              duration: Number(row.duration_seconds) || 180,
              projectMode: row.project_mode || 'recording',
              tracks: [],
              createdAt: row.created_at || new Date().toISOString(),
              updatedAt: row.updated_at || new Date().toISOString(),
            });
          }
        }

        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        return merged;
      }
    }
  } catch (error) {
    console.warn('[Supabase] loadUserProjects fallback para local:', error);
  }

  return localProjects;
}

/** Delete project from localStorage and Supabase */
export async function deleteProject(id?: string): Promise<boolean> {
  try {
    const target = String(id || '').trim();

    // Remove do localStorage por ID, por nome ou qualquer item fantasma corrompido
    const localProjects = getStoredLocalProjects().filter((p) => {
      const pId = p.id ? String(p.id).trim() : '';
      const pName = p.name ? String(p.name).trim() : '';
      if (!pId && !pName) return false; // limpa registros vazios
      if (target) {
        if (pId && pId === target) return false;
        if (pName && pName === target) return false;
      }
      return true;
    });
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localProjects));

    if (isTauriDesktop() && target) {
      try {
        await deleteDesktopProject(target);
      } catch (error) {
        console.warn('[DesktopStorage] Erro ao remover pasta do projeto:', error);
      }
    }

    if (isSupabaseConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          if (target && target !== 'corrupted' && target !== 'empty') {
            await supabase.from('projects').delete().eq('id', target);
            await supabase.from('projects').delete().eq('user_id', user.id).eq('name', target);
          }
          // Remove do banco quaisquer linhas sem nome ou com dados vazios
          await supabase.from('projects').delete().eq('user_id', user.id).or('name.is.null,name.eq.');
        }
      } catch (e) {
        console.warn('[Supabase] Erro ao deletar projeto remoto:', e);
      }
    }
    return true;
  } catch (err) {
    console.warn('[deleteProject] Erro ao deletar:', err);
    return false;
  }
}

/** Store project audio locally in desktop builds and use the existing web upload elsewhere. */
export async function storeProjectAudio(file: Blob, fileName: string, projectId: string): Promise<string | null> {
  if (isTauriDesktop()) {
    try {
      const extension = fileName.split('.').pop() || 'wav';
      return await storeLocalAudio(file, projectId, extension);
    } catch (error) {
      console.warn('[Audio] Falha ao salvar áudio no desktop:', error);
      return null;
    }
  }
  return uploadAudioToStorage(file, fileName);
}

/** Upload audio file to Supabase Storage (user-namespaced path for RLS) */
export async function uploadAudioToStorage(file: Blob, fileName: string): Promise<string | null> {
  if (isSupabaseConfigured) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const userPrefix = user ? user.id : 'anonymous';
      const storagePath = `${userPrefix}/${Date.now()}_${fileName}`;

      const { data, error } = await supabase.storage
        .from('project-audio')
        .upload(storagePath, file, {
          contentType: file.type || 'audio/wav',
          cacheControl: '31536000',
          upsert: true,
        });

      if (error) {
        console.error('[Supabase] Storage upload error:', error);
      } else if (data) {
        const { data: publicUrlData } = supabase.storage
          .from('project-audio')
          .getPublicUrl(data.path);
        return publicUrlData.publicUrl;
      }
    } catch (e) {
      console.warn('[Supabase] Storage upload fallback:', e);
    }
  }

  try {
    return await storeLocalAudio(file);
  } catch (e) {
    console.warn('[Audio] Falha ao salvar áudio localmente:', e);
    return URL.createObjectURL(file);
  }
}

interface SntEmbeddedAudioEntry {
  mimeType: string;
  dataBase64: string;
}

interface SntProjectPackage {
  format: 'sonority-snt';
  version: number;
  exportedAt: string;
  project: ProjectData;
  embeddedAudio?: Record<string, SntEmbeddedAudioEntry>;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Falha ao ler Blob'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(dataBase64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(dataBase64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/** Exporta o projeto atual (metadados, estados de VST e áudios) para um arquivo portátil .snt */
export async function exportProjectToSnt(
  project: ProjectData
): Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }> {
  try {
    const serialized = serializeProject(project);
    const embeddedAudio: Record<string, SntEmbeddedAudioEntry> = {};

    const uniqueAudioUrls = new Set<string>();
    for (const track of serialized.tracks || []) {
      for (const clip of track.clips || []) {
        if (clip.audioUrl && typeof clip.audioUrl === 'string') {
          uniqueAudioUrls.add(clip.audioUrl);
        }
      }
    }

    for (const audioUrl of uniqueAudioUrls) {
      try {
        const blob = await loadAudioFromStorage(audioUrl);
        if (blob && blob.size > 0) {
          const dataBase64 = await blobToBase64(blob);
          embeddedAudio[audioUrl] = {
            mimeType: blob.type || 'audio/wav',
            dataBase64,
          };
        }
      } catch (err) {
        console.warn('[SNT] Falha ao embutir áudio:', audioUrl, err);
      }
    }

    const pkg: SntProjectPackage = {
      format: 'sonority-snt',
      version: 1,
      exportedAt: new Date().toISOString(),
      project: serialized,
      embeddedAudio,
    };

    const jsonData = JSON.stringify(pkg);
    const safeName = (serialized.name || 'Projeto_Sonority').replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Projeto_Sonority';

    if (isTauriDesktop()) {
      const { save } = await import('@tauri-apps/api/dialog');
      const selected = await save({
        title: 'Salvar Projeto Sonority (.snt)',
        defaultPath: `${safeName}.snt`,
        filters: [{ name: 'Projeto Sonority DAW', extensions: ['snt'] }],
      });
      if (!selected) {
        return { ok: false, canceled: true };
      }
      const targetPath = selected.toLowerCase().endsWith('.snt') ? selected : `${selected}.snt`;
      await companionService.saveSntFile(targetPath, jsonData);
      return { ok: true, filePath: targetPath };
    }

    const blob = new Blob([jsonData], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.snt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, filePath: `${safeName}.snt` };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) };
  }
}

/** Importa um projeto a partir de um arquivo .snt (ou caminho passado na inicialização) */
export async function importProjectFromSnt(
  explicitFilePath?: string
): Promise<{ ok: boolean; project?: ProjectData; filePath?: string; canceled?: boolean; error?: string }> {
  try {
    let rawJson = '';
    let resolvedPath = explicitFilePath;

    if (isTauriDesktop()) {
      if (!resolvedPath) {
        const { open } = await import('@tauri-apps/api/dialog');
        const selected = await open({
          title: 'Abrir Projeto Sonority (.snt)',
          multiple: false,
          filters: [{ name: 'Projeto Sonority DAW', extensions: ['snt'] }],
        });
        if (!selected || Array.isArray(selected)) {
          return { ok: false, canceled: true };
        }
        resolvedPath = selected;
      }
      rawJson = await companionService.loadSntFile(resolvedPath);
    } else {
      const picked = await new Promise<{ name: string; text: string } | null>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.snt,application/json';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          resolve({ name: file.name, text: await file.text() });
        };
        input.oncancel = () => resolve(null);
        input.click();
      });
      if (!picked) {
        return { ok: false, canceled: true };
      }
      resolvedPath = picked.name;
      rawJson = picked.text;
    }

    const parsed = JSON.parse(rawJson) as Partial<SntProjectPackage> | ProjectData;
    const isEnvelope =
      parsed &&
      typeof parsed === 'object' &&
      'project' in parsed &&
      (parsed as SntProjectPackage).project;

    const rawProject = isEnvelope
      ? (parsed as SntProjectPackage).project
      : (parsed as ProjectData);

    if (!rawProject || !Array.isArray(rawProject.tracks)) {
      return { ok: false, error: 'Arquivo .snt inválido ou corrompido.' };
    }

    const embeddedAudio = isEnvelope ? (parsed as SntProjectPackage).embeddedAudio || {} : {};
    const projectId = rawProject.id || `proj-${Date.now()}`;
    const remappedUrls = new Map<string, string>();

    for (const [oldUrl, entry] of Object.entries(embeddedAudio)) {
      if (!entry?.dataBase64) continue;
      try {
        const blob = base64ToBlob(entry.dataBase64, entry.mimeType || 'audio/wav');
        const ext = (entry.mimeType || '').includes('ogg')
          ? 'ogg'
          : (entry.mimeType || '').includes('mpeg')
            ? 'mp3'
            : 'wav';
        const storedUrl = await storeLocalAudio(blob, projectId, ext);
        if (storedUrl) {
          remappedUrls.set(oldUrl, storedUrl);
        }
      } catch (err) {
        console.warn('[SNT] Falha ao restaurar áudio embutido:', oldUrl, err);
      }
    }

    const restoredTracks: AudioTrack[] = rawProject.tracks.map((track) => ({
      ...track,
      clips: (track.clips || []).map((clip) => ({
        ...clip,
        audioUrl: clip.audioUrl && remappedUrls.has(clip.audioUrl)
          ? remappedUrls.get(clip.audioUrl)!
          : clip.audioUrl,
      })),
    }));

    const restoredProject: ProjectData = {
      ...rawProject,
      id: projectId,
      name: rawProject.name || 'Projeto Importado',
      tracks: restoredTracks,
      updatedAt: new Date().toISOString(),
    };

    await storeLocalProject(restoredProject);
    return { ok: true, project: restoredProject, filePath: resolvedPath };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) };
  }
}

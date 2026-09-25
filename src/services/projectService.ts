import { ProjectData, AudioTrack, AudioClip } from '../types/daw';
import { supabase, isSupabaseConfigured } from './supabase';
import { audioEngine } from './audioEngine';

const LOCAL_STORAGE_KEY = 'sonority_web_projects';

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

export function getDefaultDemoProject(): ProjectData {
  const OfflineCtxClass = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new OfflineCtxClass(2, 44100 * 8, 44100);

  const drumBuffer = createDemoAudioClip(ctx, 'drum');
  const bassBuffer = createDemoAudioClip(ctx, 'bass');
  const leadBuffer = createDemoAudioClip(ctx, 'lead');
  const padBuffer = createDemoAudioClip(ctx, 'pad');

  const drumPeaks = audioEngine.extractPeaks(drumBuffer);
  const bassPeaks = audioEngine.extractPeaks(bassBuffer);
  const leadPeaks = audioEngine.extractPeaks(leadBuffer);
  const padPeaks = audioEngine.extractPeaks(padBuffer);

  return {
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
        instrument: 'drums',
        viPresetId: 'kick-808',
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
        instrument: 'bass',
        viPresetId: 'sub-bass',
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
        instrument: 'synth',
        viPresetId: 'moog-lead',
        clips: [
          { id: 'clip-5', trackId: 'track-3', name: 'Arpeggiator Motif', startTime: 4, duration: 8, offset: 0, audioBuffer: leadBuffer, peaks: leadPeaks },
        ],
        plugins: {
          eq: { enabled: true, lowGain: -3, lowFreq: 250, midGain: 1.5, midFreq: 2400, midQ: 1.5, highGain: 2, highFreq: 10000 },
          compressor: { enabled: false, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.3, knee: 8 },
          delayReverb: { enabled: true, delayTime: 0.35, feedback: 0.45, reverbDecay: 2.5, mix: 0.3 },
          delay: { enabled: true, delayMs: 350, feedback: 0.45, cutoff: 5000, mix: 0.3, syncToBpm: true },
          distortion: { enabled: false, drive: 30, tone: 4000, mode: 'soft' },
          flanger: { enabled: false, rate: 1.0, depth: 0.6, feedback: 0.4, mix: 0.35 },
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
        instrument: 'pad',
        viPresetId: 'warm-pad',
        clips: [
          { id: 'clip-6', trackId: 'track-4', name: 'Harmonic Texture', startTime: 0, duration: 8, offset: 0, audioBuffer: padBuffer, peaks: padPeaks },
          { id: 'clip-7', trackId: 'track-4', name: 'Harmonic Texture (Rep)', startTime: 8, duration: 8, offset: 0, audioBuffer: padBuffer, peaks: padPeaks },
        ],
        plugins: {
          eq: { enabled: true, lowGain: -2, lowFreq: 200, midGain: 0.5, midFreq: 1200, midQ: 0.7, highGain: 1, highFreq: 8000 },
          compressor: { enabled: false, threshold: -24, ratio: 2, attack: 0.05, release: 0.5, knee: 12 },
          delayReverb: { enabled: true, delayTime: 0.5, feedback: 0.5, reverbDecay: 3, mix: 0.4 },
          delay: { enabled: false, delayMs: 500, feedback: 0.5, cutoff: 2000, mix: 0.4, syncToBpm: false },
          distortion: { enabled: false, drive: 20, tone: 2000, mode: 'soft' },
          flanger: { enabled: true, rate: 0.2, depth: 0.7, feedback: 0.5, mix: 0.5 },
          limiter: { enabled: false, ceiling: -3, release: 0.15 },
        },
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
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
    })),
  };
}

// ─── Local Storage ────────────────────────────────────────────────────────────

export function getStoredLocalProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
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

// ─── Supabase – Projects ──────────────────────────────────────────────────────

/** Save project to both localStorage (immediate) and Supabase JSONB (remote) */
export async function saveProject(project: ProjectData): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Always write local copy first (fast, offline-safe)
    storeLocalProject(project);

    // 2. Sync full project JSON to Supabase
    if (isSupabaseConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const serialized = serializeProject(project);
          const { error } = await supabase.from('projects').upsert(
            {
              id: project.id,
              user_id: user.id,
              name: project.name,
              bpm: project.bpm,
              time_signature: project.timeSignature,
              duration_seconds: project.duration,
              project_mode: project.projectMode ?? null,
              project_data: serialized as any,  // full JSONB snapshot
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' }
          );
          if (error) {
            console.warn('[Supabase] saveProject cloud sync warning:', error.message);
            return { success: true, error: `Local salvo. Nuvem: ${error.message}` };
          }
        }
      } catch (e: any) {
        console.warn('[Supabase] Falha ao sincronizar nuvem, mantido local:', e?.message || e);
      }
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Load all projects for the current user from Supabase.
 * Falls back to localStorage if Supabase is not configured or user not logged in.
 */
export async function loadUserProjects(): Promise<ProjectData[]> {
  if (isSupabaseConfigured) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data, error } = await supabase
          .from('projects')
          .select('project_data, id, name, updated_at')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const remoteProjects = data
            .map((row: any) => row.project_data as ProjectData)
            .filter(Boolean);

          if (remoteProjects.length > 0) {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(remoteProjects));
            return remoteProjects;
          }
        }
      }
    } catch (err) {
      console.warn('[Supabase] loadUserProjects fallback para local:', err);
    }
  }

  // Fallback to localStorage
  return getStoredLocalProjects();
}

/** Delete project from localStorage and Supabase */
export async function deleteProject(id: string): Promise<boolean> {
  try {
    const localProjects = getStoredLocalProjects().filter((p) => p.id !== id);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localProjects));

    if (isSupabaseConfigured) {
      await supabase.from('projects').delete().eq('id', id);
    }
    return true;
  } catch {
    return false;
  }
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

  // Fallback: local object URL
  return URL.createObjectURL(file);
}

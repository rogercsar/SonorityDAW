import { ProjectData, AudioTrack, AudioClip } from '../types/daw';
import { supabase, isSupabaseConfigured } from './supabase';
import { audioEngine } from './audioEngine';

const LOCAL_STORAGE_KEY = 'sonority_web_projects';

// Helper to generate a demo drum/synth sound buffer via Web Audio API
export function createDemoAudioClip(
  ctx: BaseAudioContext,
  trackType: 'drum' | 'bass' | 'lead' | 'pad'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 8; // 8 seconds loop
  const buffer = ctx.createBuffer(2, sampleRate * duration, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  if (trackType === 'drum') {
    // 4 on the floor kick + hihat
    for (let t = 0; t < sampleRate * duration; t++) {
      const sec = t / sampleRate;
      const beat = (sec * 2) % 1; // 120 bpm = 2 beats per sec
      // Kick drum simulation
      const kickEnv = Math.max(0, 1 - beat * 5);
      const kickFreq = 120 * Math.max(0.1, 1 - beat * 4);
      const kick = Math.sin(2 * Math.PI * kickFreq * beat) * kickEnv * 0.7;

      // Hi-hat simulation on off-beats
      const hatBeat = (sec * 4) % 1;
      const hatEnv = Math.max(0, 1 - hatBeat * 8);
      const noise = (Math.random() * 2 - 1) * hatEnv * 0.15;

      const sample = kick + noise;
      left[t] = sample;
      right[t] = sample;
    }
  } else if (trackType === 'bass') {
    // Simple groovy bassline (A - C - D - F)
    const notes = [110, 130.81, 146.83, 174.61]; // A2, C3, D3, F3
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
    // Melodic synth arpeggio
    const arp = [440, 523.25, 659.25, 783.99]; // Am7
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
    // Lush ambient pad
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
        color: '#f59e0b', // Âmbar Profissional
        volume: 0.85,
        pan: 0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-1',
            trackId: 'track-drums',
            name: '808 Groove Beat',
            startTime: 0,
            duration: 8,
            offset: 0,
            audioBuffer: drumBuffer,
            peaks: drumPeaks
          },
          {
            id: 'clip-2',
            trackId: 'track-drums',
            name: '808 Groove Beat (Rep)',
            startTime: 8,
            duration: 8,
            offset: 0,
            audioBuffer: drumBuffer,
            peaks: drumPeaks
          }
        ],
        plugins: {
          eq: { enabled: true, lowGain: 3, lowFreq: 60, midGain: -2, midFreq: 500, midQ: 1, highGain: 2, highFreq: 9000 },
          compressor: { enabled: true, threshold: -16, ratio: 4, attack: 0.005, release: 0.15, knee: 10 },
          delayReverb: { enabled: false, delayTime: 0.2, feedback: 0.2, reverbDecay: 1.5, mix: 0.1 },
          delay: { enabled: false, delayMs: 250, feedback: 0.2, cutoff: 4000, mix: 0.1, syncToBpm: true },
          distortion: { enabled: false, drive: 20, tone: 3000, mode: 'soft' },
          flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.2, mix: 0.2 },
          limiter: { enabled: true, ceiling: -0.5, release: 0.05 }
        }
      },
      {
        id: 'track-1',
        name: 'Deep Bassline',
        color: '#10b981', // Verde Esmeralda
        volume: 0.9,
        pan: 0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-3',
            trackId: 'track-2',
            name: 'Analog Sub Bass',
            startTime: 0,
            duration: 8,
            offset: 0,
            audioBuffer: bassBuffer,
            peaks: bassPeaks
          },
          {
            id: 'clip-4',
            trackId: 'track-2',
            name: 'Analog Sub Bass (Rep)',
            startTime: 8,
            duration: 8,
            offset: 0,
            audioBuffer: bassBuffer,
            peaks: bassPeaks
          }
        ],
        plugins: {
          eq: { enabled: true, lowGain: 2, lowFreq: 100, midGain: -1, midFreq: 600, midQ: 1.2, highGain: -4, highFreq: 5000 },
          compressor: { enabled: true, threshold: -20, ratio: 4, attack: 0.01, release: 0.2, knee: 10 },
          delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.1, reverbDecay: 1, mix: 0.05 },
          delay: { enabled: false, delayMs: 300, feedback: 0.2, cutoff: 3000, mix: 0.15, syncToBpm: false },
          distortion: { enabled: false, drive: 80, tone: 800, mode: 'soft' },
          flanger: { enabled: false, rate: 0.3, depth: 0.4, feedback: 0.2, mix: 0.3 },
          limiter: { enabled: false, ceiling: -1, release: 0.08 }
        }
      },
      {
        id: 'track-3',
        name: 'Lead Synth Arp',
        color: '#06b6d4', // Cyan
        volume: 0.75,
        pan: 0.2,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-5',
            trackId: 'track-3',
            name: 'Arpeggiator Motif',
            startTime: 4,
            duration: 8,
            offset: 0,
            audioBuffer: leadBuffer,
            peaks: leadPeaks
          }
        ],
        plugins: {
          eq: { enabled: true, lowGain: -3, lowFreq: 250, midGain: 1.5, midFreq: 2400, midQ: 1.5, highGain: 2, highFreq: 10000 },
          compressor: { enabled: false, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.3, knee: 8 },
          delayReverb: { enabled: true, delayTime: 0.35, feedback: 0.45, reverbDecay: 2.5, mix: 0.3 },
          delay: { enabled: true, delayMs: 350, feedback: 0.45, cutoff: 5000, mix: 0.3, syncToBpm: true },
          distortion: { enabled: false, drive: 30, tone: 4000, mode: 'soft' },
          flanger: { enabled: false, rate: 1.0, depth: 0.6, feedback: 0.4, mix: 0.35 },
          limiter: { enabled: false, ceiling: -2, release: 0.1 }
        }
      },
      {
        id: 'track-4',
        name: 'Ambient Warm Pad',
        color: '#10b981', // Emerald
        volume: 0.65,
        pan: -0.25,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-6',
            trackId: 'track-4',
            name: 'Harmonic Texture',
            startTime: 0,
            duration: 8,
            offset: 0,
            audioBuffer: padBuffer,
            peaks: padPeaks
          },
          {
            id: 'clip-7',
            trackId: 'track-4',
            name: 'Harmonic Texture (Rep)',
            startTime: 8,
            duration: 8,
            offset: 0,
            audioBuffer: padBuffer,
            peaks: padPeaks
          }
        ],
        plugins: {
          eq: { enabled: true, lowGain: -2, lowFreq: 200, midGain: 0.5, midFreq: 1200, midQ: 0.7, highGain: 1, highFreq: 8000 },
          compressor: { enabled: false, threshold: -24, ratio: 2, attack: 0.05, release: 0.5, knee: 12 },
          delayReverb: { enabled: true, delayTime: 0.5, feedback: 0.5, reverbDecay: 3, mix: 0.4 },
          delay: { enabled: false, delayMs: 500, feedback: 0.5, cutoff: 2000, mix: 0.4, syncToBpm: false },
          distortion: { enabled: false, drive: 20, tone: 2000, mode: 'soft' },
          flanger: { enabled: true, rate: 0.2, depth: 0.7, feedback: 0.5, mix: 0.5 },
          limiter: { enabled: false, ceiling: -3, release: 0.15 }
        }
      }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export async function saveProject(project: ProjectData): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Always save a copy to LocalStorage for immediate persistence & safety
    const localProjects = getStoredLocalProjects();
    const existingIdx = localProjects.findIndex(p => p.id === project.id);
    const serializedProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      // Remove AudioBuffers before serialization to avoid circular/unsupported JSON
      tracks: project.tracks.map(t => ({
        ...t,
        clips: t.clips.map(c => ({
          ...c,
          audioBuffer: undefined
        }))
      }))
    };

    if (existingIdx >= 0) {
      localProjects[existingIdx] = serializedProject;
    } else {
      localProjects.unshift(serializedProject);
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localProjects));

    // 2. If Supabase is connected, sync to remote database
    if (isSupabaseConfigured) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('projects').upsert({
          id: project.id,
          user_id: user.id,
          name: project.name,
          bpm: project.bpm,
          duration_seconds: project.duration,
          updated_at: new Date().toISOString()
        });
      }
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export function getStoredLocalProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function deleteProject(id: string): Promise<boolean> {
  try {
    const localProjects = getStoredLocalProjects().filter(p => p.id !== id);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localProjects));

    if (isSupabaseConfigured) {
      await supabase.from('projects').delete().eq('id', id);
    }
    return true;
  } catch {
    return false;
  }
}

export async function uploadAudioToStorage(file: Blob, fileName: string): Promise<string | null> {
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.storage
        .from('project-audio')
        .upload(`uploads/${Date.now()}_${fileName}`, file, {
          contentType: file.type || 'audio/wav',
          cacheControl: '31536000', // 1 ano de cache HTTP/CDN para evitar consumo de egress
          upsert: true
        });

      if (error) {
        console.error('Supabase storage upload error:', error);
      } else if (data) {
        const { data: publicUrlData } = supabase.storage
          .from('project-audio')
          .getPublicUrl(data.path);
        return publicUrlData.publicUrl;
      }
    } catch (e) {
      console.warn('Storage upload fallback:', e);
    }
  }

  // Fallback: create object URL
  return URL.createObjectURL(file);
}

import { 
  VSProject, 
  VSTrackItem, 
  VSSubTrack, 
  VSSubTrackType, 
  ProjectData, 
  AudioTrack, 
  AudioClip 
} from '../types/daw';
import { audioEngine } from './audioEngine';
import { saveProject, deleteProject, loadUserProjects, loadAudioFromStorage, storeLocalAudio } from './projectService';
import { isDesktopMediaUrl, isTauriDesktop, loadDesktopDocuments, saveDesktopDocument } from './desktopStorage';

const VS_STORAGE_KEY = 'sonority_vs_projects';

// Cache em memória RAM para manter AudioBuffers acessíveis durante a sessão
const vsBufferMemoryCache = new Map<string, AudioBuffer>();

export function setVSBufferCache(id: string, buffer: AudioBuffer): void {
  vsBufferMemoryCache.set(id, buffer);
}

export function getVSBufferCache(id: string): AudioBuffer | undefined {
  return vsBufferMemoryCache.get(id);
}

export function clearVSBufferCache(): void {
  vsBufferMemoryCache.clear();
}

export const STEM_TYPE_CONFIG: Record<
  VSSubTrackType, 
  { label: string; color: string; defaultPan: number }
> = {
  click: { label: 'Click / Metrônomo', color: '#ef4444', defaultPan: -1.0 }, // Hard Left para retorno in-ear
  guide: { label: 'Guia / Voice Cues', color: '#f59e0b', defaultPan: -1.0 }, // Hard Left para retorno in-ear
  drums: { label: 'Bateria / Percussão', color: '#3b82f6', defaultPan: 0.0 },
  bass: { label: 'Baixo / Synth Bass', color: '#8b5cf6', defaultPan: 0.0 },
  keys: { label: 'Teclados / Pads / Synths', color: '#10b981', defaultPan: 0.0 },
  guitar: { label: 'Guitarras / Violões', color: '#ec4899', defaultPan: 0.0 },
  vocals: { label: 'Vozes / Backing Vocals', color: '#06b6d4', defaultPan: 0.0 },
  other: { label: 'Pista / Efeitos / Outros', color: '#a855f7', defaultPan: 0.0 },
};

export function detectStemType(fileName: string): VSSubTrackType {
  const lower = fileName.toLowerCase();
  if (lower.includes('click') || lower.includes('metro') || lower.includes('metronomo')) return 'click';
  if (lower.includes('guia') || lower.includes('guide') || lower.includes('cue') || lower.includes('voz') || lower.includes('contagem')) return 'guide';
  if (lower.includes('drum') || lower.includes('bat') || lower.includes('perc') || lower.includes('snare') || lower.includes('kick') || lower.includes('hihat')) return 'drums';
  if (lower.includes('bass') || lower.includes('bx') || lower.includes('baixo')) return 'bass';
  if (lower.includes('key') || lower.includes('pad') || lower.includes('piano') || lower.includes('synth') || lower.includes('organ') || lower.includes('tec') || lower.includes('acordeon')) return 'keys';
  if (lower.includes('gtr') || lower.includes('guit') || lower.includes('viol') || lower.includes('acoust') || lower.includes('solo')) return 'guitar';
  if (lower.includes('voc') || lower.includes('vox') || lower.includes('back') || lower.includes('coral') || lower.includes('lead voc') || lower.includes('vocal')) return 'vocals';
  return 'other';
}

export function getStoredVSProjects(): VSProject[] {
  try {
    const raw = localStorage.getItem(VS_STORAGE_KEY);
    if (!raw) return [];
    const projects: VSProject[] = JSON.parse(raw);
    
    // Restaurar AudioBuffers do cache em memória se disponíveis
    return projects.map((p) => ({
      ...p,
      tracks: p.tracks.map((t) => ({
        ...t,
        audioBuffer: t.audioBuffer || getVSBufferCache(t.id),
        stems: t.stems?.map((s) => ({
          ...s,
          audioBuffer: s.audioBuffer || getVSBufferCache(s.id),
        })),
      })),
    }));
  } catch {
    return [];
  }
}

export async function saveVSProject(project: VSProject): Promise<void> {
  // Salva AudioBuffers no cache de memória
  project.tracks.forEach((t) => {
    if (t.audioBuffer) setVSBufferCache(t.id, t.audioBuffer);
    t.stems?.forEach((s) => {
      if (s.audioBuffer) setVSBufferCache(s.id, s.audioBuffer);
    });
  });

  // Garante persistência permanente em IndexedDB para qualquer buffer em memória sem URL persistente
  for (const track of project.tracks) {
    if (isTauriDesktop() && track.audioUrl && !isDesktopMediaUrl(track.audioUrl)) {
      const remoteAudio = await loadAudioFromStorage(track.audioUrl);
      if (remoteAudio) track.audioUrl = await storeLocalAudio(remoteAudio, project.id);
    }
    const trackBuf = track.audioBuffer || getVSBufferCache(track.id);
    if (trackBuf && (!track.audioUrl || track.audioUrl.startsWith('blob:'))) {
      try {
            const blob = audioEngine.audioBufferToWavBlob(trackBuf);
            track.audioUrl = await storeLocalAudio(blob, project.id);
      } catch (err) {
        console.warn(`[VSProject] Erro ao persistir áudio de ${track.name}:`, err);
      }
    }
    if (track.stems) {
      for (const stem of track.stems) {
        if (isTauriDesktop() && stem.audioUrl && !isDesktopMediaUrl(stem.audioUrl)) {
          const remoteAudio = await loadAudioFromStorage(stem.audioUrl);
          if (remoteAudio) stem.audioUrl = await storeLocalAudio(remoteAudio, project.id);
        }
        const stemBuf = stem.audioBuffer || getVSBufferCache(stem.id);
        if (stemBuf && (!stem.audioUrl || stem.audioUrl.startsWith('blob:'))) {
          try {
            const blob = audioEngine.audioBufferToWavBlob(stemBuf);
            stem.audioUrl = await storeLocalAudio(blob, project.id);
          } catch (err) {
            console.warn(`[VSProject] Erro ao persistir áudio de ${stem.name}:`, err);
          }
        }
      }
    }
  }

  const list = getStoredVSProjects();
  const idx = list.findIndex((p) => p.id === project.id);
  const serialized: VSProject = {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: project.tracks.map((t) => ({
      ...t,
      audioBuffer: undefined,
      stems: t.stems?.map((s) => ({ ...s, audioBuffer: undefined })),
    })),
  };

  if (isTauriDesktop()) {
    await saveDesktopDocument(project.id, 'vs-project.json', serialized);
  }

  if (idx >= 0) {
    list[idx] = serialized;
  } else {
    list.unshift(serialized);
  }
  localStorage.setItem(VS_STORAGE_KEY, JSON.stringify(list));

  // Sincroniza também no Supabase / storage central como ProjectData com modo 'vs'
  try {
    const dawProject = convertVSProjectToDAW(project);
    dawProject.projectMode = 'vs';
    void saveProject(dawProject);
  } catch (e) {
    console.warn('[VSProjectService] Erro ao sincronizar VS na nuvem:', e);
  }
}

export function deleteVSProject(id: string): void {
  const list = getStoredVSProjects().filter((p) => p.id !== id);
  localStorage.setItem(VS_STORAGE_KEY, JSON.stringify(list));
  try {
    void deleteProject(id);
  } catch {}
}

/**
 * Converte um ProjectData da DAW (com projectMode === 'vs') de volta para um VSProject
 */
export function convertDAWToVSProject(dawProj: ProjectData): VSProject {
  // Se o objeto já estiver estruturado como VSProject
  const anyTrack = dawProj.tracks?.[0] as any;
  if (anyTrack && ('stems' in anyTrack || 'isMultitrack' in anyTrack)) {
    return dawProj as unknown as VSProject;
  }

  // Agrupa faixas por groupId para reconstruir músicas e stems
  const groupsMap = new Map<string, { name: string; tracks: AudioTrack[] }>();
  (dawProj.tracks || []).forEach((t) => {
    const gId = t.groupId || 'main-group';
    const gName = t.groupName || dawProj.name;
    if (!groupsMap.has(gId)) {
      groupsMap.set(gId, { name: gName, tracks: [] });
    }
    groupsMap.get(gId)!.tracks.push(t);
  });

  const vsTracks: VSTrackItem[] = [];
  let order = 0;

  groupsMap.forEach((group, gId) => {
    const isMultitrack = group.tracks.length > 1;
    const firstTrack = group.tracks[0];
    const duration = Math.max(
      ...group.tracks.flatMap((t) => t.clips.map((c) => c.startTime + c.duration)),
      dawProj.duration || 60
    );

    if (isMultitrack) {
      const stems: VSSubTrack[] = group.tracks.map((t) => {
        const clip = t.clips[0];
        const stemType = detectStemType(t.name);
        return {
          id: t.id,
          name: t.name,
          originalFileName: t.name,
          type: stemType,
          volume: t.volume,
          pan: t.pan,
          isMuted: t.isMuted,
          isSoloed: t.isSoloed,
          audioUrl: clip?.audioUrl,
          audioBuffer: clip?.audioBuffer || getVSBufferCache(t.id),
          peaks: clip?.peaks || [],
          duration: clip?.duration || duration,
          color: t.color,
        };
      });

      vsTracks.push({
        id: gId.replace('group-', '') || `song-${order}`,
        name: group.name,
        isMultitrack: true,
        stems,
        volume: 1.0,
        isMuted: false,
        isSoloed: false,
        duration,
        order: order++,
        bpm: dawProj.bpm,
      });
    } else {
      const clip = firstTrack?.clips[0];
      vsTracks.push({
        id: firstTrack?.id || `song-${order}`,
        name: group.name,
        isMultitrack: false,
        audioUrl: clip?.audioUrl,
        audioBuffer: clip?.audioBuffer || getVSBufferCache(firstTrack?.id),
        volume: firstTrack?.volume ?? 1.0,
        isMuted: firstTrack?.isMuted ?? false,
        isSoloed: firstTrack?.isSoloed ?? false,
        duration,
        order: order++,
        bpm: dawProj.bpm,
      });
    }
  });

  return {
    id: dawProj.id,
    name: dawProj.name,
    tracks: vsTracks.length > 0 ? vsTracks : [
      {
        id: `track-${Date.now()}`,
        name: dawProj.name,
        isMultitrack: false,
        volume: 1.0,
        isMuted: false,
        isSoloed: false,
        duration: dawProj.duration || 60,
        order: 0,
        bpm: dawProj.bpm,
      }
    ],
    crossfadeDuration: 3,
    masterBpm: dawProj.bpm,
    createdAt: dawProj.createdAt || new Date().toISOString(),
    updatedAt: dawProj.updatedAt || new Date().toISOString(),
    videoTrack: dawProj.videoTrack,
  };
}

/**
 * Carrega todos os projetos de VS combinando:
 * 1. Cache local de VS (sonority_vs_projects)
 * 2. Projetos DAW locais com projectMode === 'vs' (sonority_web_projects)
 * 3. Projetos sincronizados na nuvem (Supabase) com projectMode === 'vs'
 */
export async function loadAllVSProjects(): Promise<VSProject[]> {
  const localProjectsById = new Map(getStoredVSProjects().map((project) => [project.id, project]));
  if (isTauriDesktop()) {
    const desktopProjects = await loadDesktopDocuments<VSProject>('vs-project.json');
    for (const project of desktopProjects) {
      const existing = localProjectsById.get(project.id);
      if (!existing || Date.parse(project.updatedAt || '') >= Date.parse(existing.updatedAt || '')) {
        localProjectsById.set(project.id, project);
      }
    }
  }
  const localList = [...localProjectsById.values()];
  const localIds = new Set(localList.map((p) => p.id));

  // Verifica também o storage local da DAW por projetos com projectMode === 'vs'
  const localDawVS: VSProject[] = [];
  try {
    const rawDaw = localStorage.getItem('sonority_web_projects');
    if (rawDaw) {
      const dawProjs: ProjectData[] = JSON.parse(rawDaw);
      for (const dp of dawProjs) {
        if (dp && dp.projectMode === 'vs' && !localIds.has(dp.id)) {
          const vsProj = convertDAWToVSProject(dp);
          localDawVS.push(vsProj);
          localIds.add(dp.id);
        }
      }
    }
  } catch {}

  try {
    const userProjects = await loadUserProjects();
    const vsModeProjects = (userProjects || []).filter(
      (p) => p && (p.projectMode === 'vs' || (p as any).isVSProject)
    );

    const convertedFromCloud: VSProject[] = [];
    for (const proj of vsModeProjects) {
      if (!localIds.has(proj.id)) {
        const vsProj = convertDAWToVSProject(proj);
        convertedFromCloud.push(vsProj);
        localIds.add(proj.id);
      }
    }

    const merged = [...localList, ...localDawVS, ...convertedFromCloud];
    if (localDawVS.length > 0 || convertedFromCloud.length > 0) {
      try {
        localStorage.setItem(VS_STORAGE_KEY, JSON.stringify(merged.map((p) => ({
          ...p,
          tracks: p.tracks.map((t) => ({
            ...t,
            audioBuffer: undefined,
            stems: t.stems?.map((s) => ({ ...s, audioBuffer: undefined })),
          })),
        }))));
      } catch {}
      return merged;
    }
  } catch (err) {
    console.warn('[VSProjectService] Erro ao carregar projetos VS da nuvem:', err);
  }

  return [...localList, ...localDawVS];
}

export function duplicateVSProject(id: string): VSProject | null {
  const list = getStoredVSProjects();
  const src = list.find((p) => p.id === id);
  if (!src) return null;
  const copy: VSProject = {
    ...src,
    id: `vs-${Date.now()}`,
    name: `${src.name} (Cópia)`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  saveVSProject(copy);
  return copy;
}

export function createBlankVSProject(name: string): VSProject {
  return {
    id: `vs-${Date.now()}`,
    name,
    description: '',
    tracks: [],
    crossfadeDuration: 2,
    masterBpm: 120,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Converte um VSProject para o formato nativo da DAW (ProjectData),
 * com todas as faixas (stems multitrack ou playbacks) carregadas nas pistas,
 * calculando ondas sonoras (peaks), roteamento de canais e posicionamento na timeline.
 */
export function convertVSProjectToDAW(vsProject: VSProject): ProjectData {
  const defaultPlugins = {
    eq: { enabled: true, lowGain: 0, lowFreq: 100, midGain: 0, midFreq: 1000, midQ: 1, highGain: 0, highFreq: 8000 },
    compressor: { enabled: false, threshold: -20, ratio: 3, attack: 0.02, release: 0.25, knee: 10 },
    delayReverb: { enabled: false, delayTime: 0.3, feedback: 0.25, reverbDecay: 1.5, mix: 0.2 },
    delay: { enabled: false, delayMs: 300, feedback: 0.3, cutoff: 4000, mix: 0.25, syncToBpm: false },
    distortion: { enabled: false, drive: 50, tone: 3000, mode: 'soft' as const },
    flanger: { enabled: false, rate: 0.5, depth: 0.5, feedback: 0.3, mix: 0.4 },
    limiter: { enabled: false, ceiling: -0.1, release: 0.05 },
  };

  const dawTracks: AudioTrack[] = [];
  let songStartTime = 0;
  let maxTimelineDuration = 60;
  const songColors = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6', '#f97316'];

  // Processa cada música do setlist do projeto VS
  vsProject.tracks.forEach((song, songIdx) => {
    const isMultitrack = Boolean(song.isMultitrack && song.stems && song.stems.length > 0);
    const songDuration = song.duration || 60;
    const songGroupId = `group-${song.id}`;
    const songGroupName = vsProject.tracks.length > 1 ? `${songIdx + 1}. ${song.name}` : song.name;
    const songColor = songColors[songIdx % songColors.length];

    if (isMultitrack && song.stems) {
      // Cria uma pista na DAW para cada stem (Click, Guia, Bateria, Baixo, Teclados, etc.)
      song.stems.forEach((stem) => {
        const buffer = stem.audioBuffer || getVSBufferCache(stem.id);
        const stemDuration = stem.duration || buffer?.duration || songDuration;
        const stemType = stem.type || detectStemType(stem.name || stem.originalFileName);
        const config = STEM_TYPE_CONFIG[stemType] || STEM_TYPE_CONFIG.other;

        const peaks = stem.peaks && stem.peaks.length > 0
          ? stem.peaks
          : buffer
          ? audioEngine.extractPeaks(buffer, 400)
          : [];

        const clipId = `clip-${stem.id}`;
        if (buffer) {
          setVSBufferCache(clipId, buffer);
          setVSBufferCache(stem.id, buffer);
        }

        const clip: AudioClip = {
          id: clipId,
          trackId: stem.id,
          name: `${song.name} - ${stem.name}`,
          startTime: songStartTime,
          duration: stemDuration,
          offset: 0,
          audioBuffer: buffer,
          audioUrl: stem.audioUrl,
          peaks,
        };

        dawTracks.push({
          id: stem.id,
          name: stem.name,
          color: stem.color || config.color,
          volume: stem.volume ?? 1.0,
          pan: stem.pan ?? config.defaultPan,
          isMuted: stem.isMuted ?? false,
          isSoloed: stem.isSoloed ?? false,
          isArmed: false,
          groupId: songGroupId,
          groupName: songGroupName,
          groupColor: songColor,
          clips: [clip],
          plugins: { ...defaultPlugins },
        });
      });
    } else {
      // Arquivo estéreo / playback único
      const buffer = song.audioBuffer || getVSBufferCache(song.id);
      const clipId = `clip-${song.id}`;
      if (buffer) {
        setVSBufferCache(clipId, buffer);
        setVSBufferCache(song.id, buffer);
      }
      const peaks = buffer ? audioEngine.extractPeaks(buffer, 400) : [];

      const clip: AudioClip = {
        id: clipId,
        trackId: song.id,
        name: song.name,
        startTime: songStartTime,
        duration: songDuration,
        offset: 0,
        audioBuffer: buffer,
        audioUrl: song.audioUrl,
        peaks,
      };

      dawTracks.push({
        id: song.id,
        name: song.name,
        color: songColor,
        volume: 1.0,
        pan: 0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        groupId: songGroupId,
        groupName: songGroupName,
        groupColor: songColor,
        clips: [clip],
        plugins: { ...defaultPlugins },
      });
    }

    // Avança o cursor para a próxima música com um intervalo leve ou crossfade
    songStartTime += songDuration + (vsProject.crossfadeDuration > 0 ? 2 : 4);
    if (songStartTime > maxTimelineDuration) {
      maxTimelineDuration = songStartTime;
    }
  });

  const trackGroups = vsProject.tracks.map((song, songIdx) => ({
    id: `group-${song.id}`,
    name: vsProject.tracks.length > 1 ? `${songIdx + 1}. ${song.name}` : song.name,
    color: songColors[songIdx % songColors.length],
    collapsed: false,
  }));

  return {
    id: vsProject.id,
    name: vsProject.name || 'Projeto VS Multitrack',
    bpm: vsProject.masterBpm || vsProject.tracks[0]?.bpm || 120,
    timeSignature: '4/4',
    duration: Math.max(64, Math.ceil(maxTimelineDuration)),
    projectMode: 'vs',
    trackGroups,
    videoTrack: vsProject.videoTrack,
    tracks: dawTracks.length > 0 ? dawTracks : [
      {
        id: `track-${Date.now()}-1`,
        name: 'Click / Metrônomo',
        color: '#ef4444',
        volume: 1.0,
        pan: -1.0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [],
        plugins: { ...defaultPlugins },
      },
      {
        id: `track-${Date.now()}-2`,
        name: 'Guia / Cues',
        color: '#f59e0b',
        volume: 1.0,
        pan: -1.0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [],
        plugins: { ...defaultPlugins },
      },
      {
        id: `track-${Date.now()}-3`,
        name: 'Playback Estéreo',
        color: '#8b5cf6',
        volume: 1.0,
        pan: 0.0,
        isMuted: false,
        isSoloed: false,
        isArmed: false,
        clips: [],
        plugins: { ...defaultPlugins },
      },
    ],
    createdAt: vsProject.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

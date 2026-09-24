import { VSProject, VSTrackItem } from '../types/daw';

const VS_STORAGE_KEY = 'sonority_vs_projects';

export function getStoredVSProjects(): VSProject[] {
  try {
    const raw = localStorage.getItem(VS_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveVSProject(project: VSProject): void {
  const list = getStoredVSProjects();
  const idx = list.findIndex((p) => p.id === project.id);
  const serialized: VSProject = {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: project.tracks.map((t) => ({ ...t, audioBuffer: undefined })),
  };
  if (idx >= 0) {
    list[idx] = serialized;
  } else {
    list.unshift(serialized);
  }
  localStorage.setItem(VS_STORAGE_KEY, JSON.stringify(list));
}

export function deleteVSProject(id: string): void {
  const list = getStoredVSProjects().filter((p) => p.id !== id);
  localStorage.setItem(VS_STORAGE_KEY, JSON.stringify(list));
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
    masterBpm: undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

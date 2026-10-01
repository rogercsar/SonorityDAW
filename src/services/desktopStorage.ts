import { createDir, readBinaryFile, readDir, readTextFile, removeDir, writeBinaryFile, writeTextFile } from '@tauri-apps/api/fs';
import { documentDir, join } from '@tauri-apps/api/path';

export type DesktopMediaKind = 'audio' | 'video';
export type DesktopDocumentName = 'project.json' | 'vs-project.json';

const DESKTOP_AUDIO_PREFIX = 'desktop-audio:';
const DESKTOP_VIDEO_PREFIX = 'desktop-video:';
const SAFE_ID_PATTERN = /^[a-zA-Z0-9._-]+$/;
let projectsDirectoryPromise: Promise<string> | null = null;

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__TAURI__?.invoke);
}

async function getProjectsDirectory(): Promise<string> {
  if (!projectsDirectoryPromise) {
    projectsDirectoryPromise = documentDir().then((documentsPath) =>
      join(documentsPath, 'SonorityDAW', 'Projects')
    );
  }
  const path = await projectsDirectoryPromise;
  await createDir(path, { recursive: true });
  return path;
}

function validateProjectId(projectId: string): string {
  if (!SAFE_ID_PATTERN.test(projectId)) {
    throw new Error('ID de projeto inválido para armazenamento local.');
  }
  return projectId;
}

async function getProjectDirectory(projectId: string): Promise<string> {
  const root = await getProjectsDirectory();
  return join(root, validateProjectId(projectId));
}

export async function saveDesktopDocument<T>(
  projectId: string,
  documentName: DesktopDocumentName,
  document: T,
): Promise<void> {
  const directory = await getProjectDirectory(projectId);
  await createDir(directory, { recursive: true });
  await writeTextFile(await join(directory, documentName), JSON.stringify(document));
}

export async function loadDesktopDocuments<T>(documentName: DesktopDocumentName): Promise<T[]> {
  const root = await getProjectsDirectory();
  const entries = await readDir(root);
  const documents: T[] = [];

  for (const entry of entries) {
    if (!entry.name || !SAFE_ID_PATTERN.test(entry.name)) continue;
    try {
      const content = await readTextFile(await join(root, entry.name, documentName));
      documents.push(JSON.parse(content) as T);
    } catch {
      // Project folders can exist before their first successful save.
    }
  }

  return documents;
}

export async function deleteDesktopProject(projectId: string): Promise<void> {
  const directory = await getProjectDirectory(projectId);
  await removeDir(directory, { recursive: true });
}

export async function storeDesktopMedia(
  file: Blob,
  projectId: string,
  kind: DesktopMediaKind,
  extension: string,
): Promise<string> {
  const directory = await getProjectDirectory(projectId);
  const normalizedExtension = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || (kind === 'audio' ? 'wav' : 'mp4');
  const fileName = `${kind}-${crypto.randomUUID()}.${normalizedExtension}`;
  const mediaDirectory = await join(directory, 'Media', kind === 'audio' ? 'Audio' : 'Video');
  await createDir(mediaDirectory, { recursive: true });
  await writeBinaryFile(await join(mediaDirectory, fileName), new Uint8Array(await file.arrayBuffer()));
  return `${kind === 'audio' ? DESKTOP_AUDIO_PREFIX : DESKTOP_VIDEO_PREFIX}${validateProjectId(projectId)}/${fileName}`;
}

export async function loadDesktopMedia(uri: string): Promise<Blob | null> {
  const isAudio = uri.startsWith(DESKTOP_AUDIO_PREFIX);
  const prefix = isAudio ? DESKTOP_AUDIO_PREFIX : DESKTOP_VIDEO_PREFIX;
  if (!isAudio && !uri.startsWith(DESKTOP_VIDEO_PREFIX)) return null;

  const [projectId, fileName] = uri.slice(prefix.length).split('/');
  if (!projectId || !fileName || !SAFE_ID_PATTERN.test(fileName)) return null;

  try {
    const directory = await getProjectDirectory(projectId);
    const mediaDirectory = await join(directory, 'Media', isAudio ? 'Audio' : 'Video');
    const bytes = await readBinaryFile(await join(mediaDirectory, fileName));
    return new Blob([new Uint8Array(bytes).buffer as ArrayBuffer], { type: isAudio ? 'audio/wav' : 'video/mp4' });
  } catch (error) {
    console.warn('[DesktopStorage] Falha ao carregar mídia local:', error);
    return null;
  }
}

export function isDesktopMediaUrl(uri?: string): boolean {
  return Boolean(uri && (uri.startsWith(DESKTOP_AUDIO_PREFIX) || uri.startsWith(DESKTOP_VIDEO_PREFIX)));
}

export async function resolveDesktopVideoUrl(uri: string): Promise<string> {
  if (!uri.startsWith(DESKTOP_VIDEO_PREFIX)) return uri;
  const [projectId, fileName] = uri.slice(DESKTOP_VIDEO_PREFIX.length).split('/');
  if (!projectId || !fileName || !SAFE_ID_PATTERN.test(fileName)) return '';
  const directory = await getProjectDirectory(projectId);
  const mediaDirectory = await join(directory, 'Media', 'Video');
  return (window as any).__TAURI__.tauri.convertFileSrc(await join(mediaDirectory, fileName));
}
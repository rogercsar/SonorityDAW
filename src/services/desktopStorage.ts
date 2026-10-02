import { createDir, readBinaryFile, readDir, readTextFile, removeDir, writeBinaryFile, writeTextFile } from '@tauri-apps/api/fs';
import { documentDir, join } from '@tauri-apps/api/path';

export type DesktopMediaKind = 'audio' | 'video';
export type DesktopDocumentName = 'project.json' | 'vs-project.json';

const DESKTOP_AUDIO_PREFIX = 'desktop-audio:';
const DESKTOP_VIDEO_PREFIX = 'desktop-video:';
const SAFE_ID_PATTERN = /^[a-zA-Z0-9._-]+$/;
let projectsDirectoryPromise: Promise<string> | null = null;
let profilesDirectoryPromise: Promise<string> | null = null;

export interface DesktopUserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  passwordHash?: string;
  createdAt: string;
  lastLoginAt: string;
  localProfileFolder: string;
  preferences?: Record<string, any>;
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__TAURI__?.invoke);
}

export async function getSonorityRootDirectory(): Promise<string> {
  const documentsPath = await documentDir();
  const root = await join(documentsPath, 'SonorityDAW');
  await createDir(root, { recursive: true });
  return root;
}

export async function getProfilesDirectory(): Promise<string> {
  if (!profilesDirectoryPromise) {
    profilesDirectoryPromise = getSonorityRootDirectory().then((root) =>
      join(root, 'Profiles')
    );
  }
  const path = await profilesDirectoryPromise;
  await createDir(path, { recursive: true });
  return path;
}

export function sanitizeUserFolderKey(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9._-]/g, '_').slice(0, 64);
}

export async function hashPassword(password: string): Promise<string> {
  if (!password) return '';
  const enc = new TextEncoder().encode(password + ':sonority_salt_desktop');
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveDesktopUserProfile(user: any, password?: string): Promise<DesktopUserProfile> {
  const email = (user.email || user.user_metadata?.email || '').trim().toLowerCase();
  const userId = user.id || `user-${Date.now()}`;
  const fullName = user.user_metadata?.full_name || user.full_name || email.split('@')[0] || 'Produtor Sonority';
  const avatarUrl = user.user_metadata?.avatar_url || user.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(email || userId)}`;

  const folderName = sanitizeUserFolderKey(email || userId);
  const profilesRoot = await getProfilesDirectory();
  const userFolder = await join(profilesRoot, folderName);
  await createDir(userFolder, { recursive: true });

  let passwordHash: string | undefined = undefined;
  if (password) {
    passwordHash = await hashPassword(password);
  } else {
    // Preservar hash existente se já houver
    try {
      const existing = await readTextFile(await join(userFolder, 'profile.json'));
      const parsed = JSON.parse(existing) as DesktopUserProfile;
      passwordHash = parsed.passwordHash;
    } catch {
      // Nenhum hash anterior
    }
  }

  const profileData: DesktopUserProfile = {
    id: userId,
    email,
    fullName,
    avatarUrl,
    passwordHash,
    createdAt: user.created_at || new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
    localProfileFolder: userFolder,
  };

  await writeTextFile(await join(userFolder, 'profile.json'), JSON.stringify(profileData, null, 2));

  // Também grava no localStorage para fallback rápido
  try {
    localStorage.setItem('sonority_user', JSON.stringify({
      id: userId,
      email,
      user_metadata: { full_name: fullName, avatar_url: avatarUrl },
      offlineProfileFolder: userFolder,
    }));
    localStorage.setItem('sonority_last_offline_email', email);
  } catch (e) {
    console.warn('[DesktopStorage] Erro ao gravar cache local do usuário:', e);
  }

  console.info(`[DesktopStorage] Perfil local criado/atualizado com sucesso em: ${userFolder}`);
  return profileData;
}

export async function loadDesktopUserProfile(emailOrId: string): Promise<DesktopUserProfile | null> {
  if (!isTauriDesktop()) return null;
  const folderName = sanitizeUserFolderKey(emailOrId);
  try {
    const profilesRoot = await getProfilesDirectory();
    const filePath = await join(profilesRoot, folderName, 'profile.json');
    const content = await readTextFile(filePath);
    return JSON.parse(content) as DesktopUserProfile;
  } catch {
    return null;
  }
}

export async function listDesktopUserProfiles(): Promise<DesktopUserProfile[]> {
  if (!isTauriDesktop()) return [];
  try {
    const profilesRoot = await getProfilesDirectory();
    const entries = await readDir(profilesRoot);
    const profiles: DesktopUserProfile[] = [];

    for (const entry of entries) {
      if (!entry.name) continue;
      try {
        const filePath = await join(profilesRoot, entry.name, 'profile.json');
        const content = await readTextFile(filePath);
        profiles.push(JSON.parse(content) as DesktopUserProfile);
      } catch {
        // Ignora pastas que ainda não têm profile.json
      }
    }

    return profiles.sort((a, b) => Date.parse(b.lastLoginAt || '') - Date.parse(a.lastLoginAt || ''));
  } catch (err) {
    console.warn('[DesktopStorage] Erro ao listar perfis locais:', err);
    return [];
  }
}

export async function verifyDesktopOfflineLogin(email: string, password?: string): Promise<any | null> {
  const profile = await loadDesktopUserProfile(email);
  if (!profile) return null;

  // Se o perfil tiver passwordHash e uma senha foi informada, valida o hash
  if (profile.passwordHash && password) {
    const hash = await hashPassword(password);
    if (hash !== profile.passwordHash) {
      return null;
    }
  }

  // Atualiza lastLoginAt
  profile.lastLoginAt = new Date().toISOString();
  try {
    const profilesRoot = await getProfilesDirectory();
    const folderName = sanitizeUserFolderKey(email);
    await writeTextFile(await join(profilesRoot, folderName, 'profile.json'), JSON.stringify(profile, null, 2));
  } catch {}

  return {
    id: profile.id,
    email: profile.email,
    user_metadata: {
      full_name: profile.fullName,
      avatar_url: profile.avatarUrl,
    },
    offline_mode: true,
    offlineProfileFolder: profile.localProfileFolder,
  };
}

async function getProjectsDirectory(): Promise<string> {
  if (!projectsDirectoryPromise) {
    projectsDirectoryPromise = getSonorityRootDirectory().then((root) =>
      join(root, 'Projects')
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
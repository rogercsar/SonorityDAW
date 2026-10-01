import { isTauriDesktop, loadDesktopMedia, storeDesktopMedia } from './desktopStorage';

/**
 * Audio Storage Service
 * Persistência de áudio em arquivos do projeto no desktop e IndexedDB na versão web.
 */

const LOCAL_AUDIO_DB = 'sonority_audio';
const LOCAL_AUDIO_STORE = 'files';
export const LOCAL_AUDIO_PREFIX = 'local-audio:';

let _dbPromise: Promise<IDBDatabase> | null = null;

export function openLocalAudioDatabase(): Promise<IDBDatabase> {
  if (!_dbPromise) {
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB indisponível neste ambiente.'));
        return;
      }
      const request = indexedDB.open(LOCAL_AUDIO_DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LOCAL_AUDIO_STORE)) {
          db.createObjectStore(LOCAL_AUDIO_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        _dbPromise = null;
        reject(request.error);
      };
    });
  }
  return _dbPromise;
}

/**
 * Armazena um Blob ou File em uma URI local persistente.
 */
export async function storeLocalAudio(file: Blob, projectId = '_library', extension = 'wav'): Promise<string> {
  if (isTauriDesktop()) {
    return storeDesktopMedia(file, projectId, 'audio', extension);
  }

  const key = `audio-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const db = await openLocalAudioDatabase();
  return new Promise<string>((resolve, reject) => {
    try {
      const transaction = db.transaction(LOCAL_AUDIO_STORE, 'readwrite');
      const store = transaction.objectStore(LOCAL_AUDIO_STORE);
      const putReq = store.put(file, key);
      putReq.onsuccess = () => resolve(`${LOCAL_AUDIO_PREFIX}${key}`);
      putReq.onerror = () => reject(putReq.error);
      transaction.onerror = () => reject(transaction.error);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Recupera um áudio persistido a partir de sua URL (local-audio: ou HTTP/HTTPS).
 * Trata URLs blob: expiradas com segurança retornando null em vez de estourar exceções.
 */
export async function loadAudioFromStorage(audioUrl: string): Promise<Blob | null> {
  if (!audioUrl || typeof audioUrl !== 'string') return null;

  if (audioUrl.startsWith('desktop-audio:')) {
    return loadDesktopMedia(audioUrl);
  }

  if (audioUrl.startsWith(LOCAL_AUDIO_PREFIX)) {
    const key = audioUrl.slice(LOCAL_AUDIO_PREFIX.length);
    try {
      const db = await openLocalAudioDatabase();
      return await new Promise<Blob | null>((resolve, reject) => {
        const transaction = db.transaction(LOCAL_AUDIO_STORE, 'readonly');
        const store = transaction.objectStore(LOCAL_AUDIO_STORE);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as Blob) || null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn(`[AudioStorage] Falha ao ler "${audioUrl}" do IndexedDB:`, err);
      return null;
    }
  }

  // URLs remotas HTTP/HTTPS ou blob URLs ativas
  try {
    const response = await fetch(audioUrl);
    return response.ok ? await response.blob() : null;
  } catch (err) {
    console.warn(`[AudioStorage] Falha ao buscar "${audioUrl}":`, err);
    return null;
  }
}

export function isLocalAudioUrl(url?: string): boolean {
  return Boolean(url && (url.startsWith(LOCAL_AUDIO_PREFIX) || url.startsWith('desktop-audio:')));
}

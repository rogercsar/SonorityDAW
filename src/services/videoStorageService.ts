import * as tus from 'tus-js-client';
import { isSupabaseConfigured, supabase, supabaseAnonKey, supabaseUrl } from './supabase';
import { isTauriDesktop, storeDesktopMedia } from './desktopStorage';

export async function storeLocalVideo(file: File, projectId = '_library'): Promise<string> {
  if (!isTauriDesktop()) return URL.createObjectURL(file);
  const extension = file.name.split('.').pop() || 'mp4';
  return storeDesktopMedia(file, projectId, 'video', extension);
}

export async function uploadVideoToStorage(
  file: File,
  onProgress?: (progress: number) => void
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('O upload para compartilhamento requer Supabase configurado.');
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.user || !data.session.access_token) {
    throw new Error('Entre na sua conta para publicar um vídeo compartilhável.');
  }

  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  const objectName = `${data.session.user.id}/${crypto.randomUUID()}.${extension}`;
  const contentType = file.type || 'video/mp4';

  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      headers: {
        authorization: `Bearer ${data.session.access_token}`,
        apikey: supabaseAnonKey,
      },
      metadata: {
        bucketName: 'project-videos',
        objectName,
        contentType,
        cacheControl: '3600',
      },
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      onError: reject,
      onProgress: (bytesUploaded, bytesTotal) => {
        onProgress?.(bytesTotal > 0 ? Math.round((bytesUploaded / bytesTotal) * 100) : 0);
      },
      onSuccess: () => {
        const { data: publicUrl } = supabase.storage.from('project-videos').getPublicUrl(objectName);
        resolve(publicUrl.publicUrl);
      },
    });

    upload.start();
  });
}
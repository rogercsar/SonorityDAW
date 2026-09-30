INSERT INTO storage.buckets (id, name, public)
VALUES ('project-videos', 'project-videos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public Audio Access" ON storage.objects;
CREATE POLICY "Public Audio Access"
  ON storage.objects FOR SELECT
  USING (bucket_id IN ('project-audio', 'project-videos', 'renders', 'vs-tracks', 'avatars', 'user-instruments'));

DROP POLICY IF EXISTS "Authenticated users upload shared videos" ON storage.objects;
CREATE POLICY "Authenticated users upload shared videos"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'project-videos'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users update own shared videos" ON storage.objects;
CREATE POLICY "Users update own shared videos"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'project-videos'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'project-videos'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own shared videos" ON storage.objects;
CREATE POLICY "Users delete own shared videos"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'project-videos'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
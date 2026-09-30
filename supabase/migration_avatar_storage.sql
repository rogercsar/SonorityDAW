-- =========================================================
-- MIGRAÇÃO: Bucket de Avatars para Fotos de Perfil
-- Sonority DAW — Supabase Storage
-- =========================================================
-- Execute este script no SQL Editor do seu projeto Supabase
-- em: https://app.supabase.com → SQL Editor → New Query
-- =========================================================

-- 1. Criar o bucket 'avatars' (público para leitura)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,         -- Público: qualquer pessoa pode ler a URL da foto
  2097152,      -- Limite: 2 MB por arquivo (comprimido no frontend)
  ARRAY[
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =========================================================
-- 2. Políticas de Storage (Row Level Security)
-- =========================================================

-- 2.1. Leitura pública: qualquer pessoa pode ver fotos de perfil
DROP POLICY IF EXISTS "Avatar Public Read" ON storage.objects;
CREATE POLICY "Avatar Public Read"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

-- 2.2. Upload: apenas o próprio usuário autenticado pode fazer upload
--      Estrutura de pasta: avatars/{user_id}/avatar.{ext}
DROP POLICY IF EXISTS "Avatar Owner Upload" ON storage.objects;
CREATE POLICY "Avatar Owner Upload"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2.3. Atualizar: apenas o dono pode atualizar sua própria foto
DROP POLICY IF EXISTS "Avatar Owner Update" ON storage.objects;
CREATE POLICY "Avatar Owner Update"
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2.4. Deletar: apenas o dono pode remover sua própria foto
DROP POLICY IF EXISTS "Avatar Owner Delete" ON storage.objects;
CREATE POLICY "Avatar Owner Delete"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- =========================================================
-- 3. Garantir que a tabela profiles tenha todos os campos
-- =========================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'Produtor Musical',
  ADD COLUMN IF NOT EXISTS bio TEXT;

-- =========================================================
-- 4. Trigger: atualiza o campo updated_at automaticamente
-- =========================================================
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

-- =========================================================
-- 5. RLS nas profiles (caso ainda não esteja habilitado)
-- =========================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles are viewable by owner" ON public.profiles;
CREATE POLICY "Profiles are viewable by owner"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles are updatable by owner" ON public.profiles;
CREATE POLICY "Profiles are updatable by owner"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles are insertable by owner" ON public.profiles;
CREATE POLICY "Profiles are insertable by owner"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- =========================================================
-- 6. Trigger: cria perfil automaticamente ao criar usuário
-- =========================================================
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'name',
      NEW.email
    ),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET
      full_name = COALESCE(EXCLUDED.full_name, profiles.full_name),
      avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
      updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user_profile();

-- =========================================================
-- USO NO FRONTEND (upload real ao Supabase Storage)
-- =========================================================
-- const filePath = `${user.id}/avatar.jpg`;
-- const { data, error } = await supabase.storage
--   .from('avatars')
--   .upload(filePath, file, { upsert: true, contentType: 'image/jpeg' });
-- if (!error) {
--   const { data: urlData } = supabase.storage
--     .from('avatars').getPublicUrl(filePath);
--   await supabase.from('profiles')
--     .upsert({ id: user.id, avatar_url: urlData.publicUrl });
-- }

-- ============================================================
-- SONORITY WEB DAW — Supabase Schema
-- Execute este SQL no Supabase Dashboard > SQL Editor
-- ============================================================

-- ─── Tabela de perfis de usuário ───────────────────────────
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   TEXT,
  avatar_url  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: cada usuário acessa apenas o próprio perfil
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.user_profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.user_profiles FOR UPDATE
  USING (auth.uid() = id);

-- Trigger: criar perfil automaticamente ao registrar novo usuário
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─── Tabela de projetos DAW ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.projects (
  id              TEXT PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL DEFAULT 'Projeto Sem Título',
  bpm             INTEGER NOT NULL DEFAULT 120,
  time_signature  TEXT NOT NULL DEFAULT '4/4',
  duration_seconds FLOAT NOT NULL DEFAULT 32,
  project_mode    TEXT CHECK (project_mode IN ('vs', 'recording')),
  -- Full project JSON (tracks, clips metadata, plugins) stored as JSONB
  -- AudioBuffer PCM data is NOT stored here (it lives in Storage bucket)
  project_data    JSONB NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: cada usuário acessa apenas os próprios projetos
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own projects"
  ON public.projects FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own projects"
  ON public.projects FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own projects"
  ON public.projects FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own projects"
  ON public.projects FOR DELETE
  USING (auth.uid() = user_id);

-- Índice por usuário para consultas rápidas
CREATE INDEX IF NOT EXISTS projects_user_id_idx ON public.projects (user_id, updated_at DESC);

-- ─── Tabela de instrumentos e VSTs do usuário ───────────────
CREATE TABLE IF NOT EXISTS public.user_instruments (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  format          TEXT NOT NULL CHECK (format IN ('vst2', 'vst3', 'soundfont', 'sample_pack', 'custom')),
  category        TEXT NOT NULL DEFAULT 'instrument',
  vendor          TEXT DEFAULT '',
  version         TEXT DEFAULT '1.0',
  unique_id       TEXT DEFAULT '',
  file_name       TEXT NOT NULL,
  file_path       TEXT,
  file_size_bytes BIGINT DEFAULT 0,
  storage_path    TEXT,
  storage_url     TEXT,
  ui_schema       JSONB NOT NULL DEFAULT '{"controls": [], "sections": []}'::jsonb,
  parameters      JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata        JSONB DEFAULT '{}'::jsonb,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_instruments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own instruments"
  ON public.user_instruments FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_user_instruments_user_id ON public.user_instruments(user_id, updated_at DESC);

-- ─── Buckets de Storage ─────────────────────────────────────
-- (Execute separadamente no dashboard Storage > New bucket)
-- Nome: project-audio | Public: true
-- Nome: user-instruments | Public: true


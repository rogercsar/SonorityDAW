-- =========================================================
-- SONORITY WEB DAW - ESQUEMA COMPLETO DO BANCO DE DADOS SUPABASE
-- Digital Audio Workstation 100% Web
-- =========================================================

-- 1. Habilitar extensões necessárias para UUID e Criptografia
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =========================================================
-- TABELAS PRINCIPAIS
-- =========================================================

-- ---------------------------------------------------------
-- 1. PROFILES (Extensão da tabela auth.users)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  full_name TEXT,
  avatar_url TEXT,
  preferred_buffer_size INTEGER DEFAULT 512,
  preferred_sample_rate INTEGER DEFAULT 48000,
  theme TEXT DEFAULT 'dark',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 2. PROJECTS (Projetos de Gravação e Produção Musical)
-- Suporta IDs UUID nativos e strings de IDs de cliente
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Novo Projeto Sem Título',
  bpm INTEGER NOT NULL DEFAULT 120,
  time_signature TEXT NOT NULL DEFAULT '4/4',
  duration_seconds NUMERIC NOT NULL DEFAULT 180,
  master_volume NUMERIC NOT NULL DEFAULT 1.0,
  project_mode TEXT NOT NULL DEFAULT 'recording' CHECK (project_mode IN ('recording', 'vs')),
  project_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Compatibilidade: garantir que user_profiles exista como VIEW apontando para profiles
DO $$
BEGIN
  -- Se user_profiles já existir como tabela física, migra dados e converte para view
  IF EXISTS (
    SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'user_profiles'
  ) THEN
    INSERT INTO public.profiles (id, full_name, avatar_url)
    SELECT id, full_name, avatar_url FROM public.user_profiles
    ON CONFLICT (id) DO NOTHING;

    DROP TABLE public.user_profiles CASCADE;
  END IF;
END $$;

DROP VIEW IF EXISTS public.user_profiles CASCADE;
CREATE OR REPLACE VIEW public.user_profiles AS SELECT * FROM public.profiles;


-- ---------------------------------------------------------
-- 3. TRACKS (Canais / Pistas de Áudio do Projeto)
-- Inclui o estado de todos os 7 plugins DSP nativos em JSONB
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tracks (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  project_id TEXT REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Audio Track',
  order_index INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#6366f1',
  volume NUMERIC NOT NULL DEFAULT 1.0,
  pan NUMERIC NOT NULL DEFAULT 0.0,
  is_muted BOOLEAN NOT NULL DEFAULT FALSE,
  is_soloed BOOLEAN NOT NULL DEFAULT FALSE,
  is_armed BOOLEAN NOT NULL DEFAULT FALSE,
  plugins JSONB NOT NULL DEFAULT '{
    "eq": {
      "enabled": true,
      "lowGain": 0,
      "lowFreq": 100,
      "midGain": 0,
      "midFreq": 1000,
      "midQ": 1.0,
      "highGain": 0,
      "highFreq": 8000
    },
    "compressor": {
      "enabled": false,
      "threshold": -20,
      "ratio": 3,
      "attack": 0.02,
      "release": 0.25,
      "knee": 10
    },
    "delayReverb": {
      "enabled": false,
      "delayTime": 0.3,
      "feedback": 0.3,
      "reverbDecay": 1.5,
      "mix": 0.2
    },
    "delay": {
      "enabled": false,
      "delayMs": 350,
      "feedback": 0.4,
      "cutoff": 5000,
      "mix": 0.25,
      "syncToBpm": true
    },
    "distortion": {
      "enabled": false,
      "drive": 25,
      "tone": 3000,
      "mode": "soft"
    },
    "flanger": {
      "enabled": false,
      "rate": 0.5,
      "depth": 0.5,
      "feedback": 0.3,
      "mix": 0.3
    },
    "limiter": {
      "enabled": false,
      "ceiling": -1,
      "release": 0.1
    }
  }'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 4. AUDIO CLIPS (Regiões de Áudio na Timeline)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audio_clips (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  track_id TEXT REFERENCES public.tracks(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Take',
  audio_url TEXT,
  storage_path TEXT,
  start_time NUMERIC NOT NULL DEFAULT 0,
  duration NUMERIC NOT NULL DEFAULT 0,
  offset_time NUMERIC NOT NULL DEFAULT 0,
  peaks JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 5. PLUGIN SETTINGS (Tabela auxiliar legada / modular)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plugin_settings (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  track_id TEXT REFERENCES public.tracks(id) ON DELETE CASCADE UNIQUE NOT NULL,
  eq_settings JSONB NOT NULL DEFAULT '{"enabled": true, "lowGain": 0, "midGain": 0, "highGain": 0, "lowFreq": 100, "midFreq": 1000, "midQ": 1.0, "highFreq": 8000}'::jsonb,
  compressor_settings JSONB NOT NULL DEFAULT '{"enabled": false, "threshold": -20, "ratio": 3, "attack": 0.02, "release": 0.25, "knee": 10}'::jsonb,
  delay_reverb_settings JSONB NOT NULL DEFAULT '{"enabled": false, "delayTime": 0.3, "feedback": 0.3, "reverbDecay": 1.5, "mix": 0.2}'::jsonb,
  delay_settings JSONB NOT NULL DEFAULT '{"enabled": false, "delayMs": 350, "feedback": 0.4, "cutoff": 5000, "mix": 0.25, "syncToBpm": true}'::jsonb,
  distortion_settings JSONB NOT NULL DEFAULT '{"enabled": false, "drive": 25, "tone": 3000, "mode": "soft"}'::jsonb,
  flanger_settings JSONB NOT NULL DEFAULT '{"enabled": false, "rate": 0.5, "depth": 0.5, "feedback": 0.3, "mix": 0.3}'::jsonb,
  limiter_settings JSONB NOT NULL DEFAULT '{"enabled": false, "ceiling": -1, "release": 0.1}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 6. VS_PROJECTS (Projetos do Modo VS / Playback / Medley)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vs_projects (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Novo Projeto VS',
  description TEXT DEFAULT '',
  crossfade_duration NUMERIC NOT NULL DEFAULT 2.0,
  master_bpm INTEGER DEFAULT 120,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 7. VS_TRACK_ITEMS (Faixas/Músicas no Projeto VS)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vs_track_items (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  vs_project_id TEXT REFERENCES public.vs_projects(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  original_file_name TEXT NOT NULL,
  audio_url TEXT,
  storage_path TEXT,
  duration NUMERIC DEFAULT 0,
  bpm INTEGER,
  key TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------
-- 8. PLUGIN_PRESETS (Presets de Efeitos dos Usuários)
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plugin_presets (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  plugin_type TEXT NOT NULL CHECK (plugin_type IN ('eq', 'compressor', 'delayReverb', 'delay', 'distortion', 'flanger', 'limiter')),
  settings JSONB NOT NULL,
  is_factory BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- ÍNDICES PARA ALTA PERFORMANCE
-- =========================================================
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_tracks_project_id ON public.tracks(project_id);
CREATE INDEX IF NOT EXISTS idx_audio_clips_track_id ON public.audio_clips(track_id);
CREATE INDEX IF NOT EXISTS idx_vs_projects_user_id ON public.vs_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_vs_track_items_vs_project_id ON public.vs_track_items(vs_project_id);
CREATE INDEX IF NOT EXISTS idx_plugin_presets_user_id ON public.plugin_presets(user_id);

-- =========================================================
-- ROW LEVEL SECURITY (RLS) - SEGURANÇA POR USUÁRIO
-- =========================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plugin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vs_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vs_track_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plugin_presets ENABLE ROW LEVEL SECURITY;

-- 1. Políticas para Profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" 
  ON public.profiles FOR SELECT 
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" 
  ON public.profiles FOR UPDATE 
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" 
  ON public.profiles FOR INSERT 
  WITH CHECK (auth.uid() = id);

-- 2. Políticas para Projects
DROP POLICY IF EXISTS "Users can manage own projects" ON public.projects;
CREATE POLICY "Users can manage own projects"
  ON public.projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Políticas para Tracks
DROP POLICY IF EXISTS "Users can manage tracks of their projects" ON public.tracks;
CREATE POLICY "Users can manage tracks of their projects"
  ON public.tracks FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.projects 
      WHERE projects.id = tracks.project_id 
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects 
      WHERE projects.id = tracks.project_id 
      AND projects.user_id = auth.uid()
    )
  );

-- 4. Políticas para Audio Clips
DROP POLICY IF EXISTS "Users can manage clips of their projects" ON public.audio_clips;
CREATE POLICY "Users can manage clips of their projects"
  ON public.audio_clips FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.tracks
      JOIN public.projects ON projects.id = tracks.project_id
      WHERE tracks.id = audio_clips.track_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tracks
      JOIN public.projects ON projects.id = tracks.project_id
      WHERE tracks.id = audio_clips.track_id
      AND projects.user_id = auth.uid()
    )
  );

-- 5. Políticas para Plugin Settings
DROP POLICY IF EXISTS "Users can manage plugin settings of their tracks" ON public.plugin_settings;
CREATE POLICY "Users can manage plugin settings of their tracks"
  ON public.plugin_settings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.tracks
      JOIN public.projects ON projects.id = tracks.project_id
      WHERE tracks.id = plugin_settings.track_id
      AND projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tracks
      JOIN public.projects ON projects.id = tracks.project_id
      WHERE tracks.id = plugin_settings.track_id
      AND projects.user_id = auth.uid()
    )
  );

-- 6. Políticas para VS Projects
DROP POLICY IF EXISTS "Users can manage own vs projects" ON public.vs_projects;
CREATE POLICY "Users can manage own vs projects"
  ON public.vs_projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 7. Políticas para VS Track Items
DROP POLICY IF EXISTS "Users can manage tracks of their vs projects" ON public.vs_track_items;
CREATE POLICY "Users can manage tracks of their vs projects"
  ON public.vs_track_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.vs_projects 
      WHERE vs_projects.id = vs_track_items.vs_project_id 
      AND vs_projects.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.vs_projects 
      WHERE vs_projects.id = vs_track_items.vs_project_id 
      AND vs_projects.user_id = auth.uid()
    )
  );

-- 8. Políticas para Plugin Presets
DROP POLICY IF EXISTS "Users can view presets" ON public.plugin_presets;
CREATE POLICY "Users can view presets"
  ON public.plugin_presets FOR SELECT
  USING (is_factory = TRUE OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own presets" ON public.plugin_presets;
CREATE POLICY "Users can manage own presets"
  ON public.plugin_presets FOR ALL
  USING (auth.uid() = user_id AND is_factory = FALSE)
  WITH CHECK (auth.uid() = user_id AND is_factory = FALSE);

-- =========================================================
-- TRIGGERS E FUNÇÕES AUTOMÁTICAS
-- =========================================================

-- 1. Criar perfil automaticamente após cadastro no Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 2. Atualizar campo updated_at automaticamente
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

DROP TRIGGER IF EXISTS update_projects_updated_at ON public.projects;
CREATE TRIGGER update_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

DROP TRIGGER IF EXISTS update_tracks_updated_at ON public.tracks;
CREATE TRIGGER update_tracks_updated_at
  BEFORE UPDATE ON public.tracks
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

DROP TRIGGER IF EXISTS update_audio_clips_updated_at ON public.audio_clips;
CREATE TRIGGER update_audio_clips_updated_at
  BEFORE UPDATE ON public.audio_clips
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

DROP TRIGGER IF EXISTS update_vs_projects_updated_at ON public.vs_projects;
CREATE TRIGGER update_vs_projects_updated_at
  BEFORE UPDATE ON public.vs_projects
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

DROP TRIGGER IF EXISTS update_plugin_presets_updated_at ON public.plugin_presets;
CREATE TRIGGER update_plugin_presets_updated_at
  BEFORE UPDATE ON public.plugin_presets
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

-- ---------------------------------------------------------
-- 9. USER_INSTRUMENTS (Instrumentos e Plugins VST / SoundFonts do Usuário)
-- Sincronizados a partir do Companion App local via scanner/inspeção
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_instruments (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('vst2', 'vst3', 'soundfont', 'sample_pack', 'custom')),
  category TEXT NOT NULL DEFAULT 'instrument' CHECK (category IN ('instrument', 'effect', 'synth', 'drums', 'other')),
  vendor TEXT DEFAULT '',
  version TEXT DEFAULT '1.0',
  unique_id TEXT DEFAULT '',
  file_name TEXT NOT NULL,
  file_path TEXT,
  file_size_bytes BIGINT DEFAULT 0,
  storage_path TEXT,
  storage_url TEXT,
  ui_schema JSONB NOT NULL DEFAULT '{"controls": [], "sections": []}'::jsonb,
  parameters JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_instruments_user_id ON public.user_instruments(user_id);
CREATE INDEX IF NOT EXISTS idx_user_instruments_format ON public.user_instruments(format);

ALTER TABLE public.user_instruments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own instruments" ON public.user_instruments;
CREATE POLICY "Users can manage own instruments"
  ON public.user_instruments FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS update_user_instruments_updated_at ON public.user_instruments;
CREATE TRIGGER update_user_instruments_updated_at
  BEFORE UPDATE ON public.user_instruments
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

-- =========================================================
-- CONFIGURAÇÃO DE BUCKETS DO SUPABASE STORAGE
-- =========================================================

-- Cria os buckets se não existirem
INSERT INTO storage.buckets (id, name, public)
VALUES 
  ('project-audio', 'project-audio', true),
  ('project-videos', 'project-videos', true),
  ('renders', 'renders', true),
  ('vs-tracks', 'vs-tracks', true),
  ('avatars', 'avatars', true),
  ('user-instruments', 'user-instruments', true)
ON CONFLICT (id) DO NOTHING;

-- Políticas de Storage para upload e download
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

DROP POLICY IF EXISTS "Authenticated Users Can Upload Audio" ON storage.objects;
CREATE POLICY "Authenticated Users Can Upload Audio"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id IN ('project-audio', 'renders', 'vs-tracks', 'avatars', 'user-instruments')
    AND auth.role() = 'authenticated'
  );

DROP POLICY IF EXISTS "Users Can Update Own Audio" ON storage.objects;
CREATE POLICY "Users Can Update Own Audio"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id IN ('project-audio', 'renders', 'vs-tracks', 'avatars', 'user-instruments')
    AND auth.role() = 'authenticated'
  );

DROP POLICY IF EXISTS "Users Can Delete Own Audio" ON storage.objects;
CREATE POLICY "Users Can Delete Own Audio"
  ON storage.objects FOR DELETE
  USING (
    bucket_id IN ('project-audio', 'renders', 'vs-tracks', 'avatars', 'user-instruments')
    AND auth.role() = 'authenticated'
  );

-- ==============================================================================
-- MIGRAÇÃO SUPABASE: Adicionar coluna 'project_data' na tabela 'projects'
-- Execute este script no SQL Editor do painel Supabase (https://supabase.com/dashboard)
-- ==============================================================================

-- 1. Adiciona a coluna project_data (JSONB) se ela ainda não existir
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS project_data JSONB DEFAULT '{}'::jsonb;

-- 2. Recarrega o cache de esquema da API REST (PostgREST) imediatamente
NOTIFY pgrst, 'reload schema';

-- Confirmação
COMMENT ON COLUMN public.projects.project_data IS 'Armazena snapshot serializado das pistas, clips e plugins da DAW';

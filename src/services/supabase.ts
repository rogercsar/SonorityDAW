import { createClient } from '@supabase/supabase-js';

export interface SupabaseStatus {
  configured: boolean;
  reason?: string;
  url?: string;
}

export const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  (import.meta.env as any).NEXT_PUBLIC_SUPABASE_URL ||
  '';

export const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (import.meta.env as any).NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  (import.meta.env as any).NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';

export function getSupabaseStatus(): SupabaseStatus {
  if (!supabaseUrl) {
    return { configured: false, reason: 'VITE_SUPABASE_URL não configurado.' };
  }

  if (!supabaseAnonKey) {
    return { configured: false, reason: 'VITE_SUPABASE_ANON_KEY não configurado.' };
  }

  if (!supabaseUrl.startsWith('https://')) {
    return { configured: false, reason: 'URL do Supabase inválida.' };
  }

  if (supabaseUrl.includes('demo-sonority-daw')) {
    return { configured: false, reason: 'URL do Supabase ainda é placeholder de demo.' };
  }

  return { configured: true, url: supabaseUrl };
}

export const isSupabaseConfigured = getSupabaseStatus().configured;

// Create with safe fallbacks so the app doesn't crash if env vars are missing
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  }
);

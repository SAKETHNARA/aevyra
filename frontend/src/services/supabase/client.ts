import {createClient, type SupabaseClient, type User} from '@supabase/supabase-js';

const viteEnv = (import.meta as ImportMeta & {env?: Record<string, string | undefined>}).env ?? {};
const supabaseUrl = viteEnv.VITE_SUPABASE_URL?.trim() ?? '';
const supabasePublishableKey =
  viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  viteEnv.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

/** One browser client. It is null when the optional cloud integration is not configured. */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true},
    })
  : null;

export interface SupabaseStatus {
  configured: boolean;
  provider: 'supabase';
  phaseNote: string;
}

export function getSupabaseStatus(): SupabaseStatus {
  return {
    configured: supabaseConfigured,
    provider: 'supabase',
    phaseNote: supabaseConfigured
      ? 'Supabase Auth is connected. Email confirmation remains required.'
      : 'Cloud sync is unavailable; Aevyra is using private guest storage on this device.',
  };
}

export function getUserDisplayName(user: User | null): string {
  const metadata = user?.user_metadata as Record<string, unknown> | undefined;
  const name = metadata?.display_name ?? metadata?.full_name ?? metadata?.name;
  return typeof name === 'string' && name.trim()
    ? name.trim()
    : user?.email?.split('@')[0] ?? 'Explorer';
}

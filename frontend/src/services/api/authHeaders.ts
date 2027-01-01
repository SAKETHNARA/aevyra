import {supabase} from '../supabase/client';

/**
 * Returns Authorization headers containing the active Supabase user access token
 * when a session is present. Returns an empty object when Supabase is not
 * configured or the user is signed out (backend endpoints respond HTTP 401).
 */
export async function getAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {...extra};
  if (!supabase) return headers;
  try {
    const {data} = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Let backend return HTTP 401 if session retrieval fails.
  }
  return headers;
}

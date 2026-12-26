import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import type {AuthChangeEvent, Session, User} from '@supabase/supabase-js';
import {getUserDisplayName, supabase, supabaseConfigured} from '../services/supabase/client';
import {getAuthRedirect, getGoogleAuthRedirectUrl} from '../services/auth/authContracts';
import {noteAuthIdentity} from './authRequestIdentity';

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  displayName: string | null;
  error: string | null;
  clearError: () => void;
  signIn: (email: string, password: string) => Promise<{ok: boolean; message: string}>;
  signUp: (name: string, email: string, password: string) => Promise<{ok: boolean; message: string}>;
  signInWithGoogle: (requestedPath?: string | null) => Promise<{ok: boolean; message: string}>;
  signOut: () => Promise<{ok: boolean; message: string}>;
  requestPasswordReset: (email: string) => Promise<{ok: boolean; message: string}>;
  updatePassword: (password: string) => Promise<{ok: boolean; message: string}>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Authentication request failed. Please try again.';
}

async function ensureUserProfile(user: User): Promise<string> {
  if (!supabase) return getUserDisplayName(user);
  const fallbackName = getUserDisplayName(user);
  const metadata = user.user_metadata as Record<string, unknown> | undefined;
  const avatarUrl = typeof metadata?.avatar_url === 'string'
    ? metadata.avatar_url
    : typeof metadata?.picture === 'string'
      ? metadata.picture
      : null;
  const {data: existingProfile, error: existingError} = await supabase
    .from('profiles')
    .select('preferences')
    .eq('id', user.id)
    .maybeSingle();
  if (existingError) throw existingError;
  const {data, error} = await supabase
    .from('profiles')
    .upsert(
      {id: user.id, email: user.email ?? null, display_name: fallbackName, updated_at: new Date().toISOString()},
      {onConflict: 'id'},
    )
    .select('display_name')
    .single();
  if (error) throw error;
  if (avatarUrl) {
    const preferences = existingProfile?.preferences && typeof existingProfile.preferences === 'object'
      ? existingProfile.preferences as Record<string, unknown>
      : {};
    const {error: avatarError} = await supabase
      .from('profiles')
      .update({preferences: {...preferences, avatar_url: avatarUrl}})
      .eq('id', user.id);
    if (avatarError) throw avatarError;
  }
  return typeof data?.display_name === 'string' && data.display_name.trim() ? data.display_name.trim() : fallbackName;
}

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [session, setSession] = useState<Session | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    let profileRequest = 0;
    let authEventReceived = false;
    const hydrateProfile = (nextUser: User | null) => {
      const request = ++profileRequest;
      if (!nextUser) {
        setDisplayName(null);
        return;
      }
      setDisplayName(getUserDisplayName(nextUser));
      void ensureUserProfile(nextUser)
        .then((name) => { if (active && request === profileRequest) setDisplayName(name); })
        .catch((profileError) => { if (active && request === profileRequest) setError(errorMessage(profileError)); });
    };
    const {data} = supabase.auth.onAuthStateChange((event: AuthChangeEvent, nextSession) => {
      if (!active) return;
      authEventReceived = true;
      noteAuthIdentity(nextSession?.user.id);
      setSession(nextSession);
      setLoading(false);
      hydrateProfile(nextSession?.user ?? null);
      if (event === 'SIGNED_OUT') setError(null);
    });
    void supabase.auth.getSession().then(({data: sessionData, error: sessionError}) => {
      if (!active || authEventReceived) return;
      if (sessionError) setError(errorMessage(sessionError));
      noteAuthIdentity(sessionData.session?.user.id);
      setSession(sessionData.session);
      hydrateProfile(sessionData.session?.user ?? null);
      setLoading(false);
    }).catch((sessionError: unknown) => {
      if (!active || authEventReceived) return;
      setError(errorMessage(sessionError));
      noteAuthIdentity(null);
      setSession(null);
      setDisplayName(null);
      setLoading(false);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return {ok: false, message: 'Cloud authentication is not configured; continue as Guest.'};
    setError(null);
    const {data, error: authError} = await supabase.auth.signInWithPassword({email: email.trim(), password});
    if (authError) { const message = errorMessage(authError); setError(message); return {ok: false, message}; }
    if (!data.session?.user) { const message = 'Authentication completed, but no session was returned. Please try again.'; setError(message); return {ok: false, message}; }
    noteAuthIdentity(data.session.user.id);
    setSession(data.session);
    return {ok: true, message: 'Signed in successfully.'};
  }, []);
  const signUp = useCallback(async (name: string, email: string, password: string) => {
    if (!supabase) return {ok: false, message: 'Cloud authentication is not configured; continue as Guest.'};
    setError(null);
    const {data, error: authError} = await supabase.auth.signUp({email: email.trim(), password, options: {data: {display_name: name.trim()}, emailRedirectTo: `${window.location.origin}/auth/callback`}});
    if (authError) { const message = errorMessage(authError); setError(message); return {ok: false, message}; }
    return {ok: true, message: data.session ? 'Account created and signed in.' : 'Account created. Check your email to confirm your account before signing in.'};
  }, []);
  const signInWithGoogle = useCallback(async (requestedPath?: string | null) => {
    if (!supabase) return {ok: false, message: 'Cloud authentication is not configured; continue as Guest.'};
    setError(null);
    const destination = getAuthRedirect(requestedPath);
    const redirectTo = getGoogleAuthRedirectUrl(window.location.origin, destination);
    const {error: authError} = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {redirectTo},
    });
    if (authError) {
      const message = errorMessage(authError);
      setError(message);
      return {ok: false, message};
    }
    return {ok: true, message: 'Redirecting to Google…'};
  }, []);
  const signOut = useCallback(async () => {
    if (!supabase) return {ok: true, message: 'Guest mode remains active.'};
    const {error: authError} = await supabase.auth.signOut();
    if (authError) { const message = errorMessage(authError); setError(message); return {ok: false, message}; }
    noteAuthIdentity(null);
    setSession(null);
    setDisplayName(null);
    return {ok: true, message: 'Signed out.'};
  }, []);
  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return {ok: false, message: 'Cloud authentication is not configured.'};
    const {error: authError} = await supabase.auth.resetPasswordForEmail(email.trim(), {redirectTo: `${window.location.origin}/reset-password`});
    if (authError) { const message = errorMessage(authError); setError(message); return {ok: false, message}; }
    return {ok: true, message: 'If that account exists, a password-recovery email has been sent.'};
  }, []);
  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) return {ok: false, message: 'Cloud authentication is not configured.'};
    const {error: authError} = await supabase.auth.updateUser({password});
    if (authError) { const message = errorMessage(authError); setError(message); return {ok: false, message}; }
    return {ok: true, message: 'Password updated successfully.'};
  }, []);

  const value = useMemo<AuthContextValue>(() => ({configured: supabaseConfigured, loading, session, user: session?.user ?? null, displayName, error, clearError, signIn, signUp, signInWithGoogle, signOut, requestPasswordReset, updatePassword}), [clearError, displayName, error, loading, requestPasswordReset, session, signIn, signInWithGoogle, signOut, signUp, updatePassword]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

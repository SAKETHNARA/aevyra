import type {ReactNode} from 'react';
import {Navigate, useLocation} from 'react-router-dom';
import {useAuth} from '../../store/authStore';
import {CinematicBackground, GlassPanel, GlassSkeleton} from '../glass';

function AuthSessionLoadingFallback() {
  return (
    <CinematicBackground>
      <div
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6"
        role="status"
        aria-live="polite"
        aria-label="Checking authentication status"
      >
        <GlassPanel variant="medium" className="space-y-4">
          <GlassSkeleton className="h-5 w-40" />
          <GlassSkeleton className="h-10 w-72" />
          <GlassSkeleton className="h-4 w-full max-w-md" />
        </GlassPanel>
      </div>
    </CinematicBackground>
  );
}

/**
 * Enforces account-only access for protected platform routes.
 * Waits for Supabase session hydration before redirecting so refreshes
 * never bounce authenticated users back to /login.
 */
export function RequireAuth({children}: {children: ReactNode}) {
  const {user, loading} = useAuth();
  const location = useLocation();

  if (loading) {
    return <AuthSessionLoadingFallback />;
  }

  if (!user) {
    const requestedPath = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(requestedPath)}`}
        replace
      />
    );
  }

  return <>{children}</>;
}

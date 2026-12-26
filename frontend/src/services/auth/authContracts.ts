export function getAuthRedirect(requestedPath: string | null | undefined): string {
  if (requestedPath && requestedPath.startsWith('/') && !requestedPath.startsWith('//')) return requestedPath;
  return '/dashboard';
}

export function getGoogleAuthRedirectUrl(origin: string, requestedPath: string | null | undefined): string {
  return `${origin}/auth/callback?redirect=${encodeURIComponent(getAuthRedirect(requestedPath))}`;
}

export function getAccountInitials(displayName: string | null | undefined, email: string | null | undefined): string {
  const source = displayName?.trim() || email?.split('@')[0] || 'Guest Explorer';
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

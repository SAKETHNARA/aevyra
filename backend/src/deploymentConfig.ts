const LOCAL_FRONTEND_ORIGINS = ['http://127.0.0.1:3000', 'http://localhost:3000'];

export function normalizeOrigin(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = new URL(value.trim());
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return undefined;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function allowedOrigins(frontendOrigin: unknown, isProduction: boolean): string[] {
  const configured = normalizeOrigin(frontendOrigin);
  if (isProduction) return configured ? [configured] : [];
  return [...new Set([...LOCAL_FRONTEND_ORIGINS, ...(configured ? [configured] : [])])];
}

export function isAllowedOrigin(origin: unknown, frontendOrigin: unknown, isProduction: boolean): boolean {
  if (typeof origin !== 'string' || !origin.trim()) return true;
  return allowedOrigins(frontendOrigin, isProduction).includes(origin.trim());
}

export function frontendCallbackUrl(path: string, frontendOrigin: unknown, isProduction: boolean): string | undefined {
  const safePath = path.startsWith('/') && !path.startsWith('//') ? path : '/memories';
  const origin = normalizeOrigin(frontendOrigin) || (!isProduction ? 'http://127.0.0.1:3000' : undefined);
  if (!origin) return undefined;
  return new URL(safePath, `${origin}/`).toString();
}

export function listenHost(isProduction: boolean): string {
  return isProduction ? '0.0.0.0' : '127.0.0.1';
}

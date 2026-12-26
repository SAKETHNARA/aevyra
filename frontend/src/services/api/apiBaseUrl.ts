interface ViteRuntimeEnv {
  PROD?: boolean;
  VITE_API_BASE_URL?: string;
}

const runtimeEnv = ((import.meta as ImportMeta & {env?: ViteRuntimeEnv}).env ?? {});

export function normalizeApiBaseUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = new URL(value.trim());
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return undefined;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function resolveApiBaseUrl(configuredValue: unknown, isProduction: boolean): string {
  const normalized = normalizeApiBaseUrl(configuredValue);
  if (normalized) return normalized;
  if (isProduction) throw new Error('Aevyra backend URL is not configured for this production deployment.');
  return '';
}

export function createApiUrl(path: string, configuredValue: unknown, isProduction: boolean): string {
  if (!path.startsWith('/api/')) throw new Error('Aevyra API paths must start with /api/.');
  const base = resolveApiBaseUrl(configuredValue, isProduction);
  return base ? `${base}${path}` : path;
}

export function apiUrl(path: string): string {
  return createApiUrl(path, runtimeEnv.VITE_API_BASE_URL, runtimeEnv.PROD === true);
}

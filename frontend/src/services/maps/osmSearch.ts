import {apiUrl} from '../api/apiBaseUrl';
import {getAuthHeaders} from '../api/authHeaders';
import type {DestinationSearchResponse, DestinationSearchResult} from '../../../../shared/geocodingContracts';

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 32;

export type OSMSearchErrorKind = 'invalid' | 'rate_limited' | 'unavailable' | 'timeout' | 'not_found';

export class OSMSearchError extends Error {
  readonly kind: OSMSearchErrorKind;

  constructor(kind: OSMSearchErrorKind, message: string) {
    super(message);
    this.name = 'OSMSearchError';
    this.kind = kind;
  }
}

const cache = new Map<string, {results: DestinationSearchResult[]; expiresAt: number}>();
const inFlight = new Map<string, Promise<DestinationSearchResult[]>>();
let searchEndpointMissing = false;

function normalizedKey(query: string): string {
  return query.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function normalizeOSMSearchQuery(query: string): string {
  const normalized = query.replace(/\s+/g, ' ').trim();
  if (normalized.length < 2 || normalized.length > 120 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new OSMSearchError('invalid', 'Search must contain 2 to 120 visible characters.');
  }
  return normalized;
}

export async function searchOSMDestinations(query: string, signal?: AbortSignal): Promise<DestinationSearchResult[]> {
  const normalized = normalizeOSMSearchQuery(query);
  if (searchEndpointMissing) {
    throw new OSMSearchError('not_found', 'Live destination search is not available on this server yet.');
  }
  const key = normalizedKey(normalized);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  if (cached) cache.delete(key);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const request = (async () => {
    let response: Response;
    try {
      const headers = await getAuthHeaders({Accept: 'application/json'});
      response = await fetch(`${apiUrl('/api/places/search')}?q=${encodeURIComponent(normalized)}`, {headers, signal});
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new OSMSearchError('timeout', 'Destination search timed out. Please try again.');
    }
    let payload: Partial<DestinationSearchResponse> & {error?: unknown; status?: unknown} = {};
    try { payload = await response.json(); } catch { /* sanitized below */ }
    if (!response.ok) {
      const message = typeof payload.error === 'string' ? payload.error : 'Destination search is temporarily unavailable.';
      if (response.status === 404) {
        searchEndpointMissing = true;
        throw new OSMSearchError('not_found', 'Live destination search is not available on this server yet.');
      }
      if (response.status === 400) throw new OSMSearchError('invalid', message);
      if (response.status === 429) throw new OSMSearchError('rate_limited', message);
      if (response.status === 504) throw new OSMSearchError('timeout', message);
      throw new OSMSearchError('unavailable', message);
    }
    if (payload.provider !== 'nominatim' || !Array.isArray(payload.results)) {
      throw new OSMSearchError('unavailable', 'Destination search returned an invalid response.');
    }
    const results = payload.results.slice(0, 8);
    cache.set(key, {results, expiresAt: Date.now() + CACHE_TTL_MS});
    while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    return results;
  })();
  inFlight.set(key, request);
  try {
    return await request;
  } finally {
    inFlight.delete(key);
  }
}

const reverseCache = new Map<string, {result: DestinationSearchResult | null; expiresAt: number}>();
const reverseInFlight = new Map<string, Promise<DestinationSearchResult | null>>();
let reverseEndpointMissing = false;

export async function reverseGeocodeIndia(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<DestinationSearchResult | null> {
  if (reverseEndpointMissing) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = reverseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  if (cached) reverseCache.delete(key);
  const existing = reverseInFlight.get(key);
  if (existing) return existing;

  const request = (async (): Promise<DestinationSearchResult | null> => {
    const timeoutController = new AbortController();
    const timer = globalThis.setTimeout(() => timeoutController.abort(), 8_000);
    const onAbort = () => timeoutController.abort();
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      const headers = await getAuthHeaders({Accept: 'application/json'});
      const response = await fetch(
        `${apiUrl('/api/places/reverse')}?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`,
        {headers, signal: timeoutController.signal},
      );
      if (response.status === 404) {
        reverseEndpointMissing = true;
        return null;
      }
      if (!response.ok) return null;
      const payload = (await response.json().catch(() => null)) as {result?: DestinationSearchResult | null} | null;
      const result = payload?.result ?? null;
      reverseCache.set(key, {result, expiresAt: Date.now() + CACHE_TTL_MS * 2});
      while (reverseCache.size > CACHE_LIMIT) reverseCache.delete(reverseCache.keys().next().value as string);
      return result;
    } catch {
      return null;
    } finally {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  })().finally(() => reverseInFlight.delete(key));

  reverseInFlight.set(key, request);
  return request;
}

export function getCachedOSMDestinations(): DestinationSearchResult[] {
  const now = Date.now();
  const collected: DestinationSearchResult[] = [];
  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt > now) {
      collected.push(...entry.results);
    } else {
      cache.delete(key);
    }
  }
  return collected;
}

export function clearOSMSearchCache(): void {
  cache.clear();
  reverseCache.clear();
  searchEndpointMissing = false;
  reverseEndpointMissing = false;
}

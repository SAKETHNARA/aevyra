import {apiUrl} from '../api/apiBaseUrl';
import type {DestinationSearchResponse, DestinationSearchResult} from '../../../../shared/geocodingContracts';

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 32;

export type OSMSearchErrorKind = 'invalid' | 'rate_limited' | 'unavailable' | 'timeout';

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
  const key = normalizedKey(normalized);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.results;
  if (cached) cache.delete(key);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const request = (async () => {
    let response: Response;
    try {
      response = await fetch(`${apiUrl('/api/places/search')}?q=${encodeURIComponent(normalized)}`, {signal});
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new OSMSearchError('timeout', 'Destination search timed out. Please try again.');
    }
    let payload: Partial<DestinationSearchResponse> & {error?: unknown; status?: unknown} = {};
    try { payload = await response.json(); } catch { /* sanitized below */ }
    if (!response.ok) {
      const message = typeof payload.error === 'string' ? payload.error : 'Destination search is temporarily unavailable.';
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

export function clearOSMSearchCache(): void {
  cache.clear();
}

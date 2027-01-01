import {apiUrl} from '../api/apiBaseUrl';
import {getAuthHeaders} from '../api/authHeaders';
import {sanitizeHttpUrl} from '../../utils/common';
import type {NearbyAnchor, NearbyAttraction, NearbyCategoryId} from '../../types';
import type {NearbySearchResponse, NearbySearchResult} from '../../../../shared/nearbyContracts';

export type OsmNearbyErrorKind = 'invalid' | 'rate_limited' | 'timeout' | 'unavailable';

export class OsmNearbySearchError extends Error {
  readonly kind: OsmNearbyErrorKind;
  readonly retryAfterSeconds?: number;

  constructor(kind: OsmNearbyErrorKind, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'OsmNearbySearchError';
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface OsmNearbySearchOptions {
  anchor: Pick<NearbyAnchor, 'lat' | 'lng'>;
  radiusKm: number;
  category: NearbyCategoryId;
  signal?: AbortSignal;
}

const cache = new Map<string, {attractions: NearbyAttraction[]; expiresAt: number}>();
const inFlight = new Map<string, Promise<NearbyAttraction[]>>();
const CACHE_TTL_MS = 5 * 60_000;

function cacheKey({anchor, radiusKm, category}: OsmNearbySearchOptions): string {
  return `${anchor.lat.toFixed(4)}|${anchor.lng.toFixed(4)}|${radiusKm.toFixed(1)}|${category}`;
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asCategory(value: string): NearbyCategoryId {
  const categories: NearbyCategoryId[] = [
    'all', 'historical', 'temples_spiritual', 'mountains_hills', 'beaches', 'waterfalls',
    'forests_wildlife', 'museums', 'adventure', 'theme_parks', 'gardens_parks', 'shopping',
    'local_food', 'cultural', 'scenic_viewpoints', 'camping', 'festivals_events', 'hidden_gems',
  ];
  return categories.includes(value as NearbyCategoryId) ? value as NearbyCategoryId : 'all';
}

function toAttraction(result: NearbySearchResult): NearbyAttraction {
  const osmUrl = `https://www.openstreetmap.org/${result.providerRef}`;
  const address = result.formattedAddress || [result.city, result.district, result.state, result.postcode]
    .filter(Boolean).join(', ') || 'Address not provided by OpenStreetMap';
  const isWikiFallback = Boolean(result.alternativeName && /wikipedia geosearch/i.test(result.alternativeName));
  return {
    id: result.id,
    name: result.name,
    formattedAddress: address,
    lat: result.lat,
    lng: result.lng,
    distanceKm: result.distanceKm,
    categoryLabel: result.subcategory ? `${result.category} · ${result.subcategory}` : result.category,
    matchedCategories: result.matchedCategories.map(asCategory),
    types: result.subcategory ? [result.subcategory] : [],
    openingHours: result.openingHours ? [result.openingHours] : undefined,
    shortDescription: isWikiFallback
      ? result.alternativeName
      : result.alternativeName ? `Also mapped as ${result.alternativeName}.` : undefined,
    googleMapsUrl: osmUrl,
    websiteUrl: sanitizeHttpUrl(result.website),
    nationalPhoneNumber: readText(result.phone),
    source: 'osm',
    detailsLoaded: true,
    externalMapUrl: isWikiFallback && result.website ? result.website : osmUrl,
    externalMapLabel: isWikiFallback ? 'Wikipedia' : 'OpenStreetMap',
    sourceAttribution: isWikiFallback
      ? 'Wikipedia Geosearch (CC BY-SA) — fallback source'
      : result.attribution,
    osmType: result.osmType,
    osmId: result.osmId,
    alternativeName: result.alternativeName,
    subcategory: result.subcategory,
  };
}

async function request(options: OsmNearbySearchOptions): Promise<NearbyAttraction[]> {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
  const url = new URL(apiUrl('/api/places/nearby'), origin);
  url.searchParams.set('lat', String(options.anchor.lat));
  url.searchParams.set('lon', String(options.anchor.lng));
  url.searchParams.set('radiusKm', String(options.radiusKm));
  url.searchParams.set('category', options.category);
  const timeoutController = new AbortController();
  const timeoutId = globalThis.setTimeout(() => timeoutController.abort(), 12_000);
  const onCallerAbort = () => timeoutController.abort();
  options.signal?.addEventListener('abort', onCallerAbort, {once: true});
  let response: Response;
  try {
    const headers = await getAuthHeaders({Accept: 'application/json'});
    response = await fetch(url.toString(), {headers, signal: timeoutController.signal});
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    if (timeoutController.signal.aborted) {
      throw new OsmNearbySearchError('timeout', 'Nearby discovery timed out. Please retry.');
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new OsmNearbySearchError('unavailable', 'OpenStreetMap nearby discovery is unavailable right now.');
  } finally {
    globalThis.clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }
  let payload: unknown;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    const body = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    const status = readText(body.status);
    if (response.status === 429 || status === 'UPSTREAM_RATE_LIMITED') {
      const retryAfter = Number(response.headers.get('retry-after'));
      throw new OsmNearbySearchError('rate_limited', 'Nearby discovery is rate limited. Please retry shortly.', Number.isFinite(retryAfter) ? retryAfter : undefined);
    }
    if (response.status === 504 || status === 'UPSTREAM_TIMEOUT') throw new OsmNearbySearchError('timeout', 'Nearby discovery timed out. Please retry.');
    if (response.status === 400 || status === 'INVALID_QUERY') throw new OsmNearbySearchError('invalid', readText(body.error) || 'Nearby discovery request was invalid.');
    throw new OsmNearbySearchError('unavailable', readText(body.error) || 'OpenStreetMap nearby discovery is unavailable right now.');
  }
  const result = payload as Partial<NearbySearchResponse> | null;
  if (result?.provider !== 'overpass' || !Array.isArray(result.results)) throw new OsmNearbySearchError('unavailable', 'Nearby discovery returned an invalid response.');
  return result.results.map(toAttraction);
}

export function searchOsmNearby(options: OsmNearbySearchOptions): Promise<NearbyAttraction[]> {
  const key = cacheKey(options);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve([...cached.attractions]);
  if (cached) cache.delete(key);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = request(options).then((attractions) => {
    cache.set(key, {attractions, expiresAt: Date.now() + CACHE_TTL_MS});
    return [...attractions];
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

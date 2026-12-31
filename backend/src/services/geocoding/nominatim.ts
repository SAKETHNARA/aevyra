import {OSM_ATTRIBUTION, type DestinationSearchResponse, type DestinationSearchResult, type GeocodingBoundingBox} from '../../../../shared/geocodingContracts.ts';

export const DEFAULT_NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const DEFAULT_USER_AGENT = 'Aevyra Destination Search/1.0 (+https://aevyra-avs.pages.dev)';
const DEFAULT_INTERVAL_MS = 1_000;
const DEFAULT_QUEUE_LIMIT = 8;
const DEFAULT_MAX_WAIT_MS = 8_000;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_CACHE_LIMIT = 64;
const DEFAULT_COOLDOWN_MS = 30_000;
const MAX_RESULTS = 8;
const INDIA_BOUNDS = {south: 6, north: 37.5, west: 68, east: 98};

function trustedConfiguredEndpoint(): string {
  const configured = process.env.NOMINATIM_ENDPOINT?.trim();
  if (!configured) return DEFAULT_NOMINATIM_ENDPOINT;
  try {
    const parsed = new URL(configured);
    const allowedHosts = new Set(
      (process.env.NOMINATIM_ALLOWED_HOSTS ?? 'nominatim.openstreetmap.org')
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean),
    );
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/search' || !allowedHosts.has(parsed.hostname.toLowerCase())) {
      return DEFAULT_NOMINATIM_ENDPOINT;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_NOMINATIM_ENDPOINT;
  }
}

export type NominatimSearchErrorCode =
  | 'INVALID_QUERY'
  | 'QUEUE_FULL'
  | 'QUEUE_TIMEOUT'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_RESPONSE';

export class NominatimSearchError extends Error {
  readonly code: NominatimSearchErrorCode;
  readonly retryAfterMs?: number;

  constructor(code: NominatimSearchErrorCode, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'NominatimSearchError';
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export function normalizeSearchQuery(value: unknown): string {
  if (typeof value !== 'string') throw new NominatimSearchError('INVALID_QUERY', 'A destination search query is required.');
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length < 2 || normalized.length > 120 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new NominatimSearchError('INVALID_QUERY', 'Search must contain 2 to 120 visible characters.');
  }
  return normalized;
}

function finiteCoordinate(value: unknown, min: number, max: number): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

function boundingBox(raw: unknown): GeocodingBoundingBox | undefined {
  if (!Array.isArray(raw) || raw.length < 4) return undefined;
  const south = finiteCoordinate(raw[0], -90, 90);
  const north = finiteCoordinate(raw[1], -90, 90);
  const west = finiteCoordinate(raw[2], -180, 180);
  const east = finiteCoordinate(raw[3], -180, 180);
  if (south === undefined || north === undefined || west === undefined || east === undefined) return undefined;
  if (south > north || west > east) return undefined;
  return {south, north, west, east};
}

function categoryLabel(raw: Record<string, unknown>): string {
  const type = typeof raw.type === 'string' ? raw.type : '';
  const category = typeof raw.category === 'string' ? raw.category : '';
  const source = type || category || 'place';
  return source.replace(/[_-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

function normalizeResult(raw: unknown): DestinationSearchResult | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const item = raw as Record<string, unknown>;
  const osmType = typeof item.osm_type === 'string' ? item.osm_type.toLowerCase() : '';
  const osmId = typeof item.osm_id === 'number' || typeof item.osm_id === 'string' ? String(item.osm_id).trim() : '';
  const lat = finiteCoordinate(item.lat, -90, 90);
  const lng = finiteCoordinate(item.lon, -180, 180);
  const displayName = typeof item.display_name === 'string' ? item.display_name.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  const address = item.address && typeof item.address === 'object' && !Array.isArray(item.address)
    ? item.address as Record<string, unknown>
    : undefined;
  const countryCode = typeof address?.country_code === 'string' ? address.country_code.toLowerCase() : '';
  if (!['node', 'way', 'relation'].includes(osmType) || !/^\d+$/.test(osmId) || !displayName || lat === undefined || lng === undefined) return undefined;
  if (countryCode !== 'in' || lat < INDIA_BOUNDS.south || lat > INDIA_BOUNDS.north || lng < INDIA_BOUNDS.west || lng > INDIA_BOUNDS.east) return undefined;

  const readAddress = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = address?.[key];
      if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 120);
    }
    return undefined;
  };
  const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 160) : displayName.split(',')[0]?.trim().slice(0, 160);
  if (!name) return undefined;
  const id = `osm:${osmType}/${osmId}`;
  return {
    id,
    provider: 'osm',
    providerRef: `${osmType}/${osmId}`,
    name,
    formattedAddress: displayName,
    city: readAddress('city', 'town', 'village', 'municipality', 'hamlet'),
    district: readAddress('county', 'district', 'city_district'),
    state: readAddress('state', 'state_district'),
    country: 'India',
    lat,
    lng,
    boundingBox: boundingBox(item.boundingbox),
    category: categoryLabel(item),
    attribution: OSM_ATTRIBUTION,
  };
}

interface NominatimSearchOptions {
  endpoint?: string;
  userAgent?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  intervalMs?: number;
  queueLimit?: number;
  maxWaitMs?: number;
  timeoutMs?: number;
  cacheTtlMs?: number;
  cacheLimit?: number;
  cooldownMs?: number;
}

interface QueueItem {
  query: string;
  resolve: (value: DestinationSearchResponse) => void;
  reject: (error: unknown) => void;
  queuedAt: number;
}

export function createNominatimSearchService(options: NominatimSearchOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const endpoint = options.endpoint ?? trustedConfiguredEndpoint();
  const userAgent = options.userAgent ?? process.env.NOMINATIM_USER_AGENT ?? DEFAULT_USER_AGENT;
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const queueLimit = options.queueLimit ?? DEFAULT_QUEUE_LIMIT;
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const cacheLimit = options.cacheLimit ?? DEFAULT_CACHE_LIMIT;
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const cache = new Map<string, {value: DestinationSearchResponse; expiresAt: number}>();
  const inFlight = new Map<string, Promise<DestinationSearchResponse>>();
  const queue: QueueItem[] = [];
  let processing = false;
  let lastRequestAt = Number.NEGATIVE_INFINITY;
  let cooldownUntil = 0;

  const processQueue = async (): Promise<void> => {
    if (processing) return;
    processing = true;
    try {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        const waitFor = Math.max(0, lastRequestAt + intervalMs - now());
        if (waitFor > 0) await sleep(waitFor);
        if (now() - item.queuedAt > maxWaitMs) {
          item.reject(new NominatimSearchError('QUEUE_TIMEOUT', 'Destination search is busy. Please retry shortly.'));
          continue;
        }
        lastRequestAt = now();
        try {
          const url = new URL(endpoint);
          url.search = new URLSearchParams({q: item.query, format: 'jsonv2', addressdetails: '1', countrycodes: 'in', limit: String(MAX_RESULTS), dedupe: '1'}).toString();
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), timeoutMs);
          let response: Response;
          try {
            response = await fetchImpl(url.toString(), {
              headers: {Accept: 'application/json', 'User-Agent': userAgent, Referer: 'https://aevyra-avs.pages.dev/'},
              signal: controller.signal,
            });
          } catch (error) {
            if (controller.signal.aborted) throw new NominatimSearchError('UPSTREAM_TIMEOUT', 'Destination search timed out.');
            throw new NominatimSearchError('UPSTREAM_UNAVAILABLE', 'Destination search is temporarily unavailable.');
          } finally {
            clearTimeout(timeout);
          }
          if (response.status === 429) {
            const retryAfter = Number(response.headers.get('retry-after'));
            const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1_000, 120_000) : cooldownMs;
            cooldownUntil = now() + Math.max(cooldownMs, retryAfterMs);
            throw new NominatimSearchError('UPSTREAM_RATE_LIMITED', 'Destination search is rate limited. Please retry shortly.', retryAfterMs);
          }
          if (!response.ok) throw new NominatimSearchError('UPSTREAM_UNAVAILABLE', 'Destination search is temporarily unavailable.');
          let payload: unknown;
          try { payload = await response.json(); } catch { throw new NominatimSearchError('INVALID_RESPONSE', 'Destination search returned an invalid response.'); }
          if (!Array.isArray(payload)) throw new NominatimSearchError('INVALID_RESPONSE', 'Destination search returned an invalid response.');
          const results = payload.map(normalizeResult).filter((result): result is DestinationSearchResult => Boolean(result)).slice(0, MAX_RESULTS);
          const value: DestinationSearchResponse = {provider: 'nominatim', query: item.query, results, attribution: OSM_ATTRIBUTION};
          cache.set(item.query.toLowerCase(), {value, expiresAt: now() + cacheTtlMs});
          while (cache.size > cacheLimit) cache.delete(cache.keys().next().value as string);
          item.resolve(value);
        } catch (error) {
          item.reject(error);
        }
      }
    } finally {
      processing = false;
    }
  };

  const search = (rawQuery: unknown): Promise<DestinationSearchResponse> => {
    const query = normalizeSearchQuery(rawQuery);
    const key = query.toLowerCase();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now()) return Promise.resolve({...cached.value});
    if (cached) cache.delete(key);
    if (now() < cooldownUntil) return Promise.reject(new NominatimSearchError('UPSTREAM_RATE_LIMITED', 'Destination search is rate limited. Please retry shortly.', cooldownUntil - now()));
    const existing = inFlight.get(key);
    if (existing) return existing;
    if (queue.length >= queueLimit) return Promise.reject(new NominatimSearchError('QUEUE_FULL', 'Destination search is busy. Please retry shortly.'));
    const promise = new Promise<DestinationSearchResponse>((resolve, reject) => {
      queue.push({query, resolve, reject, queuedAt: now()});
      void processQueue();
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };

  return {search, normalizeQuery: normalizeSearchQuery};
}

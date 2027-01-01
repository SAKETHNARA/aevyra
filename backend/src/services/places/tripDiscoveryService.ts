import {
  OSM_ATTRIBUTION,
  type DestinationSearchResponse,
  type DestinationSearchResult,
} from '../../../../shared/geocodingContracts.ts';
import {
  OSM_NEARBY_ATTRIBUTION,
  type NearbySearchCategory,
  type NearbySearchResponse,
  type NearbySearchResult,
} from '../../../../shared/nearbyContracts.ts';
import {type PlaceCandidate} from '../../../../shared/tripPlannerContracts.ts';
import {NominatimSearchError, createNominatimSearchService, normalizeSearchQuery} from '../geocoding/nominatim.ts';
import {OverpassNearbyError, createOverpassNearbyService} from './overpassNearby.ts';

const DISCOVERY_SCHEMA_VERSION = 'f5.stage2.v1' as const;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 40;
const DEFAULT_RADIUS_KM = 25;
const MAX_RADIUS_KM = 100;
const MAX_ANCHORS = 2;
const DISCOVERY_CACHE_TTL_MS = 10 * 60_000;
const DISCOVERY_CACHE_LIMIT = 128;
const VALID_CATEGORIES = new Set<NearbySearchCategory>([
  'all',
  'historical',
  'temples_spiritual',
  'mountains_hills',
  'beaches',
  'waterfalls',
  'forests_wildlife',
  'museums',
  'adventure',
  'theme_parks',
  'gardens_parks',
  'shopping',
  'local_food',
  'cultural',
  'scenic_viewpoints',
  'camping',
  'festivals_events',
  'hidden_gems',
]);

export type TripDiscoveryProvenance = 'verified' | 'estimated' | 'unavailable';
export type TripDiscoveryUpstreamStatus =
  | 'ok'
  | 'empty'
  | 'partial'
  | 'rate_limited'
  | 'timeout'
  | 'unavailable'
  | 'invalid'
  | 'not_requested';

/** A Stage 1 PlaceCandidate with discovery-only source and uncertainty metadata. */
export interface TripDiscoveryCandidate extends PlaceCandidate {
  provenance: TripDiscoveryProvenance;
  /** All provider references merged when Nominatim and Overpass resolve the same place. */
  sourceIds: string[];
}

export interface TripDiscoveryRequest {
  query: unknown;
  limit?: unknown;
  radiusKm?: unknown;
  category?: unknown;
}

export interface TripDiscoveryResponse {
  schemaVersion: typeof DISCOVERY_SCHEMA_VERSION;
  query: string;
  candidates: TripDiscoveryCandidate[];
  attribution: string[];
  warnings: string[];
  upstream: {
    nominatim: TripDiscoveryUpstreamStatus;
    overpass: TripDiscoveryUpstreamStatus;
  };
}

export class TripDiscoveryInputError extends Error {
  readonly code = 'INVALID_QUERY' as const;

  constructor(message: string) {
    super(message);
    this.name = 'TripDiscoveryInputError';
  }
}

type NominatimClient = Pick<ReturnType<typeof createNominatimSearchService>, 'search'>;
type OverpassClient = Pick<ReturnType<typeof createOverpassNearbyService>, 'search'>;

export interface TripDiscoveryServiceOptions {
  nominatim?: NominatimClient;
  overpass?: OverpassClient;
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new TripDiscoveryInputError(`${label} must be between ${min} and ${max}.`);
  }
  return parsed;
}

function normalizeCategory(value: unknown): NearbySearchCategory {
  if (value === undefined || value === null || value === '') return 'all';
  if (typeof value === 'string' && VALID_CATEGORIES.has(value as NearbySearchCategory)) return value as NearbySearchCategory;
  throw new TripDiscoveryInputError('Category is not supported for India-wide place discovery.');
}

function coordinateKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

function sourceKey(source: PlaceCandidate['source'], sourceId: string): string {
  return `${source}:${sourceId.trim().toLowerCase()}`;
}

function candidateId(candidate: Pick<PlaceCandidate, 'source' | 'sourceId' | 'lat' | 'lon'>): string {
  return `trip-place:${coordinateKey(candidate.lat, candidate.lon)}:${candidate.source}:${candidate.sourceId.toLowerCase()}`;
}

function mapNominatim(result: DestinationSearchResult): TripDiscoveryCandidate {
  const base: PlaceCandidate = {
    id: '',
    source: 'nominatim',
    sourceId: result.providerRef,
    name: result.name,
    lat: result.lat,
    lon: result.lng,
    category: result.category || 'unknown',
    attribution: result.attribution || OSM_ATTRIBUTION,
    verifiedHours: null,
    estimatedTicketInr: null,
    confidence: 0.6,
  };
  return {
    ...base,
    id: candidateId(base),
    provenance: 'estimated',
    sourceIds: [base.sourceId],
  };
}

function mapOverpass(result: NearbySearchResult): TripDiscoveryCandidate {
  const base: PlaceCandidate = {
    id: '',
    source: 'overpass',
    sourceId: result.providerRef,
    name: result.name,
    lat: result.lat,
    lon: result.lng,
    category: result.subcategory || result.category || 'unknown',
    attribution: result.attribution || OSM_NEARBY_ATTRIBUTION,
    verifiedHours: result.openingHours ?? null,
    estimatedTicketInr: null,
    confidence: 0.75,
  };
  return {
    ...base,
    id: candidateId(base),
    provenance: 'verified',
    sourceIds: [base.sourceId],
  };
}

function provenanceRank(value: TripDiscoveryProvenance): number {
  return value === 'verified' ? 2 : value === 'estimated' ? 1 : 0;
}

function mergeCandidates(left: TripDiscoveryCandidate, right: TripDiscoveryCandidate): TripDiscoveryCandidate {
  const preferred = provenanceRank(right.provenance) > provenanceRank(left.provenance) ? right : left;
  const sourceIds = [...new Set([...left.sourceIds, ...right.sourceIds])].sort();
  const attributions = [...new Set([left.attribution, right.attribution].filter(Boolean))];
  return {
    ...preferred,
    id: preferred.id,
    attribution: attributions.join('; '),
    sourceIds,
    confidence: Math.max(left.confidence, right.confidence),
  };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeNameForDedupe(name: string): string {
  return name
    .toLowerCase()
    .replace(/,.*$/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deduplicates cross-provider candidates by:
 * 1) Stable provider reference (`source:sourceId`)
 * 2) Normalized coordinate (`toFixed(4)`)
 * 3) Normalized name + geographic proximity (<= 0.5 km; never name alone)
 */
export function deduplicateTripDiscoveryCandidates(candidates: TripDiscoveryCandidate[]): TripDiscoveryCandidate[] {
  const byKey = new Map<string, TripDiscoveryCandidate>();
  const coordinateToKey = new Map<string, string>();

  for (const candidate of candidates) {
    const providerKey = sourceKey(candidate.source, candidate.sourceId);
    const coordinate = coordinateKey(candidate.lat, candidate.lon);
    let existingKey = byKey.has(providerKey) ? providerKey : coordinateToKey.get(coordinate);

    if (!existingKey) {
      const normName = normalizeNameForDedupe(candidate.name);
      if (normName) {
        for (const [k, existing] of byKey.entries()) {
          const existingNorm = normalizeNameForDedupe(existing.name);
          if (!existingNorm) continue;
          const distKm = haversineKm(existing.lat, existing.lon, candidate.lat, candidate.lon);
          if (
            distKm <= 0.5 &&
            (normName === existingNorm || normName.includes(existingNorm) || existingNorm.includes(normName))
          ) {
            existingKey = k;
            break;
          }
        }
      }
    }

    if (existingKey) {
      const merged = mergeCandidates(byKey.get(existingKey)!, candidate);
      byKey.set(existingKey, merged);
      coordinateToKey.set(coordinate, existingKey);
      continue;
    }
    byKey.set(providerKey, candidate);
    coordinateToKey.set(coordinate, providerKey);
  }

  return [...byKey.values()];
}

function upstreamStatus(error: unknown): TripDiscoveryUpstreamStatus {
  const code = error instanceof NominatimSearchError || error instanceof OverpassNearbyError ? error.code : '';
  if (code === 'UPSTREAM_RATE_LIMITED') return 'rate_limited';
  if (code === 'UPSTREAM_TIMEOUT' || code === 'QUEUE_TIMEOUT') return 'timeout';
  if (code === 'INVALID_RESPONSE') return 'invalid';
  return 'unavailable';
}

function warningFor(label: string, error: unknown): string {
  const status = upstreamStatus(error);
  if (status === 'rate_limited') return `${label} is rate limited; retry later.`;
  if (status === 'timeout') return `${label} timed out; partial discovery is shown.`;
  if (status === 'invalid') return `${label} returned an invalid response; partial discovery is shown.`;
  return `${label} is temporarily unavailable; partial discovery is shown.`;
}

function radiusBucketKm(radiusKm: number): number {
  if (radiusKm <= 5) return 5;
  if (radiusKm <= 10) return 10;
  if (radiusKm <= 25) return 25;
  if (radiusKm <= 50) return 50;
  if (radiusKm <= 75) return 75;
  return 100;
}

function setBoundedCache<T>(map: Map<string, {value: T; expiresAt: number}>, key: string, value: T, now: number): void {
  map.set(key, {value, expiresAt: now + DISCOVERY_CACHE_TTL_MS});
  while (map.size > DISCOVERY_CACHE_LIMIT) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function createTripDiscoveryService(options: TripDiscoveryServiceOptions = {}) {
  const nominatim = options.nominatim ?? createNominatimSearchService();
  const overpass = options.overpass ?? createOverpassNearbyService();
  const geocodeCache = new Map<string, {value: DestinationSearchResponse; expiresAt: number}>();
  const discoveryCache = new Map<string, {value: TripDiscoveryResponse; expiresAt: number}>();
  const geocodeInFlight = new Map<string, Promise<DestinationSearchResponse>>();
  const discoveryInFlight = new Map<string, Promise<TripDiscoveryResponse>>();

  const cachedGeocode = (query: string): Promise<DestinationSearchResponse> => {
    const key = query.toLowerCase();
    const now = Date.now();
    const hit = geocodeCache.get(key);
    if (hit && hit.expiresAt > now) return Promise.resolve(hit.value);
    if (hit) geocodeCache.delete(key);
    const pending = geocodeInFlight.get(key);
    if (pending) return pending;
    const req = nominatim.search(query)
      .then((res) => {
        setBoundedCache(geocodeCache, key, res, Date.now());
        return res;
      })
      .finally(() => geocodeInFlight.delete(key));
    geocodeInFlight.set(key, req);
    return req;
  };

  const discover = async (request: TripDiscoveryRequest): Promise<TripDiscoveryResponse> => {
    const query = normalizeSearchQuery(request.query);
    const limit = Math.floor(boundedNumber(request.limit, DEFAULT_LIMIT, 1, MAX_LIMIT, 'Limit'));
    const radiusKm = boundedNumber(request.radiusKm, DEFAULT_RADIUS_KM, 5, MAX_RADIUS_KM, 'Radius');
    const category = normalizeCategory(request.category);
    const key = `${query.toLowerCase()}|${limit}|${radiusBucketKm(radiusKm)}|${category}`;
    const now = Date.now();
    const cached = discoveryCache.get(key);
    if (cached && cached.expiresAt > now) return cached.value;
    if (cached) discoveryCache.delete(key);
    const inFlight = discoveryInFlight.get(key);
    if (inFlight) return inFlight;

    const promise = (async (): Promise<TripDiscoveryResponse> => {
      const warnings: string[] = [];
      const attribution = new Set<string>();
      let nominatimResponse: DestinationSearchResponse;
      let nominatimStatus: TripDiscoveryUpstreamStatus = 'unavailable';

      try {
        nominatimResponse = await cachedGeocode(query);
        attribution.add(nominatimResponse.attribution || OSM_ATTRIBUTION);
        nominatimStatus = nominatimResponse.results.length > 0 ? 'ok' : 'empty';
      } catch (error) {
        if (error instanceof NominatimSearchError && error.code === 'INVALID_QUERY') throw error;
        return {
          schemaVersion: DISCOVERY_SCHEMA_VERSION,
          query,
          candidates: [],
          attribution: [OSM_ATTRIBUTION],
          warnings: [warningFor('Nominatim', error)],
          upstream: {nominatim: upstreamStatus(error), overpass: 'not_requested'},
        };
      }

      const nominatimCandidates = nominatimResponse.results.map(mapNominatim);
      const candidates: TripDiscoveryCandidate[] = [...nominatimCandidates];
      const anchors = nominatimResponse.results.slice(0, MAX_ANCHORS);
      if (anchors.length === 0) {
        const emptyResult: TripDiscoveryResponse = {
          schemaVersion: DISCOVERY_SCHEMA_VERSION,
          query,
          candidates: deduplicateTripDiscoveryCandidates(candidates).slice(0, limit),
          attribution: [...attribution],
          warnings,
          upstream: {nominatim: nominatimStatus, overpass: 'not_requested'},
        };
        setBoundedCache(discoveryCache, key, emptyResult, Date.now());
        return emptyResult;
      }

      const settled = await Promise.allSettled(
        anchors.map((anchor) => overpass.search({lat: anchor.lat, lng: anchor.lng, radiusKm, category})),
      );
      let successfulOverpassCalls = 0;
      let failedOverpassCalls = 0;
      let lastOverpassError: unknown;
      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') {
          const nearby: NearbySearchResponse = outcome.value;
          attribution.add(nearby.attribution || OSM_NEARBY_ATTRIBUTION);
          candidates.push(...nearby.results.map(mapOverpass));
          successfulOverpassCalls += 1;
        } else {
          failedOverpassCalls += 1;
          lastOverpassError = outcome.reason;
        }
      }
      if (failedOverpassCalls > 0) {
        warnings.push(warningFor('Overpass', lastOverpassError));
      }

      const ADMIN_CAT_RE = /^(administrative|boundary|state_district|district|county|suburb|neighbourhood|neighborhood|locality|municipality)$/i;
      const SETTLEMENT_CAT_RE = /^(city|town|village|hamlet)$/i;
      const deduped = deduplicateTripDiscoveryCandidates(candidates);
      const withoutAdmin = deduped.filter((c) => !ADMIN_CAT_RE.test(c.category.trim()));
      const nonSettlement = withoutAdmin.filter((c) => !SETTLEMENT_CAT_RE.test(c.category.trim()));
      const finalCandidates = (nonSettlement.length > 0 ? nonSettlement : withoutAdmin).slice(0, limit);

      const overpassStatus: TripDiscoveryUpstreamStatus = successfulOverpassCalls === anchors.length
        ? candidates.length > nominatimResponse.results.length ? 'ok' : 'empty'
        : successfulOverpassCalls > 0
          ? 'partial'
          : upstreamStatus(lastOverpassError);
      const result: TripDiscoveryResponse = {
        schemaVersion: DISCOVERY_SCHEMA_VERSION,
        query,
        candidates: finalCandidates,
        attribution: [...attribution],
        warnings,
        upstream: {nominatim: nominatimStatus, overpass: overpassStatus},
      };
      if (failedOverpassCalls === 0) {
        setBoundedCache(discoveryCache, key, result, Date.now());
      }
      return result;
    })().finally(() => discoveryInFlight.delete(key));

    discoveryInFlight.set(key, promise);
    return promise;
  };

  return {discover};
}

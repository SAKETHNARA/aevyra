import {
  OSM_NEARBY_ATTRIBUTION,
  type NearbySearchCategory,
  type NearbySearchQuery,
  type NearbySearchResponse,
  type NearbySearchResult,
  type OsmElementType,
} from '../../../../shared/nearbyContracts.ts';

export const DEFAULT_OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const FALLBACK_OVERPASS_ENDPOINT = 'https://overpass.private.coffee/api/interpreter';
export const TERTIARY_OVERPASS_ENDPOINT = 'https://lz4.overpass-api.de/api/interpreter';
export const DEFAULT_OVERPASS_ENDPOINTS = [
  DEFAULT_OVERPASS_ENDPOINT,
  FALLBACK_OVERPASS_ENDPOINT,
  TERTIARY_OVERPASS_ENDPOINT,
] as const;
const DEFAULT_USER_AGENT = 'Aevyra Nearby Attractions/1.0 (+https://aevyra-avs.pages.dev)';
const INDIA_BOUNDS = {south: 6, north: 37.5, west: 68, east: 98};
const DEFAULT_INTERVAL_MS = 1_100;
const DEFAULT_QUEUE_LIMIT = 4;
const DEFAULT_MAX_WAIT_MS = 12_000;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_CACHE_TTL_MS = 10 * 60_000;
const DEFAULT_CACHE_LIMIT = 64;
const DEFAULT_COOLDOWN_MS = 30_000;
const MAX_RESULTS = 100;

type TagSelector = {key: string; values: string[]};

const CATEGORY_SELECTORS: Record<NearbySearchCategory, TagSelector[]> = {
  all: [
    {key: 'tourism', values: ['attraction', 'viewpoint', 'museum', 'artwork', 'theme_park']},
    {key: 'historic', values: ['monument', 'castle', 'archaeological_site']},
    {key: 'amenity', values: ['place_of_worship']},
    {key: 'natural', values: ['waterfall', 'peak', 'beach']},
  ],
  historical: [
    {key: 'historic', values: ['monument', 'castle', 'archaeological_site']},
    {key: 'tourism', values: ['museum']},
  ],
  temples_spiritual: [{key: 'amenity', values: ['place_of_worship']}],
  mountains_hills: [{key: 'natural', values: ['peak']}],
  beaches: [{key: 'natural', values: ['beach']}],
  waterfalls: [{key: 'natural', values: ['waterfall']}],
  forests_wildlife: [{key: 'leisure', values: ['nature_reserve']}],
  museums: [{key: 'tourism', values: ['museum']}],
  adventure: [
    {key: 'natural', values: ['waterfall', 'peak']},
    {key: 'tourism', values: ['viewpoint', 'attraction']},
  ],
  theme_parks: [{key: 'tourism', values: ['theme_park']}],
  gardens_parks: [{key: 'leisure', values: ['park']}],
  shopping: [{key: 'shop', values: ['.*']}],
  local_food: [{key: 'amenity', values: ['restaurant', 'cafe']}],
  cultural: [
    {key: 'tourism', values: ['museum', 'artwork', 'attraction']},
    {key: 'historic', values: ['monument', 'castle', 'archaeological_site']},
  ],
  scenic_viewpoints: [{key: 'tourism', values: ['viewpoint']}],
  camping: [{key: 'tourism', values: ['camp_site', 'caravan_site']}],
  festivals_events: [{key: 'amenity', values: ['events_venue']}],
  hidden_gems: [
    {key: 'historic', values: ['archaeological_site', 'ruins', 'monument']},
    {key: 'tourism', values: ['artwork', 'viewpoint']},
  ],
};

const CATEGORY_LABELS: Record<NearbySearchCategory, string> = {
  all: 'OSM attraction',
  historical: 'Historical place',
  temples_spiritual: 'Place of worship',
  mountains_hills: 'Peak',
  beaches: 'Beach',
  waterfalls: 'Waterfall',
  forests_wildlife: 'Nature reserve',
  museums: 'Museum',
  adventure: 'Outdoor attraction',
  theme_parks: 'Theme park',
  gardens_parks: 'Park',
  shopping: 'Shopping place',
  local_food: 'Food place',
  cultural: 'Cultural place',
  scenic_viewpoints: 'Viewpoint',
  camping: 'Camping place',
  festivals_events: 'Event place',
  hidden_gems: 'Historic or scenic place',
};

const VALID_CATEGORIES = new Set<NearbySearchCategory>(Object.keys(CATEGORY_SELECTORS) as NearbySearchCategory[]);

function trustedConfiguredEndpoint(): string {
  const configured = process.env.OVERPASS_ENDPOINT?.trim();
  if (!configured) return DEFAULT_OVERPASS_ENDPOINT;
  try {
    const parsed = new URL(configured);
    const allowedHosts = new Set(
      (process.env.OVERPASS_ALLOWED_HOSTS ?? 'overpass-api.de,overpass.private.coffee,lz4.overpass-api.de')
        .split(',').map((host) => host.trim().toLowerCase()).filter(Boolean),
    );
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/api/interpreter' || !allowedHosts.has(parsed.hostname.toLowerCase())) {
      return DEFAULT_OVERPASS_ENDPOINT;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_OVERPASS_ENDPOINT;
  }
}

function trustedConfiguredEndpoints(): string[] {
  const configured = process.env.OVERPASS_ENDPOINT?.trim();
  if (configured) {
    const primary = trustedConfiguredEndpoint();
    return [...new Set([primary, ...DEFAULT_OVERPASS_ENDPOINTS])];
  }
  return [...DEFAULT_OVERPASS_ENDPOINTS];
}

export type OverpassNearbyErrorCode =
  | 'INVALID_QUERY'
  | 'QUEUE_FULL'
  | 'QUEUE_TIMEOUT'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_RESPONSE';

export class OverpassNearbyError extends Error {
  readonly code: OverpassNearbyErrorCode;
  readonly retryAfterMs?: number;

  constructor(code: OverpassNearbyErrorCode, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'OverpassNearbyError';
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

function finite(value: unknown, min: number, max: number): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

export function normalizeNearbyQuery(raw: {
  lat?: unknown;
  lng?: unknown;
  lon?: unknown;
  radiusKm?: unknown;
  radius?: unknown;
  category?: unknown;
}): NearbySearchQuery {
  const lat = finite(raw.lat, INDIA_BOUNDS.south, INDIA_BOUNDS.north);
  const lng = finite(raw.lng ?? raw.lon, INDIA_BOUNDS.west, INDIA_BOUNDS.east);
  const radiusKm = raw.radiusKm !== undefined
    ? finite(raw.radiusKm, 5, 100)
    : (() => {
        const radiusMeters = finite(raw.radius, 5_000, 100_000);
        return radiusMeters === undefined ? undefined : radiusMeters / 1_000;
      })();
  const category = typeof raw.category === 'string' && VALID_CATEGORIES.has(raw.category as NearbySearchCategory)
    ? raw.category as NearbySearchCategory
    : 'all';
  if (lat === undefined || lng === undefined || radiusKm === undefined) {
    throw new OverpassNearbyError('INVALID_QUERY', 'Latitude, longitude and radius must be valid Indian coordinates; radius must be 5 to 100 km.');
  }
  return {lat, lng, radiusKm: Math.round(radiusKm * 10) / 10, category};
}

function escapeOverpass(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function buildOverpassQuery(query: NearbySearchQuery): string {
  const selectors = CATEGORY_SELECTORS[query.category];
  const around = `around:${Math.round(query.radiusKm * 1_000)},${query.lat},${query.lng}`;
  const clauses = selectors.map(({key, values}) => {
    const value = values.length === 1 ? values[0] : values.join('|');
    return `nwr[${key}~"^(${escapeOverpass(value)})$"](${around});`;
  });
  return `[out:json][timeout:10];(${clauses.join('')});out center qt 40;`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (degrees: number) => degrees * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const valueTrimmed = value.replace(/\s+/g, ' ').trim();
  return valueTrimmed ? valueTrimmed.slice(0, maxLength) : undefined;
}

function safeUrl(value: unknown): string | undefined {
  const raw = cleanText(value, 500);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
  } catch { return undefined; }
}

function elementCoordinates(item: Record<string, unknown>): {lat?: number; lng?: number} {
  const center = item.center && typeof item.center === 'object' && !Array.isArray(item.center) ? item.center as Record<string, unknown> : undefined;
  return {lat: finite(item.lat ?? center?.lat, -90, 90), lng: finite(item.lon ?? center?.lon, -180, 180)};
}

function matchedCategories(tags: Record<string, unknown>): NearbySearchCategory[] {
  const matches: NearbySearchCategory[] = [];
  for (const [category, selectors] of Object.entries(CATEGORY_SELECTORS) as Array<[NearbySearchCategory, TagSelector[]]>) {
    if (category === 'all') continue;
    if (selectors.some(({key, values}) => typeof tags[key] === 'string' && (values.includes('.*') || values.includes(tags[key] as string)))) matches.push(category);
  }
  if (matches.length === 0) matches.push('all');
  return matches;
}

function normalizeElement(raw: unknown, query: NearbySearchQuery): NearbySearchResult | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const item = raw as Record<string, unknown>;
  const type = item.type;
  const osmType = type === 'node' || type === 'way' || type === 'relation' ? type as OsmElementType : undefined;
  const osmId = typeof item.id === 'number' || typeof item.id === 'string' ? String(item.id) : '';
  const tags = item.tags && typeof item.tags === 'object' && !Array.isArray(item.tags) ? item.tags as Record<string, unknown> : {};
  const coords = elementCoordinates(item);
  const name = cleanText(tags.name, 180);
  if (!osmType || !/^\d+$/.test(osmId) || !name || coords.lat === undefined || coords.lng === undefined) return undefined;
  if (coords.lat < INDIA_BOUNDS.south || coords.lat > INDIA_BOUNDS.north || coords.lng < INDIA_BOUNDS.west || coords.lng > INDIA_BOUNDS.east) return undefined;
  const distanceKm = haversineKm(query.lat, query.lng, coords.lat, coords.lng);
  if (distanceKm > query.radiusKm + 0.001) return undefined;
  const categories = matchedCategories(tags);
  if (query.category !== 'all' && !categories.includes(query.category)) return undefined;
  const primary = ['tourism', 'historic', 'natural', 'leisure', 'amenity'].find((key) => typeof tags[key] === 'string');
  const subcategory = primary ? cleanText(tags[primary], 80) : undefined;
  const addressParts = [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], tags['addr:city'], tags['addr:state'], tags['addr:postcode']]
    .map((value) => cleanText(value, 100)).filter((value): value is string => Boolean(value));
  const city = cleanText(tags['addr:city'] ?? tags['addr:town'] ?? tags['addr:village'], 100);
  const district = cleanText(tags['addr:district'] ?? tags['addr:county'], 100);
  const state = cleanText(tags['addr:state'], 100);
  return {
    id: `osm:${osmType}/${osmId}`,
    provider: 'overpass',
    osmType,
    osmId,
    providerRef: `${osmType}/${osmId}`,
    name,
    alternativeName: cleanText(tags['alt_name'] ?? tags['official_name'], 180),
    lat: coords.lat,
    lng: coords.lng,
    distanceKm: Math.round(distanceKm * 100) / 100,
    category: CATEGORY_LABELS[query.category],
    subcategory,
    matchedCategories: categories,
    formattedAddress: addressParts.length > 0 ? addressParts.join(', ') : undefined,
    city,
    district,
    state,
    postcode: cleanText(tags['addr:postcode'], 20),
    website: safeUrl(tags.website ?? tags['contact:website']),
    phone: cleanText(tags.phone ?? tags['contact:phone'], 60),
    openingHours: cleanText(tags.opening_hours, 240),
    attribution: OSM_NEARBY_ATTRIBUTION,
  };
}

interface OverpassOptions {
  endpoint?: string;
  endpoints?: string[];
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

interface QueueItem {query: NearbySearchQuery; resolve: (value: NearbySearchResponse) => void; reject: (error: unknown) => void; queuedAt: number;}

export function createOverpassNearbyService(options: OverpassOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const endpoints = options.endpoints ?? (options.endpoint ? [options.endpoint] : trustedConfiguredEndpoints());
  const userAgent = options.userAgent ?? process.env.OVERPASS_USER_AGENT ?? DEFAULT_USER_AGENT;
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const queueLimit = options.queueLimit ?? DEFAULT_QUEUE_LIMIT;
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const cacheLimit = options.cacheLimit ?? DEFAULT_CACHE_LIMIT;
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const cache = new Map<string, {value: NearbySearchResponse; expiresAt: number}>();
  const inFlight = new Map<string, Promise<NearbySearchResponse>>();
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
        if (now() - item.queuedAt > maxWaitMs) { item.reject(new OverpassNearbyError('QUEUE_TIMEOUT', 'Nearby discovery is busy. Please retry shortly.')); continue; }
        lastRequestAt = now();
        try {
          const value = await raceEndpoints(item.query);
          item.resolve(value);
        } catch (error) { item.reject(error); }
      }
    } finally { processing = false; }
  };

  // Fallback Wikipedia Geosearch enrichment with real descriptions, strict
  // settlement/admin filtering, accurate category classification, and ranking.
  const SETTLEMENT_NOISE_RE = /\b(constituency|lok sabha|vidhan sabha|assembly|division|district|subdistrict|taluk|tehsil|mandal|railway station|metro station|bus station|bus stand|airport|municipal|municipality|corporation|ward|colony|neighbourhood|neighborhood|suburb|residential|town in|village in|hamlet in|city in|locality in|census town|gram panchayat|school in|college in|university in|hospital in|vidyalaya|higher secondary|high school|secondary school|primary school|senior secondary|public school|politician|indian film|cricketer|actor|actress|road in|highway|street in|flyover)\b/i;

  function classifyAttractionFromText(title: string, desc: string): {
    categories: NearbySearchCategory[];
    subcategory: string;
    rankScore: number;
  } {
    const text = `${title} ${desc}`.toLowerCase();
    const cats = new Set<NearbySearchCategory>(['all']);
    let subcategory = 'landmark';
    let rankScore = 30;

    if (/\b(fort|palace|mahal|citadel|castle|charminar|chariot|ruins|heritage|archaeological|stepwell|baoli|tomb|mausoleum|memorial|monument|gateway|gate)\b/.test(text)) {
      cats.add('historical');
      cats.add('cultural');
      subcategory = 'monument';
      rankScore = 95;
    }
    if (/\b(national park|wildlife sanctuary|bird sanctuary|wildlife|tiger reserve|biodiversity|botanical|safari|sanctuary|forest)\b/.test(text) && !/\b(temple|mandir|masjid|mosque|church|cathedral|gurudwara|shrine|dargah)\b/.test(text)) {
      cats.add('forests_wildlife');
      if (subcategory === 'landmark') subcategory = 'nature_reserve';
      rankScore = Math.max(rankScore, 80);
    }
    if (/\b(temple|mandir|masjid|mosque|church|cathedral|gurudwara|shrine|monastery|stupa|dargah|ashram|jyotirlinga|pilgrimage|worship|devasthanam|devalayam|matha)\b/.test(text)) {
      cats.add('temples_spiritual');
      cats.add('cultural');
      if (subcategory === 'landmark') subcategory = 'place_of_worship';
      rankScore = Math.max(rankScore, 90);
    }
    if (/\b(museum|gallery|planetarium|science centre|science center|exhibition)\b/.test(text)) {
      cats.add('museums');
      cats.add('cultural');
      if (subcategory === 'landmark') subcategory = 'museum';
      rankScore = Math.max(rankScore, 88);
    }
    if (/\b(waterfall|falls|cascade|borra caves|cave|caves|rock-cut)\b/.test(text)) {
      cats.add('waterfalls');
      cats.add('adventure');
      if (subcategory === 'landmark') subcategory = 'natural_attraction';
      rankScore = Math.max(rankScore, 86);
    }
    if (/\b(viewpoint|sunset|sunrise|peak|hill|hills|mountain|valley|ghat|gorge|ridge|plateau)\b/.test(text)) {
      cats.add('scenic_viewpoints');
      cats.add('mountains_hills');
      if (subcategory === 'landmark') subcategory = 'viewpoint';
      rankScore = Math.max(rankScore, 82);
    }
    if (/\b(national park|wildlife|tiger reserve|bird sanctuary|biodiversity|botanical|safari|forest)\b/.test(text)) {
      cats.add('forests_wildlife');
      if (subcategory === 'landmark') subcategory = 'nature_reserve';
      rankScore = Math.max(rankScore, 80);
    }
    if (/\b(beach|coast|cove|bay|lighthouse|promenade)\b/.test(text)) {
      cats.add('beaches');
      if (subcategory === 'landmark') subcategory = 'beach';
      rankScore = Math.max(rankScore, 80);
    }
    if (/\b(lake|reservoir|dam|riverfront|ghats|garden|gardens|park|zoo|amusement|theme park|water park)\b/.test(text)) {
      cats.add('gardens_parks');
      if (subcategory === 'landmark') subcategory = 'park';
      rankScore = Math.max(rankScore, 74);
    }
    if (/\b(bazaar|market|shopping|mall|handicraft)\b/.test(text)) {
      cats.add('shopping');
      if (subcategory === 'landmark') subcategory = 'market';
      rankScore = Math.max(rankScore, 60);
    }
    if (/\b(tourism|tourist|attraction|landmark|iconic|unesco|world heritage)\b/.test(text)) {
      rankScore = Math.max(rankScore, 92);
    }

    return {categories: [...cats], subcategory, rankScore};
  }

  function normalizePlaceNameForDedupe(value: string): string {
    return value
      .toLowerCase()
      .replace(/,.*$/, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSamePhysicalPlace(
    a: {name: string; lat: number; lng: number},
    b: {name: string; lat: number; lng: number},
  ): boolean {
    const dist = haversineKm(a.lat, a.lng, b.lat, b.lng);
    if (dist <= 0.08) return true;
    const normA = normalizePlaceNameForDedupe(a.name);
    const normB = normalizePlaceNameForDedupe(b.name);
    if (!normA || !normB) return false;
    return dist <= 0.4 && (normA === normB || normA.includes(normB) || normB.includes(normA));
  }

  async function fetchWikipediaGeosearchPoint(
    lat: number,
    lng: number,
    radiusMeters: number,
    limit: number,
  ): Promise<Array<{pageid?: number; title?: string; lat?: number; lon?: number; dist?: number}>> {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('list', 'geosearch');
    url.searchParams.set('gscoord', `${lat}|${lng}`);
    url.searchParams.set('gsradius', String(radiusMeters));
    url.searchParams.set('gslimit', String(limit));
    url.searchParams.set('format', 'json');
    const resp = await fetchImpl(url.toString(), {
      headers: {'Accept': 'application/json', 'User-Agent': userAgent},
      signal: AbortSignal.timeout(4_000),
    });
    if (!resp.ok) return [];
    const payload = await resp.json() as {
      query?: {geosearch?: Array<{pageid?: number; title?: string; lat?: number; lon?: number; dist?: number}>};
    };
    return Array.isArray(payload.query?.geosearch) ? payload.query.geosearch : [];
  }

  async function fetchWikipediaGeosearchFallback(query: NearbySearchQuery): Promise<NearbySearchResponse> {
    const singleRadiusM = Math.min(10_000, Math.max(1_000, Math.round(query.radiusKm * 1_000)));
    const points: Array<[number, number]> = [[query.lat, query.lng]];
    // Wikipedia Geosearch caps gsradius at 10 km per point. Scale the sample ring
    // smoothly with radius so large / rural / remote searches never miss landmarks:
    //   <= 10 km: 1 point (center)
    //   10-35 km: 5 points (center + 4 cardinal)
    //   > 35 km:  9 points (center + 4 cardinal + 4 diagonal)
    if (query.radiusKm > 10) {
      const offsetKm = Math.min(query.radiusKm * 0.55, 22);
      const latRad = (query.lat * Math.PI) / 180;
      const dLat = offsetKm / 111.32;
      const dLng = offsetKm / (111.32 * Math.max(0.1, Math.cos(latRad)));
      points.push(
        [query.lat + dLat, query.lng],
        [query.lat - dLat, query.lng],
        [query.lat, query.lng + dLng],
        [query.lat, query.lng - dLng],
      );
      if (query.radiusKm > 35) {
        const diagScale = 0.7071;
        points.push(
          [query.lat + dLat * diagScale, query.lng + dLng * diagScale],
          [query.lat + dLat * diagScale, query.lng - dLng * diagScale],
          [query.lat - dLat * diagScale, query.lng + dLng * diagScale],
          [query.lat - dLat * diagScale, query.lng - dLng * diagScale],
        );
      }
    }

    const batches = await Promise.allSettled(
      points.map(([pLat, pLng]) => fetchWikipediaGeosearchPoint(pLat, pLng, singleRadiusM, 50)),
    );
    const byPageId = new Map<number, {pageid?: number; title?: string; lat?: number; lon?: number; dist?: number}>();
    for (const batch of batches) {
      if (batch.status !== 'fulfilled') continue;
      for (const item of batch.value) {
        if (typeof item.pageid === 'number' && !byPageId.has(item.pageid)) {
          byPageId.set(item.pageid, item);
        }
      }
    }
    const items = [...byPageId.values()];
    if (items.length === 0) {
      throw new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
    }
    const candidateItems = items.filter((item) => {
      const title = cleanText(item.title, 180);
      const pageId = typeof item.pageid === 'number' && Number.isInteger(item.pageid) ? item.pageid : undefined;
      return Boolean(title && pageId !== undefined && !SETTLEMENT_NOISE_RE.test(title));
    });

    // Batched metadata fetch in chunks of 50 (Wikipedia API max per request).
    const descByPageId = new Map<number, string>();
    const chunks: Array<typeof candidateItems> = [];
    for (let i = 0; i < candidateItems.length; i += 50) {
      chunks.push(candidateItems.slice(i, i + 50));
    }
    await Promise.allSettled(
      chunks.map(async (chunk) => {
        const metaUrl = new URL('https://en.wikipedia.org/w/api.php');
        metaUrl.searchParams.set('action', 'query');
        metaUrl.searchParams.set('prop', 'description|extracts');
        metaUrl.searchParams.set('exintro', '1');
        metaUrl.searchParams.set('explaintext', '1');
        metaUrl.searchParams.set('exsentences', '1');
        metaUrl.searchParams.set('pageids', chunk.map((i) => String(i.pageid)).join('|'));
        metaUrl.searchParams.set('format', 'json');
        const metaResp = await fetchImpl(metaUrl.toString(), {
          headers: {'Accept': 'application/json', 'User-Agent': userAgent},
          signal: AbortSignal.timeout(3_500),
        });
        if (!metaResp.ok) return;
        const metaJson = await metaResp.json() as {
          query?: {pages?: Record<string, {pageid?: number; description?: string; extract?: string}>};
        };
        for (const page of Object.values(metaJson.query?.pages ?? {})) {
          if (typeof page.pageid !== 'number') continue;
          const text = cleanText(page.description || page.extract, 220);
          if (text) descByPageId.set(page.pageid, text);
        }
      }),
    );

    const ranked: Array<{result: NearbySearchResult; score: number}> = [];
    for (const item of candidateItems) {
      const title = cleanText(item.title, 180);
      const lat = finite(item.lat, INDIA_BOUNDS.south, INDIA_BOUNDS.north);
      const lng = finite(item.lon, INDIA_BOUNDS.west, INDIA_BOUNDS.east);
      const pageId = typeof item.pageid === 'number' && Number.isInteger(item.pageid) ? item.pageid : undefined;
      if (!title || lat === undefined || lng === undefined || pageId === undefined) continue;
      const description = descByPageId.get(pageId) ?? '';
      if (SETTLEMENT_NOISE_RE.test(title) || (description && SETTLEMENT_NOISE_RE.test(description))) {
        continue;
      }
      const distKm = Math.round(haversineKm(query.lat, query.lng, lat, lng) * 100) / 100;
      if (distKm > query.radiusKm + 0.001) continue;

      const classified = classifyAttractionFromText(title, description);
      // Require recognizable attraction relevance when description is present
      // to avoid surfacing unrelated settlements/buildings.
      if (description && classified.rankScore < 60 && query.category === 'all') {
        continue;
      }
      if (query.category !== 'all' && !classified.categories.includes(query.category)) {
        continue;
      }

      const result: NearbySearchResult = {
        id: `osm:node/${pageId}`,
        provider: 'overpass',
        osmType: 'node',
        osmId: String(pageId),
        providerRef: `node/${pageId}`,
        name: title,
        alternativeName: description
          ? `${description} (Wikipedia Geosearch fallback — CC BY-SA)`
          : 'Source: Wikipedia Geosearch (CC BY-SA) · Overpass fallback',
        lat,
        lng,
        distanceKm: distKm,
        category: query.category === 'all' ? CATEGORY_LABELS[classified.categories.find((c) => c !== 'all') ?? 'all'] : CATEGORY_LABELS[query.category],
        subcategory: classified.subcategory,
        matchedCategories: classified.categories,
        website: `https://en.wikipedia.org/?curid=${pageId}`,
        attribution: OSM_NEARBY_ATTRIBUTION,
      };
      // Deduplicate same physical place by name + proximity (never name alone).
      if (ranked.some((existing) => isSamePhysicalPlace(existing.result, result))) continue;
      ranked.push({result, score: classified.rankScore});
    }

    ranked.sort((a, b) => b.score - a.score || a.result.distanceKm - b.result.distanceKm || a.result.name.localeCompare(b.result.name));
    return {
      provider: 'overpass',
      query,
      results: ranked.slice(0, MAX_RESULTS).map((entry) => entry.result),
      attribution: OSM_NEARBY_ATTRIBUTION,
    };
  }

  const allowLiveWikiFallback = !options.fetchImpl && !options.endpoint && !options.endpoints;

  async function raceEndpoints(query: NearbySearchQuery): Promise<NearbySearchResponse> {
    if (endpoints.length === 1) {
      return fetchAndNormalize(endpoints[0], query);
    }
    const startMs = Date.now();
    const raceTimeoutMs = allowLiveWikiFallback ? Math.min(timeoutMs, 5_000) : timeoutMs;
    const mirrorControllers = endpoints.map(() => new AbortController());
    const overallTimeout = setTimeout(() => {
      for (const c of mirrorControllers) c.abort();
    }, raceTimeoutMs);

    // Hedge Wikipedia Geosearch in parallel after 2s in live mode so slow/504
    // Overpass mirrors never push total latency past the 12s client timeout.
    let wikiHedgeTimer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const overpassRace = Promise.any(
      endpoints.map((endpoint, idx) =>
        fetchAndNormalize(endpoint, query, mirrorControllers[idx].signal).catch((error) => {
          if (!settled) logUpstreamFailure(endpoint, error);
          throw error;
        }),
      ),
    );

    if (!allowLiveWikiFallback) {
      try {
        const winner = await overpassRace;
        settled = true;
        for (const c of mirrorControllers) c.abort();
        return winner;
      } catch (aggregateError) {
        const errors = aggregateError instanceof AggregateError ? aggregateError.errors : [aggregateError];
        const rateLimited = errors.find((e) => e instanceof OverpassNearbyError && e.code === 'UPSTREAM_RATE_LIMITED');
        if (rateLimited) throw rateLimited;
        const invalidResponse = errors.find((e) => e instanceof OverpassNearbyError && e.code === 'INVALID_RESPONSE');
        if (invalidResponse) throw invalidResponse;
        const firstOverpass = errors.find((e) => e instanceof OverpassNearbyError);
        throw firstOverpass ?? new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
      } finally {
        clearTimeout(overallTimeout);
      }
    }

    const wikiHedge = new Promise<NearbySearchResponse>((resolve, reject) => {
      wikiHedgeTimer = setTimeout(() => {
        if (settled) {
          reject(new Error('skipped'));
          return;
        }
        fetchWikipediaGeosearchFallback(query)
          .then((res) => {
            if (res.results.length > 0) resolve(res);
            else reject(new Error('wiki-empty'));
          })
          .catch(reject);
      }, 1_800);
    });

    try {
      const winner = await Promise.any([overpassRace, wikiHedge]);
      settled = true;
      for (const c of mirrorControllers) c.abort();
      console.info('[nearby-discovery] ok', {
        source: winner.results[0]?.alternativeName?.includes('Wikipedia Geosearch') ? 'wikipedia_fallback' : 'overpass',
        category: query.category,
        radiusKm: query.radiusKm,
        count: winner.results.length,
        ms: Date.now() - startMs,
      });
      return winner;
    } catch {
      try {
        const fallback = await fetchWikipediaGeosearchFallback(query);
        console.info('[nearby-discovery] fallback', {
          source: 'wikipedia_fallback',
          category: query.category,
          radiusKm: query.radiusKm,
          count: fallback.results.length,
          ms: Date.now() - startMs,
        });
        return fallback;
      } catch (wikiErr) {
        console.warn('[overpass-nearby] wikipedia fallback failed:', wikiErr instanceof Error ? wikiErr.message : wikiErr);
      }
      throw new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
    } finally {
      if (wikiHedgeTimer !== undefined) clearTimeout(wikiHedgeTimer);
      clearTimeout(overallTimeout);
    }
  }

  async function fetchAndNormalize(endpoint: string, query: NearbySearchQuery, externalSignal?: AbortSignal): Promise<NearbySearchResponse> {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, {once: true});
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': userAgent, 'Referer': 'https://aevyra-avs.pages.dev/'},
        body: new URLSearchParams({data: buildOverpassQuery(query)}).toString(),
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) throw new OverpassNearbyError('UPSTREAM_TIMEOUT', 'Nearby discovery timed out.');
      throw new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'));
      const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1_000, 120_000) : cooldownMs;
      cooldownUntil = now() + Math.max(cooldownMs, retryAfterMs);
      throw new OverpassNearbyError('UPSTREAM_RATE_LIMITED', 'Nearby discovery is rate limited. Please retry shortly.', retryAfterMs);
    }
    if (!response.ok) {
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
      }
      throw new OverpassNearbyError('UPSTREAM_UNAVAILABLE', 'Nearby discovery is temporarily unavailable.');
    }
    let payload: unknown;
    try { payload = await response.json(); } catch { throw new OverpassNearbyError('INVALID_RESPONSE', 'Nearby discovery returned an invalid response.'); }
    const elements = payload && typeof payload === 'object' && !Array.isArray(payload) && Array.isArray((payload as Record<string, unknown>).elements)
      ? (payload as Record<string, unknown>).elements as unknown[] : undefined;
    if (!elements) throw new OverpassNearbyError('INVALID_RESPONSE', 'Nearby discovery returned an invalid response.');
          const deduped = new Map<string, NearbySearchResult>();
          for (const element of elements) {
            const normalized = normalizeElement(element, query);
            if (normalized) deduped.set(normalized.id, normalized);
          }
          const results = [...deduped.values()].sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name)).slice(0, MAX_RESULTS);
    return {provider: 'overpass', query, results, attribution: OSM_NEARBY_ATTRIBUTION};
  }

  const search = (raw: {lat?: unknown; lng?: unknown; lon?: unknown; radiusKm?: unknown; radius?: unknown; category?: unknown}): Promise<NearbySearchResponse> => {
    const query = normalizeNearbyQuery(raw);
    const key = cacheKey(query);
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now()) return Promise.resolve({...cached.value, results: [...cached.value.results]});
    if (cached) cache.delete(key);
    if (now() < cooldownUntil) return Promise.reject(new OverpassNearbyError('UPSTREAM_RATE_LIMITED', 'Nearby discovery is rate limited. Please retry shortly.', cooldownUntil - now()));
    const existing = inFlight.get(key);
    if (existing) return existing;
    if (queue.length >= queueLimit) return Promise.reject(new OverpassNearbyError('QUEUE_FULL', 'Nearby discovery is busy. Please retry shortly.'));
    const promise = new Promise<NearbySearchResponse>((resolve, reject) => { queue.push({query, resolve: (value) => { cache.set(key, {value, expiresAt: now() + cacheTtlMs}); while (cache.size > cacheLimit) cache.delete(cache.keys().next().value as string); resolve(value); }, reject, queuedAt: now()}); void processQueue(); }).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };
  return {search, normalizeQuery: normalizeNearbyQuery};
}

function logUpstreamFailure(endpoint: string, error: unknown): void {
  const host = (() => { try { return new URL(endpoint).hostname; } catch { return 'invalid-endpoint'; } })();
  const code = error instanceof OverpassNearbyError ? error.code : 'UNKNOWN';
  console.warn('[overpass-nearby] upstream attempt failed', {host, code});
}

function radiusBucketKm(radiusKm: number): number {
  if (radiusKm <= 5) return 5;
  if (radiusKm <= 10) return 10;
  if (radiusKm <= 25) return 25;
  if (radiusKm <= 50) return 50;
  if (radiusKm <= 75) return 75;
  return 100;
}

function cacheKey(query: NearbySearchQuery): string {
  return `${query.lat.toFixed(2)}|${query.lng.toFixed(2)}|${radiusBucketKm(query.radiusKm)}|${query.category}`;
}

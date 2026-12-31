import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {sanitizeHttpUrl} from '../../utils/common';
import type {
  NearbyAnchor,
  NearbyAttraction,
  NearbyAttractionPhoto,
  NearbyAttractionReview,
  NearbyCategoryId,
  NearbyFilterState,
} from '../../types';

export const RADIUS_PRESETS = [5, 10, 25, 50, 75, 100] as const;
export const MIN_RADIUS_KM = 5;
export const MAX_RADIUS_KM = 100;
export const INITIAL_VISIBLE_ATTRACTIONS = 5;

export const DEFAULT_NEARBY_FILTERS: NearbyFilterState = {
  category: 'all',
  radiusKm: 25,
  sortBy: 'recommended',
  maxDistanceKm: null,
  minRating: null,
  openNowOnly: false,
  freeEntryOnly: false,
  entryCost: 'any',
  familyFriendlyOnly: false,
  adventureOnly: false,
  accessibleOnly: false,
  duration: 'any',
  mustVisitOnly: false,
  hiddenGemsOnly: false,
};

export interface NearbyCategoryDefinition {
  id: NearbyCategoryId;
  label: string;
  shortLabel: string;
  nearbyTypes: string[];
  textQuery: string;
  matchTokens: string[];
}

export const NEARBY_CATEGORIES: NearbyCategoryDefinition[] = [
  {
    id: 'all',
    label: 'All Attractions',
    shortLabel: 'All',
    nearbyTypes: ['tourist_attraction', 'historical_place', 'museum', 'park', 'hindu_temple'],
    textQuery: 'top tourist attractions landmarks heritage sightseeing',
    matchTokens: [],
  },
  {
    id: 'historical',
    label: 'Historical places',
    shortLabel: 'Historical',
    nearbyTypes: ['historical_place', 'monument'],
    textQuery: 'historical places forts palaces monuments heritage sites',
    matchTokens: ['historical', 'monument', 'fort', 'palace', 'mahal', 'tomb', 'heritage', 'citadel', 'stepwell'],
  },
  {
    id: 'temples_spiritual',
    label: 'Temples & spiritual destinations',
    shortLabel: 'Temples & Spiritual',
    nearbyTypes: ['hindu_temple', 'mosque', 'church', 'place_of_worship'],
    textQuery: 'temples spiritual places shrines dargah gurudwara monastery',
    matchTokens: ['temple', 'hindu_temple', 'mosque', 'church', 'gurudwara', 'place_of_worship', 'mandir', 'shrine', 'ashram', 'monastery', 'stupa'],
  },
  {
    id: 'mountains_hills',
    label: 'Mountains & hill stations',
    shortLabel: 'Mountains & Hills',
    nearbyTypes: [],
    textQuery: 'hills mountain peaks valley ridge hill station',
    matchTokens: ['hill', 'mountain', 'peak', 'ridge', 'valley', 'pass', 'ghat', 'natural_feature'],
  },
  {
    id: 'beaches',
    label: 'Beaches',
    shortLabel: 'Beaches',
    nearbyTypes: ['beach'],
    textQuery: 'beaches coastline coves waterfront',
    matchTokens: ['beach', 'cove', 'bay', 'coast', 'seafront'],
  },
  {
    id: 'waterfalls',
    label: 'Waterfalls',
    shortLabel: 'Waterfalls',
    nearbyTypes: [],
    textQuery: 'waterfalls cascades falls',
    matchTokens: ['waterfall', 'falls', 'cascade'],
  },
  {
    id: 'forests_wildlife',
    label: 'Forests & wildlife',
    shortLabel: 'Forests & Wildlife',
    nearbyTypes: ['national_park', 'zoo'],
    textQuery: 'forest reserve wildlife sanctuary national park bird sanctuary',
    matchTokens: ['national_park', 'wildlife', 'forest', 'sanctuary', 'reserve', 'zoo', 'tiger', 'safari'],
  },
  {
    id: 'museums',
    label: 'Museums',
    shortLabel: 'Museums',
    nearbyTypes: ['museum', 'art_gallery'],
    textQuery: 'museums art galleries science museum planetarium',
    matchTokens: ['museum', 'gallery', 'planetarium', 'archive'],
  },
  {
    id: 'adventure',
    label: 'Adventure activities',
    shortLabel: 'Adventure',
    nearbyTypes: ['hiking_area'],
    textQuery: 'adventure activities trekking kayaking zipline rock climbing',
    matchTokens: ['hiking', 'trek', 'adventure', 'trail', 'rafting', 'climbing', 'kayak', 'camp'],
  },
  {
    id: 'theme_parks',
    label: 'Theme parks',
    shortLabel: 'Theme Parks',
    nearbyTypes: ['amusement_park', 'water_park'],
    textQuery: 'theme parks amusement parks water parks entertainment park',
    matchTokens: ['amusement_park', 'water_park', 'theme park', 'wonderla', 'film city'],
  },
  {
    id: 'gardens_parks',
    label: 'Gardens & parks',
    shortLabel: 'Gardens & Parks',
    nearbyTypes: ['park', 'botanical_garden'],
    textQuery: 'gardens botanical gardens public parks lakeside promenade',
    matchTokens: ['park', 'garden', 'botanical', 'lake', 'promenade'],
  },
  {
    id: 'shopping',
    label: 'Shopping',
    shortLabel: 'Shopping',
    nearbyTypes: ['shopping_mall', 'market'],
    textQuery: 'famous bazaars handicraft markets local shopping',
    matchTokens: ['shopping', 'market', 'bazaar', 'mall', 'emporium', 'handicraft'],
  },
  {
    id: 'local_food',
    label: 'Local food',
    shortLabel: 'Local Food',
    nearbyTypes: ['restaurant', 'cafe'],
    textQuery: 'famous traditional local food iconic restaurants cafes street food',
    matchTokens: ['restaurant', 'cafe', 'food', 'bakery', 'dhaba', 'sweet', 'dining', 'biryani'],
  },
  {
    id: 'cultural',
    label: 'Cultural destinations',
    shortLabel: 'Cultural',
    nearbyTypes: ['cultural_landmark', 'performing_arts_theater'],
    textQuery: 'cultural center folk arts heritage village theater craft center',
    matchTokens: ['cultural', 'art', 'theater', 'theatre', 'craft', 'auditorium', 'kalakshetra', 'shilparamam'],
  },
  {
    id: 'scenic_viewpoints',
    label: 'Scenic viewpoints',
    shortLabel: 'Viewpoints',
    nearbyTypes: [],
    textQuery: 'scenic viewpoints sunset point overlook lake view',
    matchTokens: ['viewpoint', 'view point', 'observation', 'sunset', 'sunrise', 'overlook', 'lake'],
  },
  {
    id: 'camping',
    label: 'Camping',
    shortLabel: 'Camping',
    nearbyTypes: ['campground'],
    textQuery: 'camping sites glamping eco camp tents',
    matchTokens: ['campground', 'camp', 'tent', 'glamping'],
  },
  {
    id: 'festivals_events',
    label: 'Festivals & events',
    shortLabel: 'Festivals & Events',
    nearbyTypes: [],
    textQuery: 'festival grounds exhibition hall mela cultural events venue',
    matchTokens: ['event', 'festival', 'exhibition', 'fair', 'mela', 'convention'],
  },
  {
    id: 'hidden_gems',
    label: 'Hidden gems',
    shortLabel: 'Hidden Gems',
    nearbyTypes: [],
    textQuery: 'offbeat hidden gems quiet heritage spots local landmarks',
    matchTokens: ['stepwell', 'baoli', 'cave', 'trail', 'ruins', 'observatory', 'ghat'],
  },
];

export interface PlaceLikeMinimal {
  id?: string;
  displayName?: string | {text?: string | null} | null;
  formattedAddress?: string | null;
  location?: {lat: number | (() => number); lng: number | (() => number)} | null;
  types?: string[];
  primaryTypeDisplayName?: string | {text?: string | null} | null;
  editorialSummary?: string | {text?: string | null} | null;
  businessStatus?: string | null;
  nationalPhoneNumber?: string | null;
  websiteURI?: string | null;
  googleMapsURI?: string | null;
  priceLevel?: string | number | null;
  regularOpeningHours?: {
    weekdayDescriptions?: string[] | null;
    periods?: Array<{
      open?: {day?: number; hour?: number; minute?: number};
      close?: {day?: number; hour?: number; minute?: number};
    }> | null;
  } | null;
  currentOpeningHours?: {
    weekdayDescriptions?: string[] | null;
    openNow?: boolean | null;
  } | null;
  rating?: number | null;
  userRatingCount?: number | null;
  goodForChildren?: boolean | null;
  accessibilityOptions?: {
    wheelchairAccessibleEntrance?: boolean | null;
    wheelchairAccessibleParking?: boolean | null;
  } | null;
  reviews?: Array<{
    authorAttribution?: {displayName?: string | null} | null;
    rating?: number | null;
    relativePublishTimeDescription?: string | null;
    text?: string | {text?: string | null} | null;
  }> | null;
  photos?: Array<{
    getURI?: (opts: {maxWidth?: number; maxHeight?: number}) => string;
    authorAttributions?: Array<{displayName?: string | null}>;
  }> | null;
  isOpen?: (date?: Date) => Promise<boolean | undefined>;
  fetchFields?: (options: {fields: string[]}) => Promise<unknown>;
}

export interface PlacesLibMinimal {
  Place: {
    searchNearby?: (request: Record<string, unknown>) => Promise<{places: PlaceLikeMinimal[]}>;
    searchByText: (request: Record<string, unknown>) => Promise<{places: PlaceLikeMinimal[]}>;
  };
}

const RICH_NEARBY_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'priceLevel',
  'rating',
  'userRatingCount',
  'photos',
  'regularOpeningHours',
  'currentOpeningHours',
  'googleMapsURI',
  'accessibilityOptions',
  'goodForChildren',
];

const SAFE_NEARBY_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'priceLevel',
  'rating',
  'userRatingCount',
  'photos',
  'regularOpeningHours',
  'googleMapsURI',
];

export const FULL_ATTRACTION_DETAIL_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'nationalPhoneNumber',
  'websiteURI',
  'googleMapsURI',
  'priceLevel',
  'regularOpeningHours',
  'currentOpeningHours',
  'rating',
  'userRatingCount',
  'reviews',
  'photos',
  'accessibilityOptions',
  'goodForChildren',
];

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

export function computeBoundsFromRadius(
  lat: number,
  lng: number,
  radiusKm: number,
): {north: number; south: number; east: number; west: number} {
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.32 * cosLat);
  return {
    north: Math.min(37.5, lat + latDelta),
    south: Math.max(6.0, lat - latDelta),
    east: Math.min(97.8, lng + lngDelta),
    west: Math.max(67.8, lng - lngDelta),
  };
}

function readText(raw: string | {text?: string | null} | null | undefined): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed || undefined;
  }
  if (typeof raw === 'object' && typeof raw.text === 'string') {
    const trimmed = raw.text.trim();
    return trimmed || undefined;
  }
  return undefined;
}

function mapPriceTier(
  level?: string | number | null,
): {tier: 'free' | 'budget' | 'moderate' | 'premium'; label: string} | undefined {
  if (level === null || level === undefined) return undefined;
  const raw = String(level).toUpperCase();
  if (raw === '0' || raw.includes('FREE')) return {tier: 'free', label: 'Free Entry'};
  if (raw === '1' || raw.includes('INEXPENSIVE')) return {tier: 'budget', label: 'Budget (₹)'};
  if (raw === '2' || raw.includes('MODERATE')) return {tier: 'moderate', label: 'Moderate (₹₹)'};
  if (raw === '3' || (raw.includes('EXPENSIVE') && !raw.includes('VERY'))) {
    return {tier: 'premium', label: 'Upscale (₹₹₹)'};
  }
  if (raw === '4' || raw.includes('VERY_EXPENSIVE')) {
    return {tier: 'premium', label: 'Premium (₹₹₹₹)'};
  }
  return undefined;
}

function formatCategoryFromTypes(types: string[]): string {
  const skipped = new Set(['point_of_interest', 'establishment', 'political', 'geocode']);
  const candidate = types.find((t) => !skipped.has(t)) ?? types[0];
  if (!candidate) return 'Attraction';
  return candidate.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function inferMatchedCategories(
  name: string,
  categoryLabel: string,
  types: string[],
  rating?: number,
  userRatingCount?: number,
): NearbyCategoryId[] {
  const haystack = `${name} ${categoryLabel} ${types.join(' ')}`.toLowerCase();
  const matched: NearbyCategoryId[] = [];

  for (const def of NEARBY_CATEGORIES) {
    if (def.id === 'all') continue;
    if (def.id === 'hidden_gems') {
      if (
        (typeof rating === 'number' &&
          rating >= 4.2 &&
          typeof userRatingCount === 'number' &&
          userRatingCount > 0 &&
          userRatingCount < 500) ||
        def.matchTokens.some((tok) => haystack.includes(tok))
      ) {
        matched.push('hidden_gems');
      }
      continue;
    }
    const typeHit = def.nearbyTypes.some((t) => types.includes(t));
    const tokenHit = def.matchTokens.some((tok) => haystack.includes(tok));
    if (typeHit || tokenHit) {
      matched.push(def.id);
    }
  }

  return matched;
}

const TOURISM_PLACE_TYPES = new Set([
  'tourist_attraction',
  'historical_place',
  'historical_landmark',
  'monument',
  'museum',
  'art_gallery',
  'national_park',
  'zoo',
  'beach',
  'hiking_area',
  'natural_feature',
  'amusement_park',
  'water_park',
  'botanical_garden',
  'campground',
  'cultural_landmark',
  'performing_arts_theater',
  'place_of_worship',
  'hindu_temple',
  'mosque',
  'church',
]);

const ORDINARY_BUSINESS_TYPES = new Set([
  'restaurant',
  'cafe',
  'bakery',
  'shopping_mall',
  'market',
  'store',
  'supermarket',
  'lodging',
  'hotel',
  'gas_station',
  'bank',
  'pharmacy',
  'hospital',
  'school',
]);

function isLikelyTouristPlace(
  place: PlaceLikeMinimal,
  mapped: NearbyAttraction,
  requestedCategory: NearbyCategoryId,
): boolean {
  const types = Array.isArray(place.types) ? place.types : [];
  const hasTourismType = types.some((type) => TOURISM_PLACE_TYPES.has(type));
  const hasOrdinaryBusinessType = types.some((type) => ORDINARY_BUSINESS_TYPES.has(type));
  const hasNonBusinessCategory = mapped.matchedCategories.some(
    (category) => category !== 'local_food' && category !== 'shopping',
  );

  if (requestedCategory === 'local_food' || requestedCategory === 'shopping') {
    return mapped.matchedCategories.includes(requestedCategory);
  }
  if (hasTourismType || hasNonBusinessCategory) return true;
  if (hasOrdinaryBusinessType) return false;
  return requestedCategory !== 'all' && mapped.matchedCategories.includes(requestedCategory);
}

function formatStatusLabel(status?: string | null): string | undefined {
  if (!status) return undefined;
  const upper = status.toUpperCase();
  if (upper === 'OPERATIONAL') return 'Operational';
  if (upper === 'CLOSED_TEMPORARILY') return 'Temporarily Closed';
  if (upper === 'CLOSED_PERMANENTLY') return 'Permanently Closed';
  return undefined;
}

export function isQuotaLikeError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.includes('QUOTA')
  );
}

export function mapPlaceToNearbyAttraction(
  place: PlaceLikeMinimal,
  anchorLat: number,
  anchorLng: number,
  requestedCategory: NearbyCategoryId,
  detailsLoaded = false,
): NearbyAttraction | null {
  if (!place.location) return null;
  const lat = typeof place.location.lat === 'function' ? place.location.lat() : place.location.lat;
  const lng = typeof place.location.lng === 'function' ? place.location.lng() : place.location.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const name = readText(place.displayName);
  if (!name) return null;

  const formattedAddress =
    typeof place.formattedAddress === 'string' && place.formattedAddress.trim()
      ? place.formattedAddress.trim()
      : 'India';
  const id = place.id || `${name}-${lat.toFixed(4)}-${lng.toFixed(4)}`;
  const types = Array.isArray(place.types) ? place.types : [];
  const categoryLabel =
    readText(place.primaryTypeDisplayName) ?? formatCategoryFromTypes(types);
  const rating = typeof place.rating === 'number' ? place.rating : undefined;
  const userRatingCount =
    typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined;

  const matchedCategories = inferMatchedCategories(
    name,
    categoryLabel,
    types,
    rating,
    userRatingCount,
  );
  const priceInfo = mapPriceTier(place.priceLevel);

  const rawHours =
    place.currentOpeningHours?.weekdayDescriptions ?? place.regularOpeningHours?.weekdayDescriptions;
  const openingHours = Array.isArray(rawHours)
    ? rawHours.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
    : undefined;

  const openNow =
    typeof place.currentOpeningHours?.openNow === 'boolean'
      ? place.currentOpeningHours.openNow
      : undefined;

  const photos: NearbyAttractionPhoto[] = [];
  if (Array.isArray(place.photos)) {
    for (const photo of place.photos.slice(0, 3)) {
      if (typeof photo?.getURI === 'function') {
        try {
          const uri = sanitizeHttpUrl(photo.getURI({maxWidth: 640}));
          if (uri) {
            photos.push({
              uri,
              attribution: photo.authorAttributions?.[0]?.displayName?.trim() || undefined,
            });
          }
        } catch {
          // skip unreadable photo URI
        }
      }
    }
  }

  const reviews: NearbyAttractionReview[] = [];
  if (Array.isArray(place.reviews)) {
    for (const rev of place.reviews.slice(0, 3)) {
      const text = readText(rev?.text);
      if (!text) continue;
      reviews.push({
        authorName: rev.authorAttribution?.displayName?.trim() || 'Google Maps Visitor',
        rating: typeof rev.rating === 'number' ? rev.rating : undefined,
        relativeTime: rev.relativePublishTimeDescription?.trim() || undefined,
        text,
      });
    }
  }

  const wheelchairAccessible =
    typeof place.accessibilityOptions?.wheelchairAccessibleEntrance === 'boolean'
      ? place.accessibilityOptions.wheelchairAccessibleEntrance
      : undefined;

  const goodForChildren =
    typeof place.goodForChildren === 'boolean' ? place.goodForChildren : undefined;

  const googleMapsUrl =
    sanitizeHttpUrl(place.googleMapsURI) ??
    `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${encodeURIComponent(id)}`;

  const distanceKm = calculateDistanceKm(anchorLat, anchorLng, lat, lng);

  return {
    id,
    name,
    formattedAddress,
    lat,
    lng,
    distanceKm,
    categoryLabel,
    matchedCategories,
    types,
    rating,
    userRatingCount,
    openNow,
    openingHours: openingHours && openingHours.length > 0 ? openingHours : undefined,
    businessStatus: formatStatusLabel(place.businessStatus),
    priceTier: priceInfo?.tier,
    entryFeeLabel: priceInfo?.label,
    shortDescription: readText(place.editorialSummary),
    photos: photos.length > 0 ? photos : undefined,
    reviews: reviews.length > 0 ? reviews : undefined,
    goodForChildren,
    wheelchairAccessible,
    googleMapsUrl,
    websiteUrl: sanitizeHttpUrl(place.websiteURI),
    nationalPhoneNumber:
      typeof place.nationalPhoneNumber === 'string' && place.nationalPhoneNumber.trim()
        ? place.nationalPhoneNumber.trim()
        : undefined,
    source: 'google_places',
    detailsLoaded,
  };
}

export interface NearbyDiscoveryResult {
  attractions: NearbyAttraction[];
  rawPlaceRefs: Record<string, PlaceLikeMinimal>;
  usedQueryMode: 'nearby' | 'text';
}

const discoveryCache = new Map<string, NearbyDiscoveryResult>();
const discoveryInFlight = new Map<string, Promise<NearbyDiscoveryResult>>();

export function buildNearbyCacheKey(
  lat: number,
  lng: number,
  radiusKm: number,
  category: NearbyCategoryId,
): string {
  return `${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusKm}|${category}`;
}

async function discoverNearbyAttractionsUncached(params: {
  placesLib: PlacesLibMinimal;
  anchor: NearbyAnchor;
  radiusKm: number;
  category: NearbyCategoryId;
  forceRefresh?: boolean;
}): Promise<NearbyDiscoveryResult> {
  const {placesLib, anchor, radiusKm, category, forceRefresh = false} = params;
  const cacheKey = buildNearbyCacheKey(anchor.lat, anchor.lng, radiusKm, category);
  if (!forceRefresh && discoveryCache.has(cacheKey)) {
    return discoveryCache.get(cacheKey)!;
  }

  const catDef = NEARBY_CATEGORIES.find((c) => c.id === category) ?? NEARBY_CATEGORIES[0];
  const useSearchNearby =
    typeof placesLib.Place.searchNearby === 'function' &&
    radiusKm <= 50 &&
    catDef.nearbyTypes.length > 0;

  let rawPlaces: PlaceLikeMinimal[] = [];
  let usedQueryMode: 'nearby' | 'text' = 'text';

  const runTextSearch = async () => {
    const locationText = anchor.name && anchor.name !== 'Selected Map Area' ? anchor.name : 'India';
    const textQuery = `${catDef.textQuery} near ${locationText}`;
    const bounds = computeBoundsFromRadius(anchor.lat, anchor.lng, radiusKm);

    try {
      const res = await placesLib.Place.searchByText({
        textQuery,
        fields: RICH_NEARBY_FIELDS,
        locationBias: bounds,
        region: 'IN',
        language: 'en',
        maxResultCount: 20,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });
      return res.places ?? [];
    } catch (err) {
      if (isQuotaLikeError(err)) throw err;
      const res = await placesLib.Place.searchByText({
        textQuery,
        fields: SAFE_NEARBY_FIELDS,
        locationBias: bounds,
        region: 'IN',
        language: 'en',
        maxResultCount: 20,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });
      return res.places ?? [];
    }
  };

  if (useSearchNearby && placesLib.Place.searchNearby) {
    try {
      const requestBase = {
        locationRestriction: {
          center: {lat: anchor.lat, lng: anchor.lng},
          radius: Math.min(50000, Math.max(1000, Math.round(radiusKm * 1000))),
        },
        includedPrimaryTypes: catDef.nearbyTypes,
        maxResultCount: 20,
        rankPreference: 'POPULARITY',
        language: 'en',
        region: 'IN',
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      };

      try {
        const res = await placesLib.Place.searchNearby({
          ...requestBase,
          fields: RICH_NEARBY_FIELDS,
        });
        rawPlaces = res.places ?? [];
        usedQueryMode = 'nearby';
      } catch (richErr) {
        if (isQuotaLikeError(richErr)) throw richErr;
        const res = await placesLib.Place.searchNearby({
          ...requestBase,
          fields: SAFE_NEARBY_FIELDS,
        });
        rawPlaces = res.places ?? [];
        usedQueryMode = 'nearby';
      }
    } catch (err) {
      if (isQuotaLikeError(err)) throw err;
      rawPlaces = await runTextSearch();
      usedQueryMode = 'text';
    }
  }

  if (rawPlaces.length === 0) {
    rawPlaces = await runTextSearch();
    usedQueryMode = 'text';
  }

  const seenIds = new Set<string>();
  const attractions: NearbyAttraction[] = [];
  const rawPlaceRefs: Record<string, PlaceLikeMinimal> = {};
  const maxAllowedDistance = radiusKm;

  for (const raw of rawPlaces) {
    const mapped = mapPlaceToNearbyAttraction(raw, anchor.lat, anchor.lng, category, false);
    if (!mapped) continue;
    if (mapped.id === anchor.id) continue;
    if (seenIds.has(mapped.id)) continue;
    if (mapped.distanceKm > maxAllowedDistance) continue;
    if (!isLikelyTouristPlace(raw, mapped, category)) continue;

    seenIds.add(mapped.id);
    attractions.push(mapped);
    rawPlaceRefs[mapped.id] = raw;
  }

  // Enrich open status via Place.isOpen() where supported for the first 10 results (non-blocking best effort)
  await Promise.all(
    attractions.slice(0, 10).map(async (item) => {
      const raw = rawPlaceRefs[item.id];
      if (item.openNow === undefined && raw && typeof raw.isOpen === 'function') {
        try {
          const openState = await raw.isOpen();
          if (typeof openState === 'boolean') {
            item.openNow = openState;
          }
        } catch {
          // leave openNow undefined if unavailable
        }
      }
    }),
  );

  // Recommended order: blend rating + log popularity + proximity
  attractions.sort((a, b) => {
    const scoreA =
      (a.rating ?? 3.8) * 1.5 +
      Math.log10((a.userRatingCount ?? 10) + 10) * 0.9 -
      a.distanceKm * 0.03;
    const scoreB =
      (b.rating ?? 3.8) * 1.5 +
      Math.log10((b.userRatingCount ?? 10) + 10) * 0.9 -
      b.distanceKm * 0.03;
    return scoreB - scoreA;
  });

  const result: NearbyDiscoveryResult = {attractions, rawPlaceRefs, usedQueryMode};
  discoveryCache.set(cacheKey, result);
  return result;
}

export async function discoverNearbyAttractions(params: {
  placesLib: PlacesLibMinimal;
  anchor: NearbyAnchor;
  radiusKm: number;
  category: NearbyCategoryId;
  forceRefresh?: boolean;
}): Promise<NearbyDiscoveryResult> {
  const cacheKey = buildNearbyCacheKey(params.anchor.lat, params.anchor.lng, params.radiusKm, params.category);
  if (!params.forceRefresh && discoveryCache.has(cacheKey)) {
    return discoveryCache.get(cacheKey)!;
  }
  const existing = discoveryInFlight.get(cacheKey);
  if (existing) return existing;

  const pending = discoverNearbyAttractionsUncached(params);
  discoveryInFlight.set(cacheKey, pending);
  try {
    return await pending;
  } finally {
    if (discoveryInFlight.get(cacheKey) === pending) {
      discoveryInFlight.delete(cacheKey);
    }
  }
}

export function isMustVisitAttraction(item: NearbyAttraction): boolean {
  return (
    typeof item.rating === 'number' &&
    item.rating >= 4.4 &&
    typeof item.userRatingCount === 'number' &&
    item.userRatingCount >= 500
  );
}

export function isHiddenGemAttraction(item: NearbyAttraction): boolean {
  return (
    item.matchedCategories.includes('hidden_gems') ||
    (typeof item.rating === 'number' &&
      item.rating >= 4.2 &&
      typeof item.userRatingCount === 'number' &&
      item.userRatingCount > 0 &&
      item.userRatingCount < 500)
  );
}

export interface NearbyFilterAvailability {
  hasRating: boolean;
  hasPopularity: boolean;
  hasOpenNow: boolean;
  hasFreeEntry: boolean;
  hasEntryCost: boolean;
  hasFamilyFriendly: boolean;
  hasAdventure: boolean;
  hasAccessibility: boolean;
  hasDuration: boolean;
  hasMustVisit: boolean;
  hasHiddenGems: boolean;
}

export function getNearbyFilterAvailability(
  items: NearbyAttraction[],
): NearbyFilterAvailability {
  return {
    hasRating: items.some((a) => typeof a.rating === 'number'),
    hasPopularity: items.some((a) => typeof a.userRatingCount === 'number'),
    hasOpenNow: items.some((a) => typeof a.openNow === 'boolean'),
    hasFreeEntry: items.some((a) => a.priceTier === 'free'),
    hasEntryCost: items.some((a) => a.priceTier !== undefined),
    hasFamilyFriendly: items.some((a) => a.goodForChildren === true),
    hasAdventure: items.some((a) => a.matchedCategories.includes('adventure')),
    hasAccessibility: items.some((a) => a.wheelchairAccessible === true),
    hasDuration: items.some((a) => a.durationBucket !== undefined),
    hasMustVisit: items.some((a) => isMustVisitAttraction(a)),
    hasHiddenGems: items.some((a) => isHiddenGemAttraction(a)),
  };
}

export function applyNearbyFilters(
  items: NearbyAttraction[],
  filters: NearbyFilterState,
): NearbyAttraction[] {
  const filtered = items.filter((item) => {
    if (filters.category !== 'all' && !item.matchedCategories.includes(filters.category)) {
      return false;
    }
    if (filters.maxDistanceKm !== null && item.distanceKm > filters.maxDistanceKm) {
      return false;
    }
    if (filters.minRating !== null && (item.rating ?? 0) < filters.minRating) {
      return false;
    }
    if (filters.openNowOnly && item.openNow !== true) {
      return false;
    }
    if (filters.freeEntryOnly && item.priceTier !== 'free') {
      return false;
    }
    if (filters.entryCost !== 'any' && item.priceTier !== filters.entryCost) {
      return false;
    }
    if (filters.familyFriendlyOnly && item.goodForChildren !== true) {
      return false;
    }
    if (filters.adventureOnly && !item.matchedCategories.includes('adventure')) {
      return false;
    }
    if (filters.accessibleOnly && item.wheelchairAccessible !== true) {
      return false;
    }
    if (filters.duration !== 'any' && item.durationBucket !== filters.duration) {
      return false;
    }
    if (filters.mustVisitOnly && !isMustVisitAttraction(item)) {
      return false;
    }
    if (filters.hiddenGemsOnly && !isHiddenGemAttraction(item)) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (filters.sortBy === 'distance') {
    sorted.sort((a, b) => a.distanceKm - b.distanceKm);
  } else if (filters.sortBy === 'rating') {
    sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  } else if (filters.sortBy === 'popularity') {
    sorted.sort((a, b) => (b.userRatingCount ?? 0) - (a.userRatingCount ?? 0));
  }

  return sorted;
}

export function getCuratedNearbyFallback(
  anchorLat: number,
  anchorLng: number,
  radiusKm = MAX_RADIUS_KM,
): NearbyAttraction[] {
  const candidates: Array<NearbyAttraction | null> = SAMPLE_DESTINATIONS.map((dest) => {
    const distanceKm = calculateDistanceKm(
      anchorLat,
      anchorLng,
      dest.coordinates.lat,
      dest.coordinates.lng,
    );

    const categoryMap: Record<string, NearbyCategoryId[]> = {
      Mountains: ['mountains_hills', 'scenic_viewpoints', 'adventure'],
      'High-Altitude': ['mountains_hills', 'scenic_viewpoints', 'adventure'],
      Heritage: ['historical', 'cultural'],
      'Tea & Hills': ['mountains_hills', 'gardens_parks', 'scenic_viewpoints'],
      Coastal: ['beaches', 'scenic_viewpoints'],
      'Urban Culture': ['historical', 'cultural', 'shopping', 'local_food'],
    };

    if (distanceKm > radiusKm || distanceKm < 0.05) return null;

    return {
      id: `curated:${dest.id}`,
      name: dest.name,
      formattedAddress: `${dest.state}, ${dest.region} India`,
      lat: dest.coordinates.lat,
      lng: dest.coordinates.lng,
      distanceKm,
      categoryLabel: `${dest.category} · Curated Demo`,
      matchedCategories: categoryMap[dest.category] ?? ['cultural'],
      types: [dest.category.toLowerCase()],
      shortDescription: dest.tagline,
      photos: dest.imageUrl ? [{uri: dest.imageUrl, attribution: 'Aevyra Curated Catalog'}] : undefined,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${dest.coordinates.lat},${dest.coordinates.lng}`,
      source: 'curated_demo' as const,
      detailsLoaded: true,
    };
  });

  return candidates
    .filter((item): item is NearbyAttraction => item !== null)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

import {browserMapKey, browserMapId} from '../../services/maps/browserConfig';
import {apiUrl} from '../../services/api/apiBaseUrl';
import {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {sanitizeHttpUrl} from '../../utils/common';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Calendar,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {useTheme} from '../../store/themeStore';
import {THEME_PALETTES} from '../../themes/palettes';
import {useItineraryStops} from '../../store/itineraryStore';
import {
  FULL_ATTRACTION_DETAIL_FIELDS,
  calculateDistanceKm,
  discoverNearbyAttractions,
  isQuotaLikeError,
  mapPlaceToNearbyAttraction,
  type PlaceLikeMinimal,
  type PlacesLibMinimal,
} from '../../services/maps/nearbyAttractions';
import type {
  ExtendedPlacesLib,
  RoutesLibLike,
} from '../../services/maps/placeDetailsService';
import {
  candidateFromNearbyAttraction,
  candidateFromSearchedIndiaPlace,
} from '../../services/itinerary/candidateMappers';
import type {
  Destination,
  NearbyAnchor,
  NearbyAttraction,
  NearbyAttractionBriefSource,
  NearbyCategoryId,
} from '../../types';
import type {DestinationSearchResult} from '../../../../shared/geocodingContracts';
import type {SelectedMapPin} from '../../services/maps/mapProvider';

export interface LatLngBoundsLiteralShape {
  north: number;
  south: number;
  east: number;
  west: number;
}

interface LatLngLike {
  lat: number | (() => number);
  lng: number | (() => number);
}

interface LocalizedTextLike {
  text?: string | null;
}

interface PlaceReviewLike {
  authorAttribution?: {displayName?: string | null} | null;
  rating?: number | null;
  relativePublishTimeDescription?: string | null;
  text?: string | LocalizedTextLike | null;
}

interface PlacePhotoLike {
  getURI?: (opts: {maxWidth?: number; maxHeight?: number}) => string;
  authorAttributions?: Array<{displayName?: string | null}>;
}

interface PlaceLike {
  id?: string;
  displayName?: string | LocalizedTextLike | null;
  formattedAddress?: string | null;
  location?: LatLngLike | null;
  viewport?: unknown | null;
  types?: string[];
  primaryTypeDisplayName?: string | LocalizedTextLike | null;
  editorialSummary?: string | LocalizedTextLike | null;
  businessStatus?: string | null;
  nationalPhoneNumber?: string | null;
  websiteURI?: string | null;
  googleMapsURI?: string | null;
  priceLevel?: string | number | null;
  regularOpeningHours?: {weekdayDescriptions?: string[] | null} | null;
  currentOpeningHours?: {weekdayDescriptions?: string[] | null} | null;
  rating?: number | null;
  userRatingCount?: number | null;
  reviews?: PlaceReviewLike[] | null;
  photos?: PlacePhotoLike[] | null;
  fetchFields: (options: {fields: string[]}) => Promise<unknown>;
}

interface PlacePredictionLike {
  placeId?: string;
  text: {text: string};
  mainText?: {text: string} | null;
  secondaryText?: {text: string} | null;
  toPlace: () => PlaceLike;
}

interface AutocompleteSuggestionLike {
  placePrediction?: PlacePredictionLike | null;
}

interface PlacesLibraryLike {
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (
      request: Record<string, unknown>,
    ) => Promise<{suggestions?: AutocompleteSuggestionLike[]}>;
  };
  Place: {
    searchByText: (request: Record<string, unknown>) => Promise<{places: PlaceLike[]}>;
  };
}

interface CoreLibraryLike {
  LatLngBounds: new () => {
    extend: (point: {lat: number; lng: number}) => void;
  };
}

export interface SearchedPlacePhoto {
  uri: string;
  attribution?: string;
}

export interface SearchedPlaceReview {
  authorName: string;
  rating?: number;
  relativeTime?: string;
  text: string;
}

export interface SearchedPlaceBriefSource {
  title: string;
  uri: string;
}

export interface SearchedIndiaPlace {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  viewport?: unknown | null;
  primaryType?: string;
  editorialSummary?: string;
  businessStatus?: string;
  nationalPhoneNumber?: string;
  websiteUrl?: string;
  googleMapsUrl?: string;
  priceLevelLabel?: string;
  openingHours?: string[];
  photos?: SearchedPlacePhoto[];
  reviews?: SearchedPlaceReview[];
  rating?: number;
  userRatingCount?: number;
  detailsLoaded?: boolean;
  liveOverview?: string;
  liveTimings?: string;
  liveEventsNow?: string;
  liveSources?: SearchedPlaceBriefSource[];
  liveBriefLoading?: boolean;
  source?: 'google' | 'osm';
  providerRef?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
  category?: string;
  boundingBox?: DestinationSearchResult['boundingBox'];
  attribution?: string;
}

interface GroundingReviewSnippet {
  title?: string;
  uri?: string;
  snippet?: string;
}

interface GroundedPlaceSource {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: GroundingReviewSnippet[];
}

interface GroundedMapsResult {
  summary: string;
  places: GroundedPlaceSource[];
}

const FallbackLiveMap = lazy(() =>
  import('./MapLibreExploreView').then((module) => ({default: module.MapLibreExploreView})),
);

const groundingResultCache: Record<string, GroundedMapsResult> = {};
const groundingCacheExpiresAt: Record<string, number> = {};
const groundingInFlight: Record<string, Promise<GroundedMapsResult>> = {};
const groundingCooldownUntil: Record<string, number> = {};
const GROUNDING_CACHE_TTL_MS = 10 * 60_000;
const GROUNDING_CACHE_LIMIT = 64;
const GROUNDING_COOLDOWN_MS = 30_000;
const GROUNDING_MAX_COOLDOWN_MS = 120_000;
let globalGroundingCooldownUntil = 0;
let globalGroundingBackoffStep = 0;

function writeGroundingCache(key: string, value: GroundedMapsResult): void {
  groundingResultCache[key] = value;
  groundingCacheExpiresAt[key] = Date.now() + GROUNDING_CACHE_TTL_MS;
  const keys = Object.keys(groundingResultCache);
  while (keys.length > GROUNDING_CACHE_LIMIT) {
    const oldest = keys.shift();
    if (!oldest) break;
    delete groundingResultCache[oldest];
    delete groundingCacheExpiresAt[oldest];
  }
}

interface MapsLibraryLike {
  Circle: new (options: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
    setOptions: (options: Record<string, unknown>) => void;
  };
}

export interface NearbyDiscoveryStatus {
  loading: boolean;
  error: string | null;
  quotaExceeded: boolean;
  offline: boolean;
  apiUnavailable: boolean;
  queryMode?: 'nearby' | 'text';
}

interface GoogleMapsExploreViewProps {
  destinations: Destination[];
  selectedDestination?: Destination;
  onSelectDestination: (id: string) => void;
  onSelectSearchedPlace?: (place: SearchedIndiaPlace | null) => void;
  nearbyAnchor?: NearbyAnchor;
  nearbyRadiusKm?: number;
  nearbyCategory?: NearbyCategoryId;
  nearbyDiscoveryNonce?: number;
  nearbyAttractions?: NearbyAttraction[];
  selectedNearbyAttraction?: NearbyAttraction | null;
  nearbyShowSignal?: number;
  onNearbyDiscovered?: (attractions: NearbyAttraction[], mode: 'nearby' | 'text') => void;
  onNearbyStatusChange?: (status: NearbyDiscoveryStatus) => void;
  onSelectNearbyAttraction?: (attraction: NearbyAttraction) => void;
  onViewNearbyDetails?: (attraction: NearbyAttraction) => void;
  onViewSearchedPlaceDetails?: (place: SearchedIndiaPlace) => void;
  onViewDestinationDetails?: (dest: Destination) => void;
  onMapsLibsReady?: (libs: {
    placesLib: ExtendedPlacesLib | null;
    routesLib: RoutesLibLike | null;
  }) => void;
  onSearchThisArea?: (lat: number, lng: number) => void;
  onNearbyAttractionUpdated?: (attraction: NearbyAttraction) => void;
  mapFocus?: {lat: number; lon: number; label: string; nonce: number} | null;
  selectedPin?: SelectedMapPin | null;
  userGpsLocation?: {lat: number; lng: number; accuracyMeters?: number} | null;
  onMapClick?: (lat: number, lng: number) => void;
  enableGroundingGuide?: boolean;
  forceMapLibre?: boolean;
  heightClass?: string;
}

type MapSurfaceType = 'roadmap' | 'terrain' | 'satellite';

const INDIA_DEFAULT_CENTER = {lat: 22.5937, lng: 78.9629};
const INDIA_DEFAULT_ZOOM = 4.6;
const INDIA_BOUNDS: LatLngBoundsLiteralShape = {
  north: 37.1,
  south: 6.5,
  east: 97.5,
  west: 68.0,
};

const CORE_SEARCH_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'viewport',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'googleMapsURI',
  'rating',
  'userRatingCount',
];

const FULL_PLACE_DETAIL_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'viewport',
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
];

const QUICK_TOPICS: Array<{id: string; label: string; prompt: string}> = [
  {
    id: 'highlights',
    label: 'Top Spots',
    prompt: 'Top scenic viewpoints, landmarks, and must-visit highlights',
  },
  {
    id: 'stays',
    label: 'Boutique Stays',
    prompt: 'Well-regarded areas and scenic boutique hotels or homestays',
  },
  {
    id: 'dining',
    label: 'Local Dining',
    prompt: 'Popular local cafés and traditional regional restaurants',
  },
  {
    id: 'trails',
    label: 'Hidden Gems',
    prompt: 'Quiet nature trails, offbeat viewpoints, and nearby day trips',
  },
];

function isQuotaError(err: unknown): boolean {
  const message = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    message.includes('OVER_QUERY_LIMIT') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    message.includes('QUOTA')
  );
}

function extractTextValue(raw: string | LocalizedTextLike | null | undefined): string | undefined {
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

function readLatLngLiteral(
  location: LatLngLike | null | undefined,
): {lat: number; lng: number} | null {
  if (!location) return null;
  const lat = typeof location.lat === 'function' ? location.lat() : location.lat;
  const lng = typeof location.lng === 'function' ? location.lng() : location.lng;
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }
  return {lat, lng};
}

function formatPlaceCategory(types?: string[]): string | undefined {
  if (!Array.isArray(types) || types.length === 0) return undefined;
  const skipped = new Set(['point_of_interest', 'establishment', 'political', 'geocode']);
  const candidate = types.find((t) => !skipped.has(t)) ?? types[0];
  return candidate.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatBusinessStatus(status?: string | null): string | undefined {
  if (!status) return undefined;
  const upper = status.toUpperCase();
  if (upper === 'OPERATIONAL') return 'Operational';
  if (upper === 'CLOSED_TEMPORARILY') return 'Temporarily Closed';
  if (upper === 'CLOSED_PERMANENTLY') return 'Permanently Closed';
  return undefined;
}

function formatPriceLevel(level?: string | number | null): string | undefined {
  if (level === null || level === undefined) return undefined;
  const raw = String(level).toUpperCase();
  if (raw === '0' || raw.includes('FREE')) return 'Free Entry';
  if (raw === '1' || raw.includes('INEXPENSIVE')) return 'Budget (₹)';
  if (raw === '2' || raw.includes('MODERATE')) return 'Moderate (₹₹)';
  if (raw === '3' || raw.includes('EXPENSIVE') && !raw.includes('VERY')) return 'Upscale (₹₹₹)';
  if (raw === '4' || raw.includes('VERY_EXPENSIVE')) return 'Luxury (₹₹₹₹)';
  return undefined;
}

function toSearchedIndiaPlace(
  place: PlaceLike,
  fallbackName: string,
  detailsLoaded = false,
): SearchedIndiaPlace | null {
  const coords = readLatLngLiteral(place.location);
  if (!coords) return null;

  const displayName = extractTextValue(place.displayName) ?? fallbackName;
  const formattedAddress =
    typeof place.formattedAddress === 'string' && place.formattedAddress.trim()
      ? place.formattedAddress.trim()
      : 'India';
  const id = place.id || `${displayName}-${coords.lat.toFixed(4)}-${coords.lng.toFixed(4)}`;

  const primaryType =
    extractTextValue(place.primaryTypeDisplayName) ?? formatPlaceCategory(place.types);
  const editorialSummary = extractTextValue(place.editorialSummary);
  const businessStatus = formatBusinessStatus(place.businessStatus);
  const nationalPhoneNumber =
    typeof place.nationalPhoneNumber === 'string' && place.nationalPhoneNumber.trim()
      ? place.nationalPhoneNumber.trim()
      : undefined;
  const websiteUrl = sanitizeHttpUrl(place.websiteURI);
  const googleMapsUrl =
    sanitizeHttpUrl(place.googleMapsURI) ??
    `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}&query_place_id=${encodeURIComponent(id)}`;
  const priceLevelLabel = formatPriceLevel(place.priceLevel);

  const rawOpeningLines =
    place.currentOpeningHours?.weekdayDescriptions ?? place.regularOpeningHours?.weekdayDescriptions;
  const openingHours = Array.isArray(rawOpeningLines)
    ? rawOpeningLines.filter(
        (line): line is string => typeof line === 'string' && line.trim().length > 0,
      )
    : undefined;

  const photos: SearchedPlacePhoto[] = [];
  if (Array.isArray(place.photos)) {
    for (const photo of place.photos.slice(0, 3)) {
      if (typeof photo?.getURI === 'function') {
        try {
          const uri = sanitizeHttpUrl(photo.getURI({maxWidth: 720}));
          if (uri) {
            const attribution = photo.authorAttributions?.[0]?.displayName?.trim() || undefined;
            photos.push({uri, attribution});
          }
        } catch {
          // ignore unresolvable photo URL
        }
      }
    }
  }

  const reviews: SearchedPlaceReview[] = [];
  if (Array.isArray(place.reviews)) {
    for (const review of place.reviews.slice(0, 3)) {
      const reviewText = extractTextValue(review?.text);
      if (!reviewText) continue;
      reviews.push({
        authorName: review.authorAttribution?.displayName?.trim() || 'Google Maps Visitor',
        rating: typeof review.rating === 'number' ? review.rating : undefined,
        relativeTime: review.relativePublishTimeDescription?.trim() || undefined,
        text: reviewText,
      });
    }
  }

  return {
    id,
    name: displayName,
    formattedAddress,
    lat: coords.lat,
    lng: coords.lng,
    viewport: place.viewport ?? null,
    primaryType,
    editorialSummary,
    businessStatus,
    nationalPhoneNumber,
    websiteUrl,
    googleMapsUrl,
    priceLevelLabel,
    openingHours: openingHours && openingHours.length > 0 ? openingHours : undefined,
    photos: photos.length > 0 ? photos : undefined,
    reviews: reviews.length > 0 ? reviews : undefined,
    rating: typeof place.rating === 'number' ? place.rating : undefined,
    userRatingCount:
      typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
    detailsLoaded,
  };
}

function renderFormattedSummary(summary: string) {
  const lines = summary
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, index) => {
    const isBullet = line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line);
    const cleaned = line.replace(/^([-*]|\d+\.)\s+/, '');
    const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);

    const content = parts.map((segment, partIndex) => {
      if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
        return (
          <strong key={partIndex} className="font-semibold text-[var(--text-primary)]">
            {segment.slice(2, -2)}
          </strong>
        );
      }
      return <span key={partIndex}>{segment}</span>;
    });

    if (isBullet) {
      return (
        <div
          key={index}
          className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
        >
          <span
            className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--primary)] shrink-0"
            aria-hidden="true"
          />
          <p className="min-w-0">{content}</p>
        </div>
      );
    }

    return (
      <p key={index} className="text-xs leading-relaxed text-[var(--text-secondary)]">
        {content}
      </p>
    );
  });
}

function useIndiaAutocomplete(inputString: string, enabled: boolean) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;

  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionLike[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib || !enabled) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::in::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const {AutocompleteSessionToken, AutocompleteSuggestion} = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const request: Record<string, unknown> = {
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['in'],
        language: 'en',
        region: 'IN',
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      };

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(Array.isArray(res.suggestions) ? res.suggestions : []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError('Unable to fetch place suggestions right now.');
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, enabled, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {suggestions, isLoading, error, retry, resetSession};
}

function IndiaMapSearchBar({
  onResults,
  onClear,
  hasActiveSearch,
}: {
  onResults: (
    places: SearchedIndiaPlace[],
    queryLabel: string,
    rawPlaceRefs: Record<string, PlaceLike>,
  ) => void;
  onClear: () => void;
  hasActiveSearch: boolean;
}) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;

  const [inputValue, setInputValue] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRequestRef = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const {
    suggestions,
    isLoading: autocompleteLoading,
    error: autocompleteError,
    retry: retryAutocomplete,
    resetSession,
  } = useIndiaAutocomplete(inputValue, dropdownOpen);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const handleSelectPrediction = useCallback(
    async (suggestion: AutocompleteSuggestionLike) => {
      const pred = suggestion.placePrediction;
      if (!placesLib || !pred) return;

      const requestId = ++searchRequestRef.current;

      const label = pred.mainText?.text || pred.text.text;
      setInputValue(pred.text.text);
      setDropdownOpen(false);
      setSearching(true);
      setSearchError(null);

      try {
        const place = pred.toPlace();
        try {
          await place.fetchFields({fields: FULL_PLACE_DETAIL_FIELDS});
        } catch (detailErr: unknown) {
          if (isQuotaError(detailErr)) throw detailErr;
          await place.fetchFields({fields: CORE_SEARCH_FIELDS});
        }
        resetSession();

        if (searchRequestRef.current !== requestId) return;

        const mapped = toSearchedIndiaPlace(place, label, true);
        if (!mapped) {
          setSearchError('Selected location has no mappable coordinates.');
          return;
        }
        onResults([mapped], mapped.name, {[mapped.id]: place});
      } catch (err: unknown) {
        if (searchRequestRef.current !== requestId) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Could not load details for that location. Try another search.');
      } finally {
        if (searchRequestRef.current === requestId) setSearching(false);
      }
    },
    [placesLib, onResults, resetSession],
  );

  const handleSearchSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || !placesLib) return;

      const requestId = ++searchRequestRef.current;

      setDropdownOpen(false);
      setSearching(true);
      setSearchError(null);

      try {
        const request: Record<string, unknown> = {
          textQuery: trimmed,
          fields: CORE_SEARCH_FIELDS,
          locationBias: INDIA_BOUNDS,
          region: 'IN',
          language: 'en',
          maxResultCount: 10,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        };

        const {places} = await placesLib.Place.searchByText(request);
        resetSession();

        if (searchRequestRef.current !== requestId) return;

        const mapped: SearchedIndiaPlace[] = [];
        const rawPlaceRefs: Record<string, PlaceLike> = {};

        for (const p of places) {
          const item = toSearchedIndiaPlace(p, trimmed, false);
          if (item) {
            mapped.push(item);
            rawPlaceRefs[item.id] = p;
          }
        }

        if (mapped.length === 0) {
          setSearchError(`No locations found across India for "${trimmed}".`);
          return;
        }

        onResults(mapped, trimmed, rawPlaceRefs);
      } catch (err: unknown) {
        if (searchRequestRef.current !== requestId) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Google Maps place search failed. Check your connection and try again.');
      } finally {
        if (searchRequestRef.current === requestId) setSearching(false);
      }
    },
    [inputValue, placesLib, onResults, resetSession],
  );

  const handleClearAll = () => {
    setInputValue('');
    setSearchError(null);
    setDropdownOpen(false);
    resetSession();
    onClear();
  };

  return (
    <div ref={containerRef} className="relative z-30 border-b border-[var(--glass-border)] aevyra-glass-strong rounded-t-2xl">
      <form
        onSubmit={(e) => {
          void handleSearchSubmit(e);
        }}
        className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 sm:p-2.5"
        role="search"
        aria-label="Search any location across India on Google Maps"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-[var(--accent-text)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={inputValue}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setInputValue(e.target.value);
              setSearchError(null);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDropdownOpen(false);
              }
            }}
            placeholder="Search any city, town, village, monument, or place in India..."
            aria-label="Search any location in India on Google Maps"
            aria-expanded={dropdownOpen && suggestions.length > 0}
            aria-autocomplete="list"
            inputMode="search"
            className="w-full min-h-[44px] pl-9 pr-11 py-1.5 rounded-xl bg-[var(--surface-input)] border border-[var(--glass-border)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
          />
          {(inputValue || hasActiveSearch) && (
            <button
              type="button"
              onClick={handleClearAll}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full hover:bg-[var(--interactive-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Clear Google Maps search"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={!placesLib || !inputValue.trim() || searching}
          className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer w-full sm:w-auto"
        >
          {searching ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Searching...</span>
            </>
          ) : (
            <>
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Search India</span>
            </>
          )}
        </button>
      </form>

      {searchError && (
        <p role="alert" className="text-xs text-[var(--semantic-error)] px-3 pb-2">
          {searchError}
        </p>
      )}

      {/* Floating India Place Autocomplete Dropdown */}
      {dropdownOpen &&
        (suggestions.length > 0 || autocompleteLoading || autocompleteError) && (
          <div
            role="listbox"
            aria-label="Matching locations in India"
            className="absolute left-2 right-2 top-[calc(100%+4px)] rounded-2xl aevyra-glass-strong aevyra-card-glow border-[var(--glass-gold-border)] overflow-hidden shadow-[0_24px_60px_-14px_var(--glass-shadow)] max-h-72 overflow-y-auto"
          >
            {autocompleteLoading && suggestions.length === 0 && (
              <div className="px-4 py-3 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                <span>Searching places across India...</span>
              </div>
            )}

            {autocompleteError && (
              <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>{autocompleteError}</span>
                <button
                  type="button"
                  onClick={retryAutocomplete}
                  className="min-h-[40px] px-3 py-1 rounded-full aevyra-glass-gold text-[11px] font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {suggestions.map((suggestion) => {
              const pred = suggestion.placePrediction;
              if (!pred) return null;
              const primary = pred.mainText?.text || pred.text.text;
              const secondary = pred.secondaryText?.text;
              return (
                <button
                  key={pred.placeId || pred.text.text}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => {
                    void handleSelectPrediction(suggestion);
                  }}
                  className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[var(--interactive-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)] border-b last:border-b-0 border-[var(--glass-border)] transition-colors cursor-pointer"
                >
                  <MapPin
                    className="w-4 h-4 text-[var(--accent-text)] mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                      {primary}
                    </p>
                    {secondary && (
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{secondary}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
    </div>
  );
}

function radiusToZoom(radiusKm: number): number {
  if (radiusKm <= 5) return 12.8;
  if (radiusKm <= 10) return 11.8;
  if (radiusKm <= 25) return 10.6;
  if (radiusKm <= 50) return 9.6;
  if (radiusKm <= 75) return 9.0;
  return 8.5;
}

function MapCameraController({
  searchedPlaces,
  activeSearchedId,
  activeSearchedLat,
  activeSearchedLng,
  activeSearchedViewport,
  isSearchedInfoOpen,
  searchSequence,
  selectedId,
  selectedLat,
  selectedLng,
  nearbyAnchorId,
  nearbyAnchorLat,
  nearbyAnchorLng,
  nearbyAnchorSource,
  nearbyRadiusKm,
  selectedNearbyId,
  selectedNearbyLat,
  selectedNearbyLng,
  isNearbyInfoOpen,
  nearbyShowSignal,
  mapFocus,
  fitAllCounter,
}: {
  searchedPlaces: SearchedIndiaPlace[];
  activeSearchedId?: string;
  activeSearchedLat?: number;
  activeSearchedLng?: number;
  activeSearchedViewport?: unknown | null;
  isSearchedInfoOpen: boolean;
  searchSequence: number;
  selectedId?: string;
  selectedLat?: number;
  selectedLng?: number;
  nearbyAnchorId?: string;
  nearbyAnchorLat?: number;
  nearbyAnchorLng?: number;
  nearbyAnchorSource?: NearbyAnchor['source'];
  nearbyRadiusKm?: number;
  selectedNearbyId?: string;
  selectedNearbyLat?: number;
  selectedNearbyLng?: number;
  isNearbyInfoOpen?: boolean;
  nearbyShowSignal?: number;
  mapFocus?: {lat: number; lon: number; label: string; nonce: number} | null;
  fitAllCounter: number;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core') as unknown as CoreLibraryLike | null;
  const prevFitAllRef = useRef(fitAllCounter);
  const prevSearchSeqRef = useRef(searchSequence);
  const prevActiveSearchedIdRef = useRef<string | undefined>(activeSearchedId);
  const prevInfoOpenRef = useRef<boolean>(isSearchedInfoOpen);
  const prevNearbyShowRef = useRef<number>(nearbyShowSignal ?? 0);
  const prevMapFocusNonceRef = useRef<number>(mapFocus?.nonce ?? 0);
  const prevAnchorKeyRef = useRef<string | undefined>(
    nearbyAnchorId ? `${nearbyAnchorId}|${nearbyAnchorSource}` : undefined,
  );
  const prevRadiusRef = useRef<number | undefined>(nearbyRadiusKm);
  const prevSelectedDestRef = useRef<string | undefined>(selectedId);

  useEffect(() => {
    if (!map) return;

    let panTimerId: number | undefined;
    const shiftPinDownForInfoWindow = () => {
      panTimerId = window.setTimeout(() => {
        map.panBy(0, -105);
      }, 140);
    };

    const cleanup = () => {
      if (panTimerId !== undefined) {
        window.clearTimeout(panTimerId);
      }
    };

    if (fitAllCounter !== prevFitAllRef.current) {
      prevFitAllRef.current = fitAllCounter;
      prevInfoOpenRef.current = isSearchedInfoOpen;
      map.panTo(INDIA_DEFAULT_CENTER);
      map.setZoom(INDIA_DEFAULT_ZOOM);
      return cleanup;
    }

    if (
      mapFocus &&
      mapFocus.nonce !== prevMapFocusNonceRef.current &&
      Number.isFinite(mapFocus.lat) &&
      Number.isFinite(mapFocus.lon)
    ) {
      prevMapFocusNonceRef.current = mapFocus.nonce;
      prevAnchorKeyRef.current = nearbyAnchorId ? `${nearbyAnchorId}|${nearbyAnchorSource}` : undefined;
      prevRadiusRef.current = nearbyRadiusKm;
      map.panTo({lat: mapFocus.lat, lng: mapFocus.lon});
      map.setZoom(radiusToZoom(nearbyRadiusKm ?? 25));
      return cleanup;
    }

    if (
      typeof nearbyShowSignal === 'number' &&
      nearbyShowSignal !== prevNearbyShowRef.current &&
      selectedNearbyId &&
      typeof selectedNearbyLat === 'number' &&
      typeof selectedNearbyLng === 'number'
    ) {
      prevNearbyShowRef.current = nearbyShowSignal;
      map.panTo({lat: selectedNearbyLat, lng: selectedNearbyLng});
      const currentZoom = map.getZoom() ?? INDIA_DEFAULT_ZOOM;
      if (currentZoom < 13) {
        map.setZoom(13.5);
      }
      if (isNearbyInfoOpen) {
        shiftPinDownForInfoWindow();
      }
      return cleanup;
    }

    if (searchSequence !== prevSearchSeqRef.current && searchedPlaces.length > 0) {
      prevSearchSeqRef.current = searchSequence;
      prevActiveSearchedIdRef.current = activeSearchedId;
      prevInfoOpenRef.current = isSearchedInfoOpen;
      if (searchedPlaces.length === 1) {
        const single = searchedPlaces[0];
        if (single.viewport) {
          map.fitBounds(single.viewport as Parameters<typeof map.fitBounds>[0], 44);
        } else {
          map.panTo({lat: single.lat, lng: single.lng});
          map.setZoom(13);
        }
        if (isSearchedInfoOpen) {
          shiftPinDownForInfoWindow();
        }
        return cleanup;
      }

      if (coreLib) {
        const bounds = new coreLib.LatLngBounds();
        for (const p of searchedPlaces) {
          bounds.extend({lat: p.lat, lng: p.lng});
        }
        map.fitBounds(bounds as unknown as Parameters<typeof map.fitBounds>[0], 56);
        if (isSearchedInfoOpen) {
          shiftPinDownForInfoWindow();
        }
        return cleanup;
      }
    }

    const activeChanged = activeSearchedId !== prevActiveSearchedIdRef.current;
    const infoReopened = isSearchedInfoOpen && !prevInfoOpenRef.current;
    prevInfoOpenRef.current = isSearchedInfoOpen;

    if (
      activeSearchedId &&
      (activeChanged || infoReopened) &&
      typeof activeSearchedLat === 'number' &&
      typeof activeSearchedLng === 'number'
    ) {
      prevActiveSearchedIdRef.current = activeSearchedId;
      if (activeSearchedViewport && searchedPlaces.length === 1) {
        map.fitBounds(activeSearchedViewport as Parameters<typeof map.fitBounds>[0], 44);
      } else {
        map.panTo({lat: activeSearchedLat, lng: activeSearchedLng});
        const currentZoom = map.getZoom() ?? INDIA_DEFAULT_ZOOM;
        if (currentZoom < 10) {
          map.setZoom(12);
        }
      }
      if (isSearchedInfoOpen) {
        shiftPinDownForInfoWindow();
      }
      return cleanup;
    }

    if (!activeSearchedId) {
      prevActiveSearchedIdRef.current = undefined;
    }

    const anchorKey = nearbyAnchorId ? `${nearbyAnchorId}|${nearbyAnchorSource}` : undefined;
    const anchorChanged = anchorKey !== prevAnchorKeyRef.current;
    const radiusChanged =
      typeof nearbyRadiusKm === 'number' && nearbyRadiusKm !== prevRadiusRef.current;

    if (
      (anchorChanged || radiusChanged) &&
      typeof nearbyAnchorLat === 'number' &&
      typeof nearbyAnchorLng === 'number'
    ) {
      prevAnchorKeyRef.current = anchorKey;
      prevRadiusRef.current = nearbyRadiusKm;
      if (
        anchorChanged &&
        (nearbyAnchorSource === 'gps' || nearbyAnchorSource === 'map_area' || nearbyAnchorSource === 'searched')
      ) {
        map.panTo({lat: nearbyAnchorLat, lng: nearbyAnchorLng});
        map.setZoom(radiusToZoom(nearbyRadiusKm ?? 25));
        return cleanup;
      }
      if (radiusChanged && !isSearchedInfoOpen && !isNearbyInfoOpen) {
        map.panTo({lat: nearbyAnchorLat, lng: nearbyAnchorLng});
        map.setZoom(radiusToZoom(nearbyRadiusKm ?? 25));
        return cleanup;
      }
    }

    if (
      selectedId &&
      selectedId !== prevSelectedDestRef.current &&
      typeof selectedLat === 'number' &&
      typeof selectedLng === 'number'
    ) {
      prevSelectedDestRef.current = selectedId;
      map.panTo({lat: selectedLat, lng: selectedLng});
      const currentZoom = map.getZoom() ?? INDIA_DEFAULT_ZOOM;
      if (currentZoom < 8 || currentZoom > 12) {
        map.setZoom(radiusToZoom(nearbyRadiusKm ?? 25));
      }
    }
  }, [
    map,
    coreLib,
    searchedPlaces,
    activeSearchedId,
    activeSearchedLat,
    activeSearchedLng,
    activeSearchedViewport,
    isSearchedInfoOpen,
    searchSequence,
    selectedId,
    selectedLat,
    selectedLng,
    nearbyAnchorId,
    nearbyAnchorLat,
    nearbyAnchorLng,
    nearbyAnchorSource,
    nearbyRadiusKm,
    selectedNearbyId,
    selectedNearbyLat,
    selectedNearbyLng,
    isNearbyInfoOpen,
    nearbyShowSignal,
    mapFocus,
    fitAllCounter,
  ]);

  return null;
}

function SearchRadiusCircle({
  anchor,
  radiusKm,
  strokeColor,
  fillColor,
  resolvedDark,
}: {
  anchor: NearbyAnchor;
  radiusKm: number;
  strokeColor: string;
  fillColor: string;
  resolvedDark: boolean;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps') as unknown as MapsLibraryLike | null;
  const circleRef = useRef<{
    setMap: (m: unknown) => void;
    setOptions: (opts: Record<string, unknown>) => void;
  } | null>(null);

  useEffect(() => {
    if (!map || !mapsLib || typeof mapsLib.Circle !== 'function') return;

    const options = {
      center: {lat: anchor.lat, lng: anchor.lng},
      radius: Math.max(1000, radiusKm * 1000),
      strokeColor,
      strokeOpacity: 0.78,
      strokeWeight: 2,
      fillColor,
      fillOpacity: resolvedDark ? 0.11 : 0.14,
      clickable: false,
      zIndex: 1,
      map,
    };

    if (!circleRef.current) {
      circleRef.current = new mapsLib.Circle(options);
    } else {
      circleRef.current.setOptions(options);
    }
  }, [map, mapsLib, anchor.lat, anchor.lng, radiusKm, strokeColor, fillColor, resolvedDark]);

  useEffect(() => {
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, []);

  return null;
}

function CurrentLocationAdvancedMarker({
  anchor,
  dotColor,
  haloColor,
  borderColor,
}: {
  anchor: NearbyAnchor;
  dotColor: string;
  haloColor: string;
  borderColor: string;
}) {
  if (anchor.source !== 'gps') return null;

  return (
    <AdvancedMarker
      position={{lat: anchor.lat, lng: anchor.lng}}
      title="Your current location"
      zIndex={100}
    >
      <div
        className="relative flex h-9 w-9 items-center justify-center rounded-full pointer-events-none"
        aria-label="Your current location"
        data-testid="current-location-indicator"
        role="img"
      >
        <span
          className="absolute inset-0 rounded-full"
          style={{backgroundColor: haloColor, opacity: 0.22}}
        />
        <span
          className="relative h-3.5 w-3.5 rounded-full border-2 shadow-sm"
          style={{backgroundColor: dotColor, borderColor}}
        />
      </div>
    </AdvancedMarker>
  );
}

function NearbyDiscoveryBridge({
  anchor,
  radiusKm,
  category,
  discoveryNonce,
  selectedAttraction,
  onDiscovered,
  onStatusChange,
  onAttractionUpdated,
}: {
  anchor: NearbyAnchor;
  radiusKm: number;
  category: NearbyCategoryId;
  discoveryNonce: number;
  selectedAttraction?: NearbyAttraction | null;
  onDiscovered: (attractions: NearbyAttraction[], mode: 'nearby' | 'text') => void;
  onStatusChange: (status: NearbyDiscoveryStatus) => void;
  onAttractionUpdated: (attraction: NearbyAttraction) => void;
}) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibMinimal | null;
  const rawRefs = useRef<Record<string, PlaceLikeMinimal>>({});
  const hydratedIdsRef = useRef<Record<string, boolean>>({});
  const briefCacheRef = useRef<
    Record<
      string,
      {
        overview: string;
        timings: string;
        eventsNow: string;
        sources: NearbyAttractionBriefSource[];
      }
    >
  >({});
  const briefInFlightRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;

    const runDiscovery = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        onStatusChange({
          loading: false,
          error: 'You appear to be offline. Showing curated fallback places.',
          quotaExceeded: false,
          offline: true,
          apiUnavailable: false,
        });
        return;
      }

      if (!placesLib) return;

      onStatusChange({
        loading: true,
        error: null,
        quotaExceeded: false,
        offline: false,
        apiUnavailable: false,
      });

      try {
        const res = await discoverNearbyAttractions({
          placesLib,
          anchor,
          radiusKm,
          category,
          forceRefresh: discoveryNonce > 0,
        });
        if (cancelled) return;
        rawRefs.current = {...rawRefs.current, ...res.rawPlaceRefs};
        onDiscovered(res.attractions, res.usedQueryMode);
        onStatusChange({
          loading: false,
          error: null,
          quotaExceeded: false,
          offline: false,
          apiUnavailable: false,
          queryMode: res.usedQueryMode,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        const quota = isQuotaLikeError(err);
        if (quota) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStatusChange({
          loading: false,
          error: quota
            ? 'Google Places quota reached. Showing curated demonstration places until quota resets.'
            : 'Unable to fetch nearby Google Places right now.',
          quotaExceeded: quota,
          offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
          apiUnavailable: false,
        });
      }
    };

    void runDiscovery();
    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    anchor,
    radiusKm,
    category,
    discoveryNonce,
    onDiscovered,
    onStatusChange,
  ]);

  // Hydrate full details & live brief when an attraction is selected or opened for details
  useEffect(() => {
    if (!selectedAttraction || selectedAttraction.source !== 'google_places') return;
    let cancelled = false;

    const hydrateSelected = async () => {
      let current = selectedAttraction;

      if (!current.detailsLoaded && !hydratedIdsRef.current[current.id]) {
        const raw = rawRefs.current[current.id];
        if (raw && typeof raw.fetchFields === 'function') {
          hydratedIdsRef.current[current.id] = true;
          try {
            await raw.fetchFields({fields: FULL_ATTRACTION_DETAIL_FIELDS});
            if (cancelled) return;
            const enriched = mapPlaceToNearbyAttraction(
              raw,
              anchor.lat,
              anchor.lng,
              category,
              true,
            );
            if (enriched) {
              current = {
                ...enriched,
                openNow: enriched.openNow ?? current.openNow,
                liveOverview: current.liveOverview,
                liveTimings: current.liveTimings,
                liveEventsNow: current.liveEventsNow,
                liveSources: current.liveSources,
                liveBriefLoading: current.liveBriefLoading,
              };
              onAttractionUpdated(current);
            }
          } catch (err: unknown) {
            if (isQuotaLikeError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            if (!cancelled) {
              current = {...current, detailsLoaded: true};
              onAttractionUpdated(current);
            }
          }
        }
      }

      const cachedBrief = briefCacheRef.current[current.id];
      if (cachedBrief && !current.liveOverview) {
        onAttractionUpdated({
          ...current,
          liveOverview: cachedBrief.overview || current.liveOverview,
          liveTimings: cachedBrief.timings || current.liveTimings,
          liveEventsNow: cachedBrief.eventsNow || current.liveEventsNow,
          liveSources: cachedBrief.sources,
          liveBriefLoading: false,
        });
        return;
      }

      if (
        cachedBrief ||
        current.liveOverview ||
        briefInFlightRef.current[current.id] ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return;
      }

      briefInFlightRef.current[current.id] = true;
      onAttractionUpdated({...current, liveBriefLoading: true});

      try {
        const res = await fetch(apiUrl('/api/place-live-brief'), {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            placeName: current.name,
            address: current.formattedAddress,
            category: current.categoryLabel,
            openingHours: current.openingHours,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          overview?: string;
          timings?: string;
          eventsNow?: string;
          sources?: NearbyAttractionBriefSource[];
        };
        if (!res.ok || cancelled) return;

        const briefData = {
          overview: payload.overview ?? '',
          timings: payload.timings ?? '',
          eventsNow: payload.eventsNow ?? '',
          sources: Array.isArray(payload.sources) ? payload.sources : [],
        };
        briefCacheRef.current[current.id] = briefData;
        onAttractionUpdated({
          ...current,
          liveOverview: briefData.overview || current.liveOverview,
          liveTimings: briefData.timings || current.liveTimings,
          liveEventsNow: briefData.eventsNow || current.liveEventsNow,
          liveSources: briefData.sources,
          liveBriefLoading: false,
        });
      } catch {
        if (!cancelled) {
          onAttractionUpdated({...current, liveBriefLoading: false});
        }
      } finally {
        briefInFlightRef.current[current.id] = false;
      }
    };

    void hydrateSelected();
    return () => {
      cancelled = true;
    };
  }, [selectedAttraction, anchor.lat, anchor.lng, category, onAttractionUpdated]);

  return null;
}

function getTodayHoursLine(openingHours?: string[]): string | undefined {
  if (!Array.isArray(openingHours) || openingHours.length === 0) return undefined;
  const todayDayName = new Date().toLocaleDateString('en-US', {weekday: 'long'});
  return openingHours.find((line) => line.toLowerCase().startsWith(todayDayName.toLowerCase())) ?? openingHours[0];
}

function MapsSdkBridge({
  onReady,
}: {
  onReady?: (libs: {
    placesLib: ExtendedPlacesLib | null;
    routesLib: RoutesLibLike | null;
  }) => void;
}) {
  const placesLib = useMapsLibrary('places') as unknown as ExtendedPlacesLib | null;
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;

  useEffect(() => {
    onReady?.({placesLib, routesLib});
  }, [placesLib, routesLib, onReady]);

  return null;
}

function DestinationAdvancedMarker({
  destination,
  isSelected,
  isInfoOpen,
  resolvedDark,
  pinBackground,
  pinSelectedBackground,
  pinBorder,
  pinGlyph,
  onSelect,
  onViewDetails,
  onCloseInfo,
}: {
  destination: Destination;
  isSelected: boolean;
  isInfoOpen: boolean;
  resolvedDark: boolean;
  pinBackground: string;
  pinSelectedBackground: string;
  pinBorder: string;
  pinGlyph: string;
  onSelect: (id: string) => void;
  onViewDetails?: (dest: Destination) => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const surfaceClass =
    'bg-[var(--bg-glass)] border-[var(--glass-gold-border)] text-[var(--text-primary)] shadow-[0_0_28px_-4px_var(--card-glow),0_18px_40px_-12px_var(--glass-shadow),inset_0_1px_0_var(--glass-highlight)]';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: destination.coordinates.lat, lng: destination.coordinates.lng}}
        title={`${destination.name}, ${destination.state}`}
        zIndex={isSelected ? 1000 : 10}
        onClick={() => onSelect(destination.id)}
      >
        <Pin
          background={isSelected ? pinSelectedBackground : pinBackground}
          borderColor={pinBorder}
          glyphColor={pinGlyph}
          scale={isSelected ? 1.22 : 1}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} pixelOffset={[0, -6]} headerDisabled maxWidth={315} onCloseClick={onCloseInfo}>
          <div
            className={`relative w-[265px] sm:w-[295px] rounded-2xl backdrop-blur-2xl backdrop-saturate-150 border p-3.5 space-y-2 overflow-hidden ${surfaceClass}`}
          >
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${
                resolvedDark
                  ? 'from-white/20 via-white/5 to-transparent'
                  : 'from-white/60 via-white/15 to-transparent'
              }`}
              aria-hidden="true"
            />
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[var(--accent-text)]">
                  {destination.state} · {destination.category}
                </p>
                <p className="font-display text-base font-semibold leading-tight mt-0.5 text-[var(--text-primary)]">
                  {destination.name}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseInfo}
                aria-label="Close place card"
                className="min-w-[28px] min-h-[28px] rounded-full flex items-center justify-center bg-[var(--glass-light)] hover:bg-[var(--glass-medium)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="relative z-10 text-xs leading-relaxed text-[var(--text-secondary)]">
              {destination.tagline}
            </p>
            <div className="relative z-10 flex items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] flex items-center gap-1.5 font-medium text-[var(--accent-text)]">
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{destination.bestSeason}</span>
              </p>
              {onViewDetails && (
                <button
                  type="button"
                  onClick={() => onViewDetails(destination)}
                  className="min-h-[30px] px-2.5 py-1 rounded-full aevyra-gold-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Eye className="w-3 h-3" aria-hidden="true" />
                  <span>Full Info</span>
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function NearbyAttractionAdvancedMarker({
  attraction,
  index,
  isSelected,
  isInfoOpen,
  resolvedDark,
  pinBackground,
  pinSelectedBackground,
  pinBorder,
  pinGlyph,
  isAddedToItinerary,
  onSelect,
  onViewDetails,
  onAddToItinerary,
  onCloseInfo,
}: {
  attraction: NearbyAttraction;
  index: number;
  isSelected: boolean;
  isInfoOpen: boolean;
  resolvedDark: boolean;
  pinBackground: string;
  pinSelectedBackground: string;
  pinBorder: string;
  pinGlyph: string;
  isAddedToItinerary: boolean;
  onSelect: (attraction: NearbyAttraction) => void;
  onViewDetails: (attraction: NearbyAttraction) => void;
  onAddToItinerary: (attraction: NearbyAttraction) => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const distanceLabel =
    attraction.distanceKm < 1
      ? `${Math.max(50, Math.round(attraction.distanceKm * 1000))} m`
      : `${attraction.distanceKm.toFixed(1)} km`;

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${attraction.lat},${attraction.lng}`,
  )}`;

  const surfaceClass =
    'bg-[var(--bg-glass)] border-[var(--glass-gold-border)] text-[var(--text-primary)] shadow-[0_0_30px_-4px_var(--card-glow),0_18px_42px_-12px_var(--glass-shadow),inset_0_1px_0_var(--glass-highlight)]';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: attraction.lat, lng: attraction.lng}}
        title={`${attraction.name} (${distanceLabel})`}
        zIndex={isSelected ? 1080 : 120 + Math.max(0, 40 - index)}
        onClick={() => onSelect(attraction)}
      >
        <Pin
          background={isSelected ? pinSelectedBackground : pinBackground}
          borderColor={pinBorder}
          glyphColor={pinGlyph}
          glyph={String(index + 1)}
          scale={isSelected ? 1.24 : 0.96}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow
          anchor={marker}
          pixelOffset={[0, -4]}
          headerDisabled
          maxWidth={340}
          onCloseClick={onCloseInfo}
        >
          <div
            className={`relative w-[275px] sm:w-[315px] rounded-2xl backdrop-blur-2xl backdrop-saturate-150 border p-3.5 space-y-2.5 overflow-hidden ${surfaceClass}`}
          >
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${
                resolvedDark
                  ? 'from-white/18 via-white/4 to-transparent'
                  : 'from-white/60 via-white/15 to-transparent'
              }`}
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--accent-text)] truncate">
                  {attraction.categoryLabel.replace(/\s*·\s*Curated Demo/i, '')} ·{' '}
                  <span
                    className="font-mono-tabular"
                    title="Straight-line distance from the selected location; road distance may differ"
                  >
                    {distanceLabel}
                  </span>
                </p>
                <h4 className="font-display text-[15px] sm:text-base font-semibold leading-snug line-clamp-2 text-[var(--text-primary)]">
                  {attraction.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={onCloseInfo}
                aria-label="Close attraction card"
                className="min-w-[28px] min-h-[28px] rounded-full flex items-center justify-center bg-[var(--glass-light)] hover:bg-[var(--glass-medium)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
              {typeof attraction.rating === 'number' && (
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] font-mono-tabular">
                  <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>{attraction.rating.toFixed(1)}</span>
                  {typeof attraction.userRatingCount === 'number' && (
                    <span className="font-normal text-[var(--text-muted)]">
                      ({attraction.userRatingCount.toLocaleString('en-IN')})
                    </span>
                  )}
                </span>
              )}
              {typeof attraction.openNow === 'boolean' && (
                <span
                  className={`font-semibold ${
                    attraction.openNow
                      ? 'text-[var(--semantic-success)]'
                      : 'text-[var(--semantic-warning)]'
                  }`}
                >
                  {attraction.openNow ? 'Open Now' : 'Closed'}
                </span>
              )}
              {attraction.entryFeeLabel && (
                <span className="text-[var(--text-secondary)]">{attraction.entryFeeLabel}</span>
              )}
            </div>

            {(attraction.liveOverview || attraction.shortDescription) && (
              <p className="relative z-10 text-[11px] leading-snug text-[var(--text-secondary)] line-clamp-2">
                {attraction.liveOverview || attraction.shortDescription}
              </p>
            )}

            <div className="relative z-10 flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onViewDetails(attraction)}
                className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Details</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToItinerary(attraction)}
                className={`min-h-[34px] flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                  isAddedToItinerary
                    ? 'aevyra-glass-gold text-[var(--text-primary)]'
                    : 'aevyra-gold-btn'
                }`}
              >
                {isAddedToItinerary ? (
                  <>
                    <Check className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>In Itinerary</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add</span>
                  </>
                )}
              </button>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                aria-label={`Get directions to ${attraction.name}`}
              >
                <Navigation className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function SearchedPlaceAdvancedMarker({
  place,
  isSelected,
  isInfoOpen,
  resolvedDark,
  pinBackground,
  pinSelectedBackground,
  pinBorder,
  pinGlyph,
  isAddedToItinerary,
  onSelect,
  onViewDetails,
  onAddToItinerary,
  onCloseInfo,
}: {
  place: SearchedIndiaPlace;
  isSelected: boolean;
  isInfoOpen: boolean;
  resolvedDark: boolean;
  pinBackground: string;
  pinSelectedBackground: string;
  pinBorder: string;
  pinGlyph: string;
  isAddedToItinerary: boolean;
  onSelect: (place: SearchedIndiaPlace) => void;
  onViewDetails?: (place: SearchedIndiaPlace) => void;
  onAddToItinerary: (place: SearchedIndiaPlace) => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const surfaceClass =
    'bg-[var(--bg-glass)] border-[var(--glass-gold-border)] text-[var(--text-primary)] shadow-[0_0_32px_-4px_var(--card-glow),0_20px_44px_-12px_var(--glass-shadow),inset_0_1px_0_var(--glass-highlight)]';

  const labelTone = 'text-[var(--accent-text)]';
  const bodyTone = 'text-[var(--text-primary)]';
  const mutedTone = 'text-[var(--text-secondary)]';
  const subBoxTone = 'bg-[var(--glass-light)] border-[var(--glass-border)]';

  const overviewText = place.liveOverview || place.editorialSummary;
  const timingsText = place.liveTimings || getTodayHoursLine(place.openingHours);
  const eventsText = place.liveEventsNow;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: place.lat, lng: place.lng}}
        title={`${place.name} — ${place.formattedAddress}`}
        zIndex={isSelected ? 1100 : 100}
        onClick={() => onSelect(place)}
      >
        <Pin
          background={isSelected ? pinSelectedBackground : pinBackground}
          borderColor={pinBorder}
          glyphColor={pinGlyph}
          scale={isSelected ? 1.26 : 1.04}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow
          anchor={marker}
          pixelOffset={[0, -4]}
          headerDisabled
          maxWidth={355}
          onCloseClick={onCloseInfo}
        >
          <div
            className={`relative w-[285px] sm:w-[335px] rounded-2xl backdrop-blur-2xl backdrop-saturate-150 border p-3.5 space-y-2 overflow-hidden ${surfaceClass}`}
          >
            {/* Glossy top-left glass reflection */}
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${
                resolvedDark
                  ? 'from-white/20 via-white/5 to-transparent'
                  : 'from-white/65 via-white/20 to-transparent'
              }`}
              aria-hidden="true"
            />

            {/* Header with category, title & custom close button */}
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className={`text-[11px] font-medium truncate ${labelTone}`}>
                  {place.primaryType ?? 'Location in India'}
                  {place.businessStatus ? ` · ${place.businessStatus}` : ''}
                </p>
                <h4 className="font-display text-[15px] sm:text-base font-semibold leading-snug line-clamp-2 text-[var(--text-primary)]">
                  {place.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={onCloseInfo}
                aria-label="Close place details"
                className="min-w-[28px] min-h-[28px] rounded-full flex items-center justify-center bg-[var(--glass-light)] hover:bg-[var(--glass-medium)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Address & Rating */}
            <div className="relative z-10 space-y-0.5">
              <p className={`text-[11px] leading-snug truncate ${mutedTone}`}>{place.formattedAddress}</p>
              {typeof place.rating === 'number' && (
                <p className={`text-[11px] font-semibold font-mono-tabular inline-flex items-center gap-1 ${labelTone}`}>
                  <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>{place.rating.toFixed(1)}</span>
                  {typeof place.userRatingCount === 'number' && (
                    <span className={`font-normal ${mutedTone}`}>
                      ({place.userRatingCount.toLocaleString('en-IN')} reviews)
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* Full details, timings & current events (compact scroll-safe) */}
            <div className="relative z-10 max-h-[142px] overflow-y-auto space-y-1.5 pr-0.5">
              {place.liveBriefLoading && !overviewText && !timingsText && (
                <div className={`rounded-xl border p-2 flex items-center gap-2 text-[11px] ${subBoxTone} ${bodyTone}`}>
                  <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${labelTone}`} />
                  <span>Loading full place info, timings &amp; current events...</span>
                </div>
              )}

              {overviewText && (
                <div className={`rounded-xl border p-2 space-y-0.5 ${subBoxTone}`}>
                  <p className={`text-[10px] font-semibold ${labelTone}`}>
                    About Place
                  </p>
                  <p className={`text-[11px] leading-snug ${bodyTone}`}>{overviewText}</p>
                </div>
              )}

              {timingsText && (
                <div className={`rounded-xl border p-2 space-y-0.5 ${subBoxTone}`}>
                  <p className={`text-[10px] font-semibold inline-flex items-center gap-1 ${labelTone}`}>
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>Visiting Timings</span>
                  </p>
                  <p className={`text-[11px] leading-snug ${bodyTone}`}>{timingsText}</p>
                </div>
              )}

              {eventsText && (
                <div className={`rounded-xl border p-2 space-y-0.5 ${subBoxTone}`}>
                  <p className={`text-[10px] font-semibold inline-flex items-center gap-1 ${labelTone}`}>
                    <Calendar className="w-3 h-3" aria-hidden="true" />
                    <span>Events &amp; Rituals Right Now</span>
                  </p>
                  <p className={`text-[11px] leading-snug ${bodyTone}`}>{eventsText}</p>
                </div>
              )}
            </div>

            {/* Primary Action Buttons */}
            <div className="relative z-10 flex items-center gap-1.5">
              {onViewDetails && (
                <button
                  type="button"
                  onClick={() => onViewDetails(place)}
                  className="min-h-[38px] px-3 py-2 rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Full Info</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddToItinerary(place)}
                className={`flex-1 min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  isAddedToItinerary
                    ? 'aevyra-glass-gold text-[var(--text-primary)]'
                    : 'aevyra-gold-btn'
                }`}
              >
                {isAddedToItinerary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>In Itinerary</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add to Itinerary</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapsApiStatusNotice({
  onStatusChange,
}: {
  onStatusChange?: (status: NearbyDiscoveryStatus) => void;
}) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onStatusChange?.({
        loading: false,
        error: 'Unable to load Google Maps API. Using curated demonstration data instead.',
        quotaExceeded: false,
        offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
        apiUnavailable: true,
      });
    }
  }, [status, onStatusChange]);

  if (status === APILoadingStatus.LOADING) {
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 aevyra-glass-medium pointer-events-none">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
        <p className="text-xs font-medium text-[var(--text-primary)]">Loading Google Maps...</p>
      </div>
    );
  }

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="absolute inset-x-3 top-14 z-20 rounded-xl aevyra-glass-strong aevyra-card-glow border-[var(--glass-gold-border)] p-3 text-xs text-[var(--text-primary)]">
        <p className="font-semibold">Live place search is unavailable right now.</p>
        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
          Curated destinations remain available in the Vector Map.
        </p>
      </div>
    );
  }

  return null;
}

export function GoogleMapsExploreView({
  destinations,
  selectedDestination,
  onSelectDestination,
  onSelectSearchedPlace,
  nearbyAnchor,
  nearbyRadiusKm = 25,
  nearbyCategory = 'all',
  nearbyDiscoveryNonce = 0,
  nearbyAttractions = [],
  selectedNearbyAttraction = null,
  nearbyShowSignal = 0,
  onNearbyDiscovered,
  onNearbyStatusChange,
  onSelectNearbyAttraction,
  onViewNearbyDetails,
  onViewSearchedPlaceDetails,
  onViewDestinationDetails,
  onMapsLibsReady,
  onSearchThisArea,
  onNearbyAttractionUpdated,
  mapFocus = null,
  selectedPin = null,
  userGpsLocation = null,
  onMapClick,
  enableGroundingGuide = false,
  forceMapLibre = false,
  heightClass = 'h-[430px] sm:h-[490px] lg:h-[520px]',
}: GoogleMapsExploreViewProps) {
  const {prefs, resolvedDark} = useTheme();
  const activePalette = THEME_PALETTES[prefs.palette] ?? THEME_PALETTES.sandstone;
  const paletteVars = resolvedDark ? activePalette.dark : activePalette.light;
  const pinPrimary = paletteVars['--primary'];
  const pinSelected = paletteVars['--primary-light'];
  const pinSecondary = paletteVars['--accent-secondary'];
  const pinOnAccent = paletteVars['--text-on-gold'];
  const pinDarkBorder = paletteVars['--primary-dark'];
  const currentLocationDot = resolvedDark ? pinSelected : pinPrimary;
  const currentLocationHalo = resolvedDark ? pinSelected : pinPrimary;

  const {openAddToItineraryModal, isStopInItinerary} = useItineraryStops();
  const apiKey = browserMapKey;

  useEffect(() => {
    if (!apiKey) {
      onNearbyStatusChange?.({
        loading: false,
        error: 'Live place search is unavailable. Showing curated demonstration places.',
        quotaExceeded: false,
        offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
        apiUnavailable: true,
      });
    }
  }, [apiKey, onNearbyStatusChange]);

  const [mapTypeId, setMapTypeId] = useState<MapSurfaceType>('roadmap');
  const [infoMarkerId, setInfoMarkerId] = useState<string | null>(selectedDestination?.id ?? null);
  const [fitAllCounter, setFitAllCounter] = useState(0);

  // India-wide Place Search & Nearby Area pan state
  const [searchedPlaces, setSearchedPlaces] = useState<SearchedIndiaPlace[]>([]);
  const searchedPlacesRef = useRef<SearchedIndiaPlace[]>([]);
  const [activeSearchedId, setActiveSearchedId] = useState<string | null>(null);
  const [activeQueryLabel, setActiveQueryLabel] = useState<string>('');
  const [searchSequence, setSearchSequence] = useState(0);
  const [movedAreaCenter, setMovedAreaCenter] = useState<{lat: number; lng: number} | null>(null);
  const [automaticNearbySearch, setAutomaticNearbySearch] = useState(true);
  const autoSearchTimerRef = useRef<number | null>(null);
  const lastAutoSearchKeyRef = useRef<string | null>(null);
  const rawPlaceRefs = useRef<Record<string, PlaceLike>>({});
  const enrichedPlaceIdsRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    searchedPlacesRef.current = searchedPlaces;
  }, [searchedPlaces]);

  // Maps Grounding live insights state
  const [activeTopicId, setActiveTopicId] = useState<string>('highlights');
  const [customQuery, setCustomQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState<string>(QUICK_TOPICS[0].prompt);
  const [groundingData, setGroundingData] = useState<GroundedMapsResult | null>(null);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  const cacheRef = useRef(groundingResultCache);
  const inFlightRef = useRef(groundingInFlight);
  const latchedErrorRef = useRef<Record<string, string>>({});

  // Live place brief (overview, timings, current events) cache & fetch refs
  const liveBriefCacheRef = useRef<
    Record<
      string,
      {
        overview: string;
        timings: string;
        eventsNow: string;
        sources: SearchedPlaceBriefSource[];
      }
    >
  >({});
  const liveBriefInFlightRef = useRef<Record<string, boolean>>({});
  const liveBriefLatchedErrRef = useRef<Record<string, boolean>>({});

  const activeSearchedPlace = useMemo(
    () => searchedPlaces.find((p) => p.id === activeSearchedId) ?? searchedPlaces[0],
    [searchedPlaces, activeSearchedId],
  );

  const fetchLiveBriefForPlace = useCallback(
    async (placeItem: SearchedIndiaPlace) => {
      const cached = liveBriefCacheRef.current[placeItem.id];
      if (cached) {
        setSearchedPlaces((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            if (item.id !== placeItem.id) return item;
            const nextItem = {
              ...item,
              liveOverview: cached.overview || item.liveOverview,
              liveTimings: cached.timings || item.liveTimings,
              liveEventsNow: cached.eventsNow || item.liveEventsNow,
              liveSources: cached.sources,
              liveBriefLoading: false,
            };
            if (
              item.liveOverview === nextItem.liveOverview &&
              item.liveTimings === nextItem.liveTimings &&
              item.liveEventsNow === nextItem.liveEventsNow &&
              item.liveSources === nextItem.liveSources &&
              item.liveBriefLoading === nextItem.liveBriefLoading
            ) {
              return item;
            }
            changed = true;
            return nextItem;
          });
          return changed ? next : prev;
        });
        return;
      }

      if (liveBriefInFlightRef.current[placeItem.id] || liveBriefLatchedErrRef.current[placeItem.id]) {
        return;
      }

      liveBriefInFlightRef.current[placeItem.id] = true;
      setSearchedPlaces((prev) =>
        prev.map((item) =>
          item.id === placeItem.id ? {...item, liveBriefLoading: true} : item,
        ),
      );

      try {
        const res = await fetch(apiUrl('/api/place-live-brief'), {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            placeName: placeItem.name,
            address: placeItem.formattedAddress,
            category: placeItem.primaryType,
            openingHours: placeItem.openingHours,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          overview?: string;
          timings?: string;
          eventsNow?: string;
          sources?: SearchedPlaceBriefSource[];
          status?: string;
        };

        if (!res.ok) {
          liveBriefLatchedErrRef.current[placeItem.id] = true;
          return;
        }

        const briefData = {
          overview: payload.overview ?? '',
          timings: payload.timings ?? '',
          eventsNow: payload.eventsNow ?? '',
          sources: Array.isArray(payload.sources) ? payload.sources : [],
        };
        liveBriefCacheRef.current[placeItem.id] = briefData;

        setSearchedPlaces((prev) =>
          prev.map((item) =>
            item.id === placeItem.id
              ? {
                  ...item,
                  liveOverview: briefData.overview || item.liveOverview,
                  liveTimings: briefData.timings || item.liveTimings,
                  liveEventsNow: briefData.eventsNow || item.liveEventsNow,
                  liveSources: briefData.sources,
                  liveBriefLoading: false,
                }
              : item,
          ),
        );
      } catch {
        liveBriefLatchedErrRef.current[placeItem.id] = true;
      } finally {
        liveBriefInFlightRef.current[placeItem.id] = false;
        setSearchedPlaces((prev) =>
          prev.map((item) =>
            item.id === placeItem.id && item.liveBriefLoading
              ? {...item, liveBriefLoading: false}
              : item,
          ),
        );
      }
    },
    [],
  );

  // Hydrate full Places (New) details (photos, hours, phone, website, reviews) for active place
  const hydrateFullDetails = useCallback(
    async (placeItem: SearchedIndiaPlace) => {
      if (placeItem.detailsLoaded || enrichedPlaceIdsRef.current[placeItem.id]) {
        return;
      }
      const rawPlace = rawPlaceRefs.current[placeItem.id];
      if (!rawPlace || typeof rawPlace.fetchFields !== 'function') return;

      enrichedPlaceIdsRef.current[placeItem.id] = true;
      try {
        await rawPlace.fetchFields({fields: FULL_PLACE_DETAIL_FIELDS});
        const enriched = toSearchedIndiaPlace(rawPlace, placeItem.name, true);
        if (!enriched) return;

        setSearchedPlaces((prev) =>
          prev.map((item) =>
            item.id === placeItem.id
              ? {
                  ...enriched,
                  liveOverview: item.liveOverview ?? enriched.liveOverview,
                  liveTimings: item.liveTimings ?? enriched.liveTimings,
                  liveEventsNow: item.liveEventsNow ?? enriched.liveEventsNow,
                  liveSources: item.liveSources ?? enriched.liveSources,
                  liveBriefLoading: item.liveBriefLoading,
                }
              : item,
          ),
        );
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Mark detailsLoaded so we don't auto-retry failed fetchFields
        setSearchedPlaces((prev) =>
          prev.map((item) =>
            item.id === placeItem.id ? {...item, detailsLoaded: true} : item,
          ),
        );
      }
    },
    [],
  );

  // Keep parent ExplorePage synced with active enriched SearchedIndiaPlace & fetch live brief
  useEffect(() => {
    if (searchedPlaces.length === 0) return;
    if (activeSearchedPlace) {
      onSelectSearchedPlace?.(activeSearchedPlace);
      void fetchLiveBriefForPlace(activeSearchedPlace);
    }
  }, [activeSearchedPlace, searchedPlaces.length, onSelectSearchedPlace, fetchLiveBriefForPlace]);

  // Active target for live Google Maps Grounding. Nearby searched/GPS/map-area
  // context must win over the still-selected curated card; otherwise a nearby
  // lookup around Yadagirigutta can incorrectly keep a Manali guide active.
  const contextualNearbyAnchor = nearbyAnchor && nearbyAnchor.source !== 'curated'
    ? nearbyAnchor
    : undefined;
  const groundingTargetId = activeSearchedPlace
    ? `searched:${activeSearchedPlace.id}`
    : contextualNearbyAnchor
      ? `nearby:${contextualNearbyAnchor.id}`
      : selectedDestination?.id;
  const groundingTargetName = activeSearchedPlace?.name
    ?? contextualNearbyAnchor?.name
    ?? selectedDestination?.name
    ?? '';
  const groundingTargetRegion = activeSearchedPlace?.formattedAddress
    ?? contextualNearbyAnchor?.subtitle
    ?? (selectedDestination ? `${selectedDestination.state}, India` : '');
  const groundingTargetLat = activeSearchedPlace?.lat
    ?? contextualNearbyAnchor?.lat
    ?? selectedDestination?.coordinates.lat;
  const groundingTargetLng = activeSearchedPlace?.lng
    ?? contextualNearbyAnchor?.lng
    ?? selectedDestination?.coordinates.lng;

  const initialCenter = useMemo(
    () =>
      selectedDestination
        ? {
            lat: selectedDestination.coordinates.lat,
            lng: selectedDestination.coordinates.lng,
          }
        : INDIA_DEFAULT_CENTER,
    // Capture initial mount center once for uncontrolled defaultCenter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handleSearchResults = useCallback(
    (
      places: SearchedIndiaPlace[],
      queryLabel: string,
      nextRawRefs: Record<string, PlaceLike>,
    ) => {
      rawPlaceRefs.current = {...rawPlaceRefs.current, ...nextRawRefs};
      for (const p of places) {
        if (p.detailsLoaded) {
          enrichedPlaceIdsRef.current[p.id] = true;
        }
      }
      const nextPlaces = places.map((place) => {
        const existing = searchedPlacesRef.current.find((item) => item.id === place.id);
        if (!existing) return place;
        return {
          ...existing,
          ...place,
          detailsLoaded: existing.detailsLoaded || place.detailsLoaded,
          photos: place.photos ?? existing.photos,
          reviews: place.reviews ?? existing.reviews,
          openingHours: place.openingHours ?? existing.openingHours,
          liveOverview: existing.liveOverview ?? place.liveOverview,
          liveTimings: existing.liveTimings ?? place.liveTimings,
          liveEventsNow: existing.liveEventsNow ?? place.liveEventsNow,
          liveSources: existing.liveSources ?? place.liveSources,
          liveBriefLoading: existing.liveBriefLoading ?? place.liveBriefLoading,
        };
      });
      const unchanged =
        searchedPlacesRef.current.length === nextPlaces.length &&
        searchedPlacesRef.current.every((item, index) => {
          const next = nextPlaces[index];
          return (
            item.id === next.id &&
            item.name === next.name &&
            item.formattedAddress === next.formattedAddress &&
            item.lat === next.lat &&
            item.lng === next.lng &&
            item.detailsLoaded === next.detailsLoaded &&
            item.liveOverview === next.liveOverview &&
            item.liveTimings === next.liveTimings &&
            item.liveEventsNow === next.liveEventsNow &&
            item.liveSources === next.liveSources &&
            item.liveBriefLoading === next.liveBriefLoading
          );
        });
      if (unchanged) return;
      searchedPlacesRef.current = nextPlaces;
      setSearchedPlaces(nextPlaces);
      setActiveSearchedId(nextPlaces[0]?.id ?? null);
      setActiveQueryLabel(queryLabel);
      setInfoMarkerId(nextPlaces[0]?.id ?? null);
      setSearchSequence((s) => s + 1);
      onSelectSearchedPlace?.(nextPlaces[0] ?? null);
      if (nextPlaces[0] && !nextPlaces[0].detailsLoaded) {
        void hydrateFullDetails(nextPlaces[0]);
      }
    },
    [onSelectSearchedPlace, hydrateFullDetails],
  );

  const handleClearSearch = useCallback(() => {
    searchedPlacesRef.current = [];
    setSearchedPlaces([]);
    setActiveSearchedId(null);
    setActiveQueryLabel('');
    setInfoMarkerId(selectedDestination?.id ?? null);
    setFitAllCounter((c) => c + 1);
    onSelectSearchedPlace?.(null);
  }, [onSelectSearchedPlace, selectedDestination?.id]);

  const handleSelectSearchedMarker = useCallback(
    (place: SearchedIndiaPlace) => {
      setActiveSearchedId(place.id);
      setInfoMarkerId(place.id);
      onSelectSearchedPlace?.(place);
      if (!place.detailsLoaded) {
        void hydrateFullDetails(place);
      }
    },
    [onSelectSearchedPlace, hydrateFullDetails],
  );

  const handleAddSearchedPlaceToItinerary = useCallback(
    (place: SearchedIndiaPlace) => {
      openAddToItineraryModal(candidateFromSearchedIndiaPlace(place, 'search'));
    },
    [openAddToItineraryModal],
  );

  const handleAddNearbyAttractionToItinerary = useCallback(
    (attraction: NearbyAttraction) => {
      openAddToItineraryModal(candidateFromNearbyAttraction(attraction, 'map-marker'));
    },
    [openAddToItineraryModal],
  );

  const handleSelectNearbyMarker = useCallback(
    (attraction: NearbyAttraction) => {
      setInfoMarkerId(attraction.id);
      onSelectNearbyAttraction?.(attraction);
    },
    [onSelectNearbyAttraction],
  );

  const handleMarkerClick = useCallback(
    (id: string) => {
      onSelectDestination(id);
      setInfoMarkerId(id);
    },
    [onSelectDestination],
  );

  // Sync InfoWindow open when parent triggers "Show on Map" on an attraction card
  const prevNearbyShowSignalRef = useRef(nearbyShowSignal);
  useEffect(() => {
    if (nearbyShowSignal !== prevNearbyShowSignalRef.current) {
      prevNearbyShowSignalRef.current = nearbyShowSignal;
      if (selectedNearbyAttraction) {
        setInfoMarkerId(selectedNearbyAttraction.id);
      }
    }
  }, [nearbyShowSignal, selectedNearbyAttraction]);

  // Clear moved area button whenever anchor or radius changes
  useEffect(() => {
    setMovedAreaCenter(null);
    if (autoSearchTimerRef.current !== null) {
      window.clearTimeout(autoSearchTimerRef.current);
      autoSearchTimerRef.current = null;
    }
    lastAutoSearchKeyRef.current = null;
  }, [nearbyAnchor?.lat, nearbyAnchor?.lng, nearbyRadiusKm]);

  useEffect(
    () => () => {
      if (autoSearchTimerRef.current !== null) {
        window.clearTimeout(autoSearchTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (automaticNearbySearch || autoSearchTimerRef.current === null) return;
    window.clearTimeout(autoSearchTimerRef.current);
    autoSearchTimerRef.current = null;
  }, [automaticNearbySearch]);

  const handleMapIdle = useCallback(
    (ev: {map?: {getCenter?: () => LatLngLike | null | undefined}}) => {
      if (!nearbyAnchor || !onSearchThisArea) return;
      const center = readLatLngLiteral(ev.map?.getCenter?.());
      if (!center) return;
      const inIndia =
        center.lat >= 6.0 && center.lat <= 37.5 && center.lng >= 67.8 && center.lng <= 97.8;
      if (!inIndia) {
        setMovedAreaCenter(null);
        return;
      }
      const shiftKm = calculateDistanceKm(
        nearbyAnchor.lat,
        nearbyAnchor.lng,
        center.lat,
        center.lng,
      );
      const thresholdKm = Math.max(1.5, nearbyRadiusKm * 0.18);
      const areaMoved = shiftKm >= thresholdKm;
      setMovedAreaCenter(areaMoved ? center : null);

      if (!automaticNearbySearch || !areaMoved) return;
      const searchKey = `${center.lat.toFixed(4)},${center.lng.toFixed(4)}`;
      if (lastAutoSearchKeyRef.current === searchKey) return;
      if (autoSearchTimerRef.current !== null) {
        window.clearTimeout(autoSearchTimerRef.current);
      }
      autoSearchTimerRef.current = window.setTimeout(() => {
        lastAutoSearchKeyRef.current = searchKey;
        autoSearchTimerRef.current = null;
        setMovedAreaCenter(null);
        setInfoMarkerId(null);
        onSearchThisArea(center.lat, center.lng);
      }, 550);
    },
    [automaticNearbySearch, nearbyAnchor, nearbyRadiusKm, onSearchThisArea],
  );

  const executeGroundingFetch = useCallback(
    async (
      destId: string,
      destName: string,
      destState: string,
      latVal: number | undefined,
      lngVal: number | undefined,
      queryText: string,
      forceRetry = false,
    ) => {
      const requestKey = `${destId}|${queryText.trim().toLowerCase()}`;
      if (forceRetry) {
        delete latchedErrorRef.current[requestKey];
        delete groundingCooldownUntil[requestKey];
      }

      const now = Date.now();
      const moduleCached = groundingResultCache[requestKey];
      const moduleExpires = groundingCacheExpiresAt[requestKey] ?? 0;
      if (moduleCached && moduleExpires > now) {
        cacheRef.current[requestKey] = moduleCached;
        setGroundingData(moduleCached);
        setGroundingError(null);
        setGroundingLoading(false);
        return;
      }
      if (moduleCached) {
        delete groundingResultCache[requestKey];
        delete groundingCacheExpiresAt[requestKey];
      }
      if (cacheRef.current[requestKey]) {
        setGroundingData(cacheRef.current[requestKey]);
        setGroundingError(null);
        setGroundingLoading(false);
        return;
      }

      const cooldownUntil = Math.max(
        groundingCooldownUntil[requestKey] ?? 0,
        globalGroundingCooldownUntil,
      );
      if (cooldownUntil > now) {
        setGroundingData(null);
        setGroundingError(
          'Live Google Maps grounding is temporarily unavailable due to rate limits. Please retry shortly.',
        );
        setGroundingLoading(false);
        return;
      }
      delete groundingCooldownUntil[requestKey];

      if (latchedErrorRef.current[requestKey]) {
        setGroundingData(null);
        setGroundingError(latchedErrorRef.current[requestKey]);
        setGroundingLoading(false);
        return;
      }

      setGroundingLoading(true);
      setGroundingError(null);

      let pending = groundingInFlight[requestKey] ?? inFlightRef.current[requestKey];
      if (!pending) {
        pending = (async () => {
          const res = await fetch(apiUrl('/api/maps-grounding'), {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              destination: destName,
              state: destState,
              query: queryText,
              lat: latVal,
              lng: lngVal,
            }),
          });

          const payload = (await res.json().catch(() => ({}))) as {
            summary?: string;
            places?: GroundedPlaceSource[];
            error?: string;
            status?: string;
          };

          if (res.status === 429) {
            const retryHeader = Number(res.headers.get('retry-after'));
            const retryMs = Number.isFinite(retryHeader) && retryHeader > 0
              ? Math.min(retryHeader * 1_000, GROUNDING_MAX_COOLDOWN_MS)
              : Math.min(GROUNDING_COOLDOWN_MS * (2 ** globalGroundingBackoffStep), GROUNDING_MAX_COOLDOWN_MS);
            globalGroundingBackoffStep = Math.min(globalGroundingBackoffStep + 1, 2);
            globalGroundingCooldownUntil = Date.now() + retryMs;
            groundingCooldownUntil[requestKey] = globalGroundingCooldownUntil;
            throw new Error(
              payload.error || 'Too many requests — live Google Maps grounding is paused briefly. Please retry shortly.',
            );
          }

          if (!res.ok) {
            throw new Error(
              payload.error || 'Unable to retrieve live Google Maps insights right now.',
            );
          }

          globalGroundingBackoffStep = 0;
          return {
            summary: payload.summary ?? '',
            places: Array.isArray(payload.places) ? payload.places : [],
          };
        })();

        groundingInFlight[requestKey] = pending;
        inFlightRef.current[requestKey] = pending;
      }

      try {
        const result = await pending;
        cacheRef.current[requestKey] = result;
        writeGroundingCache(requestKey, result);
        setGroundingData(result);
        setGroundingError(null);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to retrieve live Google Maps insights right now.';
        const rateLimited =
          isQuotaError(err) || /too many requests|rate limit|retry shortly/i.test(message);
        if (rateLimited) {
          if (globalGroundingCooldownUntil <= Date.now()) {
            const retryMs = Math.min(
              GROUNDING_COOLDOWN_MS * (2 ** globalGroundingBackoffStep),
              GROUNDING_MAX_COOLDOWN_MS,
            );
            globalGroundingBackoffStep = Math.min(globalGroundingBackoffStep + 1, 2);
            globalGroundingCooldownUntil = Date.now() + retryMs;
          }
          groundingCooldownUntil[requestKey] = Math.max(
            groundingCooldownUntil[requestKey] ?? 0,
            globalGroundingCooldownUntil,
          );
          latchedErrorRef.current[requestKey] =
            'Live Google Maps grounding is temporarily unavailable due to rate limits. Please retry shortly.';
        } else {
          latchedErrorRef.current[requestKey] = message;
        }
        setGroundingData((current) => (rateLimited ? current : null));
        setGroundingError(latchedErrorRef.current[requestKey]);
      } finally {
        delete groundingInFlight[requestKey];
        delete inFlightRef.current[requestKey];
        setGroundingLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!enableGroundingGuide || !groundingTargetId || !groundingTargetName) return;
    void executeGroundingFetch(
      groundingTargetId,
      groundingTargetName,
      groundingTargetRegion,
      groundingTargetLat,
      groundingTargetLng,
      submittedQuery,
      false,
    );
  }, [
    enableGroundingGuide,
    groundingTargetId,
    groundingTargetName,
    groundingTargetRegion,
    groundingTargetLat,
    groundingTargetLng,
    submittedQuery,
    executeGroundingFetch,
  ]);

  const handleTopicSelect = (topic: {id: string; prompt: string}) => {
    setActiveTopicId(topic.id);
    setCustomQuery('');
    setSubmittedQuery(topic.prompt);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customQuery.trim();
    if (!trimmed) return;
    setActiveTopicId('custom');
    setSubmittedQuery(trimmed);
  };

  const handleRetryGrounding = () => {
    if (!groundingTargetId || !groundingTargetName) return;
    void executeGroundingFetch(
      groundingTargetId,
      groundingTargetName,
      groundingTargetRegion,
      groundingTargetLat,
      groundingTargetLng,
      submittedQuery,
      true,
    );
  };

  const prevSelectedDestIdRef = useRef<string | undefined>(selectedDestination?.id);
  useEffect(() => {
    const nextId = selectedDestination?.id;
    if (nextId && nextId !== prevSelectedDestIdRef.current) {
      prevSelectedDestIdRef.current = nextId;
      if (searchedPlaces.length > 0) {
        setSearchedPlaces([]);
        setActiveSearchedId(null);
        setActiveQueryLabel('');
      }
      setInfoMarkerId(nextId);
    } else {
      prevSelectedDestIdRef.current = nextId;
    }
  }, [selectedDestination?.id, searchedPlaces.length]);

  const showSearchedMarkers = searchedPlaces.length > 0;
  const useMapLibre = !apiKey || forceMapLibre;

  useEffect(() => {
    if (useMapLibre) {
      onMapsLibsReady?.({placesLib: null, routesLib: null});
    }
  }, [useMapLibre, onMapsLibsReady]);

  return (
    <div className="space-y-4">
      {useMapLibre ? (
        <Suspense
          fallback={
            <div
              className={`relative w-full ${heightClass} rounded-[var(--radius-glass)] aevyra-glass-medium aevyra-card-glow border-[var(--glass-border-strong)] flex items-center justify-center text-xs text-[var(--text-secondary)]`}
              aria-label="Loading interactive map"
            >
              Loading interactive map…
            </div>
          }
        >
          <FallbackLiveMap
            markers={[
              ...destinations.map((dest) => ({
                id: dest.id,
                label: dest.name,
                subtitle: `${dest.state} · ${dest.category}`,
                lat: dest.coordinates.lat,
                lng: dest.coordinates.lng,
              })),
              ...nearbyAttractions.map((attr, idx) => ({
                id: attr.id,
                label: attr.name,
                subtitle: attr.categoryLabel,
                lat: attr.lat,
                lng: attr.lng,
                stepNumber: idx + 1,
              })),
            ]}
            selectedId={selectedNearbyAttraction?.id ?? nearbyAnchor?.id ?? selectedDestination?.id}
            focusMarkerId={selectedNearbyAttraction?.id ?? null}
            nearbyAnchor={
              nearbyAnchor?.source === 'gps'
                ? nearbyAnchor
                : mapFocus
                  ? {
                      id: nearbyAnchor?.id ?? `focus:${mapFocus.nonce}`,
                      name: mapFocus.label,
                      lat: mapFocus.lat,
                      lng: mapFocus.lon,
                      source: 'searched',
                    }
                  : nearbyAnchor
            }
            selectedPin={selectedPin}
            userGpsLocation={userGpsLocation}
            onMapClick={onMapClick}
            nearbyCount={nearbyAttractions.length}
            nearbyRadiusKm={nearbyRadiusKm}
            nearbyLabel={
              nearbyAnchor?.source === 'gps'
                ? 'Nearby · Your Current Location'
                : nearbyAnchor?.source === 'searched'
                  ? `Nearby · ${nearbyAnchor.name}`
                  : 'Nearby · Selected Map Area'
            }
            showInternalSearchBar={false}
            searchValue=""
            onSearchValueChange={() => {}}
            onSearchSubmit={async () => true}
            onFallbackToVector={() => {}}
            onSelectMarker={(id) => {
              const attr = nearbyAttractions.find((a) => a.id === id);
              if (attr) {
                onSelectNearbyAttraction?.(attr);
                return;
              }
              onSelectDestination(id);
            }}
            heightClass={heightClass}
          />
        </Suspense>
      ) : (
        <APIProvider
          apiKey={apiKey}
          libraries={['marker', 'places', 'core', 'maps', 'routes']}
          language="en"
          region="IN"
        >
          <MapsSdkBridge onReady={onMapsLibsReady} />
          {nearbyAnchor && onNearbyDiscovered && onNearbyStatusChange && onNearbyAttractionUpdated && (
            <NearbyDiscoveryBridge
              anchor={nearbyAnchor}
              radiusKm={nearbyRadiusKm}
              category={nearbyCategory}
              discoveryNonce={nearbyDiscoveryNonce}
              selectedAttraction={selectedNearbyAttraction}
              onDiscovered={onNearbyDiscovered}
              onStatusChange={onNearbyStatusChange}
              onAttractionUpdated={onNearbyAttractionUpdated}
            />
          )}

          {/* Unified Full-Width Google Maps Canvas (crisp, zero blur on map itself) */}
          <div className="rounded-[var(--radius-glass)] aevyra-glass-medium aevyra-card-glow border-[var(--glass-border-strong)]">
            <div
              className={`aevyra-gm-map-wrap relative w-full ${heightClass} rounded-[var(--radius-glass)] overflow-hidden`}
              aria-label="Interactive Google Maps India Explorer"
            >
              <MapsApiStatusNotice onStatusChange={onNearbyStatusChange} />

              {/* Top-left floating Google Maps badge (auto-hidden when InfoWindow is open so it never overlaps) */}
              {!infoMarkerId && (
                <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-13.5rem)] px-3.5 py-2 rounded-xl aevyra-glass-strong text-xs text-[var(--text-primary)] pointer-events-none">
                  <span className="font-semibold block truncate">
                    {showSearchedMarkers
                      ? `Search: ${activeQueryLabel}`
                      : nearbyAnchor
                        ? `Nearby · ${nearbyAnchor.name}`
                        : 'Google Maps · All India'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] block truncate font-mono-tabular">
                    {nearbyAttractions.length > 0
                      ? `${nearbyAttractions.length} attractions within ${nearbyRadiusKm} km`
                      : showSearchedMarkers
                        ? `${searchedPlaces.length} ${searchedPlaces.length === 1 ? 'location' : 'locations'} found in India`
                        : `Interactive · ${destinations.length} ${destinations.length === 1 ? 'destination' : 'destinations'}`}
                  </span>
                </div>
              )}

              {/* Top-right floating map type & reset controls */}
              <div className="absolute top-3 right-3 z-10 flex items-center gap-1 aevyra-glass-strong rounded-full p-1">
                {(['roadmap', 'terrain', 'satellite'] as MapSurfaceType[]).map((type) => {
                  const active = mapTypeId === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setMapTypeId(type)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                        active
                          ? 'aevyra-gold-btn'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)]'
                      }`}
                      aria-label={`Switch Google Map to ${type} view`}
                      aria-pressed={active}
                    >
                      {type}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setAutomaticNearbySearch((enabled) => !enabled)}
                  aria-pressed={automaticNearbySearch}
                  aria-label={`Automatic nearby search ${automaticNearbySearch ? 'on' : 'off'}`}
                  title={`Automatic nearby search ${automaticNearbySearch ? 'on' : 'off'}`}
                  className={`min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    automaticNearbySearch
                      ? 'aevyra-gold-btn'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)]'
                  }`}
                >
                  Auto {automaticNearbySearch ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInfoMarkerId(null);
                    setFitAllCounter((c) => c + 1);
                  }}
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full hover:bg-[var(--glass-light)] text-[var(--text-primary)] transition-colors cursor-pointer"
                  aria-label="Reset map to show all India"
                  title="Show all India"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Floating "Search This Area" button when map moves (no requests issued on drag) */}
              {movedAreaCenter && onSearchThisArea && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
                  <button
                    type="button"
                    onClick={() => {
                      const target = movedAreaCenter;
                      setMovedAreaCenter(null);
                      setInfoMarkerId(null);
                      onSearchThisArea(target.lat, target.lng);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-full aevyra-glass-strong aevyra-card-glow border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer hover:scale-[1.02] transition-transform"
                  >
                    <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Search This Area</span>
                  </button>
                </div>
              )}

              <GoogleMap
                style={{width: '100%', height: '100%'}}
                defaultCenter={initialCenter}
                defaultZoom={selectedDestination ? 10 : INDIA_DEFAULT_ZOOM}
                mapId={browserMapId}
                mapTypeId={mapTypeId}
                colorScheme={resolvedDark ? 'DARK' : 'LIGHT'}
                gestureHandling="greedy"
                disableDefaultUI={false}
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                onClick={(ev) => {
                  if (!onMapClick) return;
                  const latLng = (ev as unknown as {detail?: {latLng?: {lat: number; lng: number} | null}}).detail?.latLng;
                  if (!latLng || !Number.isFinite(latLng.lat) || !Number.isFinite(latLng.lng)) return;
                  if (latLng.lat < 6.0 || latLng.lat > 37.5 || latLng.lng < 67.8 || latLng.lng > 97.8) return;
                  onMapClick(latLng.lat, latLng.lng);
                }}
                onIdle={(ev) => handleMapIdle(ev as unknown as {map?: {getCenter?: () => LatLngLike | null | undefined}})}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              >
                <MapCameraController
                  searchedPlaces={searchedPlaces}
                  activeSearchedId={activeSearchedPlace?.id}
                  activeSearchedLat={activeSearchedPlace?.lat}
                  activeSearchedLng={activeSearchedPlace?.lng}
                  activeSearchedViewport={activeSearchedPlace?.viewport}
                  isSearchedInfoOpen={
                    Boolean(activeSearchedPlace && infoMarkerId === activeSearchedPlace.id)
                  }
                  searchSequence={searchSequence}
                  selectedId={showSearchedMarkers ? undefined : selectedDestination?.id}
                  selectedLat={showSearchedMarkers ? undefined : selectedDestination?.coordinates.lat}
                  selectedLng={showSearchedMarkers ? undefined : selectedDestination?.coordinates.lng}
                  nearbyAnchorId={nearbyAnchor?.id}
                  nearbyAnchorLat={nearbyAnchor?.lat}
                  nearbyAnchorLng={nearbyAnchor?.lng}
                  nearbyAnchorSource={nearbyAnchor?.source}
                  nearbyRadiusKm={nearbyRadiusKm}
                  selectedNearbyId={selectedNearbyAttraction?.id}
                  selectedNearbyLat={selectedNearbyAttraction?.lat}
                  selectedNearbyLng={selectedNearbyAttraction?.lng}
                  isNearbyInfoOpen={
                    Boolean(selectedNearbyAttraction && infoMarkerId === selectedNearbyAttraction.id)
                  }
                  nearbyShowSignal={nearbyShowSignal}
                  mapFocus={mapFocus}
                  fitAllCounter={fitAllCounter}
                />

                {nearbyAnchor && (
                  <SearchRadiusCircle
                    anchor={nearbyAnchor}
                    radiusKm={nearbyRadiusKm}
                    strokeColor={pinPrimary}
                    fillColor={pinSelected}
                    resolvedDark={resolvedDark}
                  />
                )}

                {/* A single React-managed GPS marker follows anchor updates and unmounts cleanly. */}
                {nearbyAnchor?.source === 'gps' && (
                  <CurrentLocationAdvancedMarker
                    anchor={nearbyAnchor}
                    dotColor={currentLocationDot}
                    haloColor={currentLocationHalo}
                    borderColor={pinOnAccent}
                  />
                )}

                {/* Temporary marker for directly clicked or searched locations (independent of Nearby Locations) */}
                {selectedPin && Number.isFinite(selectedPin.lat) && Number.isFinite(selectedPin.lng) && (
                  <AdvancedMarker
                    position={{lat: selectedPin.lat, lng: selectedPin.lng}}
                    title={
                      selectedPin.name ??
                      `${selectedPin.lat.toFixed(5)}, ${selectedPin.lng.toFixed(5)}`
                    }
                    zIndex={60}
                  >
                    <Pin
                      background="#e11d48"
                      borderColor="#ffffff"
                      glyphColor="#ffffff"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                )}

                {/* Nearby Attractions Markers */}
                {nearbyAttractions.map((attraction, idx) => (
                  <NearbyAttractionAdvancedMarker
                    key={attraction.id}
                    attraction={attraction}
                    index={idx}
                    isSelected={selectedNearbyAttraction?.id === attraction.id}
                    isInfoOpen={infoMarkerId === attraction.id}
                    resolvedDark={resolvedDark}
                    pinBackground={pinSecondary}
                    pinSelectedBackground={pinSelected}
                    pinBorder={pinOnAccent}
                    pinGlyph={pinOnAccent}
                    isAddedToItinerary={isStopInItinerary(attraction.id, attraction.name)}
                    onSelect={handleSelectNearbyMarker}
                    onViewDetails={(attr) => onViewNearbyDetails?.(attr)}
                    onAddToItinerary={handleAddNearbyAttractionToItinerary}
                    onCloseInfo={() => setInfoMarkerId(null)}
                  />
                ))}

                {showSearchedMarkers
                  ? searchedPlaces.map((place) => (
                      <SearchedPlaceAdvancedMarker
                        key={place.id}
                        place={place}
                        isSelected={activeSearchedPlace?.id === place.id}
                        isInfoOpen={infoMarkerId === place.id}
                        resolvedDark={resolvedDark}
                        pinBackground={pinPrimary}
                        pinSelectedBackground={pinSelected}
                        pinBorder={pinOnAccent}
                        pinGlyph={pinOnAccent}
                        isAddedToItinerary={isStopInItinerary(place.id, place.name)}
                        onSelect={handleSelectSearchedMarker}
                        onViewDetails={onViewSearchedPlaceDetails}
                        onAddToItinerary={handleAddSearchedPlaceToItinerary}
                        onCloseInfo={() => setInfoMarkerId(null)}
                      />
                    ))
                  : destinations.map((dest) => (
                      <DestinationAdvancedMarker
                        key={dest.id}
                        destination={dest}
                        isSelected={selectedDestination?.id === dest.id}
                        isInfoOpen={infoMarkerId === dest.id}
                        resolvedDark={resolvedDark}
                        pinBackground={pinPrimary}
                        pinSelectedBackground={pinSelected}
                        pinBorder={selectedDestination?.id === dest.id ? pinOnAccent : pinDarkBorder}
                        pinGlyph={pinOnAccent}
                        onSelect={handleMarkerClick}
                        onViewDetails={onViewDestinationDetails}
                        onCloseInfo={() => setInfoMarkerId(null)}
                      />
                    ))}
              </GoogleMap>
            </div>
          </div>

          {/* Clickable India Search Results Strip */}
          {showSearchedMarkers && (
            <div className="rounded-2xl aevyra-glass-surface aevyra-card-glow border-[var(--glass-gold-border)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Found {searchedPlaces.length}{' '}
                  {searchedPlaces.length === 1 ? 'location' : 'locations'} in India
                </p>
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="min-h-[30px] px-3 py-1 rounded-full aevyra-glass-light hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  Show Curated Destinations
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchedPlaces.map((place) => {
                  const active = activeSearchedPlace?.id === place.id;
                  return (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => handleSelectSearchedMarker(place)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-left text-xs transition-all cursor-pointer inline-flex items-center gap-2 ${
                        active
                          ? 'aevyra-gold-btn font-semibold'
                          : 'aevyra-glass-light hover:border-[var(--glass-gold-border)] text-[var(--text-primary)]'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[190px]">{place.name}</span>
                      {typeof place.rating === 'number' && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] opacity-85 shrink-0">
                          <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                          {place.rating.toFixed(1)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </APIProvider>
      )}
    </div>
  );
}

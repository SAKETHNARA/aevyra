import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Building2,
  ChevronDown,
  Columns2,
  Compass,
  Globe,
  Landmark,
  LayoutGrid,
  List,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Mountain,
  RotateCcw,
  Search,
  Shuffle,
  Snowflake,
  Trees,
  Waves,
  WifiOff,
  X,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {InteractiveMap} from '../components/maps/InteractiveMap';
import {
  GoogleMapsExploreView,
  type NearbyDiscoveryStatus,
  type SearchedIndiaPlace,
} from '../components/maps/GoogleMapsExploreView';
import {NearbyAttractionCard} from '../components/maps/NearbyAttractionCard';
import {NearbyFiltersBar} from '../components/maps/NearbyFiltersBar';
import {PlaceInformationPanel} from '../components/places/PlaceInformationPanel';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {
  DEFAULT_NEARBY_FILTERS,
  INITIAL_VISIBLE_ATTRACTIONS,
  applyNearbyFilters,
  getCuratedNearbyFallback,
  getNearbyFilterAvailability,
} from '../services/maps/nearbyAttractions';
import {
  placeFromCuratedDestination,
  placeFromNearbyAttraction,
  placeFromSearchedIndiaPlace,
  type ExtendedPlacesLib,
  type RoutesLibLike,
} from '../services/maps/placeDetailsService';
import {
  candidateFromCuratedDestination,
  candidateFromNearbyAttraction,
} from '../services/itinerary/candidateMappers';
import {
  CinematicBackground,
  GlassButton,
  GlassDestinationCard,
  GlassPanel,
  GlassStaggerContainer,
  GlassStaggerItem,
  GlassTabs,
} from '../components/glass';
import {useSavedDestinations} from '../store/savedStore';
import {useItineraryStops} from '../store/itineraryStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {useTheme} from '../store/themeStore';
import {isGoogleMapsAvailable} from '../services/maps/browserConfig';
import {type ExploreMapEngine} from '../services/maps/exploreMapEngine';
import {searchOSMDestinations, type OSMSearchErrorKind} from '../services/maps/osmSearch';
import {OsmNearbySearchError, searchOsmNearby} from '../services/maps/osmNearby';
import type {MapMarker} from '../services/maps/mapProvider';
import {
  discoverTripCandidates,
  getCandidateVerificationSummary,
  isAbortError,
  type GroundedDiscoveryCandidate,
} from '../services/itinerary/groundedPlannerClient';
import type {DestinationSearchResult} from '../../../shared/geocodingContracts';
import type {
  Destination,
  DestinationCategory,
  NearbyAnchor,
  NearbyAttraction,
  NearbyFilterState,
  PlaceInfoSubject,
} from '../types';

const CATEGORIES: Array<{
  id: 'All' | DestinationCategory;
  label: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
}> = [
  {id: 'All', label: 'All Regions', icon: Compass},
  {id: 'Mountains', label: 'Mountains', icon: Mountain},
  {id: 'High-Altitude', label: 'High-Altitude', icon: Snowflake},
  {id: 'Heritage', label: 'Heritage', icon: Landmark},
  {id: 'Tea & Hills', label: 'Tea & Hills', icon: Trees},
  {id: 'Coastal', label: 'Coastal', icon: Waves},
  {id: 'Urban Culture', label: 'Urban Culture', icon: Building2},
];

function createAnchorFromDestination(dest: Destination): NearbyAnchor {
  return {
    id: `dest:${dest.id}`,
    name: dest.name,
    subtitle: `${dest.state}, India`,
    lat: dest.coordinates.lat,
    lng: dest.coordinates.lng,
    source: 'curated',
  };
}

function searchedPlaceFromOSM(result: DestinationSearchResult): SearchedIndiaPlace {
  return {
    id: result.id,
    name: result.name,
    formattedAddress: result.formattedAddress,
    lat: result.lat,
    lng: result.lng,
    primaryType: result.category,
    source: 'osm',
    providerRef: result.providerRef,
    city: result.city,
    district: result.district,
    state: result.state,
    country: result.country,
    category: result.category,
    boundingBox: result.boundingBox,
    attribution: result.attribution,
    googleMapsUrl: `https://www.openstreetmap.org/${result.providerRef}`,
    detailsLoaded: true,
  };
}

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const initialSelected = searchParams.get('selected') ?? SAMPLE_DESTINATIONS[0].id;

  const {prefs} = useTheme();
  const canUseGoogleMaps = isGoogleMapsAvailable;
  const [mapEngine] = useState<ExploreMapEngine>('google');
  const isCuratedMap = false;
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<'All' | DestinationCategory>('All');
  const [collectionTab, setCollectionTab] = useState<'all' | 'saved'>('all');
  const [desktopLayout, setDesktopLayout] = useState<'split' | 'grid'>('split');
  const [selectedId, setSelectedId] = useState<string>(initialSelected);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [searchedPlace, setSearchedPlace] = useState<SearchedIndiaPlace | null>(null);
  const [osmSearchResults, setOsmSearchResults] = useState<DestinationSearchResult[]>([]);
  const [selectedOsmResult, setSelectedOsmResult] = useState<DestinationSearchResult | null>(null);
  const [osmSearchFeedback, setOsmSearchFeedback] = useState<{
    state: 'idle' | 'loading' | 'no-results' | 'error' | 'unavailable';
    message?: string | null;
  }>({state: 'idle'});
  const osmSearchGenerationRef = useRef(0);
  const osmSearchAbortRef = useRef<AbortController | null>(null);
  const [discoverState, setDiscoverState] = useState<{
    query: string;
    candidates: GroundedDiscoveryCandidate[];
    attribution: string[];
    warnings: string[];
    loading: boolean;
    error: string | null;
  } | null>(null);
  const discoverGenerationRef = useRef(0);
  const discoverAbortRef = useRef<AbortController | null>(null);
  const lastDiscoverQueryRef = useRef<string>('');
  const discoverInFlightQueryRef = useRef<string>('');
  const nearbyExplorerRef = useRef<HTMLElement | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Module 1: Nearby Attractions Explorer State
  const initialAnchorDest =
    SAMPLE_DESTINATIONS.find((d) => d.id === initialSelected) ?? SAMPLE_DESTINATIONS[0];
  const [nearbyAnchor, setNearbyAnchor] = useState<NearbyAnchor>(() =>
    createAnchorFromDestination(initialAnchorDest),
  );
  const [mapFocus, setMapFocus] = useState<{
    lat: number;
    lon: number;
    label: string;
    nonce: number;
  } | null>(null);
  const [nearbyFilters, setNearbyFilters] = useState<NearbyFilterState>(DEFAULT_NEARBY_FILTERS);
  const [nearbyRawAttractions, setNearbyRawAttractions] = useState<NearbyAttraction[]>([]);
  const [osmNearbyRawAttractions, setOsmNearbyRawAttractions] = useState<NearbyAttraction[]>([]);
  const [osmNearbyStatus, setOsmNearbyStatus] = useState<{
    state: 'idle' | 'loading' | 'success' | 'empty' | 'unavailable';
    message?: string | null;
  }>({state: 'idle'});
  const [nearbyDiscoveryNonce, setNearbyDiscoveryNonce] = useState(0);
  const [nearbyStatus, setNearbyStatus] = useState<NearbyDiscoveryStatus>({
    loading: false,
    error: null,
    quotaExceeded: false,
    offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    apiUnavailable: false,
  });
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_ATTRACTIONS);
  const [selectedNearbyId, setSelectedNearbyId] = useState<string | null>(null);
  const [detailsAttractionId, setDetailsAttractionId] = useState<string | null>(null);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [nearbyShowSignal, setNearbyShowSignal] = useState(0);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [showCuratedCatalog, setShowCuratedCatalog] = useState(false);
  const [autoDiscover, setAutoDiscover] = useState(true);
  const [mapsLibs, setMapsLibs] = useState<{
    placesLib: ExtendedPlacesLib | null;
    routesLib: RoutesLibLike | null;
  }>({placesLib: null, routesLib: null});
  const osmNearbyGenerationRef = useRef(0);
  const osmNearbyAbortRef = useRef<AbortController | null>(null);

  const {isSaved, isVisited, toggleSaved, toggleVisited} = useSavedDestinations();
  const {openAddToItineraryModal, removeStopFromItinerary, isStopInItinerary} =
    useItineraryStops();
  const {openPlaceInfo, recentlyViewed} = usePlaceInfo();

  const prevQParamRef = useRef<string | null>(searchParams.get('q'));

  const activateGoogleMaps = useCallback(() => {
    setSearchParams((prev) => {
      if (prev.get('engine') === 'google') return prev;
      const next = new URLSearchParams(prev);
      next.set('engine', 'google');
      return next;
    });
  }, [setSearchParams]);

  const selectMapEngine = useCallback(
    (_nextEngine: ExploreMapEngine) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('engine', 'google');
        return next;
      });
      setSearchedPlace((previous) => previous?.source === 'google' ? previous : null);
      setSelectedOsmResult(null);
    },
    [setSearchParams],
  );

  useEffect(() => {
    const qParam = searchParams.get('q');
    const sParam = searchParams.get('selected');
    const anchorNameParam = searchParams.get('anchorName');
    const latParam = Number(searchParams.get('lat'));
    const lngParam = Number(searchParams.get('lng'));

    if (qParam !== prevQParamRef.current) {
      prevQParamRef.current = qParam;
      setQuery(qParam ?? '');
    }
    if (
      Number.isFinite(latParam) &&
      Number.isFinite(lngParam) &&
      (latParam !== 0 || lngParam !== 0)
    ) {
      setSearchedPlace(null);
      setDetailsAttractionId(null);
      setSelectedNearbyId(null);
      setNearbyAnchor({
        id: `explore-url:${latParam.toFixed(4)},${lngParam.toFixed(4)}`,
        name: anchorNameParam || 'Selected Destination',
        subtitle: 'Exploring nearby highlights in India',
        lat: latParam,
        lng: lngParam,
        source: 'searched',
      });
    } else if (sParam) {
      setSelectedId(sParam);
      const found = SAMPLE_DESTINATIONS.find((d) => d.id === sParam);
      if (found) {
        setNearbyAnchor(createAnchorFromDestination(found));
      }
    }
  }, [canUseGoogleMaps, searchParams]);

  // Dismiss mobile sheet on Escape key
  useEffect(() => {
    if (!mobileSheetOpen && !mobileDetailsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
        setMobileDetailsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSheetOpen, mobileDetailsOpen]);

  // Listen to global online/offline status
  useEffect(() => {
    const handleOnline = () => {
      setNearbyStatus((prev) => ({...prev, offline: false, error: null}));
      setNearbyDiscoveryNonce((n) => n + 1);
    };
    const handleOffline = () => {
      setNearbyStatus((prev) => ({
        ...prev,
        loading: false,
        offline: true,
        error: 'You are currently offline. Showing curated demonstration places.',
      }));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const savedCuratedCount = useMemo(
    () => SAMPLE_DESTINATIONS.filter((d) => isSaved(d.id)).length,
    [isSaved],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return SAMPLE_DESTINATIONS.filter((d) => {
      if (collectionTab === 'saved' && !isSaved(d.id)) return false;
      const matchesCat = category === 'All' || d.category === category;
      if (!matchesCat) return false;
      if (!normalized) return true;
      return (
        d.name.toLowerCase().includes(normalized) ||
        d.state.toLowerCase().includes(normalized) ||
        d.category.toLowerCase().includes(normalized) ||
        d.tagline.toLowerCase().includes(normalized)
      );
    });
  }, [query, category, collectionTab, isSaved]);

  const selectedDestination: Destination | undefined = useMemo(() => {
    return (
      filtered.find((d) => d.id === selectedId) ??
      SAMPLE_DESTINATIONS.find((d) => d.id === selectedId) ??
      filtered[0] ??
      SAMPLE_DESTINATIONS[0]
    );
  }, [filtered, selectedId]);

  const mapMarkers = useMemo(
    () => {
      const curatedMarkers = filtered.map((d) => ({
        id: d.id,
        label: d.name,
        subtitle: d.state,
        lat: d.coordinates.lat,
        lng: d.coordinates.lng,
        isSelected: selectedDestination?.id === d.id,
      }));
      const osmMarkers = [...osmSearchResults, ...(selectedOsmResult ? [selectedOsmResult] : [])].map((result) => ({
        id: result.id,
        label: result.name,
        subtitle: [result.city, result.state].filter(Boolean).join(', ') || result.formattedAddress,
        lat: result.lat,
        lng: result.lng,
        isSelected: selectedOsmResult?.id === result.id,
      }));
      const nearbyMarkers = osmNearbyRawAttractions.map((attraction) => ({
        id: attraction.id,
        label: attraction.name,
        subtitle: `${attraction.distanceKm.toFixed(1)} km · ${attraction.categoryLabel}`,
        lat: attraction.lat,
        lng: attraction.lng,
        isSelected: selectedNearbyId === attraction.id,
        kind: 'nearby' as const,
      }));
      return [...new Map([...curatedMarkers, ...osmMarkers, ...nearbyMarkers].map((marker) => [marker.id, marker])).values()];
    },
    [filtered, osmNearbyRawAttractions, osmSearchResults, selectedDestination, selectedNearbyId, selectedOsmResult],
  );

  const clearOsmNearby = useCallback(() => {
    osmNearbyAbortRef.current?.abort();
    osmNearbyAbortRef.current = null;
    osmNearbyGenerationRef.current += 1;
    setOsmNearbyRawAttractions([]);
    setOsmNearbyStatus({state: 'idle'});
  }, []);

  // Sync Nearby Anchor automatically when user selects a place in Google Maps search
  const handleSelectSearchedPlace = useCallback((place: SearchedIndiaPlace | null) => {
    setSearchedPlace(place);
    if (place) {
      if (nearbyAnchor.id !== place.id) {
        setNearbyRawAttractions([]);
        clearOsmNearby();
      }
      setDetailsAttractionId(null);
      setSelectedNearbyId(null);
      setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
      setGpsMessage(null);
      setNearbyAnchor((prev) => {
        if (
          prev.id === place.id &&
          prev.name === place.name &&
          prev.subtitle === place.formattedAddress &&
          prev.lat === place.lat &&
          prev.lng === place.lng &&
          prev.source === 'searched'
        ) {
          return prev;
        }
        return {
          id: place.id,
          name: place.name,
          subtitle: place.formattedAddress,
          lat: place.lat,
          lng: place.lng,
          source: 'searched',
        };
      });
    }
  }, [clearOsmNearby, nearbyAnchor.id]);

  // Determine active source of nearby attractions (Live Google Places vs Curated Fallback)
  const useCuratedFallback =
    nearbyStatus.offline ||
    nearbyStatus.quotaExceeded ||
    nearbyStatus.apiUnavailable ||
    (Boolean(nearbyStatus.error) && nearbyRawAttractions.length === 0);

  const curatedFallbackAttractions = useMemo(() => {
    const base = getCuratedNearbyFallback(
      nearbyAnchor.lat,
      nearbyAnchor.lng,
      nearbyFilters.radiusKm,
    );
    if (nearbyFilters.category === 'all') return base;
    return base.filter((item) => item.matchedCategories.includes(nearbyFilters.category));
  }, [nearbyAnchor.lat, nearbyAnchor.lng, nearbyFilters.category]);

  const nearbySourceAttractions = useCuratedFallback
    ? curatedFallbackAttractions
    : nearbyRawAttractions;

  const filterAvailability = useMemo(
    () => getNearbyFilterAvailability(nearbySourceAttractions),
    [nearbySourceAttractions],
  );

  const filteredNearbyAttractions = useMemo(
    () => applyNearbyFilters(nearbySourceAttractions, nearbyFilters),
    [nearbySourceAttractions, nearbyFilters],
  );

  const filteredOsmNearbyAttractions = useMemo(
    () => applyNearbyFilters(osmNearbyRawAttractions, nearbyFilters),
    [nearbyFilters, osmNearbyRawAttractions],
  );

  const visibleNearbyAttractions = useMemo(
    () => filteredNearbyAttractions.slice(0, visibleCount),
    [filteredNearbyAttractions, visibleCount],
  );

  const selectedNearbyAttraction = useMemo(
    () =>
      nearbySourceAttractions.find((a) => a.id === selectedNearbyId) ??
      filteredNearbyAttractions[0] ??
      null,
    [nearbySourceAttractions, filteredNearbyAttractions, selectedNearbyId],
  );

  const detailsAttraction = useMemo(
    () => [...nearbySourceAttractions, ...osmNearbyRawAttractions].find((a) => a.id === detailsAttractionId) ?? null,
    [nearbySourceAttractions, detailsAttractionId, osmNearbyRawAttractions],
  );

  const activeHydrationTarget = detailsAttraction ?? selectedNearbyAttraction;

  const handleSelectDestination = (id: string) => {
    setSelectedId(id);
    setSearchedPlace(null);
    setSelectedOsmResult(null);
    setDetailsAttractionId(null);
    setSelectedNearbyId(null);
    setNearbyRawAttractions([]);
    clearOsmNearby();
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setGpsMessage(null);

    const dest = SAMPLE_DESTINATIONS.find((d) => d.id === id);
    if (dest) {
      setNearbyAnchor(createAnchorFromDestination(dest));
    }

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('selected', id);
      return next;
    });
    if (window.innerWidth < 1024 && isCuratedMap) {
      setMobileSheetOpen(true);
    } else if (isCuratedMap && desktopLayout === 'grid' && dest) {
      openPlaceInfo(placeFromCuratedDestination(dest));
    }
  };

  const handleInspectDestination = useCallback(
    (dest: Destination) => {
      setSelectedId(dest.id);
      setNearbyAnchor(createAnchorFromDestination(dest));
      openPlaceInfo(placeFromCuratedDestination(dest));
    },
    [openPlaceInfo],
  );

  const handleAddDestinationToItinerary = useCallback(
    (dest: Destination) => {
      openAddToItineraryModal(candidateFromCuratedDestination(dest, 'explore'));
    },
    [openAddToItineraryModal],
  );

  const handleSelectOsmSearchResult = useCallback((result: DestinationSearchResult) => {
    setSelectedOsmResult((previous) => previous?.id === result.id ? previous : result);
    setSearchedPlace((previous) => previous?.id === result.id ? previous : searchedPlaceFromOSM(result));
    setSelectedNearbyId(null);
    setDetailsAttractionId(null);
    setNearbyRawAttractions([]);
    clearOsmNearby();
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setGpsMessage(null);
    setNearbyAnchor((previous) => {
      if (previous.id === result.id && previous.lat === result.lat && previous.lng === result.lng) return previous;
      return {
        id: result.id,
        name: result.name,
        subtitle: result.formattedAddress,
        lat: result.lat,
        lng: result.lng,
        source: 'searched',
      };
    });
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('q', result.name);
      next.set('engine', 'google');
      next.delete('lat');
      next.delete('lng');
      next.delete('anchorName');
      return next;
    });
    setMapFocus({
      lat: result.lat,
      lon: result.lng,
      label: result.name,
      nonce: Date.now(),
    });
    setMobileView('map');
  }, [clearOsmNearby, setSearchParams]);

  const handleToggleGoogleMaps = () => {
    selectMapEngine('google');
  };

  const handleDiscoverAroundDestination = (dest: Destination) => {
    setSelectedId(dest.id);
    setSearchedPlace(null);
    setDetailsAttractionId(null);
    setSelectedNearbyId(null);
    setNearbyRawAttractions([]);
    clearOsmNearby();
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setGpsMessage(null);
    setNearbyAnchor(createAnchorFromDestination(dest));
    setMobileSheetOpen(false);
    setMobileView('map');
  };

  const handleDiscoverOsmNearby = useCallback(async () => {
    if (osmNearbyStatus.state === 'loading') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOsmNearbyStatus({state: 'unavailable', message: 'You are offline. Reconnect to discover OpenStreetMap attractions.'});
      return;
    }
    const generation = ++osmNearbyGenerationRef.current;
    osmNearbyAbortRef.current?.abort();
    const controller = new AbortController();
    osmNearbyAbortRef.current = controller;
    setOsmNearbyStatus({state: 'loading', message: `Querying OpenStreetMap around ${nearbyAnchor.name}...`});
    try {
      const attractions = await searchOsmNearby({
        anchor: nearbyAnchor,
        radiusKm: nearbyFilters.radiusKm,
        category: nearbyFilters.category,
        signal: controller.signal,
      });
      if (controller.signal.aborted || generation !== osmNearbyGenerationRef.current) return;
      setOsmNearbyRawAttractions(attractions);
      setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
      setSelectedNearbyId((previous) => previous && attractions.some((item) => item.id === previous) ? previous : null);
      setOsmNearbyStatus({
        state: attractions.length > 0 ? 'success' : 'empty',
        message: attractions.length > 0
          ? `${attractions.length} OpenStreetMap attractions found within ${nearbyFilters.radiusKm} km.`
          : `No mapped attractions found within ${nearbyFilters.radiusKm} km of ${nearbyAnchor.name}.`,
      });
    } catch (error) {
      if (controller.signal.aborted || generation !== osmNearbyGenerationRef.current) return;
      const message = error instanceof Error ? error.message : 'Nearby discovery is temporarily unavailable.';
      setOsmNearbyRawAttractions([]);
      setSelectedNearbyId(null);
      setOsmNearbyStatus({state: 'unavailable', message});
    }
  }, [nearbyAnchor, nearbyFilters.category, nearbyFilters.radiusKm, osmNearbyStatus.state]);

  const handleNearbyDiscovered = useCallback((attractions: NearbyAttraction[]) => {
    setNearbyRawAttractions(attractions);
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setSelectedNearbyId((prev) =>
      prev && attractions.some((a) => a.id === prev) ? prev : (attractions[0]?.id ?? null),
    );
  }, []);

  const handleNearbyAttractionUpdated = useCallback((updated: NearbyAttraction) => {
    setNearbyRawAttractions((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.id !== updated.id) return item;
        const keys = Object.keys(updated) as Array<keyof NearbyAttraction>;
        if (keys.every((key) => Object.is(item[key], updated[key]))) {
          return item;
        }
        changed = true;
        return {...item, ...updated};
      });
      return changed ? next : prev;
    });
  }, []);

  const handleUpdateFilters = useCallback(
    (updater: (prev: NearbyFilterState) => NearbyFilterState) => {
      setNearbyFilters((prev) => {
        const next = updater(prev);
        if (next.category !== prev.category || next.radiusKm !== prev.radiusKm) {
          setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
        }
        return next;
      });
    },
    [],
  );

  const handleResetNearbyFilters = useCallback(() => {
    setNearbyFilters((prev) => ({
      ...DEFAULT_NEARBY_FILTERS,
      radiusKm: prev.radiusKm,
      category: prev.category,
    }));
  }, []);

  const handleRequestGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsMessage('Location services are not supported in this browser.');
      return;
    }

    setGpsLoading(true);
    setGpsMessage(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsLoading(false);
        const {latitude, longitude} = position.coords;
        const inIndia =
          latitude >= 6.0 && latitude <= 37.5 && longitude >= 67.8 && longitude <= 97.8;

        if (!inIndia) {
          setGpsMessage(
            'Your current device location appears to be outside India. Keeping your selected Indian destination — or search any city in India on the map.',
          );
          return;
        }

        setSearchedPlace(null);
        setDetailsAttractionId(null);
        setSelectedNearbyId(null);
        setNearbyRawAttractions([]);
        setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
        setNearbyAnchor({
          id: `gps:${latitude.toFixed(3)},${longitude.toFixed(3)}`,
          name: 'Your Current Location',
          subtitle: 'Live GPS Position in India',
          lat: latitude,
          lng: longitude,
          source: 'gps',
        });
      setGpsMessage('Centered nearby attractions discovery on your current GPS location.');
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsMessage(
            'Location permission was declined. You can search any Indian city or pan the map and tap "Search This Area".',
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsMessage('Location lookup timed out. Please try again or search a city.');
        } else {
          setGpsMessage('Unable to detect your current location right now.');
        }
      },
      {enableHighAccuracy: false, timeout: 10000, maximumAge: 60000},
    );
  }, []);

  const handleSearchThisArea = useCallback((lat: number, lng: number) => {
    setSearchedPlace(null);
    setDetailsAttractionId(null);
    setSelectedNearbyId(null);
    setNearbyRawAttractions([]);
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setGpsMessage(null);
    setNearbyAnchor({
      id: `area:${lat.toFixed(3)},${lng.toFixed(3)}`,
      name: 'Selected Map Area',
      subtitle: 'Custom Map Center in India',
      lat,
      lng,
      source: 'map_area',
    });
  }, []);

  const handleToggleAttractionItinerary = useCallback(
    (attraction: NearbyAttraction) => {
      if (isStopInItinerary(attraction.id, attraction.name)) {
        removeStopFromItinerary(attraction.id);
      } else {
        openAddToItineraryModal(candidateFromNearbyAttraction(attraction, 'nearby'));
      }
    },
    [openAddToItineraryModal, removeStopFromItinerary, isStopInItinerary],
  );

  const handleToggleAttractionSaved = useCallback(
    (attraction: NearbyAttraction) => {
      toggleSaved(attraction.id, {
        id: attraction.id,
        name: attraction.name,
        location: attraction.formattedAddress,
        category: attraction.categoryLabel,
        lat: attraction.lat,
        lng: attraction.lng,
        googleMapsUrl: attraction.googleMapsUrl,
      });
    },
    [toggleSaved],
  );

  const handleToggleAttractionVisited = useCallback(
    (attraction: NearbyAttraction) => {
      toggleVisited(attraction.id, {
        id: attraction.id,
        name: attraction.name,
        location: attraction.formattedAddress,
        category: attraction.categoryLabel,
        lat: attraction.lat,
        lng: attraction.lng,
        googleMapsUrl: attraction.googleMapsUrl,
      });
    },
    [toggleVisited],
  );

  const handleViewNearbyDetails = useCallback((attraction: NearbyAttraction) => {
    setSelectedNearbyId(attraction.id);
    setDetailsAttractionId(attraction.id);
    if (window.innerWidth < 1024) {
      setMobileDetailsOpen(true);
    }
  }, []);

  const handleShowAttractionOnMap = useCallback((attraction: NearbyAttraction) => {
    setSelectedNearbyId(attraction.id);
    setNearbyShowSignal((s) => s + 1);
    if (window.innerWidth < 1024) {
      setMobileView('map');
    }
  }, []);

  const handleRetryDiscovery = useCallback(() => {
    setNearbyStatus((prev) => ({
      ...prev,
      error: null,
      quotaExceeded: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    }));
    setNearbyDiscoveryNonce((n) => n + 1);
  }, []);

  const runBackendDiscovery = useCallback(async (rawValue: string, options?: {scrollOnSuccess?: boolean}) => {
    const normalized = rawValue.replace(/\s+/g, ' ').trim();
    if (normalized.length < 2) {
      discoverAbortRef.current?.abort();
      lastDiscoverQueryRef.current = '';
      discoverInFlightQueryRef.current = '';
      setDiscoverState(null);
      return;
    }

    const cacheKey = normalized.toLowerCase();
    // Do not abort an identical query that is already in-flight (e.g., Search clicked while debounce runs)
    if (discoverInFlightQueryRef.current === cacheKey) {
      return;
    }
    if (lastDiscoverQueryRef.current === cacheKey && discoverState && !discoverState.error && !discoverState.loading) {
      if (discoverState.candidates.length > 0) {
        const lowerQuery = normalized.toLowerCase();
        const primaryCandidate =
          discoverState.candidates.find((c) => c.name.toLowerCase() === lowerQuery) ??
          discoverState.candidates.find((c) => c.name.toLowerCase().includes(lowerQuery)) ??
          discoverState.candidates[0];
        setMapFocus({
          lat: primaryCandidate.lat,
          lon: primaryCandidate.lon,
          label: primaryCandidate.name,
          nonce: Date.now(),
        });
      }
      if (options?.scrollOnSuccess) {
        nearbyExplorerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
      }
      return;
    }
    lastDiscoverQueryRef.current = cacheKey;
    discoverInFlightQueryRef.current = cacheKey;

    const generation = ++discoverGenerationRef.current;
    discoverAbortRef.current?.abort();
    const controller = new AbortController();
    discoverAbortRef.current = controller;

    setDiscoverState({
      query: normalized,
      candidates: [],
      attribution: [],
      warnings: [],
      loading: true,
      error: null,
    });

    // Fast-path coordinate resolution: pan map & drop searched anchor marker
    // as soon as geocoding finishes, without waiting for Overpass POIs.
    void searchOSMDestinations(normalized, controller.signal)
      .then((geoResults) => {
        if (controller.signal.aborted || generation !== discoverGenerationRef.current) return;
        if (!geoResults || geoResults.length === 0) return;
        const lowerQuery = normalized.toLowerCase();
        const best =
          geoResults.find((r) => r.name.toLowerCase() === lowerQuery) ??
          geoResults.find((r) => r.name.toLowerCase().includes(lowerQuery)) ??
          geoResults[0];
        setNearbyAnchor({
          id: best.id,
          name: best.name,
          subtitle: best.formattedAddress || best.attribution || 'OpenStreetMap geocoding anchor',
          lat: best.lat,
          lng: best.lng,
          source: 'searched',
        });
        setMapFocus({
          lat: best.lat,
          lon: best.lng,
          label: best.name,
          nonce: Date.now(),
        });
      })
      .catch(() => {
        // Silent fast-path failure; full /api/places/discover call below remains authoritative.
      });

    try {
      const response = await discoverTripCandidates({
        query: normalized,
        limit: 15,
        radiusKm: 25,
        signal: controller.signal,
      });
      if (controller.signal.aborted || generation !== discoverGenerationRef.current) return;

      setDiscoverState({
        query: normalized,
        candidates: response.candidates,
        attribution: response.attribution,
        warnings: response.warnings,
        loading: false,
        error: null,
      });

      // Update nearby discovery anchor to the resolved searched location
      // (e.g., "Around Hampi" instead of staying on "Around Manali").
      if (response.candidates.length > 0) {
        const lowerQuery = normalized.toLowerCase();
        const primaryCandidate =
          response.candidates.find((c) => c.name.toLowerCase() === lowerQuery) ??
          response.candidates.find((c) => c.name.toLowerCase().includes(lowerQuery)) ??
          response.candidates[0];
        setNearbyAnchor((previous) => {
          if (
            previous.id === primaryCandidate.id &&
            previous.lat === primaryCandidate.lat &&
            previous.lng === primaryCandidate.lon
          ) {
            return previous;
          }
          return {
            id: primaryCandidate.id,
            name: primaryCandidate.name,
            subtitle: primaryCandidate.attribution || 'OpenStreetMap discovery anchor',
            lat: primaryCandidate.lat,
            lng: primaryCandidate.lon,
            source: 'searched',
          };
        });
        setMapFocus({
          lat: primaryCandidate.lat,
          lon: primaryCandidate.lon,
          label: primaryCandidate.name,
          nonce: Date.now(),
        });
        if (options?.scrollOnSuccess) {
          window.requestAnimationFrame(() => {
            nearbyExplorerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
          });
        }
      }
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error) || generation !== discoverGenerationRef.current) {
        return;
      }
      setDiscoverState({
        query: normalized,
        candidates: [],
        attribution: [],
        warnings: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Discovery is temporarily unavailable.',
      });
    } finally {
      if (generation === discoverGenerationRef.current) {
        discoverInFlightQueryRef.current = '';
      }
    }
  }, [discoverState]);

  const mergedMapMarkers = useMemo<MapMarker[]>(() => {
    const base: MapMarker[] = [...mapMarkers];
    const existingIds = new Set(base.map((m) => m.id));
    if (discoverState?.candidates?.length) {
      discoverState.candidates.forEach((candidate, idx) => {
        if (existingIds.has(candidate.id)) return;
        existingIds.add(candidate.id);
        base.push({
          id: candidate.id,
          label: candidate.name,
          subtitle: `${candidate.category} · ${candidate.source}`,
          lat: candidate.lat,
          lng: candidate.lon,
          kind: 'nearby',
          stepNumber: idx + 1,
          isSelected: candidate.id === nearbyAnchor.id,
        });
      });
    }
    return base;
  }, [discoverState?.candidates, mapMarkers, nearbyAnchor.id]);

  // Debounced backend discovery so any non-empty query passes through without 429 bursts.
  useEffect(() => {
    if (!autoDiscover) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      discoverAbortRef.current?.abort();
      lastDiscoverQueryRef.current = '';
      setDiscoverState(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runBackendDiscovery(trimmed);
    }, 550);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoDiscover, query]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      discoverAbortRef.current?.abort();
      osmSearchAbortRef.current?.abort();
    };
  }, []);

  const handleCuratedMapSearch = useCallback((value: string) => {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return true;
    void runBackendDiscovery(value);
    const match = SAMPLE_DESTINATIONS.find((dest) =>
      [
        dest.name,
        dest.state,
        dest.category,
        dest.tagline,
        ...dest.highlights,
        ...dest.nearbyAttractions,
      ].some((field) => field.toLowerCase().includes(normalized)),
    );
    if (!match) return false;
    handleSelectDestination(match.id);
    return true;
  }, [handleSelectDestination, runBackendDiscovery]);

  const handleMapLibreSearch = useCallback(async (value: string): Promise<boolean> => {
    const normalized = value.trim();
    if (!normalized) {
      setOsmSearchFeedback({state: 'idle'});
      setOsmSearchResults([]);
      return true;
    }
    const generation = ++osmSearchGenerationRef.current;
    osmSearchAbortRef.current?.abort();
    const controller = new AbortController();
    osmSearchAbortRef.current = controller;
    const curatedMatch = SAMPLE_DESTINATIONS.find((dest) =>
      [dest.name, dest.state, dest.category, dest.tagline, ...dest.highlights, ...dest.nearbyAttractions]
        .some((field) => field.toLowerCase().includes(normalized.toLowerCase())),
    );
    setShowCuratedCatalog(true);
    setOsmSearchFeedback({state: 'loading', message: null});
    try {
      const results = await searchOSMDestinations(normalized, controller.signal);
      if (generation !== osmSearchGenerationRef.current) return true;
      setOsmSearchResults(results);
      setOsmSearchFeedback({
        state: results.length > 0 || curatedMatch ? 'idle' : 'no-results',
        message: results.length > 0 || curatedMatch ? null : 'No Indian destinations matched that search.',
      });
      if (curatedMatch) handleSelectDestination(curatedMatch.id);
      return results.length > 0 || Boolean(curatedMatch);
    } catch (error) {
      if (controller.signal.aborted || generation !== osmSearchGenerationRef.current) return true;
      const kind = error instanceof Error && 'kind' in error ? (error as Error & {kind?: OSMSearchErrorKind}).kind : 'unavailable';
      const state = kind === 'invalid' ? 'error' : kind === 'rate_limited' || kind === 'timeout' ? 'unavailable' : 'error';
      setOsmSearchFeedback({
        state,
        message: error instanceof Error ? error.message : 'Destination search is temporarily unavailable.',
      });
      return true;
    }
  }, [handleSelectDestination]);

  const showNearbyAvailabilityBanner =
    mapEngine === 'google' &&
    (nearbyStatus.offline ||
      nearbyStatus.quotaExceeded ||
      nearbyStatus.apiUnavailable ||
      Boolean(nearbyStatus.error));

  const activePanelSubject: PlaceInfoSubject | null = useMemo(() => {
    if (detailsAttraction) {
      return placeFromNearbyAttraction(detailsAttraction);
    }
    if (searchedPlace) {
      return placeFromSearchedIndiaPlace(searchedPlace);
    }
    if (selectedDestination) {
      return placeFromCuratedDestination(selectedDestination);
    }
    return null;
  }, [mapEngine, detailsAttraction, searchedPlace, selectedDestination]);

  const handleExploreNearbyFromPanel = useCallback((target: PlaceInfoSubject) => {
    if (typeof target.lat === 'number' && typeof target.lng === 'number') {
      setSearchedPlace(null);
      setDetailsAttractionId(null);
      setMobileDetailsOpen(false);
      setMobileSheetOpen(false);
      setSelectedNearbyId(null);
      setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
      setGpsMessage(null);
      setNearbyAnchor({
        id: target.id,
        name: target.name,
        subtitle: target.formattedAddress,
        lat: target.lat,
        lng: target.lng,
        source: 'searched',
      });
      if (target.origin === 'google_places') activateGoogleMaps();
      if (window.innerWidth < 1024) {
        setMobileView('map');
      }
    } else {
      const match = SAMPLE_DESTINATIONS.find(
        (d) => target.id === `dest:${d.id}` || d.name.toLowerCase() === target.name.toLowerCase(),
      );
      if (match) {
        handleDiscoverAroundDestination(match);
      }
    }
  }, [activateGoogleMaps, handleDiscoverAroundDestination, mapEngine, selectMapEngine]);

  const handleShowPanelSubjectOnMap = useCallback(
    (target: PlaceInfoSubject) => {
      if (detailsAttraction && target.id === detailsAttraction.id) {
        handleShowAttractionOnMap(detailsAttraction);
        return;
      }
      if (target.id.startsWith('dest:')) {
        const destId = target.id.replace('dest:', '');
        setSelectedId(destId);
        if (window.innerWidth < 1024) {
          setMobileSheetOpen(false);
          setMobileView('map');
        }
        return;
      }
      const osmResult = [...osmSearchResults, ...(selectedOsmResult ? [selectedOsmResult] : [])]
        .find((result) => result.id === target.id);
      if (osmResult) {
        handleSelectOsmSearchResult(osmResult);
        return;
      }
      if (window.innerWidth < 1024) {
        setMobileDetailsOpen(false);
        setMobileSheetOpen(false);
        setMobileView('map');
      }
    },
    [detailsAttraction, handleSelectOsmSearchResult, handleShowAttractionOnMap, osmSearchResults, selectedOsmResult],
  );

  const heroDestination = selectedDestination ?? SAMPLE_DESTINATIONS[0];

  return (
    <CinematicBackground variant="explore">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        {/* Compact Panoramic Cinematic Discovery Hero */}
        <section
          aria-label="Destination discovery header"
          className="relative rounded-[var(--radius-glass)] overflow-hidden border border-[var(--glass-border-strong)] aevyra-card-glow min-h-[210px] sm:min-h-[235px] flex flex-col justify-end"
        >
          {/* Editorial Scenic Backdrop synced with active destination */}
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {searchedPlace ? (
              <div className="w-full h-full bg-gradient-to-br from-[var(--background)] via-[var(--surface)] to-[var(--primary-dark)] flex items-center justify-center">
                <Compass className="w-20 h-20 text-[var(--accent-text)] opacity-25" aria-hidden="true" />
              </div>
            ) : (
              <DestinationMedia
                imageUrl={heroDestination.imageUrl}
                illustrationVariant={heroDestination.illustrationVariant}
                alt=""
                className="scale-[1.02]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/86 via-slate-950/46 to-slate-950/22" />
            <div
              className="absolute inset-0 opacity-75"
              style={{
                background:
                  'radial-gradient(circle at 18% 20%, var(--ambient-orb-1), transparent 55%), radial-gradient(circle at 85% 80%, var(--ambient-orb-2), transparent 55%)',
              }}
            />
          </div>

          <div className="relative z-10 p-5 sm:p-7 space-y-4">
            <div className="space-y-1.5 min-w-0 max-w-3xl">
              <p className="text-xs sm:text-sm font-medium text-[var(--accent-text)]">
                {discoverState && !discoverState.loading && discoverState.candidates.length > 0
                  ? `Discovered destinations · ${nearbyAnchor.name}`
                  : `${filtered.length} ${
                      filtered.length === 1 ? 'curated destination' : 'curated destinations'
                    } across India · ${heroDestination.name}, ${heroDestination.state}`}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                {searchedPlace ? searchedPlace.name : 'Discover places worth the journey.'}
              </h1>
              {searchedPlace && (
                <p className="text-xs sm:text-sm text-white/80 truncate max-w-2xl">
                  {searchedPlace.formattedAddress}
                </p>
              )}
            </div>

            {gpsMessage && isCuratedMap && (
              <p
                role="status"
                className="text-xs text-white/90 bg-slate-950/44 backdrop-blur-md border border-white/18 rounded-xl px-3.5 py-2"
              >
                {gpsMessage}
              </p>
            )}
          </div>
        </section>
        {recentlyViewed.length > 0 && <nav aria-label="Recently viewed places" className="flex flex-wrap gap-2 items-center text-sm">
          <span>Recently viewed</span>
          {recentlyViewed.map(place => <button key={place.id} type="button" className="aevyra-glass-inner rounded-xl px-3 min-h-11 break-words max-w-full" onClick={() => openPlaceInfo(place)}>{place.name}</button>)}
        </nav>}

        {/* Full-Width Interactive Map Canvas (Directly Below Hero) */}
        <section
          aria-label="Interactive discovery map"
          className="space-y-2.5 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)] px-1">
            <form
              data-testid="explore-map-control-search"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = query.trim();
                if (trimmed.length >= 2) {
                  void runBackendDiscovery(trimmed, {scrollOnSuccess: true});
                  nearbyExplorerRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
                }
              }}
              className="flex flex-1 min-w-0 items-center gap-2"
            >
              <div role="search" className="relative flex-1 min-w-0">
                <MapPin
                  className="w-4 h-4 text-[var(--accent-text)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && query) {
                      setQuery('');
                    }
                  }}
                  placeholder="Search any city, town, village, monument, or place in India..."
                  aria-label="Search any city, town, village, monument, or place in India"
                  inputMode="search"
                  className="w-full min-h-[44px] pl-9 pr-11 py-2 rounded-xl aevyra-glass-light border border-[var(--glass-border)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40 transition-colors"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search query"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl aevyra-gold-btn text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
              {(discoverState?.loading || osmNearbyStatus.state === 'loading') && (
                <span
                  role="status"
                  aria-live="polite"
                  data-testid="updating-nearby-pins-indicator"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl aevyra-glass-light border border-[var(--glass-gold-border)] px-2.5 text-[11px] font-medium text-[var(--accent-text)] whitespace-nowrap"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Updating nearby pins...</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleRequestGps}
                disabled={gpsLoading}
                className="min-h-[44px] rounded-xl aevyra-glass-light border border-[var(--glass-border)] px-3 text-[11px] font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                aria-label="Use my GPS location"
              >
                {gpsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Use My GPS</span>
              </button>
              <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl aevyra-glass-light border border-[var(--glass-border)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                <span>Map provider</span>
                <select
                  aria-label="Map provider"
                  value="google"
                  onChange={() => selectMapEngine('google')}
                  className="min-h-[34px] rounded-lg border border-[var(--glass-border-strong)] bg-[var(--surface-input)] px-2 text-[11px] font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--border-focus)]"
                >
                  <option value="google">Google Maps · Local</option>
                </select>
              </label>
            </div>
          </div>

          <GoogleMapsExploreView
            destinations={filtered}
            selectedDestination={selectedDestination}
            onSelectDestination={handleSelectDestination}
            onSelectSearchedPlace={handleSelectSearchedPlace}
            nearbyAnchor={nearbyAnchor}
            nearbyRadiusKm={nearbyFilters.radiusKm}
            nearbyCategory={nearbyFilters.category}
            nearbyDiscoveryNonce={nearbyDiscoveryNonce}
            nearbyAttractions={visibleNearbyAttractions}
            selectedNearbyAttraction={activeHydrationTarget}
            nearbyShowSignal={nearbyShowSignal}
            onNearbyDiscovered={handleNearbyDiscovered}
            onNearbyStatusChange={setNearbyStatus}
            onSelectNearbyAttraction={(attr) => setSelectedNearbyId(attr.id)}
            onViewNearbyDetails={handleViewNearbyDetails}
            onViewSearchedPlaceDetails={(place) => {
              handleSelectSearchedPlace(place);
              if (window.innerWidth < 1024) {
                setMobileDetailsOpen(true);
              }
            }}
            onViewDestinationDetails={(dest) => {
              handleSelectDestination(dest.id);
              if (window.innerWidth < 1024) {
                setMobileSheetOpen(true);
              }
            }}
            onMapsLibsReady={setMapsLibs}
            onSearchThisArea={handleSearchThisArea}
            onNearbyAttractionUpdated={handleNearbyAttractionUpdated}
            mapFocus={mapFocus}
            heightClass="h-[calc(100vh-240px)] min-h-[460px] max-h-[680px]"
          />
        </section>

        {/* Nearby Attractions Explorer Panel (Directly Below Full-Width Map) */}
        <section
          ref={nearbyExplorerRef}
          aria-label="Nearby Attractions Explorer"
          className="scroll-mt-24 space-y-4 min-w-0"
        >
          {mapEngine === 'google' ? (
            <>
              <NearbyFiltersBar
                anchor={nearbyAnchor}
                filters={nearbyFilters}
                availability={filterAvailability}
                totalFetchedCount={nearbySourceAttractions.length}
                filteredCount={filteredNearbyAttractions.length}
                gpsLoading={gpsLoading}
                gpsMessage={gpsMessage}
                onChangeFilters={handleUpdateFilters}
                onResetFilters={handleResetNearbyFilters}
                onRequestGps={handleRequestGps}
              />

              {showNearbyAvailabilityBanner && (
                <GlassPanel variant="medium" goldBorder className="space-y-3" role="status">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl aevyra-glass-gold flex items-center justify-center text-[var(--accent-text)] shrink-0">
                      {nearbyStatus.offline ? (
                        <WifiOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-[var(--accent-text)]">
                        {nearbyStatus.offline
                          ? 'Offline Mode · Curated Fallback'
                          : nearbyStatus.quotaExceeded
                            ? 'Google Places Quota Reached · Curated Fallback'
                            : 'Service Notice · Curated Fallback'}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {nearbyStatus.error ||
                          'Live Google Places results are temporarily unavailable. Displaying curated demonstration destinations instead — never fabricated live results.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRetryDiscovery}
                      className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-gold-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry Live Discovery</span>
                    </button>
                    <Link
                      to={`/plan?dest=${encodeURIComponent(nearbyAnchor.name)}`}
                      className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <span>Manual Trip Planner</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </GlassPanel>
              )}

              {nearbyStatus.loading && visibleNearbyAttractions.length === 0 ? (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                  aria-busy="true"
                  aria-label="Discovering nearby attractions"
                >
                  {[1, 2, 3, 4].map((item) => (
                    <div
                      key={item}
                      className="h-72 rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-shimmer border border-[var(--glass-border)]"
                    />
                  ))}
                </div>
              ) : filteredNearbyAttractions.length === 0 ? (
                <GlassPanel variant="strong" goldBorder className="text-center py-10 space-y-3">
                  <Compass className="w-7 h-7 text-[var(--accent-text)] mx-auto" aria-hidden="true" />
                  <p className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    {nearbySourceAttractions.length > 0
                      ? 'No nearby attractions match your active filters'
                      : `No attractions found within ${nearbyFilters.radiusKm} km of ${nearbyAnchor.name}`}
                  </p>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                    {nearbySourceAttractions.length > 0
                      ? 'Try resetting one or more attribute filters or switching back to All Attractions.'
                      : 'Try expanding the search radius, switching category to All Attractions, or planning manually.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {nearbySourceAttractions.length > 0 && (
                      <GlassButton type="button" variant="gold" onClick={handleResetNearbyFilters}>
                        Reset Attribute Filters
                      </GlassButton>
                    )}
                    {nearbyFilters.radiusKm < 50 && (
                      <GlassButton
                        type="button"
                        variant="glass"
                        onClick={() => handleUpdateFilters((prev) => ({...prev, radiusKm: 50}))}
                      >
                        Expand Radius to 50 km
                      </GlassButton>
                    )}
                    {nearbyFilters.category !== 'all' && (
                      <GlassButton
                        type="button"
                        variant="glass"
                        onClick={() => handleUpdateFilters((prev) => ({...prev, category: 'all'}))}
                      >
                        All Categories
                      </GlassButton>
                    )}
                  </div>
                </GlassPanel>
              ) : (
                <div className="space-y-4">
                  <GlassStaggerContainer
                    key={`nearby-${nearbyAnchor.id}-${nearbyFilters.category}-${nearbyFilters.radiusKm}`}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                  >
                    {visibleNearbyAttractions.map((attraction) => (
                      <GlassStaggerItem key={attraction.id}>
                        <NearbyAttractionCard
                          attraction={attraction}
                          anchor={nearbyAnchor}
                          selected={selectedNearbyAttraction?.id === attraction.id}
                          saved={isSaved(attraction.id)}
                          visited={isVisited(attraction.id)}
                          inItinerary={isStopInItinerary(attraction.id, attraction.name)}
                          onSelect={(attr) => setSelectedNearbyId(attr.id)}
                          onViewDetails={handleViewNearbyDetails}
                          onShowOnMap={handleShowAttractionOnMap}
                          onToggleItinerary={handleToggleAttractionItinerary}
                          onToggleSaved={handleToggleAttractionSaved}
                          onToggleVisited={handleToggleAttractionVisited}
                        />
                      </GlassStaggerItem>
                    ))}
                  </GlassStaggerContainer>

                  {filteredNearbyAttractions.length > visibleNearbyAttractions.length && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleCount((prev) => prev + INITIAL_VISIBLE_ATTRACTIONS)
                        }
                        className="min-h-[46px] px-6 py-2.5 rounded-full aevyra-glass-medium aevyra-card-glow border-[var(--glass-border-strong)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
                      >
                        <ChevronDown
                          className="w-4 h-4 text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                        <span>
                          Show More Attractions (
                          {filteredNearbyAttractions.length - visibleNearbyAttractions.length}{' '}
                          more)
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <NearbyFiltersBar
                anchor={nearbyAnchor}
                filters={nearbyFilters}
                availability={getNearbyFilterAvailability(osmNearbyRawAttractions)}
                totalFetchedCount={
                  discoverState && discoverState.candidates.length > 0
                    ? Math.max(osmNearbyRawAttractions.length, discoverState.candidates.length)
                    : osmNearbyRawAttractions.length
                }
                filteredCount={
                  filteredOsmNearbyAttractions.length > 0
                    ? filteredOsmNearbyAttractions.length
                    : (discoverState?.candidates.length ?? 0)
                }
                gpsLoading={gpsLoading}
                gpsMessage={gpsMessage}
                onChangeFilters={handleUpdateFilters}
                onResetFilters={handleResetNearbyFilters}
                onRequestGps={handleRequestGps}
                sourceLabel="Nearby Attractions Explorer"
                onDiscover={() => {
                  void handleDiscoverOsmNearby();
                }}
                discoveryLoading={osmNearbyStatus.state === 'loading'}
                discoveryMessage={osmNearbyStatus.message}
              />

              {/* Universal Backend Discovery Results (/api/places/discover) */}
              {discoverState && query.trim().length >= 2 && (
                <div
                  aria-label={`Discovered places for ${discoverState.query}`}
                  data-testid="explore-discovered-places"
                  className="rounded-[var(--radius-glass)] aevyra-glass-surface border border-[var(--glass-gold-border)] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-[var(--accent-text)]">
                        Backend Discovery · OpenStreetMap (Around {nearbyAnchor.name})
                      </p>
                      <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)] truncate">
                        {discoverState.loading
                          ? `Searching India for “${discoverState.query}”…`
                          : `Around ${nearbyAnchor.name} · ${discoverState.candidates.length} discovered place${
                              discoverState.candidates.length === 1 ? '' : 's'
                            }`}
                      </h2>
                    </div>
                    {discoverState.attribution.length > 0 && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {discoverState.attribution.join(' | ')}
                      </span>
                    )}
                  </div>

                  {discoverState.error && (
                    <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
                      {discoverState.error}
                    </p>
                  )}

                  {discoverState.warnings.length > 0 && (
                    <div className="text-[11px] text-[var(--text-secondary)] space-y-0.5">
                      {discoverState.warnings.map((w) => (
                        <p key={w}>• {w}</p>
                      ))}
                    </div>
                  )}

                  {!discoverState.loading && discoverState.candidates.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {discoverState.candidates.slice(0, 12).map((candidate) => {
                        const verification = getCandidateVerificationSummary(candidate);
                        const saved = isSaved(candidate.id);
                        return (
                          <article
                            key={candidate.id}
                            className="rounded-2xl aevyra-glass-inner border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] transition-all p-3.5 flex flex-col justify-between gap-3 text-xs"
                          >
                            <div className="space-y-2 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-display text-base font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug">
                                    {candidate.name}
                                  </p>
                                  <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                    {candidate.category || 'Attraction'} · {nearbyAnchor.name}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleSaved(candidate.id)}
                                  aria-label={saved ? `Remove ${candidate.name} from saved` : `Save ${candidate.name}`}
                                  aria-pressed={saved}
                                  className={`min-w-[44px] min-h-[44px] rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                                    saved
                                      ? 'aevyra-glass-gold border-[var(--primary-light)] text-[var(--accent-text)]'
                                      : 'border-[var(--glass-border)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]'
                                  }`}
                                >
                                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                              <p className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                                {candidate.source} · {candidate.provenance ?? 'unverified'}
                              </p>
                              <p className="text-[10px] font-mono-tabular text-amber-700 dark:text-amber-300">
                                {verification.hoursLabel} · {verification.fareLabel} · isEstimate: true
                              </p>
                            </div>
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  openAddToItineraryModal({
                                    placeId: candidate.id,
                                    name: candidate.name,
                                    location: candidate.attribution || `${nearbyAnchor.name}, India`,
                                    lat: candidate.lat,
                                    lng: candidate.lon,
                                    category: candidate.category || 'Attraction',
                                    notes: `${verification.hoursLabel}. ${verification.fareLabel}.`,
                                    sourceSurface: 'nearby',
                                  });
                                }}
                                className="w-full min-h-[44px] px-3 py-1.5 rounded-full aevyra-gold-btn text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                              >
                                + Add to Trip
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setNearbyAnchor({
                                    id: candidate.id,
                                    name: candidate.name,
                                    subtitle: candidate.attribution,
                                    lat: candidate.lat,
                                    lng: candidate.lon,
                                    source: 'searched',
                                  });
                                  setMapFocus({
                                    lat: candidate.lat,
                                    lon: candidate.lon,
                                    label: candidate.name,
                                    nonce: Date.now(),
                                  });
                                }}
                                className="w-full min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--accent-text)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                              >
                                Center Nearby Around This
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {osmNearbyStatus.state === 'idle' && !discoverState && (
                <GlassPanel variant="medium" className="text-sm text-[var(--text-secondary)]">
                  Select a destination or search result, choose a radius/category, then select <strong className="text-[var(--text-primary)]">Discover Nearby</strong> for a one-time OpenStreetMap lookup.
                </GlassPanel>
              )}
              {osmNearbyStatus.state === 'loading' && (
                <GlassPanel variant="medium" className="flex items-center gap-2 text-sm text-[var(--text-secondary)]" role="status" aria-busy="true">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Loading mapped attractions around {nearbyAnchor.name}...</span>
                </GlassPanel>
              )}
              {osmNearbyStatus.state === 'unavailable' && (
                <GlassPanel variant="medium" goldBorder className="space-y-2" role="status">
                  <p className="text-sm font-semibold text-[var(--accent-text)]">OpenStreetMap discovery unavailable</p>
                  <p className="text-xs text-[var(--text-secondary)]">{osmNearbyStatus.message}</p>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDiscoverOsmNearby();
                    }}
                    className="min-h-[44px] px-4 rounded-full aevyra-gold-btn text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    Retry lookup
                  </button>
                </GlassPanel>
              )}
              {osmNearbyStatus.state === 'empty' && (
                <GlassPanel variant="strong" goldBorder className="text-center py-8 space-y-2" role="status">
                  <Compass className="w-7 h-7 text-[var(--accent-text)] mx-auto" aria-hidden="true" />
                  <p className="font-display text-xl font-semibold text-[var(--text-primary)]">No mapped attractions found</p>
                  <p className="text-xs text-[var(--text-secondary)]">Try All Attractions or expand the radius. OpenStreetMap only returns places that are mapped with the selected tags.</p>
                </GlassPanel>
              )}
              {filteredOsmNearbyAttractions.length > 0 && (
                <div className="space-y-4">
                  <GlassStaggerContainer
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                    key={`osm-nearby-${nearbyAnchor.id}-${nearbyFilters.category}-${nearbyFilters.radiusKm}`}
                  >
                    {filteredOsmNearbyAttractions.slice(0, visibleCount).map((attraction) => (
                      <GlassStaggerItem key={attraction.id}>
                        <NearbyAttractionCard
                          attraction={attraction}
                          anchor={nearbyAnchor}
                          selected={selectedNearbyId === attraction.id}
                          saved={isSaved(attraction.id)}
                          visited={isVisited(attraction.id)}
                          inItinerary={isStopInItinerary(attraction.id, attraction.name)}
                          onSelect={(item) => setSelectedNearbyId(item.id)}
                          onViewDetails={handleViewNearbyDetails}
                          onShowOnMap={handleShowAttractionOnMap}
                          onToggleItinerary={handleToggleAttractionItinerary}
                          onToggleSaved={handleToggleAttractionSaved}
                          onToggleVisited={handleToggleAttractionVisited}
                        />
                      </GlassStaggerItem>
                    ))}
                  </GlassStaggerContainer>
                  {filteredOsmNearbyAttractions.length > visibleCount && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((count) => count + INITIAL_VISIBLE_ATTRACTIONS)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-full aevyra-glass-medium border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Show More Attractions ({filteredOsmNearbyAttractions.length - visibleCount} more)
                    </button>
                  )}
                </div>
              )}
              <p className="text-[11px] text-[var(--text-muted)] px-1">
                Data source: OpenStreetMap via Overpass · © OpenStreetMap contributors. Ratings, prices and verified opening status are not supplied by this lookup.
              </p>
            </div>
          )}
        </section>

        {/* Place Information Panel (Shown only when user inspects a live/searched place) */}
        {activePanelSubject && (detailsAttraction || searchedPlace) && (
          <PlaceInformationPanel
            subject={activePanelSubject}
            mode="embedded"
            placesLib={mapsLibs.placesLib}
            routesLib={mapsLibs.routesLib}
            onClose={() => {
              if (detailsAttraction) {
                setDetailsAttractionId(null);
              } else {
                setSearchedPlace(null);
              }
            }}
            onSelectSubject={(next) => openPlaceInfo(next)}
            onExploreNearbyPlace={handleExploreNearbyFromPanel}
            onShowOnMap={handleShowPanelSubjectOnMap}
          />
        )}

        {/* Curated Indian Destinations Catalog (4-Column Responsive Grid) */}
        {isCuratedMap && (
          <section aria-label="Curated Indian destinations catalog" className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filter destinations by terrain category"
                className="flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar pb-1"
              >
                {CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      aria-pressed={active}
                      className={`relative min-h-[44px] px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                        active
                          ? 'text-[var(--text-on-gold)] font-semibold'
                          : 'aevyra-glass-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={prefs.reducedMotion ? undefined : 'explore-terrain-category-pill'}
                          transition={
                            prefs.reducedMotion
                              ? {duration: 0}
                              : {type: 'spring', stiffness: 420, damping: 32}
                          }
                          className="absolute inset-0 rounded-full aevyra-gold-btn"
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        className={`relative z-10 w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[var(--text-on-gold)]' : 'text-[var(--accent-text)]'
                        }`}
                        aria-hidden={true}
                      />
                      <span className="relative z-10">{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <div
                  className="inline-flex items-center p-1 rounded-full aevyra-glass-medium"
                  role="group"
                  aria-label="Destination collection view"
                >
                  <button
                    type="button"
                    onClick={() => setCollectionTab('all')}
                    aria-pressed={collectionTab === 'all'}
                    className={`min-h-[44px] px-3.5 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      collectionTab === 'all'
                        ? 'aevyra-gold-btn'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    All ({SAMPLE_DESTINATIONS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectionTab('saved')}
                    aria-pressed={collectionTab === 'saved'}
                    className={`min-h-[44px] px-3.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      collectionTab === 'saved'
                        ? 'aevyra-gold-btn'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-mono-tabular">Saved ({savedCuratedCount})</span>
                  </button>
                </div>

                <div
                  className="hidden lg:inline-flex items-center p-1 rounded-full aevyra-glass-medium"
                  role="group"
                  aria-label="Desktop discovery layout"
                >
                  <button
                    type="button"
                    onClick={() => setDesktopLayout('split')}
                    aria-pressed={desktopLayout === 'split'}
                    title="Split list & map view"
                    className={`min-h-[44px] px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      desktopLayout === 'split'
                        ? 'aevyra-gold-btn'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Split Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesktopLayout('grid')}
                    aria-pressed={desktopLayout === 'grid'}
                    title="Spacious photographic grid"
                    className={`min-h-[44px] px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      desktopLayout === 'grid'
                        ? 'aevyra-gold-btn'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Grid</span>
                  </button>
                </div>
              </div>
            </div>

            {filtered.length === 0 ? (
              discoverState && discoverState.candidates.length > 0 ? null : (
                <GlassPanel variant="strong" goldBorder className="text-center py-10 space-y-3">
                  <Compass className="w-7 h-7 text-[var(--accent-text)] mx-auto" aria-hidden="true" />
                  <p className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    {collectionTab === 'saved'
                      ? 'No saved destinations match this filter'
                      : query.trim()
                        ? `No destinations match "${query}"`
                        : 'No destinations match this category'}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                    {collectionTab === 'saved'
                      ? 'Tap the bookmark icon on any destination card to save places you want to return to.'
                      : 'Try searching for Manali, Ladakh, Jaipur, Goa, Munnar, Kashmir, Coorg, Rishikesh, or Hyderabad.'}
                  </p>
                  <div className="pt-1">
                    <GlassButton
                      type="button"
                      variant="gold"
                      onClick={() => {
                        setQuery('');
                        setCategory('All');
                        setCollectionTab('all');
                      }}
                    >
                      Show All Destinations
                    </GlassButton>
                  </div>
                </GlassPanel>
              )
            ) : (
              <GlassStaggerContainer
                key={`curated-${category}-${collectionTab}-${query}-${desktopLayout}`}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
              >
                {filtered.map((dest) => (
                  <GlassStaggerItem key={dest.id}>
                    <GlassDestinationCard
                      destination={dest}
                      saved={isSaved(dest.id)}
                      onToggleSaved={toggleSaved}
                      onSelect={handleSelectDestination}
                      onInspect={handleInspectDestination}
                      onAddToItinerary={handleAddDestinationToItinerary}
                      selected={selectedDestination?.id === dest.id}
                      actionLabel="Inspect"
                    />
                  </GlassStaggerItem>
                ))}
              </GlassStaggerContainer>
            )}
          </section>
        )}

        {/* Mobile Swipeable Frosted Glass Bottom Sheet for Complete Place Details */}
        <AnimatePresence>
          {(mobileSheetOpen || mobileDetailsOpen) && activePanelSubject && (
            <div
              className="lg:hidden fixed inset-0 z-[95] flex items-end"
              role="dialog"
              aria-modal="true"
              aria-label={`${activePanelSubject.name} place information`}
            >
              <motion.div
                initial={prefs.reducedMotion ? {opacity: 1} : {opacity: 0}}
                animate={{opacity: 1}}
                exit={{opacity: 0}}
                transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
                onClick={() => {
                  setMobileSheetOpen(false);
                  setMobileDetailsOpen(false);
                }}
                aria-hidden="true"
              />
              <motion.div
                initial={prefs.reducedMotion ? false : {y: '100%'}}
                animate={{y: 0}}
                exit={prefs.reducedMotion ? {opacity: 0} : {y: '100%'}}
                transition={
                  prefs.reducedMotion
                    ? {duration: 0}
                    : {duration: 0.3, ease: [0.16, 1, 0.3, 1]}
                }
                className="relative z-10 w-full max-h-[90vh] rounded-t-3xl aevyra-glass-strong aevyra-card-glow border-t border-[var(--glass-border-strong)] shadow-2xl overflow-hidden flex flex-col"
              >
                <PlaceInformationPanel
                  subject={activePanelSubject}
                  mode="sheet"
                  placesLib={mapsLibs.placesLib}
                  routesLib={mapsLibs.routesLib}
                  onClose={() => {
                    setMobileSheetOpen(false);
                    setMobileDetailsOpen(false);
                  }}
                  onSelectSubject={(next) => openPlaceInfo(next)}
                  onExploreNearbyPlace={handleExploreNearbyFromPanel}
                  onShowOnMap={handleShowPanelSubjectOnMap}
                />
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </CinematicBackground>
  );
}

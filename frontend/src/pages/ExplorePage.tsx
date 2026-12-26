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

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const initialSelected = searchParams.get('selected') ?? SAMPLE_DESTINATIONS[0].id;

  const {prefs} = useTheme();
  const canUseGoogleMaps = isGoogleMapsAvailable;
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<'All' | DestinationCategory>('All');
  const [collectionTab, setCollectionTab] = useState<'all' | 'saved'>('all');
  const [desktopLayout, setDesktopLayout] = useState<'split' | 'grid'>('split');
  const [selectedId, setSelectedId] = useState<string>(initialSelected);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [mapEngine, setMapEngine] = useState<'vector' | 'google'>('vector');
  const [searchedPlace, setSearchedPlace] = useState<SearchedIndiaPlace | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Module 1: Nearby Attractions Explorer State
  const initialAnchorDest =
    SAMPLE_DESTINATIONS.find((d) => d.id === initialSelected) ?? SAMPLE_DESTINATIONS[0];
  const [nearbyAnchor, setNearbyAnchor] = useState<NearbyAnchor>(() =>
    createAnchorFromDestination(initialAnchorDest),
  );
  const [nearbyFilters, setNearbyFilters] = useState<NearbyFilterState>(DEFAULT_NEARBY_FILTERS);
  const [nearbyRawAttractions, setNearbyRawAttractions] = useState<NearbyAttraction[]>([]);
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
  const [mapsLibs, setMapsLibs] = useState<{
    placesLib: ExtendedPlacesLib | null;
    routesLib: RoutesLibLike | null;
  }>({placesLib: null, routesLib: null});

  const {isSaved, isVisited, toggleSaved, toggleVisited} = useSavedDestinations();
  const {openAddToItineraryModal, removeStopFromItinerary, isStopInItinerary} =
    useItineraryStops();
  const {openPlaceInfo, recentlyViewed} = usePlaceInfo();

  const prevQParamRef = useRef<string | null>(searchParams.get('q'));

  const activateGoogleMaps = useCallback(() => {
    setMapEngine(canUseGoogleMaps ? 'google' : 'vector');
  }, [canUseGoogleMaps]);

  useEffect(() => {
    const qParam = searchParams.get('q');
    const sParam = searchParams.get('selected');
    const engineParam = searchParams.get('engine');
    const anchorNameParam = searchParams.get('anchorName');
    const latParam = Number(searchParams.get('lat'));
    const lngParam = Number(searchParams.get('lng'));

    if (qParam !== prevQParamRef.current) {
      prevQParamRef.current = qParam;
      setQuery(qParam ?? '');
      if (qParam && engineParam !== 'google') {
        setMapEngine('vector');
      }
    }
    if (engineParam === 'google') {
      activateGoogleMaps();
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
      activateGoogleMaps();
    } else if (sParam) {
      setSelectedId(sParam);
      const found = SAMPLE_DESTINATIONS.find((d) => d.id === sParam);
      if (found) {
        setNearbyAnchor(createAnchorFromDestination(found));
      }
    }
  }, [activateGoogleMaps, searchParams]);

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
    () =>
      filtered.map((d) => ({
        id: d.id,
        label: d.name,
        subtitle: d.state,
        lat: d.coordinates.lat,
        lng: d.coordinates.lng,
        isSelected: selectedDestination?.id === d.id,
      })),
    [filtered, selectedDestination],
  );

  // Sync Nearby Anchor automatically when user selects a place in Google Maps search
  const handleSelectSearchedPlace = useCallback((place: SearchedIndiaPlace | null) => {
    setSearchedPlace(place);
    if (place) {
      if (nearbyAnchor.id !== place.id) {
        setNearbyRawAttractions([]);
      }
      setDetailsAttractionId(null);
      setSelectedNearbyId(null);
      setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
      setGpsMessage(null);
      setNearbyAnchor({
        id: place.id,
        name: place.name,
        subtitle: place.formattedAddress,
        lat: place.lat,
        lng: place.lng,
        source: 'searched',
      });
    }
  }, [nearbyAnchor.id]);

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
    () => nearbySourceAttractions.find((a) => a.id === detailsAttractionId) ?? null,
    [nearbySourceAttractions, detailsAttractionId],
  );

  const activeHydrationTarget = detailsAttraction ?? selectedNearbyAttraction;

  const handleSelectDestination = (id: string) => {
    setSelectedId(id);
    setSearchedPlace(null);
    setDetailsAttractionId(null);
    setSelectedNearbyId(null);
    setNearbyRawAttractions([]);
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
    if (window.innerWidth < 1024 && mapEngine === 'vector') {
      setMobileSheetOpen(true);
    } else if (mapEngine === 'vector' && desktopLayout === 'grid' && dest) {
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

  const handleToggleGoogleMaps = () => {
    if (!canUseGoogleMaps) {
      setMapEngine('vector');
      return;
    }
    setMapEngine((prev) => {
      const next = prev === 'google' ? 'vector' : 'google';
      if (next === 'google') {
        setMobileView('map');
      } else {
        setSearchedPlace(null);
      }
      return next;
    });
  };

  const handleDiscoverAroundDestination = (dest: Destination) => {
    setSelectedId(dest.id);
    setSearchedPlace(null);
    setDetailsAttractionId(null);
    setSelectedNearbyId(null);
    setNearbyRawAttractions([]);
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setGpsMessage(null);
    setNearbyAnchor(createAnchorFromDestination(dest));
    activateGoogleMaps();
    setMobileSheetOpen(false);
    setMobileView('map');
  };

  const handleNearbyDiscovered = useCallback((attractions: NearbyAttraction[]) => {
    setNearbyRawAttractions(attractions);
    setVisibleCount(INITIAL_VISIBLE_ATTRACTIONS);
    setSelectedNearbyId((prev) =>
      prev && attractions.some((a) => a.id === prev) ? prev : (attractions[0]?.id ?? null),
    );
  }, []);

  const handleNearbyAttractionUpdated = useCallback((updated: NearbyAttraction) => {
    setNearbyRawAttractions((prev) =>
      prev.map((item) => (item.id === updated.id ? {...item, ...updated} : item)),
    );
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
        activateGoogleMaps();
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
  }, [activateGoogleMaps]);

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
    activateGoogleMaps();
    if (window.innerWidth < 1024) {
      setMobileView('map');
    }
  }, [activateGoogleMaps]);

  const handleRetryDiscovery = useCallback(() => {
    setNearbyStatus((prev) => ({
      ...prev,
      error: null,
      quotaExceeded: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    }));
    setNearbyDiscoveryNonce((n) => n + 1);
  }, []);

  const showNearbyAvailabilityBanner =
    mapEngine === 'google' &&
    (nearbyStatus.offline ||
      nearbyStatus.quotaExceeded ||
      nearbyStatus.apiUnavailable ||
      Boolean(nearbyStatus.error));

  const activePanelSubject: PlaceInfoSubject | null = useMemo(() => {
    if (mapEngine === 'google' && detailsAttraction) {
      return placeFromNearbyAttraction(detailsAttraction);
    }
    if (mapEngine === 'google' && searchedPlace) {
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
      activateGoogleMaps();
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
  }, [activateGoogleMaps, handleDiscoverAroundDestination]);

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
      if (window.innerWidth < 1024) {
        setMobileDetailsOpen(false);
        setMobileSheetOpen(false);
        setMobileView('map');
      }
    },
    [detailsAttraction, handleShowAttractionOnMap],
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
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
              <div className="space-y-1.5 min-w-0 max-w-3xl">
                <p className="text-xs sm:text-sm font-medium text-[var(--accent-text)]">
                  {mapEngine === 'google'
                    ? useCuratedFallback
                      ? `Curated fallback · Exploring around ${nearbyAnchor.name}`
                      : `Live Google Places · Exploring around ${nearbyAnchor.name}`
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

              {/* Engine Switch, Surprise Me & Mobile View Controls */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canUseGoogleMaps && (
                  <button
                    type="button"
                    onClick={handleRequestGps}
                    disabled={gpsLoading}
                    className="min-h-[44px] px-3.5 py-2 rounded-full bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/22 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all disabled:opacity-60"
                    title="Discover nearby places around your current GPS location"
                  >
                    {gpsLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
                    ) : (
                      <LocateFixed className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    )}
                    <span>{gpsLoading ? 'Locating...' : 'Near Me'}</span>
                  </button>
                )}

                {canUseGoogleMaps && (
                  <button
                    type="button"
                    onClick={handleToggleGoogleMaps}
                    aria-pressed={mapEngine === 'google'}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      mapEngine === 'google'
                        ? 'aevyra-gold-btn'
                        : 'bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/25 hover:border-[var(--accent-text)] text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Google Maps</span>
                  </button>
                )}

                <Link
                  to="/surprise"
                    className="min-h-[44px] px-4 py-2 rounded-full bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/25 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all"
                >
                  <Shuffle className="w-4 h-4 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
                  <span>Surprise Me</span>
                </Link>
              </div>
            </div>

            {/* Floating Frosted Glass Search Bar inside Hero */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div role="search" className="relative flex-1 min-w-0">
                <Search
                  className="w-4 h-4 text-[var(--primary-light)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setQuery(nextVal);
                    if (mapEngine === 'google' && nextVal.trim()) {
                      setShowCuratedCatalog(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && query) {
                      setQuery('');
                    }
                  }}
                  placeholder="Search Indian destinations, states, hills, beaches, or heritage..."
                  aria-label="Filter curated destinations"
                  inputMode="search"
                  className="w-full min-h-[48px] pl-11 pr-11 py-2.5 rounded-full bg-slate-950/44 backdrop-blur-xl border border-white/22 text-sm text-white placeholder:text-white/65 focus:outline-none focus:border-[var(--accent-text)] focus:ring-2 focus:ring-[var(--border-focus)]/60 transition-all"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search query"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Mobile List / Map Switch */}
              <div className="lg:hidden flex justify-end">
                <GlassTabs
                  ariaLabel="Switch explore view"
                  value={mobileView}
                  onChange={setMobileView}
                  items={[
                    {id: 'list', label: 'List', icon: <List className="w-3.5 h-3.5" aria-hidden="true" />},
                    {id: 'map', label: 'Map', icon: <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />},
                  ]}
                />
              </div>
            </div>

            {gpsMessage && mapEngine === 'vector' && (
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

        {/* Animated Terrain Category Chips + Saved Collection + Desktop Layout Switch (Curated Vector Mode) */}
        {mapEngine === 'vector' && (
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
              {/* All vs Saved Destinations Toggle */}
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

              {/* Desktop Split-Map vs Spacious Gallery Grid Toggle */}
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
        )}

        {/* Spacious Desktop Photographic Grid Mode (Curated Vector Mode when Grid selected) */}
        {mapEngine === 'vector' && desktopLayout === 'grid' ? (
          filtered.length === 0 ? (
            <GlassPanel variant="strong" goldBorder className="text-center py-12 space-y-3">
              <Compass className="w-8 h-8 text-[var(--accent-text)] mx-auto" aria-hidden="true" />
              <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {collectionTab === 'saved'
                  ? 'No saved destinations match this filter'
                  : query.trim()
                    ? `No destinations match "${query}"`
                    : 'No destinations match this category'}
              </p>
              <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                {collectionTab === 'saved'
                  ? 'Tap the bookmark icon on any destination card to build your personal India shortlist.'
                  : 'Try searching for Manali, Ladakh, Jaipur, Goa, Munnar, Kashmir, Coorg, Rishikesh, or Hyderabad.'}
              </p>
              <div className="pt-1 flex justify-center gap-2">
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
          ) : (
            <GlassStaggerContainer
              key={`grid-${category}-${collectionTab}-${query}`}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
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
          )
        ) : (
          /* Split-Screen Discovery Layout (Default Desktop + Responsive Tablet/Mobile) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
            {/* LEFT COLUMN: Nearby Attractions Explorer (Google mode) OR Curated Catalog (Vector mode) */}
            <div
              className={`lg:col-span-6 min-w-0 space-y-4 ${
                mobileView === 'map' ? 'hidden lg:block' : 'block'
              }`}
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

                  {/* Service Availability / Offline / Quota / Curated Fallback Notice */}
                  {showNearbyAvailabilityBanner && (
                    <GlassPanel
                      variant="medium"
                      goldBorder
                      className="space-y-3"
                      role="status"
                    >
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
                          className="min-h-[40px] px-4 py-1.5 rounded-full aevyra-gold-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry Live Discovery</span>
                        </button>
                        <Link
                          to={`/plan?dest=${encodeURIComponent(nearbyAnchor.name)}`}
                          className="min-h-[40px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                        >
                          <span>Manual Trip Planner</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </GlassPanel>
                  )}

                  {/* Nearby Attractions List States */}
                  {nearbyStatus.loading && visibleNearbyAttractions.length === 0 ? (
                    <div
                      className="space-y-4"
                      aria-busy="true"
                      aria-label="Discovering nearby attractions"
                    >
                      {[1, 2, 3].map((item) => (
                        <div
                          key={item}
                          className="h-72 rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-shimmer border border-[var(--glass-border)]"
                        />
                      ))}
                    </div>
                  ) : filteredNearbyAttractions.length === 0 ? (
                    <GlassPanel variant="strong" goldBorder className="text-center py-10 space-y-3">
                      <Compass
                        className="w-7 h-7 text-[var(--accent-text)] mx-auto"
                        aria-hidden="true"
                      />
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
                          <GlassButton
                            type="button"
                            variant="gold"
                            onClick={handleResetNearbyFilters}
                          >
                            Reset Attribute Filters
                          </GlassButton>
                        )}
                        {nearbyFilters.radiusKm < 50 && (
                          <GlassButton
                            type="button"
                            variant="glass"
                            onClick={() =>
                              handleUpdateFilters((prev) => ({...prev, radiusKm: 50}))
                            }
                          >
                            Expand Radius to 50 km
                          </GlassButton>
                        )}
                        {nearbyFilters.category !== 'all' && (
                          <GlassButton
                            type="button"
                            variant="glass"
                            onClick={() =>
                              handleUpdateFilters((prev) => ({...prev, category: 'all'}))
                            }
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
                        className="space-y-4"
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

                  {/* Collapsible Curated Indian Destinations Switcher */}
                  <GlassPanel variant="surface" className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setShowCuratedCatalog((prev) => !prev)}
                      aria-expanded={showCuratedCatalog}
                      className="w-full min-h-[42px] flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-medium text-[var(--accent-text)]">
                          Curated India Regions · Demonstration Catalog
                        </p>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          Jump to another curated Indian destination ({filtered.length})
                        </p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--accent-text)] transition-transform ${
                          showCuratedCatalog ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {showCuratedCatalog && (
                        <motion.div
                          initial={prefs.reducedMotion ? false : {opacity: 0, height: 0}}
                          animate={{opacity: 1, height: 'auto'}}
                          exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, height: 0}}
                          transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.24}}
                          className="space-y-3 pt-2 border-t border-[var(--glass-border-subtle)] overflow-hidden"
                        >
                          <GlassTabs
                            ariaLabel="Filter curated destinations by terrain"
                            value={category}
                            onChange={setCategory}
                            items={CATEGORIES.map((cat) => ({id: cat.id, label: cat.label}))}
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
                            {filtered.map((dest) => (
                              <GlassDestinationCard
                                key={dest.id}
                                destination={dest}
                                saved={isSaved(dest.id)}
                                onToggleSaved={toggleSaved}
                                onSelect={handleSelectDestination}
                                onInspect={handleInspectDestination}
                                onAddToItinerary={handleAddDestinationToItinerary}
                                selected={selectedDestination?.id === dest.id}
                                actionLabel="Explore Nearby"
                                compact
                              />
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </GlassPanel>
                </>
              ) : filtered.length === 0 ? (
                <GlassPanel variant="strong" goldBorder className="text-center py-10 space-y-3">
                  <Compass
                    className="w-7 h-7 text-[var(--accent-text)] mx-auto"
                    aria-hidden="true"
                  />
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
                      Reset filters
                    </GlassButton>
                  </div>
                </GlassPanel>
              ) : (
                <GlassStaggerContainer
                  key={`curated-${category}-${collectionTab}-${query}`}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4"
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
                        compact
                      />
                    </GlassStaggerItem>
                  ))}
                </GlassStaggerContainer>
              )}
            </div>

            {/* RIGHT COLUMN: Interactive Map + Mobile Swipeable Strip + Embedded Place Details Panel */}
            <div
              className={`lg:col-span-6 min-w-0 space-y-4 ${
                mapEngine === 'vector' ? 'lg:sticky lg:top-4' : ''
              } ${mobileView === 'list' ? 'hidden lg:block' : 'block'}`}
            >
              {/* Mobile Compact Radius + GPS + Filter Bar in Map View */}
              {mapEngine === 'google' && (
                <div className="lg:hidden">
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
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] px-1">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {mapEngine === 'google'
                      ? 'Google Maps · Live Search & Nearby Explorer'
                      : 'Interactive Vector Map · Curated India Coordinates'}
                  </span>
                  {canUseGoogleMaps && (
                    <button
                      type="button"
                      onClick={handleToggleGoogleMaps}
                      className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      {mapEngine === 'google' ? 'Switch to Vector Map' : 'Open Google Maps'}
                    </button>
                  )}
                </div>
                {mapEngine === 'google' ? (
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
                    heightClass="h-[430px] sm:h-[490px] lg:h-[520px]"
                  />
                ) : (
                  <InteractiveMap
                    markers={mapMarkers}
                    selectedId={selectedDestination?.id}
                    onSelectMarker={handleSelectDestination}
                    heightClass="h-[340px] sm:h-[380px] lg:h-[390px]"
                  />
                )}
              </div>

              {/* Mobile Swipeable Nearby Attraction Cards Strip right under Full-Width Map */}
              {mapEngine === 'google' && mobileView === 'map' && (
                <div className="lg:hidden space-y-2.5">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {nearbyStatus.loading
                        ? `Searching near ${nearbyAnchor.name}...`
                        : `${filteredNearbyAttractions.length} Nearby Attractions`}
                    </p>
                    <button
                      type="button"
                      onClick={() => setMobileView('list')}
                      className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      View Full List
                    </button>
                  </div>

                  {visibleNearbyAttractions.length > 0 && (
                    <div
                      className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory aevyra-no-scrollbar pb-2"
                      role="region"
                      aria-label="Swipeable nearby attraction cards"
                    >
                      {visibleNearbyAttractions.map((attraction) => (
                        <NearbyAttractionCard
                          key={attraction.id}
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
                          swipeable
                        />
                      ))}
                    </div>
                  )}

                  {filteredNearbyAttractions.length > visibleNearbyAttractions.length && (
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleCount((prev) => prev + INITIAL_VISIBLE_ATTRACTIONS)
                      }
                      className="w-full min-h-[44px] px-4 py-2 rounded-full aevyra-glass-medium border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                    >
                      Show More Attractions (
                      {filteredNearbyAttractions.length - visibleNearbyAttractions.length} more)
                    </button>
                  )}
                </div>
              )}

              {/* Comprehensive Reusable Place Information Panel */}
              {activePanelSubject && (
                <PlaceInformationPanel
                  subject={activePanelSubject}
                  mode="embedded"
                  placesLib={mapsLibs.placesLib}
                  routesLib={mapsLibs.routesLib}
                  onClose={
                    mapEngine === 'google' && (detailsAttraction || searchedPlace)
                      ? () => {
                          if (detailsAttraction) {
                            setDetailsAttractionId(null);
                          } else {
                            setSearchedPlace(null);
                          }
                        }
                      : undefined
                  }
                  onSelectSubject={(next) => openPlaceInfo(next)}
                  onExploreNearbyPlace={handleExploreNearbyFromPanel}
                  onShowOnMap={handleShowPanelSubjectOnMap}
                />
              )}
            </div>
          </div>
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

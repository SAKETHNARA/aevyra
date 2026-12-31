import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  Accessibility,
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Bus,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  Flag,
  Globe,
  Hotel,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  Maximize2,
  Navigation,
  Phone,
  Plus,
  Route as RouteIcon,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Ticket,
  Utensils,
  X,
} from 'lucide-react';
import {useSavedDestinations} from '../../store/savedStore';
import {useItineraryStops} from '../../store/itineraryStore';
import {useTheme} from '../../store/themeStore';
import {safeExternalHttpUrl} from '../../utils/safeUrl';
import {
  computeTravelInfoFromStart,
  fetchPlaceIntelligence,
  fetchPlaceNearbyBuckets,
  hydratePlaceDetailsFromGoogleSdk,
  placeFromNearbyBucketItem,
  type ExtendedPlacesLib,
  type RoutesLibLike,
} from '../../services/maps/placeDetailsService';
import {candidateFromPlaceSubject} from '../../services/itinerary/candidateMappers';
import type {
  PlaceIncorrectIssueCategory,
  PlaceInfoSubject,
  PlaceIntelligenceState,
  PlaceNearbyBucketItem,
  PlaceNearbyBucketsState,
  PlaceTravelSummaryState,
} from '../../types';

export type PlacePanelTab = 'overview' | 'visit' | 'travel' | 'nearby' | 'reviews';

interface PlaceInformationPanelProps {
  subject: PlaceInfoSubject;
  mode?: 'embedded' | 'side-panel' | 'sheet';
  placesLib?: ExtendedPlacesLib | null;
  routesLib?: RoutesLibLike | null;
  onClose?: () => void;
  onSelectSubject?: (nextSubject: PlaceInfoSubject) => void;
  onExploreNearbyPlace?: (subject: PlaceInfoSubject) => void;
  onShowOnMap?: (subject: PlaceInfoSubject) => void;
  isSheetDragSupported?: boolean;
}

const REPORT_CATEGORIES: Array<{id: PlaceIncorrectIssueCategory; label: string}> = [
  {id: 'hours', label: 'Incorrect opening hours or holiday status'},
  {id: 'closed', label: 'Temporarily or permanently closed'},
  {id: 'pricing', label: 'Incorrect ticket price or permit info'},
  {id: 'address', label: 'Incorrect address or map pin location'},
  {id: 'other', label: 'Other factual correction'},
];

function getTodayHoursLine(openingHours?: string[]): string | undefined {
  if (!Array.isArray(openingHours) || openingHours.length === 0) return undefined;
  const todayDayName = new Date().toLocaleDateString('en-US', {weekday: 'long'});
  return (
    openingHours.find((line) => line.toLowerCase().startsWith(todayDayName.toLowerCase())) ??
    openingHours[0]
  );
}

export function PlaceInformationPanel({
  subject: initialSubject,
  mode = 'embedded',
  placesLib,
  routesLib,
  onClose,
  onSelectSubject,
  onExploreNearbyPlace,
  onShowOnMap,
}: PlaceInformationPanelProps) {
  const {
    isSaved,
    isVisited,
    toggleSaved,
    toggleVisited,
    preferredStartLocation,
    setPreferredStartLocation,
    placeReports,
    submitPlaceReport,
  } = useSavedDestinations();
  const {openAddToItineraryModal, isStopInItinerary} = useItineraryStops();
  const {prefs} = useTheme();

  const [subject, setSubject] = useState<PlaceInfoSubject>(initialSubject);
  const [activeTab, setActiveTab] = useState<PlacePanelTab>('overview');
  const [hydratingPlace, setHydratingPlace] = useState(false);

  // Intelligence (Wikipedia + Gemini Editorial Guidance)
  const [intelligence, setIntelligence] = useState<PlaceIntelligenceState>({
    loading: false,
    aiStatus: 'idle',
  });

  // Travel / Route State
  const [startLocationDraft, setStartLocationDraft] = useState(preferredStartLocation);
  const [travelSummary, setTravelSummary] = useState<PlaceTravelSummaryState | null>(null);
  const [travelLoading, setTravelLoading] = useState(false);

  // Nearby Buckets (lazy loaded when Nearby tab is selected)
  const [nearbyBuckets, setNearbyBuckets] = useState<PlaceNearbyBucketsState>({
    status: 'idle',
    attractions: [],
    restaurants: [],
    hotels: [],
    transit: [],
  });

  // Photo gallery state
  const [hiddenPhotoUris, setHiddenPhotoUris] = useState<Record<string, boolean>>({});
  const [activeHeroIdx, setActiveHeroIdx] = useState(0);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const heroImgRef = useRef<HTMLImageElement | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Action feedback states (Share + Report Issue)
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<PlaceIncorrectIssueCategory>('hours');
  const [reportDetails, setReportDetails] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  // Mobile sheet swipe-to-dismiss state
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartYRef = useRef<number | null>(null);

  // Reset per-subject state cleanly when inspected place changes
  useEffect(() => {
    setSubject(initialSubject);
    setHiddenPhotoUris({});
    setActiveHeroIdx(0);
    setHeroLoaded(false);
    setLightboxIndex(null);
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = null;
    }
    setShareStatus(null);
    setReportOpen(false);
    setReportDetails('');
    setReportFeedback(null);
    setNearbyBuckets({
      status: 'idle',
      attractions: [],
      restaurants: [],
      hotels: [],
      transit: [],
    });
    setDragOffsetY(0);
  }, [initialSubject]);

  useEffect(() => {
    setStartLocationDraft(preferredStartLocation);
  }, [preferredStartLocation]);

  // 1. Live Google Places (New) hydration for missing rich fields
  useEffect(() => {
    let cancelled = false;
    setHydratingPlace(true);
    hydratePlaceDetailsFromGoogleSdk(initialSubject, placesLib)
      .then((hydrated) => {
        if (!cancelled) {
          setSubject((prev) => (prev.id === hydrated.id ? {...prev, ...hydrated} : hydrated));
        }
      })
      .finally(() => {
        if (!cancelled) setHydratingPlace(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialSubject, placesLib]);

  // 2. Destination intelligence fetch (Wikipedia + AI editorial guidance)
  useEffect(() => {
    let cancelled = false;
    setIntelligence({loading: true, aiStatus: 'idle'});
    fetchPlaceIntelligence(subject).then((res) => {
      if (!cancelled) setIntelligence(res);
    });
    return () => {
      cancelled = true;
    };
  }, [subject.id, subject.name, subject.formattedAddress, subject.category, subject.state]);

  // 3. Travel summary & Routes API v2 road distance/duration
  useEffect(() => {
    let cancelled = false;
    setTravelLoading(true);
    computeTravelInfoFromStart({
      subject,
      startingLocationName: preferredStartLocation,
      routesLib,
      placesLib,
      aiEditorial: intelligence.aiEditorial,
    })
      .then((res) => {
        if (!cancelled) setTravelSummary(res);
      })
      .finally(() => {
        if (!cancelled) setTravelLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    subject,
    preferredStartLocation,
    routesLib,
    placesLib,
    intelligence.aiEditorial,
  ]);

  // 4. Lazy Nearby Buckets fetch when user switches to Nearby tab
  useEffect(() => {
    if (activeTab !== 'nearby') return;
    if (nearbyBuckets.status === 'loaded' || nearbyBuckets.status === 'loading') return;

    let cancelled = false;
    setNearbyBuckets((prev) => ({...prev, status: 'loading'}));
    fetchPlaceNearbyBuckets(subject, placesLib).then((res) => {
      if (!cancelled) setNearbyBuckets(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, subject, placesLib, nearbyBuckets.status]);

  // Lightbox keyboard navigation
  const visiblePhotos = useMemo(
    () => subject.photos.filter((p) => !hiddenPhotoUris[p.uri]),
    [subject.photos, hiddenPhotoUris],
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight' && visiblePhotos.length > 0) {
        setLightboxIndex((idx) => (idx === null ? null : (idx + 1) % visiblePhotos.length));
      } else if (e.key === 'ArrowLeft' && visiblePhotos.length > 0) {
        setLightboxIndex((idx) =>
          idx === null ? null : (idx - 1 + visiblePhotos.length) % visiblePhotos.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, visiblePhotos.length]);

  const canonicalSavedId = subject.id.startsWith('dest:') ? subject.id.slice(5) : subject.id;
  const saved = isSaved(canonicalSavedId);
  const visited = isVisited(canonicalSavedId);
  const inItinerary = isStopInItinerary(subject.id, subject.name);
  const externalMapUrl = subject.externalMapUrl ?? subject.googleMapsUrl;
  const externalMapLabel = subject.externalMapLabel ?? 'Google Maps';

  const snapshotPayload = useMemo(
    () => ({
      id: canonicalSavedId,
      name: subject.name,
      location: subject.formattedAddress,
      category: subject.category,
      lat: subject.lat,
      lng: subject.lng,
      googleMapsUrl: subject.googleMapsUrl,
    }),
    [canonicalSavedId, subject],
  );

  const handleToggleItinerary = useCallback(() => {
    openAddToItineraryModal(candidateFromPlaceSubject(subject, 'place-panel'));
  }, [openAddToItineraryModal, subject]);

  const handleShare = useCallback(async () => {
    const shareUrl =
      subject.googleMapsUrl ||
      (typeof window !== 'undefined' ? window.location.href : 'https://aevyra.app');
    const shareText = `${subject.name} — ${subject.formattedAddress}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${subject.name} · Aevyra`,
          text: shareText,
          url: shareUrl,
        });
        setShareStatus('Shared');
        return;
      } catch {
        // user cancelled or fallback to clipboard
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(`${shareText} (${shareUrl})`);
        setShareStatus('Link copied');
        if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = window.setTimeout(() => {
          setShareStatus(null);
          shareTimerRef.current = null;
        }, 2600);
        return;
      } catch {
        // ignore clipboard denial
      }
    }

    setShareStatus('Use Google Maps link below to share');
    if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => {
      setShareStatus(null);
      shareTimerRef.current = null;
    }, 3000);
  }, [subject]);

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportDetails.trim()) {
      setReportFeedback('Please describe what needs correction.');
      return;
    }
    submitPlaceReport({
      placeId: subject.id,
      placeName: subject.name,
      category: reportCategory,
      details: reportDetails,
    });
    setReportDetails('');
    setReportFeedback('Report saved locally in this browser session. Thank you for flagging.');
  };

  const handleApplyStartLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (startLocationDraft.trim()) {
      setPreferredStartLocation(startLocationDraft.trim());
    }
  };

  const directionsUrl = useMemo(() => {
    const destQuery =
      typeof subject.lat === 'number' && typeof subject.lng === 'number'
        ? `${subject.lat},${subject.lng}`
        : `${subject.name}, ${subject.formattedAddress}`;
    const base = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destQuery)}`;
    if (preferredStartLocation.trim()) {
      return `${base}&origin=${encodeURIComponent(`${preferredStartLocation.trim()}, India`)}`;
    }
    return base;
  }, [subject.lat, subject.lng, subject.name, subject.formattedAddress, preferredStartLocation]);

  const todayHours = getTodayHoursLine(subject.openingHours);
  const existingReportsCount = placeReports.filter((r) => r.placeId === subject.id).length;

  const isDrawerOrSheet = mode === 'side-panel' || mode === 'sheet';
  const heroPhoto = visiblePhotos[activeHeroIdx] ?? visiblePhotos[0];
  const aiEditorial = intelligence.aiEditorial;

  useEffect(() => {
    const el = heroImgRef.current;
    setHeroLoaded(Boolean(el && el.complete && el.naturalWidth > 0));
  }, [heroPhoto?.uri]);

  const renderNearbyBucketList = (
    title: string,
    icon: React.ReactNode,
    items: PlaceNearbyBucketItem[],
    emptyText: string,
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
          {icon}
          <span>{title}</span>
        </span>
        <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)] rounded-xl aevyra-glass-inner px-3.5 py-2.5">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item) => {
            const distText =
              item.distanceKm < 1
                ? `${Math.max(50, Math.round(item.distanceKm * 1000))} m`
                : `${item.distanceKm.toFixed(1)} km`;
            return (
              <div
                key={item.id}
                className="rounded-xl aevyra-glass-inner hover:border-[var(--glass-border-strong)] p-2.5 flex items-center justify-between gap-2 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    const converted = placeFromNearbyBucketItem(item);
                    if (onSelectSubject) {
                      onSelectSubject(converted);
                    } else {
                      setSubject(converted);
                      setActiveTab('overview');
                    }
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer space-y-0.5"
                >
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate hover:text-[var(--accent-text)]">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-1.5 truncate">
                    <span>{item.categoryLabel}</span>
                    <span>·</span>
                    <span className="font-mono-tabular">{distText}</span>
                    {typeof item.rating === 'number' && (
                      <>
                        <span>·</span>
                        <span className="text-[var(--accent-text)] font-mono-tabular">
                          ★ {item.rating.toFixed(1)}
                        </span>
                      </>
                    )}
                    {typeof item.openNow === 'boolean' && (
                      <>
                        <span>·</span>
                        <span
                          className={
                            item.openNow
                              ? 'text-[var(--semantic-success)]'
                              : 'text-[var(--semantic-warning)]'
                          }
                        >
                          {item.openNow ? 'Open' : 'Closed'}
                        </span>
                      </>
                    )}
                  </p>
                </button>
                {safeExternalHttpUrl(item.googleMapsUrl) && (
                  <a
                    href={safeExternalHttpUrl(item.googleMapsUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.name} on Google Maps`}
    className="min-w-[44px] min-h-[44px] rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-text)] shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div
      style={
        dragOffsetY > 0
          ? {transform: `translateY(${dragOffsetY}px)`, transition: 'none'}
          : undefined
      }
      className={`relative flex flex-col text-[var(--text-primary)] ${
        isDrawerOrSheet
          ? 'h-full overflow-hidden'
          : 'rounded-[var(--radius-glass)] aevyra-glass-strong aevyra-card-glow border border-[var(--glass-border-strong)] overflow-hidden'
      }`}
    >
      {/* Mobile Bottom Sheet Drag Handle */}
      {mode === 'sheet' && (
        <div
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            if (touchStartYRef.current === null) return;
            const delta = (e.touches[0]?.clientY ?? 0) - touchStartYRef.current;
            if (delta > 0) setDragOffsetY(delta);
          }}
          onTouchEnd={() => {
            if (dragOffsetY > 90 && onClose) {
              onClose();
            }
            touchStartYRef.current = null;
            setDragOffsetY(0);
          }}
          className="lg:hidden flex items-center justify-center pt-2.5 pb-1.5 cursor-grab touch-none shrink-0"
          aria-label="Drag down to close place details"
        >
          <span className="w-12 h-1.5 rounded-full bg-[var(--text-muted)]/45" />
        </div>
      )}

      {/* Scrollable Inner Container for Drawer/Sheet, or Natural Flow for Embedded */}
      <div className={isDrawerOrSheet ? 'flex-1 overflow-y-auto overscroll-contain scroll-pb-24' : ''}>
        {/* 1. Large Cinematic Photographic Header with Scrim & Interactive Gallery */}
        <div className="relative h-56 sm:h-64 w-full overflow-hidden border-b border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]">
          {heroPhoto ? (
            <>
              {!heroLoaded && (
                <div
                  className="absolute inset-0 aevyra-shimmer pointer-events-none"
                  aria-hidden="true"
                />
              )}
              <img
                ref={heroImgRef}
                src={heroPhoto.uri}
                alt={subject.name}
                referrerPolicy="no-referrer"
                onLoad={() => setHeroLoaded(true)}
                onError={() =>
                  setHiddenPhotoUris((prev) => ({...prev, [heroPhoto.uri]: true}))
                }
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  heroLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </>
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[var(--accent-primary)]/40 via-[var(--glass-surface)] to-[var(--accent-secondary)]/35 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)] p-6">
              <Compass className="w-9 h-9 text-[var(--accent-text)] opacity-80" aria-hidden="true" />
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {hydratingPlace
                  ? 'Checking Google Places photography...'
                  : 'No verified photograph available from provider'}
              </span>
            </div>
          )}

          {/* Measured contrast scrim ensuring >= 4.5:1 legibility */}
          <div
            className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/32 to-slate-950/25 pointer-events-none"
            aria-hidden="true"
          />

          {visiblePhotos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveHeroIdx((idx) => (idx - 1 + visiblePhotos.length) % visiblePhotos.length)
                }
                aria-label="Previous place photo"
                className="absolute left-3 top-1/2 z-10 min-h-[44px] min-w-[44px] -translate-y-1/2 rounded-full bg-slate-950/55 text-white backdrop-blur-md border border-white/25 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveHeroIdx((idx) => (idx + 1) % visiblePhotos.length)
                }
                aria-label="Next place photo"
                className="absolute right-3 top-1/2 z-10 min-h-[44px] min-w-[44px] -translate-y-1/2 rounded-full bg-slate-950/55 text-white backdrop-blur-md border border-white/25 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          )}

          {/* Top Bar Over Photo: Origin/Freshness + Floating Glass Save / Gallery / Close */}
          <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-white/95 bg-slate-950/52 backdrop-blur-md border border-white/18 px-3 py-1 rounded-full truncate max-w-[62%]">
              {subject.originLabel} · Updated {subject.freshnessTimestamp}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => toggleSaved(canonicalSavedId, snapshotPayload)}
                aria-pressed={saved}
                aria-label={saved ? `Unsave ${subject.name}` : `Save ${subject.name}`}
                className={`min-w-[44px] min-h-[44px] rounded-full backdrop-blur-md border flex items-center justify-center transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  saved
                    ? 'bg-[var(--accent-primary)]/35 border-[var(--accent-text)] text-[var(--accent-text)]'
                    : 'bg-slate-950/52 hover:bg-slate-950/72 border-white/25 text-white'
                }`}
              >
                <motion.span
                  key={saved ? 'saved' : 'unsaved'}
                  initial={prefs.reducedMotion ? false : {scale: 0.78}}
                  animate={{scale: 1}}
                  transition={
                    prefs.reducedMotion
                      ? {duration: 0}
                      : {type: 'spring', stiffness: 460, damping: 22}
                  }
                  className="inline-flex items-center justify-center"
                >
                  {saved ? (
                    <BookmarkCheck className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                  ) : (
                    <Bookmark className="w-4 h-4" aria-hidden="true" />
                  )}
                </motion.span>
              </button>
              {visiblePhotos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(activeHeroIdx)}
                  className="min-h-[44px] px-3 py-1 rounded-full bg-slate-950/52 hover:bg-slate-950/72 backdrop-blur-md border border-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  aria-label="Open photo gallery"
                >
                  <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="font-mono-tabular">{visiblePhotos.length}</span>
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close place information panel"
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-950/52 hover:bg-slate-950/72 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Title, Category & Rating Anchor Bottom-Left Over Scrim */}
          <div className="absolute bottom-3.5 inset-x-4 z-10 flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/90">
                <span className="font-semibold text-[var(--accent-text)]">{subject.category}</span>
                {(subject.city || subject.state) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {[subject.city, subject.state].filter(Boolean).join(', ')}
                    </span>
                  </>
                )}
                {typeof subject.rating === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-white">
                      <Star className="w-3.5 h-3.5 text-[var(--accent-text)] fill-current" aria-hidden="true" />
                      <span>{subject.rating.toFixed(1)}</span>
                      {typeof subject.userRatingCount === 'number' && (
                        <span className="font-normal text-white/80">
                          ({subject.userRatingCount.toLocaleString('en-IN')})
                        </span>
                      )}
                    </span>
                  </>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white leading-tight [text-wrap:balance]">
                {subject.name}
              </h2>
              <p className="text-xs text-white/85 truncate flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <span className="truncate">{subject.formattedAddress}</span>
              </p>
            </div>

            {/* Quick interactive photo switcher thumbnails when multiple photos exist */}
            {visiblePhotos.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                {visiblePhotos.slice(0, 4).map((photo, idx) => (
                  <button
                    key={photo.uri}
                    type="button"
                    onClick={() => setActiveHeroIdx(idx)}
                    aria-label={`View cover photo ${idx + 1}`}
                    aria-pressed={activeHeroIdx === idx}
                    className={`w-10 h-10 rounded-lg overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      activeHeroIdx === idx
                        ? 'border-[var(--accent-text)] ring-1 ring-[var(--border-focus)] scale-105'
                        : 'border-white/35 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={photo.uri}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 2. Sticky Primary Actions Strip */}
        <div className="sticky top-0 z-20 aevyra-glass-strong border-b border-[var(--glass-border-subtle)] px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleItinerary}
              className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                inItinerary ? 'aevyra-glass-gold text-[var(--text-primary)]' : 'aevyra-gold-btn'
              }`}
            >
              {inItinerary ? (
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

            <button
              type="button"
              onClick={() => toggleSaved(canonicalSavedId, snapshotPayload)}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                saved
                  ? 'aevyra-glass-gold text-[var(--text-primary)]'
                  : 'aevyra-glass-inner hover:border-[var(--glass-border-strong)] text-[var(--text-primary)]'
              }`}
            >
              {saved ? (
                <BookmarkCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{saved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleVisited(canonicalSavedId, snapshotPayload)}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                visited
                  ? 'aevyra-glass-gold text-[var(--text-primary)]'
                  : 'aevyra-glass-inner hover:border-[var(--glass-border-strong)] text-[var(--text-secondary)]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{visited ? 'Visited' : 'Mark Visited'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void handleShare();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{shareStatus ?? 'Share'}</span>
            </button>
          </div>

          {/* Secondary Utility Actions Row */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Navigation className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Directions</span>
            </a>

            {safeExternalHttpUrl(externalMapUrl) && (
              <a
                href={safeExternalHttpUrl(externalMapUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{externalMapLabel}</span>
              </a>
            )}

            {onShowOnMap && (
              <button
                type="button"
                onClick={() => onShowOnMap(subject)}
                className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Show on Map</span>
              </button>
            )}

            {onExploreNearbyPlace && (
              <button
                type="button"
                onClick={() => onExploreNearbyPlace(subject)}
                className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Explore Nearby</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setReportOpen((v) => !v)}
              aria-expanded={reportOpen}
                className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Report Info{existingReportsCount > 0 ? ` (${existingReportsCount})` : ''}</span>
            </button>
          </div>

          {/* 5 Organized Navigation Tabs with Animated Active Indicator */}
          <div
            role="tablist"
            aria-label="Place information sections"
            className="flex items-center gap-1 overflow-x-auto aevyra-no-scrollbar pt-1"
          >
            {(
              [
                {id: 'overview', label: 'Overview'},
                {id: 'visit', label: 'Visit'},
                {id: 'travel', label: 'Travel'},
                {id: 'nearby', label: 'Nearby'},
                {id: 'reviews', label: 'Reviews'},
              ] as Array<{id: PlacePanelTab; label: string}>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                    event.preventDefault();
                    const tabIds: PlacePanelTab[] = ['overview', 'visit', 'travel', 'nearby', 'reviews'];
                    const currentIndex = tabIds.indexOf(tab.id);
                    const nextIndex =
                      event.key === 'ArrowRight'
                        ? (currentIndex + 1) % tabIds.length
                        : (currentIndex - 1 + tabIds.length) % tabIds.length;
                    setActiveTab(tabIds[nextIndex]);
                    window.requestAnimationFrame(() => {
                      document.getElementById(`place-tab-${tabIds[nextIndex]}`)?.focus();
                    });
                  }}
                  id={`place-tab-${tab.id}`}
                  tabIndex={active ? 0 : -1}
                  className={`relative min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    active
                      ? 'text-[var(--text-on-gold)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-light)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={
                        prefs.reducedMotion ? undefined : `place-panel-tab-${mode}-${subject.id}`
                      }
                      transition={
                        prefs.reducedMotion
                          ? {duration: 0}
                          : {type: 'spring', stiffness: 420, damping: 32}
                      }
                      className="absolute inset-0 rounded-xl aevyra-gold-btn"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Report Incorrect Information Form */}
        <AnimatePresence initial={false}>
          {reportOpen && (
            <motion.form
              initial={prefs.reducedMotion ? false : {opacity: 0, height: 0}}
              animate={{opacity: 1, height: 'auto'}}
              exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, height: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.2}}
              onSubmit={handleReportSubmit}
              className="mx-4 mt-4 rounded-xl aevyra-glass-inner border-[var(--glass-border-strong)] p-3.5 space-y-2.5 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Report Incorrect Information
                </p>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Reports are saved locally in this browser session until server moderation connects.
              </p>
              <select
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as PlaceIncorrectIssueCategory)}
                aria-label="Issue category"
                  className="w-full min-h-[44px] rounded-xl aevyra-glass-inner px-3 py-1.5 text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
              >
                {REPORT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Share the accurate hours, ticket fee, or status update..."
                aria-label="Report details"
              className="w-full min-h-[88px] rounded-xl aevyra-glass-inner p-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {reportFeedback ? (
                  <span className="text-[11px] text-[var(--accent-text)]">{reportFeedback}</span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
              className="aevyra-gold-btn min-h-[44px] px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  Submit Report
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* 3. Tab Contents */}
        <div className="p-4 sm:p-5 space-y-5">
          {/* ================= OVERVIEW TAB ================= */}
          {activeTab === 'overview' && (
            <motion.div
              key="tab-overview"
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="space-y-4"
            >
              {/* Short Description & Live Overview */}
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Destination Overview
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {subject.liveOverview ||
                    subject.editorialSummary ||
                    subject.shortDescription ||
                    'Summary unavailable from provider.'}
                </p>
              </section>

              {/* Core Identity & Contact Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">Complete Address</span>
                  <span className="font-medium text-[var(--text-primary)] block leading-snug">
                    {subject.formattedAddress || 'Unavailable'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">City &amp; State</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.city || subject.state
                      ? [subject.city, subject.state].filter(Boolean).join(', ')
                      : 'Unavailable'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">Geographic Coordinates</span>
                  <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block">
                    {typeof subject.lat === 'number' && typeof subject.lng === 'number'
                      ? `${subject.lat.toFixed(4)}° N, ${subject.lng.toFixed(4)}° E`
                      : 'Unavailable'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">Rating &amp; Reviews</span>
                  <span className="font-semibold font-mono-tabular text-[var(--text-primary)] inline-flex items-center gap-1">
                    {typeof subject.rating === 'number' ? (
                      <>
                        <Star className="w-3.5 h-3.5 text-[var(--accent-text)] fill-current" />
                        <span>
                          {subject.rating.toFixed(1)}
                          {typeof subject.userRatingCount === 'number'
                            ? ` (${subject.userRatingCount.toLocaleString('en-IN')} reviews)`
                            : ''}
                        </span>
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">Official Website</span>
                  {safeExternalHttpUrl(subject.websiteUrl) ? (
                    <a
                      href={safeExternalHttpUrl(subject.websiteUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Visit Official Portal</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="font-medium text-[var(--text-muted)] block">Unavailable</span>
                  )}
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3 space-y-0.5">
                  <span className="text-[var(--text-muted)] block">Contact Information</span>
                  {subject.nationalPhoneNumber ? (
                    <a
                      href={`tel:${subject.nationalPhoneNumber.replace(/\s+/g, '')}`}
                      className="font-semibold font-mono-tabular text-[var(--text-primary)] hover:text-[var(--accent-text)] inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>{subject.nationalPhoneNumber}</span>
                    </a>
                  ) : (
                    <span className="font-medium text-[var(--text-muted)] block">Unavailable</span>
                  )}
                </div>
              </div>

              {/* Historical & Cultural Significance */}
              <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Historical &amp; Cultural Significance
                  </span>
                  <span className="text-[11px] text-[var(--accent-text)]">
                    {intelligence.wikipedia?.summary
                      ? 'Wikipedia Reference'
                      : aiEditorial?.historicalSignificance
                        ? 'AI Editorial Guidance · Verify Locally'
                        : 'Reference Status'}
                  </span>
                </div>
                {intelligence.loading ? (
                  <p className="text-xs text-[var(--text-secondary)] inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                    <span>Loading historical context &amp; destination intelligence...</span>
                  </p>
                ) : intelligence.wikipedia?.summary ? (
                  <div className="space-y-1.5">
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {intelligence.wikipedia.summary}
                    </p>
                    {safeExternalHttpUrl(intelligence.wikipedia.uri) && (
                      <a
                        href={safeExternalHttpUrl(intelligence.wikipedia.uri)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
                      >
                        <span>Read Wikipedia article</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : aiEditorial?.historicalSignificance ? (
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {aiEditorial.historicalSignificance}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    Not Verified — detailed historical summary is currently unavailable.
                  </p>
                )}
              </div>

              {/* Curated Highlights (if available) */}
              {subject.highlights && subject.highlights.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)] block">
                    Curated Highlights (Demonstration Catalog)
                  </span>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                    {subject.highlights.map((h) => (
                      <li key={h} className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-[var(--accent-text)] shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Destination Intelligence Block */}
              <section className="pt-3 border-t border-[var(--glass-border-subtle)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Destination Intelligence</span>
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {intelligence.aiStatus === 'available'
                      ? 'AI-Generated Editorial Guidance · Verify Locally'
                      : intelligence.aiStatus === 'quota_exceeded'
                        ? 'AI Guidance Paused (Quota Reached)'
                        : 'Editorial Intelligence'}
                  </span>
                </div>

                {intelligence.aiStatus !== 'available' && !intelligence.loading && (
                  <div className="rounded-xl aevyra-glass-inner p-3 text-xs text-[var(--text-secondary)] flex items-start gap-2">
                    <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                    <span>
                      {intelligence.aiError ||
                        'Live AI editorial intelligence is currently unavailable. Only verified provider details are shown.'}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Why This Place Is Special
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {aiEditorial?.whySpecial ?? subject.shortDescription ?? 'Not Verified'}
                    </p>
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>Photography Opportunities</span>
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {aiEditorial?.photographyOpportunities ?? 'Not Verified'}
                    </p>
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Things to Do
                    </span>
                    {aiEditorial?.thingsToDo && aiEditorial.thingsToDo.length > 0 ? (
                      <ul className="space-y-1 text-[var(--text-secondary)] list-disc list-inside">
                        {aiEditorial.thingsToDo.map((act) => (
                          <li key={act}>{act}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[var(--text-muted)]">Not Verified</p>
                    )}
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Local Culture &amp; Traditions
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {aiEditorial?.localCulture ?? 'Not Verified'}
                    </p>
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Travel Tips
                    </span>
                    {aiEditorial?.travelTips && aiEditorial.travelTips.length > 0 ? (
                      <ul className="space-y-1 text-[var(--text-secondary)] list-disc list-inside">
                        {aiEditorial.travelTips.map((tip) => (
                          <li key={tip}>{tip}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[var(--text-muted)]">Not Verified</p>
                    )}
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>Safety Considerations</span>
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {aiEditorial?.safetyConsiderations ?? 'Not Verified'}
                    </p>
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <Accessibility className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      <span>Accessibility</span>
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {subject.accessibilityDetails && subject.accessibilityDetails.length > 0
                        ? subject.accessibilityDetails.join(' · ')
                        : 'Not Verified'}
                    </p>
                  </div>

                  <div className="rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Available Facilities
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {subject.facilitiesDetails && subject.facilitiesDetails.length > 0
                        ? subject.facilitiesDetails.join(' · ')
                        : 'Not Verified'}
                    </p>
                  </div>

                  <div className="sm:col-span-2 rounded-xl aevyra-glass-inner p-3 space-y-1">
                    <span className="font-semibold text-[var(--text-primary)] block">
                      Suitable Traveller Types
                    </span>
                    <p className="text-[var(--text-secondary)]">
                      {aiEditorial?.suitableTravellers && aiEditorial.suitableTravellers.length > 0
                        ? aiEditorial.suitableTravellers.join(' · ')
                        : subject.goodForChildren === true
                          ? 'Family-Friendly (Verified by Google Places)'
                          : 'Not Verified'}
                    </p>
                  </div>
                </div>
              </section>
            </motion.div>
          )}

          {/* ================= VISIT TAB ================= */}
          {activeTab === 'visit' && (
            <motion.div
              key="tab-visit"
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="space-y-4 text-xs"
            >
              {/* Opening Status + Today's Hours */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Current Opening Status</span>
                  <span
                    className={`font-semibold text-sm block ${
                      subject.openNow === true
                        ? 'text-[var(--semantic-success)]'
                        : subject.openNow === false
                          ? 'text-[var(--semantic-warning)]'
                          : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {typeof subject.openNow === 'boolean'
                      ? subject.openNow
                        ? 'Open Now'
                        : 'Currently Closed'
                      : subject.businessStatus || 'Unavailable'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Opening &amp; Closing Hours</span>
                  <span className="font-medium text-[var(--text-primary)] block leading-snug">
                    {todayHours || subject.liveTimings || 'Unavailable'}
                  </span>
                </div>
              </div>

              {/* Weekly Operating Schedule */}
              <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-4 space-y-2">
                <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Weekly Operating Schedule</span>
                </span>
                {subject.openingHours && subject.openingHours.length > 0 ? (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[var(--text-secondary)] font-mono-tabular text-[11px]">
                    {subject.openingHours.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--text-muted)]">
                    Unavailable — weekly operating schedule not provided for this listing.
                  </p>
                )}
              </div>

              {/* Special Hours & Events */}
              <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-3.5 space-y-1">
                <span className="font-semibold text-[var(--text-primary)] block">
                  Special Opening Hours
                </span>
                {subject.specialHoursNotice && subject.specialHoursNotice.length > 0 ? (
                  <ul className="space-y-1 text-[var(--text-secondary)]">
                    {subject.specialHoursNotice.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--text-muted)]">
                    Not Verified — check official site on public holidays or festival days.
                  </p>
                )}
              </div>

              {subject.liveEventsNow && (
                <div className="rounded-xl aevyra-glass-gold border border-[var(--glass-gold-border)] p-3.5 space-y-1">
                  <span className="font-semibold text-[var(--accent-text)] block">
                    Live Seasonal &amp; Cultural Highlights
                  </span>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    {subject.liveEventsNow}
                  </p>
                </div>
              )}

              {/* Visiting Logistics Grid (Explicit Unavailable / Not Verified when missing) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] inline-flex items-center gap-1">
                    <Ticket className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>Entry Ticket Price</span>
                  </span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.entryFeeLabel
                      ? subject.entryFeeLabel
                      : aiEditorial?.entryFeeGuidance
                        ? `${aiEditorial.entryFeeGuidance} (AI Editorial · Verify locally)`
                        : 'Unavailable'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Recommended Visit Duration</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.recommendedVisitDuration
                      ? subject.recommendedVisitDuration
                      : aiEditorial?.recommendedVisitDuration
                        ? `${aiEditorial.recommendedVisitDuration} (Editorial)`
                        : 'Not Verified'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Best Season to Visit</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.bestSeason
                      ? subject.bestSeason
                      : aiEditorial?.bestSeason
                        ? `${aiEditorial.bestSeason} (Editorial)`
                        : 'Not Verified'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Best Time of Day</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.bestTimeOfDay
                      ? subject.bestTimeOfDay
                      : aiEditorial?.bestTimeOfDay
                        ? `${aiEditorial.bestTimeOfDay} (Editorial)`
                        : 'Not Verified'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Advance Booking Requirements</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.advanceBooking
                      ? subject.advanceBooking
                      : aiEditorial?.advanceBookingGuidance
                        ? `${aiEditorial.advanceBookingGuidance} (Editorial · Not Verified)`
                        : 'Not Verified'}
                  </span>
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Permit Requirements</span>
                  <span className="font-medium text-[var(--text-primary)] block">
                    {subject.permitRequirements
                      ? subject.permitRequirements
                      : aiEditorial?.permitGuidance
                        ? `${aiEditorial.permitGuidance} (Editorial · Not Verified)`
                        : 'Not Verified'}
                  </span>
                </div>

                <div className="sm:col-span-2 rounded-xl aevyra-glass-inner p-3.5 space-y-1">
                  <span className="text-[var(--text-muted)] block">Important Visitor Restrictions</span>
                  <span className="font-medium text-[var(--text-primary)] block leading-relaxed">
                    {subject.visitorRestrictions
                      ? subject.visitorRestrictions
                      : aiEditorial?.visitorRestrictions
                        ? `${aiEditorial.visitorRestrictions} (Editorial · Verify at entrance)`
                        : 'Not Verified'}
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          {/* ================= TRAVEL TAB ================= */}
          {activeTab === 'travel' && (
            <motion.div
              key="tab-travel"
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="space-y-4 text-xs"
            >
              {/* Starting Location Selector synced with Planner */}
              <form
                onSubmit={handleApplyStartLocation}
                className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-3.5 space-y-2"
              >
                <label
                  htmlFor="place-panel-origin-input"
                  className="font-semibold text-[var(--text-primary)] block"
                >
                  Starting From (Synced with Planner)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="place-panel-origin-input"
                    type="text"
                    value={startLocationDraft}
                    onChange={(e) => setStartLocationDraft(e.target.value)}
                    placeholder="Enter Indian starting city (e.g., Hyderabad, Bengaluru)"
                    className="flex-1 min-w-[180px] min-h-[44px] rounded-xl aevyra-glass-surface border border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  />
                  <button
                    type="submit"
                    className="aevyra-gold-btn min-h-[44px] px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    Update Origin
                  </button>
                </div>
              </form>

              {/* Verified Road Distance vs Straight-Line Estimate (Explicit Separation) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5">
                      <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Verified Road Distance</span>
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">Google Routes API</span>
                  </div>

                  {travelLoading ? (
                    <p className="text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                      <span>Calculating driving route...</span>
                    </p>
                  ) : travelSummary?.routeStatus === 'verified' && travelSummary.verifiedRoute ? (
                    <div className="space-y-0.5">
                      <p className="text-base font-semibold font-mono-tabular text-[var(--text-primary)]">
                        {travelSummary.verifiedRoute.distanceKm.toLocaleString('en-IN')} km ·{' '}
                        {travelSummary.verifiedRoute.durationText}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        By road from {travelSummary.startingLocationName}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--text-primary)]">Unavailable</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {travelSummary?.routeStatusMessage ||
                          'Verified driving route unavailable for this pair.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Straight-Line Estimate
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">Calculated</span>
                  </div>
                  {typeof travelSummary?.straightLineDistanceKm === 'number' ? (
                    <div className="space-y-0.5">
                      <p className="text-base font-semibold font-mono-tabular text-[var(--text-primary)]">
                        ~{travelSummary.straightLineDistanceKm.toFixed(1)} km
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Direct aerial distance (NOT road distance) from{' '}
                        {travelSummary.startingLocationName}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[var(--text-muted)]">Unavailable</p>
                  )}
                </div>
              </div>

              {/* Transport Modes & Cost Guidance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1.5">
                  <span className="font-semibold text-[var(--text-primary)] block">
                    Supported Transport Options
                  </span>
                  {travelSummary?.supportedTransportOptions &&
                  travelSummary.supportedTransportOptions.length > 0 ? (
                    <ul className="space-y-1 text-[var(--text-secondary)] list-disc list-inside">
                      {travelSummary.supportedTransportOptions.map((opt) => (
                        <li key={opt}>{opt}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--text-muted)]">Unavailable</p>
                  )}
                </div>

                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-1.5">
                  <span className="font-semibold text-[var(--text-primary)] block">
                    Estimated Travel Expenses
                  </span>
                  {travelSummary?.estimatedTravelExpensesInr ? (
                    <>
                      <p className="font-semibold font-mono-tabular text-[var(--text-primary)]">
                        {travelSummary.estimatedTravelExpensesInr}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {travelSummary.transportExpenseSource === 'curated_demo'
                          ? 'Curated demonstration daily rate · Not live fares'
                          : 'AI Editorial guidance · Not live fares'}
                      </p>
                    </>
                  ) : (
                    <p className="text-[var(--text-muted)]">
                      Unavailable — check live rail, flight, or cab operator fares.
                    </p>
                  )}
                </div>
              </div>

              {/* Nearby Summary Prompt + Directions CTA */}
              <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Nearby Attractions, Stays, Dining &amp; Transit
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Inspect surrounding places and transit stations around {subject.name}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('nearby')}
                    className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-gold text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>Open Nearby Tab</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="aevyra-gold-btn min-h-[44px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Turn-by-Turn Directions</span>
                  </a>
                </div>
              </div>
            </motion.div>
          )}

          {/* ================= NEARBY TAB ================= */}
          {activeTab === 'nearby' && (
            <motion.div
              key="tab-nearby"
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="space-y-4"
            >
              {nearbyBuckets.status === 'loading' && (
                <div className="flex items-center gap-2 py-4 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
                  <span>
                    Searching nearby attractions, restaurants, hotels, and transit stations around{' '}
                    {subject.name}...
                  </span>
                </div>
              )}

              {nearbyBuckets.error && (
                <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                  <AlertTriangle className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
                  <span>{nearbyBuckets.error}</span>
                </div>
              )}

              {nearbyBuckets.status !== 'loading' && (
                <div className="space-y-5">
                  {renderNearbyBucketList(
                    'Nearby Attractions',
                    <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />,
                    nearbyBuckets.attractions,
                    'No nearby attractions returned for this area.',
                  )}
                  {renderNearbyBucketList(
                    'Nearby Restaurants',
                    <Utensils className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />,
                    nearbyBuckets.restaurants,
                    'Unavailable — no verified nearby restaurants returned right now.',
                  )}
                  {renderNearbyBucketList(
                    'Nearby Hotels & Stays',
                    <Hotel className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />,
                    nearbyBuckets.hotels,
                    'Unavailable — no verified nearby hotels returned right now.',
                  )}
                  {renderNearbyBucketList(
                    'Nearby Public Transport Stations',
                    <Bus className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />,
                    nearbyBuckets.transit,
                    'Unavailable — no nearby rail, metro, or bus hubs returned right now.',
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* ================= REVIEWS & PHOTOS TAB ================= */}
          {activeTab === 'reviews' && (
            <motion.div
              key="tab-reviews"
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="space-y-5 text-xs"
            >
              {/* Rating Summary */}
              <div className="rounded-xl aevyra-glass-inner p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[var(--text-muted)] block">
                    Verified Provider Rating
                  </span>
                  {typeof subject.rating === 'number' ? (
                    <p className="text-xl font-semibold font-mono-tabular text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <Star className="w-5 h-5 text-[var(--accent-text)] fill-current" />
                      <span>{subject.rating.toFixed(1)}</span>
                      {typeof subject.userRatingCount === 'number' && (
                        <span className="text-xs font-normal text-[var(--text-secondary)]">
                          from {subject.userRatingCount.toLocaleString('en-IN')} reviews
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="font-semibold text-[var(--text-muted)]">
                      Unavailable for this listing
                    </p>
                  )}
                </div>
                {safeExternalHttpUrl(externalMapUrl) && (
                  <a
                    href={safeExternalHttpUrl(externalMapUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-gold text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>View on {externalMapLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Photo Gallery Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Photo Gallery ({visiblePhotos.length})
                  </span>
                  {visiblePhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(0)}
                      className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" aria-hidden="true" />
                      <span>Expand Gallery</span>
                    </button>
                  )}
                </div>

                {visiblePhotos.length === 0 ? (
                  <p className="text-[var(--text-muted)] rounded-xl aevyra-glass-light p-3.5">
                    No provider photos available for this location.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {visiblePhotos.map((photo, idx) => (
                      <button
                        key={photo.uri}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className="group relative h-28 sm:h-32 rounded-xl overflow-hidden border border-[var(--glass-gold-border)] aevyra-glass-light cursor-pointer text-left"
                      >
                        <img
                          src={photo.uri}
                          alt={`${subject.name} view ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setHiddenPhotoUris((prev) => ({...prev, [photo.uri]: true}))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {photo.attribution && (
                          <span className="absolute inset-x-0 bottom-0 px-2 py-1 text-[10px] text-white bg-black/60 backdrop-blur-sm truncate">
                            {photo.attribution}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Permitted Review Excerpts */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--glass-border)]">
                <span className="font-semibold text-[var(--text-primary)] block">
                  Visitor Review Excerpts
                </span>
                {subject.reviews && subject.reviews.length > 0 ? (
                  <div className="space-y-2.5">
                    {subject.reviews.map((rev, idx) => (
                      <article
                        key={`${rev.authorName}-${idx}`}
                        className="rounded-xl aevyra-glass-light p-3.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {rev.authorName}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] font-mono-tabular inline-flex items-center gap-1.5">
                            {typeof rev.rating === 'number' && (
                              <span className="text-[var(--accent-text)] font-semibold">
                                ★ {rev.rating.toFixed(1)}
                              </span>
                            )}
                            {rev.relativeTime && <span>· {rev.relativeTime}</span>}
                          </span>
                        </div>
                        <p className="text-[var(--text-secondary)] leading-relaxed">{rev.text}</p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-[var(--text-muted)] rounded-xl aevyra-glass-light p-3.5">
                    No verified visitor reviews available from provider for this listing.
                  </p>
                )}

                <p className="text-[11px] text-[var(--text-muted)] pt-1">
                  Attribution: Location data, photos, and visitor reviews sourced from Google Maps
                  Platform when available.
                </p>
              </div>
            </motion.div>
          )}

          {/* Plan Trip Link Footer */}
          <div className="pt-3 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              {hydratingPlace ? 'Syncing latest live details...' : subject.originLabel}
            </span>
            <Link
              to={`/plan?dest=${encodeURIComponent(subject.name)}`}
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1"
            >
              <span>Build Full Trip Around {subject.name}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Add to Itinerary CTA (Compact <=15% Mobile Viewport Cap) */}
      {mode === 'sheet' && (
        <div className="lg:hidden sticky bottom-0 z-20 aevyra-glass-strong border-t border-[var(--glass-border)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {subject.name}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {typeof travelSummary?.verifiedRoute?.distanceKm === 'number'
                ? `${travelSummary.verifiedRoute.distanceKm} km by road`
                : subject.city || subject.state || subject.category}
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleItinerary}
            className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              inItinerary ? 'aevyra-glass-gold text-[var(--text-primary)]' : 'aevyra-gold-btn'
            }`}
          >
            {inItinerary ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>In Itinerary</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Itinerary</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Expandable Photo Gallery Lightbox */}
      <AnimatePresence>
        {lightboxIndex !== null && visiblePhotos[lightboxIndex] && (
          <motion.div
            initial={prefs.reducedMotion ? {opacity: 1} : {opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
            role="dialog"
            aria-modal="true"
            aria-label={`${subject.name} photo gallery`}
            className="fixed inset-0 z-[120] bg-slate-950/92 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <div className="w-full max-w-4xl flex items-center justify-between gap-3 pb-3 text-white">
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold truncate">{subject.name}</p>
                <p className="text-xs text-white/75 font-mono-tabular">
                  Photo {lightboxIndex + 1} of {visiblePhotos.length}
                  {visiblePhotos[lightboxIndex].attribution
                    ? ` · Photo: ${visiblePhotos[lightboxIndex].attribution}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close photo gallery"
                className="min-w-[42px] min-h-[42px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full max-w-4xl max-h-[75vh] flex items-center justify-center">
              {visiblePhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((i) =>
                      i === null ? 0 : (i - 1 + visiblePhotos.length) % visiblePhotos.length,
                    )
                  }
                  aria-label="Previous photo"
                  className="absolute left-2 z-10 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={visiblePhotos[lightboxIndex].uri}
                alt={`${subject.name} full photo ${lightboxIndex + 1}`}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] max-w-full rounded-2xl object-contain shadow-2xl"
              />

              {visiblePhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((i) => (i === null ? 0 : (i + 1) % visiblePhotos.length))
                  }
                  aria-label="Next photo"
                  className="absolute right-2 z-10 min-w-[44px] min-h-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

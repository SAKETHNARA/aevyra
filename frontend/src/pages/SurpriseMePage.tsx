import {calendarDate} from '../services/itinerary/departureReview';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowLeft, Compass, Shuffle, SlidersHorizontal, Sparkles} from 'lucide-react';
import {CinematicBackground, GlassPanel} from '../components/glass';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {SurprisePreferencesForm} from '../components/surprise/SurprisePreferencesForm';
import {SurpriseRevealStage} from '../components/surprise/SurpriseRevealStage';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {
  buildSurpriseDraftItinerary,
  defaultSurpriseProvider,
  getEffectiveTripDays,
  localWalkingDraft,
} from '../services/surprise/surpriseRecommendationEngine';
import {
  addDaysToIso,
  diffDaysInclusive,
  validateIndiaLocationInput,
} from '../services/itinerary/schedulingAssistant';
import {placeFromCuratedDestination} from '../services/maps/placeDetailsService';
import {useSavedDestinations} from '../store/savedStore';
import {useItineraryStops} from '../store/itineraryStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {ParallaxHeroLayer, useMotionTier} from '../motion';
import type {
  SurpriseConstraintFailure,
  SurprisePreferences,
  SurpriseRecommendationItem,
  SurpriseRecommendationResult,
} from '../types';

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export function SurpriseMePage() {
  const navigate = useNavigate();
  const {isReduced, transition} = useMotionTier();
  const {
    visitedIds,
    preferredStartLocation,
    setPreferredStartLocation,
    isSaved,
    toggleSaved,
  } = useSavedDestinations();
  const {createTripFromDraft} = useItineraryStops();
  const {openPlaceInfo} = usePlaceInfo();

  const todayIso = useMemo(() => getTodayIso(), []);
  const revealTopRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, []);

  const heroDest = SAMPLE_DESTINATIONS[0];
  const loadingDest = SAMPLE_DESTINATIONS[2] ?? SAMPLE_DESTINATIONS[0];

  const [preferences, setPreferences] = useState<SurprisePreferences>(() => ({
    startingLocation: preferredStartLocation || 'Hyderabad',
    dateMode: 'days',
    startDate: addDaysToIso(todayIso, 7),
    endDate: addDaysToIso(todayIso, 10),
    numDays: 4,
    totalBudgetInr: 25000,
    travellers: 2,
    travellerType: 'Couple',
    transport: 'Train',
    maxDistanceKm: null,
    pace: 'Balanced',
    moods: ['Nature', 'Peaceful'],
    interests: ['Mountains & Passes', 'Local Culinary'],
    foodPreference: 'Local Regional & Vegetarian',
    excludeVisited: false,
    excludedDestinationIds: [],
  }));

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<SurpriseRecommendationResult | null>(null);
  const [shownDestinationIds, setShownDestinationIds] = useState<string[]>([]);
  const [revealNonce, setRevealNonce] = useState(0);
  const [showPreferencesEditor, setShowPreferencesEditor] = useState(true);

  const handlePreferencesChange = useCallback((patch: Partial<SurprisePreferences>) => {
    setResult(null);
    setPreferences((prev) => ({...prev, ...patch}));
    setValidationError(null);
  }, []);

  const validatePreferences = useCallback((p: SurprisePreferences): string | null => {
    if (!p.startingLocation.trim()) return 'Enter a starting location for local options and distance checks.';
    if (p.startingLocation.trim()) {
      const indiaCheck = validateIndiaLocationInput(p.startingLocation);
      if (!indiaCheck.valid) {
        return indiaCheck.reason || 'Aevyra currently plans India-only journeys. Enter an Indian starting city.';
      }
    }
    if (!Number.isSafeInteger(p.totalBudgetInr) || p.totalBudgetInr < 0 || !Number.isSafeInteger(p.returnTravelInr ?? 0) || (p.returnTravelInr ?? 0) < 0) {
      return 'Enter non-negative group amounts in whole rupees.';
    }
    if (!Number.isInteger(p.travellers) || p.travellers < 1 || p.travellers > 30) {
      return 'Number of travellers must be between 1 and 30.';
    }
    if (p.dateMode === 'dates') {
      if (!calendarDate(p.startDate) || !calendarDate(p.endDate)) {
        return 'Please select both a start date and an end date, or switch to Days mode.';
      }
      if (p.startDate < getTodayIso()) {
        return 'Start date cannot be in the past. Pick today or an upcoming travel date.';
      }
      if (p.endDate < p.startDate) {
        return 'End date cannot be earlier than the start date.';
      }
      if (diffDaysInclusive(p.startDate, p.endDate) > 21) {
        return 'Surprise Me itineraries support trips up to 21 days.';
      }
    } else if (!Number.isInteger(p.numDays) || p.numDays < 1 || p.numDays > 21) {
      return 'Trip duration must be between 1 and 21 days.';
    }
    return null;
  }, []);

  const runRecommendation = useCallback(
    async (nextPrefs: SurprisePreferences, avoidIds: string[]) => {
      const error = validatePreferences(nextPrefs);
      if (error) {
        setValidationError(error);
        return;
      }

      setValidationError(null);
      setIsGenerating(true);

      try {
        if (nextPrefs.startingLocation.trim()) {
          setPreferredStartLocation(nextPrefs.startingLocation.trim());
        }

        const nextResult = await defaultSurpriseProvider.generateRecommendation(nextPrefs, {
          avoidDestinationIds: avoidIds,
          visitedIds,
        });

        if (!mountedRef.current) return;

        if (!nextResult || (nextResult.status !== 'matched' && nextResult.status !== 'no_match')) {
          setValidationError(
            'Received an unexpected recommendation response. Please try generating again.',
          );
          return;
        }

        setResult(nextResult);
        setRevealNonce((n) => n + 1);
        setShowPreferencesEditor(false);


        if (nextResult.status === 'matched' && nextResult.primary) {
          const primaryId = nextResult.primary.destination.id;
          setShownDestinationIds((prev) => {
            if (nextResult.exhaustedPool) {
              return [primaryId];
            }
            const base = avoidIds.length === 0 ? [] : prev;
            return base.includes(primaryId) ? base : [...base, primaryId];
          });
        } else {
          setShownDestinationIds([]);
        }

        if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = window.requestAnimationFrame(() => {
          scrollRafRef.current = null;
          revealTopRef.current?.scrollIntoView({
            behavior: isReduced ? 'auto' : 'smooth',
            block: 'start',
          });
        });
      } catch (err) {
        if (mountedRef.current) {
          setValidationError(
            err instanceof Error && err.message
              ? `Could not generate a recommendation: ${err.message}`
              : 'Could not generate a recommendation right now. Please try again.',
          );
        }
      } finally {
        if (mountedRef.current) {
          setIsGenerating(false);
        }
      }
    },
    [isReduced, setPreferredStartLocation, validatePreferences, visitedIds],
  );

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      void runRecommendation(preferences, []);
    },
    [preferences, runRecommendation],
  );

  const handleSurpriseAgain = useCallback(() => {
    const currentId = result?.primary?.destination.id;
    const nextAvoid =
      currentId && !shownDestinationIds.includes(currentId)
        ? [...shownDestinationIds, currentId]
        : shownDestinationIds;
    void runRecommendation(preferences, nextAvoid);
  }, [preferences, result, runRecommendation, shownDestinationIds]);

  const handleChooseAlternative = useCallback(
    (altItem: SurpriseRecommendationItem) => {
      setResult((prev) => {
        if (!prev || !prev.primary) return prev;
        const oldPrimary = prev.primary;
        const remainingAlts = prev.alternatives.filter(
          (a) => a.destination.id !== altItem.destination.id,
        );
        return {
          ...prev,
          primary: altItem,
          alternatives: [oldPrimary, ...remainingAlts].slice(0, 3),
          exhaustedPool: false,
        };
      });
      setShownDestinationIds((prev) =>
        prev.includes(altItem.destination.id) ? prev : [...prev, altItem.destination.id],
      );
      setRevealNonce((n) => n + 1);
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        revealTopRef.current?.scrollIntoView({
          behavior: isReduced ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    },
    [isReduced],
  );

  const handleQuickRelaxConstraint = useCallback(
    (constraint: SurpriseConstraintFailure['constraint']) => {
      let updated: SurprisePreferences = {...preferences};
      if (constraint === 'budget') {
        setShowPreferencesEditor(true);
        return;
      } else if (constraint === 'duration') {
        updated = {
          ...updated,
          dateMode: 'days',
          numDays: Math.max(4, updated.numDays),
        };
      } else if (constraint === 'distance') {
        updated = {
          ...updated,
          maxDistanceKm: null,
        };
      } else if (constraint === 'excluded') {
        updated = {
          ...updated,
          excludeVisited: false,
          excludedDestinationIds: [],
        };
      } else {
        setShowPreferencesEditor(true);
        return;
      }

      setPreferences(updated);
      setShownDestinationIds([]);
      void runRecommendation(updated, []);
    },
    [preferences, runRecommendation],
  );

  const handleViewDetails = useCallback(
    (item: SurpriseRecommendationItem) => {
      openPlaceInfo(placeFromCuratedDestination(item.destination));
    },
    [openPlaceInfo],
  );

  const handleToggleSave = useCallback(
    (item: SurpriseRecommendationItem) => {
      const d = item.destination;
      toggleSaved(d.id, {
        id: d.id,
        name: d.name,
        location: d.state,
        category: d.category,
        lat: d.coordinates.lat,
        lng: d.coordinates.lng,
      });
    },
    [toggleSaved],
  );

  const handleGenerateItinerary = useCallback(
    (item: SurpriseRecommendationItem) => {
      if (preferences.startingLocation.trim()) {
        setPreferredStartLocation(preferences.startingLocation.trim());
      }
      if (item.destination.id.startsWith('local-origin:')) {
        const start =
          preferences.dateMode === 'dates' ? preferences.startDate : addDaysToIso(getTodayIso(), 1);
        const count = (item.adjustedDays === 2 ? 2 : 1) as 1 | 2;
        const created = createTripFromDraft(localWalkingDraft(preferences, start, count));
        navigate(`/plan?trip=${encodeURIComponent(created.id)}`);
        return;
      }
      const draft = buildSurpriseDraftItinerary(item, preferences);
      const created = createTripFromDraft(draft);
      navigate(`/plan?trip=${encodeURIComponent(created.id)}`);
    },
    [createTripFromDraft, navigate, preferences, setPreferredStartLocation],
  );

  const effectiveDays = getEffectiveTripDays(preferences);

  return (
    <CinematicBackground variant="explore">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6 min-w-0">
        {/* Cinematic Photographic Introduction Hero */}
        <section aria-labelledby="surprise-me-heading" className="relative rounded-[var(--radius-xl)] overflow-hidden border border-[var(--glass-gold-border)] aevyra-card-glow min-h-[240px] sm:min-h-[280px] flex flex-col justify-end">
          <ParallaxHeroLayer maxShiftPx={18} className="absolute inset-0 pointer-events-none">
            <DestinationMedia
              imageUrl={heroDest?.imageUrl}
              illustrationVariant={heroDest?.illustrationVariant ?? 'rishikesh'}
              alt="Scenic Indian landscape backdrop for Surprise Me discovery"
              className="w-full h-full object-cover"
            />
          </ParallaxHeroLayer>
          <div
            className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/30"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-transparent to-slate-950/25"
            aria-hidden="true"
          />
          <div
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--accent-text)] flex items-center gap-2">
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Surprise Me · Destination-Free Discovery</span>
              </p>
              <h1 id="surprise-me-heading" className="font-display text-3xl sm:text-4xl lg:text-[46px] font-semibold tracking-tight text-white leading-[1.06] [text-wrap:balance]">
                Let the unexpected become unforgettable.
              </h1>
              <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-xl">
                Discover a journey you never knew you needed. Share your budget, trip rhythm, and
                atmosphere — Aevyra matches you with a curated Indian escape and builds an editable
                itinerary.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/explore"
                className="min-h-[44px] px-4 py-2 rounded-full bg-slate-950/50 backdrop-blur-md border border-white/25 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Browse Explore</span>
              </Link>
              <Link
                to="/plan"
                className="min-h-[44px] px-4 py-2 rounded-full bg-slate-950/50 backdrop-blur-md border border-white/25 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Plan Trip</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Cinematic Glass Loading Stage */}
        <AnimatePresence mode="wait">
          {isGenerating && (
            <motion.section
              key="surprise-loading"
              initial={isReduced ? false : {opacity: 0, y: 12}}
              animate={{opacity: 1, y: 0}}
              exit={isReduced ? undefined : {opacity: 0, y: -8}}
              transition={transition('layout')}
              role="status"
              aria-live="polite"
              className="relative rounded-[var(--radius-xl)] overflow-hidden border border-[var(--glass-gold-border)] aevyra-card-glow min-h-[260px] flex items-center justify-center p-8 text-center"
            >
              <div className="absolute inset-0">
                <DestinationMedia
                  imageUrl={loadingDest?.imageUrl}
                  illustrationVariant={loadingDest?.illustrationVariant ?? 'coorg'}
                  alt="Evaluating matching destinations"
                  className="w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-md" />
              </div>

              <div className="relative z-10 max-w-md space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-slate-950/55 border border-[var(--accent-text)]/60 flex items-center justify-center text-[var(--accent-text)] shadow-[0_0_32px_var(--gold-glow)]">
                  <Compass
                    className={`w-7 h-7 ${isReduced ? '' : 'animate-spin'}`}
                    style={isReduced ? undefined : {animationDuration: '3.2s'}}
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-text)]">
                    Curating Your Escape
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                    Evaluating Indian Destinations...
                  </h2>
                  <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                    Checking your ₹{preferences.totalBudgetInr.toLocaleString('en-IN')} budget,{' '}
                    {effectiveDays}-day rhythm, {preferences.transport.toLowerCase()} corridor, and
                    selected travel moods against our catalog.
                  </p>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Active Preference Summary Strip when viewing revealed recommendation */}
        {!isGenerating && result && !showPreferencesEditor && (
          <div ref={revealTopRef} className="scroll-mt-24">
            {result.status === 'no_match' && preferences.startingLocation.trim() && (
              <GlassPanel variant="surface" className="p-5 mb-4 space-y-3">
                <h2 className="font-display text-xl">Explore near {preferences.startingLocation}</h2>
                <p className="text-sm">Walk a familiar public route, take a photo break and bring lunch. Choose a free-entry stop after checking access and hours. Return home every day. No fares or tickets assumed. City pins are approximate. Add stops manually for unlisted towns.</p>
                <div className="flex flex-wrap gap-2">
                  {([1, 2] as const).map(count => count <= effectiveDays && (
                    <button key={count} className="aevyra-gold-btn rounded-full min-h-11 px-4" type="button" onClick={() => {
                      const start = preferences.dateMode === 'dates' ? preferences.startDate : addDaysToIso(getTodayIso(), 1);
                      const trip = createTripFromDraft(localWalkingDraft(preferences, start, count));
                      navigate('/plan?trip=' + encodeURIComponent(trip.id));
                    }}>Create {count}-day walking draft</button>
                  ))}
                </div>
              </GlassPanel>
            )}
            <GlassPanel
              variant="surface"
              goldBorder
              className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  From {preferences.startingLocation || 'India'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {effectiveDays} {effectiveDays === 1 ? 'day' : 'days'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                  ₹{preferences.totalBudgetInr.toLocaleString('en-IN')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {preferences.travellerType} ({preferences.travellers})
                </span>
                <span aria-hidden="true">·</span>
                <span>{preferences.transport}</span>
                <span aria-hidden="true">·</span>
                <span>{preferences.pace}</span>
                {preferences.moods.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{preferences.moods.slice(0, 3).join(', ')}</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPreferencesEditor(true)}
                 className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <SlidersHorizontal
                  className="w-3.5 h-3.5 text-[var(--accent-text)]"
                  aria-hidden="true"
                />
                <span>Modify Preferences</span>
              </button>
            </GlassPanel>
          </div>
        )}

        {/* Preferences Form */}
        {!isGenerating && showPreferencesEditor && (
          <div className="space-y-4">
            {result && (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowPreferencesEditor(false)}
                   className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowLeft
                    className="w-3.5 h-3.5 text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                  <span>Back to Current Match</span>
                </button>
              </div>
            )}

            <SurprisePreferencesForm
              preferences={preferences}
              visitedIds={visitedIds}
              todayIso={todayIso}
              validationError={validationError}
              isGenerating={isGenerating}
              onChange={handlePreferencesChange}
              onSubmit={handleSubmit}
            />
          </div>
        )}

        {/* Reveal Stage */}
        {!isGenerating && result && !showPreferencesEditor && (
          <SurpriseRevealStage
            result={result}
            revealNonce={revealNonce}
            isDestinationSaved={isSaved}
            onGenerateItinerary={handleGenerateItinerary}
            onChooseAlternative={handleChooseAlternative}
            onSurpriseAgain={handleSurpriseAgain}
            onModifyPreferences={() => setShowPreferencesEditor(true)}
            onViewDetails={handleViewDetails}
            onToggleSave={handleToggleSave}
            onQuickRelaxConstraint={handleQuickRelaxConstraint}
          />
        )}
      </div>
    </CinematicBackground>
  );
}

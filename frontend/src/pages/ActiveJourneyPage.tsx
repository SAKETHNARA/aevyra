import {departureReview} from '../services/itinerary/departureReview';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  Info,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Wallet,
  XCircle,
} from 'lucide-react';
import {CinematicBackground, GlassBadge, GlassPanel} from '../components/glass';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {
  AttractionPickerModal,
  ConfirmActionModal,
} from '../components/itinerary/ItineraryBuilderModals';
import {ItineraryPlannerMap} from '../components/itinerary/ItineraryPlannerMap';
import {JourneyCompletionSummary} from '../components/journey/JourneyCompletionSummary';
import {JourneyLocationPrivacyPanel} from '../components/journey/JourneyLocationPrivacyPanel';
import {JourneyNextDestinationCard} from '../components/journey/JourneyNextDestinationCard';
import {JourneyQuickActionsPanel} from '../components/journey/JourneyQuickActionsPanel';
import {JourneyRemindersPanel} from '../components/journey/JourneyRemindersPanel';
import {JourneyReplanModal} from '../components/journey/JourneyReplanModal';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {
  buildDelayReplanProposal,
  buildGoogleMapsNavigationUrl,
  buildJourneyCompletionReport,
  buildSkipReplanProposal,
  computeJourneyDashboardMetrics,
  evaluateActiveReminders,
  evaluateArrivalProximity,
  getActivityStatus,
  verifyLiveRouteToActivity,
  type VerifiedLegResult,
} from '../services/journey/journeyEngine';
import {computeDepartureTime} from '../services/itinerary/schedulingAssistant';
import {
  placeFromItineraryActivity,
  type RoutesLibLike,
} from '../services/maps/placeDetailsService';
import type {PlacesLibMinimal} from '../services/maps/nearbyAttractions';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {useMotionTier} from '../motion';
import type {
  ItineraryActivity,
  JourneyReplanProposal,
  NearbyAttraction,
} from '../types';

export function ActiveJourneyPage() {
  const {tripId: routeTripId} = useParams<{tripId?: string}>();
  const navigate = useNavigate();

  const {
    trips,
    activeTrip,
    setActiveTripId,
    applyOptimizedDay,
    replaceActivity,
    insertActivityAt,
  } = useItineraryStops();

  const {
    activeJourneySession,
    getSessionForTrip,
    startJourney,
    pauseJourney,
    resumeJourney,
    completeJourney,
    cancelJourney,
    setJourneyDay,
    markActivityStatus,
    recordActivityDelay,
    gpsStatus,
    gpsErrorMessage,
    enableGpsTracking,
    stopLocationTracking,
    setManualLocation,
    getEffectiveLocation,
    notificationPermission,
    requestBrowserNotificationPermission,
    updateReminderSettings,
    dismissReminder,
    addExpense,
    getExpensesForTrip,
    addMemory,
    getMemoriesForTrip,
  } = useJourney();

  const {openPlaceInfo} = usePlaceInfo();
  const {isReduced, transition} = useMotionTier();

  const resolvedTrip = useMemo(() => {
    if (routeTripId) {
      const exact = trips.find((t) => t.id === routeTripId);
      return exact ?? null;
    }
    if (activeJourneySession) {
      const activeMatch = trips.find((t) => t.id === activeJourneySession.tripId);
      if (activeMatch) return activeMatch;
    }
    return activeTrip ?? trips[0] ?? null;
  }, [routeTripId, trips, activeJourneySession, activeTrip]);

  const session = resolvedTrip ? getSessionForTrip(resolvedTrip.id) : null;
  const journeyState = session?.state ?? 'upcoming';

  // Live 30-second local clock for active dashboard & foreground reminder evaluation
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Live map libraries (on-demand verification & nearby attraction picker)
  const [showMapPanel, setShowMapPanel] = useState(false);
  const [routesLib, setRoutesLib] = useState<RoutesLibLike | null>(null);
  const [placesLib, setPlacesLib] = useState<PlacesLibMinimal | null>(null);
  const [verifiedLiveLeg, setVerifiedLiveLeg] = useState<VerifiedLegResult | null>(null);
  const [verifyingLeg, setVerifyingLeg] = useState(false);
  const [verifyLegMessage, setVerifyLegMessage] = useState<string | null>(null);
  const verifyLegSeqRef = useRef(0);

  // Interactive modals & feedback
  const [replanProposal, setReplanProposal] = useState<JourneyReplanProposal | null>(null);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: 'insert' | 'replace';
    targetActivity?: ItineraryActivity;
  } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!actionBanner) return;
    const t = window.setTimeout(() => setActionBanner(null), 6500);
    return () => window.clearTimeout(t);
  }, [actionBanner]);

  const tripExpenses = useMemo(
    () => (resolvedTrip ? getExpensesForTrip(resolvedTrip.id) : []),
    [resolvedTrip, getExpensesForTrip],
  );
  const tripMemories = useMemo(
    () => (resolvedTrip ? getMemoriesForTrip(resolvedTrip.id, resolvedTrip.title) : []),
    [resolvedTrip, getMemoriesForTrip],
  );

  const effectiveLocation = resolvedTrip ? getEffectiveLocation(resolvedTrip.id) : null;

  const metrics = useMemo(() => {
    if (!resolvedTrip || !session) return null;
    return computeJourneyDashboardMetrics(resolvedTrip, session, tripExpenses, tripMemories, now);
  }, [resolvedTrip, session, tripExpenses, tripMemories, now]);

  const activeReminders = useMemo(() => {
    if (!resolvedTrip || !session) return [];
    return evaluateActiveReminders(resolvedTrip, session, now);
  }, [resolvedTrip, session, now]);

  // Foreground browser notification dispatch (only if permission === 'granted', deduplicated)
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (
      journeyState !== 'active' ||
      notificationPermission !== 'granted' ||
      typeof window === 'undefined' ||
      !('Notification' in window)
    ) {
      return;
    }
    for (const rem of activeReminders) {
      if (notifiedKeysRef.current.has(rem.key)) continue;
      notifiedKeysRef.current.add(rem.key);
      try {
        new window.Notification(`Aevyra · ${rem.title}`, {
          body: rem.message,
          tag: rem.key,
        });
      } catch {
        // Ignore blocked browser notification calls
      }
    }
  }, [activeReminders, journeyState, notificationPermission]);

  const focusStop = metrics?.currentActivity ?? metrics?.nextDestination ?? null;
  const focusRoleLabel: 'Current Stop' | 'Next Destination' = metrics?.currentActivity
    ? 'Current Stop'
    : 'Next Destination';

  const proximity = useMemo(
    () => evaluateArrivalProximity(effectiveLocation, focusStop),
    [effectiveLocation, focusStop],
  );

  // Reset verified single-leg result when focus stop or origin changes
  useEffect(() => {
    setVerifiedLiveLeg(null);
    setVerifyLegMessage(null);
  }, [focusStop?.id, effectiveLocation?.lat, effectiveLocation?.lng]);

  const completionReport = useMemo(() => {
    if (!resolvedTrip || !session || journeyState !== 'completed') return null;
    return buildJourneyCompletionReport(resolvedTrip, session, tripExpenses, tripMemories);
  }, [resolvedTrip, session, journeyState, tripExpenses, tripMemories]);

  if (!resolvedTrip) {
    return (
      <CinematicBackground variant="trips">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-20">
          <GlassPanel variant="surface" goldBorder className="p-8 text-center space-y-4">
            <h1 className="font-display text-3xl font-semibold text-[var(--text-primary)]">
              No Saved Trip Available
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Create or save an India itinerary first to launch Active Journey Mode.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/plan"
                className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
              >
                Plan a Trip
              </Link>
              <Link
                to="/trips"
                className="min-h-[44px] px-5 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                My Trips
              </Link>
            </div>
          </GlassPanel>
        </div>
      </CinematicBackground>
    );
  }

  const currentDay =
    metrics?.currentDay ??
    resolvedTrip.days.find((d) => d.dayNumber === (session?.currentDayNumber ?? 1)) ??
    resolvedTrip.days[0];

  const resolveDayForActivity = (activityId: string) =>
    resolvedTrip.days.find((d) => d.activities.some((a) => a.id === activityId)) ?? currentDay;

  const focusStopDay = focusStop ? resolveDayForActivity(focusStop.id) : currentDay;

  const handleStartNow = () => {
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Kolkata'}).format(new Date());
    const review = departureReview(resolvedTrip, today);
    setConfirmModal({
      title: 'Before you start',
      message: review.join(' '),
      confirmLabel: 'Start journey',
      onConfirm: () => {
        setConfirmModal(null);
        setActiveTripId(resolvedTrip.id);
        startJourney(resolvedTrip.id, 1);
        setActionBanner(`Active Journey Mode started for "${resolvedTrip.title}".`);
      },
    });
  };

  const handleVerifyLiveRoute = async () => {
    if (!effectiveLocation || !focusStop) return;
    const reqSeq = ++verifyLegSeqRef.current;
    setVerifyingLeg(true);
    setVerifyLegMessage(null);
    try {
      const out = await verifyLiveRouteToActivity(
        routesLib,
        {lat: effectiveLocation.lat, lng: effectiveLocation.lng},
        focusStop.coordinates,
      );
      if (verifyLegSeqRef.current !== reqSeq) return;
      setVerifiedLiveLeg(out.result);
      setVerifyLegMessage(out.message);
    } catch {
      if (verifyLegSeqRef.current !== reqSeq) return;
      setVerifiedLiveLeg(null);
      setVerifyLegMessage('Unable to verify road route right now. Try again shortly.');
    } finally {
      if (verifyLegSeqRef.current === reqSeq) {
        setVerifyingLeg(false);
      }
    }
  };

  const handleDelayStop = (activity: ItineraryActivity, minutes: number) => {
    const ownerDay = resolveDayForActivity(activity.id);
    if (!session || !ownerDay) return;
    recordActivityDelay(resolvedTrip.id, activity.id, minutes);
    const proposal = buildDelayReplanProposal(
      ownerDay,
      activity.id,
      minutes,
      session.activityStates,
      resolvedTrip.dailyEndTime,
    );
    if (proposal && proposal.changes.length > 0) {
      setReplanProposal(proposal);
    } else {
      setActionBanner(`Recorded +${minutes} min delay on "${activity.title}".`);
    }
  };

  const handleSkipStop = (activity: ItineraryActivity) => {
    const ownerDay = resolveDayForActivity(activity.id);
    if (!session || !ownerDay) return;
    markActivityStatus(resolvedTrip.id, ownerDay.dayNumber, activity.id, 'skipped');
    const updatedStates = {
      ...session.activityStates,
      [activity.id]: {
        ...(session.activityStates[activity.id] ?? {activityId: activity.id}),
        status: 'skipped' as const,
      },
    };
    const proposal = buildSkipReplanProposal(ownerDay, activity.id, updatedStates);
    if (proposal && proposal.changes.length > 0) {
      setReplanProposal(proposal);
    } else {
      setActionBanner(`Skipped "${activity.title}".`);
    }
  };

  const handleApproveReplan = (proposal: JourneyReplanProposal) => {
    applyOptimizedDay(resolvedTrip.id, proposal.dayNumber, proposal.proposedActivities);
    setReplanProposal(null);
    setActionBanner(
      `Applied approved schedule update to Day ${proposal.dayNumber} (${proposal.changes.length} stops adjusted).`,
    );
  };

  const handleSelectAttractionFromPicker = (attraction: NearbyAttraction) => {
    if (!currentDay || !pickerState) return;
    if (pickerState.mode === 'replace' && pickerState.targetActivity) {
      const target = pickerState.targetActivity;
      const targetDay = resolveDayForActivity(target.id) ?? currentDay;
      replaceActivity(resolvedTrip.id, targetDay.dayNumber, target.id, {
        title: attraction.name,
        location: attraction.formattedAddress || targetDay.destinationName,
        arrivalTime: target.arrivalTime,
        departureTime: computeDepartureTime(target.arrivalTime, target.durationMinutes || 60),
        durationMinutes: target.durationMinutes || 60,
        estimatedExpenseInr: target.estimatedExpenseInr || 350,
        category: attraction.categoryLabel,
        notes: `Replaced "${target.title}" during Active Journey Mode.`,
        coordinates: {lat: attraction.lat, lng: attraction.lng},
        placeId: attraction.id,
        googleMapsUrl: attraction.googleMapsUrl,
        openingHours: attraction.openingHours,
        openNow: attraction.openNow,
        mandatory: target.mandatory,
        priority: target.priority,
        transportMode: target.transportMode,
        activityKind: 'attraction',
        travelDataSource: 'unavailable',
      });
      setActionBanner(`Replaced "${target.title}" with "${attraction.name}".`);
    } else {
      const normalizedName = attraction.name.trim().toLowerCase();
      const duplicate = currentDay.activities.some(
        (a) =>
          (attraction.id && a.placeId === attraction.id) ||
          a.title.trim().toLowerCase() === normalizedName,
      );
      if (duplicate) {
        setActionBanner(`"${attraction.name}" is already scheduled on Day ${currentDay.dayNumber}.`);
        setPickerState(null);
        return;
      }
      const lastAct = currentDay.activities[currentDay.activities.length - 1];
      const defaultStart = lastAct ? lastAct.departureTime : resolvedTrip.dailyStartTime || '10:00';
      const duration = 75;
      insertActivityAt(resolvedTrip.id, currentDay.dayNumber, {
        title: attraction.name,
        location: attraction.formattedAddress || currentDay.destinationName,
        arrivalTime: defaultStart,
        departureTime: computeDepartureTime(defaultStart, duration),
        durationMinutes: duration,
        estimatedExpenseInr: 350,
        category: attraction.categoryLabel,
        notes: 'Added during Active Journey Mode.',
        coordinates: {lat: attraction.lat, lng: attraction.lng},
        placeId: attraction.id,
        googleMapsUrl: attraction.googleMapsUrl,
        openingHours: attraction.openingHours,
        openNow: attraction.openNow,
        mandatory: false,
        priority: 'normal',
        activityKind: 'attraction',
        travelDataSource: 'unavailable',
      });
      setActionBanner(`Added "${attraction.name}" to Day ${currentDay.dayNumber}.`);
    }
    setPickerState(null);
  };

  const localDateLabel = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const localTimeLabel = now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});

  return (
    <CinematicBackground variant="trips">
      <div
        className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 ${
          journeyState === 'active' && focusStop ? 'pb-40 md:pb-24' : 'pb-24 md:pb-12'
        } lg:pb-12 space-y-6`}
      >
        {/* Top Companion Header & Lifecycle Controls */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <Link
                to="/trips"
                className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>My Trips</span>
              </Link>
              <span aria-hidden="true">·</span>
              <span className="capitalize font-semibold text-[var(--text-primary)]">
                State: {journeyState}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {localDateLabel} · {localTimeLabel}
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[var(--text-primary)] break-words">
              {resolvedTrip.title}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {resolvedTrip.routeLabel}
              {currentDay ? ` · Day ${currentDay.dayNumber} of ${resolvedTrip.days.length}` : ''}
            </p>
          </div>

          {/* Journey State Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            {journeyState === 'upcoming' && (
              <button
                type="button"
                onClick={handleStartNow}
                className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Start Journey</span>
              </button>
            )}

            {journeyState === 'active' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    pauseJourney(resolvedTrip.id);
                    setActionBanner(
                      'Journey paused and foreground GPS tracking stopped automatically.',
                    );
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-medium border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Pause</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: 'Complete Active Journey?',
                      message:
                        'This will stop any active location tracking and generate your post-trip summary with actual expenses, schedule review, and captured memories.',
                      confirmLabel: 'Complete Journey',
                      onConfirm: () => {
                        completeJourney(resolvedTrip.id);
                        setConfirmModal(null);
                      },
                    })
                  }
                  className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Finish Journey</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: 'Cancel This Journey?',
                      message:
                        'Cancelling stops foreground GPS immediately and marks this journey session as cancelled. Your saved itinerary remains intact.',
                      confirmLabel: 'Cancel Journey',
                      onConfirm: () => {
                        cancelJourney(resolvedTrip.id);
                        setConfirmModal(null);
                      },
                    })
                  }
                  className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-light hover:border-red-400/50 text-xs font-medium text-[var(--text-secondary)] hover:text-red-400 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </>
            )}

            {journeyState === 'paused' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    resumeJourney(resolvedTrip.id);
                    setActionBanner('Journey resumed. Re-enable GPS explicitly if needed.');
                  }}
                  className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Resume Journey</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmModal({
                      title: 'Complete Paused Journey?',
                      message:
                        'This will close the paused companion session and generate the post-trip summary. Your saved itinerary remains unchanged.',
                      confirmLabel: 'Complete Journey',
                      onConfirm: () => {
                        completeJourney(resolvedTrip.id);
                        setConfirmModal(null);
                      },
                    })
                  }
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-light border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Finish</span>
                </button>
              </>
            )}

            <Link
              to={`/plan?trip=${encodeURIComponent(resolvedTrip.id)}`}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-light hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Edit Itinerary</span>
            </Link>
          </div>
        </header>

        {/* Action Status Feedback */}
        {actionBanner && (
          <div
            role="status"
            className="rounded-2xl aevyra-glass-gold px-4 py-3 text-xs sm:text-sm text-[var(--text-primary)] flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>{actionBanner}</span>
          </div>
        )}

        {/* UPCOMING STATE: Pre-Journey Launch Brief */}
        {journeyState === 'upcoming' && (
          <GlassPanel variant="surface" goldBorder density="spacious" className="space-y-5">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[var(--accent-text)]">
                Ready for Departure · {resolvedTrip.days.length} Days ·{' '}
                {resolvedTrip.days.reduce((s, d) => s + d.activities.length, 0)} Planned Stops
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                Transform &ldquo;{resolvedTrip.title}&rdquo; into Your Live Travel Companion
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Track arrival and completion progress, launch official Google Maps turn-by-turn
                navigation, handle delays with approval-based schedule replanning, log real
                expenses and photos, and keep your itinerary readable offline.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleStartNow}
                className="aevyra-gold-btn min-h-[48px] px-6 py-3 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Start Active Journey Now</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/plan?trip=${encodeURIComponent(resolvedTrip.id)}`)}
                className="min-h-[48px] px-5 py-3 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-sm font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Review Itinerary First
              </button>
            </div>
          </GlassPanel>
        )}

        {/* CANCELLED STATE */}
        {journeyState === 'cancelled' && (
          <GlassPanel variant="surface" goldBorder density="spacious" className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                  Journey Cancelled
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Location tracking was stopped and this companion session was cancelled. Your saved
                  itinerary, expenses, and memories remain safely stored in your browser.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartNow}
                className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Restart Journey</span>
              </button>
              <Link
                to="/trips"
                className="min-h-[44px] px-5 py-2.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs sm:text-sm font-medium text-[var(--text-primary)] inline-flex items-center transition-colors"
              >
                Back to My Trips
              </Link>
            </div>
          </GlassPanel>
        )}

        {/* COMPLETED STATE: Post-Trip Summary */}
        {journeyState === 'completed' && completionReport && (
          <JourneyCompletionSummary
            trip={resolvedTrip}
            report={completionReport}
            onRestartJourney={handleStartNow}
          />
        )}

        {/* ACTIVE OR PAUSED STATE: Full Active Journey Companion */}
        {(journeyState === 'active' || journeyState === 'paused') && session && metrics && (
          <div className="space-y-6">
            {journeyState === 'paused' && (
              <GlassPanel
                variant="gold"
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <Pause className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                  <span className="text-[var(--text-primary)] font-medium">
                    Journey is paused. Active foreground GPS tracking is off until you resume and
                    explicitly re-enable it.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => resumeJourney(resolvedTrip.id)}
                  className="aevyra-gold-btn min-h-[44px] px-4 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  Resume Now
                </button>
              </GlassPanel>
            )}

            {/* Active Journey Dashboard KPI Strip (Planned vs Live Measurements clearly separated) */}
            <GlassPanel variant="surface" goldBorder className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-[var(--accent-text)] font-mono-tabular">
                      Journey Progress · {metrics.progressPercent}% Complete
                    </p>
                    <GlassBadge
                      variant={metrics.scheduleStatusTone === 'delayed' ? 'warning' : 'success'}
                    >
                      {metrics.scheduleStatusLabel}
                    </GlassBadge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {metrics.scheduleStatusDetail}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
                  Day {session.currentDayNumber} of {resolvedTrip.days.length}
                </span>
              </div>

              {/* Animated Progress Bar */}
              <div
                className="h-2.5 w-full rounded-full bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] overflow-hidden"
                role="progressbar"
                aria-valuenow={metrics.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Journey completion progress"
              >
                <motion.div
                  initial={false}
                  animate={{width: `${metrics.progressPercent}%`}}
                  transition={transition('chart')}
                  className="h-full rounded-full"
                  style={{backgroundImage: 'var(--gold-gradient)'}}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Completed Stops</span>
                  <span className="font-semibold font-mono-tabular text-base text-[var(--text-primary)] mt-0.5 block">
                    {metrics.completedCount} / {metrics.totalActivities}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
                    {metrics.skippedCount} skipped
                  </span>
                </div>

                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Remaining Stops</span>
                  <span className="font-semibold font-mono-tabular text-base text-[var(--text-primary)] mt-0.5 block">
                    {metrics.remainingCount}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    Day {session.currentDayNumber} of {resolvedTrip.days.length}
                  </span>
                </div>

                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Current Activity</span>
                  <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                    {metrics.currentActivity
                      ? metrics.currentActivity.title
                      : 'In transit / awaiting'}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
                    {metrics.currentActivity
                      ? `Plan ${metrics.currentActivity.arrivalTime}–${metrics.currentActivity.departureTime}`
                      : 'No stop checked in'}
                  </span>
                </div>

                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Next Destination</span>
                  <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                    {metrics.nextDestination ? metrics.nextDestination.title : 'All stops complete'}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
                    {metrics.nextDestination
                      ? `Planned ${metrics.nextDestination.arrivalTime}`
                      : 'Ready to finish'}
                  </span>
                </div>

                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                    <Wallet className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Est. Remaining (Plan)</span>
                  </span>
                  <span className="font-semibold font-mono-tabular text-base text-[var(--accent-text)] mt-0.5 block">
                    ₹{metrics.plannedRemainingExpenseInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
                    Planned total ₹{metrics.plannedTotalExpenseInr.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="rounded-2xl aevyra-glass-inner p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Actual Logged (Live)</span>
                  </span>
                  <span className="font-semibold font-mono-tabular text-base text-[var(--text-primary)] mt-0.5 block">
                    ₹{metrics.actualEnteredExpenseInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
                    {metrics.tripMemoriesCount} memories saved
                  </span>
                </div>
              </div>

              {/* Day Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--glass-border-subtle)]">
                <div
                  className="flex flex-wrap items-center gap-1.5 max-w-full overflow-x-auto pb-1"
                  role="tablist"
                  aria-label="Select journey day"
                >
                  {resolvedTrip.days.map((d) => {
                    const active = d.dayNumber === session.currentDayNumber;
                    return (
                      <button
                        key={d.dayNumber}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setJourneyDay(resolvedTrip.id, d.dayNumber)}
                        className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                          active
                            ? 'aevyra-gold-btn'
                            : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Day {d.dayNumber} · {d.destinationName}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowMapPanel((v) => !v)}
                  className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <MapIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{showMapPanel ? 'Hide Route Map' : 'Show Route Map'}</span>
                </button>
              </div>
            </GlassPanel>

            {/* Optional Collapsible Interactive Journey Map (Zero blur on map canvas itself) */}
            {showMapPanel && currentDay && (
              <GlassPanel variant="surface" goldBorder density="compact" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 text-xs">
                    <MapPin className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                    <span className="font-semibold text-[var(--text-primary)]">
                      Day {currentDay.dayNumber} Route Map · {currentDay.destinationName}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    {currentDay.activities.length} mapped stops
                    {focusStop ? ` · Focus: ${focusStop.title}` : ''}
                  </span>
                </div>
                <div className="rounded-2xl overflow-hidden border border-[var(--glass-border)]">
                  <ItineraryPlannerMap
                    activeDay={currentDay}
                    allDays={resolvedTrip.days}
                    selectedActivityId={focusStop?.id ?? null}
                    onSelectActivity={(_actId, dayNum) => setJourneyDay(resolvedTrip.id, dayNum)}
                    onViewPlaceInfo={(act) => openPlaceInfo(placeFromItineraryActivity(act))}
                    onPlacesLibReady={setPlacesLib}
                    onRoutesLibReady={setRoutesLib}
                    heightClass="h-[300px] sm:h-[360px]"
                  />
                </div>
              </GlassPanel>
            )}

            {/* Main 2-Column Companion Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 7 Columns: Next Destination Card + Day Schedule Timeline */}
              <div className="lg:col-span-7 space-y-6">
                {focusStop && focusStopDay ? (
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={focusStop.id}
                      initial={isReduced ? false : {opacity: 0, y: 8}}
                      animate={{opacity: 1, y: 0}}
                      exit={isReduced ? undefined : {opacity: 0, y: -6}}
                      transition={transition('layout')}
                    >
                      <JourneyNextDestinationCard
                        activity={focusStop}
                        runtime={getActivityStatus(focusStop, session.activityStates)}
                        roleLabel={focusRoleLabel}
                        dayNumber={focusStopDay.dayNumber}
                        effectiveLocation={effectiveLocation}
                        proximity={proximity}
                        verifiedLiveLeg={verifiedLiveLeg}
                        verifyingLeg={verifyingLeg}
                        verifyLegMessage={verifyLegMessage}
                        canVerifyRoadRoute={Boolean(routesLib)}
                        onVerifyRoadRoute={() => void handleVerifyLiveRoute()}
                        onMarkArrived={() => {
                          markActivityStatus(resolvedTrip.id, focusStopDay.dayNumber, focusStop.id, 'arrived');
                          setActionBanner(`Checked in as arrived at "${focusStop.title}".`);
                        }}
                        onMarkCompleted={() => {
                          markActivityStatus(resolvedTrip.id, focusStopDay.dayNumber, focusStop.id, 'completed');
                          setActionBanner(`Marked "${focusStop.title}" as completed.`);
                        }}
                        onSkip={() => handleSkipStop(focusStop)}
                        onDelay={(mins) => handleDelayStop(focusStop, mins)}
                        onReplace={() =>
                          setPickerState({
                            open: true,
                            mode: 'replace',
                            targetActivity: focusStop,
                          })
                        }
                        onViewPlaceDetails={() => openPlaceInfo(placeFromItineraryActivity(focusStop))}
                        disabledActions={journeyState !== 'active'}
                      />
                    </motion.div>
                  </AnimatePresence>
                ) : (
                  <GlassPanel variant="strong" goldBorder className="p-6 text-center space-y-3">
                    <CheckCircle2 className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
                    <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                      All Planned Stops Handled
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                      Every stop in this itinerary is marked completed or skipped. Finish the journey
                      to view your complete post-trip summary.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmModal({
                          title: 'Generate Completion Summary?',
                          message:
                            'This will close the journey session using the current completed and skipped activity states.',
                          confirmLabel: 'Generate Summary',
                          onConfirm: () => {
                            completeJourney(resolvedTrip.id);
                            setConfirmModal(null);
                          },
                        })
                      }
                      className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      Generate Completion Summary
                    </button>
                  </GlassPanel>
                )}

                {/* Day Stops Interactive Visual Timeline */}
                {currentDay && (
                  <GlassPanel variant="surface" goldBorder className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[var(--accent-text)]">
                          Day {currentDay.dayNumber} Visual Timeline
                        </p>
                        <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                          {currentDay.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickerState({open: true, mode: 'insert'})}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <Compass
                          className="w-3.5 h-3.5 text-[var(--accent-text)]"
                          aria-hidden="true"
                        />
                        <span>Add Stop</span>
                      </button>
                    </div>

                    {currentDay.activities.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-4">
                        No activities scheduled on Day {currentDay.dayNumber} yet.
                      </p>
                    ) : (
                      <ol className="relative space-y-3 pl-5 before:content-[''] before:absolute before:left-[9px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--glass-border)]">
                        {currentDay.activities.map((act, index) => {
                          const rt = getActivityStatus(act, session.activityStates);
                          const isCurrent = focusStop?.id === act.id;
                          const matchedDest = SAMPLE_DESTINATIONS.find((d) =>
                            `${act.title} ${act.location}`
                              .toLowerCase()
                              .includes(d.name.toLowerCase()),
                          );

                          const nodeClass =
                            rt.status === 'completed'
                              ? 'bg-emerald-500 border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.55)]'
                              : isCurrent || rt.status === 'arrived'
                                 ? 'bg-[var(--accent-primary)] border-[var(--accent-secondary)] shadow-[0_0_14px_var(--gold-glow)]'
                                : rt.status === 'skipped'
                                  ? 'bg-[var(--glass-light)] border-[var(--glass-border)] opacity-55'
                                  : 'bg-[var(--background)] border-[var(--glass-border-strong)]';

                          return (
                            <li key={act.id} className="relative">
                              {/* Timeline Rail Marker */}
                              <span
                                aria-hidden="true"
                                className={`absolute -left-5 top-5 w-4 h-4 rounded-full border-2 flex items-center justify-center ${nodeClass}`}
                              />

                              <div
                                className={`rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border min-w-0 transition-colors ${
                                  isCurrent
                                    ? 'aevyra-glass-gold border-[var(--glass-gold-border)]'
                                    : 'aevyra-glass-inner hover:border-[var(--glass-border-strong)]'
                                }`}
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  {/* Compact Destination Thumbnail */}
                                  <div className="w-12 h-12 rounded-xl overflow-hidden border border-[var(--glass-border)] shrink-0 hidden sm:block">
                                    <DestinationMedia
                                      imageUrl={matchedDest?.imageUrl}
                                      illustrationVariant={
                                        matchedDest?.illustrationVariant ??
                                        resolvedTrip.illustrationVariant
                                      }
                                      alt={act.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>

                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
                                      <span className="font-semibold text-[var(--accent-text)]">
                                        #{index + 1} · {act.arrivalTime}–{act.departureTime}
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        · {act.durationMinutes}m
                                      </span>
                                      <GlassBadge
                                        variant={
                                          rt.status === 'completed'
                                            ? 'success'
                                            : rt.status === 'arrived' || isCurrent
                                              ? 'accent'
                                              : rt.status === 'skipped'
                                                ? 'neutral'
                                                : 'outline'
                                        }
                                      >
                                        {rt.status}
                                        {rt.delayMinutes ? ` +${rt.delayMinutes}m` : ''}
                                      </GlassBadge>
                                    </div>
                                    <p
                                      className={`text-sm font-semibold text-[var(--text-primary)] truncate ${
                                        rt.status === 'skipped' ? 'line-through opacity-60' : ''
                                      }`}
                                    >
                                      {act.title}
                                    </p>
                                    <p className="text-xs text-[var(--text-secondary)] truncate">
                                      {act.location}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {rt.status !== 'completed' && journeyState === 'active' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        markActivityStatus(
                                          resolvedTrip.id,
                                          currentDay.dayNumber,
                                          act.id,
                                          'completed',
                                        )
                                      }
                                      className="min-h-[44px] px-3.5 py-1 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                      <span>Done</span>
                                    </button>
                                  )}
                                  {rt.status === 'pending' && journeyState === 'active' && (
                                    <button
                                      type="button"
                                      onClick={() => handleSkipStop(act)}
                                      className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                    >
                                      <SkipForward className="w-3 h-3" />
                                      <span>Skip</span>
                                    </button>
                                  )}
                                  {(rt.status === 'completed' || rt.status === 'skipped') &&
                                    journeyState === 'active' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          markActivityStatus(
                                            resolvedTrip.id,
                                            currentDay.dayNumber,
                                            act.id,
                                            'pending',
                                          )
                                        }
                                        className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                      >
                                        Reset
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    onClick={() => openPlaceInfo(placeFromItineraryActivity(act))}
                                    aria-label={`View place details for ${act.title}`}
                                    className="min-h-[40px] min-w-[40px] rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--accent-text)] cursor-pointer transition-colors"
                                  >
                                    <Info className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </GlassPanel>
                )}
              </div>

              {/* Right 5 Columns: Quick Actions, Location & Privacy, Reminders */}
              <div className="lg:col-span-5 space-y-6">
                <JourneyQuickActionsPanel
                  trip={resolvedTrip}
                  currentDayNumber={session.currentDayNumber}
                  focusStop={focusStop}
                  effectiveLocation={effectiveLocation}
                  onAddExpense={addExpense}
                  onAddMemory={addMemory}
                  onOpenAddNearbyAttraction={() => setPickerState({open: true, mode: 'insert'})}
                  onActionFeedback={setActionBanner}
                />

                <JourneyLocationPrivacyPanel
                  trip={resolvedTrip}
                  locationMode={session.locationMode}
                  effectiveLocation={effectiveLocation}
                  gpsStatus={gpsStatus}
                  gpsErrorMessage={gpsErrorMessage}
                  proximity={proximity}
                  focusStop={focusStop}
                  isJourneyActive={journeyState === 'active'}
                  onEnableGps={() => enableGpsTracking(resolvedTrip.id)}
                  onStopTracking={() => {
                    stopLocationTracking(resolvedTrip.id);
                    setActionBanner('Location tracking stopped immediately.');
                  }}
                  onSelectManualLocation={(reading) => {
                    setManualLocation(resolvedTrip.id, reading);
                    setActionBanner(`Manual reference location set to ${reading.label}.`);
                  }}
                  onManualArrivalConfirm={() => {
                    if (!focusStop || !focusStopDay) return;
                    markActivityStatus(resolvedTrip.id, focusStopDay.dayNumber, focusStop.id, 'arrived');
                    setActionBanner(`Manually confirmed arrival at "${focusStop.title}".`);
                  }}
                />

                <JourneyRemindersPanel
                  settings={session.reminders}
                  activeReminders={activeReminders}
                  notificationPermission={notificationPermission}
                  onUpdateSettings={(patch) => updateReminderSettings(resolvedTrip.id, patch)}
                  onRequestNotificationPermission={() => void requestBrowserNotificationPermission()}
                  onDismissReminder={(key) => dismissReminder(resolvedTrip.id, key)}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Thumb-Zone Quick Companion Strip (when journey is active with a focus stop) */}
      {journeyState === 'active' && focusStop && focusStopDay && (
        <div
          className="lg:hidden fixed bottom-[84px] md:bottom-5 left-3 right-3 md:left-[108px] md:right-6 z-30 pointer-events-none"
          aria-label="Mobile quick journey actions"
        >
          <div className="pointer-events-auto rounded-full aevyra-glass-strong border border-[var(--glass-gold-border)] shadow-2xl px-2.5 py-2 flex items-center justify-between gap-2">
            <a
              href={buildGoogleMapsNavigationUrl(
                {
                  lat: focusStop.coordinates.lat,
                  lng: focusStop.coordinates.lng,
                  title: focusStop.title,
                  location: focusStop.location,
                },
                effectiveLocation
                  ? {lat: effectiveLocation.lat, lng: effectiveLocation.lng}
                  : null,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 flex-1 justify-center"
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Navigate</span>
            </a>

            <button
              type="button"
              onClick={() => {
                const rt = getActivityStatus(focusStop, session?.activityStates ?? {});
                const nextStatus = rt.status === 'arrived' ? 'completed' : 'arrived';
                markActivityStatus(resolvedTrip.id, focusStopDay.dayNumber, focusStop.id, nextStatus);
                setActionBanner(
                  nextStatus === 'arrived'
                    ? `Checked in as arrived at "${focusStop.title}".`
                    : `Marked "${focusStop.title}" as completed.`,
                );
              }}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 flex-1 justify-center cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {getActivityStatus(focusStop, session?.activityStates ?? {}).status === 'arrived'
                  ? 'Mark Done'
                  : 'Arrived'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowMapPanel((v) => !v)}
              aria-label={showMapPanel ? 'Hide route map' : 'Show route map'}
              className="min-h-[44px] min-w-[44px] rounded-full aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] cursor-pointer shrink-0"
            >
              <MapIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <JourneyReplanModal
        proposal={replanProposal}
        onApprove={handleApproveReplan}
        onDismiss={() => setReplanProposal(null)}
      />

      {pickerState && currentDay && (
        <AttractionPickerModal
          open={pickerState.open}
          mode={pickerState.mode}
          day={currentDay}
          trip={resolvedTrip}
          targetActivity={pickerState.targetActivity}
          placesLib={placesLib}
          onSelect={handleSelectAttractionFromPicker}
          onClose={() => setPickerState(null)}
        />
      )}

      {confirmModal && (
        <ConfirmActionModal
          open
          title={confirmModal.title}
          message={confirmModal.message}
          confirmLabel={confirmModal.confirmLabel}
          onConfirm={confirmModal.onConfirm}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </CinematicBackground>
  );
}

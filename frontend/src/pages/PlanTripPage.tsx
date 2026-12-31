import {ItineraryExport} from '../components/itinerary/ItineraryExport';
import {calendarDate} from '../services/itinerary/departureReview';
import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {useAuth} from '../store/authStore';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Edit3,
  FolderKanban,
  Info,
  List,
  Lock,
  Map as MapIcon,
  MapPin,
  Plus,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {
  AnimatedCounter,
  CinematicBackground,
  GLASS_INPUT_CLASS,
  GlassButton,
  GlassPanel,
} from '../components/glass';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {ItineraryActivityCard} from '../components/itinerary/ItineraryActivityCard';
import {
  AttractionPickerModal,
  ConfirmActionModal,
  CustomInsertModal,
} from '../components/itinerary/ItineraryBuilderModals';
import {ItineraryPlannerMap} from '../components/itinerary/ItineraryPlannerMap';
import {GroundedPlannerPanel} from '../components/itinerary/GroundedPlannerPanel';
import type {
  Itinerary as Stage1Itinerary,
  PlaceCandidate as Stage1PlaceCandidate,
  RouteLeg as Stage1RouteLeg,
} from '../../../shared/tripPlannerContracts';
import {
  ItineraryTripSummaryBar,
  type BuilderViewMode,
} from '../components/itinerary/ItineraryTripSummaryBar';
import {TripPlanningStudio} from '../components/itinerary/TripPlanningStudio';
import {
  ScheduleProcessingOverlay,
  type ScheduleProcessingState,
} from '../components/itinerary/ScheduleProcessingOverlay';
import {
  analyzeTripSchedule,
  buildBreakActivity,
  formatMinutesReadable,
  optimizeDaySchedule,
  optimizeTripSchedule,
  regenerateDaySchedule,
  verifyDayRoadRoutes,
} from '../services/itinerary/itineraryBuilderEngine';
import {
  activityMatchesPlace,
  addDaysToIso,
  computeDepartureTime,
  formatMinutesToTime,
  parseTimeToMinutes,
  validateIndiaLocationInput,
} from '../services/itinerary/schedulingAssistant';
import {paiseToInr, simulateTripBudget} from '../services/budget/budgetSimulatorEngine';
import {requestAiItineraryDraft} from '../services/ai/client';
import {
  placeFromCuratedDestination,
  placeFromItineraryActivity,
  type RoutesLibLike,
} from '../services/maps/placeDetailsService';
import type {PlacesLibMinimal} from '../services/maps/nearbyAttractions';
import {useBudgetSimulator} from '../store/budgetStore';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {useSavedDestinations} from '../store/savedStore';
import {useTheme} from '../store/themeStore';
import {addDaysIso, toLocalIsoDate} from '../utils/common';
import type {
  ActivityKind,
  Destination,
  ItineraryActivity,
  NearbyAttraction,
  TripPlanFormValues,
} from '../types';

function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

interface DraggedActivityPayload {
  activityId: string;
  fromDayNumber: number;
  fromIndex: number;
}

export function PlanTripPage() {
  const navigate = useNavigate();
  const {user} = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefilledDest = searchParams.get('dest')?.trim();
  const prefilledStart = searchParams.get('start')?.trim();
  const prefilledEnd = searchParams.get('end')?.trim();
  const prefilledTravellersRaw = Number(searchParams.get('travellers'));
  const tripParam = searchParams.get('trip')?.trim();
  const dayParam = Number(searchParams.get('day'));

  const dayTabsId = useId();
  const mobilePaneTabId = useId();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const defaultDates = useMemo(() => {
    const now = new Date();
    return {
      startDate: addDaysIso(now, 7),
      endDate: addDaysIso(now, 10),
    };
  }, []);

  const {
    trips,
    activeTrip,
    activeTripId,
    setActiveTripId,
    createBlankTrip,
    updateTripMeta,
    addDayToTrip,
    removeDayFromTrip,
    updateDayMeta,
    toggleDayLock,
    reorderDaysInTrip,
    insertActivityAt,
    removeActivityFromDay,
    duplicateActivity,
    replaceActivity,
    updateActivityInDay,
    reorderActivitiesInDay,
    moveActivityBetweenDays,
    applyOptimizedDay,
    applyOptimizedTrip,
    addedStops,
    clearAddedStops,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    lastSavedAt,
    undo,
    redo,
    saveTripChanges,
  } = useItineraryStops();

  const {preferredStartLocation, setPreferredStartLocation} = useSavedDestinations();
  const {getSessionForTrip} = useJourney();
  const {openPlaceInfo} = usePlaceInfo();
  const {getTripBudgetState, updateBudgetConfig} = useBudgetSimulator();
  const {prefs} = useTheme();
  const activeJourneySessionForTrip = activeTrip ? getSessionForTrip(activeTrip.id) : null;

  useEffect(() => {
    if (tripParam && trips.some((t) => t.id === tripParam) && tripParam !== activeTripId) {
      setActiveTripId(tripParam);
    }
  }, [tripParam, trips, activeTripId, setActiveTripId]);

  const initialStart =
    prefilledStart && /^\d{4}-\d{2}-\d{2}$/.test(prefilledStart) && prefilledStart >= todayIso
      ? prefilledStart
      : activeTrip?.startDate || defaultDates.startDate;
  const initialEnd =
    prefilledEnd && /^\d{4}-\d{2}-\d{2}$/.test(prefilledEnd) && prefilledEnd >= initialStart
      ? prefilledEnd
      : activeTrip?.endDate && activeTrip.endDate >= initialStart
        ? activeTrip.endDate
        : defaultDates.endDate;
  const initialTravellers =
    Number.isInteger(prefilledTravellersRaw) &&
    prefilledTravellersRaw >= 1 &&
    prefilledTravellersRaw <= 30
      ? prefilledTravellersRaw
      : activeTrip?.travellers ?? 2;

  const prefilledDestCheck = useMemo(
    () => (prefilledDest ? validateIndiaLocationInput(prefilledDest) : null),
    [prefilledDest],
  );
  const validPrefilledDest =
    prefilledDest && prefilledDestCheck?.valid ? prefilledDest : undefined;

  const [form, setForm] = useState<TripPlanFormValues>(() => {
    const initialDests = new Set<string>(activeTrip?.destinations ?? []);
    if (
      validPrefilledDest &&
      !Array.from(initialDests).some((d) => d.toLowerCase() === validPrefilledDest.toLowerCase())
    ) {
      initialDests.add(validPrefilledDest);
    }
    if (initialDests.size === 0) {
      initialDests.add('Manali');
      initialDests.add('Ladakh');
    }
    return {
      startingLocation: activeTrip?.startingLocation || preferredStartLocation || 'Hyderabad',
      destinations: Array.from(initialDests),
      startDate: initialStart,
      endDate: initialEnd,
      travellers: initialTravellers,
      totalBudgetInr: activeTrip?.budgetInr ?? 40000,
      preserveStopOrder: activeTrip?.preserveStopOrder, maxStopsPerDay: activeTrip?.maxStopsPerDay,
      transport: activeTrip?.transportMode || 'Train',
      interests:
        activeTrip?.interests && activeTrip.interests.length > 0
          ? activeTrip.interests
          : ['Mountains & Passes', 'Local Culinary'],
      foodPreference: activeTrip?.foodPreference || 'Local Regional & Vegetarian',
      dailyStartTime: activeTrip?.dailyStartTime || '08:00',
      dailyEndTime: activeTrip?.dailyEndTime || '20:30',
      planningMode: activeTrip?.planningMode || 'auto',
    };
  });

  const lastSyncedTripIdRef = useRef<string | null>(activeTrip?.id ?? null);
  const activeTripRef = useRef(activeTrip);
  activeTripRef.current = activeTrip;

  useEffect(() => {
    if (!activeTrip) return;
    if (lastSyncedTripIdRef.current === activeTrip.id) return;
    lastSyncedTripIdRef.current = activeTrip.id;
    setForm((prev) => ({
      ...prev,
      startingLocation: activeTrip.startingLocation || preferredStartLocation || 'Hyderabad',
      destinations:
        validPrefilledDest &&
        !activeTrip.destinations.some(
          (d) => d.toLowerCase() === validPrefilledDest.toLowerCase(),
        )
          ? [...activeTrip.destinations, validPrefilledDest]
          : activeTrip.destinations,
      startDate: activeTrip.startDate,
      endDate: activeTrip.endDate,
      travellers: activeTrip.travellers,
      totalBudgetInr: activeTrip.budgetInr,
      preserveStopOrder: activeTrip.preserveStopOrder, maxStopsPerDay: activeTrip.maxStopsPerDay, hotelPerNightInr: undefined,
      transport: activeTrip.transportMode || prev.transport || 'Train',
      interests:
        activeTrip.interests.length > 0
          ? activeTrip.interests
          : ['Mountains & Passes', 'Local Culinary'],
      foodPreference: activeTrip.foodPreference || 'Local Regional & Vegetarian',
      dailyStartTime: activeTrip.dailyStartTime || '08:00',
      dailyEndTime: activeTrip.dailyEndTime || '20:30',
      planningMode: activeTrip.planningMode,
    }));
  }, [activeTrip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Workspace view & interaction state
  const [viewMode, setViewMode] = useState<BuilderViewMode>('day');
  const [mobilePane, setMobilePane] = useState<'itinerary' | 'map'>('itinerary');
  const [showTripSettings, setShowTripSettings] = useState(Boolean(prefilledDest));
  const [activeDay, setActiveDay] = useState<number>(() =>
    Number.isInteger(dayParam) && dayParam >= 1 ? dayParam : 1,
  );
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [collapsedTimelineDays, setCollapsedTimelineDays] = useState<Record<number, boolean>>({});
  const [groundedRoutePreview, setGroundedRoutePreview] = useState<{
    activeDayIndex: number;
    itinerary: Stage1Itinerary;
    candidates: Stage1PlaceCandidate[];
    routeLegs: Stage1RouteLeg[];
  } | null>(null);

  // Truthful schedule processing overlay state (optimize / regenerate / route verify)
  const [processingState, setProcessingState] = useState<ScheduleProcessingState | null>(null);
  const lastRetryActionRef = useRef<(() => void) | null>(null);
  const processingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (processingTimerRef.current !== null) {
        window.clearTimeout(processingTimerRef.current);
      }
    };
  }, []);

  // Drag & Drop state (Activities + Days + Touch)
  const [draggedActivity, setDraggedActivity] = useState<DraggedActivityPayload | null>(null);
  const [dragOverStopKey, setDragOverStopKey] = useState<string | null>(null);
  const [dragOverDayTab, setDragOverDayTab] = useState<number | null>(null);
  const [draggedDayIndex, setDraggedDayIndex] = useState<number | null>(null);
  const [editingDayMeta, setEditingDayMeta] = useState<{
    dayNumber: number;
    title: string;
    destinationName: string;
  } | null>(null);

  // Google Routes explicit verification & live Places lib
  const [verifyingRoutes, setVerifyingRoutes] = useState(false);
  const [routeVerifyMessage, setRouteVerifyMessage] = useState<string | null>(null);
  const [placesLib, setPlacesLib] = useState<PlacesLibMinimal | null>(null);

  // Modals state
  const [attractionPicker, setAttractionPicker] = useState<{
    open: boolean;
    mode: 'insert' | 'replace';
    dayNumber: number;
    insertIndex?: number;
    targetActivity?: ItineraryActivity;
  } | null>(null);
  const [customInsert, setCustomInsert] = useState<{
    open: boolean;
    kind: 'meal' | 'rest' | 'custom';
    dayNumber: number;
    insertIndex?: number;
    defaultArrival: string;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  // Form validation state
  const [customDestInput, setCustomDestInput] = useState('');
  const [errors, setErrors] = useState<string[]>(() =>
    prefilledDestCheck && !prefilledDestCheck.valid && prefilledDestCheck.reason
      ? [prefilledDestCheck.reason]
      : [],
  );
  const [validationStatus, setValidationStatus] = useState<string | null>(null);

  useEffect(() => {
    if (Number.isInteger(dayParam) && dayParam >= 1) {
      setActiveDay(dayParam);
    }
  }, [dayParam]);

  const itineraryDays = useMemo(() => activeTrip?.days ?? [], [activeTrip?.days]);

  useEffect(() => {
    if (itineraryDays.length > 0 && !itineraryDays.some((d) => d.dayNumber === activeDay)) {
      setActiveDay(itineraryDays[0].dayNumber);
    }
  }, [itineraryDays, activeDay]);

  const currentDayData = useMemo(
    () => itineraryDays.find((d) => d.dayNumber === activeDay) ?? itineraryDays[0],
    [itineraryDays, activeDay],
  );

  const mapPreviewData = useMemo(() => {
    if (!groundedRoutePreview) {
      return {
        activeDay: currentDayData,
        allDays: itineraryDays,
        routeLegs: undefined as Stage1RouteLeg[] | undefined,
      };
    }
    const candidateById = new Map(groundedRoutePreview.candidates.map((c) => [c.id, c]));
    const stopById = new Map(groundedRoutePreview.itinerary.stops.map((s) => [s.id, s]));
    const allDays = groundedRoutePreview.itinerary.days.map((day) => ({
      id: `grounded-day-${day.dayIndex}`,
      dayNumber: day.dayIndex,
      title: day.title,
      destinationName: groundedRoutePreview.itinerary.title,
      activities: day.stopIds
        .map((id) => stopById.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((stop) => {
          const candidate = stop.placeCandidateId ? candidateById.get(stop.placeCandidateId) : undefined;
          return {
            id: stop.id,
            placeId: stop.placeCandidateId ?? undefined,
            title: stop.name,
            location: candidate?.attribution ?? 'Unverified location',
            arrivalTime: stop.timeWindow?.start ?? '08:00',
            departureTime: stop.timeWindow?.end ?? '09:30',
            durationMinutes: stop.visitDurationMin,
            estimatedExpenseInr: candidate?.estimatedTicketInr ?? 0,
            category: candidate?.category ?? stop.provenance,
            notes: stop.notes.join(' '),
            coordinates: {
              lat: candidate?.lat ?? 20.5937,
              lng: candidate?.lon ?? 78.9629,
            },
          };
        }),
    }));
    const activePreviewDay =
      allDays.find((d) => d.dayNumber === groundedRoutePreview.activeDayIndex) ?? allDays[0];
    return {
      activeDay: activePreviewDay,
      allDays,
      routeLegs: groundedRoutePreview.routeLegs,
    };
  }, [groundedRoutePreview, currentDayData, itineraryDays]);

  const summary = useMemo(
    () =>
      activeTrip
        ? analyzeTripSchedule(activeTrip)
        : {
            dayCount: 0,
            totalActivities: 0,
            completedCount: 0,
            lockedCount: 0,
            mandatoryCount: 0,
            totalEstimatedInr: 0,
            budgetInr: form.totalBudgetInr,
            budgetDeltaInr: 0,
            budgetOverrun: false,
            plannedVisitMinutes: 0,
            remainingFreeMinutes: 0,
            verifiedTravelKm: null,
            verifiedTravelMinutes: null,
            verifiedLegs: 0,
            totalLegs: 0,
            issues: [],
            dayStats: {},
          },
    [activeTrip, form.totalBudgetInr],
  );

  const heroDestination: Destination = useMemo(() => {
    for (const destName of form.destinations) {
      const matched = SAMPLE_DESTINATIONS.find(
        (d) => d.name.toLowerCase() === destName.toLowerCase(),
      );
      if (matched) return matched;
    }
    const routeLower = `${activeTrip?.title ?? ''} ${activeTrip?.routeLabel ?? ''}`.toLowerCase();
    return (
      SAMPLE_DESTINATIONS.find((d) => routeLower.includes(d.name.toLowerCase())) ??
      SAMPLE_DESTINATIONS[0]
    );
  }, [form.destinations, activeTrip?.title, activeTrip?.routeLabel]);

  // Connected Intelligent Travel Budget Simulator projection for the active trip (zero duplication)
  const tripBudgetState = getTripBudgetState(activeTrip?.id ?? 'empty-draft');
  const tripBudgetSim = useMemo(
    () => simulateTripBudget(tripBudgetState.config),
    [tripBudgetState.config],
  );
  const simTotalInr = Math.round(paiseToInr(tripBudgetSim.totalEstimatedPaise));
  const simPerTravellerInr = Math.round(paiseToInr(tripBudgetSim.costPerTravellerPaise));
  const simRemainingInr = Math.round(paiseToInr(tripBudgetSim.remainingPaise));
  const simTargetInr = Math.round(paiseToInr(tripBudgetSim.totalBudgetPaise));

  const dayIssuesByActivity = useMemo(() => {
    const map: Record<string, typeof summary.issues> = {};
    for (const issue of summary.issues) {
      if (!issue.activityId) continue;
      if (!map[issue.activityId]) map[issue.activityId] = [];
      map[issue.activityId].push(issue);
    }
    return map;
  }, [summary.issues]);

  // Clear banner gently after 7 seconds
  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(null), 7000);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  const runWithProcessingFeedback = (
    meta: Omit<ScheduleProcessingState, 'active' | 'error'>,
    work: () => void,
  ) => {
    if (prefs.reducedMotion) {
      work();
      return;
    }
    if (processingTimerRef.current !== null) {
      window.clearTimeout(processingTimerRef.current);
    }
    setProcessingState({...meta, active: true, error: null});
    processingTimerRef.current = window.setTimeout(() => {
      try {
        work();
        setProcessingState(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to update schedule right now.';
        lastRetryActionRef.current = () => runWithProcessingFeedback(meta, work);
        setProcessingState({...meta, active: false, error: msg});
      } finally {
        processingTimerRef.current = null;
      }
    }, 340);
  };

  const toggleDestination = (name: string) => {
    const key = name.trim().toLowerCase();
    setForm((prev) => {
      const exists = prev.destinations.some((d) => d.trim().toLowerCase() === key);
      return {
        ...prev,
        destinations: exists
          ? prev.destinations.filter((d) => d.trim().toLowerCase() !== key)
          : [...prev.destinations, name],
      };
    });
  };

  const addCustomDestination = () => {
    const trimmed = customDestInput.trim();
    if (!trimmed) return;
    const validation = validateIndiaLocationInput(trimmed);
    if (!validation.valid) {
      setErrors([validation.reason || 'Please enter a valid destination in India.']);
      setValidationStatus(null);
      return;
    }
    setErrors([]);
    const key = trimmed.toLowerCase();
    setForm((prev) =>
      prev.destinations.some((d) => d.trim().toLowerCase() === key)
        ? prev
        : {...prev, destinations: [...prev.destinations, trimmed]},
    );
    setCustomDestInput('');
  };

  const toggleInterest = (interest: string) => {
    setForm((prev) => ({
      ...prev,
      interests: prev.interests.includes(interest)
        ? prev.interests.filter((i) => i !== interest)
        : [...prev.interests, interest],
    }));
  };

  const collectFormValidationErrors = (): string[] => {
    const nextErrors: string[] = [];

    const originCheck = validateIndiaLocationInput(form.startingLocation);
    if (!form.startingLocation.trim()) {
      nextErrors.push('Please enter a starting location in India.');
    } else if (!originCheck.valid && originCheck.reason) {
      nextErrors.push(`Starting location: ${originCheck.reason}`);
    }

    if (form.destinations.length === 0) {
      nextErrors.push('Select at least one Indian destination.');
    } else {
      for (const dest of form.destinations) {
        const destCheck = validateIndiaLocationInput(dest);
        if (!destCheck.valid && destCheck.reason) {
          nextErrors.push(destCheck.reason);
        }
      }
    }

    if (!calendarDate(form.startDate) || !calendarDate(form.endDate)) {
      nextErrors.push('Please select both departure and return dates.');
    } else {
      if (form.startDate < todayIso) {
        nextErrors.push('Departure date cannot be earlier than today.');
      }
      if (form.endDate < form.startDate) {
        nextErrors.push('Return date must be on or after the departure date.');
      } else if (diffDaysInclusive(form.startDate, form.endDate) > 60) {
        nextErrors.push('Trip length cannot exceed 60 days in this demonstration planner.');
      }
    }

    const dailyStartMin = parseTimeToMinutes(form.dailyStartTime);
    const dailyEndMin = parseTimeToMinutes(form.dailyEndTime);
    if (dailyStartMin === null || dailyEndMin === null) {
      nextErrors.push('Please provide valid daily start and end times.');
    } else if (dailyEndMin - dailyStartMin < 60) {
      nextErrors.push('Daily end time must be at least 1 hour after the daily start time.');
    }

    if (
      !Number.isFinite(form.travellers) ||
      !Number.isInteger(form.travellers) ||
      form.travellers < 1 ||
      form.travellers > 30
    ) {
      nextErrors.push('Number of travellers must be a whole number between 1 and 30.');
    }
    if (!Number.isSafeInteger(form.totalBudgetInr) || form.totalBudgetInr < 0) {
      nextErrors.push('Enter a non-negative group budget in whole rupees.');
    }

    if (form.maxStopsPerDay != null && (!Number.isInteger(form.maxStopsPerDay) || form.maxStopsPerDay < 1 || form.maxStopsPerDay > 30)) nextErrors.push('Choose 1 to 30 visits per day.');
    if (form.hotelPerNightInr != null && (!Number.isSafeInteger(form.hotelPerNightInr) || form.hotelPerNightInr < 0 || form.hotelPerNightInr > 5000000)) nextErrors.push('Check the nightly room allowance.');
    return nextErrors;
  };

  const validateAndSyncForm = (): boolean => {
    const nextErrors = collectFormValidationErrors();

    setErrors(nextErrors);
    if (nextErrors.length === 0 && activeTrip) {
      updateTripMeta(activeTrip.id, {
        startingLocation: form.startingLocation.trim(),
        destinations: form.destinations,
        startDate: form.startDate,
        endDate: form.endDate,
        travellers: form.travellers,
        budgetInr: form.totalBudgetInr,
        transportMode: form.transport,
        interests: form.interests,
        foodPreference: form.foodPreference,
        dailyStartTime: form.dailyStartTime,
        dailyEndTime: form.dailyEndTime,
        planningMode: form.planningMode,
        preserveStopOrder: form.preserveStopOrder, maxStopsPerDay: form.maxStopsPerDay,
      });
      updateBudgetConfig(activeTrip.id, {
        totalBudgetInr: form.totalBudgetInr, travellers: form.travellers,
        days: diffDaysInclusive(form.startDate, form.endDate), transportMode: form.transport,
        ...(form.hotelPerNightInr != null ? {hotelPerNightInr: form.hotelPerNightInr} : {}),
      });
      setValidationStatus('Trip settings applied to this workspace.');
      setStatusBanner('Trip setup parameters updated.');
      return true;
    }
    setValidationStatus(null);
    return false;
  };

  const validateAndApply = (e: React.FormEvent) => {
    e.preventDefault();
    validateAndSyncForm();
  };

  const handleApplyAndOptimize = () => {
    const ok = validateAndSyncForm();
    if (!ok || !activeTrip) return;
    if (form.preserveStopOrder) { setStatusBanner('Settings applied. Stop order preserved.'); return; }
    const syncedTripSnapshot = {
      ...activeTrip,
      startingLocation: form.startingLocation.trim(),
      destinations: form.destinations,
      startDate: form.startDate,
      endDate: form.endDate,
      travellers: form.travellers,
      budgetInr: form.totalBudgetInr,
      transportMode: form.transport,
      dailyStartTime: form.dailyStartTime,
      dailyEndTime: form.dailyEndTime,
      days: activeTrip.days.map((d, idx) => ({
        ...d,
        dateIso: addDaysToIso(form.startDate, idx),
      })),
    };
    runWithProcessingFeedback(
      {
        kind: 'optimize_trip',
        headline: 'Organizing your itinerary',
        detail:
          'Arranging unlocked stops with deterministic proximity ordering and non-overlapping time windows...',
      },
      () => {
        const result = optimizeTripSchedule(syncedTripSnapshot);
        applyOptimizedTrip(syncedTripSnapshot.id, result.days);
        setStatusBanner(result.note);
        setShowTripSettings(false);
      },
    );
  };

  const handleAskAiDraft = async () => {
    const problems = collectFormValidationErrors();
    setErrors(problems);
    if (problems.length) return;
    const response = await requestAiItineraryDraft(`Create a draft India itinerary for ${form.destinations.join(', ') || 'India'} starting from ${form.startingLocation}, from ${form.startDate} to ${form.endDate}, for ${form.travellers} travellers. Budget INR ${form.totalBudgetInr}; transport ${form.transport}; interests ${form.interests.join(', ')}; food ${form.foodPreference}; daily hours ${form.dailyStartTime}-${form.dailyEndTime}. Maximum ${form.maxStopsPerDay ?? 30} stops per day.`);
    if (response.ok && response.data) {
      const days = response.data.days;
      if (days.some(day => day.activities.length > (form.maxStopsPerDay ?? 30))) {
        setErrors(['AI draft exceeded the daily stop limit. Your itinerary is unchanged.']); return;
      }
      if (days.length !== diffDaysInclusive(form.startDate, form.endDate)) {
        setErrors(['AI draft duration did not match your dates. Your plan is unchanged.']);
        return;
      }
      const known = activeTrip ? analyzeTripSchedule({...activeTrip, budgetInr: form.totalBudgetInr}) : null;
      setConfirmDialog({
        title: 'AI ideas · prices unavailable',
        message: (known?.budgetOverrun ? 'Current activity estimates exceed the group budget. ' : '') +
          'These suggestions have no verified costs or hours. Check them before adding stops manually. ' +
          days.map(d => 'Day ' + d.dayNumber + ': ' + d.activities.map(a => a.title).join(', ')).join(' · '),
        confirmLabel: 'Keep my itinerary', onConfirm: () => setConfirmDialog(null),
      });
    }
    else setStatusBanner(response.error || 'Groq is unavailable; deterministic planning remains active.');
  };

  const handleCreateNewBlankTrip = () => {
    const locationErrors: string[] = [];
    if (form.startingLocation.trim()) {
      const originCheck = validateIndiaLocationInput(form.startingLocation);
      if (!originCheck.valid && originCheck.reason) {
        locationErrors.push(`Starting location: ${originCheck.reason}`);
      }
    }
    for (const dest of form.destinations) {
      const destCheck = validateIndiaLocationInput(dest);
      if (!destCheck.valid && destCheck.reason) {
        locationErrors.push(destCheck.reason);
      }
    }
    if (locationErrors.length > 0) {
      setErrors(locationErrors);
      setShowTripSettings(true);
      setStatusBanner('Please select destinations within India before creating a trip.');
      return;
    }

    const problems = collectFormValidationErrors();
    if (problems.length) { setErrors(problems); return; }
    const safeStart =
      form.startDate && form.startDate >= todayIso ? form.startDate : defaultDates.startDate;
    const safeEnd =
      form.endDate && form.endDate >= safeStart && diffDaysInclusive(safeStart, form.endDate) <= 60
        ? form.endDate
        : addDaysToIso(safeStart, 3);
    const created = createBlankTrip({
      preferences: {dailyStartTime: form.dailyStartTime, dailyEndTime: form.dailyEndTime, foodPreference: form.foodPreference, interests: form.interests, preserveStopOrder: form.preserveStopOrder, maxStopsPerDay: form.maxStopsPerDay},
      title: form.destinations[0] ? `${form.destinations[0]} Custom Trip` : 'Custom India Trip',
      startingLocation: form.startingLocation.trim() || 'Hyderabad',
      destinations: form.destinations.length > 0 ? form.destinations : ['Jaipur'],
      startDate: safeStart,
      endDate: safeEnd,
      travellers: Math.min(30, Math.max(1, Math.round(form.travellers || 2))),
      budgetInr: form.totalBudgetInr,
      transportMode: form.transport,
      planningMode: form.planningMode,
    });
    if (form.hotelPerNightInr != null) updateBudgetConfig(created.id, {
      totalBudgetInr: form.totalBudgetInr, travellers: form.travellers, days: created.days.length,
      transportMode: form.transport, hotelPerNightInr: form.hotelPerNightInr,
    });
    setActiveDay(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('trip', created.id);
      next.delete('day');
      return next;
    });
    setStatusBanner(`Created new blank trip "${created.title}".`);
  };

  const handleAddDay = () => {
    if (!activeTrip) return;
    const destLabel =
      form.destinations[itineraryDays.length % Math.max(1, form.destinations.length)] ??
      'India Exploration';
    const created = addDayToTrip(activeTrip.id, `${destLabel} Exploration`, destLabel);
    if (created) {
      setActiveDay(created.dayNumber);
      setStatusBanner(`Added Day ${created.dayNumber} to "${activeTrip.title}".`);
    }
  };

  const requestRemoveDay = (dayNum: number) => {
    if (!activeTrip) return;
    const dayObj = itineraryDays.find((d) => d.dayNumber === dayNum);
    setConfirmDialog({
      title: `Remove Day ${dayNum}?`,
      message:
        dayObj && dayObj.activities.length > 0
          ? `Day ${dayNum} ("${dayObj.title}") contains ${dayObj.activities.length} scheduled stops. Removing this day will renumber subsequent days.`
          : `Remove Day ${dayNum} from this itinerary?`,
      confirmLabel: 'Remove Day',
      onConfirm: () => {
        removeDayFromTrip(activeTrip.id, dayNum);
        setActiveDay(Math.max(1, dayNum - 1));
        setConfirmDialog(null);
        setStatusBanner(`Removed Day ${dayNum}. You can Undo anytime.`);
      },
    });
  };

  const requestRemoveActivity = (dayNum: number, act: ItineraryActivity) => {
    if (!activeTrip) return;
    if (act.locked || act.mandatory || act.priority === 'must_visit') {
      setConfirmDialog({
        title: `Remove "${act.title}"?`,
        message: act.locked
          ? 'This activity is currently locked. Are you sure you want to remove it from this day?'
          : 'This stop is marked as a mandatory anchor attraction. Remove it from the itinerary?',
        confirmLabel: 'Remove Activity',
        onConfirm: () => {
          removeActivityFromDay(activeTrip.id, dayNum, act.id);
          setConfirmDialog(null);
          setStatusBanner(`Removed "${act.title}".`);
        },
      });
    } else {
      removeActivityFromDay(activeTrip.id, dayNum, act.id);
      setStatusBanner(`Removed "${act.title}" from Day ${dayNum}.`);
    }
  };

  const handleOptimizeDay = (dayNum: number) => {
    if (!activeTrip) return;
    const dayObj = itineraryDays.find((d) => d.dayNumber === dayNum);
    if (!dayObj) return;
    runWithProcessingFeedback(
      {
        kind: 'optimize_day',
        headline: `Organizing Day ${dayNum}`,
        detail: `Sequencing unlocked stops in ${dayObj.destinationName} while keeping locked slots intact...`,
      },
      () => {
        const result = optimizeDaySchedule(dayObj, activeTrip.dailyStartTime, activeTrip.dailyEndTime);
        applyOptimizedDay(activeTrip.id, dayNum, result.activities);
        setStatusBanner(result.note);
      },
    );
  };

  const handleOptimizeTrip = () => {
    if (activeTrip?.preserveStopOrder) { setStatusBanner('Turn off Keep stop order in Advanced Plan to optimize.'); return; }
    if (!activeTrip) return;
    runWithProcessingFeedback(
      {
        kind: 'optimize_trip',
        headline: 'Organizing itinerary activities',
        detail:
          'Running deterministic proximity ordering across unlocked days while preserving all locked stops...',
      },
      () => {
        const result = optimizeTripSchedule(activeTrip);
        applyOptimizedTrip(activeTrip.id, result.days);
        setStatusBanner(result.note);
      },
    );
  };

  const requestRegenerateDay = (dayNum: number) => {
    if (!activeTrip) return;
    const dayObj = itineraryDays.find((d) => d.dayNumber === dayNum);
    if (!dayObj) return;
    if (dayObj.locked) {
      setStatusBanner(`Day ${dayNum} is locked. Unlock Day ${dayNum} before regenerating.`);
      return;
    }
    const unlockedCount = dayObj.activities.filter(
      (a) => !a.locked && !a.fixedTime && !a.mandatory && a.priority !== 'must_visit',
    ).length;

    const executeRegen = () => {
      setConfirmDialog(null);
      runWithProcessingFeedback(
        {
          kind: 'regenerate_day',
          headline: `Refreshing Day ${dayNum}`,
          detail: `Selecting curated ${dayObj.destinationName} highlights while keeping pinned stops intact...`,
        },
        () => {
          const res = regenerateDaySchedule(dayObj, activeTrip);
          applyOptimizedDay(activeTrip.id, dayNum, res.activities);
          setStatusBanner(res.note);
        },
      );
    };

    if (unlockedCount > 0) {
      setConfirmDialog({
        title: `Regenerate Day ${dayNum}?`,
        message: `This will replace ${unlockedCount} unlocked stop${
          unlockedCount === 1 ? '' : 's'
        } with fresh curated ${dayObj.destinationName} suggestions while keeping all locked and mandatory stops untouched.`,
        confirmLabel: 'Regenerate Day',
        onConfirm: executeRegen,
      });
    } else {
      executeRegen();
    }
  };

  const openInsertMenuAction = (
    dayNumber: number,
    kind: 'nearby' | 'meal' | 'rest' | 'custom',
    insertIndex?: number,
    afterAct?: ItineraryActivity,
  ) => {
    const dayObj = itineraryDays.find((d) => d.dayNumber === dayNumber) ?? currentDayData;
    if (!dayObj || !activeTrip) return;

    if (kind === 'nearby') {
      setAttractionPicker({
        open: true,
        mode: 'insert',
        dayNumber,
        insertIndex,
        targetActivity: afterAct,
      });
      return;
    }

    const prevDep =
      afterAct?.departureTime ??
      dayObj.activities[dayObj.activities.length - 1]?.departureTime ??
      activeTrip.dailyStartTime ??
      '10:00';
    const prevMin = parseTimeToMinutes(prevDep) ?? 600;
    const defaultArr = formatMinutesToTime(Math.min(21 * 60, prevMin + 15));

    setCustomInsert({
      open: true,
      kind,
      dayNumber,
      insertIndex,
      defaultArrival: defaultArr,
    });
  };

  const handleQuickAddBreak = (kind: 'meal' | 'rest') => {
    if (!activeTrip || !currentDayData) return;
    const lastAct = currentDayData.activities[currentDayData.activities.length - 1];
    const breakAct = buildBreakActivity(kind, currentDayData, lastAct);
    insertActivityAt(activeTrip.id, currentDayData.dayNumber, breakAct);
    setStatusBanner(
      `Added ${kind === 'meal' ? 'Meal Break' : 'Rest Break'} to Day ${currentDayData.dayNumber}.`,
    );
  };

  const handleAttractionPicked = (attraction: NearbyAttraction) => {
    if (!attractionPicker || !activeTrip) return;
    const targetDay = itineraryDays.find((d) => d.dayNumber === attractionPicker.dayNumber);
    if (!targetDay) return;

    const existingArrival =
      attractionPicker.mode === 'replace' && attractionPicker.targetActivity
        ? attractionPicker.targetActivity.arrivalTime
        : attractionPicker.targetActivity?.departureTime || '11:00';
    const dur = 90;
    const payload: Omit<ItineraryActivity, 'id'> = {
      placeId: attraction.id,
      title: attraction.name,
      location: attraction.formattedAddress,
      arrivalTime: existingArrival,
      departureTime: computeDepartureTime(existingArrival, dur),
      durationMinutes: dur,
      estimatedExpenseInr: attraction.priceTier === 'free' ? 0 : 400,
      category: attraction.categoryLabel || 'Attraction',
      notes: attraction.shortDescription || `Selected in itinerary builder.`,
      activityKind: 'attraction',
      priority: 'normal',
      googleMapsUrl: attraction.googleMapsUrl,
      openingHours: attraction.openingHours,
      openNow: attraction.openNow,
      addedFrom: 'itinerary',
      addedAt: new Date().toISOString(),
      coordinates: {lat: attraction.lat, lng: attraction.lng},
    };

    if (attractionPicker.mode === 'replace' && attractionPicker.targetActivity) {
      replaceActivity(
        activeTrip.id,
        attractionPicker.dayNumber,
        attractionPicker.targetActivity.id,
        payload,
      );
      setStatusBanner(
        `Replaced "${attractionPicker.targetActivity.title}" with "${attraction.name}".`,
      );
    } else {
      const alreadyOnDay = targetDay.activities.some((a) =>
        activityMatchesPlace(a, attraction.id, attraction.name),
      );
      if (alreadyOnDay) {
        setStatusBanner(
          `"${attraction.name}" is already scheduled on Day ${attractionPicker.dayNumber}.`,
        );
        setAttractionPicker(null);
        return;
      }
      insertActivityAt(
        activeTrip.id,
        attractionPicker.dayNumber,
        payload,
        attractionPicker.insertIndex,
      );
      setStatusBanner(`Inserted "${attraction.name}" into Day ${attractionPicker.dayNumber}.`);
    }
    setAttractionPicker(null);
  };

  const handleCustomInsertSubmit = (data: {
    title: string;
    location: string;
    arrivalTime: string;
    durationMinutes: number;
    estimatedExpenseInr: number;
    notes: string;
  }) => {
    if (!customInsert || !activeTrip) return;
    const dayObj = itineraryDays.find((d) => d.dayNumber === customInsert.dayNumber);
    const baseCoord = dayObj?.activities[0]?.coordinates ?? {lat: 20.5937, lng: 78.9629};
    const kindMap: Record<'meal' | 'rest' | 'custom', ActivityKind> = {
      meal: 'meal',
      rest: 'rest',
      custom: 'custom',
    };

    insertActivityAt(
      activeTrip.id,
      customInsert.dayNumber,
      {
        title: data.title,
        location: data.location,
        arrivalTime: data.arrivalTime,
        departureTime: computeDepartureTime(data.arrivalTime, data.durationMinutes),
        durationMinutes: data.durationMinutes,
        estimatedExpenseInr: data.estimatedExpenseInr,
        category:
          customInsert.kind === 'meal'
            ? 'Dining Break'
            : customInsert.kind === 'rest'
              ? 'Rest & Recovery'
              : 'Custom Stop',
        notes: data.notes,
        activityKind: kindMap[customInsert.kind],
        priority: 'normal',
        coordinates: {...baseCoord},
      },
      customInsert.insertIndex,
    );
    setStatusBanner(`Inserted "${data.title}" into Day ${customInsert.dayNumber}.`);
    setCustomInsert(null);
  };

  const handleVerifyDayRoutes = async (routesLib: RoutesLibLike | null) => {
    if (!activeTrip || !currentDayData) return;
    const targetTripId = activeTrip.id;
    const targetDayNum = currentDayData.dayNumber;
    const targetRevision = activeTrip.revision;
    const snapshotActivities = currentDayData.activities;
    setVerifyingRoutes(true);
    setRouteVerifyMessage(null);
    setProcessingState({
      active: true,
      kind: 'verify_routes',
      headline: `Reviewing Day ${targetDayNum} travel routes`,
      detail: 'Requesting live road distances and durations from Google Routes API...',
      error: null,
    });
    try {
      const res = await verifyDayRoadRoutes(routesLib, snapshotActivities);
      const latestTrip = activeTripRef.current;
      if (!latestTrip || latestTrip.id !== targetTripId || latestTrip.revision !== targetRevision) {
        setRouteVerifyMessage(
          'Itinerary changed while verifying routes — skipped applying stale route metrics.',
        );
        setProcessingState(null);
        return;
      }
      if (res.verifiedCount > 0) {
        applyOptimizedDay(targetTripId, targetDayNum, res.activities);
      }
      setRouteVerifyMessage(res.statusMessage);
      setProcessingState(null);
    } catch {
      lastRetryActionRef.current = () => {
        void handleVerifyDayRoutes(routesLib);
      };
      setProcessingState({
        active: false,
        kind: 'verify_routes',
        headline: 'Route Verification Failed',
        detail: '',
        error:
          'Unable to reach Google Routes right now. Your scheduled stops remain intact — try again or continue planning offline.',
      });
    } finally {
      setVerifyingRoutes(false);
    }
  };

  const handleDropOnActivity = (targetDayNum: number, targetIdx: number) => {
    if (!activeTrip || !draggedActivity) return;
    if (draggedActivity.fromDayNumber === targetDayNum && draggedActivity.fromIndex === targetIdx) {
      setDraggedActivity(null);
      setDragOverStopKey(null);
      setDragOverDayTab(null);
      return;
    }
    if (draggedActivity.fromDayNumber === targetDayNum) {
      reorderActivitiesInDay(
        activeTrip.id,
        targetDayNum,
        draggedActivity.fromIndex,
        targetIdx,
      );
      setStatusBanner(`Reordered stops in Day ${targetDayNum}.`);
    } else {
      moveActivityBetweenDays(
        activeTrip.id,
        draggedActivity.fromDayNumber,
        draggedActivity.activityId,
        targetDayNum,
        targetIdx,
      );
      setActiveDay(targetDayNum);
      setStatusBanner(
        `Moved stop from Day ${draggedActivity.fromDayNumber} to Day ${targetDayNum}.`,
      );
    }
    setDraggedActivity(null);
    setDragOverStopKey(null);
    setDragOverDayTab(null);
  };

  const handleDropOnDayTab = (targetDayNum: number) => {
    if (!activeTrip) return;
    if (draggedActivity) {
      if (draggedActivity.fromDayNumber !== targetDayNum) {
        moveActivityBetweenDays(
          activeTrip.id,
          draggedActivity.fromDayNumber,
          draggedActivity.activityId,
          targetDayNum,
        );
        setActiveDay(targetDayNum);
        setStatusBanner(
          `Moved activity from Day ${draggedActivity.fromDayNumber} to Day ${targetDayNum}.`,
        );
      }
      setDraggedActivity(null);
      setDragOverDayTab(null);
      return;
    }

    if (draggedDayIndex !== null) {
      const targetIndex = itineraryDays.findIndex((d) => d.dayNumber === targetDayNum);
      if (targetIndex >= 0 && targetIndex !== draggedDayIndex) {
        reorderDaysInTrip(activeTrip.id, draggedDayIndex, targetIndex);
        setActiveDay(targetIndex + 1);
        setStatusBanner(
          `Reordered Day ${draggedDayIndex + 1} into position Day ${targetIndex + 1}.`,
        );
      }
      setDraggedDayIndex(null);
      setDragOverDayTab(null);
    }
  };

  const handleTouchDragMove = (e: React.TouchEvent) => {
    if (!draggedActivity || e.touches.length === 0) return;
    const touch = e.touches[0];
    const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
    if (!el) return;
    const stopEl = el.closest('[data-stop-day][data-stop-index]') as HTMLElement | null;
    if (stopEl) {
      const targetDay = Number(stopEl.dataset.stopDay);
      const targetIdx = Number(stopEl.dataset.stopIndex);
      if (Number.isFinite(targetDay) && Number.isFinite(targetIdx)) {
        const stopId = itineraryDays.find((d) => d.dayNumber === targetDay)?.activities[targetIdx]
          ?.id;
        if (stopId) {
          setDragOverStopKey(`${targetDay}:${stopId}`);
          setDragOverDayTab(null);
          return;
        }
      }
    }
    const tabEl = el.closest('[data-drop-day-tab]') as HTMLElement | null;
    if (tabEl) {
      const targetDay = Number(tabEl.dataset.dropDayTab);
      if (Number.isFinite(targetDay)) {
        setDragOverDayTab(targetDay);
        setDragOverStopKey(null);
      }
    }
  };

  const handleTouchDragEnd = (e: React.TouchEvent) => {
    if (!draggedActivity) return;
    const touch = e.changedTouches[0];
    if (touch) {
      const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
      const stopEl = el?.closest('[data-stop-day][data-stop-index]') as HTMLElement | null;
      if (stopEl) {
        const targetDay = Number(stopEl.dataset.stopDay);
        const targetIdx = Number(stopEl.dataset.stopIndex);
        if (Number.isFinite(targetDay) && Number.isFinite(targetIdx)) {
          handleDropOnActivity(targetDay, targetIdx);
          return;
        }
      }
      const tabEl = el?.closest('[data-drop-day-tab]') as HTMLElement | null;
      if (tabEl) {
        const targetDay = Number(tabEl.dataset.dropDayTab);
        if (Number.isFinite(targetDay)) {
          handleDropOnDayTab(targetDay);
          return;
        }
      }
    }
    setDraggedActivity(null);
    setDragOverStopKey(null);
    setDragOverDayTab(null);
  };

  const toggleTimelineDayCollapsed = (dayNum: number) => {
    setCollapsedTimelineDays((prev) => ({
      ...prev,
      [dayNum]: !prev[dayNum],
    }));
  };

  const isManualMode = form.planningMode === 'manual';
  const currentDayStats = currentDayData ? summary.dayStats[currentDayData.dayNumber] : undefined;
  const currentDayPct =
    currentDayStats && currentDayStats.activityCount > 0
      ? Math.round((currentDayStats.completedCount / currentDayStats.activityCount) * 100)
      : 0;

  return (
    <CinematicBackground variant="planner">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        {/* Compact Panoramic Cinematic Planning Header */}
        <section
          aria-label="Trip planner header"
          className="relative rounded-[var(--radius-glass)] overflow-hidden border border-[var(--glass-border-strong)] aevyra-card-glow min-h-[195px] sm:min-h-[215px] flex flex-col justify-end"
        >
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <DestinationMedia
              imageUrl={heroDestination.imageUrl}
              illustrationVariant={heroDestination.illustrationVariant}
              alt=""
              className="scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/86 via-slate-950/48 to-slate-950/24" />
            <div
              className="absolute inset-0 opacity-75"
              style={{
                background:
                  'radial-gradient(circle at 18% 22%, var(--ambient-orb-1), transparent 55%), radial-gradient(circle at 86% 80%, var(--ambient-orb-2), transparent 55%)',
              }}
            />
          </div>

          <div className="relative z-10 p-5 sm:p-7 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
              <div className="space-y-1.5 min-w-0 max-w-3xl">
                <p className="text-xs sm:text-sm font-medium text-[var(--primary-light)]">
                  Interactive Itinerary Builder · {trips.length}{' '}
                  {trips.length === 1 ? 'workspace trip' : 'workspace trips'} ·{' '}
                  {heroDestination.name}, {heroDestination.state}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                  Your journey begins here.
                </h1>
                <p className="text-xs sm:text-sm text-white/85 max-w-xl">
                  Design every moment of your next adventure.
                </p>
              </div>

              {/* Primary Workspace Trip Switcher & New Trip Action */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-950/44 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-xs min-h-[44px] transition-colors">
                  <FolderKanban
                    className="w-3.5 h-3.5 text-[var(--primary-light)] shrink-0"
                    aria-hidden="true"
                  />
                  <select
                    value={activeTrip?.id ?? ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setActiveTripId(nextId);
                      setSearchParams((prev) => {
                        const next = new URLSearchParams(prev);
                        next.set('trip', nextId);
                        next.delete('day');
                        return next;
                      });
                    }}
                    aria-label="Select active trip"
                    className="bg-transparent font-semibold text-white focus:outline-none cursor-pointer max-w-[200px] sm:max-w-[250px] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
                  >
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.days.reduce((s, d) => s + d.activities.length, 0)} stops)
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={handleCreateNewBlankTrip}
                  className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Blank Trip</span>
                </button>
              </div>
            </div>

            {/* Secondary Workspace Mode Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-3.5 border-t border-white/15">
              <button
                type="button"
                onClick={() => setShowTripSettings((v) => !v)}
                aria-expanded={showTripSettings}
                className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  showTripSettings
                    ? 'aevyra-gold-btn'
                    : 'bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showTripSettings ? 'Close Planning Studio' : 'Planning Studio'}</span>
              </button>

              {activeTrip && (
                <>
                  <Link
                    to={`/expenses?trip=${encodeURIComponent(activeTrip.id)}&tab=simulator`}
                    className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                    <span>Budget Simulator</span>
                  </Link>
                  <Link
                    to={`/trips/${encodeURIComponent(activeTrip.id)}/collaborate`}
                    className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
                  >
                    <Users className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                    <span>Group &amp; Voting</span>
                  </Link>
                </>
              )}

              <Link
                to="/surprise"
                className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-950/42 hover:bg-slate-950/64 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
              >
                <Shuffle className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                <span>Surprise Me</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Animated Split-Screen Trip Planning Studio */}
        <AnimatePresence initial={false}>
          {showTripSettings && activeTrip && (
            <TripPlanningStudio
              form={form}
              setForm={setForm}
              todayIso={todayIso}
              activeTrip={activeTrip}
              summary={summary}
              customDestInput={customDestInput}
              setCustomDestInput={setCustomDestInput}
              errors={errors}
              validationStatus={validationStatus}
              setValidationStatus={setValidationStatus}
              onToggleDestination={toggleDestination}
              onAddCustomDestination={addCustomDestination}
              onToggleInterest={toggleInterest}
              onStartLocationChange={(val) => {
                setForm((p) => ({...p, startingLocation: val}));
                if (val.trim()) setPreferredStartLocation(val);
              }}
              onSubmit={validateAndApply}
              onApplyAndOptimize={handleApplyAndOptimize}
              onAskAiDraft={() => void handleAskAiDraft()}
              onCreateNewBlankTrip={handleCreateNewBlankTrip}
              onClose={() => setShowTripSettings(false)}
              onOpenDestinationInfo={(dest) => openPlaceInfo(placeFromCuratedDestination(dest))}
            />
          )}
        </AnimatePresence>

        {/* Cinematic Itinerary Overview, View Switcher, Undo/Redo, Save & Schedule Alerts */}
        {activeTrip && (
          <ItineraryTripSummaryBar
            trip={activeTrip}
            summary={summary}
            viewMode={viewMode}
            onChangeViewMode={(next) => {
              setViewMode(next);
              if (next === 'map') setMobilePane('map');
            }}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            hasUnsavedChanges={hasUnsavedChanges}
            lastSavedAt={lastSavedAt}
            onSaveTrip={() => {
              const result = saveTripChanges(activeTrip.id);
              setStatusBanner(result === 'failed' ? 'Device save failed. Check browser storage before leaving.'
                : result === 'syncing' ? 'Saved locally; syncing to cloud…' : 'Saved on this device.');
            }}
            showTripSettings={showTripSettings}
            onToggleTripSettings={() => setShowTripSettings((v) => !v)}
            onJumpToDay={(dayNum, actId) => {
              setActiveDay(dayNum);
              if (actId) setSelectedActivityId(actId);
              if (viewMode === 'map') setViewMode('day');
              setMobilePane('itinerary');
            }}
            onOptimizeTrip={handleOptimizeTrip}
            journeyState={activeJourneySessionForTrip?.state}
            onStartJourney={() => {
              if (!activeTrip) return;
              navigate(`/journey/${encodeURIComponent(activeTrip.id)}`);
            }}
            onOpenDestinationGuide={(dest) => openPlaceInfo(placeFromCuratedDestination(dest))}
            statusBanner={statusBanner}
          />
        )}

        {activeTrip && activeTrip.status !== 'shared' && (!activeTrip.cloudOwnerId || activeTrip.cloudOwnerId === user?.id) &&
          <ItineraryExport key={activeTrip.id} trip={activeTrip} />}

        {/* Added Stops Strip from Explore / Search */}
        {addedStops.length > 0 && (
          <GlassPanel
            variant="surface"
            goldBorder
            density="compact"
            className="flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Synced places from Google Maps &amp; Explore ({addedStops.length})
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {addedStops.map((s) => s.name).join(' · ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfirmDialog({
                  title: 'Clear places synced from Explore?',
                  message:
                    'This removes all stops originally added from Explore or Search across your trips. Sample or manual stops remain intact.',
                  confirmLabel: 'Clear Synced Places',
                  onConfirm: () => {
                    clearAddedStops();
                    setConfirmDialog(null);
                    setStatusBanner('Cleared Explore-synced places.');
                  },
                })
              }
              className="min-h-[36px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 transition-colors"
            >
              Clear scheduled places
            </button>
          </GlassPanel>
        )}

        {/* Stage 6: 4-Step Guided Trip Wizard, Grounded Schedule & Transparent INR Budget */}
        <GroundedPlannerPanel
          key={activeTrip?.id ?? 'empty-workspace'}
          initialOrigin={activeTrip ? form.startingLocation : ''}
          initialDestination={activeTrip ? (form.destinations[0] ?? '') : ''}
          initialStartDate={activeTrip ? form.startDate : ''}
          initialEndDate={activeTrip ? form.endDate : ''}
          initialDurationDays={activeTrip ? (diffDaysInclusive(form.startDate, form.endDate) || undefined) : undefined}
          initialTravellers={activeTrip ? (form.travellers || undefined) : undefined}
          initialInterests={activeTrip ? form.interests : []}
          initialTransport={activeTrip ? form.transport : ''}
          initialBudgetPerPersonInr={
            activeTrip && form.travellers > 0 && Number.isFinite(form.totalBudgetInr) && form.totalBudgetInr > 0
              ? Math.round(form.totalBudgetInr / form.travellers)
              : null
          }
          hasExistingStops={Boolean(activeTrip && activeTrip.days.some((d) => d.activities.length > 0))}
          dayStartTime={form.dailyStartTime}
          dayEndTime={form.dailyEndTime}
          onRoutePreviewChange={setGroundedRoutePreview}
        />

        {/* Mobile Itinerary vs Map Pane Switcher */}
        {viewMode !== 'map' && (
          <div className="lg:hidden sticky top-16 z-20 flex justify-center">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-full aevyra-glass-strong border border-[var(--glass-gold-border)] shadow-lg"
              role="tablist"
              aria-label="Mobile workspace view"
            >
              {(
                [
                  {id: 'itinerary', label: 'Itinerary', icon: List},
                  {id: 'map', label: 'Map View', icon: MapIcon},
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mobilePane === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMobilePane(tab.id)}
                    className={`relative min-h-[44px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      active ? 'text-[var(--text-on-gold)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={prefs.reducedMotion ? undefined : `mobilePane-${mobilePaneTabId}`}
                        transition={{type: 'spring', stiffness: 420, damping: 34}}
                        className="absolute inset-0 rounded-full aevyra-gold-btn"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dedicated Full-Width Map View Mode */}
        {viewMode === 'map' ? (
          <div className="space-y-4">
            <GlassPanel variant="medium" goldBorder className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {itineraryDays.map((day) => (
                    <button
                      key={day.dayNumber}
                      type="button"
                      onClick={() => {
                        setActiveDay(day.dayNumber);
                        setSelectedActivityId(null);
                      }}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                        day.dayNumber === activeDay
                          ? 'aevyra-gold-btn'
                          : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Day {day.dayNumber} · {day.destinationName} ({day.activities.length})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setViewMode('day')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--accent-text)] cursor-pointer transition-colors"
                >
                  Return to Split Workspace
                </button>
              </div>

              <ItineraryPlannerMap
                activeDay={mapPreviewData.activeDay}
                allDays={mapPreviewData.allDays}
                routeLegs={mapPreviewData.routeLegs}
                selectedActivityId={selectedActivityId}
                onSelectActivity={(actId, dNum) => {
                  setSelectedActivityId(actId);
                  setActiveDay(dNum);
                }}
                onViewPlaceInfo={(act) => openPlaceInfo(placeFromItineraryActivity(act))}
                onVerifyDayRoutes={handleVerifyDayRoutes}
                onPlacesLibReady={setPlacesLib}
                verifyingRoutes={verifyingRoutes}
                verifyMessage={routeVerifyMessage}
                heightClass="h-[460px] lg:h-[560px]"
              />
            </GlassPanel>
          </div>
        ) : (
          /* Desktop Split Layout: Builder Workspace (7 cols) + Sticky Route Map & Budget Snapshot (5 cols) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
            {/* Left Workspace Column */}
            <div
              className={`lg:col-span-7 space-y-5 min-w-0 ${
                mobilePane === 'map' ? 'hidden lg:block' : 'block'
              }`}
            >
              {/* Empty Itinerary State */}
              {!activeTrip || itineraryDays.length === 0 ? (
                <GlassPanel
                  variant="medium"
                  goldBorder
                  className="border-dashed text-center py-12 space-y-4"
                >
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <p className="text-xs font-medium text-[var(--accent-text)]">
                      {isManualMode ? 'Manual Builder · Empty Itinerary' : 'Empty Trip Schedule'}
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                      Start Your Blank Itinerary
                    </h3>
                    <p className="text-sm text-[var(--text-secondary)]">
                      Create Day 1 below to begin dragging, scheduling, and locking stops across
                      India.
                    </p>
                  </div>
                  <GlassButton
                    type="button"
                    variant="gold"
                    onClick={activeTrip ? handleAddDay : handleCreateNewBlankTrip}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{activeTrip ? 'Create Day 1' : 'Create Blank Trip'}</span>
                  </GlassButton>
                </GlassPanel>
              ) : viewMode === 'day' ? (
                /* VIEW 1: DAY-BY-DAY INTERACTIVE DRAG-AND-DROP BUILDER */
                <div className="space-y-5">
                  {/* Draggable & Accessible Day Selector Bar */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {itineraryDays.map((day, dayIdx) => {
                        const isActive = day.dayNumber === activeDay;
                        const isDropHover = dragOverDayTab === day.dayNumber;
                        return (
                          <div
                            key={day.id ?? day.dayNumber}
                            data-drop-day-tab={day.dayNumber}
                            draggable
                            onDragStart={() => {
                              setDraggedDayIndex(dayIdx);
                              setDraggedActivity(null);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverDayTab(day.dayNumber);
                            }}
                            onDragLeave={(e) => {
                              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                setDragOverDayTab(null);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDropOnDayTab(day.dayNumber);
                            }}
                            onDragEnd={() => {
                              setDraggedDayIndex(null);
                              setDragOverDayTab(null);
                            }}
                            className={`inline-flex items-center rounded-full border transition-all ${
                              isDropHover
                                ? 'ring-2 ring-[var(--border-focus)] border-[var(--border-focus)] scale-[1.03]'
                                : isActive
                                  ? 'border-transparent'
                                  : 'border-[var(--glass-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveDay(day.dayNumber)}
                              className={`relative min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                                isActive
                                  ? 'text-[var(--text-on-gold)]'
                                  : 'aevyra-glass-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {isActive && (
                                <motion.span
                                  layoutId={prefs.reducedMotion ? undefined : `dayTab-${dayTabsId}`}
                                  transition={{type: 'spring', stiffness: 420, damping: 34}}
                                  className="absolute inset-0 rounded-full aevyra-gold-btn"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="relative z-10 inline-flex items-center gap-1.5">
                                {day.locked && <Lock className="w-3 h-3" aria-hidden="true" />}
                                <span>
                                  Day {day.dayNumber} · {day.destinationName}
                                </span>
                                <span className="font-mono-tabular opacity-80">
                                  ({day.activities.length})
                                </span>
                              </span>
                            </button>
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={handleAddDay}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-surface border-dashed border-[var(--glass-gold-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add Day</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Tip: Drag any stop card to reorder within the day, or drop it onto another Day
                      tab above to move it between days.
                    </p>
                  </div>

                  {/* Active Day Header, Day Progress & Smart Rearrangement Bar */}
                  {currentDayData && (
                    <GlassPanel variant="surface" goldBorder className="space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <div className="text-[11px] text-[var(--text-muted)] font-mono-tabular flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{currentDayData.dateIso || 'Flexible date'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{currentDayStats?.activityCount ?? 0} stops</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatMinutesReadable(currentDayStats?.plannedVisitMinutes ?? 0)}{' '}
                              planned
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Est. ₹
                              {(currentDayStats?.estimatedExpenseInr ?? 0).toLocaleString('en-IN')}
                            </span>
                            {currentDayStats?.verifiedTravelKm !== null &&
                              currentDayStats?.verifiedTravelKm !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[var(--accent-text)]">
                                    {currentDayStats.verifiedTravelKm} km verified
                                  </span>
                                </>
                              )}
                          </div>

                          {editingDayMeta?.dayNumber === currentDayData.dayNumber ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={editingDayMeta.title}
                                onChange={(e) =>
                                  setEditingDayMeta((prev) =>
                                    prev ? {...prev, title: e.target.value} : prev,
                                  )
                                }
                                placeholder="Day title"
                                aria-label="Edit day title"
                                className={`${GLASS_INPUT_CLASS} py-1.5 px-3 text-sm font-semibold max-w-xs`}
                              />
                              <input
                                type="text"
                                value={editingDayMeta.destinationName}
                                onChange={(e) =>
                                  setEditingDayMeta((prev) =>
                                    prev ? {...prev, destinationName: e.target.value} : prev,
                                  )
                                }
                                placeholder="Destination city"
                                aria-label="Edit day destination"
                                className={`${GLASS_INPUT_CLASS} py-1.5 px-3 text-xs max-w-[160px]`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  updateDayMeta(activeTrip.id, currentDayData.dayNumber, {
                                    title: editingDayMeta.title.trim() || currentDayData.title,
                                    destinationName:
                                      editingDayMeta.destinationName.trim() ||
                                      currentDayData.destinationName,
                                  });
                                  setEditingDayMeta(null);
                                  setStatusBanner(`Updated Day ${currentDayData.dayNumber} details.`);
                                }}
                                className="aevyra-gold-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDayMeta(null)}
                                className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner text-xs text-[var(--text-secondary)] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
                                Day {currentDayData.dayNumber}: {currentDayData.title}
                              </h3>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingDayMeta({
                                    dayNumber: currentDayData.dayNumber,
                                    title: currentDayData.title,
                                    destinationName: currentDayData.destinationName,
                                  })
                                }
                                aria-label={`Edit Day ${currentDayData.dayNumber} title and destination`}
                                className="min-w-[34px] min-h-[34px] rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {/* Daily Completion Progress Bar */}
                          {currentDayData.activities.length > 0 && (
                            <div className="flex items-center gap-2.5 max-w-xs pt-0.5">
                              <div className="flex-1 h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${currentDayPct}%`,
                                    background: 'var(--gold-gradient)',
                                  }}
                                />
                              </div>
                              <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                                {currentDayStats?.completedCount ?? 0}/
                                {currentDayData.activities.length} done
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {itineraryDays.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={currentDayData.dayNumber <= 1}
                                onClick={() => {
                                  const idx = itineraryDays.findIndex(
                                    (d) => d.dayNumber === currentDayData.dayNumber,
                                  );
                                  if (idx > 0) {
                                    reorderDaysInTrip(activeTrip.id, idx, idx - 1);
                                    setActiveDay(idx);
                                  }
                                }}
                                aria-label={`Move Day ${currentDayData.dayNumber} earlier`}
                                className="min-h-[36px] min-w-[36px] px-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs text-[var(--text-primary)] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center transition-colors"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={currentDayData.dayNumber >= itineraryDays.length}
                                onClick={() => {
                                  const idx = itineraryDays.findIndex(
                                    (d) => d.dayNumber === currentDayData.dayNumber,
                                  );
                                  if (idx >= 0 && idx < itineraryDays.length - 1) {
                                    reorderDaysInTrip(activeTrip.id, idx, idx + 1);
                                    setActiveDay(idx + 2);
                                  }
                                }}
                                aria-label={`Move Day ${currentDayData.dayNumber} later`}
                                className="min-h-[36px] min-w-[36px] px-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs text-[var(--text-primary)] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center transition-colors"
                              >
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleDayLock(activeTrip.id, currentDayData.dayNumber)}
                            aria-pressed={Boolean(currentDayData.locked)}
                            className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              currentDayData.locked
                                ? 'aevyra-glass-inner border border-[var(--glass-gold-border)] text-[var(--accent-text)] font-semibold'
                                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {currentDayData.locked ? (
                              <Lock className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Unlock className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>{currentDayData.locked ? 'Day Locked' : 'Lock Day'}</span>
                          </button>

                          {itineraryDays.length > 1 && (
                            <button
                              type="button"
                              onClick={() => requestRemoveDay(currentDayData.dayNumber)}
                              className="min-h-[36px] px-3 py-1 rounded-full aevyra-glass-inner text-xs text-red-500 dark:text-red-300 hover:border-red-400/50 cursor-pointer transition-colors"
                            >
                              Remove Day
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Smart Rearrangement & Quick Insert Bar */}
                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--glass-border)] text-xs">
                        <button
                          type="button"
                          onClick={() => handleOptimizeDay(currentDayData.dayNumber)}
                          disabled={Boolean(currentDayData.locked)}
                          className="aevyra-gold-btn min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Optimize Day</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => requestRegenerateDay(currentDayData.dayNumber)}
                          className="min-h-[38px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Regenerate Day</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openInsertMenuAction(currentDayData.dayNumber, 'nearby')}
                          className="min-h-[38px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Add Nearby</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQuickAddBreak('meal')}
                          className="min-h-[38px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Utensils className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Meal Break</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQuickAddBreak('rest')}
                          className="min-h-[38px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Coffee className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>Rest Break</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openInsertMenuAction(currentDayData.dayNumber, 'custom')}
                          className="min-h-[38px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Custom Stop</span>
                        </button>
                      </div>
                    </GlassPanel>
                  )}

                  {/* Active Day Activities Stack */}
                  {currentDayData && (
                    <div className="space-y-3">
                      {currentDayData.activities.length === 0 ? (
                        <GlassPanel
                          variant="surface"
                          goldBorder
                          className="border-dashed text-center py-9 space-y-3"
                        >
                          <p className="text-sm text-[var(--text-secondary)]">
                            No activities scheduled for Day {currentDayData.dayNumber} yet.
                          </p>
                          <div className="flex flex-wrap justify-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                openInsertMenuAction(currentDayData.dayNumber, 'nearby')
                              }
                              className="aevyra-gold-btn min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>Add Nearby Attraction</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openInsertMenuAction(currentDayData.dayNumber, 'custom')
                              }
                              className="min-h-[42px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                              <span>Add Custom Activity</span>
                            </button>
                          </div>
                        </GlassPanel>
                      ) : (
                        currentDayData.activities.map((act, idx) => {
                          const stopKey = `${currentDayData.dayNumber}:${act.id}`;
                          return (
                            <ItineraryActivityCard
                              key={act.id}
                              activity={act}
                              index={idx}
                              totalInDay={currentDayData.activities.length}
                              dayNumber={currentDayData.dayNumber}
                              allDays={itineraryDays}
                              issues={dayIssuesByActivity[act.id] ?? []}
                              isSelected={selectedActivityId === act.id}
                              reducedMotion={prefs.reducedMotion}
                              onSelect={() => setSelectedActivityId(act.id)}
                              onUpdate={(patch) =>
                                updateActivityInDay(
                                  activeTrip.id,
                                  currentDayData.dayNumber,
                                  act.id,
                                  patch,
                                )
                              }
                              onMoveUp={() => {
                                if (idx > 0) {
                                  reorderActivitiesInDay(
                                    activeTrip.id,
                                    currentDayData.dayNumber,
                                    idx,
                                    idx - 1,
                                  );
                                }
                              }}
                              onMoveDown={() => {
                                if (idx < currentDayData.activities.length - 1) {
                                  reorderActivitiesInDay(
                                    activeTrip.id,
                                    currentDayData.dayNumber,
                                    idx,
                                    idx + 1,
                                  );
                                }
                              }}
                              onMoveToDay={(targetDayNum) => {
                                moveActivityBetweenDays(
                                  activeTrip.id,
                                  currentDayData.dayNumber,
                                  act.id,
                                  targetDayNum,
                                );
                                setActiveDay(targetDayNum);
                                setStatusBanner(`Moved "${act.title}" to Day ${targetDayNum}.`);
                              }}
                              onDuplicate={() => {
                                duplicateActivity(activeTrip.id, currentDayData.dayNumber, act.id);
                                setStatusBanner(`Duplicated "${act.title}".`);
                              }}
                              onReplace={() =>
                                setAttractionPicker({
                                  open: true,
                                  mode: 'replace',
                                  dayNumber: currentDayData.dayNumber,
                                  targetActivity: act,
                                })
                              }
                              onRemove={() => requestRemoveActivity(currentDayData.dayNumber, act)}
                              onViewPlaceInfo={() => openPlaceInfo(placeFromItineraryActivity(act))}
                              onInsertBelow={(kind) =>
                                openInsertMenuAction(
                                  currentDayData.dayNumber,
                                  kind,
                                  idx + 1,
                                  act,
                                )
                              }
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', act.id);
                                setDraggedActivity({
                                  activityId: act.id,
                                  fromDayNumber: currentDayData.dayNumber,
                                  fromIndex: idx,
                                });
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragOverStopKey(stopKey);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                handleDropOnActivity(currentDayData.dayNumber, idx);
                              }}
                              onDragEnd={() => {
                                setDraggedActivity(null);
                                setDragOverStopKey(null);
                              }}
                              onTouchDragStart={() => {
                                setDraggedActivity({
                                  activityId: act.id,
                                  fromDayNumber: currentDayData.dayNumber,
                                  fromIndex: idx,
                                });
                              }}
                              onTouchDragMove={handleTouchDragMove}
                              onTouchDragEnd={handleTouchDragEnd}
                              isDragging={draggedActivity?.activityId === act.id}
                              isDragTarget={dragOverStopKey === stopKey}
                            />
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              ) : viewMode === 'timeline' ? (
                /* VIEW 2: EXPANDABLE MULTI-DAY CHRONOLOGICAL TIMELINE */
                <div className="space-y-5">
                  {itineraryDays.map((day) => {
                    const stats = summary.dayStats[day.dayNumber];
                    const isDayDropTarget = dragOverDayTab === day.dayNumber;
                    const isCollapsed = Boolean(collapsedTimelineDays[day.dayNumber]);
                    const dayPct =
                      stats && stats.activityCount > 0
                        ? Math.round((stats.completedCount / stats.activityCount) * 100)
                        : 0;

                    return (
                      <section
                        key={day.id ?? day.dayNumber}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverDayTab(day.dayNumber);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setDragOverDayTab(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedActivity && draggedActivity.fromDayNumber !== day.dayNumber) {
                            handleDropOnDayTab(day.dayNumber);
                          }
                        }}
                        className={`rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-card-glow p-4 sm:p-5 space-y-4 border transition-all ${
                          isDayDropTarget
                            ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/45'
                            : 'border-[var(--glass-border)]'
                        }`}
                      >
                        <header className="flex flex-wrap items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => toggleTimelineDayCollapsed(day.dayNumber)}
                            aria-expanded={!isCollapsed}
                            className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
                          >
                            <span className="mt-1 w-7 h-7 rounded-full aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] shrink-0 group-hover:border-[var(--glass-gold-border)] transition-colors">
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              )}
                            </span>
                            <div className="min-w-0 space-y-1">
                              <p className="text-[11px] font-mono-tabular text-[var(--accent-text)]">
                                Day {day.dayNumber} · {day.dateIso || 'Scheduled'} ·{' '}
                                {day.destinationName}
                              </p>
                              <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] leading-snug">
                                {day.title}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                                <span>{day.activities.length} stops</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatMinutesReadable(stats?.plannedVisitMinutes ?? 0)}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  Est. ₹{(stats?.estimatedExpenseInr ?? 0).toLocaleString('en-IN')}
                                </span>
                                {stats?.verifiedTravelKm !== null &&
                                  stats?.verifiedTravelKm !== undefined && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{stats.verifiedTravelKm} km verified</span>
                                    </>
                                  )}
                                <span aria-hidden="true">·</span>
                                <span>{dayPct}% complete</span>
                              </div>
                            </div>
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOptimizeDay(day.dayNumber)}
                              disabled={Boolean(day.locked)}
                              className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] font-semibold text-[var(--text-primary)] disabled:opacity-45 cursor-pointer transition-colors"
                            >
                              Optimize Day
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDay(day.dayNumber);
                                openInsertMenuAction(day.dayNumber, 'nearby');
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-full aevyra-gold-btn font-semibold cursor-pointer"
                            >
                              + Stop
                            </button>
                          </div>
                        </header>

                        <AnimatePresence initial={false}>
                          {!isCollapsed && (
                            <motion.div
                              initial={prefs.reducedMotion ? false : {opacity: 0, y: -4}}
                              animate={{opacity: 1, y: 0}}
                              exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -4}}
                              transition={{duration: prefs.reducedMotion ? 0 : 0.22}}
                              className="pt-3 border-t border-[var(--glass-border)]"
                            >
                              {day.activities.length === 0 ? (
                                <p className="text-xs text-[var(--text-muted)] py-2">
                                  Empty day — drag a stop here or click &ldquo;+ Stop&rdquo;.
                                </p>
                              ) : (
                                <div className="relative pl-6 sm:pl-8 space-y-4">
                                  <div
                                    className="absolute left-2.5 sm:left-3.5 top-2 bottom-2 w-0.5 bg-gradient-to-b from-[var(--primary)] via-[var(--glass-gold-border)] to-transparent"
                                    aria-hidden="true"
                                  />

                                  {day.activities.map((act, idx) => (
                                    <div key={act.id} className="relative">
                                      <span
                                        className={`absolute -left-[21px] sm:-left-[25px] top-6 w-3.5 h-3.5 rounded-full border-2 border-[var(--background)] ${
                                          act.completed
                                            ? 'bg-[var(--semantic-success)]'
                                            : 'bg-[var(--primary)]'
                                        }`}
                                        aria-hidden="true"
                                      />
                                      <ItineraryActivityCard
                                        activity={act}
                                        index={idx}
                                        totalInDay={day.activities.length}
                                        dayNumber={day.dayNumber}
                                        allDays={itineraryDays}
                                        issues={dayIssuesByActivity[act.id] ?? []}
                                        isSelected={selectedActivityId === act.id}
                                        reducedMotion={prefs.reducedMotion}
                                        onSelect={() => {
                                          setActiveDay(day.dayNumber);
                                          setSelectedActivityId(act.id);
                                        }}
                                        onUpdate={(patch) =>
                                          updateActivityInDay(
                                            activeTrip.id,
                                            day.dayNumber,
                                            act.id,
                                            patch,
                                          )
                                        }
                                        onMoveUp={() => {
                                          if (idx > 0) {
                                            reorderActivitiesInDay(
                                              activeTrip.id,
                                              day.dayNumber,
                                              idx,
                                              idx - 1,
                                            );
                                          }
                                        }}
                                        onMoveDown={() => {
                                          if (idx < day.activities.length - 1) {
                                            reorderActivitiesInDay(
                                              activeTrip.id,
                                              day.dayNumber,
                                              idx,
                                              idx + 1,
                                            );
                                          }
                                        }}
                                        onMoveToDay={(targetDay) => {
                                          moveActivityBetweenDays(
                                            activeTrip.id,
                                            day.dayNumber,
                                            act.id,
                                            targetDay,
                                          );
                                          setStatusBanner(`Moved "${act.title}" to Day ${targetDay}.`);
                                        }}
                                        onDuplicate={() =>
                                          duplicateActivity(activeTrip.id, day.dayNumber, act.id)
                                        }
                                        onReplace={() =>
                                          setAttractionPicker({
                                            open: true,
                                            mode: 'replace',
                                            dayNumber: day.dayNumber,
                                            targetActivity: act,
                                          })
                                        }
                                        onRemove={() => requestRemoveActivity(day.dayNumber, act)}
                                        onViewPlaceInfo={() =>
                                          openPlaceInfo(placeFromItineraryActivity(act))
                                        }
                                        onInsertBelow={(kind) =>
                                          openInsertMenuAction(day.dayNumber, kind, idx + 1, act)
                                        }
                                        onDragStart={(e) => {
                                          e.dataTransfer.effectAllowed = 'move';
                                          e.dataTransfer.setData('text/plain', act.id);
                                          setDraggedActivity({
                                            activityId: act.id,
                                            fromDayNumber: day.dayNumber,
                                            fromIndex: idx,
                                          });
                                        }}
                                        onDragOver={(e) => {
                                          e.preventDefault();
                                          setDragOverStopKey(`${day.dayNumber}:${act.id}`);
                                        }}
                                        onDrop={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          handleDropOnActivity(day.dayNumber, idx);
                                        }}
                                        onDragEnd={() => {
                                          setDraggedActivity(null);
                                          setDragOverStopKey(null);
                                        }}
                                        onTouchDragStart={() => {
                                          setDraggedActivity({
                                            activityId: act.id,
                                            fromDayNumber: day.dayNumber,
                                            fromIndex: idx,
                                          });
                                        }}
                                        onTouchDragMove={handleTouchDragMove}
                                        onTouchDragEnd={handleTouchDragEnd}
                                        isDragging={draggedActivity?.activityId === act.id}
                                        isDragTarget={
                                          dragOverStopKey === `${day.dayNumber}:${act.id}`
                                        }
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </section>
                    );
                  })}
                </div>
              ) : (
                /* VIEW 3: COMPACT SCANNABLE LIST VIEW */
                <GlassPanel variant="medium" goldBorder className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                      Compact Multi-Day Schedule
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddDay}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--accent-text)] cursor-pointer transition-colors"
                    >
                      + Add Day
                    </button>
                  </div>

                  <div className="space-y-4">
                    {itineraryDays.map((day) => (
                      <div key={day.dayNumber} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 px-1 pt-2 border-t border-[var(--glass-border)]">
                          <span className="text-xs font-semibold text-[var(--accent-text)]">
                            Day {day.dayNumber} · {day.title} ({day.destinationName})
                          </span>
                          <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                            {day.activities.length} stops
                          </span>
                        </div>

                        {day.activities.length === 0 ? (
                          <p className="text-xs text-[var(--text-muted)] px-1">No stops planned.</p>
                        ) : (
                          <div className="divide-y divide-[var(--glass-border)] rounded-xl aevyra-glass-inner overflow-hidden">
                            {day.activities.map((act, idx) => (
                              <div
                                key={act.id}
                                onClick={() => {
                                  setActiveDay(day.dayNumber);
                                  setSelectedActivityId(act.id);
                                }}
                                className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                                  selectedActivityId === act.id
                                    ? 'bg-[var(--glass-surface)]'
                                    : 'hover:bg-[var(--glass-light)]'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateActivityInDay(activeTrip.id, day.dayNumber, act.id, {
                                        completed: !act.completed,
                                      });
                                    }}
                                    aria-label={`Mark ${act.title} complete`}
                                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                      act.completed
                                        ? 'aevyra-gold-btn border-transparent'
                                        : 'border-[var(--glass-border)] text-transparent'
                                    }`}
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <span className="font-mono-tabular text-[11px] text-[var(--accent-text)] shrink-0">
                                    {act.arrivalTime}–{act.departureTime}
                                  </span>
                                  <span
                                    className={`font-semibold text-[var(--text-primary)] truncate ${
                                      act.completed ? 'line-through opacity-70' : ''
                                    }`}
                                  >
                                    {act.title}
                                  </span>
                                  <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] truncate">
                                    · {act.location}
                                  </span>
                                </div>

                                <div
                                  className="flex items-center gap-1.5 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)] mr-1">
                                    ₹{(act.estimatedExpenseInr || 0).toLocaleString('en-IN')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateActivityInDay(activeTrip.id, day.dayNumber, act.id, {
                                        locked: !act.locked,
                                      })
                                    }
                                    aria-label={act.locked ? 'Unlock' : 'Lock'}
                                    className="w-8 h-8 rounded-full aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] cursor-pointer"
                                  >
                                    {act.locked ? (
                                      <Lock className="w-3 h-3" />
                                    ) : (
                                      <Unlock className="w-3 h-3 opacity-60" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      reorderActivitiesInDay(
                                        activeTrip.id,
                                        day.dayNumber,
                                        idx,
                                        idx - 1,
                                      )
                                    }
                                    aria-label={`Move ${act.title} up`}
                                    className="w-8 h-8 rounded-full aevyra-glass-inner flex items-center justify-center disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx >= day.activities.length - 1}
                                    onClick={() =>
                                      reorderActivitiesInDay(
                                        activeTrip.id,
                                        day.dayNumber,
                                        idx,
                                        idx + 1,
                                      )
                                    }
                                    aria-label={`Move ${act.title} down`}
                                    className="w-8 h-8 rounded-full aevyra-glass-inner flex items-center justify-center disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openPlaceInfo(placeFromItineraryActivity(act))}
                                    aria-label={`Place info for ${act.title}`}
                                    className="w-8 h-8 rounded-full aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] cursor-pointer"
                                  >
                                    <Info className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestRemoveActivity(day.dayNumber, act)}
                                    aria-label={`Remove ${act.title}`}
                                    className="w-8 h-8 rounded-full aevyra-glass-inner flex items-center justify-center text-red-500 dark:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </GlassPanel>
              )}
            </div>

            {/* Right Sticky Map & Connected Budget Snapshot Column */}
            <aside
              className={`lg:col-span-5 lg:sticky lg:top-24 space-y-5 min-w-0 ${
                mobilePane === 'itinerary' ? 'hidden lg:block' : 'block'
              }`}
            >
              <GlassPanel variant="medium" goldBorder className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--accent-text)]">
                      Route Visualizer
                    </p>
                    <h3 className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)] truncate">
                      {currentDayData
                        ? `Day ${currentDayData.dayNumber} · ${currentDayData.destinationName}`
                        : activeTrip?.routeLabel ?? 'Custom India Route'}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--text-muted)] shrink-0">
                    {currentDayData?.activities.length ?? 0} stops
                  </span>
                </div>

                <ItineraryPlannerMap
                  activeDay={mapPreviewData.activeDay}
                  allDays={mapPreviewData.allDays}
                  routeLegs={mapPreviewData.routeLegs}
                  selectedActivityId={selectedActivityId}
                  onSelectActivity={(actId, dNum) => {
                    setSelectedActivityId(actId);
                    setActiveDay(dNum);
                  }}
                  onViewPlaceInfo={(act) => openPlaceInfo(placeFromItineraryActivity(act))}
                  onVerifyDayRoutes={handleVerifyDayRoutes}
                  onPlacesLibReady={setPlacesLib}
                  verifyingRoutes={verifyingRoutes}
                  verifyMessage={routeVerifyMessage}
                  heightClass="h-[340px] lg:h-[410px]"
                />
              </GlassPanel>

              {/* Connected Intelligent Travel Budget Simulator Summary Card (Read-Only View, Zero Duplication) */}
              <GlassPanel variant="surface" goldBorder className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--accent-text)]">
                      Budget Simulator Snapshot · {tripBudgetState.config.style} style
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      Trip Budget Outlook
                    </h3>
                  </div>
                  <Link
                    to={activeTrip ? `/expenses?trip=${encodeURIComponent(activeTrip.id)}&tab=simulator` : '/expenses'}
                    className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <span>Simulate</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono-tabular">
                    <span className="text-[var(--text-secondary)]">
                      Simulated Est. ₹{simTotalInr.toLocaleString('en-IN')}
                    </span>
                    <span
                      className={
                        tripBudgetSim.isOverBudget
                          ? 'text-amber-600 dark:text-amber-300 font-semibold'
                          : 'text-[var(--accent-text)] font-semibold'
                      }
                    >
                      {tripBudgetSim.budgetUtilizationPercent}% of ₹
                      {simTargetInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--glass-light)] overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{
                        background: tripBudgetSim.isOverBudget
                          ? 'var(--semantic-warning)'
                          : 'var(--gold-gradient)',
                      }}
                      initial={false}
                      animate={{
                        width: `${Math.min(100, tripBudgetSim.budgetUtilizationPercent)}%`,
                      }}
                      transition={
                        prefs.reducedMotion ? {duration: 0} : {duration: 0.4, ease: [0.16, 1, 0.3, 1]}
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl aevyra-glass-inner p-2.5">
                    <span className="text-[10px] text-[var(--text-muted)] block">Per Traveller</span>
                    <AnimatedCounter
                      value={simPerTravellerInr}
                      prefix="₹"
                      formatIndian
                      className="font-semibold text-[var(--text-primary)] mt-0.5 block"
                    />
                  </div>
                  <div className="rounded-xl aevyra-glass-inner p-2.5">
                    <span className="text-[10px] text-[var(--text-muted)] block">
                      {simRemainingInr < 0 ? 'Shortfall' : 'Remaining'}
                    </span>
                    <span
                      className={`font-mono-tabular font-semibold mt-0.5 block ${
                        simRemainingInr < 0
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-[var(--accent-text)]'
                      }`}
                    >
                      ₹{Math.abs(simRemainingInr).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="rounded-xl aevyra-glass-inner p-2.5">
                    <span className="text-[10px] text-[var(--text-muted)] block">
                      Day {currentDayData?.dayNumber ?? 1} Stops
                    </span>
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)] mt-0.5 block">
                      ₹{(currentDayStats?.estimatedExpenseInr ?? 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </GlassPanel>
            </aside>
          </div>
        )}
      </div>

      {/* Truthful Processing / Route Verification Glass Overlay */}
      <ScheduleProcessingOverlay
        state={processingState}
        destination={heroDestination}
        onRetry={
          lastRetryActionRef.current
            ? () => {
                const retry = lastRetryActionRef.current;
                setProcessingState(null);
                retry?.();
              }
            : undefined
        }
        onDismiss={() => setProcessingState(null)}
      />

      {/* Attraction Picker Modal (Add Nearby / Replace Selected Attraction) */}
      {attractionPicker && activeTrip && (
        <AttractionPickerModal
          open={attractionPicker.open}
          mode={attractionPicker.mode}
          day={
            itineraryDays.find((d) => d.dayNumber === attractionPicker.dayNumber) ??
            itineraryDays[0]
          }
          trip={activeTrip}
          targetActivity={attractionPicker.targetActivity}
          placesLib={placesLib}
          onSelect={handleAttractionPicked}
          onClose={() => setAttractionPicker(null)}
        />
      )}

      {/* Custom Activity / Meal Break / Rest Break Modal */}
      {customInsert && (
        <CustomInsertModal
          open={customInsert.open}
          kind={customInsert.kind}
          day={
            itineraryDays.find((d) => d.dayNumber === customInsert.dayNumber) ?? itineraryDays[0]
          }
          defaultArrival={customInsert.defaultArrival}
          onSubmit={handleCustomInsertSubmit}
          onClose={() => setCustomInsert(null)}
        />
      )}

      {/* Destructive Action Confirmation Dialog */}
      {confirmDialog && (
        <ConfirmActionModal
          open
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          onConfirm={confirmDialog.onConfirm}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </CinematicBackground>
  );
}

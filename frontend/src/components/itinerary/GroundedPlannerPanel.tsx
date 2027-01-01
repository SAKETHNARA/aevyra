import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  LocateFixed,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Itinerary,
  ItineraryStop,
  PlaceCandidate,
  RouteLeg,
} from '../../../../shared/tripPlannerContracts';
import {
  addStopToDay,
  moveStopAcrossDays,
  recomputeItinerarySchedule,
  removeStop,
  reorderStopsWithinDay,
  updateStopDetails,
  type ItineraryScheduleResult,
} from '../../../../shared/itineraryScheduling';
import type {BudgetAssumptionOverrides} from '../../../../shared/tripBudgetEstimator';
import {
  buildEmptyManualItinerary,
  describeRouteLeg,
  discoverTripCandidates,
  evaluateTripRequestDraft,
  generateGroundedItinerary,
  getCandidateVerificationSummary,
  parseInterestsList,
  runGroundedAiAutoPlan,
  type GroundedAiPlanDraft,
  type GroundedDiscoveryCandidate,
} from '../../services/itinerary/groundedPlannerClient';
import {GLASS_INPUT_CLASS, GlassPanel} from '../glass';
import {Stage6BudgetPanel} from './Stage6BudgetPanel';

type WizardStep = 1 | 2 | 3 | 4;

const WIZARD_STEPS: Array<{id: WizardStep; title: string; subtitle: string}> = [
  {id: 1, title: 'Start & Basics', subtitle: 'Location, days & group'},
  {id: 2, title: 'Destinations & Style', subtitle: 'Places, interests & budget'},
  {id: 3, title: 'AI Location Suggestions', subtitle: 'Select places to include'},
  {id: 4, title: 'Full Itinerary', subtitle: 'Schedule, map & INR budget'},
];

const TRAVEL_STYLES = ['Budget', 'Balanced', 'Comfort', 'Slow Travel', 'Adventure'];
const TRANSPORT_PREFERENCES = ['Train', 'Flight', 'Car', 'Bus', 'Bike'];
const INTEREST_CHIPS = [
  'Heritage',
  'Nature & Hills',
  'Beaches',
  'Spiritual',
  'Local Food',
  'Wildlife',
  'Adventure',
  'Art & Culture',
  'Slow Travel',
];

function makeManualId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function diffDaysInclusive(startIso: string, endIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}-\d{2}$/.test(endIso)) return null;
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return null;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export interface GroundedPlannerPanelProps {
  initialOrigin?: string;
  initialDestination?: string;
  initialStartDate?: string;
  initialEndDate?: string;
  initialDurationDays?: number;
  initialTravellers?: number;
  initialInterests?: string[];
  initialTransport?: string;
  initialBudgetPerPersonInr?: number | null;
  hasExistingStops?: boolean;
  focusWizardNonce?: number;
  dayStartTime?: string;
  dayEndTime?: string;
  onRoutePreviewChange?: (preview: {
    activeDayIndex: number;
    itinerary: Itinerary;
    candidates: PlaceCandidate[];
    routeLegs: RouteLeg[];
  } | null) => void;
}

export function GroundedPlannerPanel({
  initialOrigin = '',
  initialDestination = '',
  initialStartDate = '',
  initialEndDate = '',
  initialDurationDays,
  initialTravellers,
  initialInterests = [],
  initialTransport = '',
  initialBudgetPerPersonInr = null,
  hasExistingStops = false,
  focusWizardNonce = 0,
  dayStartTime = '08:00',
  dayEndTime = '20:30',
  onRoutePreviewChange,
}: GroundedPlannerPanelProps) {
  const [wizardOpen, setWizardOpen] = useState(!hasExistingStops);
  const [activeStep, setActiveStep] = useState<WizardStep>(1);
  const wizardSectionRef = useRef<HTMLElement | null>(null);
  const originInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusWizardNonce) return;
    setWizardOpen(true);
    setActiveStep(1);
    setExtraDestinations([]);
    setDraft((prev) => ({
      ...prev,
      origin: '',
      destinationOrRegion: '',
    }));
    const timer = window.setTimeout(() => {
      wizardSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
      originInputRef.current?.focus({preventScroll: true});
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusWizardNonce]);

  const [draft, setDraft] = useState<GroundedAiPlanDraft>({
    origin: initialOrigin,
    destinationOrRegion: initialDestination,
    startDate: initialStartDate,
    endDate: initialEndDate,
    durationDays: initialDurationDays ? String(initialDurationDays) : '',
    travellersCount: initialTravellers ? String(initialTravellers) : '',
    interestsText: initialInterests.join(', '),
    travelStyle: '',
    transportPreference: initialTransport,
    budgetPerPersonInr:
      typeof initialBudgetPerPersonInr === 'number' && Number.isFinite(initialBudgetPerPersonInr)
        ? String(Math.round(initialBudgetPerPersonInr))
        : '',
  });

  // Step 1 GPS state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  // Step 2 multi-stop destinations
  const [extraDestinations, setExtraDestinations] = useState<string[]>([]);
  const [newDestInput, setNewDestInput] = useState('');

  // Step 3 discovered candidates + checkbox selection + quick custom stop
  const [candidates, setCandidates] = useState<GroundedDiscoveryCandidate[]>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Set<string>>(() => new Set());
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryWarnings, setDiscoveryWarnings] = useState<string[]>([]);
  const [discoveryAttribution, setDiscoveryAttribution] = useState<string[]>([]);
  const [customPlaceName, setCustomPlaceName] = useState('');
  const [customPlaceCategory, setCustomPlaceCategory] = useState('Custom Stop');

  // Step 4 generated itinerary & scheduling state
  const [scheduleResult, setScheduleResult] = useState<ItineraryScheduleResult | null>(null);
  const [activeDayIndex, setActiveDayIndex] = useState(1);
  const [providerMeta, setProviderMeta] = useState<{
    provider: string;
    model: string;
    attribution: string[];
    warnings: string[];
  } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [budgetOverrides, setBudgetOverrides] = useState<BudgetAssumptionOverrides>({});

  // Step 4 manual stop addition
  const [manualStopName, setManualStopName] = useState('');
  const [manualStopDuration, setManualStopDuration] = useState('90');
  const [manualStopNotes, setManualStopNotes] = useState('');

  const allDestinationQueries = useMemo(() => {
    const primary = draft.destinationOrRegion.trim();
    const list: string[] = [];
    const seen = new Set<string>();
    for (const item of [primary, ...extraDestinations]) {
      const clean = item.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(clean);
    }
    return list;
  }, [draft.destinationOrRegion, extraDestinations]);

  const combinedDestinationLabel = useMemo(
    () => allDestinationQueries.join(', '),
    [allDestinationQueries],
  );

  const evaluation = useMemo(
    () =>
      evaluateTripRequestDraft({
        ...draft,
        destinationOrRegion: combinedDestinationLabel || draft.destinationOrRegion,
      }),
    [draft, combinedDestinationLabel],
  );

  const activeInterests = useMemo(
    () => parseInterestsList(draft.interestsText),
    [draft.interestsText],
  );

  const candidateById = useMemo(
    () => new Map(candidates.map((item) => [item.id, item])),
    [candidates],
  );

  const publishSchedule = (
    nextResult: ItineraryScheduleResult,
    nextCandidates: GroundedDiscoveryCandidate[],
    nextDayIndex: number,
  ) => {
    setScheduleResult(nextResult);
    setActiveDayIndex(nextDayIndex);
    onRoutePreviewChange?.({
      activeDayIndex: nextDayIndex,
      itinerary: nextResult.itinerary,
      candidates: nextCandidates,
      routeLegs: nextResult.itinerary.routeLegs,
    });
  };

  // Step 1: GPS current location capture (zero-cost browser geolocation, no paid reverse geocoding)
  const handleUseMyGps = () => {
    setGpsStatus(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Location services are not supported in this browser. Enter your starting city manually.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(4);
        const lng = position.coords.longitude.toFixed(4);
        setDraft((p) => ({...p, origin: `${lat}, ${lng} (GPS)`}));
        setGpsStatus('Current location captured via GPS. Edit anytime if you prefer a city name.');
        setGpsLoading(false);
      },
      (error) => {
        setGpsLoading(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGpsStatus('Location permission was denied. Please enter your starting city manually.');
        } else if (error.code === error.TIMEOUT) {
          setGpsStatus('Location lookup timed out. Please try again or enter your starting city manually.');
        } else {
          setGpsStatus('Unable to detect your location right now. Please enter your starting city manually.');
        }
      },
      {enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000},
    );
  };

  // Step 2: multi-stop destinations & interest toggles
  const handleAddExtraDestination = () => {
    const clean = newDestInput.trim();
    if (!clean) return;
    if (allDestinationQueries.some((d) => d.toLowerCase() === clean.toLowerCase())) {
      setNewDestInput('');
      return;
    }
    setExtraDestinations((prev) => [...prev, clean]);
    setNewDestInput('');
  };

  const handleToggleInterestChip = (chip: string) => {
    const exists = activeInterests.some((i) => i.toLowerCase() === chip.toLowerCase());
    const next = exists
      ? activeInterests.filter((i) => i.toLowerCase() !== chip.toLowerCase())
      : [...activeInterests, chip];
    setDraft((p) => ({...p, interestsText: next.join(', ')}));
  };

  // Step 3: Suggest Places (GET /api/places/discover for primary + extra destinations)
  const handleSuggestPlaces = async () => {
    setPlanError(null);
    setStatusMessage(null);
    if (allDestinationQueries.length === 0) {
      setPlanError('Enter at least one destination in Step 2 before requesting place suggestions.');
      setActiveStep(2);
      return;
    }
    setIsDiscovering(true);
    try {
      const mergedById = new Map<string, GroundedDiscoveryCandidate>();
      const warningsSet = new Set<string>();
      const attrSet = new Set<string>();

      for (const query of allDestinationQueries.slice(0, 4)) {
        const res = await discoverTripCandidates({query, limit: 15, radiusKm: 25});
        res.warnings.forEach((w) => warningsSet.add(w));
        res.attribution.forEach((a) => attrSet.add(a));
        for (const candidate of res.candidates) {
          if (!mergedById.has(candidate.id)) {
            mergedById.set(candidate.id, candidate);
          }
        }
      }

      // Preserve any previously added manual custom candidates
      for (const existing of candidates) {
        if (existing.source === 'manual' && !mergedById.has(existing.id)) {
          mergedById.set(existing.id, existing);
        }
      }

      const nextCandidates = Array.from(mergedById.values());
      setCandidates(nextCandidates);
      setDiscoveryWarnings(Array.from(warningsSet));
      setDiscoveryAttribution(Array.from(attrSet));
      setSelectedCandidateIds(new Set(nextCandidates.map((c) => c.id)));
      setStatusMessage(
        nextCandidates.length > 0
          ? `Found ${nextCandidates.length} place suggestion${nextCandidates.length === 1 ? '' : 's'}. Check or uncheck stops to include in your itinerary.`
          : 'No places were returned for these destinations. Add custom stops or adjust your destination name.',
      );
    } catch (error) {
      setPlanError(
        error instanceof Error
          ? error.message
          : 'Place suggestions are temporarily unavailable. You can add custom stops manually.',
      );
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleToggleCandidate = (id: string) => {
    setSelectedCandidateIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddCustomSuggestedPlace = () => {
    const name = customPlaceName.trim();
    if (!name) return;
    const id = makeManualId('manual-place');
    const customCandidate: GroundedDiscoveryCandidate = {
      id,
      source: 'manual',
      sourceId: id,
      name,
      lat: 20.5937,
      lon: 78.9629,
      category: customPlaceCategory.trim() || 'Custom Stop',
      attribution: 'User-entered custom stop (coordinates unverified)',
      verifiedHours: null,
      estimatedTicketInr: null,
      confidence: 0,
      provenance: 'unverified',
      sourceIds: [id],
    };
    setCandidates((prev) => [customCandidate, ...prev]);
    setSelectedCandidateIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setCustomPlaceName('');
    setStatusMessage(`Added custom place "${name}" and selected it for your itinerary.`);
  };

  // Step 4: Build My Itinerary (POST /api/itinerary/generate)
  const handleBuildItinerary = async () => {
    setPlanError(null);
    setStatusMessage(null);
    if (!evaluation.tripRequest) {
      setPlanError('Complete all required trip fields before building your itinerary.');
      return;
    }

    setIsGenerating(true);
    try {
      const chosenCandidates = candidates.filter((c) => selectedCandidateIds.has(c.id));
      if (chosenCandidates.length > 0) {
        const itineraryResult = await generateGroundedItinerary({
          tripRequest: evaluation.tripRequest,
          candidates: chosenCandidates,
          dayStartTime,
          dayEndTime,
        });
        setProviderMeta({
          provider: itineraryResult.provider,
          model: itineraryResult.model,
          attribution: discoveryAttribution,
          warnings: [...new Set([...discoveryWarnings, ...itineraryResult.envelope.warnings])],
        });
        publishSchedule(itineraryResult.schedule, candidates, 1);
        setActiveStep(4);
        setWizardOpen(false);
        setStatusMessage(
          `Built ${itineraryResult.schedule.itinerary.days.length}-day itinerary using ${chosenCandidates.length} selected place${chosenCandidates.length === 1 ? '' : 's'} (provider: ${itineraryResult.provider}).`,
        );
      } else {
        const result = await runGroundedAiAutoPlan({
          tripRequest: evaluation.tripRequest,
          dayStartTime,
          dayEndTime,
        });
        setCandidates(result.candidates);
        setSelectedCandidateIds(new Set(result.candidates.map((c) => c.id)));
        setDiscoveryAttribution(result.discovery.attribution);
        setDiscoveryWarnings(result.discovery.warnings);
        setProviderMeta({
          provider: result.itineraryResult.provider,
          model: result.itineraryResult.model,
          attribution: result.discovery.attribution,
          warnings: result.warnings,
        });
        publishSchedule(result.itineraryResult.schedule, result.candidates, 1);
        setActiveStep(4);
        setWizardOpen(false);
        setStatusMessage(
          `Built ${result.itineraryResult.schedule.itinerary.days.length}-day itinerary from ${result.candidates.length} discovered place${result.candidates.length === 1 ? '' : 's'} (provider: ${result.itineraryResult.provider}).`,
        );
      }
    } catch (error) {
      setPlanError(
        error instanceof Error
          ? error.message
          : 'Could not build itinerary right now. You can start a Manual Plan below.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartManualPlan = () => {
    setPlanError(null);
    setStatusMessage(null);
    if (!evaluation.tripRequest) {
      setPlanError('Complete all required trip fields before initializing Manual Plan.');
      return;
    }
    const baseItinerary = buildEmptyManualItinerary(evaluation.tripRequest);
    const recomputed = recomputeItinerarySchedule(baseItinerary, candidates, {
      dayStartTime,
      dayEndTime,
    });
    setProviderMeta({
      provider: 'manual',
      model: 'manual-builder',
      attribution: [],
      warnings: [
        ...(evaluation.tripRequest.missingFields.length > 0
          ? [`Missing optional inputs remain explicit: ${evaluation.tripRequest.missingFields.join(', ')}.`]
          : []),
        'Manual stops have unverified opening hours, fares, and road ETAs unless verified separately.',
      ],
    });
    publishSchedule(recomputed, candidates, 1);
    setActiveStep(4);
    setWizardOpen(false);
    setStatusMessage(`Started ${recomputed.itinerary.days.length}-day Manual Plan.`);
  };

  const runScheduleMutation = (
    fn: (current: Itinerary) => ItineraryScheduleResult,
    successNote: string,
    nextDayIndex = activeDayIndex,
  ) => {
    if (!scheduleResult) return;
    try {
      const updated = fn(scheduleResult.itinerary);
      const boundedDay = updated.itinerary.days.some((d) => d.dayIndex === nextDayIndex)
        ? nextDayIndex
        : updated.itinerary.days[0]?.dayIndex ?? 1;
      publishSchedule(updated, candidates, boundedDay);
      setPlanError(null);
      setStatusMessage(successNote);
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : 'Unable to update itinerary schedule.');
    }
  };

  const handleAddCandidateToDay = (candidate: GroundedDiscoveryCandidate) => {
    if (!scheduleResult) return;
    const stop: ItineraryStop = {
      id: makeManualId('manual-stop'),
      placeCandidateId: candidate.id,
      name: candidate.name,
      dayIndex: activeDayIndex,
      order: 1,
      timeWindow: null,
      mealWindow: null,
      visitDurationMin: 90,
      notes: [
        candidate.verifiedHours ? `Hours: ${candidate.verifiedHours}` : 'Opening hours unverified.',
        candidate.estimatedTicketInr !== null
          ? `Estimated ticket: ₹${candidate.estimatedTicketInr} (estimate).`
          : 'Ticket fare unavailable.',
      ],
      isUserEdited: true,
      provenance: candidate.source,
      sourceIds: candidate.sourceIds?.length ? candidate.sourceIds : [candidate.sourceId],
    };
    runScheduleMutation(
      (current) => addStopToDay(current, activeDayIndex, stop, candidates, undefined, {dayStartTime, dayEndTime}),
      `Added "${candidate.name}" to Day ${activeDayIndex} and recomputed straight-line schedule.`,
    );
  };

  const handleAddManualStop = () => {
    if (!scheduleResult) return;
    const name = manualStopName.trim();
    if (!name) {
      setPlanError('Enter a stop name before adding a manual stop.');
      return;
    }
    const parsedDuration = Math.max(15, Math.min(720, Math.round(Number(manualStopDuration) || 90)));
    const noteText = manualStopNotes.trim();
    const stop: ItineraryStop = {
      id: makeManualId('manual-stop'),
      placeCandidateId: null,
      name,
      dayIndex: activeDayIndex,
      order: 1,
      timeWindow: null,
      mealWindow: null,
      visitDurationMin: parsedDuration,
      notes: noteText
        ? [noteText, 'Manual stop: hours, fare, and road ETA are unverified.']
        : ['Manual stop: hours, fare, and road ETA are unverified.'],
      isUserEdited: true,
      provenance: 'manual',
      sourceIds: [`manual:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`],
    };
    runScheduleMutation(
      (current) => addStopToDay(current, activeDayIndex, stop, candidates, undefined, {dayStartTime, dayEndTime}),
      `Added manual stop "${name}" to Day ${activeDayIndex}.`,
    );
    setManualStopName('');
    setManualStopNotes('');
  };

  const handleRecomputeSchedule = () => {
    if (!scheduleResult) return;
    runScheduleMutation(
      (current) => recomputeItinerarySchedule(current, candidates, {dayStartTime, dayEndTime}),
      'Schedule recomputed using zero-cost straight-line estimates (road ETAs remain unverified).',
    );
  };

  const currentDay =
    scheduleResult?.itinerary.days.find((d) => d.dayIndex === activeDayIndex) ??
    scheduleResult?.itinerary.days[0];
  const currentDayTotals = scheduleResult?.dayTotals.find((d) => d.dayIndex === currentDay?.dayIndex);
  const currentDayStops = useMemo(() => {
    if (!scheduleResult || !currentDay) return [];
    const byId = new Map(scheduleResult.itinerary.stops.map((s) => [s.id, s]));
    return currentDay.stopIds.map((id) => byId.get(id)).filter((s): s is ItineraryStop => Boolean(s));
  }, [scheduleResult, currentDay]);

  const missingFieldsBanner = (evaluation.requiredMissing.length > 0 ||
    evaluation.optionalMissing.length > 0 ||
    evaluation.invalidFields.length > 0) && (
    <div
      data-testid="stage6-missing-fields"
      role="status"
      className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3.5 text-xs space-y-1.5"
    >
      {evaluation.requiredMissing.length > 0 && (
        <p className="text-[var(--text-primary)]">
          <strong className="font-semibold">Missing required fields:</strong>{' '}
          <span className="font-mono-tabular">{evaluation.requiredMissing.join(', ')}</span>
        </p>
      )}
      {evaluation.optionalMissing.length > 0 && (
        <p className="text-[var(--text-secondary)]">
          <strong className="font-semibold">Unprovided optional fields (kept explicit):</strong>{' '}
          <span className="font-mono-tabular">{evaluation.optionalMissing.join(', ')}</span>
        </p>
      )}
      {evaluation.invalidFields.length > 0 && (
        <p className="text-red-700 dark:text-red-200">
          <strong className="font-semibold">Check format:</strong>{' '}
          <span>{evaluation.invalidFields.join('; ')}</span>
        </p>
      )}
    </div>
  );

  return (
    <section
      ref={wizardSectionRef}
      aria-label="4-Step Guided Trip Wizard"
      data-testid="stage6-grounded-planner"
      className="space-y-5 scroll-mt-24"
    >
      <GlassPanel variant="medium" goldBorder className="space-y-5">
        {/* Top Bar with Edit Trip Setup toggle when collapsed */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Guided 4-Step Trip Wizard · ₹0 Zero-Cost Policy</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {wizardOpen ? 'Plan Your Trip Step by Step' : 'Grounded Trip Setup'}
            </h2>
            {!wizardOpen && (
              <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
                {draft.origin || 'Origin not set'} → {combinedDestinationLabel || 'Destination not set'}
                {draft.durationDays ? ` · ${draft.durationDays}d` : ''}
                {draft.travellersCount ? ` · ${draft.travellersCount} travellers` : ''}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setWizardOpen((v) => !v)}
            aria-expanded={wizardOpen}
            className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{wizardOpen ? 'Hide Trip Setup' : 'Edit Trip Setup'}</span>
          </button>
        </div>

        {/* Collapsible 4-Step Wizard Body */}
        {wizardOpen && (
          <div className="space-y-5">
            {/* Step Progress Tabs */}
            <div
              role="tablist"
              aria-label="Trip planning wizard steps"
              className="grid grid-cols-2 lg:grid-cols-4 gap-2"
            >
              {WIZARD_STEPS.map((step) => {
                const active = activeStep === step.id;
                const completed = step.id < activeStep;
                return (
                  <button
                    key={step.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveStep(step.id)}
                    className={`min-h-[54px] rounded-xl px-3.5 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      active
                        ? 'aevyra-gold-btn border-transparent'
                        : 'aevyra-glass-inner border-[var(--glass-border)] text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <span className="font-mono-tabular">
                        {completed && !active ? '✓' : `${step.id}.`}
                      </span>
                      <span className="truncate">{step.title}</span>
                    </span>
                    <span
                      className={`block text-[10px] mt-0.5 truncate ${
                        active ? 'opacity-85' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {step.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* STEP 1: Start & Basics */}
            {activeStep === 1 && (
              <div data-testid="wizard-step-1" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                  <div className="space-y-3 md:col-span-2">
                    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2.5 items-end">
                      <div className="space-y-1.5">
                        <label htmlFor="wizard-origin" className="font-semibold text-[var(--text-secondary)] block">
                          Current Location / Starting Point *
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            ref={originInputRef}
                            id="wizard-origin"
                            type="text"
                            value={draft.origin}
                            onChange={(e) => setDraft((p) => ({...p, origin: e.target.value}))}
                            placeholder="e.g., Hyderabad, Bengaluru, Delhi"
                            aria-label="Trip origin"
                            className={`${GLASS_INPUT_CLASS} min-h-[44px] flex-1`}
                          />
                          <button
                            type="button"
                            onClick={handleUseMyGps}
                            disabled={gpsLoading}
                            className="min-h-[44px] px-4 py-2 rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                          >
                            {gpsLoading ? (
                              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
                            ) : (
                              <LocateFixed className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                            )}
                            <span>Use My GPS</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex lg:justify-center">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              origin: p.destinationOrRegion,
                              destinationOrRegion: p.origin,
                            }))
                          }
                          aria-label="Swap current location and destination"
                          title="Swap current location and destination"
                          className="min-h-[44px] min-w-[44px] px-3 rounded-xl aevyra-glass-inner border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                        >
                          <ArrowRightLeft className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                          <span className="lg:sr-only">Swap</span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="wizard-destination" className="font-semibold text-[var(--text-secondary)] block">
                          Destination *
                        </label>
                        <input
                          id="wizard-destination"
                          type="text"
                          value={draft.destinationOrRegion}
                          onChange={(e) => setDraft((p) => ({...p, destinationOrRegion: e.target.value}))}
                          placeholder="e.g., Jaipur, Manali, Bhadrachalam"
                          aria-label="Destination"
                          className={`${GLASS_INPUT_CLASS} min-h-[44px] w-full`}
                        />
                      </div>
                    </div>
                    {gpsStatus && (
                      <p role="status" className="text-[11px] text-[var(--text-secondary)]">
                        {gpsStatus}
                      </p>
                    )}
                  </div>

                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Duration (days) *
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={draft.durationDays}
                      onChange={(e) => setDraft((p) => ({...p, durationDays: e.target.value}))}
                      placeholder="Enter days (1–60)"
                      aria-label="Trip duration in days"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Travellers *
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={draft.travellersCount}
                      onChange={(e) => setDraft((p) => ({...p, travellersCount: e.target.value}))}
                      placeholder="Enter count (1–100)"
                      aria-label="Number of travellers"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Start Date (optional)
                    </span>
                    <input
                      type="date"
                      value={draft.startDate}
                      onChange={(e) => {
                        const startDate = e.target.value;
                        const computed = diffDaysInclusive(startDate, draft.endDate);
                        setDraft((p) => ({
                          ...p,
                          startDate,
                          durationDays: computed ? String(computed) : p.durationDays,
                        }));
                      }}
                      aria-label="Optional start date"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      End Date (optional)
                    </span>
                    <input
                      type="date"
                      min={draft.startDate || undefined}
                      value={draft.endDate}
                      onChange={(e) => {
                        const endDate = e.target.value;
                        const computed = diffDaysInclusive(draft.startDate, endDate);
                        setDraft((p) => ({
                          ...p,
                          endDate,
                          durationDays: computed ? String(computed) : p.durationDays,
                        }));
                      }}
                      aria-label="Optional end date"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                  </label>

                  <label className="space-y-1.5 block md:col-span-2">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Preferred Transport *
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {TRANSPORT_PREFERENCES.map((mode) => {
                        const active = draft.transportPreference === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDraft((p) => ({...p, transportPreference: mode}))}
                            className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                              active
                                ? 'aevyra-gold-btn'
                                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </label>
                </div>

                {missingFieldsBanner}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>Next: Destinations &amp; Style</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: Destinations & Style */}
            {activeStep === 2 && (
              <div data-testid="wizard-step-2" className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Primary Next Destination *
                    </span>
                    <input
                      type="text"
                      value={draft.destinationOrRegion}
                      onChange={(e) => setDraft((p) => ({...p, destinationOrRegion: e.target.value}))}
                      placeholder="e.g., Jaipur, Manali, Munnar"
                      aria-label="Trip destination or region"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Add Extra Stop / City (optional)
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newDestInput}
                        onChange={(e) => setNewDestInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddExtraDestination();
                          }
                        }}
                        placeholder="e.g., Pushkar, Udaipur"
                        aria-label="Add additional destination"
                        className={`${GLASS_INPUT_CLASS} min-h-[44px] flex-1`}
                      />
                      <button
                        type="button"
                        onClick={handleAddExtraDestination}
                        className="min-h-[44px] px-3.5 rounded-xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>

                {allDestinationQueries.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {allDestinationQueries.map((dest, idx) => (
                      <span
                        key={dest}
                        className="min-h-[36px] pl-3 pr-2 py-1 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] inline-flex items-center gap-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <span>{idx === 0 ? `Primary: ${dest}` : dest}</span>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExtraDestinations((prev) => prev.filter((item) => item !== dest))
                            }
                            aria-label={`Remove ${dest}`}
                            className="w-6 h-6 rounded-full hover:bg-[var(--glass-light)] flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <span className="font-semibold text-[var(--text-secondary)] block">
                    Interests * (select chips or type custom)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {INTEREST_CHIPS.map((chip) => {
                      const active = activeInterests.some((i) => i.toLowerCase() === chip.toLowerCase());
                      return (
                        <button
                          key={chip}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleInterestChip(chip)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                            active
                              ? 'aevyra-gold-btn font-semibold'
                              : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={draft.interestsText}
                    onChange={(e) => setDraft((p) => ({...p, interestsText: e.target.value}))}
                    placeholder="Comma-separated interests (e.g., heritage, local food)"
                    aria-label="Trip interests"
                    className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Travel Style *
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {TRAVEL_STYLES.map((style) => {
                        const active = draft.travelStyle === style;
                        return (
                          <button
                            key={style}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDraft((p) => ({...p, travelStyle: style}))}
                            className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                              active
                                ? 'aevyra-gold-btn font-semibold'
                                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {style}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="space-y-1.5 block">
                    <span className="font-semibold text-[var(--text-secondary)] block">
                      Target Budget / Person (INR, optional)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={draft.budgetPerPersonInr}
                      onChange={(e) => setDraft((p) => ({...p, budgetPerPersonInr: e.target.value}))}
                      placeholder="Leave blank if undecided"
                      aria-label="Target budget per person in INR"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Estimates only — not guaranteed achievable. Blank stays Unavailable (never ₹0).
                    </span>
                  </label>
                </div>

                {missingFieldsBanner}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>Next: AI Location Suggestions</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: AI Location Suggestions */}
            {activeStep === 3 && (
              <div data-testid="wizard-step-3" className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Discover real places for: {combinedDestinationLabel || 'No destination entered yet'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Uses zero-cost OpenStreetMap discovery (`GET /api/places/discover`). Select the places to include in Step 4.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isDiscovering}
                    onClick={() => void handleSuggestPlaces()}
                    className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    {isDiscovering ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Compass className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{isDiscovering ? 'Suggesting Places...' : 'Suggest Places'}</span>
                  </button>
                </div>

                {discoveryWarnings.length > 0 && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-[11px] text-[var(--text-secondary)] space-y-1">
                    {discoveryWarnings.map((w) => (
                      <p key={w}>• {w}</p>
                    ))}
                  </div>
                )}

                {/* Quick + Add Custom Stop */}
                <div className="rounded-xl aevyra-glass-inner p-3.5 border border-[var(--glass-border)] space-y-2">
                  <p className="font-semibold text-[var(--text-primary)]">+ Add Custom Stop</p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={customPlaceName}
                      onChange={(e) => setCustomPlaceName(e.target.value)}
                      placeholder="Custom place or cafe name"
                      aria-label="Custom place name"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] sm:col-span-2`}
                    />
                    <input
                      type="text"
                      value={customPlaceCategory}
                      onChange={(e) => setCustomPlaceCategory(e.target.value)}
                      placeholder="Category"
                      aria-label="Custom place category"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSuggestedPlace}
                      className="min-h-[44px] px-3 rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] font-semibold text-[var(--accent-text)] inline-flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Stop</span>
                    </button>
                  </div>
                </div>

                {/* Checkable Discovered Place Cards */}
                {candidates.length === 0 ? (
                  <div className="rounded-xl aevyra-glass-inner border border-dashed border-[var(--glass-border)] p-6 text-center text-[var(--text-muted)]">
                    Click &ldquo;Suggest Places&rdquo; to load candidates, or continue to Step 4 to auto-discover during generation.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span className="font-mono-tabular">
                        {selectedCandidateIds.size} of {candidates.length} selected
                      </span>
                      {discoveryAttribution.length > 0 && (
                        <span>{discoveryAttribution.join(' | ')}</span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                      {candidates.map((candidate) => {
                        const checked = selectedCandidateIds.has(candidate.id);
                        const verification = getCandidateVerificationSummary(candidate);
                        return (
                          <button
                            key={candidate.id}
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => handleToggleCandidate(candidate.id)}
                            className={`min-h-[64px] rounded-xl p-3 text-left border flex items-start gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                              checked
                                ? 'aevyra-glass-inner border-[var(--primary)] bg-[var(--glass-surface)]'
                                : 'aevyra-glass-inner border-[var(--glass-border)] opacity-80 hover:opacity-100'
                            }`}
                          >
                            <span
                              className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'aevyra-gold-btn border-transparent'
                                  : 'border-[var(--glass-border)] text-transparent'
                              }`}
                              aria-hidden="true"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0 space-y-1">
                              <p className="font-semibold text-[var(--text-primary)] truncate">
                                {candidate.name}
                              </p>
                              <p className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                                {candidate.category} · {candidate.source}
                              </p>
                              <p className="text-[10px] font-mono-tabular text-amber-700 dark:text-amber-300">
                                verificationStatus: {verification.hoursStatus} · {verification.fareLabel} · isEstimate: true
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep(4)}
                    className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>Next: Full Itinerary</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: Full Itinerary Trigger */}
            {activeStep === 4 && (
              <div data-testid="wizard-step-4" className="space-y-4 text-xs">
                <div className="rounded-xl aevyra-glass-inner p-4 border border-[var(--glass-border)] grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular">
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] block">Origin</span>
                    <span className="font-semibold text-[var(--text-primary)]">{draft.origin || 'Missing'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] block">Destinations</span>
                    <span className="font-semibold text-[var(--text-primary)] truncate block">
                      {combinedDestinationLabel || 'Missing'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] block">Span &amp; Group</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {draft.durationDays || '?'}d · {draft.travellersCount || '?'} pax
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] block">Selected Places</span>
                    <span className="font-semibold text-[var(--accent-text)]">
                      {selectedCandidateIds.size} selected
                    </span>
                  </div>
                </div>

                {missingFieldsBanner}

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveStep(3)}
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleStartManualPlan}
                      className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <Plus className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>Start Manual Plan</span>
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => void handleBuildItinerary()}
                      className="aevyra-gold-btn min-h-[44px] px-6 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      {isGenerating ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{isGenerating ? 'Building Itinerary...' : 'Build My Itinerary'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Global Error & Status Feedback */}
        {planError && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/50 bg-red-500/12 p-3 text-xs text-red-700 dark:text-red-200 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{planError}</span>
          </div>
        )}
        {statusMessage && !planError && (
          <div
            role="status"
            className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3 text-xs text-[var(--text-primary)] flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Provenance & Attribution Banner */}
        {providerMeta && (
          <div className="rounded-xl aevyra-glass-inner p-3 space-y-1 text-[11px] text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>Source provider: {providerMeta.provider}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">model: {providerMeta.model}</span>
              {providerMeta.attribution.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{providerMeta.attribution.join(' | ')}</span>
                </>
              )}
            </p>
            {providerMeta.warnings.map((warning) => (
              <p key={warning} className="text-[var(--text-muted)]">• {warning}</p>
            ))}
          </div>
        )}

        {/* Built Schedule Workspace: Day Tabs, Timeline Controls & Stage6BudgetPanel */}
        {scheduleResult && (
          <div className="space-y-4 pt-2 border-t border-[var(--glass-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Grounded planner day tabs">
                {scheduleResult.itinerary.days.map((day) => {
                  const active = day.dayIndex === currentDay?.dayIndex;
                  return (
                    <button
                      key={day.dayIndex}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setActiveDayIndex(day.dayIndex);
                        onRoutePreviewChange?.({
                          activeDayIndex: day.dayIndex,
                          itinerary: scheduleResult.itinerary,
                          candidates,
                          routeLegs: scheduleResult.itinerary.routeLegs,
                        });
                      }}
                      className={`min-h-[44px] px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                        active
                          ? 'aevyra-gold-btn'
                          : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Day {day.dayIndex}</span>
                      <span className="font-mono-tabular opacity-80">({day.stopIds.length})</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRecomputeSchedule}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Recompute Schedule</span>
                </button>
                {onRoutePreviewChange && (
                  <button
                    type="button"
                    onClick={() => onRoutePreviewChange(null)}
                    className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    Reset Map
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7 space-y-4 min-w-0">
                {currentDayTotals && (
                  <div className="rounded-xl aevyra-glass-inner px-3.5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-[var(--text-secondary)]">
                    <span>{currentDayTotals.stopCount} stops</span>
                    <span aria-hidden="true">·</span>
                    <span>{currentDayTotals.visitDurationMin} min visit</span>
                    <span aria-hidden="true">·</span>
                    <span>~{currentDayTotals.estimatedTravelDurationMin} min straight-line est.</span>
                    <span aria-hidden="true">·</span>
                    <span>{currentDayTotals.straightLineDistanceKm} km straight-line</span>
                    {currentDayTotals.unverifiedLegCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600 dark:text-amber-300 font-semibold">
                          {currentDayTotals.unverifiedLegCount} unverified leg{currentDayTotals.unverifiedLegCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                    {currentDayTotals.hasScheduleOverflow && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-red-600 dark:text-red-300 font-semibold">
                          Exceeds daily window ({dayEndTime})
                        </span>
                      </>
                    )}
                  </div>
                )}

                {currentDayStops.length === 0 ? (
                  <div className="rounded-xl aevyra-glass-inner border-dashed border border-[var(--glass-border)] p-6 text-center text-xs text-[var(--text-muted)]">
                    No stops on Day {currentDay?.dayIndex ?? activeDayIndex} yet. Add a discovered place or a manual stop below.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {currentDayStops.map((stop, idx) => {
                      const candidate = stop.placeCandidateId ? candidateById.get(stop.placeCandidateId) : undefined;
                      const verification = getCandidateVerificationSummary(candidate);
                      const legFromPrev = idx > 0
                        ? scheduleResult.itinerary.routeLegs.find(
                            (leg) => leg.fromStopId === currentDayStops[idx - 1].id && leg.toStopId === stop.id,
                          )
                        : undefined;
                      const legMeta = legFromPrev ? describeRouteLeg(legFromPrev) : null;

                      return (
                        <div key={stop.id} className="space-y-2">
                          {legMeta && (
                            <div className="flex items-center gap-2 pl-4 text-[11px] text-[var(--text-muted)]">
                              <Route className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                              <span className={legMeta.kind === 'verified' ? 'text-[var(--text-secondary)]' : 'text-amber-700 dark:text-amber-300'}>
                                {legMeta.label}
                              </span>
                            </div>
                          )}

                          <div className="rounded-xl aevyra-glass-inner border border-[var(--glass-border)] p-3.5 space-y-3 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <p className="font-mono-tabular text-[11px] text-[var(--accent-text)]">
                                  Stop {idx + 1} · {stop.timeWindow ? `${stop.timeWindow.start}–${stop.timeWindow.end}` : 'Time unscheduled'} · provenance: {stop.provenance}
                                </p>
                                <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                                  {stop.name}
                                </h4>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono-tabular">
                                  <span className="text-[var(--text-secondary)]">
                                    verificationStatus: {verification.hoursStatus}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[var(--text-secondary)]">{verification.hoursLabel}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700 dark:text-amber-300">
                                    {verification.fareLabel} · isEstimate: true
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    runScheduleMutation(
                                      (current) => reorderStopsWithinDay(current, stop.dayIndex, idx, idx - 1, candidates, {dayStartTime, dayEndTime}),
                                      `Moved "${stop.name}" earlier in Day ${stop.dayIndex}.`,
                                    )
                                  }
                                  aria-label={`Move ${stop.name} up`}
                                  className="min-h-[44px] min-w-[44px] rounded-full aevyra-glass-inner flex items-center justify-center disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === currentDayStops.length - 1}
                                  onClick={() =>
                                    runScheduleMutation(
                                      (current) => reorderStopsWithinDay(current, stop.dayIndex, idx, idx + 1, candidates, {dayStartTime, dayEndTime}),
                                      `Moved "${stop.name}" later in Day ${stop.dayIndex}.`,
                                    )
                                  }
                                  aria-label={`Move ${stop.name} down`}
                                  className="min-h-[44px] min-w-[44px] rounded-full aevyra-glass-inner flex items-center justify-center disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    runScheduleMutation(
                                      (current) => removeStop(current, stop.id, candidates, {dayStartTime, dayEndTime}),
                                      `Removed "${stop.name}" from itinerary.`,
                                    )
                                  }
                                  aria-label={`Remove ${stop.name}`}
                                  className="min-h-[44px] min-w-[44px] rounded-full aevyra-glass-inner text-red-600 dark:text-red-300 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[var(--glass-border)]">
                              <label className="space-y-1 block">
                                <span className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                                  <span>Visit duration (min)</span>
                                </span>
                                <input
                                  type="number"
                                  min={15}
                                  max={720}
                                  step={15}
                                  value={stop.visitDurationMin}
                                  aria-label={`Duration in minutes for ${stop.name}`}
                                  onChange={(e) => {
                                    const nextDur = Math.max(1, Math.min(1440, Math.round(Number(e.target.value) || 60)));
                                    runScheduleMutation(
                                      (current) => updateStopDetails(current, stop.id, {visitDurationMin: nextDur}, candidates, {dayStartTime, dayEndTime}),
                                      `Updated duration for "${stop.name}" to ${nextDur} min.`,
                                    );
                                  }}
                                  className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-2.5 text-xs font-mono-tabular`}
                                />
                              </label>

                              <label className="space-y-1 block sm:col-span-2">
                                <span className="text-[10px] text-[var(--text-muted)] block">
                                  Notes (one note per line)
                                </span>
                                <textarea
                                  rows={2}
                                  value={stop.notes.join('\n')}
                                  aria-label={`Notes for ${stop.name}`}
                                  onChange={(e) => {
                                    const lines = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20);
                                    runScheduleMutation(
                                      (current) => updateStopDetails(current, stop.id, {notes: lines}, candidates, {dayStartTime, dayEndTime}),
                                      `Updated notes for "${stop.name}".`,
                                    );
                                  }}
                                  className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs resize-none`}
                                />
                              </label>
                            </div>

                            {scheduleResult.itinerary.days.length > 1 && (
                              <label className="inline-flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                                <span>Move to day:</span>
                                <select
                                  value={stop.dayIndex}
                                  aria-label={`Move ${stop.name} to another day`}
                                  onChange={(e) => {
                                    const targetDay = Number(e.target.value);
                                    if (targetDay === stop.dayIndex) return;
                                    runScheduleMutation(
                                      (current) => moveStopAcrossDays(current, stop.id, stop.dayIndex, targetDay, candidates, undefined, {dayStartTime, dayEndTime}),
                                      `Moved "${stop.name}" to Day ${targetDay}.`,
                                      targetDay,
                                    );
                                  }}
                                  className="min-h-[40px] rounded-lg px-2.5 aevyra-glass-inner border border-[var(--glass-border)] text-[var(--text-primary)] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
                                >
                                  {scheduleResult.itinerary.days.map((d) => (
                                    <option key={d.dayIndex} value={d.dayIndex}>Day {d.dayIndex}</option>
                                  ))}
                                </select>
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Manual Stop Form */}
                <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-2.5 border border-[var(--glass-border)]">
                  <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Add Manual Stop to Day {currentDay?.dayIndex ?? activeDayIndex}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                    <input
                      type="text"
                      value={manualStopName}
                      onChange={(e) => setManualStopName(e.target.value)}
                      placeholder="Stop name"
                      aria-label="Manual stop name"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] sm:col-span-2`}
                    />
                    <input
                      type="number"
                      min={15}
                      max={720}
                      step={15}
                      value={manualStopDuration}
                      onChange={(e) => setManualStopDuration(e.target.value)}
                      placeholder="Duration (min)"
                      aria-label="Manual stop duration in minutes"
                      className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                    />
                    <button
                      type="button"
                      onClick={handleAddManualStop}
                      className="aevyra-gold-btn min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Stop</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={manualStopNotes}
                    onChange={(e) => setManualStopNotes(e.target.value)}
                    placeholder="Optional note (e.g., verify opening hours before departure)"
                    aria-label="Manual stop notes"
                    className={`${GLASS_INPUT_CLASS} min-h-[44px] text-xs`}
                  />
                </div>

                {/* Discovered Place Pool */}
                {candidates.length > 0 && (
                  <div className="rounded-xl aevyra-glass-inner p-3.5 space-y-2.5 border border-[var(--glass-border)]">
                    <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>Available Place Suggestions ({candidates.length})</span>
                    </p>
                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {candidates.map((candidate) => {
                        const verification = getCandidateVerificationSummary(candidate);
                        return (
                          <div
                            key={candidate.id}
                            className="rounded-lg bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-semibold text-[var(--text-primary)] truncate">{candidate.name}</p>
                              <p className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                                {candidate.category} · {candidate.source} · {verification.hoursLabel} · {verification.fareLabel}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddCandidateToDay(candidate)}
                              className="min-h-[40px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Add to Day {currentDay?.dayIndex ?? activeDayIndex}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="xl:col-span-5 min-w-0">
                <Stage6BudgetPanel
                  tripRequest={evaluation.tripRequest}
                  itinerary={scheduleResult.itinerary}
                  overrides={budgetOverrides}
                  onChangeOverrides={setBudgetOverrides}
                  missingRequestFields={evaluation.missingFields}
                />
              </div>
            </div>
          </div>
        )}
      </GlassPanel>
    </section>
  );
}

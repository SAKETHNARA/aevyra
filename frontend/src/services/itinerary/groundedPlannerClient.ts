import {
  TRIP_PLANNER_CURRENCY,
  type AiPlannerEnvelope,
  type Itinerary,
  type ItineraryStop,
  type PlaceCandidate,
  type PlannerProvider,
  type RouteLeg,
  type TripDates,
  type TripRequest,
  validateAiPlannerEnvelope,
  validatePlaceCandidate,
  validateTripRequest,
} from '../../../../shared/tripPlannerContracts';
import {
  recomputeItinerarySchedule,
  type ItineraryScheduleResult,
} from '../../../../shared/itineraryScheduling';
import type {TripItinerary} from '../../types';
import {apiUrl} from '../api/apiBaseUrl';
import {getAuthHeaders} from '../api/authHeaders';

export type PlannerVerificationStatus = 'verified' | 'estimated' | 'unverified';

export interface GroundedDiscoveryCandidate extends PlaceCandidate {
  provenance?: PlannerVerificationStatus | 'unavailable';
  sourceIds?: string[];
}

export interface GroundedDiscoveryResponse {
  schemaVersion: string;
  query: string;
  candidates: GroundedDiscoveryCandidate[];
  attribution: string[];
  warnings: string[];
  upstream: {
    nominatim: string;
    overpass: string;
  };
}

export interface GroundedAiPlanDraft {
  origin: string;
  destinationOrRegion: string;
  startDate: string;
  endDate: string;
  durationDays: string;
  travellersCount: string;
  interestsText: string;
  travelStyle: string;
  transportPreference: string;
  budgetPerPersonInr: string;
}

export interface EvaluatedTripRequestResult {
  tripRequest: TripRequest | null;
  requiredMissing: string[];
  optionalMissing: string[];
  invalidFields: string[];
  missingFields: string[];
}

export interface GroundedItineraryResult {
  envelope: AiPlannerEnvelope;
  provider: PlannerProvider;
  model: string;
  schedule: ItineraryScheduleResult;
}

export interface GroundedAutoPlanResult {
  tripRequest: TripRequest;
  discovery: GroundedDiscoveryResponse;
  candidates: GroundedDiscoveryCandidate[];
  itineraryResult: GroundedItineraryResult;
  warnings: string[];
}

export interface StopVerificationSummary {
  hoursStatus: PlannerVerificationStatus;
  hoursLabel: string;
  fareStatus: PlannerVerificationStatus;
  fareLabel: string;
  isEstimate: boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return parsed.toISOString().slice(0, 10) === value;
}

function parsePositiveInt(raw: string, max: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > max) return null;
  return num;
}

function parseNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function parseInterestsList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean.slice(0, 80));
    if (result.length >= 20) break;
  }
  return result;
}

/**
 * Evaluates planner draft inputs without inventing defaults for missing fields.
 * Required contract fields block generation until supplied; optional fields
 * (`dates`, `budgetPerPersonInr`) remain explicitly listed in `missingFields`.
 */
export function evaluateTripRequestDraft(draft: GroundedAiPlanDraft): EvaluatedTripRequestResult {
  const requiredMissing: string[] = [];
  const optionalMissing: string[] = [];
  const invalidFields: string[] = [];

  const origin = draft.origin.trim();
  if (!origin) requiredMissing.push('origin');

  const destinationOrRegion = draft.destinationOrRegion.trim();
  if (!destinationOrRegion) requiredMissing.push('destinationOrRegion');

  const durationRaw = draft.durationDays.trim();
  const durationDays = parsePositiveInt(durationRaw, 60);
  if (!durationRaw) requiredMissing.push('durationDays');
  else if (durationDays === null) invalidFields.push('durationDays (enter 1–60 whole days)');

  const travellersRaw = draft.travellersCount.trim();
  const travellersCount = parsePositiveInt(travellersRaw, 100);
  if (!travellersRaw) requiredMissing.push('travellersCount');
  else if (travellersCount === null) invalidFields.push('travellersCount (enter 1–100 whole travellers)');

  const interests = parseInterestsList(draft.interestsText);
  if (interests.length === 0) requiredMissing.push('interests');

  const travelStyle = draft.travelStyle.trim();
  if (!travelStyle) requiredMissing.push('travelStyle');

  const transportPreference = draft.transportPreference.trim();
  if (!transportPreference) requiredMissing.push('transportPreference');

  const startDate = draft.startDate.trim();
  const endDate = draft.endDate.trim();
  let dates: TripDates | null = null;
  if (!startDate && !endDate) {
    optionalMissing.push('dates');
  } else if (!startDate || !endDate) {
    invalidFields.push('dates (provide both start and end dates, or clear both)');
  } else if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
    invalidFields.push('dates (use valid YYYY-MM-DD dates with return on/after start)');
  } else {
    dates = {startDate, endDate};
  }

  const budgetRaw = draft.budgetPerPersonInr.trim();
  let budgetPerPersonInr: number | null = null;
  if (!budgetRaw) {
    optionalMissing.push('budgetPerPersonInr');
  } else {
    const parsed = parseNonNegativeNumber(budgetRaw);
    if (parsed === null) {
      invalidFields.push('budgetPerPersonInr (enter a non-negative INR amount)');
    } else {
      budgetPerPersonInr = Math.round(parsed);
    }
  }

  const missingFields = [...requiredMissing, ...optionalMissing];
  if (requiredMissing.length > 0 || invalidFields.length > 0 || !durationDays || !travellersCount) {
    return {
      tripRequest: null,
      requiredMissing,
      optionalMissing,
      invalidFields,
      missingFields,
    };
  }

  const validated = validateTripRequest({
    origin,
    destinationOrRegion,
    dates,
    durationDays,
    travellersCount,
    interests,
    travelStyle,
    transportPreference,
    budgetPerPersonInr,
    currency: TRIP_PLANNER_CURRENCY,
    missingFields: optionalMissing,
  });

  if (!validated) {
    return {
      tripRequest: null,
      requiredMissing,
      optionalMissing,
      invalidFields: [...invalidFields, 'tripRequest failed Stage 1 contract validation'],
      missingFields,
    };
  }

  return {
    tripRequest: validated,
    requiredMissing,
    optionalMissing,
    invalidFields,
    missingFields,
  };
}

export function getCandidateVerificationSummary(
  candidate: Pick<PlaceCandidate, 'source' | 'verifiedHours' | 'estimatedTicketInr'> | null | undefined,
): StopVerificationSummary {
  if (!candidate) {
    return {
      hoursStatus: 'unverified',
      hoursLabel: 'Hours unverified',
      fareStatus: 'unverified',
      fareLabel: 'Fare unavailable',
      isEstimate: true,
    };
  }
  const hasHours = Boolean(candidate.verifiedHours && candidate.verifiedHours.trim());
  const hasTicket = typeof candidate.estimatedTicketInr === 'number' && Number.isFinite(candidate.estimatedTicketInr);
  return {
    hoursStatus: hasHours ? 'verified' : 'unverified',
    hoursLabel: hasHours ? `Hours: ${candidate.verifiedHours}` : 'Hours unverified',
    fareStatus: hasTicket ? 'estimated' : 'unverified',
    fareLabel: hasTicket
      ? `Est. ticket ₹${Math.round(candidate.estimatedTicketInr as number).toLocaleString('en-IN')} (estimate)`
      : 'Fare unavailable',
    isEstimate: true,
  };
}

export function describeRouteLeg(leg: RouteLeg): {
  kind: 'verified' | 'straight_line' | 'unverified';
  label: string;
  isEstimate: boolean;
} {
  if (leg.mode === 'road' && !leg.isEstimate) {
    const dist = leg.distanceKm !== null ? `${leg.distanceKm} km` : 'distance N/A';
    const dur = leg.durationMin !== null ? `${leg.durationMin} min` : 'ETA N/A';
    return {
      kind: 'verified',
      label: `Verified road: ${dist} · ${dur}`,
      isEstimate: false,
    };
  }
  if (leg.mode === 'straight_line' || leg.source === 'haversine_estimate') {
    const dist = leg.distanceKm !== null ? `${leg.distanceKm} km` : 'distance N/A';
    const dur = leg.durationMin !== null ? `~${leg.durationMin} min` : 'ETA N/A';
    return {
      kind: 'straight_line',
      label: `Straight-line estimate: ${dist} · ${dur} (not road ETA)`,
      isEstimate: true,
    };
  }
  return {
    kind: 'unverified',
    label: 'Unverified leg: road distance & ETA unavailable',
    isEstimate: true,
  };
}

/**
 * Creates a valid Stage 1 manual itinerary skeleton for a TripRequest without
 * inventing fake places or unverified prices.
 */
export function buildEmptyManualItinerary(tripRequest: TripRequest): Itinerary {
  return {
    title: `${tripRequest.destinationOrRegion} Manual Plan`,
    days: Array.from({length: tripRequest.durationDays}, (_, idx) => ({
      dayIndex: idx + 1,
      title: `Day ${idx + 1}`,
      stopIds: [],
      timeWindow: null,
      mealWindows: [],
      notes: ['Manual itinerary day. Add grounded or custom stops below.'],
    })),
    stops: [],
    routeLegs: [],
  };
}

/**
 * Bridges an existing workspace TripItinerary into a Stage 1 Itinerary +
 * candidate coordinate pool so existing trips can be inspected with the
 * Stage 5 budget estimator and Stage 4 scheduler without consolidating stores.
 */
export function bridgeWorkspaceTripToStage1(trip: TripItinerary): {
  itinerary: Itinerary;
  candidates: PlaceCandidate[];
} {
  const candidates: PlaceCandidate[] = [];
  const stops: ItineraryStop[] = [];
  const days = (trip.days.length > 0 ? trip.days : [{dayNumber: 1, title: 'Day 1', destinationName: 'India', activities: []}]).map(
    (day, dayOffset) => {
      const dayIndex = dayOffset + 1;
      const stopIds: string[] = [];
      day.activities.forEach((act, actOffset) => {
        const stopId = act.id;
        const candidateId = `workspace:${act.id}`;
        const hasValidCoords =
          Number.isFinite(act.coordinates?.lat) &&
          Number.isFinite(act.coordinates?.lng);
        if (hasValidCoords) {
          candidates.push({
            id: candidateId,
            source: 'manual',
            sourceId: act.placeId || act.id,
            name: act.title,
            lat: act.coordinates.lat,
            lon: act.coordinates.lng,
            category: act.category || 'Stop',
            attribution: 'Workspace itinerary entry',
            verifiedHours: act.openingHours?.join('; ') || null,
            estimatedTicketInr:
              typeof act.estimatedExpenseInr === 'number' && Number.isFinite(act.estimatedExpenseInr) && act.estimatedExpenseInr >= 0
                ? Math.round(act.estimatedExpenseInr)
                : null,
            confidence: 0.4,
          });
        }
        stopIds.push(stopId);
        stops.push({
          id: stopId,
          placeCandidateId: hasValidCoords ? candidateId : null,
          name: act.title,
          dayIndex,
          order: actOffset + 1,
          timeWindow:
            /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(act.arrivalTime) &&
            /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(act.departureTime) &&
            act.departureTime >= act.arrivalTime
              ? {start: act.arrivalTime, end: act.departureTime}
              : null,
          mealWindow: null,
          visitDurationMin: Math.max(1, Math.min(1440, Math.round(act.durationMinutes || 60))),
          notes: act.notes ? [act.notes] : [],
          isUserEdited: true,
          provenance: 'manual',
          sourceIds: [act.placeId || `manual:${act.id}`],
        });
      });
      return {
        dayIndex,
        title: day.title || `Day ${dayIndex}`,
        stopIds,
        timeWindow: null,
        mealWindows: [],
        notes: day.destinationName ? [`Region: ${day.destinationName}`] : [],
      };
    },
  );

  return {
    itinerary: {
      title: trip.title || 'Workspace Itinerary',
      days,
      stops,
      routeLegs: [],
    },
    candidates,
  };
}

export interface DiscoverTripPlacesOptions {
  query: string;
  limit?: number;
  radiusKm?: number;
  category?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

const DISCOVERY_CACHE_TTL_MS = 5 * 60_000;
const DISCOVERY_CACHE_LIMIT = 32;
const discoveryCache = new Map<string, {response: GroundedDiscoveryResponse; expiresAt: number}>();
const discoveryInFlight = new Map<string, Promise<GroundedDiscoveryResponse>>();

function discoveryCacheKey(query: string, limit?: number, radiusKm?: number, category?: string): string {
  return [
    query.replace(/\s+/g, ' ').trim().toLowerCase(),
    typeof limit === 'number' && Number.isFinite(limit) ? String(Math.round(limit)) : '',
    typeof radiusKm === 'number' && Number.isFinite(radiusKm) ? String(Math.round(radiusKm)) : '',
    (category ?? '').trim().toLowerCase(),
  ].join('|');
}

export class DiscoveryEndpointNotFoundError extends Error {
  readonly status = 404;

  constructor(message = 'Live place discovery is unavailable on this server right now. Showing curated destinations instead.') {
    super(message);
    this.name = 'DiscoveryEndpointNotFoundError';
  }
}

export function isDiscoveryNotFoundError(error: unknown): boolean {
  return error instanceof DiscoveryEndpointNotFoundError;
}

let discoverEndpointMissing = false;

export function clearTripDiscoveryCache(): void {
  discoveryCache.clear();
  discoveryInFlight.clear();
  discoverEndpointMissing = false;
}

export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') return true;
    if (/signal is aborted|the operation was aborted/i.test(error.message)) return true;
  }
  return false;
}

export async function discoverTripCandidates(
  options: DiscoverTripPlacesOptions,
): Promise<GroundedDiscoveryResponse> {
  const query = options.query.trim();
  if (!query) {
    throw new Error('Destination query is required before calling place discovery.');
  }
  const useSessionCache = !options.fetchImpl;
  if (useSessionCache && discoverEndpointMissing) {
    throw new DiscoveryEndpointNotFoundError();
  }
  const cacheKey = discoveryCacheKey(query, options.limit, options.radiusKm, options.category);
  if (useSessionCache) {
    const cached = discoveryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.response;
    }
    if (cached) discoveryCache.delete(cacheKey);
    const existing = discoveryInFlight.get(cacheKey);
    if (existing) return existing;
  }

  const params = new URLSearchParams({q: query});
  if (typeof options.limit === 'number' && Number.isFinite(options.limit)) {
    params.set('limit', String(Math.round(options.limit)));
  }
  if (typeof options.radiusKm === 'number' && Number.isFinite(options.radiusKm)) {
    params.set('radiusKm', String(Math.round(options.radiusKm)));
  }
  if (options.category && options.category.trim()) {
    params.set('category', options.category.trim());
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const runRequest = (async (): Promise<GroundedDiscoveryResponse> => {
    // Do not bind a single caller's AbortSignal onto a shared in-flight request
    // (otherwise aborting one caller rejects all other listeners for the same query).
    const requestSignal = useSessionCache
      ? AbortSignal.timeout(12_000)
      : (options.signal ?? AbortSignal.timeout(12_000));
    const headers = await getAuthHeaders({Accept: 'application/json'});
    const response = await fetchFn(apiUrl(`/api/places/discover?${params.toString()}`), {
      method: 'GET',
      headers,
      signal: requestSignal,
    });
    const payload = (await response.json().catch(() => null)) as
      | (GroundedDiscoveryResponse & {error?: string})
      | null;
    if (!response.ok || !payload) {
      if (response.status === 404) {
        if (useSessionCache) discoverEndpointMissing = true;
        throw new DiscoveryEndpointNotFoundError();
      }
      throw new Error(payload?.error || 'Place discovery is temporarily unavailable.');
    }

    const validatedCandidates: GroundedDiscoveryCandidate[] = [];
    if (Array.isArray(payload.candidates)) {
      for (const item of payload.candidates) {
        const valid = validatePlaceCandidate(item);
        if (!valid) continue;
        const raw = item as GroundedDiscoveryCandidate;
        validatedCandidates.push({
          ...valid,
          provenance: raw.provenance === 'verified' || raw.provenance === 'estimated' || raw.provenance === 'unavailable'
            ? raw.provenance
            : 'unverified',
          sourceIds: Array.isArray(raw.sourceIds)
            ? raw.sourceIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            : [valid.sourceId],
        });
      }
    }

    const normalizedResponse: GroundedDiscoveryResponse = {
      schemaVersion: typeof payload.schemaVersion === 'string' ? payload.schemaVersion : 'f5.stage2.v1',
      query: typeof payload.query === 'string' ? payload.query : query,
      candidates: validatedCandidates,
      attribution: Array.isArray(payload.attribution) ? payload.attribution.filter((a) => typeof a === 'string') : [],
      warnings: Array.isArray(payload.warnings) ? payload.warnings.filter((w) => typeof w === 'string') : [],
      upstream: {
        nominatim: typeof payload.upstream?.nominatim === 'string' ? payload.upstream.nominatim : 'unknown',
        overpass: typeof payload.upstream?.overpass === 'string' ? payload.upstream.overpass : 'unknown',
      },
    };

    if (useSessionCache) {
      discoveryCache.set(cacheKey, {
        response: normalizedResponse,
        expiresAt: Date.now() + DISCOVERY_CACHE_TTL_MS,
      });
      while (discoveryCache.size > DISCOVERY_CACHE_LIMIT) {
        discoveryCache.delete(discoveryCache.keys().next().value as string);
      }
    }
    return normalizedResponse;
  })();

  if (!useSessionCache) return runRequest;
  discoveryInFlight.set(cacheKey, runRequest);
  try {
    return await runRequest;
  } finally {
    discoveryInFlight.delete(cacheKey);
  }
}

export interface GenerateGroundedItineraryOptions {
  tripRequest: TripRequest;
  candidates: PlaceCandidate[];
  dayStartTime?: string;
  dayEndTime?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export async function generateGroundedItinerary(
  options: GenerateGroundedItineraryOptions,
): Promise<GroundedItineraryResult> {
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn(apiUrl('/api/itinerary/generate'), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      tripRequest: options.tripRequest,
      candidates: options.candidates,
    }),
    signal: options.signal ?? AbortSignal.timeout(25_000),
  });
  const payload = (await response.json().catch(() => null)) as
    | (AiPlannerEnvelope & {model?: string; error?: string})
    | null;
  if (!response.ok || !payload) {
    throw new Error(payload?.error || 'Grounded itinerary generation is temporarily unavailable.');
  }

  const envelope = validateAiPlannerEnvelope(payload);
  if (!envelope) {
    throw new Error('Generated itinerary failed Stage 1 contract validation.');
  }

  const schedule = recomputeItinerarySchedule(envelope.itinerary, options.candidates, {
    dayStartTime: options.dayStartTime,
    dayEndTime: options.dayEndTime,
  });

  return {
    envelope,
    provider: envelope.provider,
    model: typeof payload.model === 'string' && payload.model.trim() ? payload.model.trim() : envelope.provider,
    schedule,
  };
}

export async function runGroundedAiAutoPlan(options: {
  tripRequest: TripRequest;
  limit?: number;
  radiusKm?: number;
  category?: string;
  dayStartTime?: string;
  dayEndTime?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<GroundedAutoPlanResult> {
  const discovery = await discoverTripCandidates({
    query: options.tripRequest.destinationOrRegion,
    limit: options.limit ?? 20,
    radiusKm: options.radiusKm ?? 25,
    category: options.category,
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  });

  const itineraryResult = await generateGroundedItinerary({
    tripRequest: options.tripRequest,
    candidates: discovery.candidates,
    dayStartTime: options.dayStartTime,
    dayEndTime: options.dayEndTime,
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  });

  const warnings = [...new Set([...discovery.warnings, ...itineraryResult.envelope.warnings])];
  return {
    tripRequest: options.tripRequest,
    discovery,
    candidates: discovery.candidates,
    itineraryResult,
    warnings,
  };
}

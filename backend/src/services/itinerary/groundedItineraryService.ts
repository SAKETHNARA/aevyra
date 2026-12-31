import {
  parseAiJson,
} from '../../../../shared/aiResponseValidation.ts';
import {
  TRIP_PLANNER_SCHEMA_VERSION,
  type Itinerary,
  type ItineraryDay,
  type ItineraryStop,
  type PlaceCandidate,
  type PlannerProvider,
  type TripRequest,
  validateItinerary,
  validateAiPlannerEnvelope,
  validatePlaceCandidate,
  validateTripRequest,
} from '../../../../shared/tripPlannerContracts.ts';

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const MAX_CANDIDATES = 80;
const FALLBACK_VISIT_DURATION_MIN = 120;
const PLACEHOLDER_SOURCE_ID = 'placeholder:unresolved-place';

export interface AiPlannerMetadata {
  provider: PlannerProvider;
  model: string;
  schemaVersion: string;
  groundedPlaceIds: string[];
  warnings: string[];
}

export interface GroundedItineraryEnvelope extends AiPlannerMetadata {
  itinerary: Itinerary;
}

export interface GroundedItineraryRequest {
  tripRequest: unknown;
  candidates: unknown;
}

export interface StructuredItineraryGenerationRequest {
  model: string;
  contents: string;
}

export interface StructuredItineraryGenerationResponse {
  text: string;
}

export interface GroundedItineraryServiceOptions {
  model?: string;
  generate?: (request: StructuredItineraryGenerationRequest) => Promise<StructuredItineraryGenerationResponse>;
}

export class GroundedItineraryInputError extends Error {
  readonly code = 'INVALID_ITINERARY_REQUEST' as const;

  constructor(message: string) {
    super(message);
    this.name = 'GroundedItineraryInputError';
  }
}

function cleanModel(value: string | undefined): string {
  const model = value?.trim();
  return model ? model.slice(0, 120) : DEFAULT_GROQ_MODEL;
}

function candidatePool(value: unknown): PlaceCandidate[] {
  if (!Array.isArray(value) || value.length > MAX_CANDIDATES) {
    throw new GroundedItineraryInputError(`Candidate pool must contain 0 to ${MAX_CANDIDATES} places.`);
  }
  const candidates = value.map((candidate) => validatePlaceCandidate(candidate));
  if (candidates.some((candidate) => candidate === null)) {
    throw new GroundedItineraryInputError('Every place candidate must satisfy the Stage 1 PlaceCandidate contract.');
  }
  const typed = candidates as PlaceCandidate[];
  if (new Set(typed.map((candidate) => candidate.id)).size !== typed.length) {
    throw new GroundedItineraryInputError('Candidate IDs must be unique before itinerary generation.');
  }
  return typed;
}

function requestValidation(value: GroundedItineraryRequest): {tripRequest: TripRequest; candidates: PlaceCandidate[]} {
  const tripRequest = validateTripRequest(value?.tripRequest);
  if (!tripRequest) throw new GroundedItineraryInputError('Trip request does not satisfy the Stage 1 TripRequest contract.');
  return {tripRequest, candidates: candidatePool(value?.candidates)};
}

function uncertaintyNotes(candidate: PlaceCandidate): string[] {
  const notes: string[] = [];
  if (candidate.verifiedHours === null) notes.push('Opening hours are unavailable; verify before travel.');
  if (candidate.estimatedTicketInr === null) notes.push('Ticket pricing is unavailable; verify before travel.');
  notes.push(`Grounded from ${candidate.source}; no road distance or ETA was generated.`);
  return notes;
}

function fallbackDay(dayIndex: number, stopIds: string[], title: string, notes: string[]): ItineraryDay {
  return {
    dayIndex,
    title,
    stopIds,
    timeWindow: null,
    mealWindows: [],
    notes,
  };
}

function deterministicFallback(tripRequest: TripRequest, candidates: PlaceCandidate[], warnings: string[]): GroundedItineraryEnvelope {
  const stops: ItineraryStop[] = candidates.slice(0, tripRequest.durationDays).map((candidate, index) => ({
    id: `fallback-stop-${index + 1}`,
    placeCandidateId: candidate.id,
    name: candidate.name,
    dayIndex: index + 1,
    order: 1,
    timeWindow: null,
    mealWindow: null,
    visitDurationMin: FALLBACK_VISIT_DURATION_MIN,
    notes: uncertaintyNotes(candidate),
    isUserEdited: false,
    provenance: candidate.source,
    sourceIds: [candidate.sourceId],
  }));

  if (candidates.length === 0) {
    stops.push({
      id: 'fallback-placeholder-stop-1',
      placeCandidateId: null,
      name: `Planning placeholder for ${tripRequest.destinationOrRegion}`,
      dayIndex: 1,
      order: 1,
      timeWindow: null,
      mealWindow: null,
      visitDurationMin: 60,
      notes: [
        'No retrieved place candidate is available for this request.',
        'Resolve a place candidate before treating this as a travel plan.',
        'Opening hours, ticket pricing, road distances, and ETAs are unavailable.',
      ],
      isUserEdited: false,
      provenance: 'deterministic_fallback',
      sourceIds: [PLACEHOLDER_SOURCE_ID],
    });
  }

  const days = Array.from({length: tripRequest.durationDays}, (_, index) => {
    const dayIndex = index + 1;
    const dayStops = stops.filter((stop) => stop.dayIndex === dayIndex).map((stop) => stop.id);
    return fallbackDay(dayIndex, dayStops, `Day ${dayIndex}`, dayStops.length > 0
      ? ['Deterministic fallback using retrieved candidates only.']
      : ['No grounded place was assigned to this day.']);
  });
  const groundedPlaceIds = stops.map((stop) => stop.placeCandidateId).filter((id): id is string => Boolean(id));
  return {
    provider: 'deterministic_fallback',
    model: 'deterministic-fallback',
    schemaVersion: TRIP_PLANNER_SCHEMA_VERSION,
    groundedPlaceIds,
    itinerary: {
      title: `${tripRequest.destinationOrRegion} planning outline`,
      days,
      stops,
      routeLegs: [],
    },
    warnings: [...new Set(warnings)],
  };
}

function candidatePrompt(candidate: PlaceCandidate): Record<string, unknown> {
  return {
    id: candidate.id,
    source: candidate.source,
    name: candidate.name,
    category: candidate.category,
    lat: candidate.lat,
    lon: candidate.lon,
    verifiedHours: candidate.verifiedHours,
    estimatedTicketInr: candidate.estimatedTicketInr,
    attribution: candidate.attribution,
  };
}

function buildPrompt(tripRequest: TripRequest, candidates: PlaceCandidate[]): string {
  return [
    'Return strict JSON only. The JSON must be an Itinerary object with title, days, stops, and routeLegs.',
    'Every non-placeholder stop must use exactly one placeCandidateId from the supplied candidate IDs.',
    'For each stop, sourceIds must include the exact sourceId belonging to its selected candidate.',
    'Do not invent places, IDs, opening hours, ticket fares, road distances, or ETAs.',
    'Use routeLegs: [] unless a route leg is explicitly a straight_line Haversine estimate; never create road durations.',
    'Preserve uncertainty in stop notes when verifiedHours or estimatedTicketInr is null.',
    `The itinerary must contain exactly ${tripRequest.durationDays} day entries with dayIndex values 1 through ${tripRequest.durationDays}.`,
    `Trip request: ${JSON.stringify(tripRequest)}`,
    `Retrieved candidate pool: ${JSON.stringify(candidates.map(candidatePrompt))}`,
  ].join('\n');
}

function enforceEnvelopeShape(envelope: GroundedItineraryEnvelope): GroundedItineraryEnvelope {
  if (!validateAiPlannerEnvelope(envelope)) throw new Error('INTERNAL_INVALID_ITINERARY_ENVELOPE');
  return envelope;
}

function strictlyValidateGeneratedItinerary(value: unknown, tripRequest: TripRequest, candidates: PlaceCandidate[]): Itinerary | null {
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const itinerary = validateItinerary(value, candidateIds);
  if (!itinerary || itinerary.days.length !== tripRequest.durationDays) return null;

  const expectedDays = new Set(Array.from({length: tripRequest.durationDays}, (_, index) => index + 1));
  if (itinerary.days.some((day) => !expectedDays.has(day.dayIndex)) || new Set(itinerary.days.map((day) => day.dayIndex)).size !== tripRequest.durationDays) return null;
  if (itinerary.routeLegs.length > 0) return null;

  const usedCandidateIds: string[] = [];
  for (const stop of itinerary.stops) {
    if (stop.placeCandidateId === null || !candidateIds.has(stop.placeCandidateId)) return null;
    if (usedCandidateIds.includes(stop.placeCandidateId)) return null;
    const candidate = candidates.find((item) => item.id === stop.placeCandidateId);
    if (!candidate || !stop.sourceIds.includes(candidate.sourceId)) return null;
    if (stop.dayIndex < 1 || stop.dayIndex > tripRequest.durationDays) return null;
    usedCandidateIds.push(stop.placeCandidateId);
  }
  if (itinerary.stops.length === 0) return null;
  return itinerary;
}

function providerWarning(error: unknown): string {
  const raw = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (raw.includes('429') || raw.includes('quota') || raw.includes('resource_exhausted')) return 'Groq quota or rate limit was unavailable; deterministic fallback was used.';
  if (raw.includes('timeout') || raw.includes('deadline') || raw.includes('aborted')) return 'Groq generation timed out; deterministic fallback was used.';
  if (raw.includes('missing_groq_api_key')) return 'Groq is not configured; deterministic fallback was used.';
  return 'Groq generation failed or returned an invalid response; deterministic fallback was used.';
}

export function createGroundedItineraryService(options: GroundedItineraryServiceOptions = {}) {
  const model = cleanModel(options.model);

  const generate = async (request: GroundedItineraryRequest): Promise<GroundedItineraryEnvelope> => {
    const {tripRequest, candidates} = requestValidation(request);
    const baseWarnings = [
      ...(tripRequest.missingFields.length > 0 ? [`Missing inputs remain explicit: ${tripRequest.missingFields.join(', ')}.`] : []),
      'All prices, hours, road distances, and ETAs must be verified before travel.',
    ];

    if (candidates.length === 0) {
      return enforceEnvelopeShape(deterministicFallback(tripRequest, candidates, [
        ...baseWarnings,
        'No retrieved candidates were available; a placeholder was returned instead of an invented place.',
      ]));
    }
    if (!options.generate) {
      return enforceEnvelopeShape(deterministicFallback(tripRequest, candidates, [...baseWarnings, 'No live itinerary provider is configured.']));
    }

    try {
      const response = await options.generate({model, contents: buildPrompt(tripRequest, candidates)});
      const itinerary = parseAiJson(response.text, (value) => strictlyValidateGeneratedItinerary(value, tripRequest, candidates));
      if (!itinerary) {
        return enforceEnvelopeShape(deterministicFallback(tripRequest, candidates, [...baseWarnings, 'Groq output failed strict itinerary, day, route, or candidate-ID validation.']));
      }
      const groundedPlaceIds = itinerary.stops.map((stop) => stop.placeCandidateId).filter((id): id is string => Boolean(id));
      return enforceEnvelopeShape({
        provider: 'groq',
        model,
        schemaVersion: TRIP_PLANNER_SCHEMA_VERSION,
        groundedPlaceIds,
        itinerary,
        warnings: baseWarnings,
      });
    } catch (error) {
      return enforceEnvelopeShape(deterministicFallback(tripRequest, candidates, [...baseWarnings, providerWarning(error)]));
    }
  };

  return {generate};
}

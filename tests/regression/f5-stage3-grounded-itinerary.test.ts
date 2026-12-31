import test from 'node:test';
import assert from 'node:assert/strict';
import {createGroundedItineraryService, GroundedItineraryInputError} from '../../backend/src/services/itinerary/groundedItineraryService';
import type {Itinerary} from '../../shared/tripPlannerContracts';

const tripRequest = {
  origin: 'Delhi',
  destinationOrRegion: 'Himachal Pradesh',
  durationDays: 2,
  travellersCount: 2,
  interests: ['nature', 'heritage'],
  travelStyle: 'standard',
  transportPreference: 'road',
  currency: 'INR' as const,
  missingFields: ['dates', 'budgetPerPersonInr'],
};

const candidates = [
  {
    id: 'place-manali',
    source: 'nominatim' as const,
    sourceId: 'way/101',
    name: 'Manali',
    lat: 32.2396,
    lon: 77.1887,
    category: 'City',
    attribution: 'OpenStreetMap contributors',
    verifiedHours: null,
    estimatedTicketInr: null,
    confidence: 0.6,
  },
  {
    id: 'place-rohtang',
    source: 'overpass' as const,
    sourceId: 'node/202',
    name: 'Rohtang Pass',
    lat: 32.3726,
    lon: 77.248,
    category: 'mountains',
    attribution: '© OpenStreetMap contributors',
    verifiedHours: null,
    estimatedTicketInr: null,
    confidence: 0.75,
  },
];

function validAiItinerary(): Itinerary {
  return {
    title: 'Himachal grounded outline',
    days: [
      {dayIndex: 1, title: 'Manali', stopIds: ['stop-1'], timeWindow: null, mealWindows: [], notes: ['Verify hours before travel.']},
      {dayIndex: 2, title: 'Rohtang Pass', stopIds: ['stop-2'], timeWindow: null, mealWindows: [], notes: ['Ticket price unavailable.']},
    ],
    stops: [
      {id: 'stop-1', placeCandidateId: 'place-manali', name: 'Manali', dayIndex: 1, order: 1, timeWindow: null, mealWindow: null, visitDurationMin: 120, notes: ['Hours unavailable.'], isUserEdited: false, provenance: 'ai', sourceIds: ['way/101']},
      {id: 'stop-2', placeCandidateId: 'place-rohtang', name: 'Rohtang Pass', dayIndex: 2, order: 1, timeWindow: null, mealWindow: null, visitDurationMin: 120, notes: ['Verify before travel.'], isUserEdited: false, provenance: 'ai', sourceIds: ['node/202']},
    ],
    routeLegs: [],
  };
}

test('grounded generation accepts only retrieved candidate IDs and records metadata', async () => {
  let prompt = '';
  const service = createGroundedItineraryService({
    model: 'test-groq-model',
    generate: async (request) => {
      prompt = request.contents;
      return {text: JSON.stringify(validAiItinerary())};
    },
  });

  const result = await service.generate({tripRequest, candidates});
  assert.equal(result.provider, 'groq');
  assert.equal(result.model, 'test-groq-model');
  assert.equal(result.schemaVersion, 'f5.stage1.v1');
  assert.deepEqual(result.groundedPlaceIds, ['place-manali', 'place-rohtang']);
  assert.match(prompt, /place-manali/);
  assert.equal(result.itinerary.stops.every((stop) => stop.placeCandidateId && result.groundedPlaceIds.includes(stop.placeCandidateId)), true);
});

test('malformed or ungrounded AI output is rejected into deterministic fallback', async () => {
  const service = createGroundedItineraryService({
    generate: async () => ({text: JSON.stringify({...validAiItinerary(), stops: [{...validAiItinerary().stops[0], placeCandidateId: 'invented-place'}]})}),
  });

  const result = await service.generate({tripRequest, candidates});
  assert.equal(result.provider, 'deterministic_fallback');
  assert.ok(result.warnings.some((warning) => warning.includes('strict itinerary')));
  assert.deepEqual(result.groundedPlaceIds, ['place-manali', 'place-rohtang']);
  assert.ok(result.itinerary.stops.every((stop) => stop.placeCandidateId !== 'invented-place'));
});

test('Groq quota failure falls back without throwing or fabricating route data', async () => {
  const service = createGroundedItineraryService({
    generate: async () => { throw new Error('GROQ_429_resource_exhausted'); },
  });

  const result = await service.generate({tripRequest, candidates});
  assert.equal(result.provider, 'deterministic_fallback');
  assert.ok(result.warnings.some((warning) => warning.includes('quota or rate limit')));
  assert.deepEqual(result.itinerary.routeLegs, []);
  assert.ok(result.itinerary.stops.every((stop) => stop.notes.some((note) => note.includes('unavailable') || note.includes('Grounded'))));
});

test('deterministic invariants reject duplicate grounded stops and road ETAs', async () => {
  const duplicateStops = validAiItinerary();
  duplicateStops.stops[1] = {...duplicateStops.stops[1], placeCandidateId: 'place-manali', sourceIds: ['way/101']};
  const duplicateService = createGroundedItineraryService({generate: async () => ({text: JSON.stringify(duplicateStops)})});
  const duplicateResult = await duplicateService.generate({tripRequest, candidates});
  assert.equal(duplicateResult.provider, 'deterministic_fallback');

  const roadItinerary = validAiItinerary();
  roadItinerary.routeLegs = [{fromStopId: 'stop-1', toStopId: 'stop-2', mode: 'road', distanceKm: 40, durationMin: 60, source: 'osrm_or_policy_pending', isEstimate: false}];
  const roadService = createGroundedItineraryService({generate: async () => ({text: JSON.stringify(roadItinerary)})});
  const roadResult = await roadService.generate({tripRequest, candidates});
  assert.equal(roadResult.provider, 'deterministic_fallback');
  assert.deepEqual(roadResult.itinerary.routeLegs, []);
});

test('empty candidate pools return an explicit placeholder and do not call Groq', async () => {
  let calls = 0;
  const service = createGroundedItineraryService({generate: async () => { calls += 1; return {text: '{}'}; }});

  const result = await service.generate({tripRequest, candidates: []});
  assert.equal(calls, 0);
  assert.equal(result.provider, 'deterministic_fallback');
  assert.deepEqual(result.groundedPlaceIds, []);
  assert.equal(result.itinerary.stops[0].placeCandidateId, null);
  assert.deepEqual(result.itinerary.stops[0].sourceIds, ['placeholder:unresolved-place']);
  assert.ok(result.warnings.some((warning) => warning.includes('placeholder')));
});

test('invalid TripRequest or candidate IDs fail before provider invocation', async () => {
  const service = createGroundedItineraryService({generate: async () => ({text: JSON.stringify(validAiItinerary())})});
  await assert.rejects(
    service.generate({tripRequest: {...tripRequest, durationDays: 0}, candidates}),
    (error: unknown) => error instanceof GroundedItineraryInputError,
  );
  await assert.rejects(
    service.generate({tripRequest, candidates: [{...candidates[0], id: ''}]}),
    (error: unknown) => error instanceof GroundedItineraryInputError,
  );
});

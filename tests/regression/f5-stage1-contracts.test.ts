import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAiPlannerEnvelope,
  validateBudgetEstimate,
  validateItinerary,
  validatePlaceCandidate,
  validateRouteLeg,
  validateTripRequest,
} from '../../shared/tripPlannerContracts';

const validTripRequest = {
  origin: 'Hyderabad',
  destinationOrRegion: 'Himachal Pradesh',
  durationDays: 5,
  travellersCount: 2,
  interests: ['heritage', 'nature'],
  travelStyle: 'standard',
  transportPreference: 'road',
  currency: 'INR',
  missingFields: ['dates', 'budgetPerPersonInr'],
};

const validPlace = {
  id: 'place-manali-1',
  source: 'manual',
  sourceId: 'manual:manali-1',
  name: 'Old Manali',
  lat: 32.2396,
  lon: 77.1887,
  category: 'heritage',
  attribution: 'Aevyra manual candidate',
  verifiedHours: null,
  estimatedTicketInr: null,
  confidence: 0.5,
};

const validItinerary = {
  title: 'Manali loop',
  days: [{
    dayIndex: 1,
    title: 'Old Manali',
    stopIds: ['stop-1'],
    timeWindow: {start: '09:00', end: '18:00'},
    mealWindows: [{start: '13:00', end: '14:00'}],
    notes: ['Confirm opening hours before travel.'],
  }],
  stops: [{
    id: 'stop-1',
    placeCandidateId: 'place-manali-1',
    name: 'Old Manali',
    dayIndex: 1,
    order: 1,
    timeWindow: {start: '10:00', end: '12:00'},
    mealWindow: null,
    visitDurationMin: 120,
    notes: ['Hours unverified.'],
    isUserEdited: false,
    provenance: 'manual',
    sourceIds: ['manual:manali-1'],
  }],
  routeLegs: [],
};

const validBudgetValue = {amountInr: 1000, isEstimate: true, sourceIds: ['assumption:standard']};
const validBudget = {
  transport: validBudgetValue,
  accommodation: validBudgetValue,
  food: validBudgetValue,
  activities: {amountInr: null, isEstimate: true, sourceIds: []},
  contingency: validBudgetValue,
  perPersonInr: validBudgetValue,
  groupTotalInr: {amountInr: 2000, isEstimate: true, sourceIds: ['assumption:travellersCount']},
  assumptions: ['Prices are planning estimates only.'],
  missingPriceCategories: ['activities'],
  disclaimer: 'Verify all prices before booking.',
};

test('valid TripRequest defaults currency and preserves explicit missing fields', () => {
  const request = validateTripRequest({...validTripRequest, currency: undefined});
  assert.equal(request?.currency, 'INR');
  assert.deepEqual(request?.missingFields, ['dates', 'budgetPerPersonInr']);
});

test('TripRequest rejects missing required fields and silently invented optional fields', () => {
  assert.equal(validateTripRequest({...validTripRequest, origin: ''}), null);
  assert.equal(validateTripRequest({...validTripRequest, missingFields: ['dates']}), null);
  assert.equal(validateTripRequest({...validTripRequest, budgetPerPersonInr: 1200}), null);
});

test('PlaceCandidate validates coordinates, provenance and uncertainty', () => {
  assert.ok(validatePlaceCandidate(validPlace));
  assert.equal(validatePlaceCandidate({...validPlace, lat: 91}), null);
  assert.equal(validatePlaceCandidate({...validPlace, confidence: 1.1}), null);
});

test('Itinerary validates ordered stop references and route endpoints', () => {
  assert.ok(validateItinerary(validItinerary, new Set(['place-manali-1'])));
  assert.equal(validateItinerary({...validItinerary, days: [{...validItinerary.days[0], stopIds: ['missing-stop']}]}, new Set(['place-manali-1'])), null);
  assert.equal(validateItinerary({...validItinerary, stops: [{...validItinerary.stops[0], sourceIds: []}]}, new Set(['place-manali-1'])), null);
});

test('RouteLeg rejects fabricated road estimates and accepts explicit Haversine estimates', () => {
  assert.ok(validateRouteLeg({fromStopId: 'a', toStopId: 'b', mode: 'straight_line', distanceKm: 4.2, durationMin: null, source: 'haversine_estimate', isEstimate: true}));
  assert.equal(validateRouteLeg({fromStopId: 'a', toStopId: 'b', mode: 'road', distanceKm: 4.2, durationMin: 10, source: 'unverified', isEstimate: false}), null);
});

test('BudgetEstimate requires missing price categories and explicit estimate metadata', () => {
  assert.ok(validateBudgetEstimate(validBudget));
  assert.equal(validateBudgetEstimate({...validBudget, missingPriceCategories: []}), null);
  assert.equal(validateBudgetEstimate({...validBudget, transport: {...validBudget.transport, amountInr: null}}), null);
});

test('AiPlannerEnvelope rejects itinerary place IDs that are not grounded', () => {
  const validEnvelope = {
    schemaVersion: 'f5.stage1.v1',
    provider: 'deterministic_fallback',
    groundedPlaceIds: ['place-manali-1'],
    itinerary: validItinerary,
    warnings: ['Grounding unavailable; verify before travel.'],
  };
  assert.ok(validateAiPlannerEnvelope(validEnvelope));
  assert.equal(validateAiPlannerEnvelope({...validEnvelope, groundedPlaceIds: []}), null);
});

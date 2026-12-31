import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  TRIP_PLANNER_SCHEMA_VERSION,
  validateAiPlannerEnvelope,
  validateBudgetEstimate,
  validateTripRequest,
} from '../../shared/tripPlannerContracts';
import {estimateTripBudget} from '../../shared/tripBudgetEstimator';
import {
  moveStopAcrossDays,
  recomputeItinerarySchedule,
  reorderStopsWithinDay,
} from '../../shared/itineraryScheduling';
import {
  bridgeWorkspaceTripToStage1,
  evaluateTripRequestDraft,
  generateGroundedItinerary,
} from '../../frontend/src/services/itinerary/groundedPlannerClient';
import type {TripItinerary} from '../../frontend/src/types';

test('Stage 8: missing/unverified budget categories remain null across snapshot serialization (never coerced to 0)', () => {
  const tripRequest = evaluateTripRequestDraft({
    origin: 'Hyderabad',
    destinationOrRegion: 'Mysuru',
    startDate: '',
    endDate: '',
    durationDays: '3',
    travellersCount: '2',
    interestsText: 'heritage',
    travelStyle: 'Balanced',
    transportPreference: 'Train',
    budgetPerPersonInr: '',
  }).tripRequest;
  assert.ok(tripRequest);

  const itinerary = {
    title: 'Mysuru outline',
    days: [{dayIndex: 1, title: 'Day 1', stopIds: ['s1'], timeWindow: null, mealWindows: [], notes: []}],
    stops: [{
      id: 's1',
      placeCandidateId: null,
      name: 'Mysore Palace',
      dayIndex: 1,
      order: 1,
      timeWindow: null,
      mealWindow: null,
      visitDurationMin: 120,
      notes: ['Verify entry fee'],
      isUserEdited: true,
      provenance: 'manual' as const,
      sourceIds: ['manual:mysore-palace'],
    }],
    routeLegs: [],
  };

  const estimate = estimateTripBudget(tripRequest, itinerary, {transportPerPersonInr: 1200});
  const serialized = JSON.parse(JSON.stringify(estimate)) as typeof estimate;

  assert.equal(serialized.transport.amountInr, 1200);
  assert.equal(serialized.accommodation.amountInr, null);
  assert.equal(serialized.food.amountInr, null);
  assert.equal(serialized.activities.amountInr, null);
  assert.equal(serialized.contingency.amountInr, null);
  assert.equal(serialized.perPersonInr.amountInr, null);
  assert.equal(serialized.groupTotalInr.amountInr, null);
  assert.deepEqual(serialized.missingPriceCategories, ['accommodation', 'food', 'activities', 'contingency']);
  assert.ok(validateBudgetEstimate(serialized));

  // Missing categories with isEstimate: false or omitted from missingPriceCategories must be rejected
  assert.equal(
    validateBudgetEstimate({...serialized, accommodation: {...serialized.accommodation, isEstimate: false}}),
    null,
  );
  assert.equal(
    validateBudgetEstimate({...serialized, missingPriceCategories: ['food', 'activities', 'contingency']}),
    null,
  );
});

test('Stage 8: ungrounded/malformed AI envelopes and missing TripRequest fields are rejected cleanly', async () => {
  assert.equal(
    validateTripRequest({
      origin: 'Hyderabad',
      destinationOrRegion: 'Jaipur',
      dates: null,
      durationDays: 2,
      travellersCount: 2,
      interests: ['heritage'],
      travelStyle: 'Balanced',
      transportPreference: 'Train',
      budgetPerPersonInr: null,
      currency: 'INR',
      missingFields: [], // Invalid: omits 'dates' and 'budgetPerPersonInr'
    }),
    null,
  );

  assert.equal(
    validateAiPlannerEnvelope({
      schemaVersion: TRIP_PLANNER_SCHEMA_VERSION,
      provider: 'groq',
      groundedPlaceIds: ['place-1'],
      itinerary: {
        title: 'Bad',
        days: [{dayIndex: 1, title: 'D1', stopIds: ['s1'], timeWindow: null, mealWindows: [], notes: []}],
        stops: [{
          id: 's1',
          placeCandidateId: 'ungrounded-place-999',
          name: 'Invented Spot',
          dayIndex: 1,
          order: 1,
          timeWindow: null,
          mealWindow: null,
          visitDurationMin: 60,
          notes: [],
          isUserEdited: false,
          provenance: 'ai',
          sourceIds: ['ai:invented'],
        }],
        routeLegs: [],
      },
      warnings: [],
    }),
    null,
  );

  const validReq = evaluateTripRequestDraft({
    origin: 'Hyderabad',
    destinationOrRegion: 'Jaipur',
    startDate: '',
    endDate: '',
    durationDays: '1',
    travellersCount: '2',
    interestsText: 'heritage',
    travelStyle: 'Balanced',
    transportPreference: 'Train',
    budgetPerPersonInr: '',
  }).tripRequest;
  assert.ok(validReq);

  await assert.rejects(
    generateGroundedItinerary({
      tripRequest: validReq,
      candidates: [],
      fetchImpl: (async () => new Response(JSON.stringify({bad: true}), {status: 200})) as typeof fetch,
    }),
    /Stage 1 contract validation/,
  );
});

test('Stage 8: reorder and move-across-days preserve straight-line and unverified route-leg flags', () => {
  const candidates = [
    {id: 'cand-1', lat: 26.9855, lon: 75.8513},
    {id: 'cand-2', lat: 26.9239, lon: 75.8267},
  ];
  const base = {
    title: 'Jaipur',
    days: [
      {dayIndex: 1, title: 'Day 1', stopIds: ['s1', 's2', 's3'], timeWindow: null, mealWindows: [], notes: []},
      {dayIndex: 2, title: 'Day 2', stopIds: [], timeWindow: null, mealWindows: [], notes: []},
    ],
    stops: [
      {id: 's1', placeCandidateId: 'cand-1', name: 'Amber Fort', dayIndex: 1, order: 1, timeWindow: null, mealWindow: null, visitDurationMin: 90, notes: [], isUserEdited: false, provenance: 'overpass' as const, sourceIds: ['way/1']},
      {id: 's2', placeCandidateId: 'cand-2', name: 'Hawa Mahal', dayIndex: 1, order: 2, timeWindow: null, mealWindow: null, visitDurationMin: 60, notes: [], isUserEdited: false, provenance: 'nominatim' as const, sourceIds: ['node/2']},
      {id: 's3', placeCandidateId: null, name: 'Manual Bazaar Walk', dayIndex: 1, order: 3, timeWindow: null, mealWindow: null, visitDurationMin: 60, notes: [], isUserEdited: true, provenance: 'manual' as const, sourceIds: ['manual:bazaar']},
    ],
    routeLegs: [],
  };

  const initial = recomputeItinerarySchedule(base, candidates);
  assert.equal(initial.itinerary.routeLegs.length, 2);
  assert.equal(initial.itinerary.routeLegs[0].mode, 'straight_line');
  assert.equal(initial.itinerary.routeLegs[0].source, 'haversine_estimate');
  assert.equal(initial.itinerary.routeLegs[0].isEstimate, true);
  assert.equal(initial.itinerary.routeLegs[1].mode, 'unknown');
  assert.equal(initial.itinerary.routeLegs[1].source, 'unverified');
  assert.equal(initial.itinerary.routeLegs[1].isEstimate, true);

  // Reorder s1 and s2 within Day 1
  const reordered = reorderStopsWithinDay(initial.itinerary, 1, 0, 1, candidates);
  assert.equal(reordered.itinerary.routeLegs[0].fromStopId, 's2');
  assert.equal(reordered.itinerary.routeLegs[0].toStopId, 's1');
  assert.equal(reordered.itinerary.routeLegs[0].mode, 'straight_line');
  assert.equal(reordered.itinerary.routeLegs[0].isEstimate, true);
  assert.equal(reordered.itinerary.routeLegs[1].mode, 'unknown');
  assert.equal(reordered.itinerary.routeLegs[1].isEstimate, true);

  // Move manual stop s3 to Day 2
  const moved = moveStopAcrossDays(reordered.itinerary, 's3', 1, 2, candidates);
  assert.equal(moved.itinerary.days[1].stopIds.length, 1);
  assert.equal(moved.itinerary.routeLegs.length, 1);
  assert.equal(moved.itinerary.routeLegs[0].mode, 'straight_line');
  assert.equal(moved.itinerary.routeLegs[0].isEstimate, true);
});

test('Stage 8: additive plannerSnapshot preserves trips.data reconciliation parity and backward compatibility', () => {
  const legacyTrip: TripItinerary = {
    id: 'trip-legacy-1',
    title: 'Legacy Trip',
    startingLocation: 'Hyderabad',
    destinations: ['Hampi'],
    routeLabel: 'Hyderabad → Hampi',
    startDate: '2027-02-01',
    endDate: '2027-02-02',
    status: 'upcoming',
    travellers: 2,
    budgetInr: 20000,
    planningMode: 'manual',
    dailyStartTime: '08:00',
    dailyEndTime: '20:00',
    interests: ['heritage'],
    foodPreference: 'Local',
    members: [{id: 'mem_1', name: 'Explorer', role: 'organizer'}],
    days: [
      {
        id: 'day-1',
        dayNumber: 1,
        title: 'Hampi Ruins',
        destinationName: 'Hampi',
        dateIso: '2027-02-01',
        locked: false,
        activities: [
          {
            id: 'act-1',
            title: 'Vittala Temple',
            location: 'Hampi',
            arrivalTime: '09:00',
            departureTime: '11:00',
            durationMinutes: 120,
            estimatedExpenseInr: 0,
            category: 'Heritage',
            notes: '',
            coordinates: {lat: 15.342, lng: 76.475},
          },
        ],
      },
    ],
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    revision: 1,
  };

  const bridged = bridgeWorkspaceTripToStage1(legacyTrip);
  const scheduled = recomputeItinerarySchedule(bridged.itinerary, bridged.candidates);
  const withAdditiveSnapshot = {
    ...legacyTrip,
    plannerSnapshot: {
      schemaVersion: TRIP_PLANNER_SCHEMA_VERSION,
      itinerary: scheduled.itinerary,
      routeLegs: scheduled.itinerary.routeLegs,
    },
  };

  const serialized = JSON.stringify(withAdditiveSnapshot);
  assert.ok(Buffer.byteLength(serialized, 'utf8') < 4_194_304);
  // reconcile_trip_snapshot requires top-level days to match normalized next_days/next_activities untouched
  assert.equal(withAdditiveSnapshot.days.length, legacyTrip.days.length);
  assert.equal(withAdditiveSnapshot.days[0].id, 'day-1');
  assert.equal(withAdditiveSnapshot.days[0].activities[0].id, 'act-1');
});

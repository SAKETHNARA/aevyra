import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  bridgeWorkspaceTripToStage1,
  buildEmptyManualItinerary,
  describeRouteLeg,
  evaluateTripRequestDraft,
  getCandidateVerificationSummary,
  runGroundedAiAutoPlan,
} from '../../frontend/src/services/itinerary/groundedPlannerClient';
import {validateItinerary} from '../../shared/tripPlannerContracts';
import {estimateTripBudget} from '../../shared/tripBudgetEstimator';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('Stage 6 evaluates missing required and optional fields explicitly without inventing defaults', () => {
  const emptyResult = evaluateTripRequestDraft({
    origin: '  ',
    destinationOrRegion: '',
    startDate: '',
    endDate: '',
    durationDays: '',
    travellersCount: '',
    interestsText: '',
    travelStyle: '',
    transportPreference: '',
    budgetPerPersonInr: '',
  });
  assert.equal(emptyResult.tripRequest, null);
  assert.deepEqual(emptyResult.requiredMissing, [
    'origin',
    'destinationOrRegion',
    'durationDays',
    'travellersCount',
    'interests',
    'travelStyle',
    'transportPreference',
  ]);
  assert.deepEqual(emptyResult.optionalMissing, ['dates', 'budgetPerPersonInr']);

  const partialOptional = evaluateTripRequestDraft({
    origin: 'Hyderabad',
    destinationOrRegion: 'Jaipur',
    startDate: '',
    endDate: '',
    durationDays: '3',
    travellersCount: '2',
    interestsText: 'heritage, local food, Heritage',
    travelStyle: 'Balanced',
    transportPreference: 'Train',
    budgetPerPersonInr: '',
  });
  assert.ok(partialOptional.tripRequest);
  assert.equal(partialOptional.tripRequest.dates, null);
  assert.equal(partialOptional.tripRequest.budgetPerPersonInr, null);
  assert.deepEqual(partialOptional.tripRequest.interests, ['heritage', 'local food']);
  assert.deepEqual(partialOptional.tripRequest.missingFields, ['dates', 'budgetPerPersonInr']);

  const invalid = evaluateTripRequestDraft({
    origin: 'Hyderabad',
    destinationOrRegion: 'Jaipur',
    startDate: '2026-12-10',
    endDate: '',
    durationDays: '0',
    travellersCount: '2',
    interestsText: 'heritage',
    travelStyle: 'Balanced',
    transportPreference: 'Train',
    budgetPerPersonInr: '-500',
  });
  assert.equal(invalid.tripRequest, null);
  assert.equal(invalid.invalidFields.length, 3);
});

test('Stage 6 chains GET /api/places/discover then POST /api/itinerary/generate with straight-line scheduling', async () => {
  const evaluated = evaluateTripRequestDraft({
    origin: 'Hyderabad',
    destinationOrRegion: 'Jaipur',
    startDate: '2027-01-10',
    endDate: '2027-01-11',
    durationDays: '2',
    travellersCount: '2',
    interestsText: 'heritage',
    travelStyle: 'Balanced',
    transportPreference: 'Train',
    budgetPerPersonInr: '12000',
  });
  assert.ok(evaluated.tripRequest);

  const candidates = [
    {
      id: 'place-amber',
      source: 'overpass' as const,
      sourceId: 'way/101',
      name: 'Amber Fort',
      lat: 26.9855,
      lon: 75.8513,
      category: 'historic',
      attribution: '© OpenStreetMap contributors',
      verifiedHours: '08:00-17:30',
      estimatedTicketInr: null,
      confidence: 0.75,
      provenance: 'verified' as const,
      sourceIds: ['way/101'],
    },
    {
      id: 'place-hawa',
      source: 'nominatim' as const,
      sourceId: 'node/202',
      name: 'Hawa Mahal',
      lat: 26.9239,
      lon: 75.8267,
      category: 'attraction',
      attribution: '© OpenStreetMap contributors',
      verifiedHours: null,
      estimatedTicketInr: null,
      confidence: 0.6,
      provenance: 'estimated' as const,
      sourceIds: ['node/202'],
    },
  ];

  const calls: Array<{url: string; method: string}> = [];
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({url, method});

    if (url.includes('/api/places/discover')) {
      return new Response(
        JSON.stringify({
          schemaVersion: 'f5.stage2.v1',
          query: 'Jaipur',
          candidates,
          attribution: ['© OpenStreetMap contributors'],
          warnings: [],
          upstream: {nominatim: 'ok', overpass: 'ok'},
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    }

    if (url.includes('/api/itinerary/generate')) {
      return new Response(
        JSON.stringify({
          schemaVersion: 'f5.stage1.v1',
          provider: 'deterministic_fallback',
          model: 'deterministic-fallback',
          groundedPlaceIds: ['place-amber', 'place-hawa'],
          itinerary: {
            title: 'Jaipur planning outline',
            days: [
              {dayIndex: 1, title: 'Day 1', stopIds: ['stop-1', 'stop-2'], timeWindow: null, mealWindows: [], notes: []},
              {dayIndex: 2, title: 'Day 2', stopIds: [], timeWindow: null, mealWindows: [], notes: []},
            ],
            stops: [
              {
                id: 'stop-1',
                placeCandidateId: 'place-amber',
                name: 'Amber Fort',
                dayIndex: 1,
                order: 1,
                timeWindow: null,
                mealWindow: null,
                visitDurationMin: 120,
                notes: ['Ticket pricing is unavailable; verify before travel.'],
                isUserEdited: false,
                provenance: 'overpass',
                sourceIds: ['way/101'],
              },
              {
                id: 'stop-2',
                placeCandidateId: 'place-hawa',
                name: 'Hawa Mahal',
                dayIndex: 1,
                order: 2,
                timeWindow: null,
                mealWindow: null,
                visitDurationMin: 60,
                notes: ['Opening hours are unavailable; verify before travel.'],
                isUserEdited: false,
                provenance: 'nominatim',
                sourceIds: ['node/202'],
              },
            ],
            routeLegs: [],
          },
          warnings: ['All prices, hours, road distances, and ETAs must be verified before travel.'],
        }),
        {status: 200, headers: {'Content-Type': 'application/json'}},
      );
    }

    return new Response('{}', {status: 404});
  }) as typeof fetch;

  const result = await runGroundedAiAutoPlan({
    tripRequest: evaluated.tripRequest,
    fetchImpl: mockFetch,
  });

  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/api\/places\/discover\?q=Jaipur/);
  assert.equal(calls[0].method, 'GET');
  assert.match(calls[1].url, /\/api\/itinerary\/generate/);
  assert.equal(calls[1].method, 'POST');
  assert.equal(result.itineraryResult.provider, 'deterministic_fallback');
  assert.equal(result.itineraryResult.schedule.itinerary.routeLegs.length, 1);
  assert.equal(result.itineraryResult.schedule.itinerary.routeLegs[0].mode, 'straight_line');
  assert.equal(result.itineraryResult.schedule.itinerary.routeLegs[0].isEstimate, true);
  assert.ok(validateItinerary(result.itineraryResult.schedule.itinerary, new Set(['place-amber', 'place-hawa'])));

  const budget = estimateTripBudget(evaluated.tripRequest, result.itineraryResult.schedule.itinerary, {
    transportPerPersonInr: 1500,
  });
  assert.equal(budget.perPersonInr.amountInr, null);
  assert.deepEqual(budget.missingPriceCategories, ['accommodation', 'food', 'activities', 'contingency']);
});

test('Stage 6 labels verification status, estimates, manual skeleton, and workspace bridge accurately', () => {
  const unverified = getCandidateVerificationSummary(null);
  assert.equal(unverified.hoursStatus, 'unverified');
  assert.equal(unverified.fareStatus, 'unverified');
  assert.equal(unverified.isEstimate, true);

  const partial = getCandidateVerificationSummary({
    source: 'overpass',
    verifiedHours: '09:00-18:00',
    estimatedTicketInr: 250,
  });
  assert.equal(partial.hoursStatus, 'verified');
  assert.equal(partial.fareStatus, 'estimated');
  assert.match(partial.fareLabel, /estimate/i);

  const straightLeg = describeRouteLeg({
    fromStopId: 'a',
    toStopId: 'b',
    mode: 'straight_line',
    distanceKm: 6.4,
    durationMin: 13,
    source: 'haversine_estimate',
    isEstimate: true,
  });
  assert.equal(straightLeg.kind, 'straight_line');
  assert.equal(straightLeg.isEstimate, true);
  assert.match(straightLeg.label, /not road ETA/);

  const unverifiedLeg = describeRouteLeg({
    fromStopId: 'a',
    toStopId: 'b',
    mode: 'unknown',
    distanceKm: null,
    durationMin: null,
    source: 'unverified',
    isEstimate: true,
  });
  assert.equal(unverifiedLeg.kind, 'unverified');
  assert.equal(unverifiedLeg.isEstimate, true);

  const request = evaluateTripRequestDraft({
    origin: 'Chennai',
    destinationOrRegion: 'Kochi',
    startDate: '',
    endDate: '',
    durationDays: '3',
    travellersCount: '2',
    interestsText: 'backwaters',
    travelStyle: 'Slow Travel',
    transportPreference: 'Train',
    budgetPerPersonInr: '',
  }).tripRequest;
  assert.ok(request);
  const manual = buildEmptyManualItinerary(request);
  assert.equal(manual.days.length, 3);
  assert.equal(manual.stops.length, 0);
  assert.ok(validateItinerary(manual));

  const bridged = bridgeWorkspaceTripToStage1({
    id: 'trip-test',
    title: 'Sample',
    startingLocation: 'Hyderabad',
    destinations: ['Hampi'],
    routeLabel: 'Hyderabad → Hampi',
    startDate: '2027-01-10',
    endDate: '2027-01-10',
    status: 'active',
    travellers: 2,
    budgetInr: 15000,
    planningMode: 'manual',
    dailyStartTime: '08:00',
    dailyEndTime: '20:00',
    interests: ['heritage'],
    foodPreference: 'Local',
    members: [],
    days: [
      {
        dayNumber: 1,
        title: 'Ruins',
        destinationName: 'Hampi',
        activities: [
          {
            id: 'act-1',
            title: 'Virupaksha Temple',
            location: 'Hampi',
            arrivalTime: '09:00',
            departureTime: '11:00',
            durationMinutes: 120,
            estimatedExpenseInr: 100,
            category: 'Heritage',
            notes: 'Bring socks',
            coordinates: {lat: 15.335, lng: 76.46},
          },
        ],
      },
    ],
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    revision: 1,
  });
  assert.equal(bridged.itinerary.stops.length, 1);
  assert.equal(bridged.candidates.length, 1);
  assert.ok(validateItinerary(bridged.itinerary, new Set(bridged.candidates.map((c) => c.id))));
});

test('Stage 6 wires planner UI, scheduling module, INR budget panel, and MapLibre GPS/route parity', () => {
  const planTripPage = read('frontend/src/pages/PlanTripPage.tsx');
  const groundedPanel = read('frontend/src/components/itinerary/GroundedPlannerPanel.tsx');
  const budgetPanel = read('frontend/src/components/itinerary/Stage6BudgetPanel.tsx');
  const mapLibre = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const plannerMap = read('frontend/src/components/itinerary/ItineraryPlannerMap.tsx');
  const interactiveMap = read('frontend/src/components/maps/InteractiveMap.tsx');

  // PlanTripPage integration
  assert.match(planTripPage, /<GroundedPlannerPanel/);
  assert.match(planTripPage, /routeLegs=\{mapPreviewData\.routeLegs\}/);

  // GroundedPlannerPanel uses Stage 4 scheduler & explicit verification labels
  assert.match(groundedPanel, /shared\/itineraryScheduling/);
  for (const fn of [
    'addStopToDay',
    'removeStop',
    'reorderStopsWithinDay',
    'moveStopAcrossDays',
    'updateStopDetails',
    'recomputeItinerarySchedule',
  ]) {
    assert.match(groundedPanel, new RegExp(fn));
  }
  assert.match(groundedPanel, /runGroundedAiAutoPlan/);
  assert.match(groundedPanel, /data-testid="stage6-missing-fields"/);
  assert.match(groundedPanel, /verificationStatus:/);
  assert.match(groundedPanel, /isEstimate: true/);
  assert.match(groundedPanel, /<Stage6BudgetPanel/);

  // Stage6BudgetPanel uses Stage 5 estimator directly
  assert.match(budgetPanel, /shared\/tripBudgetEstimator/);
  assert.match(budgetPanel, /estimateTripBudget/);
  assert.match(budgetPanel, /updateBudgetAssumption/);
  assert.match(budgetPanel, /missingPriceCategories/);
  assert.match(budgetPanel, /Estimates only — not guaranteed achievable/);
  assert.match(budgetPanel, /data-testid="stage6-budget-per-person"/);
  assert.match(budgetPanel, /data-testid="stage6-budget-group-total"/);

  // MapLibre GPS current-location indicator parity (theme-aware, no direct fetch/OSM calls)
  assert.match(mapLibre, /maplibre-current-location-indicator/);
  assert.match(mapLibre, /useTheme/);
  assert.match(mapLibre, /THEME_PALETTES/);
  assert.match(mapLibre, /gpsMarkerRef\.current\?\.remove\(\)/);
  assert.match(mapLibre, /gpsMarkerRef\.current\.setLngLat/);
  assert.doesNotMatch(mapLibre, /fetch\(/);
  assert.doesNotMatch(mapLibre, /nominatim|overpass/i);
  assert.match(explore, /nearbyAnchor=\{nearbyAnchor\}/);

  // ItineraryPlannerMap & InteractiveMap distinguish straight-line/unverified vs verified road legs
  assert.match(plannerMap, /data-testid="planner-route-leg-legend"/);
  assert.match(plannerMap, /Straight-line est\./);
  assert.match(plannerMap, /Verified road/);
  assert.match(plannerMap, /Unverified/);
  assert.match(interactiveMap, /data-route-leg-kind=\{seg\.kind\}/);
  assert.match(interactiveMap, /routeLegs\?: InteractiveMapRouteLeg\[\]/);
});

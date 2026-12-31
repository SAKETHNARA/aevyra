import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItineraryStop,
  calculateHaversineDistanceKm,
  createHaversineRouteLeg,
  createUnverifiedRouteLeg,
  createZeroCostRoutingPolicy,
  moveItineraryStopAcrossDays,
  recomputeItinerarySchedule,
  removeItineraryStop,
  reorderStopsWithinDay,
  updateItineraryStop,
} from '../../shared/itineraryScheduling';
import type {Itinerary, ItineraryStop} from '../../shared/tripPlannerContracts';
import {validateItinerary} from '../../shared/tripPlannerContracts';

const candidates = [
  {id: 'place-a', lat: 28.6139, lon: 77.209, name: 'Delhi'},
  {id: 'place-b', lat: 28.7041, lon: 77.1025, name: 'North Delhi'},
  {id: 'place-c', lat: 27.1767, lon: 78.0081, name: 'Agra'},
  {id: 'place-d', lat: 26.9124, lon: 75.7873, name: 'Jaipur'},
];

function stop(id: string, placeCandidateId: string, dayIndex: number, order: number): ItineraryStop {
  return {
    id,
    placeCandidateId,
    name: candidates.find((candidate) => candidate.id === placeCandidateId)?.name ?? placeCandidateId,
    dayIndex,
    order,
    timeWindow: null,
    mealWindow: null,
    visitDurationMin: 90,
    notes: [],
    isUserEdited: false,
    provenance: 'manual',
    sourceIds: [`manual:${placeCandidateId}`],
  };
}

function baseItinerary(): Itinerary {
  return {
    title: 'North India outline',
    days: [
      {dayIndex: 1, title: 'Delhi', stopIds: ['stop-a', 'stop-b'], timeWindow: null, mealWindows: [], notes: []},
      {dayIndex: 2, title: 'Agra', stopIds: ['stop-c'], timeWindow: null, mealWindows: [], notes: []},
    ],
    stops: [stop('stop-a', 'place-a', 1, 1), stop('stop-b', 'place-b', 1, 2), stop('stop-c', 'place-c', 2, 1)],
    routeLegs: [],
  };
}

test('reorder and move operations recalculate affected legs, orders, windows, and totals', () => {
  const initial = recomputeItinerarySchedule(baseItinerary(), candidates, {dayStartTime: '08:00', straightLineSpeedKmh: 30});
  assert.deepEqual(initial.itinerary.days[0].stopIds, ['stop-a', 'stop-b']);
  assert.deepEqual(initial.itinerary.routeLegs.map((leg) => [leg.fromStopId, leg.toStopId]), [['stop-a', 'stop-b']]);
  assert.equal(initial.dayTotals[0].visitDurationMin, 180);
  assert.equal(initial.tripTotals.stopCount, 3);
  assert.ok(initial.itinerary.stops.every((item) => item.timeWindow));

  const reordered = reorderStopsWithinDay(initial.itinerary, 1, 0, 1, candidates);
  assert.deepEqual(reordered.itinerary.days[0].stopIds, ['stop-b', 'stop-a']);
  assert.deepEqual(reordered.itinerary.routeLegs.map((leg) => [leg.fromStopId, leg.toStopId]), [['stop-b', 'stop-a']]);
  assert.equal(reordered.itinerary.stops.find((item) => item.id === 'stop-b')?.order, 1);

  const moved = moveItineraryStopAcrossDays(reordered.itinerary, 'stop-a', 1, 2, candidates, 0);
  assert.deepEqual(moved.itinerary.days[0].stopIds, ['stop-b']);
  assert.deepEqual(moved.itinerary.days[1].stopIds, ['stop-a', 'stop-c']);
  assert.deepEqual(moved.itinerary.routeLegs.map((leg) => [leg.fromStopId, leg.toStopId]), [['stop-a', 'stop-c']]);
  assert.equal(moved.itinerary.stops.find((item) => item.id === 'stop-a')?.dayIndex, 2);
  assert.equal(moved.tripTotals.stopCount, 3);
  assert.ok(validateItinerary(moved.itinerary));
});

test('Haversine legs remain estimates and never claim verified road distance or ETA', () => {
  const distance = calculateHaversineDistanceKm({lat: 28.6139, lon: 77.209}, {lat: 28.7041, lon: 77.1025});
  const leg = createHaversineRouteLeg('from', 'to', {lat: 28.6139, lon: 77.209}, {lat: 28.7041, lon: 77.1025});
  assert.ok(distance > 0);
  assert.equal(leg.mode, 'straight_line');
  assert.equal(leg.source, 'haversine_estimate');
  assert.equal(leg.isEstimate, true);
  assert.equal(leg.verifiedRoadDistanceKm, null);
  assert.equal(leg.verifiedRoadDurationMin, null);
  assert.equal(leg.uncertainty, 'straight_line_only');
  assert.equal(leg.estimateBasis, 'haversine_distance_and_assumed_speed');
});

test('zero-cost routing policy disables external road routing and marks missing legs unverified', () => {
  const policy = createZeroCostRoutingPolicy();
  const leg = policy.createLeg('from', 'to', null, null);
  assert.equal(policy.costInr, 0);
  assert.equal(policy.paidApiCallsAllowed, false);
  assert.equal(policy.externalRoadRouting, 'disabled_by_default');
  assert.equal(leg.mode, 'unknown');
  assert.equal(leg.source, 'unverified');
  assert.equal(leg.isEstimate, true);
  assert.equal(leg.distanceKm, null);
  assert.equal(leg.durationMin, null);
  assert.equal(leg.verifiedRoadDistanceKm, null);
  assert.equal(leg.verifiedRoadDurationMin, null);
  assert.equal(leg.uncertainty, 'road_route_unavailable');
});

test('add, update, and remove helpers remain pure and preserve a non-empty day structure', () => {
  const original = baseItinerary();
  const added = addItineraryStop(original, 2, stop('stop-d', 'place-d', 2, 99), candidates, 1);
  assert.deepEqual(added.itinerary.days[1].stopIds, ['stop-c', 'stop-d']);
  assert.equal(original.days[1].stopIds.length, 1);

  const updated = updateItineraryStop(added.itinerary, 'stop-d', {notes: ['User note'], visitDurationMin: 150}, candidates);
  const updatedStop = updated.itinerary.stops.find((item) => item.id === 'stop-d');
  assert.deepEqual(updatedStop?.notes, ['User note']);
  assert.equal(updatedStop?.visitDurationMin, 150);
  assert.equal(updatedStop?.isUserEdited, true);

  const removed = removeItineraryStop(updated.itinerary, 'stop-c', candidates);
  assert.deepEqual(removed.itinerary.days[1].stopIds, ['stop-d']);
  const removedLast = removeItineraryStop(removed.itinerary, 'stop-d', candidates);
  assert.equal(removedLast.itinerary.days.length, 2);
  assert.deepEqual(removedLast.itinerary.days[1].stopIds, []);
  assert.ok(validateItinerary(removedLast.itinerary));
});

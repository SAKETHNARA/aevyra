import {strict as assert} from 'node:assert';
import test from 'node:test';
import {analyzeTripSchedule} from '../../frontend/src/services/itinerary/itineraryBuilderEngine';
import {
  computeDepartureTime,
  detectDuplicatesInTrip,
  suggestOpenTimeSlot,
} from '../../frontend/src/services/itinerary/schedulingAssistant';
import {makeActivity, makeTrip} from '../fixtures/itineraryFixtures';

test('valid single-day trip has no invalid date issue', () => {
  const result = analyzeTripSchedule(makeTrip());
  assert.equal(result.issues.some((issue) => issue.id === 'trip-invalid-dates'), false);
});

test('reversed trip dates are reported as an error', () => {
  const result = analyzeTripSchedule(makeTrip({startDate: '2026-01-11', endDate: '2026-01-10'}));
  assert.equal(result.issues.some((issue) => issue.id === 'trip-invalid-dates'), true);
});

test('invalid durations are clamped to the production minimum', () => {
  assert.equal(computeDepartureTime('09:00', 0), '09:15');
  assert.equal(computeDepartureTime('09:00', -20), '09:15');
});

test('open-slot suggestion avoids existing occupied intervals', () => {
  const slot = suggestOpenTimeSlot(
    [makeActivity({arrivalTime: '08:00', departureTime: '10:00'})],
    60,
    '08:00',
    '12:00',
  );
  assert.deepEqual(slot, {arrivalTime: '10:00', departureTime: '11:00'});
});

test('overlapping activity times are reported without mutating activities', () => {
  const first = makeActivity({id: 'act-first', arrivalTime: '09:00', departureTime: '11:00'});
  const second = makeActivity({id: 'act-second', arrivalTime: '10:30', departureTime: '12:00'});
  const trip = makeTrip({days: [{...makeTrip().days[0], activities: [first, second]}]});
  const result = analyzeTripSchedule(trip);

  assert.equal(result.issues.some((issue) => issue.code === 'overlap'), true);
  assert.equal(first.arrivalTime, '09:00');
  assert.equal(second.arrivalTime, '10:30');
});

test('duplicate detection follows place identity while preserving activity identity', () => {
  const activity = makeActivity({id: 'act-one', placeId: 'dest:jaipur'});
  const trip = makeTrip({days: [{...makeTrip().days[0], activities: [activity]}]});
  const matches = detectDuplicatesInTrip(trip, {placeId: 'dest:jaipur', name: 'Different label'});

  assert.equal(matches.length, 1);
  assert.equal(matches[0].activityId, 'act-one');
});

test('locked and mandatory activity counts are retained in schedule analysis', () => {
  const activity = makeActivity({locked: true, mandatory: true});
  const trip = makeTrip({days: [{...makeTrip().days[0], activities: [activity]}]});
  const result = analyzeTripSchedule(trip);

  assert.equal(result.lockedCount, 1);
  assert.equal(result.mandatoryCount, 1);
});

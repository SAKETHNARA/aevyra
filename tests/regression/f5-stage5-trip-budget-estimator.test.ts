import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateTripBudget,
  updateBudgetAssumption,
  updateBudgetAssumptions,
} from '../../shared/tripBudgetEstimator';
import type {Itinerary} from '../../shared/tripPlannerContracts';
import {validateBudgetEstimate} from '../../shared/tripPlannerContracts';

const tripRequest = {
  origin: 'Delhi',
  destinationOrRegion: 'Rajasthan',
  durationDays: 4,
  travellersCount: 3,
  interests: ['heritage'],
  travelStyle: 'standard',
  transportPreference: 'rail',
  currency: 'INR' as const,
  missingFields: ['dates', 'budgetPerPersonInr'],
};

const itinerary: Itinerary = {
  title: 'Rajasthan outline',
  days: [
    {dayIndex: 1, title: 'Jaipur', stopIds: ['stop-1'], timeWindow: null, mealWindows: [], notes: []},
    {dayIndex: 2, title: 'Agra', stopIds: ['stop-2'], timeWindow: null, mealWindows: [], notes: []},
  ],
  stops: [
    {id: 'stop-1', placeCandidateId: 'place-jaipur', name: 'Jaipur', dayIndex: 1, order: 1, timeWindow: null, mealWindow: null, visitDurationMin: 120, notes: [], isUserEdited: false, provenance: 'manual', sourceIds: ['manual:jaipur']},
    {id: 'stop-2', placeCandidateId: 'place-agra', name: 'Agra', dayIndex: 2, order: 1, timeWindow: null, mealWindow: null, visitDurationMin: 120, notes: [], isUserEdited: false, provenance: 'manual', sourceIds: ['manual:agra']},
  ],
  routeLegs: [],
};

test('budget estimator computes transparent INR per-person and group totals', () => {
  const result = estimateTripBudget(tripRequest, itinerary, {
    transportPerPersonInr: 1_000,
    accommodationPerNightInr: 3_000,
    foodPerPersonPerDayInr: 500,
    activitiesPerStopInr: 250,
    contingencyPercent: 10,
  });

  // Transport 1000 + stay 6000 + food 2000 + activities 500 + contingency 950.
  assert.equal(result.perPersonInr.amountInr, 10_450);
  assert.equal(result.groupTotalInr.amountInr, 31_350);
  assert.deepEqual(result.missingPriceCategories, []);
  assert.equal(result.perPersonInr.isEstimate, true);
  assert.equal(result.groupTotalInr.isEstimate, true);
  assert.equal(result.transport.provenance, 'user_override');
  assert.equal(result.accommodation.provenance, 'derived_assumption');
  assert.ok(validateBudgetEstimate(result));
});

test('assumption helpers update cleanly and recalculate without mutating prior overrides', () => {
  const initial = {transportPerPersonInr: 1_000, foodPerPersonPerDayInr: 400};
  const changedFood = updateBudgetAssumption(initial, 'foodPerPersonPerDayInr', 650);
  assert.deepEqual(initial, {transportPerPersonInr: 1_000, foodPerPersonPerDayInr: 400});
  assert.equal(changedFood.foodPerPersonPerDayInr, 650);

  const complete = updateBudgetAssumptions(changedFood, {
    accommodationPerNightInr: 2_000,
    activitiesPerStopInr: 100,
    contingencyPercent: 5,
  });
  assert.equal(complete.contingencyPercent, 5);
  assert.equal(complete.contingencyPerPersonInr, undefined);
  const result = estimateTripBudget(tripRequest, itinerary, complete);
  assert.equal(result.missingPriceCategories.length, 0);
  assert.ok((result.perPersonInr.amountInr ?? 0) > 0);
});

test('missing or unverified prices remain null and are explicitly flagged', () => {
  const result = estimateTripBudget(tripRequest, itinerary, {transportPerPersonInr: 900});
  assert.equal(result.transport.amountInr, 900);
  assert.equal(result.accommodation.amountInr, null);
  assert.equal(result.food.amountInr, null);
  assert.equal(result.activities.amountInr, null);
  assert.equal(result.contingency.amountInr, null);
  assert.deepEqual(result.missingPriceCategories, ['accommodation', 'food', 'activities', 'contingency']);
  assert.equal(result.perPersonInr.amountInr, null);
  assert.equal(result.groupTotalInr.amountInr, null);
  assert.match(result.disclaimer, /Incomplete estimate/);
  assert.ok(result.assumptions.some((item) => item.includes('unverified')));
  assert.ok(validateBudgetEstimate(result));
});

test('zero or invalid traveller counts are rejected before budget math', () => {
  assert.throws(
    () => estimateTripBudget({...tripRequest, travellersCount: 0}, itinerary, {}),
    /TripRequest must use INR/,
  );
  assert.throws(
    () => estimateTripBudget({...tripRequest, travellersCount: -2}, itinerary, {}),
    /TripRequest must use INR/,
  );
  assert.throws(
    () => estimateTripBudget({...tripRequest, currency: 'USD'}, itinerary, {}),
    /TripRequest must use INR/,
  );
});

test('contingency percentage remains missing when its base categories are incomplete', () => {
  const result = estimateTripBudget(tripRequest, itinerary, {contingencyPercent: 12});
  assert.equal(result.contingency.amountInr, null);
  assert.equal(result.contingency.provenance, 'missing_unverified');
  assert.ok(result.contingency.notes.some((note) => note.includes('every base price category')));
  assert.ok(result.missingPriceCategories.includes('contingency'));
});

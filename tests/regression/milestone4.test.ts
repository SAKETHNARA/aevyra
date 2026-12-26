import test from 'node:test';
import assert from 'node:assert/strict';
import {workspacePrefix} from '../../frontend/src/store/workspaceScope';
import {buildStylePresetConfig, simulateTripBudget} from '../../frontend/src/services/budget/budgetSimulatorEngine';
import {localWalkingDraft, defaultSurpriseProvider, buildSurpriseDraftItinerary} from '../../frontend/src/services/surprise/surpriseRecommendationEngine';
import {calendarDate, departureReview} from '../../frontend/src/services/itinerary/departureReview';
import type {SurprisePreferences} from '../../frontend/src/types';

const input: SurprisePreferences = {
  startingLocation: 'Delhi', dateMode: 'days', startDate: '', endDate: '', numDays: 2,
  totalBudgetInr: 50000, travellers: 1, travellerType: 'Solo', transport: 'Bus',
  maxDistanceKm: null, pace: 'Balanced', moods: ['Budget-friendly'], interests: [],
  foodPreference: '', excludeVisited: false, excludedDestinationIds: [],
};
const recommend = (patch: Partial<SurprisePreferences>) =>
  defaultSurpriseProvider.generateRecommendation({...input, ...patch});

for (const totalBudgetInr of [0, 100, 500, 1000, 3000, 5000, 10000, 50000]) {
  test('group limit ₹' + totalBudgetInr + ' survives simulation and recommendation', async () => {
    const config = buildStylePresetConfig('example', 'budget', {totalBudgetInr});
    const result = simulateTripBudget(config);
    assert.equal(result.totalBudgetPaise, totalBudgetInr * 100);
    assert.equal(result.isOverBudget, result.totalEstimatedPaise > totalBudgetInr * 100);
    const walk = localWalkingDraft({...input, totalBudgetInr}, '2027-01-23', 2);
    assert.equal(walk.budgetInr, totalBudgetInr);
    assert.equal(walk.days.length, 2);
    assert.equal(walk.days[0].activities.length, 3);
    assert.ok(walk.days.flatMap(d => d.activities).every(a => a.estimatedExpenseInr === 0));
    const response = await recommend({totalBudgetInr});
    if (totalBudgetInr === 50000) assert.ok(response.primary);
    if (!response.primary) assert.ok(response.failures.some(f => f.constraint === 'budget'));
    for (const option of [response.primary, ...response.alternatives]) {
      if (!option) continue;
      assert.ok(option.estimatedBudgetRangeInr.max <= totalBudgetInr);
      const draft = buildSurpriseDraftItinerary(option, {...input, totalBudgetInr});
      assert.equal(draft.budgetInr, totalBudgetInr);
      assert.ok(draft.days.flatMap(d => d.activities).reduce((n, a) => n + a.estimatedExpenseInr, 0) <= totalBudgetInr);
    }
  });
}

test('group travel allowance and distance constrain the catalog', async () => {
  assert.equal((await recommend({returnTravelInr: 50000})).status, 'no_match');
  assert.equal((await recommend({maxDistanceKm: 1})).status, 'no_match');
  assert.equal((await recommend({travellers: 30, travellerType: 'Group'})).status, 'no_match');
  assert.equal((await recommend({numDays: 1})).status, 'no_match');
});

test('account switch, logout and mixed legacy data fail closed', () => {
  const raw = JSON.stringify({trips: [{cloudOwnerId: 'A'}]});
  assert.equal(workspacePrefix(raw, 'A'), '');
  assert.notEqual(workspacePrefix(raw, 'B'), '');
  assert.notEqual(workspacePrefix(raw), '');
  assert.notEqual(workspacePrefix(null, 'A'), workspacePrefix(null, 'B'));
  assert.notEqual(workspacePrefix('{', 'A'), '');
  assert.notEqual(workspacePrefix(JSON.stringify({trips: [{cloudOwnerId: 'A'}, {cloudOwnerId: 'B'}]}), 'A'), '');
});

test('departure review detects invalid calendar dates, duplicate locked stops, multiple cities and overspend without editing', async () => {
  assert.equal(calendarDate('2027-02-29'), false);
  assert.equal(calendarDate('2028-02-29'), true);
  const result = await recommend({});
  assert.ok(result.primary);
  const draft = buildSurpriseDraftItinerary(result.primary, input);
  const trip = {...draft, id: 'check', revision: 1, budgetInr: 0, createdAt: '', updatedAt: ''};
  trip.destinations.push('Agra');
  const stops = trip.days[0].activities;
  stops.push({...stops[0], id: 'other', locked: true});
  const before = JSON.stringify(trip);
  const review = departureReview(trip, '2099-01-01').join(' ');
  for (const term of ['ended', 'repeated', 'locked', 'exceed', 'intercity', 'overnight']) assert.ok(review.includes(term));
  assert.equal(JSON.stringify(trip), before);
});

import {itineraryText} from '../../frontend/src/services/itinerary/exportSummary';
import {beginDriveConnection, getDriveConnectionState, listDriveMedia} from '../../frontend/src/services/drive/driveService';
import {requestAiItineraryDraft} from '../../frontend/src/services/ai/client';

test('schedule export omits account, origin, notes, member, map and financial data', () => {
  const draft = localWalkingDraft(input, '2027-01-01', 1);
  draft.days[0].activities[0].notes = 'private';
  const text = itineraryText({...draft, cloudOwnerId: 'private', id: 'private', createdAt: '', updatedAt: '', revision: 1});
  assert.match(text, /09:00/);
  assert.match(text, /Packed lunch/);
  assert.doesNotMatch(text, /private|Organizer|Delhi|50000|coordinates/);
});

test('Drive rejects off-origin OAuth and malformed provider state and media', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({authorizationUrl: 'https://example.org/'}));
  assert.equal((await beginDriveConnection('test')).authorizationUrl, undefined);
  assert.equal((await getDriveConnectionState()).connected, false);
  await assert.rejects(listDriveMedia('test'));
  fetchMock.mock.mockImplementation(async () => Response.json({authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=sample'}));
  assert.ok((await beginDriveConnection('test')).authorizationUrl);
});

test('AI draft handles malformed success, quota, expired credentials, timeout and offline without retries', async t => {
  const requests = t.mock.method(globalThis, 'fetch', async () => Response.json({structured: {days: []}}));
  assert.equal((await requestAiItineraryDraft('Delhi')).ok, false);
  for (const status of [401, 429, 503]) {
    requests.mock.mockImplementation(async () => Response.json({error: 'Unavailable'}, {status}));
    assert.equal((await requestAiItineraryDraft('Delhi')).provider, 'offline');
  }
  for (const name of ['TimeoutError', 'NetworkError']) {
    requests.mock.mockImplementation(async () => { throw new DOMException('Unavailable', name); });
    assert.equal((await requestAiItineraryDraft('Delhi')).ok, false);
    assert.equal((await getDriveConnectionState()).connected, false);
  }
  assert.equal(requests.mock.callCount(), 8);
});

for (const [startingLocation, travellers, travellerType, transport, mood] of [
  ['Hyderabad', 2, 'Couple', 'Train', 'Spiritual'],
  ['Bengaluru', 5, 'Family', 'Car', 'Road trip'],
  ['Kochi', 3, 'Friends', 'Bus', 'Nature'],
] as const) {
  test(startingLocation + ' · ' + travellerType + ' · ' + mood + ' group draft', async () => {
    const prefs: SurprisePreferences = {...input, startingLocation, travellers, travellerType, transport, moods: [mood],
      totalBudgetInr: 150000, returnTravelInr: 4000, numDays: 3, pace: 'Fast-paced'};
    const result = await recommend(prefs);
    assert.ok(result.primary);
    const draft = buildSurpriseDraftItinerary(result.primary, prefs);
    assert.equal(draft.travellers, travellers);
    assert.equal(draft.transportMode, transport);
    assert.equal(draft.days.length, 3);
    assert.ok(draft.days.every(d => d.activities.some(a => a.activityKind === 'meal')));
    assert.ok(result.primary.estimatedBudgetRangeInr.max <= prefs.totalBudgetInr);
  });
}

test('unknown origin cannot bypass a hard distance limit', async () => {
  assert.equal((await recommend({startingLocation: 'Unindexed town', maxDistanceKm: 5})).status, 'no_match');
});

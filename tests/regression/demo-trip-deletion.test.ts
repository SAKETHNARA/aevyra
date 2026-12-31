import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {resolveInitialWorkspaceFromRaw} from '../../frontend/src/store/itineraryStore';
import {isMissingCloudRpcResult} from '../../frontend/src/services/supabase/cloudRepository';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

const guestMeta = {
  guestId: 'guest_test_1',
  ownerAccountId: null,
  mergeStatus: 'local_only' as const,
  schemaVersion: 2,
  lastModifiedAt: '2026-12-31T00:00:00.000Z',
};

test('demo trip deletion persists an empty trip list across reload without re-seeding', () => {
  const emptySavedWorkspace = JSON.stringify({
    schemaVersion: 2,
    activeTripId: '',
    guestMeta,
    trips: [],
  });

  const guestReload = resolveInitialWorkspaceFromRaw(emptySavedWorkspace, guestMeta, false);
  assert.ok(guestReload);
  assert.deepEqual(guestReload.trips, []);
  assert.equal(guestReload.activeTripId, '');

  const authReload = resolveInitialWorkspaceFromRaw(emptySavedWorkspace, guestMeta, true);
  assert.ok(authReload);
  assert.deepEqual(authReload.trips, []);
  assert.equal(authReload.activeTripId, '');
});

test('authenticated workspaces strip starter demo trips and never seed defaults on empty storage', () => {
  const store = read('frontend/src/store/itineraryStore.tsx');
  assert.match(store, /if \(isAuthenticated\) \{\s*return \{\s*schemaVersion: 2,\s*activeTripId: '',\s*guestMeta,\s*trips: \[\]/);
  assert.doesNotMatch(store, /const next = remaining\.length \? remaining : \[buildSeededTrips\(guestMeta\)\[0\]\]/);

  const legacyWithDemo = JSON.stringify({
    schemaVersion: 2,
    activeTripId: 'trip-manali-autumn',
    guestMeta,
    trips: [
      {
        id: 'trip-manali-autumn',
        title: 'Himachal & Lahaul Autumn Loop',
        startingLocation: 'Hyderabad',
        destinations: ['Manali'],
        routeLabel: 'Hyderabad → Manali',
        startDate: '2027-01-10',
        endDate: '2027-01-14',
        status: 'upcoming',
        travellers: 2,
        budgetInr: 40000,
        planningMode: 'auto',
        dailyStartTime: '08:00',
        dailyEndTime: '20:30',
        interests: [],
        foodPreference: 'Local',
        isSampleDemo: true,
        members: [],
        days: [],
      },
    ],
  });

  const authResolved = resolveInitialWorkspaceFromRaw(legacyWithDemo, guestMeta, true);
  assert.ok(authResolved);
  assert.deepEqual(authResolved.trips, []);
  assert.equal(authResolved.activeTripId, '');
});

test('MyTripsPage allows deleting demo trips and handles missing cloud deletion RPCs gracefully', () => {
  const tripsPage = read('frontend/src/pages/MyTripsPage.tsx');
  assert.doesNotMatch(tripsPage, /Demo trips are protected and cannot be deleted/);
  assert.match(tripsPage, /isMissingCloudRpcResult/);
  assert.match(tripsPage, /deleteLocalTrip\(trip\.id\)/);

  assert.equal(isMissingCloudRpcResult({errorCode: 'PGRST202', error: 'Not found'}), true);
  assert.equal(isMissingCloudRpcResult({errorCode: '42883', error: 'function does not exist'}), true);
  assert.equal(isMissingCloudRpcResult({httpStatus: 404, error: 'HTTP 404'}), true);
  assert.equal(isMissingCloudRpcResult({errorCode: '42501', error: 'permission denied'}), false);
});

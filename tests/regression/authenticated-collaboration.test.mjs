import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {persistAuthenticatedTrip} from '../../frontend/src/components/auth/AuthenticatedCloudSync.tsx';
import {insertTripWithRetry} from '../../frontend/src/services/supabase/cloudRepository.ts';

const root = resolve(process.cwd());
const store = readFileSync(resolve(root, 'frontend/src/store/collaborationStore.tsx'), 'utf8');
const page = readFileSync(resolve(root, 'frontend/src/pages/TripCollaborationPage.tsx'), 'utf8');
const repository = readFileSync(resolve(root, 'frontend/src/services/supabase/cloudCollaborationRepository.ts'), 'utf8');
const members = readFileSync(resolve(root, 'frontend/src/components/collaboration/TripMembersSection.tsx'), 'utf8');
const sync = readFileSync(resolve(root, 'frontend/src/components/auth/AuthenticatedCloudSync.tsx'), 'utf8');
const itinerary = readFileSync(resolve(root, 'frontend/src/store/itineraryStore.tsx'), 'utf8');

test('authenticated collaboration does not use local simulated actors', () => {
  assert.match(store, /loadCloudCollaboration/);
  assert.match(store, /if \(cloudWorkspaces\[tripId\]\) return;/);
  assert.match(members, /!cloudMode &&/);
  assert.match(page, /Trip access denied/);
});

test('authenticated trip creation carries an owner marker and waits for sync completion', () => {
  assert.match(itinerary, /cloudOwnerId: user\?\.id/);
  assert.match(sync, /trip\.cloudOwnerId === user\.id/);
  assert.match(sync, /aevyra-cloud-sync-start/);
  assert.match(sync, /aevyra-cloud-sync-complete/);
  assert.match(readFileSync(resolve(root, 'frontend/src/services/supabase/cloudRepository.ts'), 'utf8'), /canonical owner membership/);
});

test('general collaboration route uses the authorized cloud trip catalog', () => {
  assert.match(repository, /listAuthorizedCloudTrips/);
  assert.match(store, /authorizedCloudTrips/);
  assert.match(page, /user \? collab\.authorizedCloudTrips\[0\]/);
  assert.match(page, /Create Trip/);
});

test('invitation flow uses the protected RPCs and never simulates cloud acceptance', () => {
  assert.match(repository, /create_trip_invitation/);
  assert.match(repository, /accept_trip_invitation/);
  assert.match(repository, /revoke_trip_invitation/);
  assert.match(store, /Cloud invitations must be accepted by the invited authenticated account/);
  assert.match(page, /acceptCloudInvitation/);
});

test('cloud collaboration writes are routed to member, suggestion, poll and vote repositories', () => {
  for (const name of ['changeCloudMemberRole', 'removeCloudMember', 'createCloudSuggestion', 'createCloudPoll', 'castCloudVote']) {
    assert.match(repository, new RegExp(`export async function ${name}`));
    assert.match(store, new RegExp(name));
  }
  assert.match(repository, /subscribeToCloudCollaboration/);
  assert.match(repository, /trip_poll_votes/);
});

test('unsupported cloud features fail truthfully instead of falling back to local state', () => {
  assert.match(store, /Cloud activity comments are not represented in the applied schema/);
  assert.match(store, /Cloud itinerary proposals are not represented in the applied schema/);
  assert.match(store, /Cloud member preferences are not represented in the applied schema/);
  assert.match(store, /Cloud privacy updates require the incremental revisioned trip-settings contract/);
});

test('authenticated trip persistence only succeeds after the repository confirms a cloud id', async () => {
  const trip = {id: 'trip-local-1', title: 'Test trip'};
  const calls = [];
  const saved = await persistAuthenticatedTrip('user-1', trip, async (ownerId, value) => {
    calls.push({ownerId, value});
    return {ok: true, data: {cloudTripId: 'cloud-trip-1'}};
  });
  assert.deepEqual(saved, {cloudTripId: 'cloud-trip-1'});
  assert.equal(calls[0].ownerId, 'user-1');
  assert.equal(calls[0].value, trip);

  await assert.rejects(
    () => persistAuthenticatedTrip('user-1', trip, async () => ({ok: false, error: 'permission denied (code=42501, status=403)'})),
    /trip aggregate save failed: permission denied/,
  );
});

test('new trip persistence uses INSERT and resolves duplicate retries without an UPDATE grant', async () => {
  const trip = {id: 'trip-local-2', title: 'Insert test', budgetInr: 100, status: 'upcoming', revision: 1, updatedAt: '2026-12-19T00:00:00.000Z'};
  const calls = [];
  let readCount = 0;
  const builder = {
    insert(payload) { calls.push(['insert', payload]); return Promise.resolve({error: null}); },
    select(fields) { calls.push(['select', fields]); return this; },
    eq(field, value) { calls.push(['eq', field, value]); return this; },
    maybeSingle: async () => ({data: readCount++ === 0 ? null : {id: 'cloud-2', revision: 1}, error: null}),
  };
  const client = {from: (table) => {calls.push(['from', table]); return builder;}};
  const inserted = await insertTripWithRetry(client, 'user-1', trip);
  assert.deepEqual(inserted.data, {cloudTripId: 'cloud-2', existingRevision: 1});
  assert.equal(calls.some(([name]) => name === 'upsert'), false);
  assert.equal(calls.find(([name]) => name === 'insert')[0], 'insert');

  let firstInsert = true;
  const duplicateBuilder = {
    insert() { return Promise.resolve({error: firstInsert ? (firstInsert = false, {code: '23505', message: 'duplicate key'}) : null}); },
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({data: readCount++ === 0 ? null : {id: 'cloud-existing', revision: 1}, error: null}),
  };
  const duplicateClient = {from: () => duplicateBuilder};
  const retried = await insertTripWithRetry(duplicateClient, 'user-1', trip);
  assert.deepEqual(retried.data, {cloudTripId: 'cloud-existing', existingRevision: 1});
});

test('trip 403 contract is covered by the migration and the UI reports local save before cloud confirmation', () => {
  const repositorySource = readFileSync(resolve(root, 'frontend/src/services/supabase/cloudRepository.ts'), 'utf8');
  const migration = readFileSync(resolve(root, 'supabase/migrations/20261218220000_milestone_2_core.sql'), 'utf8');
  const plan = readFileSync(resolve(root, 'frontend/src/pages/PlanTripPage.tsx'), 'utf8');
  assert.match(migration, /revoke update on public\.trips from authenticated/);
  assert.match(repositorySource, /\.from\('trips'\)\s*\.insert\(/);
  assert.doesNotMatch(repositorySource, /\.from\('trips'\)\s*\.upsert\(/);
  assert.match(repositorySource, /update_trip_snapshot/);
  assert.match(plan, /locally; syncing to cloud/);
});

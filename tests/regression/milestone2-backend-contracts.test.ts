import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {acceptsExpectedRevision, validateExpenseSplitPayload} from '../../frontend/src/services/supabase/cloudContracts';

const root = resolve(process.cwd());
const migration = readFileSync(resolve(root, 'supabase/migrations/20261218220000_milestone_2_core.sql'), 'utf8');
const repository = readFileSync(resolve(root, 'frontend/src/services/supabase/cloudRepository.ts'), 'utf8');
const applyGuide = readFileSync(resolve(root, 'supabase/APPLY_MILESTONE_2.md'), 'utf8');

test('Milestone 2 migration has explicit memory ownership and same-trip references', () => {
  assert.match(migration, /owner_id uuid references auth\.users/);
  assert.match(migration, /trip_id is null and owner_id is not null and uploader_member_id is null/);
  assert.match(migration, /memories_read.*owner_id=auth\.uid\(\)/s);
  assert.match(migration, /foreign key\(trip_id,uploader_member_id\)/);
  assert.match(migration, /foreign key\(trip_id,day_id\)/);
  assert.match(migration, /foreign key\(trip_id,payer_member_id\)/);
  assert.match(migration, /foreign key\(trip_id,option_id\)/);
  assert.match(migration, /foreign key\(trip_id,actor_member_id\)/);
});

test('Milestone 2 migration protects ownership, votes, invitations and public projection', () => {
  assert.match(migration, /is_trip_owner\(target_trip\)/);
  assert.match(migration, /canonical owner membership cannot be changed/);
  assert.match(migration, /cast_poll_vote/);
  assert.match(migration, /status='open'/);
  assert.match(migration, /extensions\.digest\(convert_to\(raw_token,'utf8'\),'sha256'\)/);
  assert.match(migration, /accept_trip_invitation/);
  assert.match(migration, /get_public_trip_preview/);
  assert.match(migration, /revoke all on all tables in schema public from anon,authenticated/);
});

test('Milestone 2 application contract uses protected expense writes and full collaboration realtime', () => {
  assert.match(repository, /rpc\('replace_expense'/);
  assert.match(repository, /uploader_member_id/);
  for (const table of ['expense_splits', 'trip_poll_options', 'trip_poll_votes', 'trip_suggestions', 'trip_history', 'journey_sessions', 'memories', 'trip_settlements']) {
    assert.match(repository, new RegExp(`table: '${table}'`));
  }
});

test('remote application guide distinguishes every application table and remote authorization', () => {
  for (const table of ['profiles', 'saved_destinations', 'guest_migrations', 'trip_public_shares']) assert.match(applyGuide, new RegExp(`'${table}'`));
  assert.match(applyGuide, /Remote authorization test procedure/);
  assert.match(applyGuide, /Do not use the SQL Editor or service-role credentials/);
});

test('client expense contract rejects malformed, duplicate, cross-trip and unreconciled splits', () => {
  const members = new Set(['member-a', 'member-b']);
  assert.equal(validateExpenseSplitPayload(1000, [{memberId: 'member-a', sharePaise: 600}, {memberId: 'member-b', sharePaise: 400}], members), true);
  assert.equal(validateExpenseSplitPayload(1000, [{memberId: 'member-a', sharePaise: 600}, {memberId: 'member-a', sharePaise: 400}], members), false);
  assert.equal(validateExpenseSplitPayload(1000, [{memberId: 'other-trip-member', sharePaise: 1000}], members), false);
  assert.equal(validateExpenseSplitPayload(1001, [{memberId: 'member-a', sharePaise: 1000}], members), false);
  assert.equal(validateExpenseSplitPayload(1000, [{memberId: '', sharePaise: 1000}], members), false);
});

test('client concurrency contract requires the exact expected revision and one-step increment', () => {
  assert.equal(acceptsExpectedRevision(4, 4, 5), true);
  assert.equal(acceptsExpectedRevision(5, 4, 5), false);
  assert.equal(acceptsExpectedRevision(4, 4, 6), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {getAuthGeneration, isCurrentAccountRequest, noteAuthIdentity} from '../../frontend/src/store/authRequestIdentity';

const root = resolve(process.cwd());
const read = (relative: string) => readFileSync(resolve(root, relative), 'utf8');

test('account generation rejects a pending account A result after logout and account B sign-in', () => {
  noteAuthIdentity(null);
  noteAuthIdentity('account-a');
  const accountAGeneration = getAuthGeneration();
  assert.equal(isCurrentAccountRequest('account-a', accountAGeneration), true);
  noteAuthIdentity(null);
  noteAuthIdentity('account-b');
  assert.equal(isCurrentAccountRequest('account-a', accountAGeneration), false);
  assert.equal(isCurrentAccountRequest('account-b', getAuthGeneration()), true);
});

test('async cloud reads, migration and synchronization carry account identity guards', () => {
  const itinerary = read('frontend/src/store/itineraryStore.tsx');
  const migrationPrompt = read('frontend/src/components/auth/GuestMigrationPrompt.tsx');
  const sync = read('frontend/src/components/auth/AuthenticatedCloudSync.tsx');
  const memories = read('frontend/src/pages/MemoriesPage.tsx');
  const repository = read('frontend/src/services/supabase/cloudRepository.ts');
  for (const source of [itinerary, migrationPrompt, sync, memories, repository]) {
    assert.match(source, /isCurrentAccountRequest|CloudRequestGuard/);
  }
  assert.match(itinerary, /if \(cancelled \|\| !isCurrentAccountRequest\(requestUserId, requestGeneration\)\) return/);
  assert.match(sync, /upsertExpense\(tripResult\.cloudTripId, expense, \(\) => isCurrentAccountRequest/);
  assert.match(migrationPrompt, /migrateGuestData\(requestUserId, guest, \(\) => isCurrentAccountRequest/);
  assert.match(memories, /uploadAbortRef\.current\?\.abort\(\)/);
  assert.match(memories, /if \(!requestIsCurrent\(\)\) return;/);
});

test('equal-revision saves are read-only and next revisions use one transactional RPC', () => {
  const repository = read('frontend/src/services/supabase/cloudRepository.ts');
  const migration = read('supabase/migrations/20261224113000_m4_transactional_trip_reconciliation.sql');
  assert.match(repository, /trip\.revision === \(existingTrip\.revision as number\)[\s\S]*?return \{ok: true, data: \{cloudTripId: existingTrip\.id as string\}\};/);
  assert.match(repository, /rpc\('reconcile_trip_snapshot'/);
  assert.match(migration, /for update/);
  assert.match(migration, /public\.is_trip_owner\(target_trip\)/);
  assert.match(migration, /delete from public\.trip_activities/);
  assert.match(migration, /delete from public\.trip_days/);
  assert.doesNotMatch(migration, /delete from public\.(expenses|memories|trip_members|trip_history)/);
  assert.match(migration, /grant execute on function public\.reconcile_trip_snapshot/);
});

test('transactional reconciliation respects restrictive day/activity FKs and preserves activity identity', () => {
  const migration = read('supabase/migrations/20261224113000_m4_transactional_trip_reconciliation.sql');
  const obsoleteActivityDelete = migration.indexOf('delete from public.trip_activities activity');
  const dayUpsert = migration.indexOf('insert into public.trip_days');
  const activityLoop = migration.lastIndexOf('for item in select * from jsonb_array_elements(next_activities) loop');
  const obsoleteDayDelete = migration.lastIndexOf('delete from public.trip_days day_row');
  assert.ok(obsoleteActivityDelete > -1 && dayUpsert > obsoleteActivityDelete);
  assert.ok(activityLoop > dayUpsert && obsoleteDayDelete > activityLoop);
  assert.match(migration, /where trip_id=saved_id and local_id=item->>'local_id'/);
  assert.match(migration, /revision changes only when an activity value or day actually changes/);
  assert.match(migration, /confdeltype.*RESTRICT|ON DELETE RESTRICT|trip_activities/);
});

test('transactional reconciliation validates bounds and authoritative/normalized consistency', () => {
  const migration = read('supabase/migrations/20261224113000_m4_transactional_trip_reconciliation.sql');
  assert.match(migration, /pg_column_size\(next_data\) > 4194304/);
  assert.match(migration, /day_count > 60 or activity_count > 1800/);
  assert.match(migration, /authoritative and normalized day payloads differ/);
  assert.match(migration, /authoritative and normalized activity payloads differ/);
  assert.match(migration, /malformed or oversized trip day/);
  assert.match(migration, /malformed or oversized trip activity/);
  assert.match(migration, /existing day number is incompatible with reconciliation offset/);
  assert.match(migration, /revoke execute on function public\.update_trip_snapshot/);
});

test('settings and map quota messaging are user-facing and reflect the supported fallback', () => {
  const settings = read('frontend/src/pages/SettingsPage.tsx');
  const app = read('frontend/src/App.tsx');
  assert.match(settings, /Guest preferences stay local; authenticated sync uses Supabase when configured\./);
  assert.match(settings, /Authenticated accounts can sync supported data through Supabase when configured\./);
  assert.doesNotMatch(settings, /Supabase Auth &amp; PostgreSQL sync is planned, but no cloud backup is active/);
  assert.match(app, /Live map service is temporarily unavailable\. Aevyra is using its curated Vector Map instead\./);
  assert.doesNotMatch(app, /Google Maps Platform quota reached\. If you are the app owner/);
});

test('Drive uploads are bounded before buffering and have bounded concurrency', () => {
  const server = read('backend/src/server.ts');
  const memories = read('frontend/src/pages/MemoriesPage.tsx');
  assert.match(server, /MAX_DRIVE_UPLOAD_BYTES = 100 \* 1024 \* 1024/);
  assert.match(server, /MAX_CONCURRENT_DRIVE_UPLOADS = 2/);
  assert.match(server, /reserveDriveUploadSlot, express\.raw\([\s\S]*limit: '100mb'/);
  assert.match(memories, /file\.size > MAX_DRIVE_UPLOAD_BYTES/);
  assert.match(memories, /up to 100 MB/);
});

test('read-only verification and deletion guard remain approval-gated', () => {
  const verification = read('supabase/verification/m4-final-read-only-verification.sql');
  const stageBVerification = read('supabase/verification/stage-b-read-only-verification.sql');
  const stageBPreflight = read('supabase/verification/stage-b-rpc-migration-preflight.sql');
  const stageBCorrections = read('supabase/verification/stage-b-essential-remote-corrections.sql');
  const deletionGuard = read('supabase/migrations/20261224093000_m4_trip_deletion_guard.sql');
  assert.match(verification, /relrowsecurity[\s\S]*relforcerowsecurity/);
  assert.match(verification, /information_schema\.table_privileges/);
  assert.match(verification, /information_schema\.routine_privileges/);
  assert.match(verification, /pg_constraint/);
  assert.match(verification, /pg_trigger/);
  assert.match(verification, /pg_policies/);
  assert.match(verification, /pg_publication_tables/);
  assert.match(verification, /Run only against an owner-approved/);
  assert.match(stageBVerification, /required_tables\(table_name\)[\s\S]*required_columns\(table_name, column_name\)/);
  assert.match(stageBVerification, /required_columns\(table_name, column_name\)/);
  assert.match(stageBVerification, /approximate_row_count/);
  assert.match(stageBVerification, /performs no writes/);
  assert.match(stageBVerification, /select category, object_name, expected, actual, status/);
  assert.match(stageBVerification, /to_regprocedure\(r\.identity_signature\)/);
  assert.doesNotMatch(stageBVerification, /pg_get_function_identity_arguments\(p\.oid\)=r\./);
  assert.doesNotMatch(stageBVerification, /google_account_id/);
  assert.match(stageBPreflight, /to_regprocedure\(r\.identity_signature\)/);
  assert.match(stageBCorrections, /begin;/);
  assert.match(stageBCorrections, /raise exception 'Stage B correction refused/);
  assert.match(stageBCorrections, /create function public\.delete_trip_by_local_id\(target_local_id text\)/);
  assert.match(stageBCorrections, /create function public\.leave_trip_by_local_id\(target_local_id text\)/);
  assert.match(stageBCorrections, /guard_owner_membership/);
  assert.match(stageBCorrections, /rpc_postcheck/);
  const initialPrerequisites = stageBCorrections.slice(
    stageBCorrections.indexOf('foreach prerequisite'),
    stageBCorrections.indexOf('$preflight$;'),
  );
  assert.doesNotMatch(initialPrerequisites, /delete_trip_by_local_id|leave_trip_by_local_id/);
  assert.match(stageBCorrections, /create table public\.deleted_trip_keys/);
  assert.doesNotMatch(stageBCorrections, /truncate|drop table/i);
  assert.match(deletionGuard, /deleted_trip_keys/);
  assert.match(deletionGuard, /Deleted trip identifier cannot be reused/);
  assert.match(deletionGuard, /old\.owner_id is distinct from new\.owner_id/);
  assert.match(deletionGuard, /old\.local_id\) on conflict do nothing/);
});

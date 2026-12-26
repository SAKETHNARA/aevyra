import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAiJson, validateAiItineraryDraft} from '../../shared/aiResponseValidation';
import {createDriveOAuthState, isDriveOAuthStateValid} from '../../shared/driveContracts';
import {canAccessPersonalMemory, splitDemoAndPersonalMemories} from '../../frontend/src/services/memories/memoryContracts';

test('AI itinerary validation accepts bounded structure and rejects malformed activities', () => {
  const valid = parseAiJson('{"destination":"Jaipur","days":[{"title":"Heritage","activities":[{"title":"Amber Fort","location":"Amer, Jaipur","durationMinutes":120}]}],"caveats":["Verify hours"]}', validateAiItineraryDraft);
  assert.equal(valid?.days[0].activities[0].location, 'Amer, Jaipur');
  assert.equal(parseAiJson('{"destination":"Jaipur","days":[{"activities":[{"title":"Missing location"}]}]}', validateAiItineraryDraft), null);
});

test('AI quota/offline contract remains explicit in server source', async () => {
  const server = await import('node:fs/promises').then((fs) => fs.readFile('backend/src/server.ts', 'utf8'));
  assert.match(server, /GROQ_API_KEY/);
  assert.match(server, /deterministic offline fallback/);
  assert.match(server, /RESOURCE_EXHAUSTED/);
});

test('Drive OAuth state requires exact match and short expiry', () => {
  const state = createDriveOAuthState('http://localhost/callback', 1000, {userId: 'user-a', supabaseAccessToken: 'token-a'});
  assert.equal(isDriveOAuthStateValid(state, state.state, 1000 + 100), true);
  assert.equal(isDriveOAuthStateValid(state, 'wrong', 1100), false);
  assert.equal(isDriveOAuthStateValid(state, state.state, 1000 + 10 * 60_000 + 1), false);
});

test('Drive OAuth state binds the initiating Supabase account', () => {
  const state = createDriveOAuthState('http://localhost/callback', 1000, {userId: 'user-a', supabaseAccessToken: 'token-a'});
  assert.equal(state.userId, 'user-a');
  assert.notEqual(state.userId, 'user-b');
  assert.match(state.supabaseAccessToken ?? '', /^token-/);
});

test('Drive backend uses a server-only trust boundary and migration blocks browser access', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile('backend/src/server.ts', 'utf8');
  const migration = await fs.readFile('supabase/migrations/20261219163000_milestone_3_drive_storage.sql', 'utf8');
  assert.doesNotMatch(server, /Drive OAuth state was validated.*501/);
  assert.match(server, /driveTokenExchange/);
  assert.match(server, /encryptDriveToken/);
  assert.match(server, /drive\/files\/upload/);
  assert.match(migration, /drive_connections/);
  assert.match(server, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(server, /DRIVE_TOKEN_ENCRYPTION_KEY/);
  assert.match(server, /\^\[0-9a-fA-F\]\{64\}\$/);
  assert.match(server, /path\.join\(PROJECT_ROOT, '\.env\.local'\)/);
  assert.match(server, /revokeDriveToken/);
  assert.match(server, /trips\?owner_id=eq\./);
  assert.match(migration, /revoke all on public\.drive_connections, public\.drive_trip_folders, public\.drive_media from public, anon, authenticated/);
  assert.match(migration, /byte_size between 1 and 209715200/);
  assert.match(migration, /mime_type in\('image\/jpeg','image\/png','image\/webp','image\/gif','video\/mp4','video\/quicktime','video\/webm','video\/x-m4v'\)/);
  assert.match(migration, /file_name !~ '\[\\x00-\\x1F\/\\\\\]'/);
});

test('Supabase privileged REST accepts opaque secret API keys without treating them as JWTs', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile('backend/src/server.ts', 'utf8');
  const restStart = server.indexOf('async function supabaseRest');
  const restEnd = server.indexOf('function safeDriveError');
  assert.ok(restStart >= 0 && restEnd > restStart);
  const restHelper = server.slice(restStart, restEnd);
  assert.match(restHelper, /apikey: config\.key/);
  assert.doesNotMatch(restHelper, /Authorization:\s*`Bearer \$\{config\.key\}`/);
  assert.match(server, /auth\/v1\/user.*apikey: config\.key, Authorization: `Bearer \$\{accessToken\}`/s);
  assert.match(server, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('Drive routes honor the shared token-rotation maintenance lock', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile('backend/src/server.ts', 'utf8');
  assert.match(server, /DRIVE_TOKEN_ROTATION_LOCK_FILE/);
  assert.match(server, /rejectDriveDuringTokenRotation/);
  assert.match(server, /app\.use\('\/api\/drive', rejectDriveDuringTokenRotation\)/);
  assert.match(server, /DRIVE_MAINTENANCE/);
});

test('demo gallery is separate and personal memory ownership is account-scoped', () => {
  const demo = {id: 'demo', tripTitle: 'Demo', dayNumber: 1, location: 'Jaipur', caption: '', mediaType: 'photo', capturedLabel: 'Demo', isSampleDemo: true} as const;
  const personal = {...demo, id: 'personal', isSampleDemo: false, tripId: 'trip-a'};
  const split = splitDemoAndPersonalMemories([demo, personal]);
  assert.deepEqual(split.demo.map((item) => item.id), ['demo']);
  assert.deepEqual(split.personal.map((item) => item.id), ['personal']);
  assert.equal(canAccessPersonalMemory(personal, 'user-a', 'user-a', new Set(['trip-a'])), true);
  assert.equal(canAccessPersonalMemory(personal, 'user-b', 'user-a', new Set()), false);
  assert.equal(canAccessPersonalMemory(demo, 'user-a', 'user-a'), false);
});

test('Drive frontend integration preserves explicit storage modes and server idempotency', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile('backend/src/server.ts', 'utf8');
  const memories = await fs.readFile('frontend/src/pages/MemoriesPage.tsx', 'utf8');
  const grantMigration = await fs.readFile('supabase/migrations/20261219173500_milestone_3_drive_service_role_grants.sql', 'utf8');
  assert.match(server, /memory_local_id=eq\./);
  assert.match(server, /drive_media\?user_id=eq\./);
  assert.match(server, /reused: true/);
  assert.match(memories, /Upload Memory/);
  assert.match(memories, /Add Local Memory/);
  assert.match(memories, /disconnectDrive/);
  assert.match(memories, /downloadDriveFile/);
  assert.match(memories, /cloudDriveFileId/);
  assert.match(memories, /listDriveMedia/);
  assert.match(grantMigration, /to service_role/);
  assert.doesNotMatch(grantMigration, /to authenticated/);
});

test('Drive upload creates missing trip folders, supports the observed route, and compensates partial writes', async () => {
  const fs = await import('node:fs/promises');
  const server = await fs.readFile('backend/src/server.ts', 'utf8');
  const driveService = await fs.readFile('frontend/src/services/drive/driveService.ts', 'utf8');
  const ownershipMigration = await fs.readFile('supabase/migrations/20261219193000_milestone_3_drive_trip_ownership_service_role.sql', 'utf8');
  assert.match(server, /const driveUploadHandler/);
  assert.match(server, /api\/drive\/files\/upload.*api\/drive\/upload/s);
  assert.match(server, /stage = 'trip_folder_creation'/);
  assert.match(server, /stage = 'media_metadata_persistence'/);
  assert.match(server, /media_compensation_delete/);
  assert.match(server, /trip_folder_compensation_delete/);
  assert.match(server, /databaseCode=/);
  assert.match(server, /supabaseFailure\(result, 'TRIP_OWNERSHIP_DB_READ'\)/);
  assert.match(driveService, /X-Aevyra-Trip-Title/);
  assert.match(ownershipMigration, /grant select on table public\.trips to service_role/);
  assert.doesNotMatch(ownershipMigration, /grant\s+select\s+on\s+table\s+public\.trips\s+to\s+authenticated/);
});

test('trip deletion is owner-bound, dependency-aware, and preserves Drive by default', async () => {
  const fs = await import('node:fs/promises');
  const page = await fs.readFile('frontend/src/pages/MyTripsPage.tsx', 'utf8');
  const store = await fs.readFile('frontend/src/store/itineraryStore.tsx', 'utf8');
  const migration = await fs.readFile('supabase/migrations/20261219180000_trip_owner_deletion_rpc.sql', 'utf8');
  assert.match(page, /Delete Trip/);
  assert.match(page, /Leave Trip/);
  assert.match(page, /deleteDriveFiles/);
  assert.match(page, /listDriveMedia/);
  assert.match(page, /deleteCloudTripByLocalId/);
  assert.match(page, /active journey before deleting/);
  assert.match(store, /deleteLocalTrip/);
  assert.match(store, /isArchived/);
  assert.match(store, /cloudOwnerId: typeof obj\.cloudOwnerId/);
  assert.match(migration, /where owner_id=auth\.uid\(\) and local_id=target_local_id/);
  assert.match(migration, /state in\('active','paused'\)/);
  assert.match(migration, /drive_media.*target_local_id/s);
  assert.match(migration, /aevyra\.owner_deletion/);
  assert.match(migration, /grant execute on function/);
});

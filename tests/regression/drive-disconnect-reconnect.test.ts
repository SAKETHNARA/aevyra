import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

function section(source: string, start: string, end: string): string {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  assert.ok(startIndex >= 0 && endIndex > startIndex, `Could not isolate ${start}`);
  return source.slice(startIndex, endIndex);
}

test('Drive disconnect preserves all Drive and application metadata', async () => {
  const server = await readFile('backend/src/server.ts', 'utf8');
  const migration = await readFile('supabase/migrations/20261219163000_milestone_3_drive_storage.sql', 'utf8');
  const disconnect = section(server, "app.delete('/api/drive/connection'", "app.post('/api/maps-grounding'");
  assert.match(disconnect, /drive_connections\?user_id=eq\./);
  assert.match(disconnect, /metadata: 'preserved'/);
  assert.doesNotMatch(disconnect, /drive_media\?user_id=eq\.[^;]+method: 'DELETE'/s);
  assert.doesNotMatch(disconnect, /drive_trip_folders\?user_id=eq\.[^;]+method: 'DELETE'/s);
  assert.doesNotMatch(migration, /drive_(?:media|trip_folders)[\s\S]{0,500}references public\.drive_connections/i);
});

test('Drive disconnect exposes the OAuth revocation result and manual fallback', async () => {
  const server = await readFile('backend/src/server.ts', 'utf8');
  const driveService = await readFile('frontend/src/services/drive/driveService.ts', 'utf8');
  const memories = await readFile('frontend/src/pages/MemoriesPage.tsx', 'utf8');
  assert.match(server, /revocation: revoked \? 'confirmed' : 'unconfirmed'/);
  assert.match(driveService, /payload\.revocation === 'confirmed'/);
  assert.match(memories, /OAuth revocation was not confirmed/);
  assert.match(memories, /Google Account third-party connections/);
});

test('Drive reconnect validates ownership and reuses verified mappings', async () => {
  const server = await readFile('backend/src/server.ts', 'utf8');
  const memories = await readFile('frontend/src/pages/MemoriesPage.tsx', 'utf8');
  assert.match(server, /loadDriveMappingIds/);
  assert.match(server, /resolveDriveRootFolder/);
  assert.match(server, /stage = 'drive_root_resolution'/);
  assert.match(server, /listVerifiedDriveRoots/);
  assert.match(server, /findVerifiedDriveRootAncestors/);
  assert.match(server, /isDriveObjectUnavailable/);
  assert.match(server, /if \(roots\.size > 1\)[\s\S]*DRIVE_ROOT_AMBIGUOUS/);
  assert.match(server, /owners\(emailAddress\)/);
  assert.match(server, /DRIVE_ACCOUNT_MISMATCH/);
  assert.match(server, /DRIVE_FOLDER_MAPPING_OWNERSHIP_MISMATCH/);
  assert.match(server, /DRIVE_ROOT_UNVERIFIED/);
  assert.match(server, /const root = await resolveDriveRootFolder/);
  assert.match(server, /root_folder_id: root\.id/);
  assert.match(server, /verifyDriveFolderMapping\(loaded\.driveAccessToken/);
  assert.match(server, /verifyDriveFileMapping\(loaded\.driveAccessToken/);
  assert.match(memories, /drive_root_unverified/);
  assert.match(memories, /drive_root_ambiguous/);
});

test('Historical mapping failures are isolated and never replaced automatically', async () => {
  const server = await readFile('backend/src/server.ts', 'utf8');
  const uploadHandler = section(server, 'const driveUploadHandler', "app.post(['/api/drive/files/upload'");
  assert.match(server, /if \(isDriveObjectUnavailable\(error\)\) throw new Error\('DRIVE_ROOT_UNAVAILABLE'\)/);
  assert.match(server, /if \(!isDriveObjectUnavailable\(error\)\) throw error/);
  assert.match(uploadHandler, /verifyDriveFolderMapping/);
  assert.doesNotMatch(uploadHandler, /DRIVE_FOLDER_MAPPING_UNAVAILABLE[\s\S]*createDriveFolder/);
  assert.match(server, /no replacement folder was created/i);
});

test('OAuth callback messages and retry state are actionable', async () => {
  const server = await readFile('backend/src/server.ts', 'utf8');
  const memories = await readFile('frontend/src/pages/MemoriesPage.tsx', 'utf8');
  assert.match(server, /redirectDriveCallback\(res, 'error', driveCallbackReason\(error\)\)/);
  assert.match(server, /drive_object_missing_or_inaccessible/);
  assert.match(memories, /function driveCallbackMessageFor/);
  assert.match(memories, /window\.scrollTo\(\{top: 0/);
  assert.match(memories, /driveConnectBusy/);
  assert.match(memories, /setDriveConnectBusy\(false\)/);
  assert.match(memories, /Connecting Google Drive/);
});

test('Backup directory is excluded from future publication', async () => {
  const gitignore = await readFile('.gitignore', 'utf8');
  assert.match(gitignore, /^backups\/$/m);
  assert.match(gitignore, /^\.env\*/m);
  assert.match(gitignore, /^\*\.log$/m);
  assert.match(gitignore, /^dist\/$/m);
});

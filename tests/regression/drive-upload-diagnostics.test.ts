import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';

const projectRoot = process.cwd();
const serverSource = readFileSync(resolve(projectRoot, 'backend/src/server.ts'), 'utf8');

test('Drive upload error classifier stops masking refresh, DB, rate-limit, and timeout errors as 502', () => {
  assert.match(serverSource, /lower\.includes\('drive_not_connected'\)[\s\S]*statusCode:\s*401/);
  assert.match(serverSource, /google_refresh_400[\s\S]*statusCode:\s*401,\s*status:\s*'DRIVE_RECONNECT_REQUIRED'/);
  assert.match(serverSource, /google_drive_429[\s\S]*statusCode:\s*429,\s*status:\s*'DRIVE_RATE_LIMITED'/);
  assert.match(serverSource, /drive_media_db_[\s\S]*statusCode:\s*503,\s*status:\s*'DRIVE_METADATA_UNAVAILABLE'/);
  assert.match(serverSource, /lower\.includes\('timeout'\)[\s\S]*statusCode:\s*504,\s*status:\s*'DRIVE_TIMEOUT'/);
});

test('Drive token refresh inspects OAuth invalid_grant without logging tokens', () => {
  assert.match(serverSource, /oauthErrorCode === 'invalid_grant'\) throw new Error\('GOOGLE_REFRESH_INVALID_GRANT'\)/);
  assert.doesNotMatch(serverSource, /console\.(log|warn|error)\([^)]*refresh_token/);
});

test('Drive upload normalizes MIME type, separates 415 vs 413, and reports accurate 100 MB limit', () => {
  assert.match(serverSource, /rawMimeType\.split\(';'\)\[0\]\.trim\(\)\.toLowerCase\(\)/);
  assert.match(serverSource, /res\.status\(415\)\.json\([\s\S]*UNSUPPORTED_MEDIA_TYPE/);
  assert.match(serverSource, /res\.status\(413\)\.json\([\s\S]*100 MB Google Drive backup limit/);
  assert.doesNotMatch(serverSource, /up to 200 MB/);
  assert.match(serverSource, /'image\/heic'/);
  assert.match(serverSource, /'image\/heif'/);
  assert.match(serverSource, /'image\/avif'/);
});

test('Drive OAuth start/callback handles cross-site cookies without dropping state validation', () => {
  assert.match(serverSource, /Path=\/api\/drive\/oauth\/callback; Max-Age=600; HttpOnly; \$\{IS_PRODUCTION \? 'SameSite=None; Secure' : 'SameSite=Lax'\}/);
  assert.match(serverSource, /const cookieCheckFailed = cookieState \? cookieState !== state : !IS_PRODUCTION;/);
  assert.match(serverSource, /driveOAuthStates\.delete\(state\)/);
  assert.match(serverSource, /Max-Age=0/);
});

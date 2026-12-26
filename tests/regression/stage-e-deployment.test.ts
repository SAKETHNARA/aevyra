import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {createApiUrl, normalizeApiBaseUrl, resolveApiBaseUrl} from '../../frontend/src/services/api/apiBaseUrl';
import {allowedOrigins, frontendCallbackUrl, isAllowedOrigin, listenHost} from '../../backend/src/deploymentConfig';
import {getGoogleAuthRedirectUrl} from '../../frontend/src/services/auth/authContracts';

const projectRoot = process.cwd();

test('production API base URL is explicit and local development stays same-origin', () => {
  assert.equal(normalizeApiBaseUrl('https://api.example.com/'), 'https://api.example.com');
  assert.equal(normalizeApiBaseUrl('https://api.example.com/api'), undefined);
  assert.equal(resolveApiBaseUrl('', false), '');
  assert.equal(createApiUrl('/api/ai/chat', '', false), '/api/ai/chat');
  assert.equal(createApiUrl('/api/ai/chat', 'https://api.example.com/', true), 'https://api.example.com/api/ai/chat');
  assert.throws(() => createApiUrl('/api/ai/chat', '', true), /backend URL is not configured/);
});

test('CORS allows only the exact configured hosted frontend and local origins', () => {
  assert.deepEqual(allowedOrigins('https://aevyra-avs.pages.dev', true), ['https://aevyra-avs.pages.dev']);
  assert.equal(isAllowedOrigin('https://aevyra-avs.pages.dev', 'https://aevyra-avs.pages.dev', true), true);
  assert.equal(isAllowedOrigin('https://preview.aevyra.pages.dev', 'https://aevyra-avs.pages.dev', true), false);
  assert.equal(isAllowedOrigin('http://localhost:3000', '', false), true);
  assert.equal(isAllowedOrigin('https://unapproved.example', '', false), false);
});

test('hosted backend binds publicly while local development remains loopback-only', () => {
  assert.equal(listenHost(true), '0.0.0.0');
  assert.equal(listenHost(false), '127.0.0.1');
  const server = readFileSync(resolve(projectRoot, 'backend/src/server.ts'), 'utf8');
  assert.match(server, /app\.get\('\/healthz'/);
  assert.match(server, /status: 'ok'/);
});

test('Drive OAuth callback returns to the configured frontend without an open redirect', () => {
  assert.equal(frontendCallbackUrl('/memories?drive=connected', 'https://aevyra-avs.pages.dev', true), 'https://aevyra-avs.pages.dev/memories?drive=connected');
  assert.equal(frontendCallbackUrl('//evil.example', 'https://aevyra-avs.pages.dev', true), 'https://aevyra-avs.pages.dev/memories');
  assert.equal(frontendCallbackUrl('/memories', '', true), undefined);
  assert.equal(getGoogleAuthRedirectUrl('https://aevyra-avs.pages.dev', '/memories'), 'https://aevyra-avs.pages.dev/auth/callback?redirect=%2Fmemories');
});

test('frontend source contains no private deployment credentials and production map policy stays key-free', () => {
  const frontendRoot = resolve(projectRoot, 'frontend/src');
  const sourceFiles: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, {withFileTypes: true})) {
      const full = resolve(directory, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (/\.(tsx?|mjs)$/.test(entry.name)) sourceFiles.push(full);
    }
  };
  visit(frontendRoot);
  const source = sourceFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|GROQ_API_KEY|GOOGLE_DRIVE_CLIENT_SECRET|DRIVE_TOKEN_ENCRYPTION_KEY/);
  const viteConfig = readFileSync(resolve(projectRoot, 'vite.config.ts'), 'utf8');
  assert.match(viteConfig, /VITE_API_BASE_URL/);
  assert.match(viteConfig, /if \(command === 'serve'\) \{\s*publicEnvPrefixes\.push\('VITE_GOOGLE_MAPS_/);
  const mapConfig = readFileSync(resolve(projectRoot, 'frontend/src/services/maps/browserConfig.ts'), 'utf8');
  assert.match(mapConfig, /Production stays on the zero-cost vector map/);
});

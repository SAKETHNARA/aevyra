import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('Stage D keeps browser, backend and shared boundaries explicit', () => {
  assert.equal(existsSync(resolve(projectRoot, 'frontend/src/main.tsx')), true);
  assert.equal(existsSync(resolve(projectRoot, 'backend/src/server.ts')), true);
  assert.equal(existsSync(resolve(projectRoot, 'shared/driveContracts.ts')), true);
  assert.equal(existsSync(resolve(projectRoot, 'shared/aiResponseValidation.ts')), true);
  assert.equal(existsSync(resolve(projectRoot, 'src')), false);
  assert.equal(existsSync(resolve(projectRoot, 'server.ts')), false);
});

test('root commands and Vite output preserve the existing runtime model', () => {
  const packageJson = JSON.parse(read('package.json')) as {scripts?: Record<string, string>};
  const viteConfig = read('vite.config.ts');
  assert.match(packageJson.scripts?.dev ?? '', /backend\/src\/server\.ts/);
  assert.match(packageJson.scripts?.start ?? '', /backend\/src\/server\.ts/);
  assert.match(packageJson.scripts?.build ?? '', /vite build/);
  assert.match(viteConfig, /root: FRONTEND_DIR/);
  assert.match(viteConfig, /envDir: ROOT_DIR/);
  assert.match(viteConfig, /outDir: path\.resolve\(ROOT_DIR, 'dist'\)/);
});

test('server-only credential names do not appear in frontend source', () => {
  const frontendFiles = ['frontend/src/App.tsx', 'frontend/src/main.tsx', 'frontend/src/services/ai/client.ts', 'frontend/src/services/drive/driveService.ts', 'frontend/src/services/supabase/client.ts'];
  const frontendSource = frontendFiles.map(read).join('\n');
  assert.doesNotMatch(frontendSource, /SUPABASE_SERVICE_ROLE_KEY|GROQ_API_KEY|GOOGLE_DRIVE_CLIENT_SECRET|DRIVE_TOKEN_ENCRYPTION_KEY/);
  assert.doesNotMatch(frontendSource, /AIza[0-9A-Za-z_-]{20,}/);
});

test('publication and production map boundaries remain protected', () => {
  const ignore = read('.gitignore');
  const mapConfig = read('frontend/src/services/maps/browserConfig.ts');
  const mapProvider = read('frontend/src/services/maps/mapProvider.ts');
  assert.match(ignore, /^backups\/$/m);
  assert.match(ignore, /^docs\/STAGE_D_PROJECT_RESTRUCTURING_REPORT\.md$/m);
  assert.match(mapConfig, /Production stays on the zero-cost vector map/);
  assert.match(mapProvider, /OpenVectorIndiaMapProvider/);
});

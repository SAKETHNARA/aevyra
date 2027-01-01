import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('RequireAuth waits for session hydration and redirects unauthenticated visitors with requested path', () => {
  const guard = read('frontend/src/components/auth/RequireAuth.tsx');
  assert.match(guard, /const \{user, loading\} = useAuth\(\);/);
  assert.match(guard, /if \(loading\)/);
  assert.match(guard, /if \(!user\)/);
  assert.match(guard, /\/login\?redirect=\$\{encodeURIComponent\(requestedPath\)\}/);
  assert.match(guard, /return <>\{children\}<\/>;/);
});

test('App keeps auth/landing routes public and protects all platform routes with RequireAuth', () => {
  const app = read('frontend/src/App.tsx');

  for (const pub of ['/', '/policies', '/login', '/register', '/auth/callback', '/reset-password']) {
    const escaped = pub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<Route path="${escaped}" element=\\{<\\w+ />\\} />`);
    assert.match(app, re, `Expected public route ${pub} to remain unwrapped`);
  }

  const protectedPaths = [
    '/dashboard',
    '/explore',
    '/surprise',
    '/plan',
    '/trips',
    '/trips/:tripId/collaborate',
    '/collaborate',
    '/journey',
    '/journey/:tripId',
    '/memories',
    '/expenses',
    '/assistant',
    '/profile',
    '/settings',
  ];

  for (const path of protectedPaths) {
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<Route path="${escaped}" element=\\{<RequireAuth><\\w+ /></RequireAuth>\\} />`);
    assert.match(app, re, `Expected protected route ${path} to be wrapped in RequireAuth`);
  }
});

test('AuthPages preserves Google OAuth login and email/password flows with redirect handling', () => {
  const auth = read('frontend/src/pages/AuthPages.tsx');
  assert.match(auth, /signInWithGoogle/);
  assert.match(auth, /getAuthRedirect\(requested\)/);
  assert.match(auth, /new URLSearchParams\(location\.search\)\.get\('redirect'\)/);
});

test('all four /api/places/* endpoints require Supabase JWT auth and clients attach Bearer token', () => {
  const server = read('backend/src/server.ts');
  const helper = read('frontend/src/services/api/authHeaders.ts');
  const osmSearch = read('frontend/src/services/maps/osmSearch.ts');
  const osmNearby = read('frontend/src/services/maps/osmNearby.ts');
  const plannerClient = read('frontend/src/services/itinerary/groundedPlannerClient.ts');

  assert.match(server, /async function requireSupabaseAuth\(/);
  assert.match(server, /app\.get\('\/api\/places\/search', requireSupabaseAuth,/);
  assert.match(server, /app\.get\('\/api\/places\/nearby', requireSupabaseAuth,/);
  assert.match(server, /app\.get\('\/api\/places\/discover', requireSupabaseAuth,/);
  assert.match(server, /app\.get\('\/api\/places\/reverse', requireSupabaseAuth,/);
  assert.match(helper, /supabase\.auth\.getSession\(\)/);
  assert.match(helper, /Bearer \$\{token\}/);
  assert.match(osmSearch, /getAuthHeaders/);
  assert.match(osmNearby, /getAuthHeaders/);
  assert.match(plannerClient, /getAuthHeaders/);
});

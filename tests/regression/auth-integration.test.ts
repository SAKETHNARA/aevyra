import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {getAccountInitials, getAuthRedirect, getGoogleAuthRedirectUrl} from '../../frontend/src/services/auth/authContracts';

const root = resolve(process.cwd());

test('authentication preserves safe internal destinations and rejects external redirects', () => {
  assert.equal(getAuthRedirect('/profile?tab=account'), '/profile?tab=account');
  assert.equal(getAuthRedirect('https://example.com'), '/dashboard');
  assert.equal(getAuthRedirect('//example.com'), '/dashboard');
  assert.equal(getAuthRedirect(null), '/dashboard');
});

test('authenticated account initials use the profile name or email fallback', () => {
  assert.equal(getAccountInitials('Asha Rao', 'asha@example.com'), 'AR');
  assert.equal(getAccountInitials(null, 'traveller@example.com'), 'TR');
});

test('Google OAuth keeps only safe internal callback destinations', () => {
  assert.equal(getGoogleAuthRedirectUrl('http://localhost:3000', '/trips/demo/collaborate'), 'http://localhost:3000/auth/callback?redirect=%2Ftrips%2Fdemo%2Fcollaborate');
  assert.equal(getGoogleAuthRedirectUrl('http://localhost:3000', 'https://example.com'), 'http://localhost:3000/auth/callback?redirect=%2Fdashboard');
});

test('auth provider owns session hydration and reactive auth events', () => {
  const authStore = readFileSync(resolve(root, 'frontend/src/store/authStore.tsx'), 'utf8');
  assert.match(authStore, /auth\.onAuthStateChange/);
  assert.match(authStore, /auth\.getSession/);
  assert.match(authStore, /signInWithPassword/);
  assert.match(authStore, /signInWithOAuth/);
  assert.match(authStore, /provider: 'google'/);
  assert.match(authStore, /getGoogleAuthRedirectUrl/);
  assert.match(authStore, /avatar_url/);
  assert.match(authStore, /setDisplayName\(null\)/);
});

test('Google buttons are enabled and callback errors preserve the safe redirect flow', () => {
  const authPages = readFileSync(resolve(root, 'frontend/src/pages/AuthPages.tsx'), 'utf8');
  assert.match(authPages, /Continue with Google/);
  assert.doesNotMatch(authPages, /disabled\s+onClick=\{async \(\) => \{ const result = await signInWithGoogle/);
  assert.match(authPages, /error_description/);
  assert.match(authPages, /getAuthRedirect\(requested\)/);
});

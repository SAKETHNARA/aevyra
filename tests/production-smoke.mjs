import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';

const server = spawn(process.execPath, ['backend/src/server.ts'], {
  windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: {...process.env, PORT: '0', NODE_ENV: 'production', FRONTEND_ORIGIN: 'https://aevyra-avs.pages.dev', GROQ_API_KEY: '', VITE_SUPABASE_URL: '', SUPABASE_URL: ''},
});
const timer = setTimeout(() => server.kill(), 20000);
try {
  let base;
  for await (const line of createInterface({input: server.stdout})) {
    const port = line.match(/(?:0\.0\.0\.0|127\.0\.0\.1):(\d+)/)?.[1];
    if (port) base = `http://127.0.0.1:${port}`;
    if (base) break;
  }
  assert.ok(base, 'Production server did not start');
  const routes = ['/', '/dashboard', '/login', '/register', '/auth/callback', '/reset-password', '/explore', '/surprise', '/plan', '/trips', '/journey', '/memories', '/expenses', '/assistant', '/settings', '/profile', '/collaborate', '/policies', '/unknown'];
  for (const route of routes) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /id="root"/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
  }
  const health = await fetch(base + '/healthz', {headers: {Origin: 'https://aevyra-avs.pages.dev'}});
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'https://aevyra-avs.pages.dev');
  assert.equal((await health.json()).status, 'ok');
  const invalidDestinationSearch = await fetch(base + '/api/places/search?q=x', {headers: {Origin: 'https://aevyra-avs.pages.dev'}});
  assert.equal(invalidDestinationSearch.status, 400);
  assert.equal((await invalidDestinationSearch.json()).status, 'INVALID_QUERY');
  assert.equal(invalidDestinationSearch.headers.get('cache-control'), 'no-store');
  const invalidNearby = await fetch(base + '/api/places/nearby?lat=91&lon=78.94&radius=25', {headers: {Origin: 'https://aevyra-avs.pages.dev'}});
  assert.equal(invalidNearby.status, 400);
  assert.equal((await invalidNearby.json()).status, 'INVALID_QUERY');
  assert.equal(invalidNearby.headers.get('cache-control'), 'no-store');
  const preflight = await fetch(base + '/api/ai/chat', {method: 'OPTIONS', headers: {Origin: 'https://aevyra-avs.pages.dev', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'}});
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://aevyra-avs.pages.dev');
  const rejectedOrigin = await fetch(base + '/healthz', {headers: {Origin: 'https://unapproved.example'}});
  assert.equal(rejectedOrigin.status, 403);
  for (const [path, status, body] of [
    ['/api/missing', 404], ['/api/ai/chat', 400, '{'], ['/api/ai/chat', 400, '{}'],
    ['/api/ai/chat', 503, '{"prompt":"Plan a trip to Jaipur"}'],
    ['/api/ai/chat', 413, JSON.stringify({prompt: 'x'.repeat(35000)})],
    ['/api/drive/upload', 401, 'image'], ['/api/drive/files/example', 401],
  ]) {
    const res = await fetch(base + path, {method: body ? 'POST' : 'GET', body,
      headers: {'Content-Type': body === 'image' ? 'image/jpeg' : 'application/json'}});
    assert.equal(res.status, status, path);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.ok((await res.json()).error);
  }
  let limited = false;
  for (let n = 0; n < 31; n++) {
    const response = await fetch(base + '/api/ai/status');
    if (response.status === 429) {
      assert.ok(Number(response.headers.get('retry-after')) > 0);
      limited = true;
      break;
    }
    assert.equal(response.status, 200);
  }
  assert.ok(limited);
  console.log('19 SPA shell requests, health/CORS checks, 8 local API checks and rate limiting passed');
} finally {
  clearTimeout(timer);
  if (server.exitCode === null) { const exit = once(server, 'exit'); server.kill(); await exit; }
}

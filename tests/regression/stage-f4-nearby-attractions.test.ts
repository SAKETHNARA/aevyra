import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  buildOverpassQuery,
  createOverpassNearbyService,
  OverpassNearbyError,
  normalizeNearbyQuery,
} from '../../backend/src/services/places/overpassNearby';
import {searchOsmNearby} from '../../frontend/src/services/maps/osmNearby';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

const validNode = {
  type: 'node',
  id: 101,
  lat: 17.58,
  lon: 78.94,
  tags: {name: 'Yadagirigutta Temple', amenity: 'place_of_worship', 'addr:city': 'Yadagirigutta', 'addr:state': 'Telangana', website: 'https://example.org/temple', opening_hours: '06:00-20:00'},
};

test('Stage F4 validates radius/category and builds bounded tag-filtered Overpass queries', () => {
  const query = normalizeNearbyQuery({lat: '17.58', lon: '78.94', radius: '25000', category: 'historical'});
  assert.deepEqual(query, {lat: 17.58, lng: 78.94, radiusKm: 25, category: 'historical'});
  assert.match(buildOverpassQuery(query), /around:25000,17\.58,78\.94/);
  assert.match(buildOverpassQuery(query), /historic|museum/);
  assert.throws(() => normalizeNearbyQuery({lat: 91, lon: 78.94, radius: 25}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'INVALID_QUERY');
  assert.throws(() => normalizeNearbyQuery({lat: 17.58, lon: 78.94, radius: 1000}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'INVALID_QUERY');
});

test('Stage F4 parses mocked Overpass results, deduplicates OSM identity, filters radius, and shares in-flight work', async () => {
  let calls = 0;
  const service = createOverpassNearbyService({
    endpoint: 'https://overpass.test/api/interpreter',
    intervalMs: 0,
    fetchImpl: async (_url, init) => {
      calls += 1;
      assert.equal(init?.method, 'POST');
      assert.match(String(init?.body), /data=/);
      return new Response(JSON.stringify({elements: [
        validNode,
        {...validNode, tags: {...validNode.tags, alt_name: 'Hill Shrine'}},
        {type: 'way', id: 202, center: {lat: 17.7, lon: 79.1}, tags: {name: 'Far Museum', tourism: 'museum'}},
        {type: 'node', id: 303, lat: 25, lon: 80, tags: {name: 'Outside radius', tourism: 'attraction'}},
        {type: 'node', id: 404, lat: 17.59, lon: 78.95, tags: {tourism: 'attraction'}},
      ]}), {status: 200, headers: {'Content-Type': 'application/json'}});
    },
  });
  const [first, second] = await Promise.all([
    service.search({lat: 17.58, lon: 78.94, radiusKm: 25, category: 'all'}),
    service.search({lat: 17.58, lon: 78.94, radiusKm: 25, category: 'all'}),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(first, second);
  assert.equal(first.results.length, 2);
  assert.equal(first.results[0].id, 'osm:node/101');
  assert.equal(first.results[0].distanceKm, 0);
  assert.equal(first.results[0].city, 'Yadagirigutta');
  assert.equal(first.results[0].attribution, '© OpenStreetMap contributors');
  assert.equal(first.results[1].osmType, 'way');
});

test('Stage F4 respects 429 Retry-After cooldown and does not automatically retry Overpass', async () => {
  let calls = 0;
  const service = createOverpassNearbyService({
    endpoint: 'https://overpass.test/api/interpreter',
    intervalMs: 0,
    cooldownMs: 5_000,
    fetchImpl: async () => { calls += 1; return new Response('{}', {status: 429, headers: {'Retry-After': '2'}}); },
  });
  await assert.rejects(service.search({lat: 17.58, lon: 78.94, radiusKm: 25}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'UPSTREAM_RATE_LIMITED');
  await assert.rejects(service.search({lat: 17.58, lon: 78.94, radiusKm: 25}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'UPSTREAM_RATE_LIMITED');
  assert.equal(calls, 1);
});

test('Stage F4 fails over sequentially from a primary Overpass outage to a trusted public fallback', async () => {
  const requests: string[] = [];
  const service = createOverpassNearbyService({
    endpoints: ['https://primary.test/api/interpreter', 'https://fallback.test/api/interpreter'],
    intervalMs: 0,
    fetchImpl: async (url) => {
      requests.push(String(url));
      if (String(url).includes('primary')) return new Response('gateway unavailable', {status: 503});
      return new Response(JSON.stringify({elements: [validNode]}), {status: 200, headers: {'Content-Type': 'application/json'}});
    },
  });
  const response = await service.search({lat: 17.58, lon: 78.94, radiusKm: 25, category: 'all'});
  assert.deepEqual(requests, ['https://primary.test/api/interpreter', 'https://fallback.test/api/interpreter']);
  assert.equal(response.results[0].id, 'osm:node/101');
});

test('Stage F4 reports all public Overpass endpoints unavailable without exposing upstream details', async () => {
  let calls = 0;
  const service = createOverpassNearbyService({
    endpoints: ['https://primary.test/api/interpreter', 'https://fallback.test/api/interpreter'],
    intervalMs: 0,
    fetchImpl: async () => { calls += 1; return new Response('private upstream detail', {status: 504}); },
  });
  await assert.rejects(service.search({lat: 17.58, lon: 78.94, radiusKm: 25}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'UPSTREAM_UNAVAILABLE' && !error.message.includes('private'));
  assert.equal(calls, 2);
});

test('Stage F4 falls back after an endpoint timeout and rejects malformed upstream JSON safely', async () => {
  let calls = 0;
  const service = createOverpassNearbyService({
    endpoints: ['https://timeout.test/api/interpreter', 'https://invalid.test/api/interpreter'],
    intervalMs: 0,
    timeoutMs: 1,
    fetchImpl: async (url, init) => {
      calls += 1;
      if (String(url).includes('timeout')) {
        return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('socket timeout'))));
      }
      return new Response('{not-json', {status: 200});
    },
  });
  await assert.rejects(service.search({lat: 17.58, lon: 78.94, radiusKm: 25}), (error: unknown) => error instanceof OverpassNearbyError && error.code === 'INVALID_RESPONSE');
  assert.equal(calls, 2);
});

test('Stage F4 frontend client maps OSM results without fabricating Google fields and caches explicit requests', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({provider: 'overpass', query: {lat: 17.58, lng: 78.94, radiusKm: 25, category: 'all'}, attribution: '© OpenStreetMap contributors', results: [{
      ...validNode,
      id: 'osm:node/101',
      osmType: 'node',
      osmId: '101',
      provider: 'overpass',
      providerRef: 'node/101',
      name: 'Yadagirigutta Temple',
      distanceKm: 0,
      category: 'Place of worship',
      matchedCategories: ['temples_spiritual'],
      attribution: '© OpenStreetMap contributors',
    }]}), {status: 200});
  };
  try {
    const options = {anchor: {lat: 17.58, lng: 78.94}, radiusKm: 25, category: 'all' as const};
    const [first, second] = await Promise.all([searchOsmNearby(options), searchOsmNearby(options)]);
    assert.equal(calls, 1);
    assert.equal(first[0].source, 'osm');
    assert.equal(first[0].googleMapsUrl, 'https://www.openstreetmap.org/node/101');
    assert.equal(first[0].rating, undefined);
    assert.equal(first[0].sourceAttribution, '© OpenStreetMap contributors');
    assert.deepEqual(first, second);
  } finally { globalThis.fetch = originalFetch; }
});

test('Stage F4 keeps Overpass backend-only, explicit-submit, attribution, cache and trusted-endpoint boundaries visible', () => {
  const server = read('backend/src/server.ts');
  const service = read('backend/src/services/places/overpassNearby.ts');
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const gitignore = read('.gitignore');
  assert.match(server, /\/api\/places\/nearby/);
  assert.match(service, /DEFAULT_OVERPASS_ENDPOINT/);
  assert.match(service, /FALLBACK_OVERPASS_ENDPOINT/);
  assert.match(service, /trustedConfiguredEndpoints/);
  assert.match(service, /OVERPASS_ALLOWED_HOSTS/);
  assert.match(service, /OVERPASS_USER_AGENT/);
  assert.match(service, /retryAfterMs/);
  assert.match(service, /cacheLimit/);
  assert.match(service, /out center (?:tags|qt 40)/);
  assert.match(explore, /Discover Nearby/);
  assert.match(explore, /searchOsmNearby/);
  assert.match(explore, /OpenStreetMap contributors/);
  assert.doesNotMatch(explore, /overpass-api\.de\/api\/interpreter/);
  assert.match(gitignore, /prompts\/STAGE_F4_NEARBY_ATTRACTIONS\.md/);
});

test('Stage F4 Google guide follows the active nearby destination context', () => {
  const googleMap = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');
  assert.match(googleMap, /const contextualNearbyAnchor = nearbyAnchor && nearbyAnchor\.source !== 'curated'/);
  assert.match(googleMap, /`nearby:\$\{contextualNearbyAnchor\.id\}`/);
  assert.match(googleMap, /activeSearchedPlace\?\.name\s*\n\s*\?\? contextualNearbyAnchor\?\.name/);
  assert.match(googleMap, /contextualNearbyAnchor\?\.lat/);
  assert.doesNotMatch(googleMap, /Live Google Maps Guide[^\n]*Manali/);
});

test('Google Maps renders one theme-aware current-location indicator for GPS anchors', () => {
  const googleMap = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');
  assert.match(googleMap, /function CurrentLocationAdvancedMarker\(/);
  assert.match(googleMap, /if \(anchor\.source !== 'gps'\) return null/);
  assert.match(googleMap, /position=\{\{lat: anchor\.lat, lng: anchor\.lng\}\}/);
  assert.match(googleMap, /data-testid="current-location-indicator"/);
  assert.match(googleMap, /currentLocationDot = resolvedDark \? pinSelected : pinPrimary/);
  assert.match(googleMap, /<CurrentLocationAdvancedMarker\s+anchor=\{nearbyAnchor\}/);
  assert.match(googleMap, /className="absolute inset-0 rounded-full"/);
});

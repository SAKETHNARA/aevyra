import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {
  parseExploreMapEngine,
  resolveExploreMapEngine,
} from '../../frontend/src/services/maps/exploreMapEngine';
import {discoverNearbyAttractions} from '../../frontend/src/services/maps/nearbyAttractions';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

function runCredentialScannerFixture(relativePath: string, content: string) {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'aevyra-f2-credential-'));
  const fixturePath = join(fixtureRoot, relativePath);
  mkdirSync(resolve(fixturePath, '..'), {recursive: true});
  mkdirSync(join(fixtureRoot, 'dist'), {recursive: true});
  writeFileSync(fixturePath, content, 'utf8');
  try {
    return spawnSync(
      process.execPath,
      [resolve(projectRoot, 'scripts/scan-credentials.mjs'), '--root', fixtureRoot],
      {encoding: 'utf8'},
    );
  } finally {
    rmSync(fixtureRoot, {recursive: true, force: true});
  }
}

test('Stage F2 installs MapLibre with the keyless OpenFreeMap production style', () => {
  const packageJson = JSON.parse(read('package.json')) as {dependencies?: Record<string, string>};
  const lockfile = read('package-lock.json');
  const component = read('frontend/src/components/maps/MapLibreExploreView.tsx');

  assert.equal(typeof packageJson.dependencies?.['maplibre-gl'], 'string');
  assert.match(lockfile, /node_modules\/maplibre-gl/);
  assert.match(component, /https:\/\/tiles\.openfreemap\.org\/styles\/liberty/);
  assert.match(component, /OpenStreetMap contributors/);
  assert.match(component, /NavigationControl/);
  assert.match(component, /FullscreenControl/);
});

test('Stage F2 map controls handle location permission, reset and provider failure', () => {
  const component = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  assert.match(component, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(component, /PERMISSION_DENIED/);
  assert.match(component, /Reset map view/);
  assert.match(component, /onFallbackToVector/);
  assert.match(component, /isWebGLAvailable/);
  assert.doesNotMatch(component, /fetch\(/);
  assert.doesNotMatch(component, /nominatim|overpass/i);
});

test('Stage F2 reuses curated search state and keeps Google Maps default on Explore', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const map = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const browserConfig = read('frontend/src/services/maps/browserConfig.ts');

  assert.match(explore, /if \(requested === 'google' && canUseGoogleMaps\) return 'google';\s*return 'maplibre';/);
  assert.match(explore, /GoogleMapsExploreView/);
  assert.doesNotMatch(explore, /MapLibreExploreView/);
  assert.match(map, /Search cities, places, attractions/);
  assert.match(map, /onSearchSubmit/);
  assert.match(browserConfig, /import\.meta\.env\.DEV/);
  assert.match(browserConfig, /Production stays on the zero-cost vector map/);
});

test('Stage F2 retains local-only Google Maps and avoids Google keys in production config', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const browserConfig = read('frontend/src/services/maps/browserConfig.ts');
  const viteConfig = read('vite.config.ts');

  assert.match(explore, /isGoogleMapsAvailable/);
  assert.match(explore, /GoogleMapsExploreView/);
  assert.match(browserConfig, /import\.meta\.env\.DEV && Boolean\(configuredKey\)/);
  assert.match(viteConfig, /if \(command === 'serve'\)/);
});

test('Stage F2 keeps explicit map engine URLs ahead of Google activation paths', () => {
  assert.equal(parseExploreMapEngine('maplibre'), 'maplibre');
  assert.equal(parseExploreMapEngine('vector'), 'vector');
  assert.equal(parseExploreMapEngine('google'), 'google');
  assert.equal(parseExploreMapEngine('not-a-provider'), null);

  assert.equal(resolveExploreMapEngine('maplibre', true), 'maplibre');
  assert.equal(resolveExploreMapEngine('vector', true), 'vector');
  assert.equal(resolveExploreMapEngine('google', true), 'google');
  assert.equal(resolveExploreMapEngine('google', false), 'maplibre');
  assert.equal(resolveExploreMapEngine(null, true), 'maplibre');

  const explore = read('frontend/src/pages/ExplorePage.tsx');
  assert.match(explore, /if \(requested === 'google' && canUseGoogleMaps\) return 'google';\s*return 'maplibre';/);
  assert.match(explore, /aria-label="Map provider"/);
  assert.match(explore, /\{canUseGoogleMaps && <option value="google">Google Maps · Local<\/option>\}/);
  assert.match(explore, /<option value="maplibre">OpenFreeMap · MapLibre<\/option>/);
});

test('Stage F2 updates MapLibre markers in place and cleans the map on unmount', () => {
  const component = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  assert.match(component, /existingMarker\.setLngLat/);
  assert.match(component, /marker\.remove\(\)/);
  assert.match(component, /map\?\.remove\(\)/);
  assert.doesNotMatch(
    component,
    /markerRefs\.current\.forEach\(\(marker\) => marker\.remove\(\);\s*markerRefs\.current\.clear\(\);\s*\n\s*for \(const marker of markers\)/,
  );
});

test('Stage F2 pins the MapLibre worker and bounds initialization recovery', () => {
  const component = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  assert.match(component, /maplibre-gl-worker\.mjs\?url/);
  assert.match(component, /maplibregl\.setWorkerUrl/);
  assert.match(component, /MAX_MAP_RETRIES = 2/);
  assert.match(component, /initializationTimeout/);
  assert.match(component, /Some map tiles could not be loaded/);
});

test('Stage F2 prevents itinerary re-entry and keeps the modal compositor light', () => {
  const modal = read('frontend/src/components/itinerary/AddToItineraryModal.tsx');
  assert.match(modal, /isSubmitting/);
  assert.match(modal, /if \(!modalCandidate \|\| isSubmitting\) return/);
  assert.doesNotMatch(modal, /backdrop-blur-sm/);
});

test('Stage F2 keeps GPS explicit and provider-neutral', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const gpsStart = explore.indexOf('const handleRequestGps');
const gpsEnd = explore.indexOf('const handleSearchThisArea', gpsStart);
  assert.ok(gpsStart >= 0 && gpsEnd > gpsStart);
  const gpsHandler = explore.slice(gpsStart, gpsEnd);
  assert.match(explore, /Use My GPS/);
  assert.match(gpsHandler, /navigator\.geolocation\.getCurrentPosition/);
  assert.doesNotMatch(gpsHandler, /activateGoogleMaps/);
});
test('Stage F2 keeps dynamic live-brief synchronization identity-stable', () => {
  const google = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');
  const explore = read('frontend/src/pages/ExplorePage.tsx');

  assert.match(google, /const fetchLiveBriefForPlace/);
  assert.match(google, /let changed = false/);
  assert.match(google, /return changed \? next : prev/);
  assert.match(google, /item\.liveBriefLoading/);
  assert.match(explore, /Object\.is\(item\[key\], updated\[key\]\)/);
  assert.match(explore, /return changed \? next : prev/);
});

test('Stage F2 makes searched-place selection idempotent before itinerary opening', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');

  assert.match(explore, /prev\.id === place\.id/);
  assert.match(explore, /prev\.name === place\.name/);
  assert.match(explore, /prev\.source === 'searched'/);
});
test('Stage F2 keeps attraction map actions provider-neutral', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const showStart = explore.indexOf('const handleShowAttractionOnMap');
  const showEnd = explore.indexOf('const handleRetryDiscovery', showStart);

  assert.ok(showStart >= 0 && showEnd > showStart);
  const showHandler = explore.slice(showStart, showEnd);
  assert.match(showHandler, /setNearbyShowSignal/);
  assert.doesNotMatch(showHandler, /activateGoogleMaps/);
});

test('Stage F2 deduplicates grounding requests and latches rate-limit failures', () => {
  const google = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');

  assert.match(google, /inFlightRef/);
  assert.match(google, /cacheRef/);
  assert.match(google, /groundingCooldownUntil/);
  assert.match(google, /Too many requests|rate limit/i);
  assert.match(google, /Retry/);
});

test('Stage F2 stabilizes repeated searches and deduplicates nearby discovery', () => {
  const google = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');
  const nearby = read('frontend/src/services/maps/nearbyAttractions.ts');

  assert.match(google, /searchRequestRef/);
  assert.match(google, /if \(unchanged\) return/);
  assert.match(google, /searchedPlacesRef/);
  assert.match(nearby, /discoveryInFlight/);
  assert.match(nearby, /if \(existing\) return existing/);
});

test('Stage F2 shares one in-flight nearby request for equivalent searches', async () => {
  let calls = 0;
  const placesLib = {
    Place: {
      searchNearby: async () => {
        calls += 1;
        await new Promise((resolvePromise) => setTimeout(resolvePromise, 10));
        return {places: []};
      },
      searchByText: async () => {
        calls += 1;
        return {places: []};
      },
    },
  } as never;
  const anchor = {
    id: 'synthetic-f2-search-anchor',
    name: 'Synthetic Nashik Search',
    lat: 20.123456,
    lng: 73.654321,
  } as never;

  const [first, second] = await Promise.all([
    discoverNearbyAttractions({
      placesLib,
      anchor,
      radiusKm: 25,
      category: 'temples_spiritual',
      forceRefresh: true,
    }),
    discoverNearbyAttractions({
      placesLib,
      anchor,
      radiusKm: 25,
      category: 'temples_spiritual',
      forceRefresh: true,
    }),
  ]);

  assert.equal(calls, 2, 'equivalent concurrent searches should share one nearby request');
  assert.deepEqual(first, second);
});

test('Stage F2 exposes the safe publication credential scanner', () => {
  const packageJson = JSON.parse(read('package.json')) as {
    scripts?: Record<string, string>;
  };
  const scanner = read('scripts/scan-credentials.mjs');

  assert.equal(packageJson.scripts?.['scan:credentials'], 'node scripts/scan-credentials.mjs');
  assert.match(scanner, /dist/);
  assert.match(scanner, /AIza/);
  assert.match(scanner, /sb_publishable/);
  assert.match(scanner, /never print credential values/i);
});

test('Stage F2 credential scanner behavior distinguishes public and private credentials', () => {
  const publicSupabaseKey = 'sb_publishable_' + 'p'.repeat(24);
  const privateKeyMarker = ['-----BEGIN ', 'PRIVATE ', 'KEY-----'].join('');
  const allowed = runCredentialScannerFixture(
    'frontend/public-key.ts',
    'export const publicKey = "' + publicSupabaseKey + '";',
  );
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal(allowed.stdout.includes(publicSupabaseKey), false);
  assert.equal(allowed.stderr.includes(publicSupabaseKey), false);

  const rejectedFixtures = [
    {path: 'tests/supabase-secret.txt', value: 'sb_secret_' + 's'.repeat(20), rule: 'Private API token'},
    {path: 'frontend/google-key.ts', value: 'AIza' + 'g'.repeat(24), rule: 'Google Maps key'},
    {path: 'backend/groq-key.ts', value: 'gsk_' + 'r'.repeat(24), rule: 'Private API token'},
    {path: 'docs/private-key.txt', value: privateKeyMarker, rule: 'Private key block'},
  ];

  for (const fixture of rejectedFixtures) {
    const result = runCredentialScannerFixture(fixture.path, fixture.value);
    const output = result.stdout + result.stderr;
    assert.notEqual(result.status, 0, fixture.path + ' was not rejected');
    assert.match(output, new RegExp(fixture.rule));
    assert.equal(output.includes(fixture.value), false);
  }
});

test('Stage F2 credential scanner covers publication roots and preserves private exclusions', () => {
  const scanner = read('scripts/scan-credentials.mjs');
  for (const root of ['scripts', 'tests', 'docs', 'supabase', 'migrations', 'dist']) {
    assert.match(scanner, new RegExp(root));
  }
  assert.match(scanner, /\.md/);
  assert.match(scanner, /\.sql/);
  assert.match(scanner, /backup|\.bak/);
  assert.match(scanner, /stage_f2_map_implementation\.md/);

  const excluded = [
    'frontend/.env.local',
    'tests/backups/fixture.ts',
    'docs/STAGE_F2_MAP_IMPLEMENTATION.md',
  ];
  for (const relativePath of excluded) {
    const result = runCredentialScannerFixture(relativePath, 'AIza' + 'x'.repeat(24));
    assert.equal(result.status, 0, relativePath + ' was not excluded');
  }

  const privateReport = runCredentialScannerFixture(
    'docs/Stage_F2_Map_Implementation.md',
    'AIza' + 'x'.repeat(24),
  );
  assert.equal(privateReport.status, 0, 'case-normalized private Stage F2 report was not excluded');
});

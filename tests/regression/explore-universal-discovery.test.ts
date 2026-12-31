import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  clearTripDiscoveryCache,
  discoverTripCandidates,
  isAbortError,
} from '../../frontend/src/services/itinerary/groundedPlannerClient';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('ExplorePage passes every non-empty search through to /api/places/discover with debounce, AbortController, and anchor update', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');

  // Imports & calls discoverTripCandidates
  assert.match(explore, /discoverTripCandidates/);
  assert.match(explore, /runBackendDiscovery/);
  assert.match(explore, /discoverAbortRef\.current\?\.abort\(\)/);
  assert.match(explore, /window\.setTimeout\([\s\S]*runBackendDiscovery\(trimmed\)[\s\S]*550/);

  // Updates nearby anchor to resolved location & renders uncertainty + OSM attribution labels
  assert.match(explore, /data-testid="explore-discovered-places"/);
  assert.match(explore, /setNearbyAnchor\(/);
  assert.match(explore, /isEstimate: true/);
  assert.match(explore, /Center Nearby Around This/);
  assert.match(explore, /Backend Discovery · OpenStreetMap/);
});

test('discoverTripCandidates deduplicates and caches identical in-session queries', async () => {
  clearTripDiscoveryCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return new Response(
      JSON.stringify({
        schemaVersion: 'f5.stage2.v1',
        query: 'Hampi',
        candidates: [
          {
            id: 'hampi-1',
            source: 'overpass',
            sourceId: 'way/901',
            name: 'Hampi',
            lat: 15.335,
            lon: 76.46,
            category: 'historic',
            attribution: '© OpenStreetMap contributors',
            verifiedHours: null,
            estimatedTicketInr: null,
            confidence: 0.75,
            provenance: 'verified',
            sourceIds: ['way/901'],
          },
        ],
        attribution: ['© OpenStreetMap contributors'],
        warnings: [],
        upstream: {nominatim: 'ok', overpass: 'ok'},
      }),
      {status: 200, headers: {'Content-Type': 'application/json'}},
    );
  }) as typeof fetch;

  try {
    const [first, second] = await Promise.all([
      discoverTripCandidates({query: 'Hampi', limit: 15, radiusKm: 25}),
      discoverTripCandidates({query: ' hampi ', limit: 15, radiusKm: 25}),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(first, second);

    const third = await discoverTripCandidates({query: 'Hampi', limit: 15, radiusKm: 25});
    assert.equal(calls, 1);
    assert.equal(third.candidates[0].name, 'Hampi');
  } finally {
    globalThis.fetch = originalFetch;
    clearTripDiscoveryCache();
  }
});

test('aborted discovery requests are treated silently and never surface "signal is aborted without reason"', () => {
  assert.equal(isAbortError(new DOMException('signal is aborted without reason', 'AbortError')), true);
  assert.equal(isAbortError(new Error('signal is aborted without reason')), true);
  assert.equal(isAbortError(new Error('The operation was aborted.')), true);
  assert.equal(isAbortError(new Error('Upstream timeout')), false);

  const explore = read('frontend/src/pages/ExplorePage.tsx');
  assert.match(explore, /discoverInFlightQueryRef\.current === cacheKey/);
  assert.match(explore, /isAbortError\(error\)/);
});

test('ExplorePage keeps clean hero, Google Maps as default/only provider, and removes MapLibre and demo sections', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const googleMap = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');

  // Removed duplicate hero search bar, duplicate Google status/search row, guide panel, curated demo switcher, and MapLibre on /explore
  assert.doesNotMatch(explore, /data-testid="explore-unified-search-bar"/);
  assert.doesNotMatch(explore, /Google Maps · Live Search & Nearby Explorer/);
  assert.doesNotMatch(explore, /Jump to another curated Indian destination/);
  assert.doesNotMatch(explore, /MapLibreExploreView/);
  assert.doesNotMatch(explore, /<option value="maplibre">/);
  assert.doesNotMatch(googleMap, /<IndiaMapSearchBar/);
  assert.doesNotMatch(googleMap, /Live Google Maps Guide · /);

  // Kept inline search bar beside Use My GPS and Google Maps as the default/only provider
  assert.match(explore, /data-testid="explore-map-control-search"/);
  assert.match(explore, /Search any city, town, village, monument, or place in India\.\.\./);
  assert.match(explore, /useState<ExploreMapEngine>\('google'\)/);
  assert.match(explore, /<option value="google">Google Maps · Local<\/option>/);
  assert.match(explore, /h-\[calc\(100vh-240px\)\]/);

  // Smooth scroll to Nearby Attractions Explorer & + Add to Trip action
  assert.match(explore, /nearbyExplorerRef\.current\?\.scrollIntoView/);
  assert.match(explore, /\+ Add to Trip/);
});

test('ExplorePage updates mapFocus and GoogleMapsExploreView re-centers on searched locations', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const googleMap = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');

  assert.match(explore, /const \[mapFocus, setMapFocus\] = useState/);
  assert.match(explore, /mapFocus=\{mapFocus\}/);
  assert.match(googleMap, /mapFocus\?: \{lat: number; lon: number; label: string; nonce: number\} \| null/);
  assert.match(googleMap, /mapFocus\.nonce !== prevMapFocusNonceRef\.current/);
  assert.match(googleMap, /nearbyAnchorSource === 'searched'/);
});

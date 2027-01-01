import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  clearTripDiscoveryCache,
  discoverTripCandidates,
  isAbortError,
  isDiscoveryNotFoundError,
} from '../../frontend/src/services/itinerary/groundedPlannerClient';
import {deduplicateTripDiscoveryCandidates} from '../../backend/src/services/places/tripDiscoveryService';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('ExplorePage passes every non-empty search through to /api/places/discover with debounce, AbortController, and anchor update', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');

  // Imports & calls discoverTripCandidates
  assert.match(explore, /discoverTripCandidates/);
  assert.match(explore, /runBackendDiscovery/);
  assert.match(explore, /discoverAbortRef\.current\?\.abort\(\)/);
  assert.match(explore, /window\.setTimeout\([\s\S]*runBackendDiscovery\(trimmed\)[\s\S]*550/);

  // Updates nearby anchor while keeping the Backend Discovery panel permanently hidden
  assert.match(explore, /setNearbyAnchor\(/);
  assert.doesNotMatch(explore, /data-testid="explore-discovered-places"/);
  assert.doesNotMatch(explore, /Backend Discovery · OpenStreetMap/);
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

test('ExplorePage keeps clean hero, local Google Maps / MapLibre switcher, and removes demo sections', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const googleMap = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');

  // Removed duplicate hero search bar, duplicate Google status/search row, guide panel, and curated demo switcher
  assert.doesNotMatch(explore, /data-testid="explore-unified-search-bar"/);
  assert.doesNotMatch(explore, /Google Maps · Live Search & Nearby Explorer/);
  assert.doesNotMatch(explore, /Jump to another curated Indian destination/);
  assert.doesNotMatch(explore, /MapLibreExploreView/);
  assert.doesNotMatch(googleMap, /<IndiaMapSearchBar/);
  assert.doesNotMatch(googleMap, /Live Google Maps Guide · /);

  // Kept inline search bar beside Use My GPS and accurate local/production provider switcher
  assert.match(explore, /data-testid="explore-map-control-search"/);
  assert.match(explore, /Search any city, village, road, address, landmark, or place in India\.\.\./);
  assert.match(explore, /\{canUseGoogleMaps && <option value="google">Google Maps · Local<\/option>\}/);
  assert.match(explore, /<option value="maplibre">OpenFreeMap · MapLibre<\/option>/);
  assert.match(explore, /forceMapLibre=\{mapEngine === 'maplibre'\}/);
  assert.match(googleMap, /const useMapLibre = !apiKey \|\| forceMapLibre;/);
  assert.match(explore, /h-\[calc\(100vh-240px\)\]/);

  // Smooth scroll to Nearby Attractions Explorer
  assert.match(explore, /nearbyExplorerRef\.current\?\.scrollIntoView/);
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

test('discoverTripCandidates stops retrying immediately on HTTP 404', async () => {
  clearTripDiscoveryCache();
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({error: 'Not found'}), {
      status: 404,
      headers: {'Content-Type': 'application/json'},
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      discoverTripCandidates({query: 'Hampi', limit: 15, radiusKm: 25}),
      (error: unknown) => isDiscoveryNotFoundError(error),
    );
    await assert.rejects(
      discoverTripCandidates({query: 'Manali', limit: 15, radiusKm: 25}),
      (error: unknown) => isDiscoveryNotFoundError(error),
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    clearTripDiscoveryCache();
  }
});

test('osmNearby enforces a client timeout and ExplorePage sets lastAutoOsmKeyRef after debounce', () => {
  const osmNearby = read('frontend/src/services/maps/osmNearby.ts');
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const overpass = read('backend/src/services/places/overpassNearby.ts');

  assert.match(osmNearby, /12_000/);
  assert.match(osmNearby, /timeoutController\.abort\(\)/);
  assert.match(overpass, /fetchWikipediaGeosearchFallback/);
  assert.match(explore, /window\.setTimeout\(\(\) => \{[\s\S]*lastAutoOsmKeyRef\.current = key;/);
});

test('deduplicateTripDiscoveryCandidates merges nearby same-name records but preserves distant ones', () => {
  const merged = deduplicateTripDiscoveryCandidates([
    {
      id: 'nom-1',
      source: 'nominatim',
      sourceId: 'node/100',
      name: 'Yadagirigutta Temple',
      lat: 17.588,
      lon: 78.944,
      category: 'temple',
      attribution: '© OpenStreetMap contributors',
      verifiedHours: null,
      estimatedTicketInr: null,
      confidence: 0.6,
      provenance: 'estimated',
      sourceIds: ['node/100'],
    },
    {
      id: 'ovp-1',
      source: 'overpass',
      sourceId: 'way/200',
      name: 'Yadagirigutta Temple, Telangana',
      lat: 17.589,
      lon: 78.945,
      category: 'place_of_worship',
      attribution: '© OpenStreetMap contributors',
      verifiedHours: null,
      estimatedTicketInr: null,
      confidence: 0.75,
      provenance: 'verified',
      sourceIds: ['way/200'],
    },
    {
      id: 'dist-1',
      source: 'overpass',
      sourceId: 'way/300',
      name: 'Yadagirigutta Temple',
      lat: 18.2,
      lon: 79.5,
      category: 'place_of_worship',
      attribution: '© OpenStreetMap contributors',
      verifiedHours: null,
      estimatedTicketInr: null,
      confidence: 0.75,
      provenance: 'verified',
      sourceIds: ['way/300'],
    },
  ]);

  assert.equal(merged.length, 2);
  const first = merged.find((c) => c.source === 'overpass' && c.lat < 18);
  assert.ok(first);
  assert.deepEqual(first.sourceIds, ['node/100', 'way/200']);
});

test('overpassNearby filters settlements, ranks attractions, and osmNearby preserves Wikipedia provenance', () => {
  const overpass = read('backend/src/services/places/overpassNearby.ts');
  const osmNearby = read('frontend/src/services/maps/osmNearby.ts');

  assert.match(overpass, /SETTLEMENT_NOISE_RE/);
  assert.match(overpass, /vidyalaya\|higher secondary/);
  assert.match(overpass, /classifyAttractionFromText/);
  assert.match(overpass, /isSamePhysicalPlace/);
  assert.doesNotMatch(overpass, /devasthanam\|devalayam\|sanctuary\|matha/);
  assert.match(osmNearby, /Wikipedia Geosearch \(CC BY-SA\) — fallback source/);
  assert.match(osmNearby, /externalMapLabel: isWikiFallback \? 'Wikipedia' : 'OpenStreetMap'/);
});

test('universal India-wide map click discovery wires reverse geocoding and radius circle', () => {
  const server = read('backend/src/server.ts');
  const nominatim = read('backend/src/services/geocoding/nominatim.ts');
  const osmSearch = read('frontend/src/services/maps/osmSearch.ts');
  const mapLibre = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const explore = read('frontend/src/pages/ExplorePage.tsx');

  assert.match(server, /\/api\/places\/reverse/);
  assert.match(nominatim, /reverseCache/);
  assert.match(osmSearch, /reverseGeocodeIndia/);
  assert.match(mapLibre, /aevyra-discovery-radius-source/);
  assert.match(mapLibre, /Select anywhere in India to discover nearby attractions\./);
  assert.match(mapLibre, /onMapClickRef\.current\(lat, lng\)/);
  assert.match(explore, /onMapClick=\{handleMapClickSelection\}/);
});

test('Every map location is selectable via search or direct map click independently of Nearby Locations', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const mapLibre = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const google = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');
  const mapProvider = read('frontend/src/services/maps/mapProvider.ts');

  // Dedicated temporary selected-location marker on both MapLibre and Google Maps
  assert.match(mapProvider, /export interface SelectedMapPin/);
  assert.match(mapLibre, /data-testid', 'maplibre-selected-pin-marker'/);
  assert.match(mapLibre, /selectedPinMarkerRef/);
  assert.match(google, /selectedPin\?: SelectedMapPin \| null/);
  assert.match(google, /onClick=\{\(ev\) =>/);
  assert.match(google, /position=\{\{lat: selectedPin\.lat, lng: selectedPin\.lng\}\}/);

  // Direct map click uses handleMapClickSelection and leaves Nearby Locations untouched
  assert.match(explore, /const handleMapClickSelection = useCallback/);
  assert.match(explore, /reverseGeocodeIndia\(lat, lng\)/);
  assert.match(explore, /const pinId = `pin:\$\{lat\.toFixed\(5\)\},\$\{lng\.toFixed\(5\)\}`;/);

  // Search results dropdown uses searchOSMDestinations independently of Nearby Locations
  assert.match(explore, /data-testid="explore-location-search-results"/);
  assert.match(explore, /handlePickLocationSearchResult/);

  // Selected location details card shows name/unnamed fallback, address, exact coords, and Add to Itinerary
  assert.match(explore, /data-testid="selected-location-card"/);
  assert.match(explore, /Unnamed Location/);
  assert.match(explore, /selectedMapLocation\.lat\.toFixed\(6\)\}, \{selectedMapLocation\.lng\.toFixed\(6\)\}/);
  assert.match(explore, /handleAddSelectedLocationToItinerary/);
  assert.match(explore, /openAddToItineraryModal/);
  assert.match(explore, /isStopInItinerary/);
});

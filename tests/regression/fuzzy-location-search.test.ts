import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  damerauLevenshteinDistance,
  deduplicateLocationSuggestions,
  rankLocationSuggestions,
  scoreLocationMatch,
} from '../../frontend/src/services/maps/fuzzyLocationSearch';
import {VERIFIED_LOCATION_ALIASES} from '../../frontend/src/services/maps/locationAliases';
import type {DestinationSearchResult} from '../../shared/geocodingContracts';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

function makePlace(overrides: Partial<DestinationSearchResult> & {id: string; name: string}): DestinationSearchResult {
  return {
    provider: 'osm',
    formattedAddress: `${overrides.name}, India`,
    lat: 17.385,
    lng: 78.4867,
    city: 'Hyderabad',
    state: 'Telangana',
    country: 'India',
    category: 'Monument',
    providerRef: `node/${overrides.id}`,
    attribution: 'OpenStreetMap contributors',
    ...overrides,
  };
}

const SAMPLE_PLACES: DestinationSearchResult[] = [
  makePlace({id: '1', name: 'Harihara', district: 'Davanagere', city: 'Harihara', state: 'Karnataka', lat: 14.5131, lng: 75.8057, category: 'Town', formattedAddress: 'Harihara, Davanagere, Karnataka, India'}),
  makePlace({id: '2', name: 'Charminar', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', lat: 17.3616, lng: 78.4747, category: 'Monument'}),
  makePlace({id: '3', name: 'Golconda Fort', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', lat: 17.3833, lng: 78.4011, category: 'Fort'}),
  makePlace({id: '4', name: 'Jaipur', city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873, category: 'City'}),
  makePlace({id: '5', name: 'Hampi', city: 'Hampi', district: 'Vijayanagara', state: 'Karnataka', lat: 15.335, lng: 76.46, category: 'Heritage'}),
  makePlace({id: '6', name: 'Charminar Bazaar', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', lat: 17.362, lng: 78.475, category: 'Market'}),
  makePlace({id: '7', name: 'Old Charminar Road', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', lat: 17.363, lng: 78.476, category: 'Road'}),
];

const COMBINED_POOL = [...VERIFIED_LOCATION_ALIASES, ...SAMPLE_PLACES];

test('fuzzy search enforces minimum 3-character threshold', () => {
  assert.equal(scoreLocationMatch('', 'Charminar'), null);
  assert.equal(scoreLocationMatch('ch', 'Charminar'), null);
  assert.deepEqual(rankLocationSuggestions('ha', COMBINED_POOL), []);
  assert.ok(rankLocationSuggestions('har', COMBINED_POOL).length >= 1);
});

test('partial spellings and short prefixes match expected Indian locations', () => {
  const char = rankLocationSuggestions('char', COMBINED_POOL);
  assert.equal(char[0]?.name, 'Charminar');

  const golc = rankLocationSuggestions('golc', COMBINED_POOL);
  assert.equal(golc[0]?.name, 'Golconda Fort');

  const upper = rankLocationSuggestions('GOLC', COMBINED_POOL);
  assert.equal(upper[0]?.name, 'Golconda Fort');
});

test('Harihar Fort / Harshagad / Harihara Fort disambiguates Nashik, Maharashtra separately from Karnataka', () => {
  // 1. Primary name
  const primary = rankLocationSuggestions('harihar fort', COMBINED_POOL);
  assert.equal(primary[0]?.name, 'Harihar Fort');
  assert.equal(primary[0]?.district, 'Nashik');
  assert.equal(primary[0]?.state, 'Maharashtra');

  // 2. Common spelling variation "harihara fort" must rank Harihar Fort (Nashik, MH) #1
  //    AND keep Karnataka's Harihara town as a separate suggestion (never merged or dropped).
  const variation = rankLocationSuggestions('harihara fort', COMBINED_POOL);
  assert.equal(variation[0]?.name, 'Harihar Fort');
  assert.equal(variation[0]?.state, 'Maharashtra');
  assert.ok(
    variation.some((item) => item.name === 'Harihara' && item.state === 'Karnataka'),
    'Karnataka Harihara result must remain available as a separate suggestion',
  );

  // 3. Alternate name "harshagad"
  const alias = rankLocationSuggestions('harshagad', COMBINED_POOL);
  assert.equal(alias[0]?.name, 'Harihar Fort');
  assert.equal(alias[0]?.district, 'Nashik');
  assert.equal(alias[0]?.state, 'Maharashtra');

  // 4. Short prefix "hari" shows both Maharashtra and Karnataka entries separately
  const prefix = rankLocationSuggestions('hari', COMBINED_POOL);
  assert.ok(prefix.some((item) => item.name === 'Harihar Fort' && item.state === 'Maharashtra'));
  assert.ok(prefix.some((item) => item.name === 'Harihara' && item.state === 'Karnataka'));

  // 5. Geographic qualifier "harihara karnataka" disambiguates cleanly toward Karnataka
  const qualified = rankLocationSuggestions('harihara karnataka', COMBINED_POOL);
  assert.equal(qualified[0]?.state, 'Karnataka');
});

test('common spelling mistakes match via Damerau-Levenshtein distance', () => {
  assert.equal(damerauLevenshteinDistance('charminr', 'charminar'), 1);
  assert.equal(damerauLevenshteinDistance('jaipru', 'jaipur'), 1);

  const typoChar = rankLocationSuggestions('charminr', COMBINED_POOL);
  assert.equal(typoChar[0]?.name, 'Charminar');

  const typoJaipur = rankLocationSuggestions('jaipru', COMBINED_POOL);
  assert.equal(typoJaipur[0]?.name, 'Jaipur');
});

test('ranking prioritizes exact > prefix > substring > fuzzy', () => {
  const ranked = rankLocationSuggestions('charminar', SAMPLE_PLACES);
  assert.equal(ranked[0]?.name, 'Charminar');
  assert.equal(ranked[1]?.name, 'Charminar Bazaar');
  assert.equal(ranked[2]?.name, 'Old Charminar Road');

  const exactScore = scoreLocationMatch('charminar', 'Charminar');
  const prefixScore = scoreLocationMatch('charminar', 'Charminar Bazaar');
  const fuzzyScore = scoreLocationMatch('charminr', 'Charminar');

  assert.equal(exactScore?.tier, 'exact');
  assert.equal(prefixScore?.tier, 'prefix');
  assert.equal(fuzzyScore?.tier, 'fuzzy');
  assert.ok((exactScore?.score ?? 0) > (prefixScore?.score ?? 0));
  assert.ok((prefixScore?.score ?? 0) > (fuzzyScore?.score ?? 0));
});

test('duplicate suggestions within 0.5 km in same state merge, while different states stay separate', () => {
  const dupes: DestinationSearchResult[] = [
    makePlace({id: 'osm-1', name: 'Charminar', state: 'Telangana', lat: 17.3616, lng: 78.4747}),
    makePlace({id: 'osm-2', name: 'charminar', state: 'Telangana', lat: 17.3617, lng: 78.4748}),
    makePlace({id: 'osm-1', name: 'Charminar', state: 'Telangana', lat: 17.3616, lng: 78.4747}),
    makePlace({id: 'other-state', name: 'Charminar', state: 'Maharashtra', lat: 17.3616, lng: 78.4747}),
  ];
  const deduped = deduplicateLocationSuggestions(dupes);
  assert.equal(deduped.length, 2);
});

test('ExplorePage wires fuzzy 3-char search and aliases to both map providers without changing Nearby Locations', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const mapLibre = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const google = read('frontend/src/components/maps/GoogleMapsExploreView.tsx');

  assert.match(explore, /VERIFIED_LOCATION_ALIASES/);
  assert.match(explore, /rankLocationSuggestions/);
  assert.match(explore, /getCachedOSMDestinations/);
  assert.match(explore, /trimmed\.length < 3/);
  assert.match(explore, /handlePickLocationSearchResult/);
  assert.match(explore, /data-testid="selected-location-card"/);
  assert.match(explore, /handleAddSelectedLocationToItinerary/);
  assert.match(mapLibre, /selectedPin/);
  assert.match(google, /selectedPin/);

  const pickBlock = explore.slice(
    explore.indexOf('const handlePickLocationSearchResult ='),
    explore.indexOf('const handleAddSelectedLocationToItinerary ='),
  );
  assert.doesNotMatch(pickBlock, /setNearbyAnchor/);
  assert.doesNotMatch(pickBlock, /setNearbyRawAttractions/);
  assert.doesNotMatch(pickBlock, /setOsmNearbyRawAttractions/);
});

test('universal OSM namedetails aliases work for arbitrary Indian locations without hardcoding', () => {
  const arbitraryPool: DestinationSearchResult[] = [
    makePlace({
      id: 'osm:way/901',
      name: 'Agra Fort',
      aliases: ['Qila-i-Akbari', 'Red Fort of Agra'],
      district: 'Agra',
      city: 'Agra',
      state: 'Uttar Pradesh',
      lat: 27.1795,
      lng: 78.0211,
      category: 'Fort',
      formattedAddress: 'Agra Fort, Agra, Uttar Pradesh, India',
    }),
    makePlace({
      id: 'osm:way/902',
      name: 'Red Fort',
      aliases: ['Lal Qila'],
      district: 'Central Delhi',
      city: 'New Delhi',
      state: 'Delhi',
      lat: 28.6562,
      lng: 77.241,
      category: 'Fort',
      formattedAddress: 'Red Fort, New Delhi, Delhi, India',
    }),
    makePlace({
      id: 'osm:node/903',
      name: 'Kempty Falls',
      district: 'Tehri Garhwal',
      city: 'Mussoorie',
      state: 'Uttarakhand',
      lat: 30.4875,
      lng: 78.037,
      category: 'Waterfall',
      formattedAddress: 'Kempty Falls, Tehri Garhwal, Uttarakhand, India',
    }),
  ];

  // Historical / alternate name matching from OSM namedetails
  assert.equal(rankLocationSuggestions('lal qila', arbitraryPool)[0]?.name, 'Red Fort');
  assert.equal(rankLocationSuggestions('qila i akbari', arbitraryPool)[0]?.name, 'Agra Fort');

  // Exact + geographic disambiguation for multi-state forts
  const agra = rankLocationSuggestions('agra fort', arbitraryPool);
  assert.equal(agra[0]?.name, 'Agra Fort');
  assert.equal(agra[0]?.state, 'Uttar Pradesh');

  // Typo + entity type for natural attraction
  assert.equal(rankLocationSuggestions('kemty falls', arbitraryPool)[0]?.name, 'Kempty Falls');
});

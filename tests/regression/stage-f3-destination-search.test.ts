import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  createNominatimSearchService,
  NominatimSearchError,
  normalizeSearchQuery,
} from '../../backend/src/services/geocoding/nominatim';
import {clearOSMSearchCache, searchOSMDestinations} from '../../frontend/src/services/maps/osmSearch';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

const validNominatimResult = {
  osm_type: 'node',
  osm_id: 12345,
  name: 'Kashi Vishwanath Temple',
  display_name: 'Kashi Vishwanath Temple, Varanasi, Uttar Pradesh, India',
  lat: '25.3109',
  lon: '83.0107',
  type: 'place_of_worship',
  address: {
    city: 'Varanasi',
    state: 'Uttar Pradesh',
    country: 'India',
    country_code: 'in',
  },
  boundingbox: ['25.3100', '25.3115', '83.0100', '83.0115'],
};

test('Stage F3 normalizes explicit India search queries and rejects unsafe bounds', () => {
  assert.equal(normalizeSearchQuery('  Kashi   Vishwanath  '), 'Kashi Vishwanath');
  assert.throws(() => normalizeSearchQuery('x'), (error: unknown) =>
    error instanceof NominatimSearchError && error.code === 'INVALID_QUERY',
  );
  assert.throws(() => normalizeSearchQuery('x'.repeat(121)), (error: unknown) =>
    error instanceof NominatimSearchError && error.code === 'INVALID_QUERY',
  );
});

test('Stage F3 uses stable OSM identity, India restriction, bounded fields and cache reuse', async () => {
  const requests: string[] = [];
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    intervalMs: 0,
    fetchImpl: async (url) => {
      requests.push(String(url));
      return new Response(JSON.stringify([validNominatimResult, {lat: 'not-a-coordinate'}]), {
        status: 200,
        headers: {'Content-Type': 'application/json'},
      });
    },
  });

  const [first, second] = await Promise.all([
    service.search(' Varanasi '),
    service.search('varanasi'),
  ]);
  assert.equal(requests.length, 1, 'equivalent searches should share one upstream request');
  const requestUrl = new URL(requests[0]);
  assert.equal(requestUrl.searchParams.get('countrycodes'), 'in');
  assert.equal(requestUrl.searchParams.get('limit'), '8');
  assert.equal(requestUrl.searchParams.get('namedetails'), '1');
  assert.equal(first.results.length, 1);
  assert.deepEqual(first, second);
  assert.equal(first.results[0].id, 'osm:node/12345');
  assert.equal(first.results[0].providerRef, 'node/12345');
  assert.equal(first.results[0].country, 'India');
  assert.equal(first.results[0].boundingBox?.north, 25.3115);
});

test('Stage F3 supplements sparse Nominatim results with India-filtered Photon fallback and deduplicates by OSM id', async () => {
  const requests: string[] = [];
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    photonEndpoint: 'https://photon.test/api/',
    enablePhotonFallback: true,
    intervalMs: 0,
    fetchImpl: async (url) => {
      const target = String(url);
      requests.push(target);
      if (target.startsWith('https://nominatim.test/search')) {
        return new Response(JSON.stringify([validNominatimResult]), {status: 200});
      }
      return new Response(JSON.stringify({
        features: [
          {
            geometry: {coordinates: [83.0107, 25.3109]},
            properties: {osm_type: 'N', osm_id: 12345, name: 'Duplicate Kashi', countrycode: 'IN', state: 'Uttar Pradesh', osm_value: 'place_of_worship'},
          },
          {
            geometry: {coordinates: [73.472, 19.905]},
            properties: {osm_type: 'W', osm_id: 88888, name: 'Harihar Fort', countrycode: 'IN', district: 'Nashik', state: 'Maharashtra', osm_value: 'fort'},
          },
          {
            geometry: {coordinates: [85.324, 27.7172]},
            properties: {osm_type: 'N', osm_id: 99999, name: 'Outside India', countrycode: 'NP', state: 'Bagmati', osm_value: 'city'},
          },
        ],
      }), {status: 200});
    },
  });

  const response = await service.search('harihara fort');
  assert.equal(requests.length, 2, 'should invoke Photon fallback when Nominatim returns fewer than 3 results');
  assert.equal(response.results.length, 2, 'should deduplicate matching OSM id and drop non-India Photon features');
  assert.equal(response.results[0].id, 'osm:node/12345');
  assert.equal(response.results[1].id, 'osm:way/88888');
  assert.equal(response.results[1].name, 'Harihar Fort');
  assert.equal(response.results[1].state, 'Maharashtra');
});

test('Stage F3 falls back to India-bounded Wikipedia GeoData when Nominatim and Photon return zero results', async () => {
  const requests: string[] = [];
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    photonEndpoint: 'https://photon.test/api/',
    wikipediaEndpoint: 'https://wiki.test/w/api.php',
    enablePhotonFallback: true,
    enableWikipediaFallback: true,
    intervalMs: 0,
    fetchImpl: async (url) => {
      const target = String(url);
      requests.push(target);
      if (target.startsWith('https://nominatim.test/search')) {
        return new Response(JSON.stringify([]), {status: 200});
      }
      if (target.startsWith('https://photon.test/api/')) {
        return new Response(JSON.stringify({features: []}), {status: 200});
      }
      return new Response(JSON.stringify({
        query: {
          pages: {
            '100': {
              pageid: 100,
              title: 'Papikonda National Park',
              description: 'National park in Andhra Pradesh, India',
              coordinates: [{lat: 17.5, lon: 81.4833}],
            },
            '101': {
              pageid: 101,
              title: 'Outside India Page',
              description: 'Place elsewhere',
              coordinates: [{lat: 51.5072, lon: -0.1276}],
            },
            '102': {
              pageid: 102,
              title: 'No Coords Article',
              description: 'Dynasty in South India',
            },
          },
        },
      }), {status: 200});
    },
  });

  const response = await service.search('Papikondalu');
  assert.equal(requests.length, 3);
  assert.equal(response.results.length, 1);
  assert.equal(response.results[0].id, 'wiki:100');
  assert.equal(response.results[0].provider, 'wikipedia');
  assert.equal(response.results[0].name, 'Papikonda National Park');
  assert.equal(response.results[0].category, 'Park & Wildlife');
  assert.equal(response.results[0].attribution, 'Wikipedia contributors (CC BY-SA)');
});

test('Stage F3 rejects non-India and malformed upstream results without exposing raw payloads', async () => {
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    intervalMs: 0,
    fetchImpl: async () => new Response(JSON.stringify([
      {...validNominatimResult, address: {...validNominatimResult.address, country_code: 'np'}},
      {...validNominatimResult, osm_id: 12346, lat: '91'},
    ]), {status: 200}),
  });
  const response = await service.search('border town');
  assert.equal(response.results.length, 0);
});

test('Stage F3 handles upstream 429 cooldown without automatic retries', async () => {
  let calls = 0;
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    intervalMs: 0,
    cooldownMs: 5_000,
    fetchImpl: async () => {
      calls += 1;
      return new Response('{}', {status: 429, headers: {'Retry-After': '2'}});
    },
  });
  await assert.rejects(service.search('Nashik'), (error: unknown) =>
    error instanceof NominatimSearchError && error.code === 'UPSTREAM_RATE_LIMITED',
  );
  await assert.rejects(service.search('Nashik'), (error: unknown) =>
    error instanceof NominatimSearchError && error.code === 'UPSTREAM_RATE_LIMITED',
  );
  assert.equal(calls, 1);
});

test('Stage F3 maps upstream timeout to a bounded sanitized error', async () => {
  const service = createNominatimSearchService({
    endpoint: 'https://nominatim.test/search',
    intervalMs: 0,
    timeoutMs: 1,
    fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }),
  });
  await assert.rejects(service.search('Manali'), (error: unknown) =>
    error instanceof NominatimSearchError && error.code === 'UPSTREAM_TIMEOUT',
  );
});

test('Stage F3 frontend search shares equivalent requests and keeps cache client-side', async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  clearOSMSearchCache();
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify({
      provider: 'nominatim',
      query: 'Hampi',
      attribution: 'OpenStreetMap contributors',
      results: [{...validNominatimResult, id: 'osm:node/900', provider: 'osm', providerRef: 'node/900'}],
    }), {status: 200, headers: {'Content-Type': 'application/json'}});
  };
  try {
    const [first, second] = await Promise.all([
      searchOSMDestinations(' Hampi '),
      searchOSMDestinations('hampi'),
    ]);
    assert.equal(requests.length, 1);
    assert.equal(first[0].id, 'osm:node/900');
    assert.deepEqual(first, second);
  } finally {
    globalThis.fetch = originalFetch;
    clearOSMSearchCache();
  }
});

test('Stage F3 frontend and backend contracts preserve explicit-submit, provider separation and private prompt boundaries', () => {
  const explore = read('frontend/src/pages/ExplorePage.tsx');
  const map = read('frontend/src/components/maps/MapLibreExploreView.tsx');
  const backend = read('backend/src/services/geocoding/nominatim.ts');
  const server = read('backend/src/server.ts');
  const gitignore = read('.gitignore');
  assert.match(server, /\/api\/places\/search/);
  assert.match(backend, /countrycodes: 'in'/);
  assert.match(backend, /DEFAULT_INTERVAL_MS = 1_000/);
  assert.match(backend, /NOMINATIM_ALLOWED_HOSTS/);
  assert.match(explore, /searchOSMDestinations/);
  assert.match(explore, /osmSearchGenerationRef/);
  assert.match(map, /Search Indian destinations/);
  assert.match(map, /Indian destination search results/);
  assert.doesNotMatch(map, /nominatim\.openstreetmap\.org|overpass/i);
  assert.match(gitignore, /prompts\/STAGE_F3_DESTINATION_SEARCH\.md/);
});

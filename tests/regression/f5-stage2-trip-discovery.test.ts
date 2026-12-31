import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OSM_ATTRIBUTION,
  type DestinationSearchResponse,
} from '../../shared/geocodingContracts';
import {
  OSM_NEARBY_ATTRIBUTION,
  type NearbySearchResponse,
} from '../../shared/nearbyContracts';
import {validatePlaceCandidate} from '../../shared/tripPlannerContracts';
import {
  createTripDiscoveryService,
} from '../../backend/src/services/places/tripDiscoveryService';
import {NominatimSearchError} from '../../backend/src/services/geocoding/nominatim';
import {OverpassNearbyError} from '../../backend/src/services/places/overpassNearby';

function nominatimResponse(query: string, results: DestinationSearchResponse['results'] = []): DestinationSearchResponse {
  return {provider: 'nominatim', query, results, attribution: OSM_ATTRIBUTION};
}

function nearbyResponse(lat: number, lng: number, results: NearbySearchResponse['results'] = []): NearbySearchResponse {
  return {provider: 'overpass', query: {lat, lng, radiusKm: 25, category: 'all'}, results, attribution: OSM_NEARBY_ATTRIBUTION};
}

const geocodedDelhi: DestinationSearchResponse['results'][number] = {
  id: 'osm:node/1',
  provider: 'osm' as const,
  providerRef: 'node/1',
  name: 'Delhi',
  formattedAddress: 'Delhi, India',
  country: 'India' as const,
  lat: 28.6139,
  lng: 77.209,
  category: 'City',
  attribution: OSM_ATTRIBUTION,
};

const nearbyRedFort: NearbySearchResponse['results'][number] = {
  id: 'osm/way/2',
  provider: 'overpass' as const,
  osmType: 'way' as const,
  osmId: '2',
  providerRef: 'way/2',
  name: 'Red Fort',
  lat: 28.6139,
  lng: 77.209,
  distanceKm: 0,
  category: 'Historical places',
  matchedCategories: ['historical' as const],
  attribution: OSM_NEARBY_ATTRIBUTION,
  openingHours: '09:30-16:30',
};

test('trip discovery accepts an India-wide region and composes both existing providers', async () => {
  let observedQuery = '';
  let observedCategory = '';
  const service = createTripDiscoveryService({
    nominatim: {search: async (query) => {
      observedQuery = String(query);
      return nominatimResponse(observedQuery, [geocodedDelhi]);
    }},
    overpass: {search: async (rawQuery) => {
      const query = rawQuery as {lat: number; lng: number; category: string};
      observedCategory = String(query.category);
      return nearbyResponse(query.lat, query.lng, []);
    }},
  });

  const result = await service.discover({query: 'Delhi to Himachal Pradesh', category: 'historical'});
  assert.equal(observedQuery, 'Delhi to Himachal Pradesh');
  assert.equal(observedCategory, 'historical');
  assert.equal(result.query, 'Delhi to Himachal Pradesh');
  assert.equal(result.upstream.nominatim, 'ok');
  assert.equal(result.upstream.overpass, 'empty');
  assert.ok(result.candidates.every((candidate) => validatePlaceCandidate(candidate)));
});

test('trip discovery deduplicates normalized coordinates and preserves provider attribution', async () => {
  const service = createTripDiscoveryService({
    nominatim: {search: async (query) => nominatimResponse(String(query), [geocodedDelhi])},
    overpass: {search: async (rawQuery) => {
      const query = rawQuery as {lat: number; lng: number};
      return nearbyResponse(query.lat, query.lng, [nearbyRedFort, {...nearbyRedFort, id: 'osm/node/2'}]);
    }},
  });

  const result = await service.discover({query: 'Delhi'});
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].provenance, 'verified');
  assert.deepEqual(result.candidates[0].sourceIds.sort(), ['node/1', 'way/2']);
  assert.match(result.candidates[0].attribution, /OpenStreetMap contributors/);
  assert.ok(result.attribution.includes(OSM_ATTRIBUTION));
  assert.ok(result.attribution.includes(OSM_NEARBY_ATTRIBUTION));
});

test('trip discovery returns partial Nominatim candidates when Overpass times out', async () => {
  const service = createTripDiscoveryService({
    nominatim: {search: async (query) => nominatimResponse(String(query), [geocodedDelhi])},
    overpass: {search: async () => { throw new OverpassNearbyError('UPSTREAM_TIMEOUT', 'timeout'); }},
  });

  const result = await service.discover({query: 'Delhi'});
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].provenance, 'estimated');
  assert.equal(result.upstream.overpass, 'timeout');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /timed out/);
});

test('trip discovery degrades to an explicit unavailable result for Nominatim failure', async () => {
  const service = createTripDiscoveryService({
    nominatim: {search: async () => { throw new NominatimSearchError('UPSTREAM_RATE_LIMITED', 'rate limited'); }},
    overpass: {search: async () => { throw new Error('must not be called'); }},
  });

  const result = await service.discover({query: 'Kerala'});
  assert.deepEqual(result.candidates, []);
  assert.equal(result.upstream.nominatim, 'rate_limited');
  assert.equal(result.upstream.overpass, 'not_requested');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /rate limited/);
});

test('trip discovery handles an empty India-wide result without inventing a place', async () => {
  let overpassCalls = 0;
  const service = createTripDiscoveryService({
    nominatim: {search: async (query) => nominatimResponse(String(query), [])},
    overpass: {search: async () => { overpassCalls += 1; return nearbyResponse(20, 78, []); }},
  });

  const result = await service.discover({query: 'A small village in Sikkim'});
  assert.deepEqual(result.candidates, []);
  assert.equal(result.upstream.nominatim, 'empty');
  assert.equal(result.upstream.overpass, 'not_requested');
  assert.equal(overpassCalls, 0);
});

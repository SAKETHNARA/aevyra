import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_RADIUS_KM,
  discoverNearbyAttractions,
  type PlaceLikeMinimal,
  type PlacesLibMinimal,
} from '../../frontend/src/services/maps/nearbyAttractions';

function place(
  id: string,
  name: string,
  lat: number,
  types: string[],
): PlaceLikeMinimal {
  return {
    id,
    displayName: name,
    formattedAddress: `${name}, India`,
    location: {lat, lng: 78},
    types,
    primaryTypeDisplayName: 'Place of Interest',
    googleMapsURI: `https://maps.google.com/?cid=${id}`,
  };
}

test('dynamic nearby discovery keeps the 5 km lower bound and exact radius', async () => {
  assert.equal(MIN_RADIUS_KM, 5);

  const placesLib: PlacesLibMinimal = {
    Place: {
      searchNearby: async () => ({
        places: [
          place('near', 'Nearby Fort', 22.01, ['tourist_attraction', 'monument']),
          place('far', 'Far Fort', 22.3, ['tourist_attraction', 'monument']),
          place('ordinary', 'Ordinary Restaurant', 22.01, ['restaurant']),
        ],
      }),
      searchByText: async () => ({places: []}),
    },
  };

  const result = await discoverNearbyAttractions({
    placesLib,
    anchor: {id: 'anchor', name: 'Test Area', lat: 22, lng: 78, source: 'map_area'},
    radiusKm: 5,
    category: 'all',
    forceRefresh: true,
  });

  assert.deepEqual(result.attractions.map((item) => item.id), ['near']);
  assert.ok(result.attractions[0].distanceKm <= 5);
});

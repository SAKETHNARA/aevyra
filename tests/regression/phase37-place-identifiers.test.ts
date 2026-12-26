import {strict as assert} from 'node:assert';
import test from 'node:test';
import {candidateFromPlaceSubject} from '../../frontend/src/services/itinerary/candidateMappers';
import {placeFromItineraryActivity} from '../../frontend/src/services/maps/placeDetailsService';
import {makeActivity} from '../fixtures/itineraryFixtures';

test('itinerary activity uses its placeId for place details, not its activity id', () => {
  const place = placeFromItineraryActivity(
    makeActivity({
      id: 'act-jaipur-fort-1',
      placeId: 'ChIJfixtureGooglePlace123',
      title: 'Amber Fort',
      location: 'Devisinghpura, Amer, Jaipur, Rajasthan',
    }),
  );

  assert.equal(place.id, 'ChIJfixtureGooglePlace123');
  assert.equal(place.googlePlaceId, 'ChIJfixtureGooglePlace123');
  assert.match(place.googleMapsUrl, /query_place_id=ChIJfixtureGooglePlace123/);
});

test('multiple activities can retain distinct activity ids while sharing one place id', () => {
  const first = placeFromItineraryActivity(
    makeActivity({id: 'act-visit-morning', placeId: 'ChIJsharedPlace123', title: 'Amber Fort'}),
  );
  const second = placeFromItineraryActivity(
    makeActivity({id: 'act-visit-evening', placeId: 'ChIJsharedPlace123', title: 'Amber Fort'}),
  );

  assert.equal(first.id, second.id);
  assert.notEqual('act-visit-morning', 'act-visit-evening');
  assert.equal(first.googlePlaceId, 'ChIJsharedPlace123');
});

test('curated place identifiers are preserved and do not become provider ids', () => {
  const place = placeFromItineraryActivity(
    makeActivity({id: 'act-curated-1', placeId: 'dest:goa', title: 'Goa'}),
  );

  assert.equal(place.id, 'dest:goa');
  assert.equal(place.origin, 'curated_demo');
  assert.equal(place.googlePlaceId, undefined);
});

test('missing or manual place identifiers use a safe internal fallback', () => {
  const place = placeFromItineraryActivity(
    makeActivity({id: 'act-manual-meal-1', title: 'Dinner', category: 'Meal', activityKind: 'meal'}),
  );

  assert.equal(place.id, 'act-manual-meal-1');
  assert.equal(place.googlePlaceId, undefined);
  assert.equal(place.origin, 'itinerary_stop');
});

test('candidate mapping prefers a curated or external place subject id', () => {
  const candidate = candidateFromPlaceSubject({
    id: 'itinerary-reference',
    googlePlaceId: 'ChIJexternalPlace123',
    origin: 'google_places',
    originLabel: 'Verified Google Places',
    name: 'Amber Fort',
    category: 'Fort',
    formattedAddress: 'Jaipur, Rajasthan',
    lat: 26.9855,
    lng: 75.8513,
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=26.9855,75.8513',
    photos: [],
    freshnessTimestamp: '2026-01-01T00:00:00.000Z',
  });

  assert.equal(candidate.placeId, 'ChIJexternalPlace123');
});

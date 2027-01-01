import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLocationSearchIndex} from '../../frontend/src/services/maps/locationIndex';
import type {LocationSuggestionLike} from '../../frontend/src/services/maps/fuzzyLocationSearch';

const DIVERSE_INDIA_FIXTURE: LocationSuggestionLike[] = [
  // Andhra Pradesh / Telangana — natural parks & hills (compound names + aliases)
  {id: 'idx:1', name: 'Papikonda National Park', aliases: ['Papikondalu', 'Papi Hills'], district: 'Alluri Sitharama Raju', state: 'Andhra Pradesh', country: 'India', category: 'Park & Wildlife', lat: 17.500, lng: 81.483, formattedAddress: 'Papikonda National Park, Andhra Pradesh, India'},
  {id: 'idx:2', name: 'Ananthagiri Hills', aliases: ['Anantagiri'], district: 'Vikarabad', state: 'Telangana', country: 'India', category: 'Hill & Mountain', lat: 17.323, lng: 77.862, formattedAddress: 'Ananthagiri Hills, Vikarabad, Telangana, India'},
  // Maharashtra — fort + aliases
  {id: 'idx:3', name: 'Harihar Fort', aliases: ['Harshagad', 'Harihara Fort'], district: 'Nashik', state: 'Maharashtra', country: 'India', category: 'Fort', lat: 19.905, lng: 73.472, formattedAddress: 'Harihar Fort, Nashik, Maharashtra, India'},
  // Karnataka — similarly named town (must stay separate!)
  {id: 'idx:4', name: 'Harihara', district: 'Davanagere', state: 'Karnataka', country: 'India', category: 'Town', lat: 14.513, lng: 75.806, formattedAddress: 'Harihara, Davanagere, Karnataka, India'},
  // Goa — waterfall
  {id: 'idx:5', name: 'Dudhsagar Falls', aliases: ['Dudh Sagar Waterfall'], district: 'South Goa', state: 'Goa', country: 'India', category: 'Waterfall', lat: 15.313, lng: 74.314, formattedAddress: 'Dudhsagar Falls, South Goa, Goa, India'},
  // Uttarakhand — waterfall + village
  {id: 'idx:6', name: 'Kempty Falls', district: 'Tehri Garhwal', state: 'Uttarakhand', country: 'India', category: 'Waterfall', lat: 30.487, lng: 78.036, formattedAddress: 'Kempty Falls, Tehri Garhwal, Uttarakhand, India'},
  // Uttar Pradesh — historical temple & city aliases
  {id: 'idx:7', name: 'Varanasi', aliases: ['Kashi', 'Banaras'], district: 'Varanasi', state: 'Uttar Pradesh', country: 'India', category: 'City', lat: 25.318, lng: 82.974, formattedAddress: 'Varanasi, Uttar Pradesh, India'},
  // Arunachal Pradesh — remote monastery/town
  {id: 'idx:8', name: 'Tawang Monastery', aliases: ['Galden Namgey Lhatse'], district: 'Tawang', state: 'Arunachal Pradesh', country: 'India', category: 'Religious Site', lat: 27.586, lng: 91.857, formattedAddress: 'Tawang Monastery, Tawang, Arunachal Pradesh, India'},
  // Tamil Nadu — village / coastal town
  {id: 'idx:9', name: 'Dhanushkodi', district: 'Ramanathapuram', state: 'Tamil Nadu', country: 'India', category: 'Village', lat: 9.179, lng: 79.419, formattedAddress: 'Dhanushkodi, Ramanathapuram, Tamil Nadu, India'},
  // Same-name place in two different states
  {id: 'idx:10', name: 'Rampur', district: 'Rampur', state: 'Uttar Pradesh', country: 'India', category: 'City', lat: 28.815, lng: 79.025, formattedAddress: 'Rampur, Uttar Pradesh, India'},
  {id: 'idx:11', name: 'Rampur', district: 'Shimla', state: 'Himachal Pradesh', country: 'India', category: 'Town', lat: 31.449, lng: 77.630, formattedAddress: 'Rampur, Shimla, Himachal Pradesh, India'},
];

test('location search index resolves aliases, compound names, and multi-state categories via prefix buckets', () => {
  const index = createLocationSearchIndex(DIVERSE_INDIA_FIXTURE);
  assert.equal(index.size(), DIVERSE_INDIA_FIXTURE.length);

  // Alternate / regional names without hardcoding in query logic
  assert.equal(index.search('papikondalu')[0]?.name, 'Papikonda National Park');
  assert.equal(index.search('papi hills')[0]?.name, 'Papikonda National Park');
  assert.equal(index.search('harshagad')[0]?.name, 'Harihar Fort');
  assert.equal(index.search('kashi')[0]?.name, 'Varanasi');
  assert.equal(index.search('galden namgey')[0]?.name, 'Tawang Monastery');

  // Natural attractions & compound names
  assert.equal(index.search('dudhsagar falls')[0]?.name, 'Dudhsagar Falls');
  assert.equal(index.search('kempty falls')[0]?.name, 'Kempty Falls');
  assert.equal(index.search('ananthagiri hills')[0]?.name, 'Ananthagiri Hills');

  // Misspellings & short prefixes (3+ chars)
  assert.deepEqual(index.search('pa'), []);
  assert.equal(index.search('pap')[0]?.name, 'Papikonda National Park');
  assert.equal(index.search('dhanuskodi')[0]?.name, 'Dhanushkodi');
  assert.equal(index.search('harihara fort')[0]?.name, 'Harihar Fort');
});

test('location search index preserves identically named places in different Indian states separately', () => {
  const index = createLocationSearchIndex(DIVERSE_INDIA_FIXTURE);
  const rampurs = index.search('rampur');
  assert.equal(rampurs.length, 2);
  const states = new Set(rampurs.map((item) => item.state));
  assert.ok(states.has('Uttar Pradesh'));
  assert.ok(states.has('Himachal Pradesh'));

  const hpRampur = index.search('rampur himachal');
  assert.equal(hpRampur[0]?.state, 'Himachal Pradesh');
});

test('location search index supports incremental additions and ignores invalid coordinates', () => {
  const index = createLocationSearchIndex();
  assert.equal(index.size(), 0);
  index.add([
    {id: 'bad:1', name: 'Nowhere', formattedAddress: 'Invalid', lat: Number.NaN, lng: 78},
    {id: 'good:1', name: 'Araku Valley', district: 'Alluri Sitharama Raju', state: 'Andhra Pradesh', country: 'India', category: 'Hill & Mountain', lat: 18.327, lng: 82.878, formattedAddress: 'Araku Valley, Andhra Pradesh, India'},
  ]);
  assert.equal(index.size(), 1);
  assert.equal(index.search('araku')[0]?.name, 'Araku Valley');
});

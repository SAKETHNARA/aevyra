import type {LocationSuggestionLike} from './fuzzyLocationSearch';

export interface VerifiedLocationAlias extends LocationSuggestionLike {
  aliases: string[];
  district: string;
  state: string;
  country: 'India';
  category: string;
  attribution: string;
}

/**
 * Verified alternate names and common search variations for notable Indian locations
 * whose aliases or transliterations frequently collide with differently named places
 * in other states (for example, Harihar Fort / Harshagad in Nashik, Maharashtra vs.
 * Harihara town in Davanagere, Karnataka).
 *
 * Distinct OSM results from other states are never merged or hidden by this catalog.
 */
export const VERIFIED_LOCATION_ALIASES: VerifiedLocationAlias[] = [
  {
    id: 'alias:harihar-fort-nashik',
    name: 'Harihar Fort',
    aliases: ['Harshagad', 'Harihara Fort', 'Harihar Gad', 'Harshagad Fort'],
    district: 'Nashik',
    state: 'Maharashtra',
    city: 'Trimbakeshwar',
    country: 'India',
    category: 'Fort',
    lat: 19.9078,
    lng: 73.4730,
    formattedAddress: 'Harihar Fort (Harshagad), Nashik District, Maharashtra, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:raigad-fort',
    name: 'Raigad Fort',
    aliases: ['Qila Raigad', 'Rairi Fort', 'Raigarh Fort'],
    district: 'Raigad',
    state: 'Maharashtra',
    city: 'Mahad',
    country: 'India',
    category: 'Fort',
    lat: 18.2347,
    lng: 73.4464,
    formattedAddress: 'Raigad Fort, Raigad District, Maharashtra, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:golconda-fort',
    name: 'Golconda Fort',
    aliases: ['Golkonda Fort', 'Golconda', 'Golkonda', 'Shepherd Hill Fort'],
    district: 'Hyderabad',
    state: 'Telangana',
    city: 'Hyderabad',
    country: 'India',
    category: 'Fort',
    lat: 17.3833,
    lng: 78.4011,
    formattedAddress: 'Golconda Fort, Hyderabad, Telangana, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:varanasi-kashi',
    name: 'Varanasi',
    aliases: ['Kashi', 'Banaras', 'Benares', 'Benaras'],
    district: 'Varanasi',
    state: 'Uttar Pradesh',
    city: 'Varanasi',
    country: 'India',
    category: 'City',
    lat: 25.3176,
    lng: 82.9739,
    formattedAddress: 'Varanasi (Kashi), Uttar Pradesh, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:prayagraj',
    name: 'Prayagraj',
    aliases: ['Allahabad', 'Prayag'],
    district: 'Prayagraj',
    state: 'Uttar Pradesh',
    city: 'Prayagraj',
    country: 'India',
    category: 'City',
    lat: 25.4358,
    lng: 81.8463,
    formattedAddress: 'Prayagraj (Allahabad), Uttar Pradesh, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:mysuru',
    name: 'Mysuru',
    aliases: ['Mysore'],
    district: 'Mysuru',
    state: 'Karnataka',
    city: 'Mysuru',
    country: 'India',
    category: 'City',
    lat: 12.2958,
    lng: 76.6394,
    formattedAddress: 'Mysuru (Mysore), Karnataka, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:bengaluru',
    name: 'Bengaluru',
    aliases: ['Bangalore', 'BLR'],
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    city: 'Bengaluru',
    country: 'India',
    category: 'City',
    lat: 12.9716,
    lng: 77.5946,
    formattedAddress: 'Bengaluru (Bangalore), Karnataka, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:kochi',
    name: 'Kochi',
    aliases: ['Cochin', 'Ernakulam'],
    district: 'Ernakulam',
    state: 'Kerala',
    city: 'Kochi',
    country: 'India',
    category: 'City',
    lat: 9.9312,
    lng: 76.2673,
    formattedAddress: 'Kochi (Cochin), Kerala, India',
    attribution: 'Verified alias catalog',
  },
  {
    id: 'alias:csmt-mumbai',
    name: 'Chhatrapati Shivaji Maharaj Terminus',
    aliases: ['CSMT', 'CST', 'Victoria Terminus', 'VT Station'],
    district: 'Mumbai',
    state: 'Maharashtra',
    city: 'Mumbai',
    country: 'India',
    category: 'Station',
    lat: 18.9398,
    lng: 72.8355,
    formattedAddress: 'Chhatrapati Shivaji Maharaj Terminus (CST), Mumbai, Maharashtra, India',
    attribution: 'Verified alias catalog',
  },
];

export const OSM_NEARBY_ATTRIBUTION = '© OpenStreetMap contributors';

export type NearbySearchCategory =
  | 'all'
  | 'historical'
  | 'temples_spiritual'
  | 'mountains_hills'
  | 'beaches'
  | 'waterfalls'
  | 'forests_wildlife'
  | 'museums'
  | 'adventure'
  | 'theme_parks'
  | 'gardens_parks'
  | 'shopping'
  | 'local_food'
  | 'cultural'
  | 'scenic_viewpoints'
  | 'camping'
  | 'festivals_events'
  | 'hidden_gems';

export type OsmElementType = 'node' | 'way' | 'relation';

export interface NearbySearchQuery {
  lat: number;
  lng: number;
  radiusKm: number;
  category: NearbySearchCategory;
}

export interface NearbySearchResult {
  id: string;
  provider: 'overpass';
  osmType: OsmElementType;
  osmId: string;
  providerRef: `${OsmElementType}/${string}`;
  name: string;
  alternativeName?: string;
  lat: number;
  lng: number;
  distanceKm: number;
  category: string;
  subcategory?: string;
  matchedCategories: NearbySearchCategory[];
  formattedAddress?: string;
  city?: string;
  district?: string;
  state?: string;
  postcode?: string;
  website?: string;
  phone?: string;
  openingHours?: string;
  attribution: typeof OSM_NEARBY_ATTRIBUTION;
}

export interface NearbySearchResponse {
  provider: 'overpass';
  query: NearbySearchQuery;
  results: NearbySearchResult[];
  attribution: typeof OSM_NEARBY_ATTRIBUTION;
}

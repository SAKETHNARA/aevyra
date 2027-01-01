export const OSM_ATTRIBUTION = 'OpenStreetMap contributors';

export type GeocodingProvider = 'nominatim';

export interface GeocodingBoundingBox {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface DestinationSearchResult {
  id: string;
  provider: 'osm' | 'wikipedia';
  providerRef: string;
  name: string;
  formattedAddress: string;
  city?: string;
  district?: string;
  state?: string;
  country: 'India';
  lat: number;
  lng: number;
  boundingBox?: GeocodingBoundingBox;
  category: string;
  aliases?: string[];
  attribution: string;
}

export interface DestinationSearchResponse {
  provider: GeocodingProvider;
  query: string;
  results: DestinationSearchResult[];
  attribution: typeof OSM_ATTRIBUTION;
}

/**
 * Map Provider Abstraction Layer (Phase 1)
 *
 * Isolates map coordinate projection and provider metadata so a future Google Maps
 * JavaScript API adapter can replace the zero-cost Open Vector India Map fallback
 * without rewriting page components.
 */

export type MapProviderId = 'open-vector-india' | 'google-maps-future';

export interface MapMarker {
  id: string;
  label: string;
  subtitle?: string;
  lat: number;
  lng: number;
  isSelected?: boolean;
  stepNumber?: number;
  kind?: 'destination' | 'nearby';
}

export interface SelectedMapPin {
  id: string;
  name: string | null;
  address?: string | null;
  lat: number;
  lng: number;
  source: 'map_click' | 'search';
}

export interface IMapProvider {
  id: MapProviderId;
  name: string;
  isPaidApiRequired: boolean;
  isConfigured: () => boolean;
  projectToViewport: (
    lat: number,
    lng: number,
    width: number,
    height: number,
  ) => {x: number; y: number};
}

// India geographical bounds for normalized SVG projection
const INDIA_BOUNDS = {
  minLat: 6.5,
  maxLat: 36.8,
  minLng: 67.5,
  maxLng: 97.5,
};

export const OpenVectorIndiaMapProvider: IMapProvider = {
  id: 'open-vector-india',
  name: 'Demonstration Map · Vector India Preview',
  isPaidApiRequired: false,
  isConfigured: () => true,
  projectToViewport: (lat: number, lng: number, width: number, height: number) => {
    const padX = width * 0.1;
    const padY = height * 0.08;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;

    const normX = (lng - INDIA_BOUNDS.minLng) / (INDIA_BOUNDS.maxLng - INDIA_BOUNDS.minLng);
    const normY = 1 - (lat - INDIA_BOUNDS.minLat) / (INDIA_BOUNDS.maxLat - INDIA_BOUNDS.minLat);

    return {
      x: Math.round(padX + Math.max(0, Math.min(1, normX)) * usableW),
      y: Math.round(padY + Math.max(0, Math.min(1, normY)) * usableH),
    };
  },
};

export function getActiveMapProvider(): IMapProvider {
  // Future Phase 2 check: if import.meta.env.VITE_GOOGLE_MAPS_API_KEY is present,
  // dynamically load GoogleMapsProvider. In Phase 1, always use zero-cost fallback.
  return OpenVectorIndiaMapProvider;
}

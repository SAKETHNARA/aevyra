import type {
  Destination,
  ItineraryPlaceCandidate,
  NearbyAttraction,
  PlaceInfoSubject,
  PlaceNearbyBucketItem,
  TripEntrySource,
} from '../../types';
import type {SavedPlaceSnapshot} from '../../store/savedStore';

export interface SearchedPlaceCandidateShape {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  primaryType?: string;
  editorialSummary?: string;
  googleMapsUrl?: string;
  openingHours?: string[];
  liveOverview?: string;
}

export function parseDurationMinutesFromLabel(label?: string): number {
  if (!label) return 90;
  const lower = label.toLowerCase();

  if (lower.includes('full day') || lower.includes('full-day')) return 360;
  if (lower.includes('half day') || lower.includes('half-day')) return 240;

  const hourMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:–|-|to)?\s*(\d+(?:\.\d+)?)?\s*(?:hr|hrs|hour|hours)/);
  if (hourMatch) {
    const first = Number(hourMatch[1]);
    const second = hourMatch[2] ? Number(hourMatch[2]) : first;
    const avgHours = Number.isFinite(second) ? (first + second) / 2 : first;
    const mins = Math.round(avgHours * 60);
    if (Number.isFinite(mins) && mins >= 30 && mins <= 720) return mins;
  }

  const minMatch = lower.match(/(\d+)\s*(?:min|mins|minute|minutes)/);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (Number.isFinite(mins) && mins >= 15 && mins <= 720) return mins;
  }

  return 90;
}

export function candidateFromCuratedDestination(
  dest: Destination,
  sourceSurface: TripEntrySource = 'explore',
): ItineraryPlaceCandidate {
  return {
    placeId: `dest:${dest.id}`,
    name: dest.name,
    location: `${dest.state}, India`,
    lat: dest.coordinates.lat,
    lng: dest.coordinates.lng,
    category: dest.category,
    notes: dest.tagline || dest.description,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${dest.name}, ${dest.state}, India`,
    )}`,
    recommendedDurationMinutes: 180,
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

export function candidateFromPlaceSubject(
  subject: PlaceInfoSubject,
  sourceSurface: TripEntrySource = 'place-panel',
): ItineraryPlaceCandidate {
  return {
    placeId: subject.googlePlaceId || subject.id,
    name: subject.name,
    location: subject.formattedAddress || [subject.city, subject.state].filter(Boolean).join(', ') || 'India',
    lat: typeof subject.lat === 'number' ? subject.lat : 20.5937,
    lng: typeof subject.lng === 'number' ? subject.lng : 78.9629,
    category: subject.category || 'Indian Destination',
    notes:
      subject.liveOverview ||
      subject.editorialSummary ||
      subject.shortDescription ||
      subject.formattedAddress,
    googleMapsUrl: subject.googleMapsUrl,
    openingHours: subject.openingHours,
    openNow: subject.openNow,
    recommendedDurationMinutes: parseDurationMinutesFromLabel(subject.recommendedVisitDuration),
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

export function candidateFromNearbyAttraction(
  attraction: NearbyAttraction,
  sourceSurface: TripEntrySource = 'nearby',
): ItineraryPlaceCandidate {
  return {
    placeId: attraction.id,
    name: attraction.name,
    location: attraction.formattedAddress || 'India',
    lat: attraction.lat,
    lng: attraction.lng,
    category: attraction.categoryLabel || 'Nearby Attraction',
    notes:
      attraction.liveOverview ||
      attraction.shortDescription ||
      attraction.formattedAddress,
    googleMapsUrl: attraction.googleMapsUrl,
    openingHours: attraction.openingHours,
    openNow: attraction.openNow,
    recommendedDurationMinutes: parseDurationMinutesFromLabel(
      attraction.estimatedVisitDurationLabel,
    ),
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

export function candidateFromSearchedIndiaPlace(
  place: SearchedPlaceCandidateShape,
  sourceSurface: TripEntrySource = 'search',
): ItineraryPlaceCandidate {
  return {
    placeId: place.id,
    name: place.name,
    location: place.formattedAddress || 'India',
    lat: place.lat,
    lng: place.lng,
    category: place.primaryType || 'Location in India',
    notes: place.liveOverview || place.editorialSummary || place.formattedAddress,
    googleMapsUrl:
      place.googleMapsUrl ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${place.name}, ${place.formattedAddress}`,
      )}`,
    openingHours: place.openingHours,
    recommendedDurationMinutes: 90,
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

export function candidateFromSavedSnapshot(
  snap: SavedPlaceSnapshot,
  sourceSurface: TripEntrySource = 'saved',
): ItineraryPlaceCandidate {
  return {
    placeId: snap.id,
    name: snap.name,
    location: snap.location || 'India',
    lat: typeof snap.lat === 'number' ? snap.lat : 20.5937,
    lng: typeof snap.lng === 'number' ? snap.lng : 78.9629,
    category: snap.category || 'Saved Destination',
    notes: snap.location || 'Added from saved places.',
    googleMapsUrl:
      snap.googleMapsUrl ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${snap.name}, ${snap.location}`,
      )}`,
    recommendedDurationMinutes: 90,
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

export function candidateFromNearbyBucketItem(
  item: PlaceNearbyBucketItem,
  sourceSurface: TripEntrySource = 'place-panel',
): ItineraryPlaceCandidate {
  return {
    placeId: item.id,
    name: item.name,
    location: item.address || 'India',
    lat: item.lat,
    lng: item.lng,
    category: item.categoryLabel || 'Nearby Place',
    notes: item.address || item.categoryLabel,
    googleMapsUrl: item.googleMapsUrl,
    openNow: item.openNow,
    recommendedDurationMinutes: 60,
    estimatedExpenseInr: 0,
    sourceSurface,
  };
}

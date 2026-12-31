import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {apiUrl} from '../api/apiBaseUrl';
import {sanitizeHttpUrl} from '../../utils/common';
import type {SavedPlaceSnapshot} from '../../store/savedStore';
import type {
  Destination,
  ItineraryActivity,
  NearbyAttraction,
  PlaceAiEditorialContent,
  PlaceDataOrigin,
  PlaceInfoSubject,
  PlaceIntelligenceState,
  PlaceNearbyBucketItem,
  PlaceNearbyBucketsState,
  PlacePhotoItem,
  PlaceReviewItem,
  PlaceTravelRouteResult,
  PlaceTravelSummaryState,
} from '../../types';
import type {SearchedIndiaPlace} from '../../components/maps/GoogleMapsExploreView';
import {
  calculateDistanceKm,
  getCuratedNearbyFallback,
  isQuotaLikeError,
  type PlaceLikeMinimal,
  type PlacesLibMinimal,
} from './nearbyAttractions';

interface AddressComponentLike {
  longText?: string | null;
  shortText?: string | null;
  types?: string[];
}

interface RichPlaceLike extends PlaceLikeMinimal {
  addressComponents?: AddressComponentLike[] | null;
  currentOpeningHours?: {
    weekdayDescriptions?: string[] | null;
    openNow?: boolean | null;
    specialDays?: Array<{
      date?: {year?: number; month?: number; day?: number} | string | null;
      exceptionalHours?: boolean;
    }> | null;
  } | null;
  parkingOptions?: {
    freeParkingLot?: boolean | null;
    paidParkingLot?: boolean | null;
    freeStreetParking?: boolean | null;
    valetParking?: boolean | null;
  } | null;
  paymentOptions?: {
    acceptsCreditCards?: boolean | null;
    acceptsDebitCards?: boolean | null;
    acceptsCashOnly?: boolean | null;
    acceptsNfc?: boolean | null;
  } | null;
  restroom?: boolean | null;
  accessibilityOptions?: {
    wheelchairAccessibleEntrance?: boolean | null;
    wheelchairAccessibleParking?: boolean | null;
    wheelchairAccessibleRestroom?: boolean | null;
    wheelchairAccessibleSeating?: boolean | null;
  } | null;
}

export interface ExtendedPlacesLib extends PlacesLibMinimal {
  Place: PlacesLibMinimal['Place'] & {
    new?: (options: {id: string; requestedLanguage?: string; requestedRegion?: string}) => RichPlaceLike;
  };
}

export interface RoutesLibLike {
  Route: {
    computeRoutes: (request: {
      origin: {lat: number; lng: number};
      destination: {lat: number; lng: number};
      travelMode: 'DRIVING' | 'TRANSIT';
      fields: string[];
    }) => Promise<{
      routes?: Array<{
        distanceMeters?: number;
        durationMillis?: number;
        duration?: string;
      }>;
    }>;
  };
}

const INDIAN_CITY_COORDS: Record<string, {lat: number; lng: number; label: string}> = {
  hyderabad: {lat: 17.385, lng: 78.4867, label: 'Hyderabad, Telangana'},
  delhi: {lat: 28.6139, lng: 77.209, label: 'New Delhi, Delhi'},
  'new delhi': {lat: 28.6139, lng: 77.209, label: 'New Delhi, Delhi'},
  mumbai: {lat: 19.076, lng: 72.8777, label: 'Mumbai, Maharashtra'},
  bengaluru: {lat: 12.9716, lng: 77.5946, label: 'Bengaluru, Karnataka'},
  bangalore: {lat: 12.9716, lng: 77.5946, label: 'Bengaluru, Karnataka'},
  chennai: {lat: 13.0827, lng: 80.2707, label: 'Chennai, Tamil Nadu'},
  kolkata: {lat: 22.5726, lng: 88.3639, label: 'Kolkata, West Bengal'},
  pune: {lat: 18.5204, lng: 73.8567, label: 'Pune, Maharashtra'},
  jaipur: {lat: 26.9124, lng: 75.7873, label: 'Jaipur, Rajasthan'},
  ahmedabad: {lat: 23.0225, lng: 72.5714, label: 'Ahmedabad, Gujarat'},
  kochi: {lat: 9.9312, lng: 76.2673, label: 'Kochi, Kerala'},
  chandigarh: {lat: 30.7333, lng: 76.7794, label: 'Chandigarh'},
  lucknow: {lat: 26.8467, lng: 80.9462, label: 'Lucknow, Uttar Pradesh'},
  visakhapatnam: {lat: 17.6868, lng: 83.2185, label: 'Visakhapatnam, Andhra Pradesh'},
  vizag: {lat: 17.6868, lng: 83.2185, label: 'Visakhapatnam, Andhra Pradesh'},
  vijayawada: {lat: 16.5062, lng: 80.648, label: 'Vijayawada, Andhra Pradesh'},
  tirupati: {lat: 13.6288, lng: 79.4192, label: 'Tirupati, Andhra Pradesh'},
  varanasi: {lat: 25.3176, lng: 82.9739, label: 'Varanasi, Uttar Pradesh'},
  agra: {lat: 27.1767, lng: 78.0081, label: 'Agra, Uttar Pradesh'},
  udaipur: {lat: 24.5854, lng: 73.7125, label: 'Udaipur, Rajasthan'},
  manali: {lat: 32.2432, lng: 77.1892, label: 'Manali, Himachal Pradesh'},
  shimla: {lat: 31.1048, lng: 77.1734, label: 'Shimla, Himachal Pradesh'},
  leh: {lat: 34.1526, lng: 77.5771, label: 'Leh, Ladakh'},
  ladakh: {lat: 34.1526, lng: 77.5771, label: 'Leh, Ladakh'},
  srinagar: {lat: 34.0837, lng: 74.7973, label: 'Srinagar, Jammu & Kashmir'},
  goa: {lat: 15.2993, lng: 74.124, label: 'Panaji, Goa'},
  panaji: {lat: 15.4909, lng: 73.8278, label: 'Panaji, Goa'},
  munnar: {lat: 10.0889, lng: 77.0595, label: 'Munnar, Kerala'},
  coorg: {lat: 12.3375, lng: 75.8069, label: 'Madikeri, Karnataka'},
  rishikesh: {lat: 30.0869, lng: 78.2676, label: 'Rishikesh, Uttarakhand'},
  amritsar: {lat: 31.634, lng: 74.8723, label: 'Amritsar, Punjab'},
  bhopal: {lat: 23.2599, lng: 77.4126, label: 'Bhopal, Madhya Pradesh'},
  indore: {lat: 22.7196, lng: 75.8577, label: 'Indore, Madhya Pradesh'},
  nagpur: {lat: 21.1458, lng: 79.0882, label: 'Nagpur, Maharashtra'},
  patna: {lat: 25.5941, lng: 85.1376, label: 'Patna, Bihar'},
  bhubaneswar: {lat: 20.2961, lng: 85.8245, label: 'Bhubaneswar, Odisha'},
  guwahati: {lat: 26.1445, lng: 91.7362, label: 'Guwahati, Assam'},
  mysuru: {lat: 12.2958, lng: 76.6394, label: 'Mysuru, Karnataka'},
  mysore: {lat: 12.2958, lng: 76.6394, label: 'Mysuru, Karnataka'},
  madurai: {lat: 9.9252, lng: 78.1198, label: 'Madurai, Tamil Nadu'},
  ayodhya: {lat: 26.7922, lng: 82.1998, label: 'Ayodhya, Uttar Pradesh'},
};

const FULL_PANEL_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'addressComponents',
  'location',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'nationalPhoneNumber',
  'websiteURI',
  'googleMapsURI',
  'priceLevel',
  'regularOpeningHours',
  'currentOpeningHours',
  'rating',
  'userRatingCount',
  'reviews',
  'photos',
  'accessibilityOptions',
  'parkingOptions',
  'paymentOptions',
  'goodForChildren',
  'restroom',
];

const SAFE_PANEL_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'types',
  'primaryTypeDisplayName',
  'editorialSummary',
  'businessStatus',
  'nationalPhoneNumber',
  'websiteURI',
  'googleMapsURI',
  'priceLevel',
  'regularOpeningHours',
  'currentOpeningHours',
  'rating',
  'userRatingCount',
  'reviews',
  'photos',
];

// Strictly ephemeral in-memory caches (ToS compliant: zero persistence of live Places fields)
const hydratedPlaceCache: Record<string, PlaceInfoSubject> = {};
const hydratedPlaceLatchedError: Record<string, boolean> = {};
const originCoordsCache: Record<string, {lat: number; lng: number; label: string}> = {};
const originCoordsLatchedError: Record<string, boolean> = {};
const routeCache: Record<string, PlaceTravelRouteResult> = {};
const routeLatchedError: Record<string, {status: 'unavailable' | 'quota_exceeded'; message: string}> = {};
const routeInFlight: Record<string, Promise<PlaceTravelRouteResult | null> | undefined> = {};
const nearbyBucketsCache: Record<string, PlaceNearbyBucketsState> = {};
const intelligenceCache: Record<string, PlaceIntelligenceState> = {};
const intelligenceInFlight: Record<string, Promise<PlaceIntelligenceState> | undefined> = {};

function readLocalizedText(
  raw: string | {text?: string | null} | null | undefined,
): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    const t = raw.trim();
    return t || undefined;
  }
  if (typeof raw === 'object' && typeof raw.text === 'string') {
    const t = raw.text.trim();
    return t || undefined;
  }
  return undefined;
}

export function extractCityAndState(
  address: string,
  components?: AddressComponentLike[] | null,
): {city?: string; state?: string} {
  let city: string | undefined;
  let state: string | undefined;

  if (Array.isArray(components)) {
    for (const comp of components) {
      const types = comp.types ?? [];
      const text = comp.longText?.trim() || comp.shortText?.trim();
      if (!text) continue;
      if (!city && (types.includes('locality') || types.includes('administrative_area_level_3'))) {
        city = text;
      } else if (!city && types.includes('administrative_area_level_2')) {
        city = text;
      }
      if (!state && types.includes('administrative_area_level_1')) {
        state = text;
      }
    }
  }

  if ((!city || !state) && address) {
    const parts = address
      .split(',')
      .map((p) => p.replace(/\b\d{6}\b/g, '').trim())
      .filter((p) => p.length > 0 && p.toLowerCase() !== 'india');

    if (!state && parts.length >= 2) {
      state = parts[parts.length - 1];
    }
    if (!city && parts.length >= 3) {
      city = parts[parts.length - 2];
    } else if (!city && parts.length >= 1) {
      city = parts[0];
    }
  }

  return {city, state};
}

export function isLikelyGooglePlaceId(id?: string): boolean {
  if (!id) return false;
  if (
    id.startsWith('dest:') ||
    id.startsWith('curated:') ||
    id.startsWith('custom-') ||
    id.startsWith('act-') ||
    id.startsWith('gps:') ||
    id.startsWith('area:')
  ) {
    return false;
  }
  // Google Place IDs typically start with ChIJ / E... and contain no whitespace or colons
  return !id.includes(' ') && !id.includes(':') && id.length >= 12;
}

function nowTimestamp(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function placeFromCuratedDestination(dest: Destination): PlaceInfoSubject {
  const originLabel = 'Curated Destination Catalog (Demo Data)';
  return {
    id: `dest:${dest.id}`,
    origin: 'curated_demo',
    originLabel,
    name: dest.name,
    category: dest.category,
    formattedAddress: `${dest.name}, ${dest.state}, ${dest.region} India`,
    city: dest.name,
    state: dest.state,
    region: `${dest.region} India`,
    lat: dest.coordinates.lat,
    lng: dest.coordinates.lng,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${dest.coordinates.lat},${dest.coordinates.lng}`,
    shortDescription: dest.tagline,
    editorialSummary: dest.description,
    photos: dest.imageUrl
      ? [{uri: dest.imageUrl, attribution: 'Aevyra Curated Editorial Media', sourceLabel: 'Editorial'}]
      : [],
    bestSeason: dest.bestSeason,
    sampleDailyEstimateInr: dest.sampleDailyEstimateInr,
    highlights: dest.highlights,
    curatedNearbySpots: dest.nearbyAttractions,
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: true,
  };
}

export function placeFromSearchedIndiaPlace(place: SearchedIndiaPlace): PlaceInfoSubject {
  const {city, state} = extractCityAndState(place.formattedAddress);
  if (place.source === 'osm') {
    const osmUrl = place.googleMapsUrl || (place.providerRef ? `https://www.openstreetmap.org/${place.providerRef}` : 'https://www.openstreetmap.org/');
    return {
      id: place.id,
      origin: 'osm',
      originLabel: 'OpenStreetMap contributors',
      name: place.name,
      category: place.category || place.primaryType || 'Location in India',
      formattedAddress: place.formattedAddress,
      city: place.city || city,
      state: place.state || state,
      region: place.district,
      lat: place.lat,
      lng: place.lng,
      googleMapsUrl: osmUrl,
      externalMapUrl: osmUrl,
      externalMapLabel: 'OpenStreetMap',
      shortDescription: 'Geographical result from OpenStreetMap. Ratings, hours, prices and reviews are not supplied by this search.',
      photos: [],
      freshnessTimestamp: nowTimestamp(),
      detailsHydrated: true,
    };
  }
  return {
    id: place.id,
    googlePlaceId: isLikelyGooglePlaceId(place.id) ? place.id : undefined,
    origin: 'google_places',
    originLabel: 'Verified Google Places',
    name: place.name,
    category: place.primaryType ?? 'India Destination',
    formattedAddress: place.formattedAddress,
    city,
    state,
    lat: place.lat,
    lng: place.lng,
    rating: place.rating,
    userRatingCount: place.userRatingCount,
    websiteUrl: place.websiteUrl,
    nationalPhoneNumber: place.nationalPhoneNumber,
    googleMapsUrl:
      place.googleMapsUrl ??
      `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
    shortDescription: place.editorialSummary,
    editorialSummary: place.editorialSummary,
    photos: (place.photos ?? []).map((p) => ({
      uri: p.uri,
      attribution: p.attribution,
      sourceLabel: 'Google Maps',
    })),
    businessStatus: place.businessStatus,
    openingHours: place.openingHours,
    entryFeeLabel: place.priceLevelLabel,
    reviews: place.reviews,
    liveOverview: place.liveOverview,
    liveTimings: place.liveTimings,
    liveEventsNow: place.liveEventsNow,
    liveSources: place.liveSources,
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: Boolean(place.detailsLoaded),
  };
}

export function placeFromNearbyAttraction(attraction: NearbyAttraction): PlaceInfoSubject {
  const {city, state} = extractCityAndState(attraction.formattedAddress);
  const isGoogle = attraction.source === 'google_places';
  const isOsm = attraction.source === 'osm';
  const mapUrl = attraction.externalMapUrl ?? attraction.googleMapsUrl;
  return {
    id: attraction.id,
    googlePlaceId: isGoogle && isLikelyGooglePlaceId(attraction.id) ? attraction.id : undefined,
    origin: isGoogle ? 'google_places' : isOsm ? 'osm' : 'curated_demo',
    originLabel: isGoogle ? 'Verified Google Places' : isOsm ? 'OpenStreetMap contributors' : 'Curated Demonstration Catalog',
    name: attraction.name,
    category: attraction.categoryLabel,
    formattedAddress: attraction.formattedAddress,
    city,
    state,
    lat: attraction.lat,
    lng: attraction.lng,
    rating: attraction.rating,
    userRatingCount: attraction.userRatingCount,
    websiteUrl: attraction.websiteUrl,
    nationalPhoneNumber: attraction.nationalPhoneNumber,
    googleMapsUrl: mapUrl,
    externalMapUrl: isOsm ? mapUrl : undefined,
    externalMapLabel: isOsm ? 'OpenStreetMap' : undefined,
    shortDescription: attraction.shortDescription,
    editorialSummary: attraction.shortDescription,
    photos: (attraction.photos ?? []).map((p) => ({
      uri: p.uri,
      attribution: p.attribution,
      sourceLabel: isGoogle ? 'Google Maps' : isOsm ? 'OpenStreetMap' : 'Editorial',
    })),
    openNow: attraction.openNow,
    businessStatus: attraction.businessStatus,
    openingHours: attraction.openingHours,
    entryFeeLabel: attraction.entryFeeLabel,
    recommendedVisitDuration: attraction.estimatedVisitDurationLabel,
    goodForChildren: attraction.goodForChildren,
    accessibilityDetails:
      attraction.wheelchairAccessible === true
        ? ['Wheelchair-accessible entrance reported by Google Maps']
        : undefined,
    reviews: attraction.reviews,
    liveOverview: attraction.liveOverview,
    liveTimings: attraction.liveTimings,
    liveEventsNow: attraction.liveEventsNow,
    liveSources: attraction.liveSources,
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: Boolean(attraction.detailsLoaded),
  };
}

export function placeFromSavedSnapshot(snapshot: SavedPlaceSnapshot): PlaceInfoSubject {
  const curatedMatch = SAMPLE_DESTINATIONS.find(
    (d) => d.id === snapshot.id || d.name.toLowerCase() === snapshot.name.toLowerCase(),
  );
  if (curatedMatch) {
    return placeFromCuratedDestination(curatedMatch);
  }
  const {city, state} = extractCityAndState(snapshot.location);
  const hasGoogleId = isLikelyGooglePlaceId(snapshot.id);
  return {
    id: snapshot.id,
    googlePlaceId: hasGoogleId ? snapshot.id : undefined,
    origin: hasGoogleId ? 'google_places' : 'saved_reference',
    originLabel: hasGoogleId
      ? 'Saved Reference · Refreshing Live Google Places'
      : 'Saved Reference',
    name: snapshot.name,
    category: snapshot.category ?? 'Saved Destination',
    formattedAddress: snapshot.location || 'India',
    city,
    state,
    lat: snapshot.lat,
    lng: snapshot.lng,
    googleMapsUrl:
      snapshot.googleMapsUrl ??
      (typeof snapshot.lat === 'number' && typeof snapshot.lng === 'number'
        ? `https://www.google.com/maps/search/?api=1&query=${snapshot.lat},${snapshot.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(snapshot.name + ', India')}`),
    photos: [],
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: false,
  };
}

export function placeFromItineraryActivity(activity: ItineraryActivity): PlaceInfoSubject {
  // An itinerary activity has its own stable identity. Prefer the optional place
  // reference when opening place details so repeated visits can share a place
  // without collapsing their activity records into the provider identity.
  const placeReferenceId = activity.placeId?.trim() || activity.id;
  const curatedByPlaceId = SAMPLE_DESTINATIONS.find((d) => placeReferenceId === `dest:${d.id}`);
  const curatedMatch = curatedByPlaceId ?? SAMPLE_DESTINATIONS.find(
    (d) =>
      activity.title.toLowerCase().includes(d.name.toLowerCase()) ||
      activity.location.toLowerCase().includes(d.name.toLowerCase()),
  );
  if (curatedByPlaceId) {
    return placeFromCuratedDestination(curatedByPlaceId);
  }

  const {city, state} = extractCityAndState(activity.location);
  const hasGoogleId = isLikelyGooglePlaceId(placeReferenceId);

  return {
    id: placeReferenceId,
    googlePlaceId: hasGoogleId ? placeReferenceId : undefined,
    origin: hasGoogleId ? 'google_places' : 'itinerary_stop',
    originLabel: hasGoogleId
      ? 'Itinerary Stop · Verified Google Places'
      : 'Itinerary Activity Stop',
    name: activity.title,
    category: activity.category,
    formattedAddress: activity.location,
    city: city ?? curatedMatch?.name,
    state: state ?? curatedMatch?.state,
    lat: activity.coordinates.lat,
    lng: activity.coordinates.lng,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${activity.coordinates.lat},${activity.coordinates.lng}${
      hasGoogleId ? `&query_place_id=${encodeURIComponent(placeReferenceId)}` : ''
    }`,
    shortDescription: activity.notes,
    editorialSummary: activity.notes,
    photos: curatedMatch?.imageUrl
      ? [{uri: curatedMatch.imageUrl, attribution: 'Aevyra Curated Media', sourceLabel: 'Editorial'}]
      : [],
    recommendedVisitDuration: `${activity.durationMinutes} min (planned slot)`,
    entryFeeLabel:
      activity.estimatedExpenseInr > 0
        ? `₹${activity.estimatedExpenseInr.toLocaleString('en-IN')} (planned stop budget)`
        : undefined,
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: false,
  };
}

export function placeFromNearbyBucketItem(item: PlaceNearbyBucketItem): PlaceInfoSubject {
  const {city, state} = extractCityAndState(item.address ?? 'India');
  const origin: PlaceDataOrigin =
    item.source === 'google_places' ? 'google_places' : 'curated_demo';
  return {
    id: item.id,
    googlePlaceId:
      item.source === 'google_places' && isLikelyGooglePlaceId(item.id) ? item.id : undefined,
    origin,
    originLabel:
      item.source === 'google_places'
        ? 'Verified Google Places'
        : 'Curated Demonstration Catalog',
    name: item.name,
    category: item.categoryLabel,
    formattedAddress: item.address ?? 'India',
    city,
    state,
    lat: item.lat,
    lng: item.lng,
    rating: item.rating,
    userRatingCount: item.userRatingCount,
    openNow: item.openNow,
    googleMapsUrl: item.googleMapsUrl,
    photos: [],
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: false,
  };
}

function mapRichPlaceFields(
  raw: RichPlaceLike,
  base: PlaceInfoSubject,
): PlaceInfoSubject {
  const latRaw = raw.location
    ? typeof raw.location.lat === 'function'
      ? raw.location.lat()
      : raw.location.lat
    : base.lat;
  const lngRaw = raw.location
    ? typeof raw.location.lng === 'function'
      ? raw.location.lng()
      : raw.location.lng
    : base.lng;

  const formattedAddress =
    typeof raw.formattedAddress === 'string' && raw.formattedAddress.trim()
      ? raw.formattedAddress.trim()
      : base.formattedAddress;
  const {city, state} = extractCityAndState(formattedAddress, raw.addressComponents);

  const photos: PlacePhotoItem[] = [];
  if (Array.isArray(raw.photos)) {
    for (const p of raw.photos.slice(0, 6)) {
      if (typeof p?.getURI === 'function') {
        try {
          const uri = sanitizeHttpUrl(p.getURI({maxWidth: 960}));
          if (uri) {
            photos.push({
              uri,
              attribution: p.authorAttributions?.[0]?.displayName?.trim() || undefined,
              sourceLabel: 'Google Maps',
            });
          }
        } catch {
          // skip unreadable photo
        }
      }
    }
  }

  const reviews: PlaceReviewItem[] = [];
  if (Array.isArray(raw.reviews)) {
    for (const rev of raw.reviews.slice(0, 5)) {
      const text = readLocalizedText(rev?.text);
      if (!text) continue;
      reviews.push({
        authorName: rev.authorAttribution?.displayName?.trim() || 'Google Maps Visitor',
        rating: typeof rev.rating === 'number' ? rev.rating : undefined,
        relativeTime: rev.relativePublishTimeDescription?.trim() || undefined,
        text,
      });
    }
  }

  const openingHours = (
    raw.currentOpeningHours?.weekdayDescriptions ??
    raw.regularOpeningHours?.weekdayDescriptions ??
    []
  ).filter((l): l is string => typeof l === 'string' && l.trim().length > 0);

  const specialHoursNotice: string[] = [];
  if (Array.isArray(raw.currentOpeningHours?.specialDays)) {
    for (const sd of raw.currentOpeningHours.specialDays) {
      if (sd?.date && typeof sd.date === 'object' && sd.date.year && sd.date.month && sd.date.day) {
        const dateStr = `${sd.date.year}-${String(sd.date.month).padStart(2, '0')}-${String(
          sd.date.day,
        ).padStart(2, '0')}`;
        specialHoursNotice.push(`Special schedule noted for ${dateStr}`);
      } else if (typeof sd?.date === 'string' && sd.date.trim()) {
        specialHoursNotice.push(`Special schedule noted for ${sd.date}`);
      }
    }
  }

  const accessibilityDetails: string[] = [];
  if (raw.accessibilityOptions?.wheelchairAccessibleEntrance === true) {
    accessibilityDetails.push('Wheelchair-accessible entrance');
  } else if (raw.accessibilityOptions?.wheelchairAccessibleEntrance === false) {
    accessibilityDetails.push('Entrance may not be wheelchair-accessible');
  }
  if (raw.accessibilityOptions?.wheelchairAccessibleParking === true) {
    accessibilityDetails.push('Wheelchair-accessible parking available');
  }
  if (raw.accessibilityOptions?.wheelchairAccessibleRestroom === true) {
    accessibilityDetails.push('Wheelchair-accessible restroom available');
  }
  if (raw.accessibilityOptions?.wheelchairAccessibleSeating === true) {
    accessibilityDetails.push('Wheelchair-accessible seating available');
  }

  const facilitiesDetails: string[] = [];
  if (raw.restroom === true) facilitiesDetails.push('Public restroom available');
  if (raw.parkingOptions?.freeParkingLot === true) facilitiesDetails.push('Free parking lot');
  if (raw.parkingOptions?.paidParkingLot === true) facilitiesDetails.push('Paid parking lot');
  if (raw.parkingOptions?.freeStreetParking === true) facilitiesDetails.push('Street parking');
  if (raw.parkingOptions?.valetParking === true) facilitiesDetails.push('Valet parking');
  if (raw.paymentOptions?.acceptsNfc === true) facilitiesDetails.push('Contactless / UPI / NFC');
  if (raw.paymentOptions?.acceptsCreditCards === true) facilitiesDetails.push('Credit cards accepted');
  if (raw.paymentOptions?.acceptsCashOnly === true) facilitiesDetails.push('Cash only');

  const statusMap: Record<string, string> = {
    OPERATIONAL: 'Operational',
    CLOSED_TEMPORARILY: 'Temporarily Closed',
    CLOSED_PERMANENTLY: 'Permanently Closed',
  };
  const businessStatus = raw.businessStatus
    ? (statusMap[raw.businessStatus.toUpperCase()] ?? base.businessStatus)
    : base.businessStatus;

  const priceLevelMap: Record<string, string> = {
    '0': 'Free Entry',
    FREE: 'Free Entry',
    PRICE_LEVEL_FREE: 'Free Entry',
    '1': 'Budget (₹)',
    PRICE_LEVEL_INEXPENSIVE: 'Budget (₹)',
    '2': 'Moderate (₹₹)',
    PRICE_LEVEL_MODERATE: 'Moderate (₹₹)',
    '3': 'Upscale (₹₹₹)',
    PRICE_LEVEL_EXPENSIVE: 'Upscale (₹₹₹)',
    '4': 'Premium (₹₹₹₹)',
    PRICE_LEVEL_VERY_EXPENSIVE: 'Premium (₹₹₹₹)',
  };
  const priceLabel =
    raw.priceLevel !== null && raw.priceLevel !== undefined
      ? priceLevelMap[String(raw.priceLevel).toUpperCase()]
      : undefined;

  return {
    ...base,
    googlePlaceId: raw.id || base.googlePlaceId,
    origin: 'google_places',
    originLabel: 'Verified Google Places',
    name: readLocalizedText(raw.displayName) ?? base.name,
    category:
      readLocalizedText(raw.primaryTypeDisplayName) ??
      (Array.isArray(raw.types) && raw.types[0]
        ? raw.types[0].replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : base.category),
    formattedAddress,
    city: city ?? base.city,
    state: state ?? base.state,
    lat: typeof latRaw === 'number' && Number.isFinite(latRaw) ? latRaw : base.lat,
    lng: typeof lngRaw === 'number' && Number.isFinite(lngRaw) ? lngRaw : base.lng,
    rating: typeof raw.rating === 'number' ? raw.rating : base.rating,
    userRatingCount:
      typeof raw.userRatingCount === 'number' ? raw.userRatingCount : base.userRatingCount,
    websiteUrl: sanitizeHttpUrl(raw.websiteURI) ?? base.websiteUrl,
    nationalPhoneNumber:
      typeof raw.nationalPhoneNumber === 'string' && raw.nationalPhoneNumber.trim()
        ? raw.nationalPhoneNumber.trim()
        : base.nationalPhoneNumber,
    googleMapsUrl: sanitizeHttpUrl(raw.googleMapsURI) ?? base.googleMapsUrl,
    editorialSummary: readLocalizedText(raw.editorialSummary) ?? base.editorialSummary,
    shortDescription:
      readLocalizedText(raw.editorialSummary) ?? base.shortDescription,
    photos: photos.length > 0 ? photos : base.photos,
    openNow:
      typeof raw.currentOpeningHours?.openNow === 'boolean'
        ? raw.currentOpeningHours.openNow
        : base.openNow,
    businessStatus,
    openingHours: openingHours.length > 0 ? openingHours : base.openingHours,
    specialHoursNotice:
      specialHoursNotice.length > 0 ? specialHoursNotice : base.specialHoursNotice,
    entryFeeLabel: priceLabel ?? base.entryFeeLabel,
    accessibilityDetails:
      accessibilityDetails.length > 0 ? accessibilityDetails : base.accessibilityDetails,
    facilitiesDetails:
      facilitiesDetails.length > 0 ? facilitiesDetails : base.facilitiesDetails,
    goodForChildren:
      typeof raw.goodForChildren === 'boolean' ? raw.goodForChildren : base.goodForChildren,
    reviews: reviews.length > 0 ? reviews : base.reviews,
    freshnessTimestamp: nowTimestamp(),
    detailsHydrated: true,
  };
}

export async function hydratePlaceDetailsFromGoogleSdk(
  subject: PlaceInfoSubject,
  placesLib?: ExtendedPlacesLib | null,
): Promise<PlaceInfoSubject> {
  if (hydratedPlaceCache[subject.id]) {
    return hydratedPlaceCache[subject.id];
  }
  if (!placesLib || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return subject;
  }
  if (hydratedPlaceLatchedError[subject.id]) {
    return subject;
  }
  if (subject.origin !== 'google_places') {
    return subject;
  }

  // Do not run unnecessary Places lookups for local demo catalog entries unless googlePlaceId exists
  const targetPlaceId =
    subject.googlePlaceId ?? (isLikelyGooglePlaceId(subject.id) ? subject.id : undefined);
  if (!targetPlaceId) {
    return subject;
  }

  try {
    let rawPlace: RichPlaceLike | undefined;

    if (targetPlaceId && typeof placesLib.Place === 'function') {
      const PlaceCtor = placesLib.Place as unknown as new (opts: {
        id: string;
        requestedLanguage?: string;
        requestedRegion?: string;
      }) => RichPlaceLike;
      const instance = new PlaceCtor({
        id: targetPlaceId,
        requestedLanguage: 'en',
        requestedRegion: 'IN',
      });
      if (typeof instance.fetchFields === 'function') {
        try {
          await instance.fetchFields({fields: FULL_PANEL_FIELDS});
        } catch (err) {
          if (isQuotaLikeError(err)) throw err;
          await instance.fetchFields({fields: SAFE_PANEL_FIELDS});
        }
        rawPlace = instance;
      }
    } else if (typeof placesLib.Place?.searchByText === 'function') {
      const searchQuery =
        subject.formattedAddress && subject.formattedAddress !== 'India'
          ? `${subject.name}, ${subject.formattedAddress}`
          : `${subject.name}, India`;
      try {
        const res = await placesLib.Place.searchByText({
          textQuery: searchQuery,
          fields: FULL_PANEL_FIELDS,
          region: 'IN',
          language: 'en',
          maxResultCount: 1,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        });
        rawPlace = res.places?.[0] as RichPlaceLike | undefined;
      } catch (err) {
        if (isQuotaLikeError(err)) throw err;
        const res = await placesLib.Place.searchByText({
          textQuery: searchQuery,
          fields: SAFE_PANEL_FIELDS,
          region: 'IN',
          language: 'en',
          maxResultCount: 1,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        });
        rawPlace = res.places?.[0] as RichPlaceLike | undefined;
      }
    }

    if (!rawPlace) {
      hydratedPlaceLatchedError[subject.id] = true;
      return subject;
    }

    let openNowFromMethod: boolean | undefined;
    if (
      typeof rawPlace.currentOpeningHours?.openNow !== 'boolean' &&
      typeof rawPlace.isOpen === 'function'
    ) {
      try {
        const res = await rawPlace.isOpen();
        if (typeof res === 'boolean') openNowFromMethod = res;
      } catch {
        // leave undefined if unsupported
      }
    }

    const mapped = mapRichPlaceFields(rawPlace, subject);
    if (typeof openNowFromMethod === 'boolean' && typeof mapped.openNow !== 'boolean') {
      mapped.openNow = openNowFromMethod;
    }

    hydratedPlaceCache[subject.id] = mapped;
    return mapped;
  } catch (err) {
    if (isQuotaLikeError(err)) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    hydratedPlaceLatchedError[subject.id] = true;
    return subject;
  }
}

export async function resolveOriginCoordinates(
  startingLocationName: string,
  placesLib?: ExtendedPlacesLib | null,
): Promise<{lat: number; lng: number; label: string} | null> {
  const cleaned = startingLocationName.trim();
  if (!cleaned) return null;
  const key = cleaned.toLowerCase();

  if (INDIAN_CITY_COORDS[key]) {
    return INDIAN_CITY_COORDS[key];
  }
  const destMatch = SAMPLE_DESTINATIONS.find(
    (d) => d.name.toLowerCase() === key || `${d.name}, ${d.state}`.toLowerCase() === key,
  );
  if (destMatch) {
    return {
      lat: destMatch.coordinates.lat,
      lng: destMatch.coordinates.lng,
      label: `${destMatch.name}, ${destMatch.state}`,
    };
  }
  if (originCoordsCache[key]) {
    return originCoordsCache[key];
  }
  if (originCoordsLatchedError[key]) {
    return null;
  }
  if (!placesLib || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return null;
  }

  try {
    const res = await placesLib.Place.searchByText({
      textQuery: `${cleaned}, India`,
      fields: ['id', 'displayName', 'formattedAddress', 'location'],
      region: 'IN',
      language: 'en',
      maxResultCount: 1,
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });
    const first = res.places?.[0];
    if (!first?.location) {
      originCoordsLatchedError[key] = true;
      return null;
    }
    const lat = typeof first.location.lat === 'function' ? first.location.lat() : first.location.lat;
    const lng = typeof first.location.lng === 'function' ? first.location.lng() : first.location.lng;
    if (typeof lat !== 'number' || typeof lng !== 'number') {
      originCoordsLatchedError[key] = true;
      return null;
    }
    const resolved = {
      lat,
      lng,
      label: readLocalizedText(first.displayName) ?? cleaned,
    };
    originCoordsCache[key] = resolved;
    return resolved;
  } catch (err) {
    if (isQuotaLikeError(err)) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    originCoordsLatchedError[key] = true;
    return null;
  }
}

function formatDurationMillis(durationMillis?: number, durationStr?: string): string {
  if (typeof durationMillis === 'number' && Number.isFinite(durationMillis) && durationMillis > 0) {
    const totalMinutes = Math.max(1, Math.round(durationMillis / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours === 0) return `${mins} mins`;
    if (mins === 0) return `${hours} hr${hours === 1 ? '' : 's'}`;
    return `${hours} hr${hours === 1 ? '' : 's'} ${mins} mins`;
  }
  if (typeof durationStr === 'string' && durationStr.endsWith('s')) {
    const secs = parseInt(durationStr.slice(0, -1), 10);
    if (Number.isFinite(secs) && secs > 0) {
      return formatDurationMillis(secs * 1000);
    }
  }
  return 'Unavailable';
}

export async function computeTravelInfoFromStart(params: {
  subject: PlaceInfoSubject;
  startingLocationName: string;
  routesLib?: RoutesLibLike | null;
  placesLib?: ExtendedPlacesLib | null;
  aiEditorial?: PlaceAiEditorialContent | null;
}): Promise<PlaceTravelSummaryState> {
  const {subject, startingLocationName, routesLib, placesLib, aiEditorial} = params;
  const originName = startingLocationName.trim() || 'Hyderabad';
  const originCoords = await resolveOriginCoordinates(originName, placesLib);

  const hasDestCoords =
    typeof subject.lat === 'number' &&
    typeof subject.lng === 'number' &&
    Number.isFinite(subject.lat) &&
    Number.isFinite(subject.lng);

  const straightLineDistanceKm =
    originCoords && hasDestCoords
      ? calculateDistanceKm(originCoords.lat, originCoords.lng, subject.lat!, subject.lng!)
      : undefined;

  const curatedOptions =
    aiEditorial?.supportedTransportOptions && aiEditorial.supportedTransportOptions.length > 0
      ? aiEditorial.supportedTransportOptions
      : ['Personal Car / Taxi (verified driving route via Google Maps when available)'];

  const baseExpense =
    subject.sampleDailyEstimateInr ??
    aiEditorial?.entryFeeGuidance ??
    undefined;
  const transportExpenseSource: PlaceTravelSummaryState['transportExpenseSource'] =
    subject.sampleDailyEstimateInr
      ? 'curated_demo'
      : aiEditorial?.entryFeeGuidance
        ? 'editorial_guidance'
        : 'unavailable';

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    return {
      startingLocationName: originCoords?.label ?? originName,
      startingCoords: originCoords ? {lat: originCoords.lat, lng: originCoords.lng} : undefined,
      straightLineDistanceKm,
      verifiedRoute: null,
      routeStatus: 'offline',
      routeStatusMessage: 'Offline — verified road distance requires an internet connection.',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  if (!originCoords || !hasDestCoords) {
    return {
      startingLocationName: originName,
      startingCoords: undefined,
      straightLineDistanceKm: undefined,
      verifiedRoute: null,
      routeStatus: 'unavailable',
      routeStatusMessage:
        'Unavailable — could not resolve coordinates for both starting location and destination.',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  // Same-point check (< 150 m)
  if (typeof straightLineDistanceKm === 'number' && straightLineDistanceKm < 0.15) {
    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm: 0,
      verifiedRoute: {
        distanceKm: 0,
        durationText: '0 mins (Starting location)',
        travelMode: 'DRIVING',
        fetchedAt: nowTimestamp(),
      },
      routeStatus: 'verified',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  const routeKey = `${originCoords.lat.toFixed(3)},${originCoords.lng.toFixed(3)}->${subject.lat!.toFixed(3)},${subject.lng!.toFixed(3)}`;

  if (routeCache[routeKey]) {
    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm,
      verifiedRoute: routeCache[routeKey],
      routeStatus: 'verified',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  if (routeLatchedError[routeKey]) {
    const errInfo = routeLatchedError[routeKey];
    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm,
      verifiedRoute: null,
      routeStatus: errInfo.status,
      routeStatusMessage: errInfo.message,
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  if (!routesLib || typeof routesLib.Route?.computeRoutes !== 'function') {
    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm,
      verifiedRoute: null,
      routeStatus: 'unavailable',
      routeStatusMessage:
        'Google Routes API library is unavailable right now. Straight-line estimate shown separately.',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }

  let pending = routeInFlight[routeKey];
  if (!pending) {
    pending = routesLib.Route.computeRoutes({
      origin: {lat: originCoords.lat, lng: originCoords.lng},
      destination: {lat: subject.lat!, lng: subject.lng!},
      travelMode: 'DRIVING',
      fields: ['distanceMeters', 'durationMillis'],
    }).then(({routes}) => {
      const first = routes?.[0];
      if (!first || typeof first.distanceMeters !== 'number') {
        return null;
      }
      const computed: PlaceTravelRouteResult = {
        distanceKm: +(first.distanceMeters / 1000).toFixed(1),
        durationText: formatDurationMillis(first.durationMillis, first.duration),
        travelMode: 'DRIVING',
        fetchedAt: nowTimestamp(),
      };
      routeCache[routeKey] = computed;
      return computed;
    });
    routeInFlight[routeKey] = pending;
  }

  try {
    const result = await pending;
    delete routeInFlight[routeKey];
    if (!result) {
      routeLatchedError[routeKey] = {
        status: 'unavailable',
        message: 'No driving road route found between these coordinates.',
      };
      return {
        startingLocationName: originCoords.label,
        startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
        straightLineDistanceKm,
        verifiedRoute: null,
        routeStatus: 'unavailable',
        routeStatusMessage: 'No driving road route found between these coordinates.',
        supportedTransportOptions: curatedOptions,
        estimatedTravelExpensesInr: baseExpense,
        transportExpenseSource,
      };
    }

    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm,
      verifiedRoute: result,
      routeStatus: 'verified',
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  } catch (err) {
    delete routeInFlight[routeKey];
    const quota = isQuotaLikeError(err);
    if (quota) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    const status = quota ? 'quota_exceeded' : 'unavailable';
    const message = quota
      ? 'Google Routes API quota reached. Road distance unavailable right now.'
      : 'Unable to verify driving route via Google Routes API.';
    routeLatchedError[routeKey] = {status, message};
    return {
      startingLocationName: originCoords.label,
      startingCoords: {lat: originCoords.lat, lng: originCoords.lng},
      straightLineDistanceKm,
      verifiedRoute: null,
      routeStatus: status,
      routeStatusMessage: message,
      supportedTransportOptions: curatedOptions,
      estimatedTravelExpensesInr: baseExpense,
      transportExpenseSource,
    };
  }
}

function mapRawToBucketItem(
  raw: PlaceLikeMinimal,
  anchorLat: number,
  anchorLng: number,
  fallbackLabel: string,
): PlaceNearbyBucketItem | null {
  if (!raw.location) return null;
  const lat = typeof raw.location.lat === 'function' ? raw.location.lat() : raw.location.lat;
  const lng = typeof raw.location.lng === 'function' ? raw.location.lng() : raw.location.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const name = readLocalizedText(raw.displayName);
  if (!name) return null;
  const id = raw.id || `${name}-${lat.toFixed(4)}-${lng.toFixed(4)}`;

  return {
    id,
    name,
    categoryLabel: readLocalizedText(raw.primaryTypeDisplayName) ?? fallbackLabel,
    address:
      typeof raw.formattedAddress === 'string' && raw.formattedAddress.trim()
        ? raw.formattedAddress.trim()
        : undefined,
    distanceKm: calculateDistanceKm(anchorLat, anchorLng, lat, lng),
    rating: typeof raw.rating === 'number' ? raw.rating : undefined,
    userRatingCount:
      typeof raw.userRatingCount === 'number' ? raw.userRatingCount : undefined,
    openNow:
      typeof raw.currentOpeningHours?.openNow === 'boolean'
        ? raw.currentOpeningHours.openNow
        : undefined,
    lat,
    lng,
    googleMapsUrl:
      sanitizeHttpUrl(raw.googleMapsURI) ??
      `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${encodeURIComponent(id)}`,
    source: 'google_places',
  };
}

export async function fetchPlaceNearbyBuckets(
  subject: PlaceInfoSubject,
  placesLib?: ExtendedPlacesLib | null,
): Promise<PlaceNearbyBucketsState> {
  const lat = subject.lat;
  const lng = subject.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return {
      status: 'unavailable',
      error: 'Coordinates unavailable for nearby lookup.',
      attractions: [],
      restaurants: [],
      hotels: [],
      transit: [],
    };
  }

  const cacheKey = `${lat.toFixed(3)}|${lng.toFixed(3)}`;
  if (nearbyBucketsCache[cacheKey]) {
    return nearbyBucketsCache[cacheKey];
  }

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline || !placesLib || typeof placesLib.Place?.searchNearby !== 'function') {
    const curatedFallback = getCuratedNearbyFallback(lat, lng)
      .slice(0, 4)
      .map<PlaceNearbyBucketItem>((item) => ({
        id: item.id,
        name: item.name,
        categoryLabel: item.categoryLabel,
        address: item.formattedAddress,
        distanceKm: item.distanceKm,
        lat: item.lat,
        lng: item.lng,
        googleMapsUrl: item.googleMapsUrl,
        source: 'curated_demo',
      }));

    return {
      status: isOffline ? 'offline' : 'unavailable',
      error: isOffline
        ? 'Offline — live nearby restaurants, hotels, and transit stations are unavailable.'
        : 'Google Places service unavailable — live nearby restaurants, hotels, and transit stations cannot be queried right now.',
      attractions: curatedFallback,
      restaurants: [],
      hotels: [],
      transit: [],
    };
  }

  const fields = [
    'id',
    'displayName',
    'formattedAddress',
    'location',
    'primaryTypeDisplayName',
    'rating',
    'userRatingCount',
    'currentOpeningHours',
    'googleMapsURI',
  ];

  const queryBucket = async (
    types: string[],
    radiusMeters: number,
    fallbackLabel: string,
  ): Promise<PlaceNearbyBucketItem[]> => {
    const res = await placesLib.Place.searchNearby!({
      locationRestriction: {
        center: {lat, lng},
        radius: radiusMeters,
      },
      includedPrimaryTypes: types,
      maxResultCount: 5,
      rankPreference: 'POPULARITY',
      language: 'en',
      region: 'IN',
      fields,
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });
    const out: PlaceNearbyBucketItem[] = [];
    for (const p of res.places ?? []) {
      const mapped = mapRawToBucketItem(p, lat, lng, fallbackLabel);
      if (mapped && mapped.id !== subject.id && mapped.name !== subject.name) {
        out.push(mapped);
      }
    }
    return out.slice(0, 5);
  };

  try {
    const [attractionsRes, restaurantsRes, hotelsRes, transitRes] = await Promise.allSettled([
      queryBucket(
        ['tourist_attraction', 'historical_place', 'museum', 'park'],
        15000,
        'Attraction',
      ),
      queryBucket(['restaurant', 'cafe'], 8000, 'Restaurant'),
      queryBucket(['lodging', 'hotel', 'resort_hotel'], 12000, 'Hotel & Stay'),
      queryBucket(
        ['train_station', 'transit_station', 'bus_station', 'subway_station', 'airport'],
        25000,
        'Transit Station',
      ),
    ]);

    const rejectedReasons = [attractionsRes, restaurantsRes, hotelsRes, transitRes]
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => r.reason);

    if (rejectedReasons.some((r) => isQuotaLikeError(r))) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      const quotaResult: PlaceNearbyBucketsState = {
        status: 'quota_exceeded',
        error: 'Google Places quota reached. Live nearby buckets paused cleanly.',
        attractions: [],
        restaurants: [],
        hotels: [],
        transit: [],
      };
      nearbyBucketsCache[cacheKey] = quotaResult;
      return quotaResult;
    }

    const result: PlaceNearbyBucketsState = {
      status: 'loaded',
      attractions: attractionsRes.status === 'fulfilled' ? attractionsRes.value : [],
      restaurants: restaurantsRes.status === 'fulfilled' ? restaurantsRes.value : [],
      hotels: hotelsRes.status === 'fulfilled' ? hotelsRes.value : [],
      transit: transitRes.status === 'fulfilled' ? transitRes.value : [],
      fetchedAt: nowTimestamp(),
    };
    nearbyBucketsCache[cacheKey] = result;
    return result;
  } catch (err) {
    const quota = isQuotaLikeError(err);
    if (quota) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    const errResult: PlaceNearbyBucketsState = {
      status: quota ? 'quota_exceeded' : 'unavailable',
      error: quota
        ? 'Google Places quota reached.'
        : 'Unable to load nearby places right now.',
      attractions: [],
      restaurants: [],
      hotels: [],
      transit: [],
    };
    nearbyBucketsCache[cacheKey] = errResult;
    return errResult;
  }
}

export async function fetchPlaceIntelligence(
  subject: PlaceInfoSubject,
): Promise<PlaceIntelligenceState> {
  const cacheKey = `${subject.id}|${subject.name.toLowerCase()}`;
  if (intelligenceCache[cacheKey]) {
    return intelligenceCache[cacheKey];
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      loading: false,
      aiStatus: 'unavailable',
      aiError: 'Offline — cultural & editorial intelligence requires an internet connection.',
      wikipedia: null,
      aiEditorial: null,
    };
  }
  const existingInFlight = intelligenceInFlight[cacheKey];
  if (existingInFlight) {
    return existingInFlight;
  }

  const pending = (async (): Promise<PlaceIntelligenceState> => {
    try {
      const res = await fetch(apiUrl('/api/place-intelligence'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          placeName: subject.name,
          address: subject.formattedAddress,
          category: subject.category,
          state: subject.state,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        aiStatus?: PlaceIntelligenceState['aiStatus'];
        aiError?: string | null;
        wikipedia?: PlaceIntelligenceState['wikipedia'];
        aiEditorial?: PlaceAiEditorialContent | null;
      };

      const state: PlaceIntelligenceState = {
        loading: false,
        aiStatus: payload.aiStatus ?? (res.ok ? 'available' : 'error'),
        aiError: payload.aiError ?? undefined,
        fetchedAt: nowTimestamp(),
        wikipedia: payload.wikipedia ?? null,
        aiEditorial: payload.aiEditorial ?? null,
      };
      intelligenceCache[cacheKey] = state;
      return state;
    } catch {
      const errState: PlaceIntelligenceState = {
        loading: false,
        aiStatus: 'error',
        aiError: 'Unable to load destination intelligence right now.',
        wikipedia: null,
        aiEditorial: null,
      };
      intelligenceCache[cacheKey] = errState;
      return errState;
    } finally {
      delete intelligenceInFlight[cacheKey];
    }
  })();

  intelligenceInFlight[cacheKey] = pending;
  return pending;
}

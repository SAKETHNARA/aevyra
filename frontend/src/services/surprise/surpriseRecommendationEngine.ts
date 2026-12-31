import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {calculateDistanceKm, getCuratedNearbyFallback} from '../maps/nearbyAttractions';
import {
  addDaysToIso,
  computeDepartureTime,
  diffDaysInclusive,
} from '../itinerary/schedulingAssistant';
import type {
  Destination,
  ISurpriseRecommendationProvider,
  ItineraryActivity,
  ItineraryDay,
  SurpriseConstraintFailure,
  SurprisePreferences,
  SurpriseRecommendationItem,
  SurpriseRecommendationResult,
  SurpriseTravelMood,
  SurpriseTravelPace,
  SurpriseTravellerType,
  TransportMode,
  TripItinerary,
} from '../../types';

/**
 * Reference coordinates for common Indian starting hubs.
 * Used ONLY for transparent straight-line feasibility estimates — never labeled as road distance.
 */
export const INDIAN_START_CITY_COORDS: Record<string, {lat: number; lng: number; label: string}> = {
  hyderabad: {lat: 17.385, lng: 78.4867, label: 'Hyderabad'},
  bengaluru: {lat: 12.9716, lng: 77.5946, label: 'Bengaluru'},
  bangalore: {lat: 12.9716, lng: 77.5946, label: 'Bengaluru'},
  mumbai: {lat: 19.076, lng: 72.8777, label: 'Mumbai'},
  delhi: {lat: 28.6139, lng: 77.209, label: 'New Delhi'},
  'new delhi': {lat: 28.6139, lng: 77.209, label: 'New Delhi'},
  chennai: {lat: 13.0827, lng: 80.2707, label: 'Chennai'},
  kolkata: {lat: 22.5726, lng: 88.3639, label: 'Kolkata'},
  pune: {lat: 18.5204, lng: 73.8567, label: 'Pune'},
  ahmedabad: {lat: 23.0225, lng: 72.5714, label: 'Ahmedabad'},
  jaipur: {lat: 26.9124, lng: 75.7873, label: 'Jaipur'},
  kochi: {lat: 9.9312, lng: 76.2673, label: 'Kochi'},
  chandigarh: {lat: 30.7333, lng: 76.7794, label: 'Chandigarh'},
  goa: {lat: 15.2993, lng: 74.124, label: 'Goa'},
  visakhapatnam: {lat: 17.6868, lng: 83.2185, label: 'Visakhapatnam'},
  vijayawada: {lat: 16.5062, lng: 80.648, label: 'Vijayawada'},
  lucknow: {lat: 26.8467, lng: 80.9462, label: 'Lucknow'},
  indore: {lat: 22.7196, lng: 75.8577, label: 'Indore'},
  nagpur: {lat: 21.1458, lng: 79.0882, label: 'Nagpur'},
  coimbatore: {lat: 11.0168, lng: 76.9558, label: 'Coimbatore'},
  mysuru: {lat: 12.2958, lng: 76.6394, label: 'Mysuru'},
  dehradun: {lat: 30.3165, lng: 78.0322, label: 'Dehradun'},
  srinagar: {lat: 34.0837, lng: 74.7973, label: 'Srinagar'},
  guwahati: {lat: 26.1445, lng: 91.7362, label: 'Guwahati'},
};

interface DestinationProfileMeta {
  minDays: number;
  idealDaysMin: number;
  idealDaysMax: number;
  dailyLowInr: number;
  dailyHighInr: number;
  idealMonths: number[]; // 1..12
  moods: SurpriseTravelMood[];
  travellerTypes: SurpriseTravellerType[];
  transports: TransportMode[];
  interests: string[];
  paces: SurpriseTravelPace[];
  suggestedExperience: string;
  limitations: string[];
}

const DESTINATION_PROFILES: Record<string, DestinationProfileMeta> = {
  manali: {
    minDays: 3,
    idealDaysMin: 4,
    idealDaysMax: 6,
    dailyLowInr: 3800,
    dailyHighInr: 6500,
    idealMonths: [3, 4, 5, 6, 10, 11, 12],
    moods: ['Adventurous', 'Nature', 'Peaceful', 'Photography', 'Road trip', 'Romantic'],
    travellerTypes: ['Solo', 'Couple', 'Friends', 'Family', 'Group'],
    transports: ['Car', 'Bike', 'Bus', 'Flight'],
    interests: ['Mountains & Passes', 'Slow Walks', 'Local Culinary', 'Photography'],
    paces: ['Relaxed', 'Balanced', 'Fast-paced'],
    suggestedExperience:
      'Spend unhurried mornings along Old Manali cedar alleys before crossing toward Solang ridge and Naggar heritage stone lanes.',
    limitations: [
      'High-altitude passes and Atal Tunnel approaches can face snow or landslide delays during winter and peak monsoon.',
      'Direct rail connectivity is unavailable; nearest broad-gauge railhead is Chandigarh or Joginder Nagar.',
    ],
  },
  ladakh: {
    minDays: 4,
    idealDaysMin: 5,
    idealDaysMax: 8,
    dailyLowInr: 4500,
    dailyHighInr: 8200,
    idealMonths: [5, 6, 7, 8, 9],
    moods: ['Adventurous', 'Photography', 'Road trip', 'Spiritual', 'Nature'],
    travellerTypes: ['Solo', 'Friends', 'Couple', 'Group'],
    transports: ['Flight', 'Bike', 'Car'],
    interests: ['Mountains & Passes', 'Heritage & Architecture', 'Lakes & Coastline', 'Photography'],
    paces: ['Balanced', 'Fast-paced'],
    suggestedExperience:
      'Acclimatize gently in Leh with monastery sunrise chants before traversing high passes to Nubra dunes and Pangong Tso.',
    limitations: [
      'Requires at least 24–48 hours of altitude acclimatization in Leh (3,500 m+) and Inner Line Permits for Pangong/Nubra.',
      'Road access via Manali/Srinagar closes in winter months; flight connections depend on mountain weather.',
    ],
  },
  jaipur: {
    minDays: 2,
    idealDaysMin: 2,
    idealDaysMax: 4,
    dailyLowInr: 3200,
    dailyHighInr: 6800,
    idealMonths: [10, 11, 12, 1, 2, 3],
    moods: ['Cultural', 'Photography', 'Luxury', 'Romantic', 'Budget-friendly'],
    travellerTypes: ['Solo', 'Couple', 'Friends', 'Family', 'Group'],
    transports: ['Train', 'Flight', 'Car', 'Bus'],
    interests: ['Heritage & Architecture', 'Local Culinary', 'Slow Walks', 'Photography'],
    paces: ['Balanced', 'Fast-paced', 'Relaxed'],
    suggestedExperience:
      'Pair early-morning Amber Fort ramparts and stepwells with artisan block-printing walks and golden-hour views from Nahargarh.',
    limitations: [
      'Peak summer (April–June) daytime heat makes midday fort climbs tiring.',
      'Old City bazaar lanes are congested during festival evenings; walking or auto transfers work best.',
    ],
  },
  munnar: {
    minDays: 2,
    idealDaysMin: 3,
    idealDaysMax: 5,
    dailyLowInr: 3000,
    dailyHighInr: 5800,
    idealMonths: [9, 10, 11, 12, 1, 2, 3, 4, 5],
    moods: ['Peaceful', 'Nature', 'Romantic', 'Photography', 'Budget-friendly'],
    travellerTypes: ['Couple', 'Family', 'Solo', 'Friends'],
    transports: ['Car', 'Bus', 'Train', 'Flight'],
    interests: ['Tea & Coffee Estates', 'Mountains & Passes', 'Slow Walks', 'Photography'],
    paces: ['Relaxed', 'Balanced'],
    suggestedExperience:
      'Watch sunrise above Kolukkumalai tea terraces, walk mist-lined shola ridges, and unwind with cardamom-spiced regional meals.',
    limitations: [
      'Winding ghat roads take longer than straight-line distance suggests; night driving is discouraged in mist.',
      'Eravikulam National Park closes seasonally during Nilgiri Tahr calving (typically Feb–Mar).',
    ],
  },
  goa: {
    minDays: 2,
    idealDaysMin: 3,
    idealDaysMax: 5,
    dailyLowInr: 3600,
    dailyHighInr: 7400,
    idealMonths: [11, 12, 1, 2],
    moods: ['Peaceful', 'Romantic', 'Luxury', 'Road trip', 'Cultural', 'Photography'],
    travellerTypes: ['Couple', 'Friends', 'Solo', 'Family', 'Group'],
    transports: ['Flight', 'Train', 'Car', 'Bike', 'Bus'],
    interests: ['Lakes & Coastline', 'Local Culinary', 'Heritage & Architecture', 'Slow Walks'],
    paces: ['Relaxed', 'Balanced'],
    suggestedExperience:
      'Balance quiet South Goa coves and Fontainhas Latin Quarter heritage walks with spice-plantation lunches in the Western Ghats foothills.',
    limitations: [
      'Peak December–January coastal stay prices rise sharply above demonstration averages.',
      'Monsoon months (Jun–Sep) restrict sea swimming and close most beach shacks.',
    ],
  },
  kashmir: {
    minDays: 3,
    idealDaysMin: 4,
    idealDaysMax: 7,
    dailyLowInr: 4200,
    dailyHighInr: 7800,
    idealMonths: [4, 5, 6, 7, 8, 9, 10, 12, 1, 2],
    moods: ['Romantic', 'Nature', 'Peaceful', 'Photography', 'Luxury', 'Adventurous'],
    travellerTypes: ['Couple', 'Family', 'Friends', 'Group'],
    transports: ['Flight', 'Car'],
    interests: ['Mountains & Passes', 'Lakes & Coastline', 'Local Culinary', 'Slow Walks'],
    paces: ['Relaxed', 'Balanced'],
    suggestedExperience:
      'Begin with calm dawn shikara glides across Dal Lake before heading up into pine meadows in Pahalgam and alpine ridges in Gulmarg.',
    limitations: [
      'Gulmarg Gondola tickets and high-season houseboats require advance booking.',
      'Winter highway closures between Jammu and Srinagar can delay overland travel.',
    ],
  },
  hyderabad: {
    minDays: 2,
    idealDaysMin: 2,
    idealDaysMax: 3,
    dailyLowInr: 2600,
    dailyHighInr: 5400,
    idealMonths: [10, 11, 12, 1, 2],
    moods: ['Cultural', 'Budget-friendly', 'Photography', 'Luxury'],
    travellerTypes: ['Solo', 'Friends', 'Family', 'Couple', 'Group'],
    transports: ['Train', 'Flight', 'Car', 'Bus'],
    interests: ['Heritage & Architecture', 'Local Culinary', 'Slow Walks', 'Lakes & Coastline'],
    paces: ['Balanced', 'Fast-paced'],
    suggestedExperience:
      'Explore Qutb Shahi stonework and Golconda Fort acoustics at golden hour, followed by Charminar twilight bazaars and Irani chai.',
    limitations: [
      'Summers (April–May) can be hot for afternoon outdoor monuments.',
      'Peak-hour city traffic between Old City and western tech districts can stretch transit times.',
    ],
  },
  coorg: {
    minDays: 2,
    idealDaysMin: 2,
    idealDaysMax: 4,
    dailyLowInr: 3200,
    dailyHighInr: 5900,
    idealMonths: [10, 11, 12, 1, 2, 3],
    moods: ['Peaceful', 'Nature', 'Romantic', 'Road trip', 'Photography'],
    travellerTypes: ['Couple', 'Family', 'Friends', 'Solo'],
    transports: ['Car', 'Bike', 'Bus'],
    interests: ['Tea & Coffee Estates', 'Mountains & Passes', 'Slow Walks', 'Local Culinary'],
    paces: ['Relaxed', 'Balanced'],
    suggestedExperience:
      'Stay amidst shade-grown Arabica coffee plantations, trek misty ridge viewpoints, and sample traditional Kodava estate cuisine.',
    limitations: [
      'No direct rail or airport inside Kodagu; onward road transfer from Mysuru, Mangaluru, or Bengaluru is required.',
      'Heavy monsoon rains (Jul–Aug) can make forest trails slippery.',
    ],
  },
  rishikesh: {
    minDays: 2,
    idealDaysMin: 2,
    idealDaysMax: 4,
    dailyLowInr: 2400,
    dailyHighInr: 4800,
    idealMonths: [9, 10, 11, 2, 3, 4, 5],
    moods: ['Spiritual', 'Adventurous', 'Peaceful', 'Budget-friendly', 'Nature'],
    travellerTypes: ['Solo', 'Friends', 'Couple', 'Family'],
    transports: ['Train', 'Bus', 'Car', 'Bike', 'Flight'],
    interests: ['Mountains & Passes', 'Slow Walks', 'Local Culinary', 'Photography'],
    paces: ['Relaxed', 'Balanced', 'Fast-paced'],
    suggestedExperience:
      'Pair sunrise Ganga riverfront walks and quiet Shivalik forest trails with riverside ghat dusk prayers or guided white-water rafting.',
    limitations: [
      'White-water rafting is suspended during monsoon months (typically July–mid September).',
      'Weekend traffic near Laxman Jhula / Tapovan bridges can be slow; foot bridges and early starts help.',
    ],
  },
};

export function resolveStartingCityCoords(
  locationName?: string | null,
): {lat: number; lng: number; label: string} | null {
  const key = typeof locationName === 'string' ? locationName.trim().toLowerCase() : '';
  if (!key) return null;
  if (Object.hasOwn(INDIAN_START_CITY_COORDS, key)) return INDIAN_START_CITY_COORDS[key];
  for (const [k, v] of Object.entries(INDIAN_START_CITY_COORDS)) {
    if (key.includes(k) || (key.length >= 3 && k.startsWith(key))) return v;
  }
  const catalogMatch = SAMPLE_DESTINATIONS.find(
    (d) =>
      d.name.toLowerCase() === key ||
      key.includes(d.name.toLowerCase()) ||
      (key.length >= 3 && d.name.toLowerCase().startsWith(key)),
  );
  if (catalogMatch) {
    return {
      lat: catalogMatch.coordinates.lat,
      lng: catalogMatch.coordinates.lng,
      label: catalogMatch.name,
    };
  }
  return null;
}

export function getEffectiveTripDays(prefs: SurprisePreferences): number {
  if (prefs.dateMode === 'dates' && prefs.startDate && prefs.endDate) {
    const span = diffDaysInclusive(prefs.startDate, prefs.endDate);
    if (span >= 1) return Math.min(30, span);
  }
  return Math.max(1, Math.min(30, Math.round(prefs.numDays || 3)));
}

function getSelectedTravelMonth(prefs: SurprisePreferences): number | null {
  if (prefs.dateMode === 'dates' && /^\d{4}-\d{2}-\d{2}$/.test(prefs.startDate)) {
    const month = Number(prefs.startDate.slice(5, 7));
    if (month >= 1 && month <= 12) return month;
  }
  return null;
}

function estimateTripBudgetRange(
  profile: DestinationProfileMeta,
  days: number,
  travellers: number,
  moods: SurpriseTravelMood[],
): {min: number; max: number} {
  // Room-sharing multiplier: 1 traveller pays ~1x base, 2 share stay (~1.55x), additional travellers add ~0.65x
  const groupFactor =
    travellers <= 1 ? 1 : travellers === 2 ? 1.55 : 1.55 + (travellers - 2) * 0.65;
  const moodScale = moods.includes('Luxury')
    ? 1.25
    : moods.includes('Budget-friendly')
      ? 0.85
      : 1;
  const min = Math.round((profile.dailyLowInr * days * groupFactor * moodScale) / 100) * 100;
  const max = Math.round((profile.dailyHighInr * days * groupFactor * moodScale) / 100) * 100;
  return {min: min, max};
}

function evaluateDestination(
  dest: Destination,
  prefs: SurprisePreferences,
  days: number,
  travelMonth: number | null,
  startCoords: {lat: number; lng: number; label: string} | null,
  excludedSet: Set<string>,
): {
  eligible: boolean;
  blockedBy: Array<'excluded' | 'duration' | 'budget' | 'distance'>;
  item?: SurpriseRecommendationItem;
} {
  const profile = DESTINATION_PROFILES[dest.id] ?? {
    minDays: 2,
    idealDaysMin: 2,
    idealDaysMax: 4,
    dailyLowInr: 3000,
    dailyHighInr: 6000,
    idealMonths: [10, 11, 12, 1, 2, 3],
    moods: ['Nature', 'Cultural'],
    travellerTypes: ['Solo', 'Couple', 'Friends', 'Family', 'Group'],
    transports: ['Train', 'Flight', 'Car', 'Bus'],
    interests: ['Slow Walks', 'Local Culinary'],
    paces: ['Relaxed', 'Balanced'],
    suggestedExperience: dest.description,
    limitations: ['Live transit schedules and seasonal permits must be verified before departure.'],
  };

  const blockedBy: Array<'excluded' | 'duration' | 'budget' | 'distance'> = [];

  if (excludedSet.has(dest.id)) {
    blockedBy.push('excluded');
  }

  // Mandatory constraint: minimum realistic duration
  if (days < profile.minDays) {
    blockedBy.push('duration');
  }

  // Mandatory constraint: budget affordability (demo baseline estimate)
  const safeTravellers = Number.isFinite(prefs.travellers) ? Math.max(1, Math.round(prefs.travellers)) : 1;
  const safeBudget = Number.isFinite(prefs.totalBudgetInr) ? Math.max(0, prefs.totalBudgetInr) : 0;
  const budgetRange = estimateTripBudgetRange(profile, days, safeTravellers, prefs.moods);
  const travel = prefs.returnTravelInr ?? 0;
  budgetRange.min += travel;
  budgetRange.max += travel;
  if (!Number.isSafeInteger(travel) || travel < 0 || safeBudget < budgetRange.max) {
    blockedBy.push('budget');
  }

  // Mandatory constraint: max travel distance (straight-line reference check when start city is known)
  let straightLineDistanceKm: number | null = null;
  if (!startCoords && prefs.maxDistanceKm != null) blockedBy.push('distance');
  if (startCoords) {
    const rawDist = calculateDistanceKm(
      startCoords.lat,
      startCoords.lng,
      dest.coordinates.lat,
      dest.coordinates.lng,
    );
    straightLineDistanceKm = Math.round(rawDist);
    // Avoid recommending the exact same starting city if user is looking for a getaway > 50 km away
    if (
      typeof prefs.maxDistanceKm === 'number' &&
      Number.isFinite(prefs.maxDistanceKm) &&
      straightLineDistanceKm > prefs.maxDistanceKm
    ) {
      blockedBy.push('distance');
    }
  }

  if (blockedBy.length > 0) {
    return {eligible: false, blockedBy};
  }

  // Deterministic transparent scoring across preferences
  let score = 40;
  const whyMatches: string[] = [];

  // Same-city slight deprioritization if user starts there
  if (straightLineDistanceKm !== null && straightLineDistanceKm < 25) {
    score -= 18;
  } else if (straightLineDistanceKm !== null) {
    if (typeof prefs.maxDistanceKm === 'number' && Number.isFinite(prefs.maxDistanceKm)) {
      score += 10;
      whyMatches.push(
        `Within your ${prefs.maxDistanceKm.toLocaleString('en-IN')} km range (~${straightLineDistanceKm.toLocaleString('en-IN')} km straight-line from ${startCoords?.label}).`,
      );
    }
  }

  // Mood matches
  const matchedMoods = prefs.moods.filter((m) => profile.moods.includes(m));
  if (matchedMoods.length > 0) {
    score += matchedMoods.length * 14;
    whyMatches.push(`Aligns with your ${matchedMoods.slice(0, 3).join(', ')} travel mood.`);
  }

  // Traveller type match
  if (profile.travellerTypes.includes(prefs.travellerType)) {
    score += 10;
    whyMatches.push(`Well-suited for ${prefs.travellerType.toLowerCase()} pacing and stays.`);
  }

  // Transport feasibility
  if (profile.transports.includes(prefs.transport)) {
    score += 9;
    whyMatches.push(`Compatible with ${prefs.transport.toLowerCase()} travel access.`);
  } else {
    score -= 8;
  }

  // Pace match
  if (profile.paces.includes(prefs.pace)) {
    score += 8;
  }

  // Interest matches
  const matchedInterests = prefs.interests.filter((i) => profile.interests.includes(i));
  if (matchedInterests.length > 0) {
    score += matchedInterests.length * 9;
    whyMatches.push(`Highlights match ${matchedInterests.slice(0, 2).join(' & ')}.`);
  }

  // Duration fit
  if (days >= profile.idealDaysMin && days <= profile.idealDaysMax) {
    score += 12;
    whyMatches.push(
      `Your ${days}-day window fits the recommended ${profile.idealDaysMin}–${profile.idealDaysMax} day stay.`,
    );
  } else {
    score += 4;
  }

  score += 10;
  whyMatches.push(prefs.returnTravelInr == null
    ? 'Local estimates fit the group limit. Check return fares separately.'
    : 'Projected local costs and your return allowance fit the group limit.');

  // Season alignment
  let seasonAlignment: SurpriseRecommendationItem['seasonAlignment'] = 'flexible';
  if (travelMonth !== null) {
    if (profile.idealMonths.includes(travelMonth)) {
      seasonAlignment = 'ideal';
      score += 14;
      whyMatches.push(`Selected dates fall inside the ideal travel season (${dest.bestSeason}).`);
    } else {
      seasonAlignment = 'off_season';
      score -= 10;
    }
  }

  // Limitations list (always honest & transparent)
  const limitations: string[] = [...profile.limitations];
  if (seasonAlignment === 'off_season') {
    limitations.unshift(
      `Your selected travel dates fall outside the typical peak window (${dest.bestSeason}); check local weather before booking.`,
    );
  }
  if (!profile.transports.includes(prefs.transport)) {
    limitations.push(
      `${prefs.transport} is not the primary direct link to ${dest.name}; an onward local connection may be required.`,
    );
  }
  if (straightLineDistanceKm !== null) {
    limitations.push(
      `Distance (~${straightLineDistanceKm.toLocaleString('en-IN')} km) is a straight-line reference from ${startCoords?.label}, not a verified road or rail route.`,
    );
  } else {
    limitations.push(
      `Starting city "${prefs.startingLocation || 'unspecified'}" coordinates are not in the offline city index; verify transit distance separately.`,
    );
  }

  const topAttractions = [...dest.highlights, ...dest.nearbyAttractions].slice(0, 5);

  return {
    eligible: true,
    blockedBy: [],
    item: {
      destination: dest,
      score,
      whyMatches: whyMatches.slice(0, 4),
      recommendedDaysRange: `${profile.idealDaysMin}–${profile.idealDaysMax} days`,
      estimatedBudgetRangeInr: {
        min: budgetRange.min,
        max: budgetRange.max,
        basisNote: `Demo estimate for ${prefs.travellers} ${
          prefs.travellers === 1 ? 'traveller' : 'travellers'
        } · ${days} ${days === 1 ? 'day' : 'days'} · meals, activities and stay estimated. ${prefs.returnTravelInr == null ? 'Return travel excluded. Check fares before committing.' : 'Includes your group travel allowance.'} Entry fees and rates unverified.`,
      },
      topAttractions,
      suggestedExperience: profile.suggestedExperience,
      limitations,
      straightLineDistanceKm,
      seasonAlignment,
      source: 'deterministic_catalog',
      sourceLabel: 'Deterministic Curated Catalog Engine (No Live AI Call)',
      matchTier: 'exact',
      requestedDays: days,
      adjustedDays: days,
      isEstimate: true,
    },
  };
}

const BACKPACKER_COST_FACTOR = 0.65;

function buildBudgetFitAdaptations(
  prefs: SurprisePreferences,
  requestedDays: number,
  startCoords: {lat: number; lng: number; label: string} | null,
  excludedSet: Set<string>,
): SurpriseRecommendationItem[] {
  const safeBudget = Number.isFinite(prefs.totalBudgetInr) ? Math.max(0, prefs.totalBudgetInr) : 0;
  const safeTravellers = Number.isFinite(prefs.travellers) ? Math.max(1, Math.round(prefs.travellers)) : 1;
  const returnTravel = Number.isFinite(prefs.returnTravelInr ?? 0) ? Math.max(0, prefs.returnTravelInr ?? 0) : 0;
  const groupFactor =
    safeTravellers <= 1 ? 1 : safeTravellers === 2 ? 1.55 : 1.55 + (safeTravellers - 2) * 0.65;

  const suggestions: SurpriseRecommendationItem[] = [];
  const scoredCatalog: SurpriseRecommendationItem[] = [];

  for (const dest of SAMPLE_DESTINATIONS) {
    if (excludedSet.has(dest.id)) continue;
    const profile = DESTINATION_PROFILES[dest.id];
    if (!profile) continue;

    let straightLineDistanceKm: number | null = null;
    if (startCoords) {
      straightLineDistanceKm = Math.round(
        calculateDistanceKm(startCoords.lat, startCoords.lng, dest.coordinates.lat, dest.coordinates.lng),
      );
      if (
        typeof prefs.maxDistanceKm === 'number' &&
        Number.isFinite(prefs.maxDistanceKm) &&
        straightLineDistanceKm > prefs.maxDistanceKm
      ) {
        continue;
      }
    } else if (prefs.maxDistanceKm != null) {
      continue;
    }

    // Try longest duration <= requestedDays that fits the budget at backpacker/budget tier
    let bestDays = 0;
    let bestRange: {min: number; max: number} | null = null;
    for (let d = requestedDays; d >= 1; d--) {
      const min = Math.round((profile.dailyLowInr * d * groupFactor * BACKPACKER_COST_FACTOR) / 100) * 100 + returnTravel;
      const max = Math.round((profile.dailyHighInr * d * groupFactor * BACKPACKER_COST_FACTOR) / 100) * 100 + returnTravel;
      if (min <= safeBudget) {
        bestDays = d;
        bestRange = {min, max: Math.max(min, max)};
        break;
      }
    }
    if (bestDays === 0 || !bestRange) continue;

    let score = 20;
    if (straightLineDistanceKm !== null && straightLineDistanceKm < 50) score += 25;
    else if (straightLineDistanceKm !== null && straightLineDistanceKm <= 600) score += 12;
    if (profile.transports.includes(prefs.transport)) score += 12;
    score += prefs.moods.filter((m) => profile.moods.includes(m)).length * 10;
    score += prefs.interests.filter((i) => profile.interests.includes(i)).length * 8;
    score += bestDays * 5;

    const daysDiffText =
      bestDays < requestedDays
        ? `${bestDays} ${bestDays === 1 ? 'day' : 'days'} instead of ${requestedDays}`
        : `${bestDays} ${bestDays === 1 ? 'day' : 'days'}`;
    const adjustmentLabel = `Adjusted to fit ₹${safeBudget.toLocaleString('en-IN')} — ${daysDiffText} · Backpacker tier`;

    scoredCatalog.push({
      destination: dest,
      score,
      matchTier: 'budget_fit_adapted',
      requestedDays,
      adjustedDays: bestDays,
      adjustmentLabel,
      isEstimate: true,
      whyMatches: [
        `Adapted to ${daysDiffText} using hostel/budget-stay and local-transit estimates.`,
        profile.transports.includes(prefs.transport)
          ? `Accessible via ${prefs.transport.toLowerCase()} travel corridor.`
          : `Requires connecting transit from ${prefs.transport.toLowerCase()}.`,
        ...(prefs.moods.filter((m) => profile.moods.includes(m)).length > 0
          ? [`Matches your ${prefs.moods.filter((m) => profile.moods.includes(m)).slice(0, 2).join(', ')} preference.`]
          : []),
      ],
      recommendedDaysRange: `${bestDays} ${bestDays === 1 ? 'day' : 'days'} (adjusted)`,
      estimatedBudgetRangeInr: {
        min: bestRange.min,
        max: bestRange.max,
        basisNote: `Estimates only — not guaranteed achievable. Backpacker-tier estimate for ${safeTravellers} ${safeTravellers === 1 ? 'traveller' : 'travellers'} · ${bestDays} ${bestDays === 1 ? 'day' : 'days'}. Fares, stays, and ticket prices are unverified.`,
      },
      topAttractions: [...dest.highlights, ...dest.nearbyAttractions].slice(0, 4),
      suggestedExperience: profile.suggestedExperience,
      limitations: [
        'Estimates only — not guaranteed achievable; actual fares, stays, and entry fees vary by season.',
        ...(bestDays < requestedDays
          ? [`Shortened from ${requestedDays} days to ${bestDays} ${bestDays === 1 ? 'day' : 'days'} to stay closer to ₹${safeBudget.toLocaleString('en-IN')}.`]
          : []),
        ...profile.limitations.slice(0, 1),
      ],
      straightLineDistanceKm,
      seasonAlignment: 'flexible',
      source: 'deterministic_catalog',
      sourceLabel: 'Budget-Fit Adaptation (Deterministic Catalog · Estimate)',
    });
  }

  scoredCatalog.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.destination.name.localeCompare(b.destination.name),
  );
  suggestions.push(...scoredCatalog.slice(0, 3));

  // Always include a realistic local/origin low-cost explorer option when an Indian origin is provided
  const originLabel = prefs.startingLocation.trim();
  if (originLabel) {
    const localDays = Math.min(2, Math.max(1, requestedDays));
    const localSlug = originLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'origin';
    const localMax = Math.min(safeBudget, Math.max(0, 800 * localDays * safeTravellers));
    const sampleMatch = SAMPLE_DESTINATIONS.find(
      (d) => d.name.toLowerCase() === originLabel.toLowerCase(),
    );
    const localDest: Destination = {
      id: `local-origin:${localSlug}`,
      name: `${originLabel} Local Explorer`,
      state: sampleMatch?.state ?? 'India',
      region: sampleMatch?.region ?? 'Deccan',
      category: sampleMatch?.category ?? 'Urban Culture',
      tagline: `Low-cost self-guided ${localDays}-day loop starting from ${originLabel}.`,
      description: `A realistic budget-fit exploration around ${originLabel} using free public spaces, local transit, and packed meals.`,
      bestSeason: sampleMatch?.bestSeason ?? 'Year-round (early mornings recommended)',
      sampleDailyEstimateInr: '₹0 – ₹800 (est.)',
      elevationLabel: sampleMatch?.elevationLabel ?? 'Local terrain',
      coordinates: startCoords ? {lat: startCoords.lat, lng: startCoords.lng} : {lat: 17.385, lng: 78.4867},
      imageUrl: sampleMatch?.imageUrl ?? SAMPLE_DESTINATIONS[0]?.imageUrl,
      illustrationVariant: sampleMatch?.illustrationVariant,
      highlights: sampleMatch?.highlights ?? [
        'Self-guided morning heritage or park walk',
        'Free public viewpoints & local photography spots',
        'Packed lunch or low-cost street-food stop',
      ],
      nearbyAttractions: sampleMatch?.nearbyAttractions ?? ['Local neighbourhood market walk'],
    };

    const daysDiffText =
      localDays < requestedDays
        ? `${localDays} ${localDays === 1 ? 'day' : 'days'} local explorer instead of ${requestedDays}`
        : `${localDays} ${localDays === 1 ? 'day' : 'days'} local explorer`;

    suggestions.push({
      destination: localDest,
      score: 10,
      matchTier: 'budget_fit_adapted',
      requestedDays,
      adjustedDays: localDays,
      adjustmentLabel: `Adjusted to fit ₹${safeBudget.toLocaleString('en-IN')} — ${daysDiffText}`,
      isEstimate: true,
      whyMatches: [
        `Anchored directly to ${originLabel} to avoid intercity hotel & long-haul fare costs.`,
        'Uses free public spaces and optional packed meals so you stay in control of spend.',
        'Return home daily — zero overnight accommodation assumed.',
      ],
      recommendedDaysRange: `${localDays} ${localDays === 1 ? 'day' : 'days'} (local)`,
      estimatedBudgetRangeInr: {
        min: 0,
        max: localMax,
        basisNote: 'Estimates only — not guaranteed achievable. Local self-guided estimate assuming packed meals and zero intercity stay.',
      },
      topAttractions: localDest.highlights.slice(0, 4),
      suggestedExperience: `Explore public parks, heritage streets, and viewpoints near ${originLabel} at a relaxed pace while returning home each evening.`,
      limitations: [
        'Estimates only — not guaranteed achievable; local transit fares and entry fees are unverified.',
        'City reference coordinates are approximate — verify exact venue access and opening hours before travel.',
      ],
      straightLineDistanceKm: 0,
      seasonAlignment: 'flexible',
      source: 'deterministic_catalog',
      sourceLabel: 'Local Origin Budget-Fit Draft (No Live AI Call)',
    });
  }

  return suggestions;
}

/**
 * Default ₹0 deterministic recommendation provider using Aevyra's verified destination catalog.
 */
export class DeterministicCatalogRecommendationProvider implements ISurpriseRecommendationProvider {
  readonly id = 'aevyra_deterministic_catalog_v1';
  readonly label = 'Aevyra Curated Catalog Engine (Deterministic)';
  readonly isLiveAi = false;

  async generateRecommendation(
    preferences: SurprisePreferences,
    options?: {
      avoidDestinationIds?: string[];
      visitedIds?: string[];
    },
  ): Promise<SurpriseRecommendationResult> {
    const days = getEffectiveTripDays(preferences);
    const travelMonth = getSelectedTravelMonth(preferences);
    const startCoords = resolveStartingCityCoords(preferences.startingLocation);

    const excludedSet = new Set<string>(preferences.excludedDestinationIds);
    if (preferences.excludeVisited && options?.visitedIds) {
      options.visitedIds.forEach((id) => excludedSet.add(id));
    }

    const eligibleItems: SurpriseRecommendationItem[] = [];
    const blockCounts = {
      excluded: 0,
      duration: 0,
      budget: 0,
      distance: 0,
    };

    for (const dest of SAMPLE_DESTINATIONS) {
      const evalRes = evaluateDestination(
        dest,
        preferences,
        days,
        travelMonth,
        startCoords,
        excludedSet,
      );
      if (evalRes.eligible && evalRes.item) {
        eligibleItems.push(evalRes.item);
      } else {
        for (const reason of evalRes.blockedBy) {
          blockCounts[reason] += 1;
        }
      }
    }

    // Sort deterministically by score desc, then destination name
    eligibleItems.sort((a, b) =>
      b.score !== a.score ? b.score - a.score : a.destination.name.localeCompare(b.destination.name),
    );

    if (eligibleItems.length === 0) {
      const failures: SurpriseConstraintFailure[] = [];

      if (blockCounts.excluded === SAMPLE_DESTINATIONS.length) {
        failures.push({
          constraint: 'excluded',
          title: 'All catalog destinations were excluded',
          detail: 'Every Indian destination currently in Aevyra’s catalog is marked as excluded or previously visited.',
          suggestion: 'Uncheck "Exclude previously visited destinations" or remove a few exclusions.',
        });
      }
      if (blockCounts.budget > 0) {
        failures.push({
          constraint: 'budget',
          title: `Budget of ₹${preferences.totalBudgetInr.toLocaleString('en-IN')} is below the full estimated range`,
          detail: `${blockCounts.budget} destinations require a higher estimated budget for ${preferences.travellers} ${
            preferences.travellers === 1 ? 'traveller' : 'travellers'
          } over ${days} ${days === 1 ? 'day' : 'days'}.`,
          suggestion: 'Try a walk near home with packed food, a shorter stay or a lower return fare.',
        });
      }
      if (blockCounts.duration > 0) {
        failures.push({
          constraint: 'duration',
          title: `${days}-day duration is too short for ${blockCounts.duration} destinations`,
          detail: 'Several Indian mountain and multi-valley destinations require at least 2–4 days for safe pacing.',
          suggestion: 'Increase your trip duration to at least 2–3 days.',
        });
      }
      if (
        blockCounts.distance > 0 &&
        typeof preferences.maxDistanceKm === 'number' &&
        Number.isFinite(preferences.maxDistanceKm)
      ) {
        failures.push({
          constraint: 'distance',
          title: `Maximum travel distance (${preferences.maxDistanceKm.toLocaleString('en-IN')} km) filtered out ${blockCounts.distance} destinations`,
          detail: `${startCoords ? 'Measured in a straight line from ' + startCoords.label + '.' : 'Unknown starting coordinates. Choose a listed city to check the radius.'}`,
          suggestion: 'Expand maximum travel distance or choose "Anywhere in India".',
        });
      }

      if (failures.length === 0) {
        failures.push({
          constraint: 'preferences',
          title: 'Combined constraints left no eligible destinations',
          detail: 'Your current combination of budget, duration, distance, and exclusions could not be matched.',
          suggestion: 'Loosen one constraint above and run Surprise Me again.',
        });
      }

      const budgetFitSuggestions =
        blockCounts.excluded < SAMPLE_DESTINATIONS.length
          ? buildBudgetFitAdaptations(preferences, days, startCoords, excludedSet)
          : [];

      return {
        status: 'no_match',
        matchTier: budgetFitSuggestions.length > 0 ? 'budget_fit_adapted' : 'none',
        primary: null,
        alternatives: [],
        budgetFitSuggestions,
        totalEligibleCount: 0,
        failures,
        providerId: this.id,
        providerLabel: this.label,
        isLiveAi: false,
        generatedAtIso: new Date().toISOString(),
      };
    }

    // Avoid repeating immediately shown destinations unless the eligible pool is exhausted
    const avoidSet = new Set(options?.avoidDestinationIds ?? []);
    const freshCandidates = eligibleItems.filter((item) => !avoidSet.has(item.destination.id));
    const exhaustedPool = freshCandidates.length === 0 && avoidSet.size > 0;
    const primary = freshCandidates[0] ?? eligibleItems[0];
    const alternatives = eligibleItems
      .filter((item) => item.destination.id !== primary.destination.id)
      .slice(0, 3);

    return {
      status: 'matched',
      matchTier: 'exact',
      primary,
      alternatives,
      totalEligibleCount: eligibleItems.length,
      failures: [],
      providerId: this.id,
      providerLabel: this.label,
      isLiveAi: false,
      generatedAtIso: new Date().toISOString(),
      exhaustedPool,
    };
  }
}

/**
 * Clean provider-independent placeholder for future server-side Gemini integration.
 * Keeps all credentials strictly server-side (never exposes API keys in the browser)
 * and transparently falls back to DeterministicCatalogRecommendationProvider when no
 * authorized server endpoint is configured.
 */
export class FutureServerGeminiRecommendationProvider implements ISurpriseRecommendationProvider {
  readonly id = 'aevyra_future_server_gemini_stub';
  readonly label = 'Future Server-Side Gemini Adapter (Inactive — Using Curated Catalog)';
  readonly isLiveAi = false;

  private readonly fallback = new DeterministicCatalogRecommendationProvider();

  async generateRecommendation(
    preferences: SurprisePreferences,
    options?: {
      avoidDestinationIds?: string[];
      visitedIds?: string[];
    },
  ): Promise<SurpriseRecommendationResult> {
    // Phase 2+: POST preferences to a server-side route (/api/surprise-recommend) that holds GEMINI_API_KEY
    // in server process.env. Never claim Gemini generated a recommendation unless a live authorized response succeeds.
    return this.fallback.generateRecommendation(preferences, options);
  }
}

export const defaultSurpriseProvider: ISurpriseRecommendationProvider =
  new DeterministicCatalogRecommendationProvider();

/**
 * Generates a full editable draft TripItinerary from an accepted Surprise Me recommendation,
 * transferring dates, budget, travellers, and preferences and clearly marking unverified
 * travel times and demo expense estimates.
 */
export function buildSurpriseDraftItinerary(
  recommendation: SurpriseRecommendationItem,
  prefs: SurprisePreferences,
): Omit<TripItinerary, 'id' | 'createdAt' | 'updatedAt' | 'revision'> {
  const dest = recommendation.destination;
  const daysCount =
    typeof recommendation.adjustedDays === 'number' && recommendation.adjustedDays >= 1
      ? Math.min(30, Math.round(recommendation.adjustedDays))
      : getEffectiveTripDays(prefs);

  const today = new Date();
  const defaultStart = addDaysToIso(
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate(),
    ).padStart(2, '0')}`,
    7,
  );
  const startDate =
    prefs.dateMode === 'dates' && /^\d{4}-\d{2}-\d{2}$/.test(prefs.startDate)
      ? prefs.startDate
      : defaultStart;
  const endDate =
    prefs.dateMode === 'dates' && /^\d{4}-\d{2}-\d{2}$/.test(prefs.endDate) && prefs.endDate >= startDate
      ? prefs.endDate
      : addDaysToIso(startDate, Math.max(0, daysCount - 1));

  // Source available real attraction data around the recommended destination
  const curatedNearby = getCuratedNearbyFallback(
    dest.coordinates.lat,
    dest.coordinates.lng,
  ).filter((a) => a.distanceKm > 1 && a.distanceKm <= 120);

  const stopsPerDay = prefs.pace === 'Relaxed' ? 2 : prefs.pace === 'Fast-paced' ? 4 : 3;
  // Allocate from the catalogue estimate independently of the spending cap.
  const dailyPool = (recommendation.estimatedBudgetRangeInr.min - (prefs.returnTravelInr ?? 0)) / daysCount;
  const mealAllowance = Math.min(Math.floor(dailyPool), 400 * prefs.travellers);
  const perStopBaseExpense = Math.floor((dailyPool - mealAllowance) / (stopsPerDay + 1));

  // Build candidate pool from destination highlights & nearby attractions + close curated spots (no fabricated places)
  const attractionPool: Array<{
    title: string;
    location: string;
    lat: number;
    lng: number;
    category: string;
    googleMapsUrl?: string;
    openingHours?: string[];
  }> = [];

  const seenNames = new Set<string>();
  for (const h of [...dest.highlights, ...dest.nearbyAttractions]) {
    const key = h.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    attractionPool.push({
      title: h,
      location: `${dest.name}, ${dest.state}`,
      lat: dest.coordinates.lat,
      lng: dest.coordinates.lng,
      category: dest.category,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${h}, ${dest.name}, ${dest.state}, India`,
      )}`,
    });
  }

  for (const attr of curatedNearby) {
    const key = attr.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    attractionPool.push({
      title: attr.name,
      location: attr.formattedAddress || `${dest.name}, ${dest.state}`,
      lat: attr.lat,
      lng: attr.lng,
      category: attr.categoryLabel,
      googleMapsUrl: attr.googleMapsUrl,
      openingHours: attr.openingHours,
    });
  }

  const slotTemplates: Record<SurpriseTravelPace, Array<{start: string; dur: number}>> = {
    Relaxed: [
      {start: '09:30', dur: 120},
      {start: '15:30', dur: 120},
    ],
    Balanced: [
      {start: '09:00', dur: 105},
      {start: '12:30', dur: 90},
      {start: '16:30', dur: 90},
    ],
    'Fast-paced': [
      {start: '08:30', dur: 90},
      {start: '11:00', dur: 90},
      {start: '14:30', dur: 90},
      {start: '17:30', dur: 75},
    ],
  };

  const slots = slotTemplates[prefs.pace] ?? slotTemplates.Balanced;
  const days: ItineraryDay[] = [];
  let poolCursor = 0;

  for (let d = 1; d <= daysCount; d++) {
    const dateIso = addDaysToIso(startDate, d - 1);
    const activities: ItineraryActivity[] = [];

    for (let s = 0; s < slots.length; s++) {
      const slot = slots[s];
      const hasPoolItem = poolCursor < attractionPool.length;
      const item = hasPoolItem ? attractionPool[poolCursor++] : null;

      if (item) {
        activities.push({
          id: `srp_act_${d}_${s + 1}_${Math.random().toString(36).slice(2, 6)}`,
          title: item.title,
          location: item.location,
          arrivalTime: slot.start,
          departureTime: computeDepartureTime(slot.start, slot.dur),
          durationMinutes: slot.dur,
          estimatedExpenseInr: perStopBaseExpense,
          category: item.category,
          notes:
            'Draft stop generated by Surprise Me (unverified travel time & estimated expense — edit freely).',
          mandatory: d === 1 && s === 0,
          priority: d === 1 && s === 0 ? 'must_visit' : 'normal',
          transportMode: prefs.transport,
          activityKind: 'attraction',
          travelDataSource: 'unavailable',
          googleMapsUrl: item.googleMapsUrl,
          openingHours: item.openingHours,
          coordinates: {lat: item.lat, lng: item.lng},
        });
      } else if (s === 0) {
        // Honest open-exploration block instead of inventing fake landmarks
        activities.push({
          id: `srp_act_${d}_open_${Math.random().toString(36).slice(2, 6)}`,
          title: `Flexible Local Exploration · ${dest.name}`,
          location: `${dest.name}, ${dest.state}`,
          arrivalTime: '10:00',
          departureTime: '12:30',
          durationMinutes: 150,
          estimatedExpenseInr: Math.round(perStopBaseExpense * 0.8),
          category: dest.category,
          notes: `Open slot for ${prefs.foodPreference || 'local dining'} or discovering additional nearby stops in Explore (unverified estimate).`,
          priority: 'optional',
          transportMode: prefs.transport,
          activityKind: 'custom',
          travelDataSource: 'unavailable',
          coordinates: {...dest.coordinates},
        });
      }
    }

    // Keep a meal slot each day, including fast-paced itineraries.
    {
      const mealArrival = prefs.pace === 'Balanced' ? '14:15' : '12:30';
      const mealDeparture = computeDepartureTime(mealArrival, 60);
      const insertPos = prefs.pace === 'Relaxed' ? 1 : Math.min(2, activities.length);
      activities.splice(insertPos, 0, {
        id: `srp_meal_${d}_${Math.random().toString(36).slice(2, 6)}`,
        title: `Regional Dining Break · ${dest.name}`,
        location: `${dest.name}, ${dest.state}`,
        arrivalTime: mealArrival,
        departureTime: mealDeparture,
        durationMinutes: 60,
        estimatedExpenseInr: mealAllowance,
        category: 'Local Food',
        notes: `Preference: ${prefs.foodPreference || 'Regional cuisine'} (unverified estimated expense).`,
        priority: 'normal',
        activityKind: 'meal',
        travelDataSource: 'unavailable',
        coordinates: {...dest.coordinates},
      });
    }

    days.push({
      id: `srp_day_${d}_${Date.now().toString(36)}`,
      dayNumber: d,
      title:
        d === 1
          ? `Arrival & ${dest.name} Essentials`
          : d === daysCount
            ? `${dest.name} Slow Wrap-Up`
            : `${dest.name} Deep Exploration`,
      destinationName: dest.name,
      dateIso,
      activities,
    });
  }

  const startLabel = prefs.startingLocation.trim() || 'India';
  const membersCount = Math.max(1, Math.min(8, prefs.travellers));
  const members = Array.from({length: membersCount}, (_, idx) => ({
    id: `srp_mem_${idx + 1}`,
    name: idx === 0 ? 'Guest Explorer' : `Companion ${idx}`,
    role: (idx === 0 ? 'organizer' : 'companion') as 'organizer' | 'companion',
  }));

  const safeIllustration: 'hyderabad' | 'coorg' | undefined =
    dest.illustrationVariant === 'hyderabad' || dest.illustrationVariant === 'coorg'
      ? dest.illustrationVariant
      : undefined;

  return {
    title: `${dest.name} Surprise Escape`,
    startingLocation: startLabel,
    destinations: [dest.name],
    routeLabel: `${startLabel} → ${dest.name}, ${dest.state}`,
    startDate,
    endDate,
    status: 'upcoming',
    travellers: prefs.travellers,
    budgetInr: prefs.totalBudgetInr,
    transportMode: prefs.transport,
    planningMode: 'auto',
    dailyStartTime: prefs.pace === 'Relaxed' ? '09:00' : '08:00',
    dailyEndTime: prefs.pace === 'Fast-paced' ? '21:00' : '20:30',
    interests: prefs.interests.length > 0 ? prefs.interests : [dest.category],
    foodPreference: prefs.foodPreference || 'Local Regional',
    isCurrentDraft: false,
    isSampleDemo: false,
    imageUrl: dest.imageUrl,
    illustrationVariant: safeIllustration,
    members,
    days,
  };
}

/** User-selected self-guided plan. No provider prices or verified venue coordinates. */
export function localWalkingDraft(prefs: SurprisePreferences, start: string, count: 1 | 2):
  Omit<TripItinerary, 'id' | 'createdAt' | 'updatedAt' | 'revision'> {
  const city = prefs.startingLocation.trim();
  const center = resolveStartingCityCoords(city);
  const days: ItineraryDay[] = Array.from({length: count}, (_, index) => {
    const title = index ? 'Public art walk' : prefs.moods.includes('Spiritual') ? 'Neighbourhood heritage walk' : 'Neighbourhood photo walk';
    const slots = [
      {name: title, time: '09:00', duration: 75},
      {name: 'Rest and photo break', time: '10:30', duration: 30},
      {name: 'Packed lunch and walk home', time: '11:30', duration: 60},
    ];
    return {
      id: crypto.randomUUID(), dayNumber: index + 1, destinationName: city, dateIso: addDaysToIso(start, index),
      title: title + ' · rest · packed lunch',
      activities: center ? slots.map((slot, i): ItineraryActivity => ({
        id: crypto.randomUUID(), title: slot.name, arrivalTime: slot.time, durationMinutes: slot.duration,
        departureTime: computeDepartureTime(slot.time, slot.duration), category: 'Self-guided',
        activityKind: i === 0 ? 'custom' : i === 1 ? 'rest' : 'meal',
        estimatedExpenseInr: 0, location: city + ' (city reference only)',
        notes: 'Choose an accessible free public space within walking distance. Verify access first. Map pin is a city reference.',
        coordinates: {lat: center.lat, lng: center.lng}, travelDataSource: 'unavailable',
      })) : [],
    };
  });
  return {
    title: city + ' · Local walk', startingLocation: city, destinations: [city], routeLabel: city,
    startDate: start, endDate: addDaysToIso(start, count - 1), travellers: prefs.travellers,
    budgetInr: prefs.totalBudgetInr, status: 'upcoming', planningMode: 'manual',
    dailyStartTime: '09:00', dailyEndTime: '16:00', interests: prefs.interests, foodPreference: 'Packed lunch',
    members: [{id: crypto.randomUUID(), name: 'Organizer', role: 'organizer'}], days,
  };
}

import {HERO_HIMALAYAS_IMAGE, SAMPLE_DESTINATIONS} from '../../data/destinations';
import {addDaysIso, toLocalIsoDate} from '../../utils/common';
import type {Destination, ItineraryPlaceCandidate, TripItinerary} from '../../types';

export {addDaysIso, toLocalIsoDate};

export function formatShortDateRange(startIso: string, endIso: string): string {
  if (!startIso && !endIso) return 'Flexible dates';
  try {
    const fmt = (iso: string) =>
      new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });
    if (startIso && endIso) return `${fmt(startIso)} – ${fmt(endIso)}`;
    return fmt(startIso || endIso);
  } catch {
    return `${startIso} – ${endIso}`;
  }
}

export function getTimeOfDayGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export interface TripCountdownInfo {
  label: string;
  detail: string;
  daysUntil: number | null;
  state: 'upcoming' | 'today' | 'ongoing' | 'completed' | 'past';
}

function parseLocalMidday(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function computeTripCountdown(trip: TripItinerary, now: Date = new Date()): TripCountdownInfo {
  if (trip.status === 'completed') {
    return {
      label: 'Completed',
      detail: 'Journey archive saved',
      daysUntil: null,
      state: 'completed',
    };
  }

  const todayMidday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const start = parseLocalMidday(trip.startDate);
  const end = parseLocalMidday(trip.endDate) ?? start;

  if (!start) {
    return {
      label: 'Dates flexible',
      detail: 'Set departure date in planner',
      daysUntil: null,
      state: 'upcoming',
    };
  }

  const msPerDay = 86_400_000;
  const diffToStart = Math.round((start.getTime() - todayMidday.getTime()) / msPerDay);
  const diffToEnd = end ? Math.round((end.getTime() - todayMidday.getTime()) / msPerDay) : diffToStart;

  if (diffToStart > 1) {
    return {
      label: `In ${diffToStart} days`,
      detail: 'Until departure',
      daysUntil: diffToStart,
      state: 'upcoming',
    };
  }
  if (diffToStart === 1) {
    return {
      label: 'Tomorrow',
      detail: 'Departure in 1 day',
      daysUntil: 1,
      state: 'upcoming',
    };
  }
  if (diffToStart === 0) {
    return {
      label: 'Departs today',
      detail: 'Ready for Active Journey',
      daysUntil: 0,
      state: 'today',
    };
  }
  if (diffToEnd >= 0) {
    const dayIndex = Math.abs(diffToStart) + 1;
    const totalDays = Math.max(dayIndex, trip.days.length || Math.abs(diffToStart) + diffToEnd + 1);
    return {
      label: `Day ${dayIndex} of ${totalDays}`,
      detail: 'Trip window active',
      daysUntil: 0,
      state: 'ongoing',
    };
  }

  return {
    label: 'Past dates',
    detail: 'Update dates to reschedule',
    daysUntil: null,
    state: 'past',
  };
}

export function resolveTripScenicMedia(trip: TripItinerary | null): {
  imageUrl?: string;
  illustrationVariant?: 'hyderabad' | 'coorg' | 'udaipur' | 'rishikesh';
} {
  if (!trip) {
    return {imageUrl: HERO_HIMALAYAS_IMAGE};
  }
  if (trip.imageUrl) {
    return {
      imageUrl: trip.imageUrl,
      illustrationVariant: trip.illustrationVariant,
    };
  }
  const haystack = `${trip.title} ${trip.routeLabel} ${trip.destinations.join(' ')}`.toLowerCase();
  const match = SAMPLE_DESTINATIONS.find((d) => haystack.includes(d.name.toLowerCase()));
  if (match) {
    return {
      imageUrl: match.imageUrl,
      illustrationVariant: match.illustrationVariant,
    };
  }
  return {imageUrl: HERO_HIMALAYAS_IMAGE};
}

export function destinationToItineraryCandidate(dest: Destination): ItineraryPlaceCandidate {
  return {
    placeId: `dest:${dest.id}`,
    name: dest.name,
    location: `${dest.state}, ${dest.region} India`,
    category: dest.category,
    lat: dest.coordinates.lat,
    lng: dest.coordinates.lng,
    notes: dest.tagline,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${dest.coordinates.lat},${dest.coordinates.lng}`,
    sourceSurface: 'home',
  };
}

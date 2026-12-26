import type {ItineraryActivity, TripItinerary} from '../../frontend/src/types';

export function makeActivity(overrides: Partial<ItineraryActivity> = {}): ItineraryActivity {
  return {
    id: 'act-fixture-1',
    title: 'Fixture attraction',
    location: 'Jaipur, Rajasthan',
    arrivalTime: '09:00',
    departureTime: '10:30',
    durationMinutes: 90,
    estimatedExpenseInr: 0,
    category: 'Attraction',
    notes: 'Synthetic regression fixture',
    activityKind: 'attraction',
    coordinates: {lat: 26.9124, lng: 75.7873},
    ...overrides,
  };
}

export function makeTrip(overrides: Partial<TripItinerary> = {}): TripItinerary {
  return {
    id: 'trip-fixture-1',
    title: 'Fixture trip',
    startingLocation: 'Delhi',
    destinations: ['Jaipur'],
    routeLabel: 'Delhi → Jaipur',
    startDate: '2026-01-10',
    endDate: '2026-01-10',
    status: 'upcoming',
    travellers: 1,
    budgetInr: 10000,
    planningMode: 'manual',
    dailyStartTime: '08:00',
    dailyEndTime: '20:00',
    interests: ['Culture'],
    foodPreference: 'Local',
    members: [{id: 'member-fixture-1', name: 'Guest Explorer', role: 'organizer'}],
    days: [
      {
        id: 'day-fixture-1',
        dayNumber: 1,
        title: 'Day 1',
        destinationName: 'Jaipur',
        dateIso: '2026-01-10',
        activities: [],
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    revision: 1,
    ...overrides,
  };
}

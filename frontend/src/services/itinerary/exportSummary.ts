import type {TripItinerary} from '../../types';

// Allowlist only the schedule. Never serialize the workspace or account.
export function itineraryText(trip: TripItinerary) {
  return ['Aevyra · The Art of Exploring.', ...trip.days.map(day =>
    ['Day ' + day.dayNumber + (day.dateIso ? ' · ' + day.dateIso : ''),
      ...day.activities.map(stop => stop.arrivalTime + '–' + stop.departureTime + '  ' + stop.title),
      ...(day.activities.length ? [] : ['Open day']),
    ].join('\n')),
    'Confirm hours and transport before departure.',
  ].join('\n\n');
}

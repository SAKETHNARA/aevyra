import type {TripItinerary} from '../../types';
import {analyzeTripSchedule} from './itineraryBuilderEngine';
import {diffDaysInclusive} from './schedulingAssistant';

export function calendarDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function departureReview(trip: TripItinerary, today: string) {
  const warnings = new Set<string>();
  if (!calendarDate(trip.startDate) || !calendarDate(trip.endDate) || trip.endDate < trip.startDate)
    return ['Fix the trip dates in Plan Trip.'];
  if (trip.endDate < today) warnings.add('The trip has ended. Update the dates before travelling again.');
  if (diffDaysInclusive(trip.startDate, trip.endDate) !== trip.days.length)
    warnings.add('Match itinerary days to the date range.');
  const summary = analyzeTripSchedule(trip);
  if (summary.budgetOverrun) warnings.add('Activity estimates exceed the group budget. Remove paid stops or choose free alternatives.');
  if (!summary.totalActivities) warnings.add('Add stops to check timing and expenses.');
  for (const day of trip.days) {
    const visits = day.activities.filter(a => !['meal', 'rest', 'transit'].includes(a.activityKind ?? ''));
    if (trip.maxStopsPerDay && visits.length > trip.maxStopsPerDay) warnings.add('Day ' + day.dayNumber + ' exceeds your visit limit. Move a stop to another day.');
    const seen = new Set<string>();
    for (const stop of day.activities) {
      const key = stop.placeId || (stop.title + '|' + stop.location).toLowerCase();
      if (seen.has(key)) warnings.add('Check repeated stops on day ' + day.dayNumber + '.');
      seen.add(key);
      if (!stop.openingHours?.length) warnings.add('Check missing opening hours with venues.');
      if (stop.mandatory || stop.locked) warnings.add('Keep time for required and locked stops.');
    }
  }
  if (trip.destinations.length > 1) warnings.add('Verify intercity connections and allow transfer time.');
  if (trip.startDate !== trip.endDate) warnings.add('Confirm overnight accommodation.');
  for (const issue of summary.issues.filter(i => i.severity !== 'info')) {
    warnings.add(issue.code === 'opening_hours' ? issue.message + ' Move the stop or pick another venue.' : issue.title);
  }
  warnings.add('Confirm fares, travel time, meals and entry fees. Estimates may omit these costs.');
  return [...warnings];
}

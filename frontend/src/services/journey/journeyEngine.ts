import {calculateDistanceKm, isQuotaLikeError} from '../maps/nearbyAttractions';
import type {RoutesLibLike} from '../maps/placeDetailsService';
import {
  computeDepartureTime,
  formatMinutesToTime,
  parseOpeningHoursForDate,
  parseTimeToMinutes,
} from '../itinerary/schedulingAssistant';
import type {
  AndroidForegroundJourneyBridge,
  ExpenseEntry,
  ItineraryActivity,
  ItineraryDay,
  JourneyActiveReminder,
  JourneyActivityRuntime,
  JourneyLocationReading,
  JourneyProximityAssessment,
  JourneyReplanChange,
  JourneyReplanProposal,
  JourneySession,
  MemoryItem,
  TripItinerary,
} from '../../types';

/**
 * Browser-safe placeholder for future Capacitor Android foreground service integration.
 * Explicitly reports `isNativeSupported: false` in web browsers so UI never claims
 * background GPS or screen-off geofence tracking works on the web.
 */
export const androidJourneyBridge: AndroidForegroundJourneyBridge = {
  isNativeSupported: false,
  platformLabel: 'Web Browser (Foreground Only)',
  async startForegroundLocationService() {
    return {
      started: false,
      reason:
        'Background foreground-service GPS is not supported in a web browser and is reserved for the future Capacitor Android app.',
    };
  },
  async stopForegroundLocationService() {
    return;
  },
  async scheduleNativeBackgroundReminder() {
    return {
      scheduled: false,
      reason:
        'Background notifications when the app is closed require the future Android native notification channel.',
    };
  },
};

export function getActivityStatus(
  activity: ItineraryActivity,
  runtimeMap?: Record<string, JourneyActivityRuntime>,
): JourneyActivityRuntime {
  const runtime = runtimeMap?.[activity.id];
  if (runtime) return runtime;
  if (activity.completed) {
    return {activityId: activity.id, status: 'completed'};
  }
  return {activityId: activity.id, status: 'pending'};
}

export function buildGoogleMapsNavigationUrl(
  destination: {lat: number; lng: number; title?: string; location?: string},
  origin?: {lat: number; lng: number} | null,
): string {
  const params = new URLSearchParams({api: '1', travelmode: 'driving'});
  const hasValidDestCoords =
    Number.isFinite(destination.lat) &&
    Number.isFinite(destination.lng) &&
    (Math.abs(destination.lat) > 0.01 || Math.abs(destination.lng) > 0.01);

  if (hasValidDestCoords) {
    params.set('destination', `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`);
  } else {
    params.set(
      'destination',
      `${destination.title || ''} ${destination.location || 'India'}`.trim(),
    );
  }

  if (
    origin &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lng) &&
    (Math.abs(origin.lat) > 0.01 || Math.abs(origin.lng) > 0.01)
  ) {
    params.set('origin', `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`);
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsNearbySearchUrl(
  query: string,
  anchor?: {lat: number; lng: number; label?: string} | null,
): string {
  const params = new URLSearchParams({api: '1'});
  if (
    anchor &&
    Number.isFinite(anchor.lat) &&
    Number.isFinite(anchor.lng) &&
    (Math.abs(anchor.lat) > 0.01 || Math.abs(anchor.lng) > 0.01)
  ) {
    params.set('query', `${query} near ${anchor.lat.toFixed(5)},${anchor.lng.toFixed(5)}`);
  } else if (anchor?.label) {
    params.set('query', `${query} near ${anchor.label}, India`);
  } else {
    params.set('query', `${query} in India`);
  }
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

export function evaluateArrivalProximity(
  reading: JourneyLocationReading | null,
  targetActivity: ItineraryActivity | null,
): JourneyProximityAssessment {
  if (!reading || !targetActivity) {
    return {
      status: 'unavailable',
      message: 'Enable foreground GPS or pick a manual location to estimate proximity.',
    };
  }

  const {lat, lng} = targetActivity.coordinates;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return {
      status: 'unavailable',
      message: 'Destination coordinates are unavailable — confirm arrival manually.',
    };
  }

  const straightKm = calculateDistanceKm(reading.lat, reading.lng, lat, lng);
  const meters = Math.round(straightKm * 1000);

  if (
    reading.source === 'gps' &&
    typeof reading.accuracyMeters === 'number' &&
    reading.accuracyMeters > 250
  ) {
    return {
      status: 'low_accuracy',
      straightLineMeters: meters,
      accuracyMeters: Math.round(reading.accuracyMeters),
      message: `GPS accuracy is ±${Math.round(reading.accuracyMeters)}m (too coarse for automatic arrival detection). Confirm arrival manually.`,
    };
  }

  if (meters <= 300) {
    return {
      status: 'within_range',
      straightLineMeters: meters,
      accuracyMeters: reading.accuracyMeters ? Math.round(reading.accuracyMeters) : undefined,
      message: `Within ~${meters}m straight-line of ${targetActivity.title}. Ready to confirm arrival.`,
    };
  }

  if (meters <= 1500) {
    return {
      status: 'nearby',
      straightLineMeters: meters,
      accuracyMeters: reading.accuracyMeters ? Math.round(reading.accuracyMeters) : undefined,
      message: `~${(meters / 1000).toFixed(2)} km straight-line from ${targetActivity.title} (not road distance).`,
    };
  }

  return {
    status: 'away',
    straightLineMeters: meters,
    accuracyMeters: reading.accuracyMeters ? Math.round(reading.accuracyMeters) : undefined,
    message: `~${straightKm.toFixed(1)} km straight-line away (not verified road distance).`,
  };
}

export interface VerifiedLegResult {
  distanceKm: number;
  durationMinutes: number;
  fetchedAt: string;
}

export async function verifyLiveRouteToActivity(
  routesLib: RoutesLibLike | null,
  origin: {lat: number; lng: number},
  destination: {lat: number; lng: number},
): Promise<{result: VerifiedLegResult | null; message: string}> {
  if (!routesLib) {
    return {
      result: null,
      message: 'Google Routes API is unavailable right now — road distance remains unverified.',
    };
  }
  try {
    const response = await routesLib.Route.computeRoutes({
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['distanceMeters', 'duration'],
    });
    const route = response.routes?.[0];
    if (!route || typeof route.distanceMeters !== 'number') {
      return {
        result: null,
        message: 'No verified driving route returned for these coordinates.',
      };
    }
    const km = Number((route.distanceMeters / 1000).toFixed(1));
    let minutes = 10;
    if (typeof route.durationMillis === 'number') {
      minutes = Math.max(1, Math.round(route.durationMillis / 60000));
    } else if (typeof route.duration === 'string') {
      const m = route.duration.match(/(\d+(?:\.\d+)?)s/);
      if (m) minutes = Math.max(1, Math.round(Number(m[1]) / 60));
    }
    return {
      result: {
        distanceKm: km,
        durationMinutes: minutes,
        fetchedAt: new Date().toISOString(),
      },
      message: `Verified driving route: ${km} km · ${minutes} min.`,
    };
  } catch (err) {
    if (isQuotaLikeError(err)) {
      return {
        result: null,
        message: 'Google Routes quota reached — road travel time cannot be verified right now.',
      };
    }
    return {
      result: null,
      message: 'Unable to verify road route. Check your network connection or try again later.',
    };
  }
}

export interface JourneyDashboardMetrics {
  totalActivities: number;
  completedCount: number;
  skippedCount: number;
  arrivedCount: number;
  remainingCount: number;
  progressPercent: number;
  currentDay: ItineraryDay | null;
  currentActivity: ItineraryActivity | null;
  nextDestination: ItineraryActivity | null;
  plannedRemainingExpenseInr: number;
  plannedTotalExpenseInr: number;
  actualEnteredExpenseInr: number;
  scheduleStatusLabel: string;
  scheduleStatusTone: 'on_track' | 'delayed' | 'ahead' | 'completed';
  scheduleStatusDetail: string;
  totalDelayMinutes: number;
  tripMemoriesCount: number;
}

export function computeJourneyDashboardMetrics(
  trip: TripItinerary,
  session: JourneySession,
  tripExpenses: ExpenseEntry[],
  tripMemories: MemoryItem[],
  now: Date = new Date(),
): JourneyDashboardMetrics {
  const currentDay =
    trip.days.find((d) => d.dayNumber === session.currentDayNumber) ?? trip.days[0] ?? null;

  let totalActivities = 0;
  let completedCount = 0;
  let skippedCount = 0;
  let arrivedCount = 0;
  let plannedTotalExpenseInr = 0;
  let plannedRemainingExpenseInr = 0;
  let totalDelayMinutes = 0;

  for (const day of trip.days) {
    for (const act of day.activities) {
      totalActivities += 1;
      plannedTotalExpenseInr += act.estimatedExpenseInr || 0;
      const rt = getActivityStatus(act, session.activityStates);
      if (rt.status === 'completed') {
        completedCount += 1;
      } else if (rt.status === 'skipped') {
        skippedCount += 1;
      } else {
        if (rt.status === 'arrived') arrivedCount += 1;
        plannedRemainingExpenseInr += act.estimatedExpenseInr || 0;
      }
      if (rt.delayMinutes && rt.delayMinutes > 0) {
        totalDelayMinutes += rt.delayMinutes;
      }
    }
  }

  const remainingCount = Math.max(0, totalActivities - completedCount - skippedCount);
  const progressPercent =
    totalActivities > 0
      ? Math.round(((completedCount + skippedCount) / totalActivities) * 100)
      : 0;

  const dayActivities = currentDay?.activities ?? [];
  const arrivedAct =
    dayActivities.find((a) => getActivityStatus(a, session.activityStates).status === 'arrived') ??
    null;
  const firstPendingInDay =
    dayActivities.find((a) => getActivityStatus(a, session.activityStates).status === 'pending') ??
    null;

  // Fallback to any remaining day if current day is finished
  const nextPendingAnyDay =
    firstPendingInDay ??
    trip.days
      .flatMap((d) => d.activities)
      .find((a) => getActivityStatus(a, session.activityStates).status === 'pending') ??
    null;

  const currentActivity = arrivedAct;
  const nextDestination = arrivedAct
    ? dayActivities.find(
        (a) =>
          a.id !== arrivedAct.id &&
          getActivityStatus(a, session.activityStates).status === 'pending',
      ) ?? nextPendingAnyDay
    : nextPendingAnyDay;

  const actualEnteredExpenseInr = tripExpenses.reduce((sum, e) => sum + (e.amountInr || 0), 0);

  // Schedule status: distinguish planned clock comparison vs explicit delays
  let scheduleStatusLabel = 'On Schedule';
  let scheduleStatusTone: JourneyDashboardMetrics['scheduleStatusTone'] = 'on_track';
  let scheduleStatusDetail = 'Following planned itinerary sequence.';

  if (totalActivities > 0 && remainingCount === 0) {
    scheduleStatusLabel = 'All Stops Handled';
    scheduleStatusTone = 'completed';
    scheduleStatusDetail = `${completedCount} completed, ${skippedCount} skipped.`;
  } else if (totalDelayMinutes > 0) {
    scheduleStatusLabel = `Delayed +${totalDelayMinutes}m`;
    scheduleStatusTone = 'delayed';
    scheduleStatusDetail = 'Based on logged activity delays in this session.';
  } else {
    const focusStop = currentActivity ?? nextDestination;
    if (focusStop) {
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const plannedArr = parseTimeToMinutes(focusStop.arrivalTime);
      const plannedDep = parseTimeToMinutes(focusStop.departureTime);
      if (plannedDep !== null && nowMin > plannedDep + 15) {
        const behind = nowMin - plannedDep;
        scheduleStatusLabel = `Behind Planned Clock (${behind}m)`;
        scheduleStatusTone = 'delayed';
        scheduleStatusDetail = `Local clock is past planned departure (${focusStop.departureTime}) for ${focusStop.title}.`;
      } else if (plannedArr !== null && nowMin < plannedArr - 20 && completedCount > 0) {
        scheduleStatusLabel = 'Ahead of Plan';
        scheduleStatusTone = 'ahead';
        scheduleStatusDetail = `Next planned arrival is ${focusStop.arrivalTime}.`;
      }
    }
  }

  return {
    totalActivities,
    completedCount,
    skippedCount,
    arrivedCount,
    remainingCount,
    progressPercent,
    currentDay,
    currentActivity,
    nextDestination,
    plannedRemainingExpenseInr,
    plannedTotalExpenseInr,
    actualEnteredExpenseInr,
    scheduleStatusLabel,
    scheduleStatusTone,
    scheduleStatusDetail,
    totalDelayMinutes,
    tripMemoriesCount: tripMemories.length,
  };
}

/**
 * Dynamic replanning when a user logs a delay on an activity.
 * Shifts subsequent flexible (not completed/arrived/skipped/locked/fixedTime) stops forward
 * cleanly while preserving completed and locked stops.
 */
export function buildDelayReplanProposal(
  day: ItineraryDay,
  targetActivityId: string,
  delayMinutes: number,
  activityStates: Record<string, JourneyActivityRuntime>,
  dailyEndTime = '20:30',
): JourneyReplanProposal | null {
  const safeDelay = Math.max(5, Math.min(360, Math.round(delayMinutes)));
  const idx = day.activities.findIndex((a) => a.id === targetActivityId);
  if (idx < 0) return null;

  const target = day.activities[idx];
  const targetArrMin = parseTimeToMinutes(target.arrivalTime) ?? 9 * 60;
  const targetDur = Math.max(15, target.durationMinutes || 60);
  const dailyEndMin = parseTimeToMinutes(dailyEndTime) ?? 20 * 60 + 30;

  const changes: JourneyReplanChange[] = [];
  let preservedCount = 0;

  const nextActivities = day.activities.map((a) => ({...a}));
  const targetStatus = getActivityStatus(target, activityStates).status;

  // If already arrived, extend departure; if pending, shift arrival & departure by delay
  let cursorEndMin: number;
  if (targetStatus === 'arrived') {
    const baseDep = parseTimeToMinutes(target.departureTime) ?? targetArrMin + targetDur;
    const newDepMin = Math.min(23 * 60 + 45, baseDep + safeDelay);
    const newDepStr = formatMinutesToTime(newDepMin);
    const newDur = Math.max(15, newDepMin - targetArrMin);
    nextActivities[idx] = {
      ...target,
      departureTime: newDepStr,
      durationMinutes: newDur,
    };
    changes.push({
      activityId: target.id,
      title: target.title,
      oldArrival: target.arrivalTime,
      oldDeparture: target.departureTime,
      newArrival: target.arrivalTime,
      newDeparture: newDepStr,
    });
    cursorEndMin = newDepMin;
  } else {
    const newArrMin = Math.min(22 * 60 + 45, targetArrMin + safeDelay);
    const newArrStr = formatMinutesToTime(newArrMin);
    const newDepStr = computeDepartureTime(newArrStr, targetDur);
    nextActivities[idx] = {
      ...target,
      arrivalTime: newArrStr,
      departureTime: newDepStr,
    };
    changes.push({
      activityId: target.id,
      title: target.title,
      oldArrival: target.arrivalTime,
      oldDeparture: target.departureTime,
      newArrival: newArrStr,
      newDeparture: newDepStr,
    });
    cursorEndMin = parseTimeToMinutes(newDepStr) ?? newArrMin + targetDur;
  }

  const bufferMin = 15;
  let overflowCount = 0;

  for (let i = idx + 1; i < nextActivities.length; i++) {
    const act = nextActivities[i];
    const rt = getActivityStatus(act, activityStates);
    const isProtected =
      rt.status === 'completed' ||
      rt.status === 'arrived' ||
      rt.status === 'skipped' ||
      Boolean(act.locked) ||
      Boolean(act.fixedTime);

    const actArr = parseTimeToMinutes(act.arrivalTime) ?? cursorEndMin + bufferMin;
    const actDep = parseTimeToMinutes(act.departureTime) ?? actArr + (act.durationMinutes || 60);

    if (isProtected) {
      preservedCount += 1;
      if (rt.status !== 'skipped') {
        cursorEndMin = Math.max(cursorEndMin, actDep);
      }
      continue;
    }

    const neededStart = cursorEndMin + bufferMin;
    if (actArr < neededStart) {
      const clampedStart = Math.min(23 * 60, neededStart);
      const newArrStr = formatMinutesToTime(clampedStart);
      const newDepStr = computeDepartureTime(newArrStr, act.durationMinutes || 60);
      const newEndMin = parseTimeToMinutes(newDepStr) ?? clampedStart + (act.durationMinutes || 60);
      nextActivities[i] = {
        ...act,
        arrivalTime: newArrStr,
        departureTime: newDepStr,
      };
      changes.push({
        activityId: act.id,
        title: act.title,
        oldArrival: act.arrivalTime,
        oldDeparture: act.departureTime,
        newArrival: newArrStr,
        newDeparture: newDepStr,
      });
      cursorEndMin = newEndMin;
      if (newEndMin > dailyEndMin) overflowCount += 1;
    } else {
      cursorEndMin = actDep;
    }
  }

  return {
    id: `replan_delay_${Date.now().toString(36)}`,
    triggerType: 'delay',
    triggerActivityId: target.id,
    triggerActivityTitle: target.title,
    dayNumber: day.dayNumber,
    delayMinutes: safeDelay,
    summary: `Delaying "${target.title}" by ${safeDelay} min shifts ${changes.length} planned ${
      changes.length === 1 ? 'stop' : 'stops'
    }${preservedCount > 0 ? ` while preserving ${preservedCount} locked/completed stop${preservedCount === 1 ? '' : 's'}` : ''}.`,
    overflowWarning:
      overflowCount > 0
        ? `${overflowCount} shifted stop${overflowCount === 1 ? '' : 's'} now extend past your ${dailyEndTime} daily end window.`
        : undefined,
    preservedCount,
    changes,
    proposedActivities: nextActivities,
  };
}

/**
 * Dynamic replanning when a user skips an activity.
 * Pulls subsequent flexible stops earlier into the freed window while preserving
 * completed, arrived, locked, and fixed-time stops.
 */
export function buildSkipReplanProposal(
  day: ItineraryDay,
  targetActivityId: string,
  activityStates: Record<string, JourneyActivityRuntime>,
): JourneyReplanProposal | null {
  const idx = day.activities.findIndex((a) => a.id === targetActivityId);
  if (idx < 0) return null;

  const skipped = day.activities[idx];
  const prevNonSkipped = day.activities
    .slice(0, idx)
    .reverse()
    .find((a) => getActivityStatus(a, activityStates).status !== 'skipped');

  const freedStartMin =
    (prevNonSkipped ? (parseTimeToMinutes(prevNonSkipped.departureTime) ?? 9 * 60) + 15 : null) ??
    parseTimeToMinutes(skipped.arrivalTime) ??
    9 * 60;

  const nextActivities = day.activities.map((a) => ({...a}));
  const changes: JourneyReplanChange[] = [];
  let preservedCount = 0;
  let cursor = freedStartMin;

  for (let i = idx + 1; i < nextActivities.length; i++) {
    const act = nextActivities[i];
    const rt = getActivityStatus(act, activityStates);
    const isProtected =
      rt.status === 'completed' ||
      rt.status === 'arrived' ||
      rt.status === 'skipped' ||
      Boolean(act.locked) ||
      Boolean(act.fixedTime);

    const actArr = parseTimeToMinutes(act.arrivalTime) ?? cursor;
    const actDep = parseTimeToMinutes(act.departureTime) ?? actArr + (act.durationMinutes || 60);

    if (isProtected) {
      preservedCount += 1;
      if (rt.status !== 'skipped') {
        cursor = Math.max(cursor, actDep + 15);
      }
      continue;
    }

    if (actArr > cursor + 10) {
      const newArrStr = formatMinutesToTime(cursor);
      const newDepStr = computeDepartureTime(newArrStr, act.durationMinutes || 60);
      const newEndMin = parseTimeToMinutes(newDepStr) ?? cursor + (act.durationMinutes || 60);
      nextActivities[i] = {
        ...act,
        arrivalTime: newArrStr,
        departureTime: newDepStr,
      };
      changes.push({
        activityId: act.id,
        title: act.title,
        oldArrival: act.arrivalTime,
        oldDeparture: act.departureTime,
        newArrival: newArrStr,
        newDeparture: newDepStr,
      });
      cursor = newEndMin + 15;
    } else {
      cursor = Math.max(cursor, actDep + 15);
    }
  }

  if (changes.length === 0) return null;

  return {
    id: `replan_skip_${Date.now().toString(36)}`,
    triggerType: 'skip',
    triggerActivityId: skipped.id,
    triggerActivityTitle: skipped.title,
    dayNumber: day.dayNumber,
    summary: `Skipping "${skipped.title}" opens ${skipped.durationMinutes || 60} min — you can pull ${
      changes.length
    } remaining flexible stop${changes.length === 1 ? '' : 's'} earlier.`,
    preservedCount,
    changes,
    proposedActivities: nextActivities,
  };
}

export function evaluateActiveReminders(
  trip: TripItinerary,
  session: JourneySession,
  now: Date = new Date(),
): JourneyActiveReminder[] {
  if (session.state !== 'active' || !session.reminders.enabled) return [];

  const currentDay = trip.days.find((d) => d.dayNumber === session.currentDayNumber);
  if (!currentDay) return [];

  const reminders: JourneyActiveReminder[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const leadMin = Math.max(5, Math.min(60, session.reminders.upcomingLeadMinutes || 20));
  const dismissed = new Set(session.dismissedReminderKeys || []);

  for (const act of currentDay.activities) {
    const rt = getActivityStatus(act, session.activityStates);
    if (rt.status === 'completed' || rt.status === 'skipped') continue;

    const arrMin = parseTimeToMinutes(act.arrivalTime);
    const depMin = parseTimeToMinutes(act.departureTime);

    // 1. Upcoming activity reminder
    if (session.reminders.upcomingActivity && rt.status === 'pending' && arrMin !== null) {
      const diff = arrMin - nowMin;
      if (diff >= 0 && diff <= leadMin) {
        const key = `upcoming:${act.id}:${act.arrivalTime}`;
        if (!dismissed.has(key)) {
          reminders.push({
            key,
            kind: 'upcoming',
            title: `Upcoming: ${act.title}`,
            message: `Planned arrival at ${act.arrivalTime} (${diff === 0 ? 'now' : `in ${diff} min`}).`,
            basis: 'planned',
            activityId: act.id,
          });
        }
      }
    }

    // 2. Departure time reminder (when arrived)
    if (session.reminders.departureTime && rt.status === 'arrived' && depMin !== null) {
      const diffDep = depMin - nowMin;
      if (diffDep <= 15 && diffDep >= -30) {
        const key = `departure:${act.id}:${act.departureTime}`;
        if (!dismissed.has(key)) {
          reminders.push({
            key,
            kind: 'departure',
            title: `Departure window: ${act.title}`,
            message:
              diffDep > 0
                ? `Planned departure at ${act.departureTime} (${diffDep} min left).`
                : `Planned departure (${act.departureTime}) has passed — wrap up or log a delay.`,
            basis: 'planned',
            activityId: act.id,
          });
        }
      }
    }

    // 3. Planned closing time reminder (strictly when verified opening hours exist)
    if (session.reminders.plannedClosingTime && act.openingHours && act.openingHours.length > 0) {
      const windows = parseOpeningHoursForDate(act.openingHours, currentDay.dateIso);
      const closingWin = windows?.find((w) => !w.isClosed && !w.is24Hours);
      if (closingWin) {
        const untilClose = closingWin.closeMin - nowMin;
        if (untilClose > 0 && untilClose <= 60) {
          const key = `closing:${act.id}:${closingWin.closeMin}`;
          if (!dismissed.has(key)) {
            reminders.push({
              key,
              kind: 'closing',
              title: `Closing soon: ${act.title}`,
              message: `Published hours show closing at ${formatMinutesToTime(
                closingWin.closeMin,
              )} (${untilClose} min remaining).`,
              basis: 'verified',
              activityId: act.id,
            });
          }
        }
      }
    }

    // 4. Meal break reminder
    const isMeal =
      act.activityKind === 'meal' || /lunch|dinner|breakfast|meal|cafe|dining/i.test(`${act.title} ${act.category}`);
    if (session.reminders.mealBreaks && isMeal && arrMin !== null) {
      const diffMeal = arrMin - nowMin;
      if (diffMeal >= -15 && diffMeal <= 25) {
        const key = `meal:${act.id}:${act.arrivalTime}`;
        if (!dismissed.has(key)) {
          reminders.push({
            key,
            kind: 'meal',
            title: `Meal Break: ${act.title}`,
            message: `Planned dining window ${act.arrivalTime}–${act.departureTime}.`,
            basis: 'planned',
            activityId: act.id,
          });
        }
      }
    }

    // 5. Schedule delay alert
    if (session.reminders.scheduleDelays && rt.delayMinutes && rt.delayMinutes > 0) {
      const key = `delay:${act.id}:${rt.delayMinutes}`;
      if (!dismissed.has(key)) {
        reminders.push({
          key,
          kind: 'delay',
          title: `Delay Logged (+${rt.delayMinutes}m)`,
          message: `"${act.title}" has an active ${rt.delayMinutes}-minute delay recorded.`,
          basis: 'planned',
          activityId: act.id,
        });
      }
    }
  }

  return reminders;
}

export function formatJourneyDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalMinutes = Math.floor(safeMs / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return '< 1m';
}

export interface JourneyCompletionReport {
  journeyDurationLabel: string;
  visitedAttractions: ItineraryActivity[];
  completedActivities: ItineraryActivity[];
  skippedActivities: ItineraryActivity[];
  pendingActivities: ItineraryActivity[];
  plannedExpenseInr: number;
  actualExpenseInr: number;
  enteredExpenses: ExpenseEntry[];
  capturedMemories: MemoryItem[];
  scheduleComparison: Array<{
    dayNumber: number;
    activity: ItineraryActivity;
    status: JourneyActivityRuntime['status'];
    plannedRange: string;
    actualSummary: string;
  }>;
}

export function buildJourneyCompletionReport(
  trip: TripItinerary,
  session: JourneySession,
  tripExpenses: ExpenseEntry[],
  tripMemories: MemoryItem[],
): JourneyCompletionReport {
  const startMs = Date.parse(session.startedAt) || Date.now();
  const endMs = Date.parse(session.endedAt || session.updatedAt) || Date.now();
  const activeMs = Math.max(0, endMs - startMs - (session.accumulatedPausedMs || 0));

  const visitedAttractions: ItineraryActivity[] = [];
  const completedActivities: ItineraryActivity[] = [];
  const skippedActivities: ItineraryActivity[] = [];
  const pendingActivities: ItineraryActivity[] = [];
  const scheduleComparison: JourneyCompletionReport['scheduleComparison'] = [];

  let plannedExpenseInr = 0;

  for (const day of trip.days) {
    for (const act of day.activities) {
      plannedExpenseInr += act.estimatedExpenseInr || 0;
      const rt = getActivityStatus(act, session.activityStates);

      if (rt.status === 'completed') {
        completedActivities.push(act);
        if (act.activityKind !== 'meal' && act.activityKind !== 'rest') {
          visitedAttractions.push(act);
        }
      } else if (rt.status === 'arrived') {
        visitedAttractions.push(act);
        pendingActivities.push(act);
      } else if (rt.status === 'skipped') {
        skippedActivities.push(act);
      } else {
        pendingActivities.push(act);
      }

      const formatIsoTime = (iso?: string) => {
        if (!iso) return null;
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return null;
        return d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
      };

      const arrActual = formatIsoTime(rt.arrivedAt);
      const compActual = formatIsoTime(rt.completedAt);
      const skipActual = formatIsoTime(rt.skippedAt);

      let actualSummary = 'Not checked in';
      if (rt.status === 'completed') {
        if (arrActual && compActual) actualSummary = `Arrived ${arrActual} · Done ${compActual}`;
        else if (compActual) actualSummary = `Completed at ${compActual}`;
        else actualSummary = 'Marked completed';
      } else if (rt.status === 'skipped') {
        actualSummary = skipActual ? `Skipped at ${skipActual}` : 'Skipped';
      } else if (rt.status === 'arrived') {
        actualSummary = arrActual ? `Arrived at ${arrActual}` : 'Arrived (not closed)';
      }

      if (rt.delayMinutes && rt.delayMinutes > 0) {
        actualSummary += ` (+${rt.delayMinutes}m delay)`;
      }

      scheduleComparison.push({
        dayNumber: day.dayNumber,
        activity: act,
        status: rt.status,
        plannedRange: `${act.arrivalTime}–${act.departureTime}`,
        actualSummary,
      });
    }
  }

  const actualExpenseInr = tripExpenses.reduce((s, e) => s + (e.amountInr || 0), 0);

  return {
    journeyDurationLabel: formatJourneyDurationMs(activeMs),
    visitedAttractions,
    completedActivities,
    skippedActivities,
    pendingActivities,
    plannedExpenseInr,
    actualExpenseInr,
    enteredExpenses: tripExpenses,
    capturedMemories: tripMemories,
    scheduleComparison,
  };
}

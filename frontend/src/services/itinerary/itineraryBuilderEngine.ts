import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {
  calculateDistanceKm,
  getCuratedNearbyFallback,
  isQuotaLikeError,
} from '../maps/nearbyAttractions';
import type {RoutesLibLike} from '../maps/placeDetailsService';
import {
  addDaysToIso,
  computeDepartureTime,
  diffDaysInclusive,
  formatMinutesToTime,
  parseOpeningHoursForDate,
  parseTimeToMinutes,
} from './schedulingAssistant';
import type {
  DayScheduleStats,
  ItineraryActivity,
  ItineraryDay,
  ItineraryIssue,
  NearbyAttraction,
  TripItinerary,
  TripSummaryMetrics,
} from '../../types';

export function formatMinutesReadable(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function analyzeTripSchedule(trip: TripItinerary): TripSummaryMetrics {
  const issues: ItineraryIssue[] = [];
  const dayStats: Record<number, DayScheduleStats> = {};

  const dailyStartMin = parseTimeToMinutes(trip.dailyStartTime) ?? 8 * 60;
  const dailyEndMin = Math.max(
    dailyStartMin + 60,
    parseTimeToMinutes(trip.dailyEndTime) ?? 20 * 60 + 30,
  );
  const dailySpanMin = Math.max(60, dailyEndMin - dailyStartMin);

  // 1. Date validation at trip level
  const tripSpanDays = diffDaysInclusive(trip.startDate, trip.endDate);
  if (!trip.startDate || !trip.endDate || tripSpanDays <= 0) {
    issues.push({
      id: 'trip-invalid-dates',
      code: 'invalid_time_date',
      severity: 'error',
      basis: 'verified',
      title: 'Invalid trip date range',
      message: 'Trip end date is earlier than the start date or dates are missing.',
    });
  } else if (trip.days.length > tripSpanDays) {
    issues.push({
      id: 'trip-days-exceed-span',
      code: 'invalid_time_date',
      severity: 'warning',
      basis: 'verified',
      title: 'Itinerary days exceed trip date span',
      message: `Your trip spans ${tripSpanDays} ${
        tripSpanDays === 1 ? 'day' : 'days'
      } (${trip.startDate} to ${trip.endDate}), but ${trip.days.length} days are planned.`,
    });
  }

  let totalActivities = 0;
  let completedCount = 0;
  let lockedCount = 0;
  let mandatoryCount = 0;
  let totalEstimatedInr = 0;
  let plannedVisitMinutes = 0;
  let remainingFreeMinutes = 0;
  let verifiedTravelKmSum = 0;
  let verifiedTravelMinSum = 0;
  let verifiedLegs = 0;
  let totalLegs = 0;

  for (const day of trip.days) {
    const dayIssues: ItineraryIssue[] = [];
    const targetDateIso = day.dateIso || addDaysToIso(trip.startDate, Math.max(0, day.dayNumber - 1));

    let dayVisitMinutes = 0;
    let dayExpenseInr = 0;
    let dayCompleted = 0;
    let dayLocked = 0;
    let dayMandatory = 0;
    let dayVerifiedKm = 0;
    let dayVerifiedMin = 0;
    let dayVerifiedLegs = 0;
    const dayTotalLegs = Math.max(0, day.activities.length - 1);

    interface ParsedSlot {
      act: ItineraryActivity;
      start: number;
      end: number;
    }
    const validSlots: ParsedSlot[] = [];

    day.activities.forEach((act, idx) => {
      totalActivities += 1;
      dayExpenseInr += act.estimatedExpenseInr || 0;
      totalEstimatedInr += act.estimatedExpenseInr || 0;

      if (act.completed) {
        completedCount += 1;
        dayCompleted += 1;
      }
      if (act.locked || act.fixedTime) {
        lockedCount += 1;
        dayLocked += 1;
      }
      if (act.mandatory || act.priority === 'must_visit') {
        mandatoryCount += 1;
        dayMandatory += 1;
      }

      if (idx > 0) {
        totalLegs += 1;
        if (
          act.travelDataSource === 'verified_route' &&
          typeof act.travelFromPrevKm === 'number' &&
          typeof act.travelFromPrevMinutes === 'number'
        ) {
          verifiedLegs += 1;
          dayVerifiedLegs += 1;
          verifiedTravelKmSum += act.travelFromPrevKm;
          dayVerifiedKm += act.travelFromPrevKm;
          verifiedTravelMinSum += act.travelFromPrevMinutes;
          dayVerifiedMin += act.travelFromPrevMinutes;
        } else {
          const prev = day.activities[idx - 1];
          const straightKm = calculateDistanceKm(
            prev.coordinates.lat,
            prev.coordinates.lng,
            act.coordinates.lat,
            act.coordinates.lng,
          );
          if (straightKm > 1.2 && act.activityKind !== 'meal' && act.activityKind !== 'rest') {
            dayIssues.push({
              id: `missing-travel-${day.dayNumber}-${act.id}`,
              code: 'missing_travel_info',
              severity: 'info',
              basis: 'verified',
              dayNumber: day.dayNumber,
              activityId: act.id,
              title: 'Verified road travel time unavailable',
              message: `Transfer from "${prev.title}" to "${act.title}" (~${straightKm.toFixed(
                1,
              )} km straight-line) has not been verified with a road route yet.`,
            });
          }
        }
      }

      const startMin = parseTimeToMinutes(act.arrivalTime);
      const endMin = parseTimeToMinutes(act.departureTime);

      if (startMin === null || endMin === null || endMin <= startMin) {
        dayIssues.push({
          id: `invalid-time-${day.dayNumber}-${act.id}`,
          code: 'invalid_time_date',
          severity: 'error',
          basis: 'verified',
          dayNumber: day.dayNumber,
          activityId: act.id,
          title: `Invalid timing on "${act.title}"`,
          message: `Departure (${act.departureTime}) must be later than arrival (${act.arrivalTime}).`,
        });
      } else {
        const dur = endMin - startMin;
        dayVisitMinutes += dur;
        plannedVisitMinutes += dur;
        validSlots.push({act, start: startMin, end: endMin});

        // Outside daily travel hours check
        if (startMin < dailyStartMin || endMin > dailyEndMin) {
          dayIssues.push({
            id: `outside-hours-${day.dayNumber}-${act.id}`,
            code: 'outside_daily_hours',
            severity: 'info',
            basis: 'estimate',
            dayNumber: day.dayNumber,
            activityId: act.id,
            title: `Outside preferred daily hours (${trip.dailyStartTime}–${trip.dailyEndTime})`,
            message: `"${act.title}" runs ${act.arrivalTime}–${act.departureTime}, outside your daily travel window.`,
          });
        }

        // Opening hours check (strictly verified when real hours exist)
        const parsedWindows = parseOpeningHoursForDate(act.openingHours, targetDateIso);
        if (parsedWindows && parsedWindows.length > 0) {
          if (parsedWindows.some((w) => w.isClosed)) {
            dayIssues.push({
              id: `closed-${day.dayNumber}-${act.id}`,
              code: 'opening_hours',
              severity: 'warning',
              basis: 'verified',
              dayNumber: day.dayNumber,
              activityId: act.id,
              title: `Closed on scheduled weekday`,
              message: `Published opening hours show "${act.title}" is closed on ${targetDateIso}.`,
            });
          } else if (!parsedWindows.some((w) => w.is24Hours)) {
            const fitsAny = parsedWindows.some(
              (w) => startMin >= w.openMin && endMin <= w.closeMin,
            );
            if (!fitsAny) {
              const hrsText = parsedWindows
                .map((w) => `${formatMinutesToTime(w.openMin)}–${formatMinutesToTime(w.closeMin)}`)
                .join(', ');
              dayIssues.push({
                id: `hours-mismatch-${day.dayNumber}-${act.id}`,
                code: 'opening_hours',
                severity: 'warning',
                basis: 'verified',
                dayNumber: day.dayNumber,
                activityId: act.id,
                title: `Outside published opening hours`,
                message: `"${act.title}" (${act.arrivalTime}–${act.departureTime}) falls outside verified hours (${hrsText}).`,
              });
            }
          }
        }
      }
    });

    // Overlap checks (pair-wise on sorted slots)
    const sortedSlots = [...validSlots].sort((a, b) => a.start - b.start);
    for (let i = 0; i < sortedSlots.length - 1; i++) {
      const curr = sortedSlots[i];
      const next = sortedSlots[i + 1];
      if (next.start < curr.end) {
        dayIssues.push({
          id: `overlap-${day.dayNumber}-${curr.act.id}-${next.act.id}`,
          code: 'overlap',
          severity: 'error',
          basis: 'verified',
          dayNumber: day.dayNumber,
          activityId: next.act.id,
          title: `Overlapping schedule on Day ${day.dayNumber}`,
          message: `"${curr.act.title}" (${curr.act.arrivalTime}–${curr.act.departureTime}) overlaps with "${next.act.title}" (${next.act.arrivalTime}–${next.act.departureTime}).`,
        });
      }
    }

    // Excessively busy day (estimate)
    const nonBreakCount = day.activities.filter(
      (a) => a.activityKind !== 'meal' && a.activityKind !== 'rest',
    ).length;
    if (dayVisitMinutes > 9 * 60 || nonBreakCount > 5) {
      dayIssues.push({
        id: `busy-day-${day.dayNumber}`,
        code: 'busy_day',
        severity: 'warning',
        basis: 'estimate',
        dayNumber: day.dayNumber,
        title: `Heavy Day ${day.dayNumber} schedule`,
        message: `${formatMinutesReadable(
          dayVisitMinutes,
        )} across ${day.activities.length} stops may feel rushed once transit and meals are included.`,
      });
    }

    // Insufficient meal or rest breaks (estimate)
    const hasBreakStop = day.activities.some(
      (a) =>
        a.activityKind === 'meal' ||
        a.activityKind === 'rest' ||
        /lunch|dinner|breakfast|cafe|dining|meal|rest|pause/i.test(`${a.title} ${a.category}`),
    );
    let maxContinuousSpan = 0;
    if (sortedSlots.length > 0) {
      let blockStart = sortedSlots[0].start;
      let blockEnd = sortedSlots[0].end;
      for (let i = 1; i < sortedSlots.length; i++) {
        const s = sortedSlots[i];
        if (s.start - blockEnd < 30) {
          blockEnd = Math.max(blockEnd, s.end);
        } else {
          maxContinuousSpan = Math.max(maxContinuousSpan, blockEnd - blockStart);
          blockStart = s.start;
          blockEnd = s.end;
        }
      }
      maxContinuousSpan = Math.max(maxContinuousSpan, blockEnd - blockStart);
    }

    if (
      day.activities.length >= 3 &&
      !hasBreakStop &&
      (maxContinuousSpan >= 270 || dayVisitMinutes >= 330)
    ) {
      dayIssues.push({
        id: `insufficient-break-${day.dayNumber}`,
        code: 'insufficient_break',
        severity: 'warning',
        basis: 'estimate',
        dayNumber: day.dayNumber,
        title: `No meal or rest break scheduled`,
        message: `Day ${day.dayNumber} runs ${formatMinutesReadable(
          dayVisitMinutes,
        )} without a dedicated meal or rest pause.`,
      });
    }

    const dayRemaining = Math.max(0, dailySpanMin - dayVisitMinutes);
    remainingFreeMinutes += dayRemaining;

    dayStats[day.dayNumber] = {
      dayNumber: day.dayNumber,
      activityCount: day.activities.length,
      completedCount: dayCompleted,
      lockedCount: dayLocked,
      mandatoryCount: dayMandatory,
      plannedVisitMinutes: dayVisitMinutes,
      remainingFreeMinutes: dayRemaining,
      estimatedExpenseInr: dayExpenseInr,
      verifiedTravelKm: dayVerifiedLegs > 0 ? Number(dayVerifiedKm.toFixed(1)) : null,
      verifiedTravelMinutes: dayVerifiedLegs > 0 ? Math.round(dayVerifiedMin) : null,
      verifiedLegs: dayVerifiedLegs,
      totalLegs: dayTotalLegs,
      issues: dayIssues,
    };

    issues.push(...dayIssues);
  }

  // Budget overrun check
  const budgetDeltaInr = totalEstimatedInr - trip.budgetInr;
  const budgetOverrun = budgetDeltaInr > 0;
  if (budgetOverrun) {
    issues.push({
      id: 'trip-budget-overrun',
      code: 'budget_overrun',
      severity: 'warning',
      basis: 'estimate',
      title: `Estimated spend exceeds target budget`,
      message: `Activity estimates total ₹${totalEstimatedInr.toLocaleString(
        'en-IN',
      )}, which is ₹${budgetDeltaInr.toLocaleString('en-IN')} above your ₹${trip.budgetInr.toLocaleString(
        'en-IN',
      )} target.`,
    });
  }

  return {
    dayCount: trip.days.length,
    totalActivities,
    completedCount,
    lockedCount,
    mandatoryCount,
    totalEstimatedInr,
    budgetInr: trip.budgetInr,
    budgetDeltaInr,
    budgetOverrun,
    plannedVisitMinutes,
    remainingFreeMinutes,
    verifiedTravelKm: verifiedLegs > 0 ? Number(verifiedTravelKmSum.toFixed(1)) : null,
    verifiedTravelMinutes: verifiedLegs > 0 ? Math.round(verifiedTravelMinSum) : null,
    verifiedLegs,
    totalLegs,
    issues,
    dayStats,
  };
}

/**
 * Deterministic geographic nearest-neighbor order for unlocked activities
 * (does not claim road traffic optimization).
 */
function orderUnlockedDeterministically(
  items: ItineraryActivity[],
  anchorCoord?: {lat: number; lng: number},
): ItineraryActivity[] {
  if (items.length <= 1) return items;
  const remaining = [...items];
  const ordered: ItineraryActivity[] = [];

  // Start with highest priority or nearest to anchor
  remaining.sort((a, b) => {
    const scoreA = a.mandatory || a.priority === 'must_visit' ? 0 : a.priority === 'high' ? 1 : 2;
    const scoreB = b.mandatory || b.priority === 'must_visit' ? 0 : b.priority === 'high' ? 1 : 2;
    if (scoreA !== scoreB) return scoreA - scoreB;
    if (anchorCoord) {
      return (
        calculateDistanceKm(anchorCoord.lat, anchorCoord.lng, a.coordinates.lat, a.coordinates.lng) -
        calculateDistanceKm(anchorCoord.lat, anchorCoord.lng, b.coordinates.lat, b.coordinates.lng)
      );
    }
    return (parseTimeToMinutes(a.arrivalTime) ?? 600) - (parseTimeToMinutes(b.arrivalTime) ?? 600);
  });

  ordered.push(remaining.shift()!);
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    remaining.forEach((cand, idx) => {
      const dist = calculateDistanceKm(
        last.coordinates.lat,
        last.coordinates.lng,
        cand.coordinates.lat,
        cand.coordinates.lng,
      );
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

export function optimizeDaySchedule(
  day: ItineraryDay,
  dailyStartTime = '08:00',
  dailyEndTime = '20:30',
): {activities: ItineraryActivity[]; note: string} {
  if (day.locked || day.activities.length <= 1) {
    return {
      activities: day.activities,
      note: day.locked
        ? `Day ${day.dayNumber} is locked and was left unchanged.`
        : `Day ${day.dayNumber} has too few stops to rearrange.`,
    };
  }

  const startMin = parseTimeToMinutes(dailyStartTime) ?? 8 * 60;
  const endMin = Math.max(startMin + 120, parseTimeToMinutes(dailyEndTime) ?? 20 * 60 + 30);

  const pinned: Array<{act: ItineraryActivity; start: number; end: number}> = [];
  const flexible: ItineraryActivity[] = [];

  for (const act of day.activities) {
    if (act.locked || act.fixedTime) {
      const s = parseTimeToMinutes(act.arrivalTime) ?? startMin;
      const e = parseTimeToMinutes(act.departureTime);
      const resolvedEnd = e !== null && e > s ? e : Math.min(23 * 60 + 50, s + (act.durationMinutes || 60));
      pinned.push({
        act: {
          ...act,
          travelFromPrevKm: undefined,
          travelFromPrevMinutes: undefined,
          travelDataSource: undefined,
        },
        start: s,
        end: resolvedEnd,
      });
    } else {
      flexible.push({
        ...act,
        travelFromPrevKm: undefined,
        travelFromPrevMinutes: undefined,
        travelDataSource: undefined,
      });
    }
  }

  pinned.sort((a, b) => a.start - b.start);
  const orderedFlexible = orderUnlockedDeterministically(
    flexible,
    pinned[0]?.act.coordinates ?? day.activities[0]?.coordinates,
  );

  // Place each flexible activity into earliest non-overlapping deterministic slot
  const occupied = pinned.map((p) => ({start: p.start, end: p.end}));
  const placed: ItineraryActivity[] = pinned.map((p) => p.act);
  const bufferMin = 15;

  for (const act of orderedFlexible) {
    const dur = Math.max(15, Math.min(480, act.durationMinutes || 90));
    occupied.sort((a, b) => a.start - b.start);

    let cursor = startMin;
    for (const block of occupied) {
      if (cursor + dur <= block.start - (cursor > startMin ? bufferMin : 0)) {
        break;
      }
      if (block.end + bufferMin > cursor) {
        cursor = block.end + bufferMin;
      }
    }

    const clampedStart = Math.min(22 * 60 + 30, cursor);
    const arrivalStr = formatMinutesToTime(clampedStart);
    const departureStr = computeDepartureTime(arrivalStr, dur);
    const assignedEnd = parseTimeToMinutes(departureStr) ?? clampedStart + dur;
    occupied.push({start: clampedStart, end: assignedEnd});
    placed.push({
      ...act,
      arrivalTime: arrivalStr,
      departureTime: departureStr,
      durationMinutes: dur,
    });
  }

  placed.sort((a, b) => (parseTimeToMinutes(a.arrivalTime) ?? 0) - (parseTimeToMinutes(b.arrivalTime) ?? 0));

  const pastWindow = placed.some((a) => (parseTimeToMinutes(a.departureTime) ?? 0) > endMin);
  return {
    activities: placed,
    note: `Day ${day.dayNumber} arranged via deterministic proximity sweep & non-overlapping slots (${pinned.length} locked preserved; not real road-traffic routing)${
      pastWindow ? ' — late evening overflow detected.' : '.'
    }`,
  };
}

export function optimizeTripSchedule(trip: TripItinerary): {
  days: ItineraryDay[];
  note: string;
} {
  let optimizedDaysCount = 0;
  let skippedLockedDays = 0;

  const nextDays = trip.days.map((day) => {
    if (day.locked) {
      skippedLockedDays += 1;
      return day;
    }
    const res = optimizeDaySchedule(day, trip.dailyStartTime, trip.dailyEndTime);
    optimizedDaysCount += 1;
    return {...day, activities: res.activities};
  });

  return {
    days: nextDays,
    note: `Deterministically optimized ${optimizedDaysCount} unlocked ${
      optimizedDaysCount === 1 ? 'day' : 'days'
    }${skippedLockedDays > 0 ? ` (${skippedLockedDays} locked day preserved)` : ''}. Real road travel times require explicit route verification.`,
  };
}

export function buildBreakActivity(
  kind: 'meal' | 'rest',
  day: ItineraryDay,
  afterActivity?: ItineraryActivity,
  customTitle?: string,
): Omit<ItineraryActivity, 'id'> {
  const baseCoord = afterActivity?.coordinates ??
    day.activities[0]?.coordinates ?? {lat: 20.5937, lng: 78.9629};
  const depMin = afterActivity ? parseTimeToMinutes(afterActivity.departureTime) : null;
  const arrivalMin = depMin !== null && depMin < 21 * 60 + 30 ? depMin + 10 : kind === 'meal' ? 13 * 60 : 15 * 60 + 30;
  const durationMinutes = kind === 'meal' ? 60 : 45;
  const arrivalTime = formatMinutesToTime(arrivalMin);
  const departureTime = computeDepartureTime(arrivalTime, durationMinutes);

  return {
    title:
      customTitle?.trim() ||
      (kind === 'meal' ? `Regional Meal Break · ${day.destinationName}` : `Quiet Rest Pause · ${day.destinationName}`),
    location: afterActivity?.location || day.destinationName,
    arrivalTime,
    departureTime,
    durationMinutes,
    estimatedExpenseInr: kind === 'meal' ? 450 : 0,
    category: kind === 'meal' ? 'Dining Break' : 'Rest & Recovery',
    notes:
      kind === 'meal'
        ? 'Planned lunch or dinner break to keep energy balanced.'
        : 'Buffer pause for tea, shade, or pacing between stops.',
    activityKind: kind,
    priority: 'normal',
    coordinates: {...baseCoord},
  };
}

export function getSuggestedNearbyPoolForDay(
  day: ItineraryDay,
  trip: TripItinerary,
): NearbyAttraction[] {
  const anchorCoord =
    day.activities[0]?.coordinates ??
    SAMPLE_DESTINATIONS.find((d) =>
      `${day.destinationName} ${trip.destinations.join(' ')}`.toLowerCase().includes(d.name.toLowerCase()),
    )?.coordinates ?? {lat: 17.385, lng: 78.4867};

  const curatedPool = getCuratedNearbyFallback(anchorCoord.lat, anchorCoord.lng);

  const matchingDest = SAMPLE_DESTINATIONS.find((d) =>
    `${day.destinationName} ${trip.destinations.join(' ')}`.toLowerCase().includes(d.name.toLowerCase()),
  );

  const highlightAttractions: NearbyAttraction[] = matchingDest
    ? [...matchingDest.highlights, ...matchingDest.nearbyAttractions].map((spot, idx) => ({
        id: `curated-spot:${matchingDest.id}:${idx}`,
        name: spot,
        formattedAddress: `${matchingDest.name}, ${matchingDest.state}, India`,
        lat: matchingDest.coordinates.lat + (idx - 1) * 0.014,
        lng: matchingDest.coordinates.lng + (idx % 2 === 0 ? 0.015 : -0.015),
        distanceKm: Number((2.4 + idx * 1.9).toFixed(1)),
        categoryLabel: matchingDest.category,
        matchedCategories: ['all', 'scenic_viewpoints'],
        types: ['tourist_attraction'],
        shortDescription: `Curated highlight in ${matchingDest.name}.`,
        estimatedVisitDurationLabel: '90 min',
        durationBucket: 'quick',
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${spot}, ${matchingDest.name}, India`,
        )}`,
        source: 'curated_demo',
      }))
    : [];

  const merged = [...highlightAttractions, ...curatedPool];
  const existingTitles = new Set(
    trip.days.flatMap((d) => d.activities.map((a) => a.title.trim().toLowerCase())),
  );

  return merged.filter((item) => !existingTitles.has(item.name.trim().toLowerCase()));
}

export function regenerateDaySchedule(
  day: ItineraryDay,
  trip: TripItinerary,
): {activities: ItineraryActivity[]; note: string} {
  if (day.locked) {
    return {
      activities: day.activities,
      note: `Day ${day.dayNumber} is locked — unlock it first to regenerate.`,
    };
  }

  const kept = day.activities.filter(
    (a) => a.locked || a.fixedTime || a.mandatory || a.priority === 'must_visit',
  );
  const pool = getSuggestedNearbyPoolForDay(day, trip);
  const startMin = parseTimeToMinutes(trip.dailyStartTime) ?? 8 * 60 + 30;
  const additionsNeeded = Math.max(1, 3 - kept.length);
  const added: ItineraryActivity[] = [];

  for (let i = 0; i < Math.min(additionsNeeded, pool.length); i++) {
    const spot = pool[i];
    const arrivalMin = startMin + i * 150;
    const arrStr = formatMinutesToTime(arrivalMin);
    const dur = 90;
    added.push({
      id: `regen_${Date.now().toString(36)}_${i}`,
      placeId: spot.id,
      title: spot.name,
      location: spot.formattedAddress,
      arrivalTime: arrStr,
      departureTime: computeDepartureTime(arrStr, dur),
      durationMinutes: dur,
      estimatedExpenseInr: spot.priceTier === 'free' ? 0 : 400,
      category: spot.categoryLabel || 'Attraction',
      notes: spot.shortDescription || `Curated suggestion around ${day.destinationName}.`,
      activityKind: 'attraction',
      priority: 'normal',
      googleMapsUrl: spot.googleMapsUrl,
      openingHours: spot.openingHours,
      openNow: spot.openNow,
      addedFrom: 'itinerary',
      addedAt: new Date().toISOString(),
      coordinates: {lat: spot.lat, lng: spot.lng},
    });
  }

  const combinedDay: ItineraryDay = {
    ...day,
    activities: [...kept, ...added],
  };
  const arranged = optimizeDaySchedule(combinedDay, trip.dailyStartTime, trip.dailyEndTime);
  return {
    activities: arranged.activities,
    note: `Regenerated Day ${day.dayNumber} with ${added.length} curated ${day.destinationName} suggestions while preserving ${kept.length} pinned stops.`,
  };
}

export async function verifyDayRoadRoutes(
  routesLib: RoutesLibLike | null,
  activities: ItineraryActivity[],
): Promise<{
  activities: ItineraryActivity[];
  verifiedCount: number;
  statusMessage: string;
}> {
  if (!routesLib || activities.length < 2) {
    return {
      activities,
      verifiedCount: 0,
      statusMessage: !routesLib
        ? 'Google Routes API is unavailable right now — route times remain unverified.'
        : 'Add at least two stops in this day to verify road travel segments.',
    };
  }

  let verifiedCount = 0;
  let quotaHit = false;
  let timedOut = false;
  const updated = activities.map((a) => ({...a}));
  const ROUTE_LEG_TIMEOUT_MS = 10_000;

  for (let i = 1; i < updated.length; i++) {
    const prev = updated[i - 1];
    const curr = updated[i];
    if (curr.travelDataSource === 'verified_route' && typeof curr.travelFromPrevKm === 'number') {
      verifiedCount += 1;
      continue;
    }
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    try {
      const routePromise = routesLib.Route.computeRoutes({
        origin: {lat: prev.coordinates.lat, lng: prev.coordinates.lng},
        destination: {lat: curr.coordinates.lat, lng: curr.coordinates.lng},
        travelMode: 'DRIVING',
        fields: ['distanceMeters', 'duration'],
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('ROUTE_TIMEOUT')), ROUTE_LEG_TIMEOUT_MS);
      });
      const res = await Promise.race([routePromise, timeoutPromise]);
      const route = res.routes?.[0];
      if (route && typeof route.distanceMeters === 'number') {
        const km = Number((route.distanceMeters / 1000).toFixed(1));
        let minutes = 15;
        if (typeof route.durationMillis === 'number') {
          minutes = Math.max(1, Math.round(route.durationMillis / 60000));
        } else if (typeof route.duration === 'string') {
          const secMatch = route.duration.match(/(\d+(?:\.\d+)?)s/);
          if (secMatch) minutes = Math.max(1, Math.round(Number(secMatch[1]) / 60));
        }
        updated[i] = {
          ...curr,
          travelFromPrevKm: km,
          travelFromPrevMinutes: minutes,
          travelDataSource: 'verified_route',
        };
        verifiedCount += 1;
      }
    } catch (err) {
      if (isQuotaLikeError(err)) {
        quotaHit = true;
        break;
      }
      if (err instanceof Error && err.message === 'ROUTE_TIMEOUT') {
        timedOut = true;
        break;
      }
    } finally {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
    }
  }

  return {
    activities: updated,
    verifiedCount,
    statusMessage: quotaHit
      ? 'Google Routes quota reached — showing verified results fetched so far; remaining segments stay unverified.'
      : timedOut
        ? 'Google Routes request timed out — showing verified legs retrieved so far; remaining segments stay unverified.'
        : verifiedCount > 0
          ? `Verified road travel distance & time for ${verifiedCount} route ${
              verifiedCount === 1 ? 'leg' : 'legs'
            }.`
          : 'No verified road route could be retrieved for these coordinates right now.',
  };
}

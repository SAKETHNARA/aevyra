import type {
  DuplicateItineraryMatch,
  ItineraryActivity,
  ItineraryPlaceCandidate,
  SchedulingWarning,
  TripItinerary,
} from '../../types';

export function normalizePlaceTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizePlaceId(value?: string): string {
  if (!value) return '';
  return value.replace(/^dest:/i, '').trim().toLowerCase();
}

const NON_INDIA_DESTINATIONS = new Set([
  'paris',
  'london',
  'new york',
  'nyc',
  'tokyo',
  'kyoto',
  'osaka',
  'dubai',
  'abu dhabi',
  'singapore',
  'bangkok',
  'phuket',
  'pattaya',
  'bali',
  'jakarta',
  'kuala lumpur',
  'malaysia',
  'thailand',
  'vietnam',
  'hanoi',
  'ho chi minh',
  'maldives',
  'male',
  'sri lanka',
  'colombo',
  'kandy',
  'nepal',
  'kathmandu',
  'pokhara',
  'bhutan',
  'thimphu',
  'paro',
  'switzerland',
  'zurich',
  'geneva',
  'interlaken',
  'italy',
  'rome',
  'venice',
  'milan',
  'florence',
  'france',
  'spain',
  'barcelona',
  'madrid',
  'germany',
  'berlin',
  'munich',
  'amsterdam',
  'netherlands',
  'europe',
  'usa',
  'united states',
  'america',
  'california',
  'los angeles',
  'san francisco',
  'las vegas',
  'chicago',
  'canada',
  'toronto',
  'vancouver',
  'australia',
  'sydney',
  'melbourne',
  'new zealand',
  'auckland',
  'queenstown',
  'uk',
  'united kingdom',
  'england',
  'scotland',
  'edinburgh',
  'japan',
  'china',
  'beijing',
  'shanghai',
  'hong kong',
  'south korea',
  'seoul',
  'turkey',
  'istanbul',
  'cappadocia',
  'egypt',
  'cairo',
  'greece',
  'athens',
  'santorini',
  'mykonos',
  'portugal',
  'lisbon',
  'austria',
  'vienna',
  'prague',
  'iceland',
  'norway',
  'sweden',
  'brazil',
  'mexico',
  'south africa',
  'cape town',
  'kenya',
  'mauritius',
  'seychelles',
  'qatar',
  'doha',
  'oman',
  'muscat',
  'saudi arabia',
  'riyadh',
  'pakistan',
  'lahore',
  'karachi',
  'islamabad',
  'bangladesh',
  'dhaka',
  'russia',
  'moscow',
  'uae',
  'united arab emirates',
]);

export function validateIndiaLocationInput(raw: string): {valid: boolean; reason?: string} {
  const cleaned = raw.trim();
  if (!cleaned) {
    return {valid: false, reason: 'Please enter a valid Indian city, town, or region.'};
  }
  if (cleaned.length < 2 || !/[a-zA-Z\u0900-\u097F\u0C00-\u0C7F]/.test(cleaned)) {
    return {valid: false, reason: 'Location name must contain letters (e.g., Jaipur, Coorg, Leh).'};
  }
  const normalized = cleaned
    .toLowerCase()
    .replace(/[^a-z\s,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const segments = normalized
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // If explicitly qualified with ", india", allow unless a non-India country/city is specified alone
  const explicitlyIndia = segments.some((s) => s === 'india' || s === 'bharat');

  for (const seg of segments) {
    if (NON_INDIA_DESTINATIONS.has(seg) && !explicitlyIndia) {
      return {
        valid: false,
        reason: `"${cleaned}" appears to be outside India. Aevyra currently supports destinations within India only.`,
      };
    }
  }

  if (!explicitlyIndia) {
    const tokens = normalized.split(' ');
    for (let i = 0; i < tokens.length; i++) {
      const uni = tokens[i];
      const bi = i + 1 < tokens.length ? `${tokens[i]} ${tokens[i + 1]}` : '';
      const tri = i + 2 < tokens.length ? `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}` : '';
      if (
        NON_INDIA_DESTINATIONS.has(uni) ||
        (bi && NON_INDIA_DESTINATIONS.has(bi)) ||
        (tri && NON_INDIA_DESTINATIONS.has(tri))
      ) {
        return {
          valid: false,
          reason: `"${cleaned}" appears to be outside India. Aevyra currently supports destinations within India only.`,
        };
      }
    }
  }

  return {valid: true};
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return hours * 60 + mins;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function computeDepartureTime(arrivalTime: string, durationMinutes: number): string {
  const startMin = parseTimeToMinutes(arrivalTime);
  if (startMin === null) return '11:30';
  const safeDur = Math.max(15, Math.min(720, Math.round(durationMinutes)));
  return formatMinutesToTime(startMin + safeDur);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export function addDaysToIso(startIso: string, dayOffset: number): string {
  const d = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return startIso;
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset);
  const year = next.getFullYear();
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function activityMatchesPlace(
  activity: Pick<ItineraryActivity, 'id' | 'placeId' | 'title'>,
  placeId: string,
  name?: string,
): boolean {
  const targetId = normalizePlaceId(placeId);
  if (targetId) {
    if (normalizePlaceId(activity.placeId) === targetId) return true;
    if (normalizePlaceId(activity.id) === targetId) return true;
  }
  if (name) {
    const normalizedName = normalizePlaceTitle(name);
    if (normalizedName && normalizePlaceTitle(activity.title) === normalizedName) {
      return true;
    }
  }
  return false;
}

export function detectDuplicatesInTrip(
  trip: TripItinerary | undefined,
  candidate: Pick<ItineraryPlaceCandidate, 'placeId' | 'name'>,
): DuplicateItineraryMatch[] {
  if (!trip) return [];
  const matches: DuplicateItineraryMatch[] = [];
  for (const day of trip.days) {
    for (const act of day.activities) {
      if (activityMatchesPlace(act, candidate.placeId, candidate.name)) {
        matches.push({
          tripId: trip.id,
          tripTitle: trip.title,
          dayNumber: day.dayNumber,
          dayTitle: day.title,
          activityId: act.id,
          arrivalTime: act.arrivalTime,
          departureTime: act.departureTime,
          mandatory: act.mandatory,
        });
      }
    }
  }
  return matches;
}

export function findAllPlaceOccurrences(
  trips: TripItinerary[],
  placeId: string,
  name?: string,
): DuplicateItineraryMatch[] {
  const matches: DuplicateItineraryMatch[] = [];
  for (const trip of trips) {
    matches.push(...detectDuplicatesInTrip(trip, {placeId, name: name || ''}));
  }
  return matches;
}

export function suggestOpenTimeSlot(
  activities: ItineraryActivity[],
  durationMinutes: number,
  dailyStartTime = '08:00',
  dailyEndTime = '21:00',
  ignoreActivityIds?: Set<string>,
): {arrivalTime: string; departureTime: string} | null {
  const windowStart = parseTimeToMinutes(dailyStartTime) ?? 8 * 60;
  const windowEnd = Math.max(windowStart + 60, parseTimeToMinutes(dailyEndTime) ?? 21 * 60);
  const safeDur = Math.max(15, Math.min(480, Math.round(durationMinutes)));

  const occupied = activities
    .filter((act) => !ignoreActivityIds?.has(act.id))
    .map((act) => {
      const s = parseTimeToMinutes(act.arrivalTime);
      const e = parseTimeToMinutes(act.departureTime);
      if (s === null) return null;
      const resolvedEnd = e !== null && e > s ? e : Math.min(23 * 60 + 59, s + (act.durationMinutes || 60));
      return {start: s, end: resolvedEnd};
    })
    .filter((interval): interval is {start: number; end: number} => interval !== null)
    .sort((a, b) => a.start - b.start);

  let cursor = windowStart;
  for (const slot of occupied) {
    if (cursor + safeDur <= slot.start) {
      return {
        arrivalTime: formatMinutesToTime(cursor),
        departureTime: formatMinutesToTime(cursor + safeDur),
      };
    }
    if (slot.end > cursor) {
      cursor = slot.end;
    }
  }

  if (cursor + safeDur <= windowEnd) {
    return {
      arrivalTime: formatMinutesToTime(cursor),
      departureTime: formatMinutesToTime(cursor + safeDur),
    };
  }

  // Try later evening before 22:30 if dailyEnd was earlier
  if (cursor + safeDur <= 22 * 60 + 30) {
    return {
      arrivalTime: formatMinutesToTime(cursor),
      departureTime: formatMinutesToTime(cursor + safeDur),
    };
  }

  return null;
}

function parseClockLabelToMinutes(raw: string): number | null {
  const cleaned = raw.trim().replace(/\u202f|\u00a0/g, ' ');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const mins = Number(match[2]);
  const period = match[3]?.toUpperCase();
  if (!Number.isInteger(hours) || !Number.isInteger(mins) || mins < 0 || mins > 59) return null;
  if (period) {
    if (hours < 1 || hours > 12) return null;
    if (period === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + mins;
}

export interface ParsedOpeningWindow {
  openMin: number;
  closeMin: number;
  is24Hours?: boolean;
  isClosed?: boolean;
}

export function parseOpeningHoursForDate(
  openingHours?: string[],
  dateIso?: string,
): ParsedOpeningWindow[] | null {
  if (!Array.isArray(openingHours) || openingHours.length === 0) return null;

  let targetWeekday = new Date().toLocaleDateString('en-US', {weekday: 'long'});
  if (dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    const parsedDate = new Date(`${dateIso}T12:00:00`);
    if (!Number.isNaN(parsedDate.getTime())) {
      targetWeekday = parsedDate.toLocaleDateString('en-US', {weekday: 'long'});
    }
  }

  const lowerWeekday = targetWeekday.toLowerCase();
  const shortWeekday = lowerWeekday.slice(0, 3);
  const line =
    openingHours.find((entry) => {
      const l = entry.trim().toLowerCase();
      return (
        l.startsWith(lowerWeekday) ||
        l.startsWith(`${shortWeekday}:`) ||
        l.startsWith(`${shortWeekday} `)
      );
    }) ??
    openingHours.find((entry) => /^(daily|every\s*day|all\s*days|mon\s*[–—-]\s*sun)/i.test(entry.trim())) ??
    null;

  if (!line) return null;

  const colonIdx = line.indexOf(':');
  const schedulePart = (colonIdx >= 0 ? line.slice(colonIdx + 1) : line).trim();
  if (!schedulePart) return null;

  if (/closed/i.test(schedulePart)) {
    return [{openMin: 0, closeMin: 0, isClosed: true}];
  }
  if (/open\s*24\s*hours/i.test(schedulePart)) {
    return [{openMin: 0, closeMin: 24 * 60, is24Hours: true}];
  }

  const windows: ParsedOpeningWindow[] = [];
  const parts = schedulePart.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeParts = part.split(/\s*[–—-]\s*|\s+to\s+/i);
    if (rangeParts.length !== 2) continue;
    let startStr = rangeParts[0].trim();
    const endStr = rangeParts[1].trim();
    const endMinParsed = parseClockLabelToMinutes(endStr);
    if (endMinParsed === null) continue;

    // Handle Google shorthand like "9:00 – 5:00 PM" or "1:00 – 5:00 PM" where AM/PM is omitted on start
    let openMin: number | null = null;
    if (!/(AM|PM)$/i.test(startStr)) {
      const endPeriod = endStr.match(/(AM|PM)$/i)?.[1]?.toUpperCase();
      if (endPeriod) {
        const samePeriodMin = parseClockLabelToMinutes(`${startStr} ${endPeriod}`);
        const altPeriod = endPeriod === 'PM' ? 'AM' : 'PM';
        const altPeriodMin = parseClockLabelToMinutes(`${startStr} ${altPeriod}`);
        if (samePeriodMin !== null && samePeriodMin < endMinParsed) {
          openMin = samePeriodMin;
        } else if (altPeriodMin !== null && altPeriodMin < endMinParsed) {
          openMin = altPeriodMin;
        } else {
          openMin = samePeriodMin ?? altPeriodMin;
        }
      } else {
        openMin = parseClockLabelToMinutes(startStr);
      }
    } else {
      openMin = parseClockLabelToMinutes(startStr);
    }

    let closeMin = endMinParsed;
    if (openMin === null) continue;
    if (closeMin <= openMin) {
      closeMin = Math.min(24 * 60 + closeMin, 24 * 60);
    }
    windows.push({openMin, closeMin});
  }

  return windows.length > 0 ? windows : null;
}

export function analyzeScheduling({
  trip,
  dayNumber,
  arrivalTime,
  durationMinutes,
  candidate,
  creatingNewDay,
  ignoreActivityId,
}: {
  trip: TripItinerary | undefined;
  dayNumber: number;
  arrivalTime: string;
  durationMinutes: number;
  candidate: Pick<ItineraryPlaceCandidate, 'openingHours' | 'openNow'>;
  creatingNewDay?: boolean;
  ignoreActivityId?: string;
}): SchedulingWarning[] {
  const warnings: SchedulingWarning[] = [];
  const startMin = parseTimeToMinutes(arrivalTime);
  if (startMin === null) return warnings;

  const safeDur = Math.max(15, Math.round(durationMinutes));
  const rawEndMin = startMin + safeDur;
  const endMin = Math.min(24 * 60, rawEndMin);

  if (rawEndMin > 24 * 60) {
    warnings.push({
      code: 'insufficient_time',
      severity: 'warning',
      title: 'Extends past midnight',
      message: `A ${safeDur}-minute visit starting at ${arrivalTime} crosses midnight. Consider starting earlier or moving to the next day.`,
    });
  }

  if (trip) {
    const tripSpanDays = diffDaysInclusive(trip.startDate, trip.endDate);
    if (tripSpanDays > 0 && dayNumber > tripSpanDays) {
      warnings.push({
        code: 'exceeds_trip_duration',
        severity: 'warning',
        title: 'Exceeds current trip date span',
        message: `Day ${dayNumber} extends beyond your ${tripSpanDays}-day trip (${trip.startDate} to ${trip.endDate}). You can extend the trip dates later in Plan Trip.`,
      });
    }

    const dailyEndMin = parseTimeToMinutes(trip.dailyEndTime);
    if (dailyEndMin !== null && rawEndMin > dailyEndMin && rawEndMin <= 24 * 60) {
      warnings.push({
        code: 'insufficient_time',
        severity: 'info',
        title: 'Past your preferred daily wrap-up time',
        message: `Ends at ${formatMinutesToTime(endMin)}, after your trip's ${trip.dailyEndTime} daily end target.`,
      });
    }

    const targetDay = creatingNewDay
      ? undefined
      : trip.days.find((d) => d.dayNumber === dayNumber);
    const ignoreSet = ignoreActivityId ? new Set([ignoreActivityId]) : undefined;

    if (targetDay) {
      const conflicts = targetDay.activities.filter((act) => {
        if (ignoreSet?.has(act.id)) return false;
        const aStart = parseTimeToMinutes(act.arrivalTime);
        const aEnd = parseTimeToMinutes(act.departureTime);
        if (aStart === null) return false;
        const resolvedEnd =
          aEnd !== null && aEnd > aStart ? aEnd : aStart + (act.durationMinutes || 60);
        return startMin < resolvedEnd && endMin > aStart;
      });

      if (conflicts.length > 0) {
        const suggestion = suggestOpenTimeSlot(
          targetDay.activities,
          safeDur,
          trip.dailyStartTime,
          trip.dailyEndTime,
          ignoreSet,
        );
        const conflictNames = conflicts.map((c) => `${c.title} (${c.arrivalTime}–${c.departureTime})`).join(', ');
        warnings.push({
          code: 'overlap',
          severity: 'warning',
          title: 'Overlaps with planned activity',
          message: `This time overlaps with ${conflictNames} on Day ${dayNumber}.`,
          suggestedArrivalTime: suggestion?.arrivalTime,
          suggestedDepartureTime: suggestion?.departureTime,
        });
      }
    }
  }

  // Opening hours conflict check (only when real hours exist)
  const targetDateIso =
    trip && trip.startDate ? addDaysToIso(trip.startDate, Math.max(0, dayNumber - 1)) : undefined;
  const parsedWindows = parseOpeningHoursForDate(candidate.openingHours, targetDateIso);

  if (parsedWindows && parsedWindows.length > 0) {
    if (parsedWindows.some((w) => w.isClosed)) {
      warnings.push({
        code: 'opening_hours',
        severity: 'warning',
        title: 'Closed on this day',
        message: `Published schedule indicates this place is closed on that day of the week.`,
      });
    } else if (!parsedWindows.some((w) => w.is24Hours)) {
      const fitsAnyWindow = parsedWindows.some(
        (w) => startMin >= w.openMin && rawEndMin <= w.closeMin,
      );
      if (!fitsAnyWindow) {
        const readable = parsedWindows
          .map((w) => `${formatMinutesToTime(w.openMin)}–${formatMinutesToTime(w.closeMin)}`)
          .join(', ');
        warnings.push({
          code: 'opening_hours',
          severity: 'warning',
          title: 'Outside published opening hours',
          message: `Published hours for this day are ${readable}. Your visit window (${arrivalTime}–${formatMinutesToTime(endMin)}) extends outside open hours.`,
        });
      }
    }
  }

  return warnings;
}

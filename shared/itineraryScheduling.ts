import {
  type Itinerary,
  type ItineraryDay,
  type ItineraryStop,
  type ItineraryTimeWindow,
  type PlaceCandidate,
  type RouteLeg,
  validateItinerary,
} from './tripPlannerContracts.ts';

const EARTH_RADIUS_KM = 6_371;
const DEFAULT_DAY_START = '08:00';
const DEFAULT_DAY_END = '20:30';
const DEFAULT_STRAIGHT_LINE_SPEED_KMH = 30;

export const ZERO_COST_ROUTING_POLICY = 'zero_cost_haversine_v1' as const;

export interface ItineraryCoordinate {
  lat: number;
  lon: number;
}

export type ItineraryCoordinatePool = ReadonlyArray<Pick<PlaceCandidate, 'id' | 'lat' | 'lon'>>;

export interface SchedulingRouteLeg extends RouteLeg {
  /** Always null until a separately verified road provider supplies this value. */
  verifiedRoadDistanceKm: null;
  /** Always null until a separately verified road provider supplies this value. */
  verifiedRoadDurationMin: null;
  routingPolicy: typeof ZERO_COST_ROUTING_POLICY;
  uncertainty: 'straight_line_only' | 'road_route_unavailable';
  estimateBasis: 'haversine_distance_and_assumed_speed' | 'no_route_available';
  assumedSpeedKmh: number | null;
}

export interface ZeroCostRoutingPolicy {
  id: typeof ZERO_COST_ROUTING_POLICY;
  costInr: 0;
  paidApiCallsAllowed: false;
  externalRoadRouting: 'disabled_by_default';
  note: string;
  createLeg: (
    fromStopId: string,
    toStopId: string,
    from: ItineraryCoordinate | null,
    to: ItineraryCoordinate | null,
  ) => SchedulingRouteLeg;
}

export interface ItineraryDayTotals {
  dayIndex: number;
  stopCount: number;
  visitDurationMin: number;
  estimatedTravelDurationMin: number;
  straightLineDistanceKm: number;
  unverifiedLegCount: number;
  scheduledEndMin: number | null;
  hasScheduleOverflow: boolean;
}

export interface ItineraryTripTotals {
  stopCount: number;
  visitDurationMin: number;
  estimatedTravelDurationMin: number;
  straightLineDistanceKm: number;
  unverifiedLegCount: number;
}

export interface ItineraryScheduleResult {
  itinerary: Itinerary;
  dayTotals: ItineraryDayTotals[];
  tripTotals: ItineraryTripTotals;
  routingPolicy: typeof ZERO_COST_ROUTING_POLICY;
}

export interface ItineraryScheduleOptions {
  dayStartTime?: string;
  dayEndTime?: string;
  straightLineSpeedKmh?: number;
}

export interface ItineraryStopUpdate {
  notes?: string[];
  visitDurationMin?: number;
}

export class ItinerarySchedulingError extends Error {
  readonly code = 'INVALID_ITINERARY_SCHEDULE' as const;

  constructor(message: string) {
    super(message);
    this.name = 'ItinerarySchedulingError';
  }
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function finiteCoordinate(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function parseClock(value: string | undefined, fallback: string): number {
  const raw = value ?? fallback;
  if (!/^\d{2}:\d{2}$/.test(raw)) return parseClock(fallback, fallback);
  const [hours, minutes] = raw.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59) return parseClock(fallback, fallback);
  return hours * 60 + minutes;
}

function formatClock(totalMinutes: number): string {
  const safe = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function validSpeed(value: number | undefined): number {
  if (value === undefined) return DEFAULT_STRAIGHT_LINE_SPEED_KMH;
  if (!Number.isFinite(value) || value <= 0 || value > 200) {
    throw new ItinerarySchedulingError('Straight-line speed must be between 0 and 200 km/h.');
  }
  return value;
}

export function calculateHaversineDistanceKm(from: ItineraryCoordinate, to: ItineraryCoordinate): number {
  const fromLat = finiteCoordinate(from.lat, -90, 90);
  const fromLon = finiteCoordinate(from.lon, -180, 180);
  const toLat = finiteCoordinate(to.lat, -90, 90);
  const toLon = finiteCoordinate(to.lon, -180, 180);
  if (fromLat === null || fromLon === null || toLat === null || toLon === null) {
    throw new ItinerarySchedulingError('Both route coordinates must be finite geographic coordinates.');
  }
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const deltaLat = toRadians(toLat - fromLat);
  const deltaLon = toRadians(toLon - fromLon);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(deltaLon / 2) ** 2;
  return round(EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 3);
}

export function createHaversineRouteLeg(
  fromStopId: string,
  toStopId: string,
  from: ItineraryCoordinate,
  to: ItineraryCoordinate,
  speedKmh = DEFAULT_STRAIGHT_LINE_SPEED_KMH,
): SchedulingRouteLeg {
  const speed = validSpeed(speedKmh);
  const distanceKm = calculateHaversineDistanceKm(from, to);
  return {
    fromStopId,
    toStopId,
    mode: 'straight_line',
    distanceKm,
    durationMin: distanceKm === 0 ? 0 : Math.max(1, Math.round(distanceKm / speed * 60)),
    source: 'haversine_estimate',
    isEstimate: true,
    verifiedRoadDistanceKm: null,
    verifiedRoadDurationMin: null,
    routingPolicy: ZERO_COST_ROUTING_POLICY,
    uncertainty: 'straight_line_only',
    estimateBasis: 'haversine_distance_and_assumed_speed',
    assumedSpeedKmh: speed,
  };
}

export function createUnverifiedRouteLeg(fromStopId: string, toStopId: string): SchedulingRouteLeg {
  return {
    fromStopId,
    toStopId,
    mode: 'unknown',
    distanceKm: null,
    durationMin: null,
    source: 'unverified',
    isEstimate: true,
    verifiedRoadDistanceKm: null,
    verifiedRoadDurationMin: null,
    routingPolicy: ZERO_COST_ROUTING_POLICY,
    uncertainty: 'road_route_unavailable',
    estimateBasis: 'no_route_available',
    assumedSpeedKmh: null,
  };
}

export function createZeroCostRoutingPolicy(options: {straightLineSpeedKmh?: number} = {}): ZeroCostRoutingPolicy {
  const speed = validSpeed(options.straightLineSpeedKmh);
  return {
    id: ZERO_COST_ROUTING_POLICY,
    costInr: 0,
    paidApiCallsAllowed: false,
    externalRoadRouting: 'disabled_by_default',
    note: 'Only deterministic straight-line estimates are enabled; road distance and road ETA remain unverified.',
    createLeg: (fromStopId, toStopId, from, to) => from && to
      ? createHaversineRouteLeg(fromStopId, toStopId, from, to, speed)
      : createUnverifiedRouteLeg(fromStopId, toStopId),
  };
}

function assertItinerary(value: Itinerary): Itinerary {
  // Existing route legs may be stale after an edit. Validate the structural
  // itinerary contract, then let this module rebuild every leg below.
  if (!validateItinerary({...value, routeLegs: []})) throw new ItinerarySchedulingError('Itinerary does not satisfy the Stage 1 contract.');
  if (value.days.length < 1) throw new ItinerarySchedulingError('An itinerary must retain at least one day.');
  return value;
}

function cloneItinerary(value: Itinerary): Itinerary {
  return {
    ...value,
    days: value.days.map((day) => ({...day, stopIds: [...day.stopIds], mealWindows: day.mealWindows.map((window) => ({...window})), notes: [...day.notes]})),
    stops: value.stops.map((stop) => ({...stop, notes: [...stop.notes], sourceIds: [...stop.sourceIds], timeWindow: stop.timeWindow ? {...stop.timeWindow} : null, mealWindow: stop.mealWindow ? {...stop.mealWindow} : null})),
    routeLegs: value.routeLegs.map((leg) => ({...leg})),
  };
}

function normalizeDaysAndStops(itinerary: Itinerary, dayStopIds: string[][]): Itinerary {
  const stopById = new Map(itinerary.stops.map((stop) => [stop.id, stop]));
  const seen = new Set<string>();
  const stops: ItineraryStop[] = [];
  const days: ItineraryDay[] = itinerary.days.map((day, dayOffset) => {
    const dayIndex = dayOffset + 1;
    const stopIds = dayStopIds[dayOffset] ?? [];
    const normalizedStopIds: string[] = [];
    stopIds.forEach((stopId, orderOffset) => {
      const stop = stopById.get(stopId);
      if (!stop || seen.has(stopId)) throw new ItinerarySchedulingError('Stop IDs must be unique and reference existing stops.');
      seen.add(stopId);
      normalizedStopIds.push(stopId);
      stops.push({...stop, dayIndex, order: orderOffset + 1});
    });
    return {...day, dayIndex, stopIds: normalizedStopIds};
  });
  if (seen.size !== itinerary.stops.length) throw new ItinerarySchedulingError('Every itinerary stop must belong to exactly one day.');
  return {...itinerary, days, stops, routeLegs: []};
}

function coordinatesById(pool: ItineraryCoordinatePool): Map<string, ItineraryCoordinate> {
  const result = new Map<string, ItineraryCoordinate>();
  for (const item of pool) {
    const lat = finiteCoordinate(item.lat, -90, 90);
    const lon = finiteCoordinate(item.lon, -180, 180);
    if (lat !== null && lon !== null) result.set(item.id, {lat, lon});
  }
  return result;
}

function scheduleDay(day: ItineraryDay, stops: ItineraryStop[], legs: SchedulingRouteLeg[], options: Required<ItineraryScheduleOptions>): {day: ItineraryDay; stops: ItineraryStop[]; totals: ItineraryDayTotals} {
  const dayStart = parseClock(options.dayStartTime, DEFAULT_DAY_START);
  const dayEnd = parseClock(options.dayEndTime, DEFAULT_DAY_END);
  let cursor = dayStart;
  let previousStopId: string | null = null;
  let estimatedTravelDurationMin = 0;
  let straightLineDistanceKm = 0;
  let unverifiedLegCount = 0;
  const nextStops = stops.map((stop) => {
    if (previousStopId) {
      const leg = legs.find((item) => item.fromStopId === previousStopId && item.toStopId === stop.id);
      if (leg?.durationMin !== null && leg?.durationMin !== undefined) {
        cursor += leg.durationMin;
        estimatedTravelDurationMin += leg.durationMin;
      }
      if (leg?.distanceKm !== null && leg?.distanceKm !== undefined) straightLineDistanceKm += leg.distanceKm;
      if (leg?.uncertainty === 'road_route_unavailable') unverifiedLegCount += 1;
    }
    const duration = Math.max(1, Math.round(stop.visitDurationMin));
    const start = cursor;
    const end = cursor + duration;
    cursor = end;
    previousStopId = stop.id;
    const timeWindow: ItineraryTimeWindow | null = end <= 23 * 60 + 59
      ? {start: formatClock(start), end: formatClock(end)}
      : null;
    return {...stop, timeWindow};
  });
  const visitDurationMin = nextStops.reduce((sum, stop) => sum + stop.visitDurationMin, 0);
  return {
    day: {...day, stopIds: nextStops.map((stop) => stop.id)},
    stops: nextStops,
    totals: {
      dayIndex: day.dayIndex,
      stopCount: nextStops.length,
      visitDurationMin,
      estimatedTravelDurationMin,
      straightLineDistanceKm: round(straightLineDistanceKm, 3),
      unverifiedLegCount,
      scheduledEndMin: nextStops.length > 0 && cursor <= 23 * 60 + 59 ? cursor : nextStops.length > 0 ? null : dayStart,
      hasScheduleOverflow: nextStops.some((stop) => stop.timeWindow === null) || cursor > dayEnd,
    },
  };
}

export function recomputeItinerarySchedule(
  rawItinerary: Itinerary,
  candidatePool: ItineraryCoordinatePool,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  const normalized = normalizeDaysAndStops(itinerary, itinerary.days.map((day) => [...day.stopIds]));
  const policy = createZeroCostRoutingPolicy({straightLineSpeedKmh: options.straightLineSpeedKmh});
  const coordinates = coordinatesById(candidatePool);
  const legs: SchedulingRouteLeg[] = [];
  const nextStopsByDay: ItineraryStop[][] = [];

  for (const day of normalized.days) {
    const dayStops = normalized.stops.filter((stop) => stop.dayIndex === day.dayIndex).sort((a, b) => a.order - b.order);
    for (let index = 1; index < dayStops.length; index += 1) {
      const from = dayStops[index - 1];
      const to = dayStops[index];
      legs.push(policy.createLeg(
        from.id,
        to.id,
        from.placeCandidateId ? coordinates.get(from.placeCandidateId) ?? null : null,
        to.placeCandidateId ? coordinates.get(to.placeCandidateId) ?? null : null,
      ));
    }
    nextStopsByDay.push(dayStops);
  }

  const optionsWithDefaults: Required<ItineraryScheduleOptions> = {
    dayStartTime: options.dayStartTime ?? DEFAULT_DAY_START,
    dayEndTime: options.dayEndTime ?? DEFAULT_DAY_END,
    straightLineSpeedKmh: options.straightLineSpeedKmh ?? DEFAULT_STRAIGHT_LINE_SPEED_KMH,
  };
  const dayTotals: ItineraryDayTotals[] = [];
  const scheduledStops: ItineraryStop[] = [];
  const scheduledDays = normalized.days.map((day, index) => {
    const scheduled = scheduleDay(day, nextStopsByDay[index], legs, optionsWithDefaults);
    dayTotals.push(scheduled.totals);
    scheduledStops.push(...scheduled.stops);
    return scheduled.day;
  });
  const tripTotals = dayTotals.reduce<ItineraryTripTotals>((totals, day) => ({
    stopCount: totals.stopCount + day.stopCount,
    visitDurationMin: totals.visitDurationMin + day.visitDurationMin,
    estimatedTravelDurationMin: totals.estimatedTravelDurationMin + day.estimatedTravelDurationMin,
    straightLineDistanceKm: round(totals.straightLineDistanceKm + day.straightLineDistanceKm, 3),
    unverifiedLegCount: totals.unverifiedLegCount + day.unverifiedLegCount,
  }), {stopCount: 0, visitDurationMin: 0, estimatedTravelDurationMin: 0, straightLineDistanceKm: 0, unverifiedLegCount: 0});

  return {
    itinerary: {...normalized, days: scheduledDays, stops: scheduledStops, routeLegs: legs},
    dayTotals,
    tripTotals,
    routingPolicy: ZERO_COST_ROUTING_POLICY,
  };
}

function dayStopIds(itinerary: Itinerary): string[][] {
  return itinerary.days.map((day) => [...day.stopIds]);
}

export function addStopToDay(
  rawItinerary: Itinerary,
  dayIndex: number,
  stop: ItineraryStop,
  candidatePool: ItineraryCoordinatePool,
  targetIndex?: number,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  const dayOffset = itinerary.days.findIndex((day) => day.dayIndex === dayIndex);
  if (dayOffset < 0) throw new ItinerarySchedulingError(`Day ${dayIndex} does not exist.`);
  if (itinerary.stops.some((item) => item.id === stop.id)) throw new ItinerarySchedulingError(`Stop ${stop.id} already exists.`);
  const next = dayStopIds(itinerary);
  const insertAt = targetIndex === undefined ? next[dayOffset].length : targetIndex;
  if (!Number.isInteger(insertAt) || insertAt < 0 || insertAt > next[dayOffset].length) throw new ItinerarySchedulingError('Target stop index is invalid.');
  next[dayOffset].splice(insertAt, 0, stop.id);
  return recomputeItinerarySchedule({
    ...itinerary,
    stops: [...itinerary.stops, stop],
    days: itinerary.days.map((day, index) => ({...day, stopIds: next[index]})),
  }, candidatePool, options);
}

export function removeStop(
  rawItinerary: Itinerary,
  stopId: string,
  candidatePool: ItineraryCoordinatePool,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  if (!itinerary.stops.some((stop) => stop.id === stopId)) throw new ItinerarySchedulingError(`Stop ${stopId} does not exist.`);
  const next = itinerary.days.map((day) => day.stopIds.filter((id) => id !== stopId));
  return recomputeItinerarySchedule({...itinerary, stops: itinerary.stops.filter((stop) => stop.id !== stopId), days: itinerary.days.map((day, index) => ({...day, stopIds: next[index]}))}, candidatePool, options);
}

export function reorderStopsWithinDay(
  rawItinerary: Itinerary,
  dayIndex: number,
  fromIndex: number,
  toIndex: number,
  candidatePool: ItineraryCoordinatePool,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  const dayOffset = itinerary.days.findIndex((day) => day.dayIndex === dayIndex);
  if (dayOffset < 0) throw new ItinerarySchedulingError(`Day ${dayIndex} does not exist.`);
  const next = dayStopIds(itinerary);
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= next[dayOffset].length || toIndex >= next[dayOffset].length) {
    throw new ItinerarySchedulingError('Stop reorder indexes are invalid.');
  }
  const [moved] = next[dayOffset].splice(fromIndex, 1);
  next[dayOffset].splice(toIndex, 0, moved);
  return recomputeItinerarySchedule({...itinerary, days: itinerary.days.map((day, index) => ({...day, stopIds: next[index]}))}, candidatePool, options);
}

export function moveStopAcrossDays(
  rawItinerary: Itinerary,
  stopId: string,
  fromDayIndex: number,
  toDayIndex: number,
  candidatePool: ItineraryCoordinatePool,
  targetIndex?: number,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  const fromOffset = itinerary.days.findIndex((day) => day.dayIndex === fromDayIndex);
  const toOffset = itinerary.days.findIndex((day) => day.dayIndex === toDayIndex);
  if (fromOffset < 0 || toOffset < 0) throw new ItinerarySchedulingError('Source or target day does not exist.');
  const next = dayStopIds(itinerary);
  const currentIndex = next[fromOffset].indexOf(stopId);
  if (currentIndex < 0) throw new ItinerarySchedulingError(`Stop ${stopId} is not in source day ${fromDayIndex}.`);
  const [moved] = next[fromOffset].splice(currentIndex, 1);
  const insertAt = targetIndex === undefined ? next[toOffset].length : targetIndex;
  if (!Number.isInteger(insertAt) || insertAt < 0 || insertAt > next[toOffset].length) throw new ItinerarySchedulingError('Target stop index is invalid.');
  next[toOffset].splice(insertAt, 0, moved);
  return recomputeItinerarySchedule({...itinerary, days: itinerary.days.map((day, index) => ({...day, stopIds: next[index]}))}, candidatePool, options);
}

export function updateStopDetails(
  rawItinerary: Itinerary,
  stopId: string,
  update: ItineraryStopUpdate,
  candidatePool: ItineraryCoordinatePool,
  options: ItineraryScheduleOptions = {},
): ItineraryScheduleResult {
  const itinerary = cloneItinerary(assertItinerary(rawItinerary));
  const target = itinerary.stops.find((stop) => stop.id === stopId);
  if (!target) throw new ItinerarySchedulingError(`Stop ${stopId} does not exist.`);
  if (update.notes !== undefined && (!Array.isArray(update.notes) || update.notes.some((note) => typeof note !== 'string'))) throw new ItinerarySchedulingError('Stop notes must be a string array.');
  if (update.visitDurationMin !== undefined && (!Number.isInteger(update.visitDurationMin) || update.visitDurationMin < 1 || update.visitDurationMin > 1_440)) throw new ItinerarySchedulingError('Visit duration must be between 1 and 1440 minutes.');
  const stops = itinerary.stops.map((stop) => stop.id === stopId
    ? {...stop, notes: update.notes ? [...update.notes] : stop.notes, visitDurationMin: update.visitDurationMin ?? stop.visitDurationMin, isUserEdited: true}
    : stop);
  return recomputeItinerarySchedule({...itinerary, stops}, candidatePool, options);
}

// Descriptive aliases for callers that prefer operation-oriented names.
export const addItineraryStop = addStopToDay;
export const removeItineraryStop = removeStop;
export const moveItineraryStopAcrossDays = moveStopAcrossDays;
export const updateItineraryStop = updateStopDetails;

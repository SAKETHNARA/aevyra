/**
 * Stage 1 F5 contracts.
 *
 * These contracts are intentionally provider-neutral. They describe explicit
 * uncertainty and provenance without introducing a new API client, store, or
 * persistence dependency.
 */

export const TRIP_PLANNER_SCHEMA_VERSION = 'f5.stage1.v1' as const;
export const TRIP_PLANNER_CURRENCY = 'INR' as const;

export type TripPlannerCurrency = typeof TRIP_PLANNER_CURRENCY;
export type PlaceCandidateSource = 'nominatim' | 'overpass' | 'manual';
export type RouteMode = 'road' | 'straight_line' | 'unknown';
export type RouteSource = 'osrm_or_policy_pending' | 'haversine_estimate' | 'unverified';
export type PlannerProvider = 'groq' | 'gemini' | 'deterministic_fallback';
export type ItineraryProvenance = PlaceCandidateSource | 'deterministic_fallback' | 'ai';

export interface TripDates {
  startDate: string;
  endDate: string;
}

export interface TripRequest {
  origin: string;
  destinationOrRegion: string;
  dates?: TripDates | null;
  durationDays: number;
  travellersCount: number;
  interests: string[];
  travelStyle: string;
  transportPreference: string;
  budgetPerPersonInr?: number | null;
  currency: TripPlannerCurrency;
  /** Missing inputs must be named rather than silently invented. */
  missingFields: string[];
}

export interface PlaceCandidate {
  id: string;
  source: PlaceCandidateSource;
  sourceId: string;
  name: string;
  lat: number;
  lon: number;
  category: string;
  attribution: string;
  verifiedHours: string | null;
  estimatedTicketInr: number | null;
  /** 0 means unknown; 1 means highest confidence. */
  confidence: number;
}

export interface ItineraryTimeWindow {
  start: string;
  end: string;
}

export interface ItineraryStop {
  id: string;
  placeCandidateId: string | null;
  name: string;
  dayIndex: number;
  order: number;
  timeWindow: ItineraryTimeWindow | null;
  mealWindow: ItineraryTimeWindow | null;
  visitDurationMin: number;
  notes: string[];
  isUserEdited: boolean;
  provenance: ItineraryProvenance;
  sourceIds: string[];
}

export interface ItineraryDay {
  dayIndex: number;
  title: string;
  stopIds: string[];
  timeWindow: ItineraryTimeWindow | null;
  mealWindows: ItineraryTimeWindow[];
  notes: string[];
}

export interface Itinerary {
  title: string;
  days: ItineraryDay[];
  stops: ItineraryStop[];
  routeLegs: RouteLeg[];
}

export interface RouteLeg {
  fromStopId: string;
  toStopId: string;
  mode: RouteMode;
  distanceKm: number | null;
  durationMin: number | null;
  source: RouteSource;
  isEstimate: boolean;
}

export interface BudgetValue {
  amountInr: number | null;
  isEstimate: boolean;
  sourceIds: string[];
}

export type BudgetCategory = 'transport' | 'accommodation' | 'food' | 'activities' | 'contingency';

export interface BudgetEstimate {
  transport: BudgetValue;
  accommodation: BudgetValue;
  food: BudgetValue;
  activities: BudgetValue;
  contingency: BudgetValue;
  perPersonInr: BudgetValue;
  groupTotalInr: BudgetValue;
  assumptions: string[];
  missingPriceCategories: BudgetCategory[];
  disclaimer: string;
}

export interface AiPlannerEnvelope {
  schemaVersion: string;
  provider: PlannerProvider;
  groundedPlaceIds: string[];
  itinerary: Itinerary;
  warnings: string[];
}

const MAX_TEXT = 240;
const MAX_ITEMS = 60;
const MAX_STOPS = 500;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MISSING_BUDGET_FIELD = 'budgetPerPersonInr';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function text(value: unknown, maxLength = MAX_TEXT): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim().slice(0, maxLength);
}

function stringList(value: unknown, maxItems = MAX_ITEMS): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const result = value.map((item) => text(item)).filter((item): item is string => Boolean(item));
  return result.length === value.length && new Set(result).size === result.length ? result : null;
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function positiveInteger(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max ? value : null;
}

function validIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return parsed.toISOString().slice(0, 10) === value;
}

function validTimeWindow(value: unknown): ItineraryTimeWindow | null {
  if (value === null) return null;
  if (!isRecord(value) || typeof value.start !== 'string' || typeof value.end !== 'string') return null;
  if (!CLOCK_PATTERN.test(value.start) || !CLOCK_PATTERN.test(value.end) || value.end < value.start) return null;
  return {start: value.start, end: value.end};
}

function validDates(value: unknown): TripDates | null {
  if (!isRecord(value) || !validIsoDate(value.startDate) || !validIsoDate(value.endDate)) return null;
  return value.endDate >= value.startDate ? {startDate: value.startDate, endDate: value.endDate} : null;
}

function validSourceIds(value: unknown): string[] | null {
  return stringList(value, MAX_ITEMS);
}

function validBudgetValue(value: unknown): BudgetValue | null {
  if (!isRecord(value) || typeof value.isEstimate !== 'boolean') return null;
  const amountInr = value.amountInr === null ? null : nonNegativeNumber(value.amountInr);
  const sourceIds = validSourceIds(value.sourceIds);
  if (amountInr === null && value.amountInr !== null) return null;
  if (!sourceIds || amountInr === null && !value.isEstimate) return null;
  return {amountInr, isEstimate: value.isEstimate, sourceIds};
}

function validPlaceCandidateId(value: unknown): string | null {
  if (value === null) return null;
  return text(value, 160);
}

export function validateTripRequest(value: unknown): TripRequest | null {
  if (!isRecord(value)) return null;
  const origin = text(value.origin);
  const destinationOrRegion = text(value.destinationOrRegion);
  const durationDays = positiveInteger(value.durationDays, 60);
  const travellersCount = positiveInteger(value.travellersCount, 100);
  const interests = stringList(value.interests, 20);
  const travelStyle = text(value.travelStyle, 80);
  const transportPreference = text(value.transportPreference, 80);
  const missingFields = stringList(value.missingFields, 30);
  const dates = value.dates === undefined || value.dates === null ? null : validDates(value.dates);
  const budgetPerPersonInr = value.budgetPerPersonInr === undefined || value.budgetPerPersonInr === null
    ? null
    : nonNegativeNumber(value.budgetPerPersonInr);

  if (!origin || !destinationOrRegion || !durationDays || !travellersCount || !interests || !travelStyle || !transportPreference || !missingFields) return null;
  if (value.dates !== undefined && value.dates !== null && !dates) return null;
  if (value.budgetPerPersonInr !== undefined && value.budgetPerPersonInr !== null && budgetPerPersonInr === null) return null;
  if (value.currency !== undefined && value.currency !== TRIP_PLANNER_CURRENCY) return null;
  if (dates === null && !missingFields.includes('dates')) return null;
  if (budgetPerPersonInr === null && !missingFields.includes(MISSING_BUDGET_FIELD)) return null;
  if (dates !== null && missingFields.includes('dates')) return null;
  if (budgetPerPersonInr !== null && missingFields.includes(MISSING_BUDGET_FIELD)) return null;

  return {
    origin,
    destinationOrRegion,
    dates,
    durationDays,
    travellersCount,
    interests,
    travelStyle,
    transportPreference,
    budgetPerPersonInr,
    currency: TRIP_PLANNER_CURRENCY,
    missingFields,
  };
}

export function validatePlaceCandidate(value: unknown): PlaceCandidate | null {
  if (!isRecord(value)) return null;
  if (!hasOwn(value, 'verifiedHours') || !hasOwn(value, 'estimatedTicketInr')) return null;
  const id = text(value.id, 160);
  const source = value.source === 'nominatim' || value.source === 'overpass' || value.source === 'manual' ? value.source : null;
  const sourceId = text(value.sourceId, 160);
  const name = text(value.name);
  const category = text(value.category, 100);
  const attribution = text(value.attribution, 240);
  const lat = typeof value.lat === 'number' && Number.isFinite(value.lat) && value.lat >= -90 && value.lat <= 90 ? value.lat : null;
  const lon = typeof value.lon === 'number' && Number.isFinite(value.lon) && value.lon >= -180 && value.lon <= 180 ? value.lon : null;
  const verifiedHours = value.verifiedHours === null ? null : text(value.verifiedHours, 240);
  const estimatedTicketInr = value.estimatedTicketInr === null ? null : nonNegativeNumber(value.estimatedTicketInr);
  const confidence = typeof value.confidence === 'number' && Number.isFinite(value.confidence) && value.confidence >= 0 && value.confidence <= 1 ? value.confidence : null;
  if (!id || !source || !sourceId || !name || !category || !attribution || lat === null || lon === null || confidence === null) return null;
  if (value.verifiedHours !== null && value.verifiedHours !== undefined && verifiedHours === null) return null;
  if (value.estimatedTicketInr !== null && value.estimatedTicketInr !== undefined && estimatedTicketInr === null) return null;
  return {id, source, sourceId, name, lat, lon, category, attribution, verifiedHours, estimatedTicketInr, confidence};
}

function validateItineraryStop(value: unknown): ItineraryStop | null {
  if (!isRecord(value)) return null;
  if (!hasOwn(value, 'placeCandidateId') || !hasOwn(value, 'timeWindow') || !hasOwn(value, 'mealWindow')) return null;
  const id = text(value.id, 160);
  const placeCandidateId = validPlaceCandidateId(value.placeCandidateId);
  const name = text(value.name);
  const dayIndex = positiveInteger(value.dayIndex, 60);
  const order = positiveInteger(value.order, MAX_STOPS);
  const visitDurationMin = positiveInteger(value.visitDurationMin, 1440);
  const notes = stringList(value.notes, 20);
  const provenance = ['nominatim', 'overpass', 'manual', 'deterministic_fallback', 'ai'].includes(String(value.provenance))
    ? value.provenance as ItineraryProvenance : null;
  const sourceIds = validSourceIds(value.sourceIds);
  const timeWindow = validTimeWindow(value.timeWindow);
  const mealWindow = validTimeWindow(value.mealWindow);
  if (!id || !name || !dayIndex || !order || !visitDurationMin || !notes || !provenance || !sourceIds || typeof value.isUserEdited !== 'boolean') return null;
  if (value.timeWindow !== null && value.timeWindow !== undefined && !timeWindow) return null;
  if (value.mealWindow !== null && value.mealWindow !== undefined && !mealWindow) return null;
  if (sourceIds.length === 0) return null;
  return {id, placeCandidateId, name, dayIndex, order, timeWindow, mealWindow, visitDurationMin, notes, isUserEdited: value.isUserEdited, provenance, sourceIds};
}

function validateItineraryDay(value: unknown): ItineraryDay | null {
  if (!isRecord(value)) return null;
  if (!hasOwn(value, 'timeWindow') || !hasOwn(value, 'mealWindows')) return null;
  const dayIndex = positiveInteger(value.dayIndex, 60);
  const title = text(value.title);
  const stopIds = stringList(value.stopIds, MAX_STOPS);
  const mealWindowsRaw = Array.isArray(value.mealWindows) ? value.mealWindows : null;
  const mealWindows = mealWindowsRaw?.map(validTimeWindow);
  const notes = stringList(value.notes, 20);
  const timeWindow = validTimeWindow(value.timeWindow);
  if (!dayIndex || !title || !stopIds || !mealWindows || mealWindows.some((window) => window === null) || !notes) return null;
  if (value.timeWindow !== null && value.timeWindow !== undefined && !timeWindow) return null;
  return {dayIndex, title, stopIds, timeWindow, mealWindows: mealWindows as ItineraryTimeWindow[], notes};
}

function validateRouteLegValue(value: unknown, stopIds: Set<string>): RouteLeg | null {
  if (!isRecord(value)) return null;
  if (!hasOwn(value, 'distanceKm') || !hasOwn(value, 'durationMin')) return null;
  const fromStopId = text(value.fromStopId, 160);
  const toStopId = text(value.toStopId, 160);
  const mode = value.mode === 'road' || value.mode === 'straight_line' || value.mode === 'unknown' ? value.mode : null;
  const source = value.source === 'osrm_or_policy_pending' || value.source === 'haversine_estimate' || value.source === 'unverified' ? value.source : null;
  const distanceKm = value.distanceKm === null ? null : nonNegativeNumber(value.distanceKm);
  const durationMin = value.durationMin === null ? null : nonNegativeNumber(value.durationMin);
  if (!fromStopId || !toStopId || fromStopId === toStopId || !stopIds.has(fromStopId) || !stopIds.has(toStopId) || !mode || !source || typeof value.isEstimate !== 'boolean') return null;
  if (value.distanceKm !== null && value.distanceKm !== undefined && distanceKm === null) return null;
  if (value.durationMin !== null && value.durationMin !== undefined && durationMin === null) return null;
  if (mode === 'straight_line' && (source !== 'haversine_estimate' || !value.isEstimate)) return null;
  if (source === 'haversine_estimate' && mode !== 'straight_line') return null;
  if (source === 'unverified' && !value.isEstimate) return null;
  return {fromStopId, toStopId, mode, distanceKm, durationMin, source, isEstimate: value.isEstimate};
}

export function validateItinerary(value: unknown, groundedPlaceIds?: ReadonlySet<string>): Itinerary | null {
  if (!isRecord(value) || !text(value.title)) return null;
  const rawDays = Array.isArray(value.days) ? value.days : null;
  const rawStops = Array.isArray(value.stops) ? value.stops : null;
  const rawLegs = Array.isArray(value.routeLegs) ? value.routeLegs : null;
  if (!rawDays || !rawStops || !rawLegs || rawDays.length < 1 || rawDays.length > 60 || rawStops.length > MAX_STOPS) return null;
  const days = rawDays.map(validateItineraryDay);
  const stops = rawStops.map(validateItineraryStop);
  if (days.some((day) => day === null) || stops.some((stop) => stop === null)) return null;
  const typedDays = days as ItineraryDay[];
  const typedStops = stops as ItineraryStop[];
  const stopIds = new Set<string>();
  const dayIndexes = new Set<number>();
  for (const day of typedDays) {
    if (dayIndexes.has(day.dayIndex)) return null;
    dayIndexes.add(day.dayIndex);
    for (const stopId of day.stopIds) {
      if (stopIds.has(stopId)) return null;
      stopIds.add(stopId);
    }
  }
  if (stopIds.size !== typedStops.length || typedStops.some((stop) => !stopIds.has(stop.id) || !dayIndexes.has(stop.dayIndex))) return null;
  if (new Set(typedStops.map((stop) => stop.id)).size !== typedStops.length) return null;
  for (const stop of typedStops) {
    if (groundedPlaceIds && stop.placeCandidateId !== null && !groundedPlaceIds.has(stop.placeCandidateId)) return null;
  }
  const routeLegs = rawLegs.map((leg) => validateRouteLegValue(leg, stopIds));
  if (routeLegs.some((leg) => leg === null)) return null;
  return {title: text(value.title) as string, days: typedDays, stops: typedStops, routeLegs: routeLegs as RouteLeg[]};
}

export function validateRouteLeg(value: unknown): RouteLeg | null {
  if (!isRecord(value)) return null;
  const fromStopId = text(value.fromStopId, 160);
  const toStopId = text(value.toStopId, 160);
  if (!fromStopId || !toStopId) return null;
  return validateRouteLegValue(value, new Set([fromStopId, toStopId]));
}

export function validateBudgetEstimate(value: unknown): BudgetEstimate | null {
  if (!isRecord(value)) return null;
  const categories: BudgetCategory[] = ['transport', 'accommodation', 'food', 'activities', 'contingency'];
  const values = categories.map((category) => [category, validBudgetValue(value[category])] as const);
  if (values.some(([, item]) => item === null)) return null;
  const assumptions = stringList(value.assumptions, 30);
  const rawMissingPriceCategories = value.missingPriceCategories;
  const missingPriceCategories = Array.isArray(rawMissingPriceCategories)
    ? rawMissingPriceCategories.filter((category): category is BudgetCategory => categories.includes(category as BudgetCategory))
    : null;
  const disclaimer = text(value.disclaimer);
  if (!assumptions || !missingPriceCategories || !Array.isArray(rawMissingPriceCategories) || missingPriceCategories.length !== rawMissingPriceCategories.length || !disclaimer) return null;
  const typedValues = Object.fromEntries(values) as Record<BudgetCategory, BudgetValue>;
  for (const category of categories) {
    const item = typedValues[category];
    if (item.amountInr === null && !missingPriceCategories.includes(category)) return null;
  }
  const perPersonInr = validBudgetValue(value.perPersonInr);
  const groupTotalInr = validBudgetValue(value.groupTotalInr);
  if (!perPersonInr || !groupTotalInr) return null;
  return {...typedValues, perPersonInr, groupTotalInr, assumptions, missingPriceCategories, disclaimer};
}

export function validateAiPlannerEnvelope(value: unknown): AiPlannerEnvelope | null {
  if (!isRecord(value)) return null;
  const schemaVersion = text(value.schemaVersion, 80);
  const provider = value.provider === 'groq' || value.provider === 'gemini' || value.provider === 'deterministic_fallback' ? value.provider : null;
  const groundedPlaceIds = validSourceIds(value.groundedPlaceIds);
  const warnings = stringList(value.warnings, 30);
  if (!schemaVersion || !provider || !groundedPlaceIds || !warnings) return null;
  const itinerary = validateItinerary(value.itinerary, new Set(groundedPlaceIds));
  if (!itinerary) return null;
  return {schemaVersion, provider, groundedPlaceIds, itinerary, warnings};
}

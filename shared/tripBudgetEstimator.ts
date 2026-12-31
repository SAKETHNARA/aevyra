import {
  type BudgetCategory,
  type BudgetEstimate,
  type BudgetValue,
  type Itinerary,
  type TripRequest,
  validateBudgetEstimate,
  validateItinerary,
  validateTripRequest,
} from './tripPlannerContracts.ts';

export type BudgetValueProvenance = 'user_override' | 'derived_assumption' | 'missing_unverified';

export interface TransparentBudgetValue extends BudgetValue {
  provenance: BudgetValueProvenance;
  notes: string[];
}

export interface TransparentBudgetEstimate extends Omit<BudgetEstimate, 'transport' | 'accommodation' | 'food' | 'activities' | 'contingency' | 'perPersonInr' | 'groupTotalInr'> {
  transport: TransparentBudgetValue;
  accommodation: TransparentBudgetValue;
  food: TransparentBudgetValue;
  activities: TransparentBudgetValue;
  contingency: TransparentBudgetValue;
  perPersonInr: TransparentBudgetValue;
  groupTotalInr: TransparentBudgetValue;
}

export interface BudgetAssumptionOverrides {
  /** Total intercity transport assumption per person, in INR. */
  transportPerPersonInr?: number;
  /** Room rate per night; rooms are derived as ceil(travellers / 2). */
  accommodationPerNightInr?: number;
  /** Food assumption per person per day, in INR. */
  foodPerPersonPerDayInr?: number;
  /** Activities assumption per person per itinerary stop, in INR. */
  activitiesPerStopInr?: number;
  /** Contingency as a percentage of known base categories. */
  contingencyPercent?: number;
  /** Fixed contingency amount per person, in INR. Takes precedence over percentage. */
  contingencyPerPersonInr?: number;
}

export type BudgetAssumptionKey = keyof BudgetAssumptionOverrides;
export type EditableBudgetAssumptionValue = number | null;

export class TripBudgetInputError extends Error {
  readonly code = 'INVALID_BUDGET_INPUT' as const;

  constructor(message: string) {
    super(message);
    this.name = 'TripBudgetInputError';
  }
}

const CATEGORY_ORDER: BudgetCategory[] = ['transport', 'accommodation', 'food', 'activities', 'contingency'];

function roundInr(value: number): number {
  return Math.max(0, Math.round(value));
}

function normalizeAmount(value: number | null | undefined, label: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) {
    throw new TripBudgetInputError(`${label} must be a finite INR amount from 0 to 100000000.`);
  }
  return roundInr(value);
}

function normalizePercent(value: number | null | undefined): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new TripBudgetInputError('contingencyPercent must be between 0 and 100.');
  }
  return value;
}

function normalizeOverrides(overrides: BudgetAssumptionOverrides = {}): BudgetAssumptionOverrides {
  return {
    transportPerPersonInr: normalizeAmount(overrides.transportPerPersonInr, 'transportPerPersonInr'),
    accommodationPerNightInr: normalizeAmount(overrides.accommodationPerNightInr, 'accommodationPerNightInr'),
    foodPerPersonPerDayInr: normalizeAmount(overrides.foodPerPersonPerDayInr, 'foodPerPersonPerDayInr'),
    activitiesPerStopInr: normalizeAmount(overrides.activitiesPerStopInr, 'activitiesPerStopInr'),
    contingencyPercent: normalizePercent(overrides.contingencyPercent),
    contingencyPerPersonInr: normalizeAmount(overrides.contingencyPerPersonInr, 'contingencyPerPersonInr'),
  };
}

function valueWithAmount(
  amountInr: number,
  sourceId: string,
  provenance: Exclude<BudgetValueProvenance, 'missing_unverified'>,
  notes: string[],
): TransparentBudgetValue {
  return {
    amountInr: roundInr(amountInr),
    isEstimate: true,
    sourceIds: [sourceId],
    provenance,
    notes: [...new Set(notes)],
  };
}

function missingValue(category: BudgetCategory, notes: string[]): TransparentBudgetValue {
  return {
    amountInr: null,
    isEstimate: true,
    sourceIds: [`missing:${category}`],
    provenance: 'missing_unverified',
    notes: [...new Set(notes)],
  };
}

function aggregateValue(
  amountInr: number | null,
  sourceIds: string[],
  notes: string[],
): TransparentBudgetValue {
  return amountInr === null
    ? {
        amountInr: null,
        isEstimate: true,
        sourceIds: [...new Set(sourceIds)],
        provenance: 'missing_unverified',
        notes: [...new Set(notes)],
      }
    : {
        amountInr: roundInr(amountInr),
        isEstimate: true,
        sourceIds: [...new Set(sourceIds)],
        provenance: 'derived_assumption',
        notes: [...new Set(notes)],
      };
}

function validatedInputs(rawTripRequest: unknown, rawItinerary: unknown): {tripRequest: TripRequest; itinerary: Itinerary} {
  const tripRequest = validateTripRequest(rawTripRequest);
  if (!tripRequest || tripRequest.currency !== 'INR' || tripRequest.travellersCount < 1) {
    throw new TripBudgetInputError('TripRequest must use INR and include at least one traveller.');
  }
  const itinerary = rawItinerary && typeof rawItinerary === 'object' && validateItinerary(rawItinerary) ? validateItinerary(rawItinerary) : null;
  if (!itinerary) throw new TripBudgetInputError('Itinerary does not satisfy the Stage 1 contract.');
  return {tripRequest, itinerary};
}

function baseCategoryValues(tripRequest: TripRequest, itinerary: Itinerary, overrides: BudgetAssumptionOverrides): Record<BudgetCategory, TransparentBudgetValue> {
  const nights = Math.max(0, tripRequest.durationDays - 1);
  const rooms = Math.max(1, Math.ceil(tripRequest.travellersCount / 2));
  const stopCount = itinerary.stops.length;
  const transport = overrides.transportPerPersonInr === undefined
    ? missingValue('transport', ['Intercity transport fare is unverified; enter a user assumption or verified fare.'])
    : valueWithAmount(overrides.transportPerPersonInr, 'assumption:transportPerPersonInr', 'user_override', ['User-entered transport assumption; not a confirmed fare.']);
  const accommodation = overrides.accommodationPerNightInr === undefined
    ? missingValue('accommodation', ['Accommodation rate is unavailable; enter a room-per-night assumption.'])
    : valueWithAmount(
        overrides.accommodationPerNightInr * nights * rooms / tripRequest.travellersCount,
        'assumption:accommodationPerNightInr',
        'derived_assumption',
        [`Derived from ₹${overrides.accommodationPerNightInr}/room-night × ${nights} night${nights === 1 ? '' : 's'} × ${rooms} room${rooms === 1 ? '' : 's'} ÷ ${tripRequest.travellersCount} traveller${tripRequest.travellersCount === 1 ? '' : 's'}.`, 'Room count is an editable planning assumption derived as ceil(travellers / 2).'],
      );
  const food = overrides.foodPerPersonPerDayInr === undefined
    ? missingValue('food', ['Food rate is unavailable; enter a per-person daily assumption.'])
    : valueWithAmount(overrides.foodPerPersonPerDayInr * tripRequest.durationDays, 'assumption:foodPerPersonPerDayInr', 'derived_assumption', [`Derived from ₹${overrides.foodPerPersonPerDayInr}/person-day × ${tripRequest.durationDays} day${tripRequest.durationDays === 1 ? '' : 's'}.`]);
  const activities = overrides.activitiesPerStopInr === undefined
    ? missingValue('activities', ['Activity pricing is unavailable; enter a per-person stop assumption.'])
    : valueWithAmount(overrides.activitiesPerStopInr * stopCount, 'assumption:activitiesPerStopInr', 'derived_assumption', [`Derived from ₹${overrides.activitiesPerStopInr}/person-stop × ${stopCount} itinerary stop${stopCount === 1 ? '' : 's'}.`, 'Retrieved places do not supply confirmed ticket tariffs in this estimator.']);

  const knownBase = [transport, accommodation, food, activities].every((value) => value.amountInr !== null);
  const baseSubtotal = knownBase
    ? [transport, accommodation, food, activities].reduce((sum, value) => sum + (value.amountInr ?? 0), 0)
    : null;
  const contingency = overrides.contingencyPerPersonInr !== undefined
    ? valueWithAmount(overrides.contingencyPerPersonInr, 'assumption:contingencyPerPersonInr', 'user_override', ['User-entered fixed contingency assumption; not a guaranteed reserve.'])
    : overrides.contingencyPercent !== undefined && baseSubtotal !== null
      ? valueWithAmount(baseSubtotal * overrides.contingencyPercent / 100, 'assumption:contingencyPercent', 'derived_assumption', [`Derived from ${overrides.contingencyPercent}% of known base categories.`])
      : missingValue('contingency', overrides.contingencyPercent === undefined
        ? ['Contingency assumption is unavailable; enter a fixed amount or percentage.']
        : ['Contingency percentage cannot be calculated until every base price category is known.']);

  return {transport, accommodation, food, activities, contingency};
}

function totalValue(values: Record<BudgetCategory, TransparentBudgetValue>, travellersCount: number): {perPerson: TransparentBudgetValue; groupTotal: TransparentBudgetValue; missing: BudgetCategory[]} {
  const missing = CATEGORY_ORDER.filter((category) => values[category].amountInr === null);
  if (missing.length > 0) {
    const missingNotes = [`Complete missing categories before treating this as a usable total: ${missing.join(', ')}.`];
    return {
      perPerson: aggregateValue(null, ['missing:budget-total'], missingNotes),
      groupTotal: aggregateValue(null, [`missing:group-total`, `travellers:${travellersCount}`], ['Group total is unavailable because the per-person estimate is incomplete.', ...missingNotes]),
      missing,
    };
  }
  const perPerson = CATEGORY_ORDER.reduce((sum, category) => sum + (values[category].amountInr ?? 0), 0);
  const sourceIds = CATEGORY_ORDER.flatMap((category) => values[category].sourceIds);
  return {
    perPerson: aggregateValue(perPerson, sourceIds, ['Sum of transparent planning assumptions; not a guaranteed achievable budget.']),
    groupTotal: aggregateValue(perPerson * travellersCount, [...sourceIds, `travellers:${travellersCount}`], [`₹${roundInr(perPerson)} per person × ${travellersCount} traveller${travellersCount === 1 ? '' : 's'}.`, 'Not a guaranteed achievable budget.']),
    missing,
  };
}

export function updateBudgetAssumption(
  current: BudgetAssumptionOverrides,
  key: BudgetAssumptionKey,
  value: EditableBudgetAssumptionValue,
): BudgetAssumptionOverrides {
  const next = {...current} as BudgetAssumptionOverrides & Record<BudgetAssumptionKey, number | undefined>;
  if (value === null) {
    delete next[key];
  } else {
    next[key] = value;
  }
  if (key === 'contingencyPercent' && value !== null) delete next.contingencyPerPersonInr;
  if (key === 'contingencyPerPersonInr' && value !== null) delete next.contingencyPercent;
  return normalizeOverrides(next);
}

export function updateBudgetAssumptions(
  current: BudgetAssumptionOverrides,
  patch: Partial<{[K in BudgetAssumptionKey]: EditableBudgetAssumptionValue}>,
): BudgetAssumptionOverrides {
  let next = normalizeOverrides(current);
  for (const key of Object.keys(patch) as BudgetAssumptionKey[]) {
    next = updateBudgetAssumption(next, key, patch[key] ?? null);
  }
  return next;
}

export function estimateTripBudget(
  rawTripRequest: unknown,
  rawItinerary: unknown,
  rawOverrides: BudgetAssumptionOverrides = {},
): TransparentBudgetEstimate {
  const {tripRequest, itinerary} = validatedInputs(rawTripRequest, rawItinerary);
  const overrides = normalizeOverrides(rawOverrides);
  const values = baseCategoryValues(tripRequest, itinerary, overrides);
  const totals = totalValue(values, tripRequest.travellersCount);
  const assumptions = [
    'Currency is INR by contract.',
    `Traveller count is ${tripRequest.travellersCount}; group totals equal per-person totals × traveller count.`,
    `Trip duration is ${tripRequest.durationDays} day${tripRequest.durationDays === 1 ? '' : 's'}; accommodation uses ${Math.max(0, tripRequest.durationDays - 1)} night${tripRequest.durationDays - 1 === 1 ? '' : 's'} when a room rate is provided.`,
    ...(totals.missing.length > 0 ? ['Missing or unverified categories remain null and are excluded from aggregate totals.'] : []),
    ...CATEGORY_ORDER.flatMap((category) => values[category].notes),
  ];
  const estimate: TransparentBudgetEstimate = {
    ...values,
    perPersonInr: totals.perPerson,
    groupTotalInr: totals.groupTotal,
    assumptions: [...new Set(assumptions)].slice(0, 30),
    missingPriceCategories: totals.missing,
    disclaimer: totals.missing.length > 0
      ? 'Incomplete estimate: missing or unverified price categories remain null. Add assumptions or verified prices before using this for commitment.'
      : 'Planning estimate only: all amounts are assumptions and are not guaranteed tariffs or a guaranteed achievable budget.',
  };
  if (!validateBudgetEstimate(estimate)) throw new TripBudgetInputError('Computed budget estimate failed the Stage 1 BudgetEstimate contract.');
  return estimate;
}

export const recalculateTripBudget = estimateTripBudget;

import type {
  BudgetCategoryBreakdownItem,
  BudgetCategoryId,
  BudgetRecommendation,
  BudgetScenario,
  BudgetSimulationResult,
  BudgetSimulatorConfig,
  BudgetTravelStyle,
  DailyBudgetBreakdownItem,
  ExpenseEntry,
  GroupMemberSettlementBalance,
  GroupSettlementResult,
  GroupSettlementTransfer,
  RoadTripCalculatorConfig,
  RoadTripCostBreakdown,
  TripItinerary,
  VehicleFuelType,
} from '../../types';

export const BUDGET_CATEGORY_ORDER: Array<{
  id: BudgetCategoryId;
  label: string;
  legacyCategory: ExpenseEntry['category'];
  shortGroup: 'Accommodation' | 'Transport' | 'Food' | 'Activities' | 'Other';
}> = [
  {id: 'transportation', label: 'Transportation', legacyCategory: 'Transit', shortGroup: 'Transport'},
  {id: 'fuel', label: 'Fuel', legacyCategory: 'Transit', shortGroup: 'Transport'},
  {id: 'tolls', label: 'Tolls', legacyCategory: 'Transit', shortGroup: 'Transport'},
  {id: 'accommodation', label: 'Accommodation', legacyCategory: 'Stay', shortGroup: 'Accommodation'},
  {id: 'food_drinks', label: 'Food & Drinks', legacyCategory: 'Food', shortGroup: 'Food'},
  {id: 'entry_tickets', label: 'Entry Tickets', legacyCategory: 'Activities', shortGroup: 'Activities'},
  {id: 'activities', label: 'Activities', legacyCategory: 'Activities', shortGroup: 'Activities'},
  {id: 'local_transport', label: 'Local Transportation', legacyCategory: 'Transit', shortGroup: 'Transport'},
  {id: 'shopping', label: 'Shopping', legacyCategory: 'Gear', shortGroup: 'Other'},
  {id: 'emergency_reserve', label: 'Emergency Reserve', legacyCategory: 'Gear', shortGroup: 'Other'},
  {id: 'miscellaneous', label: 'Miscellaneous Expenses', legacyCategory: 'Gear', shortGroup: 'Other'},
];

export const FUEL_TYPE_META: Record<
  VehicleFuelType,
  {
    label: string;
    energyUnit: 'L' | 'kg' | 'kWh';
    mileageUnit: 'km/L' | 'km/kg' | 'km/kWh';
    priceUnit: '₹/L' | '₹/kg' | '₹/kWh';
    defaultMileage: number;
    defaultPriceInr: number;
  }
> = {
  petrol: {
    label: 'Petrol',
    energyUnit: 'L',
    mileageUnit: 'km/L',
    priceUnit: '₹/L',
    defaultMileage: 16,
    defaultPriceInr: 105,
  },
  diesel: {
    label: 'Diesel',
    energyUnit: 'L',
    mileageUnit: 'km/L',
    priceUnit: '₹/L',
    defaultMileage: 19,
    defaultPriceInr: 94,
  },
  cng: {
    label: 'CNG',
    energyUnit: 'kg',
    mileageUnit: 'km/kg',
    priceUnit: '₹/kg',
    defaultMileage: 24,
    defaultPriceInr: 86,
  },
  electric: {
    label: 'Electric (EV)',
    energyUnit: 'kWh',
    mileageUnit: 'km/kWh',
    priceUnit: '₹/kWh',
    defaultMileage: 6.5,
    defaultPriceInr: 14,
  },
};

export function safeNumber(val: unknown, fallback = 0, min = 0, max = 100_000_000): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function inrToPaise(inr: number): number {
  const safe = safeNumber(inr, 0, -100_000_000_00, 100_000_000_00);
  return Math.round(safe * 100);
}

export function paiseToInr(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paise / 100;
}

export function formatPaiseInr(paise: number, opts?: {forceDecimals?: boolean}): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const negative = safe < 0;
  const absPaise = Math.abs(safe);
  const hasDecimals = opts?.forceDecimals || absPaise % 100 !== 0;
  const formatted = (absPaise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return `${negative ? '-' : ''}₹${formatted}`;
}

export function mapExpenseToBudgetCategory(entry: ExpenseEntry): BudgetCategoryId {
  if (entry.budgetCategory) return entry.budgetCategory;
  switch (entry.category) {
    case 'Stay':
      return 'accommodation';
    case 'Transit':
      return 'transportation';
    case 'Food':
      return 'food_drinks';
    case 'Activities':
      return 'activities';
    case 'Gear':
    default:
      return 'shopping';
  }
}

export function mapBudgetCategoryToLegacy(cat: BudgetCategoryId): ExpenseEntry['category'] {
  return BUDGET_CATEGORY_ORDER.find((c) => c.id === cat)?.legacyCategory ?? 'Gear';
}

export function buildStylePresetConfig(
  tripId: string,
  style: Exclude<BudgetTravelStyle, 'custom'>,
  seed: {
    totalBudgetInr?: number;
    travellers?: number;
    days?: number;
    transportMode?: BudgetSimulatorConfig['transportMode'];
  } = {},
): BudgetSimulatorConfig {
  const travellers = Math.max(1, Math.round(safeNumber(seed.travellers, 2, 1, 50)));
  const days = Math.max(1, Math.round(safeNumber(seed.days, 4, 1, 60)));
  const nights = Math.max(0, days - 1);
  const rooms = Math.max(1, Math.ceil(travellers / 2));

  const presets: Record<
    Exclude<BudgetTravelStyle, 'custom'>,
    {
      hotelPerNightInr: number;
      mealsPerDay: number;
      foodPerPersonPerDayInr: number;
      transportFarePerPersonInr: number;
      entryTicketsPerPersonInr: number;
      activitiesPerPersonInr: number;
      localTransportPerDayInr: number;
      shoppingAllowanceInr: number;
      emergencyReservePercent: number;
      miscellaneousInr: number;
      transportMode: BudgetSimulatorConfig['transportMode'];
    }
  > = {
    budget: {
      hotelPerNightInr: 1800,
      mealsPerDay: 3,
      foodPerPersonPerDayInr: 550,
      transportFarePerPersonInr: 1400,
      entryTicketsPerPersonInr: 450,
      activitiesPerPersonInr: 800,
      localTransportPerDayInr: 450,
      shoppingAllowanceInr: 1000 * travellers,
      emergencyReservePercent: 10,
      miscellaneousInr: 600,
      transportMode: seed.transportMode ?? 'Train',
    },
    standard: {
      hotelPerNightInr: 3800,
      mealsPerDay: 3,
      foodPerPersonPerDayInr: 950,
      transportFarePerPersonInr: 2800,
      entryTicketsPerPersonInr: 900,
      activitiesPerPersonInr: 1800,
      localTransportPerDayInr: 900,
      shoppingAllowanceInr: 2000 * travellers,
      emergencyReservePercent: 10,
      miscellaneousInr: 1200,
      transportMode: seed.transportMode ?? 'Train',
    },
    premium: {
      hotelPerNightInr: 8500,
      mealsPerDay: 3,
      foodPerPersonPerDayInr: 1800,
      transportFarePerPersonInr: 6500,
      entryTicketsPerPersonInr: 1500,
      activitiesPerPersonInr: 3800,
      localTransportPerDayInr: 2200,
      shoppingAllowanceInr: 4500 * travellers,
      emergencyReservePercent: 12,
      miscellaneousInr: 2500,
      transportMode: seed.transportMode ?? 'Flight',
    },
  };

  const p = presets[style] ?? presets.standard;
  const isPersonalVehicle = p.transportMode === 'Car' || p.transportMode === 'Bike';

  const draftConfig: BudgetSimulatorConfig = {
    tripId,
    style,
    totalBudgetInr: Math.max(0, Math.round(safeNumber(seed.totalBudgetInr, 35000, 0, 50_000_000))),
    travellers,
    days,
    nights,
    hotelPerNightInr: p.hotelPerNightInr,
    rooms,
    mealsPerDay: p.mealsPerDay,
    foodPerPersonPerDayInr: p.foodPerPersonPerDayInr,
    transportMode: p.transportMode,
    transportFarePerPersonInr: isPersonalVehicle ? 0 : p.transportFarePerPersonInr,
    entryTicketsPerPersonInr: p.entryTicketsPerPersonInr,
    activitiesPerPersonInr: p.activitiesPerPersonInr,
    localTransportPerDayInr: p.localTransportPerDayInr,
    shoppingAllowanceInr: p.shoppingAllowanceInr,
    emergencyReservePercent: p.emergencyReservePercent,
    useFixedEmergencyReserve: false,
    emergencyReserveFixedInr: 3000,
    miscellaneousInr: p.miscellaneousInr,
    roadTrip: {
      enabled: isPersonalVehicle,
      fuelType: 'petrol',
      distanceKm: isPersonalVehicle ? 650 : 0,
      mileage: FUEL_TYPE_META.petrol.defaultMileage,
      fuelPriceInr: FUEL_TYPE_META.petrol.defaultPriceInr,
      vehicleCount: Math.max(1, Math.ceil(travellers / 4)),
      estimatedTollsInr: isPersonalVehicle ? 850 : 0,
    },
    categoryOverridesInr: {},
  };

  if (seed.totalBudgetInr == null) {
    const sim = simulateTripBudget(draftConfig);
    draftConfig.totalBudgetInr = Math.ceil(paiseToInr(sim.totalEstimatedPaise) / 1000) * 1000;
  }

  return draftConfig;
}

const VALID_STYLES: ReadonlySet<BudgetTravelStyle> = new Set([
  'budget',
  'standard',
  'premium',
  'custom',
]);

const VALID_TRANSPORT_MODES: ReadonlySet<BudgetSimulatorConfig['transportMode']> = new Set([
  'Car',
  'Train',
  'Flight',
  'Bike',
  'Bus',
]);

const VALID_FUEL_TYPES: ReadonlySet<VehicleFuelType> = new Set([
  'petrol',
  'diesel',
  'cng',
  'electric',
]);

const VALID_CATEGORY_IDS: ReadonlySet<BudgetCategoryId> = new Set(
  BUDGET_CATEGORY_ORDER.map((c) => c.id),
);

export function sanitizeBudgetConfig(
  raw: unknown,
  fallbackTripId: string,
): BudgetSimulatorConfig {
  const base = buildStylePresetConfig(fallbackTripId, 'standard');
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<BudgetSimulatorConfig>;

  const style: BudgetTravelStyle =
    typeof src.style === 'string' && VALID_STYLES.has(src.style as BudgetTravelStyle)
      ? (src.style as BudgetTravelStyle)
      : base.style;
  const transportMode: BudgetSimulatorConfig['transportMode'] =
    typeof src.transportMode === 'string' &&
    VALID_TRANSPORT_MODES.has(src.transportMode as BudgetSimulatorConfig['transportMode'])
      ? (src.transportMode as BudgetSimulatorConfig['transportMode'])
      : base.transportMode;

  const days = Math.max(1, Math.round(safeNumber(src.days, base.days, 1, 60)));
  const nights = Math.max(0, Math.round(safeNumber(src.nights, Math.max(0, days - 1), 0, 60)));
  const travellers = Math.max(1, Math.round(safeNumber(src.travellers, base.travellers, 1, 50)));
  const rooms = Math.max(1, Math.round(safeNumber(src.rooms, Math.max(1, Math.ceil(travellers / 2)), 1, 50)));

  const rawRt = (src.roadTrip && typeof src.roadTrip === 'object'
    ? src.roadTrip
    : {}) as Partial<RoadTripCalculatorConfig>;
  const fuelType: VehicleFuelType =
    typeof rawRt.fuelType === 'string' && VALID_FUEL_TYPES.has(rawRt.fuelType as VehicleFuelType)
      ? (rawRt.fuelType as VehicleFuelType)
      : 'petrol';
  const fuelMeta = FUEL_TYPE_META[fuelType];

  const cleanOverrides: Partial<Record<BudgetCategoryId, number>> = {};
  if (src.categoryOverridesInr && typeof src.categoryOverridesInr === 'object') {
    for (const [key, val] of Object.entries(src.categoryOverridesInr)) {
      if (VALID_CATEGORY_IDS.has(key as BudgetCategoryId) && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanOverrides[key as BudgetCategoryId] = Math.round(safeNumber(val, 0, 0, 100_000_000));
      }
    }
  }

  return {
    tripId: fallbackTripId,
    style,
    totalBudgetInr: Math.round(safeNumber(src.totalBudgetInr, base.totalBudgetInr, 0, 100_000_000)),
    travellers,
    days,
    nights,
    hotelPerNightInr: Math.round(safeNumber(src.hotelPerNightInr, base.hotelPerNightInr, 0, 5_000_000)),
    rooms,
    mealsPerDay: Math.round(safeNumber(src.mealsPerDay, base.mealsPerDay, 0, 8)),
    foodPerPersonPerDayInr: Math.round(
      safeNumber(src.foodPerPersonPerDayInr, base.foodPerPersonPerDayInr, 0, 1_000_000),
    ),
    transportMode,
    transportFarePerPersonInr: Math.round(
      safeNumber(src.transportFarePerPersonInr, base.transportFarePerPersonInr, 0, 5_000_000),
    ),
    entryTicketsPerPersonInr: Math.round(
      safeNumber(src.entryTicketsPerPersonInr, base.entryTicketsPerPersonInr, 0, 1_000_000),
    ),
    activitiesPerPersonInr: Math.round(
      safeNumber(src.activitiesPerPersonInr, base.activitiesPerPersonInr, 0, 5_000_000),
    ),
    localTransportPerDayInr: Math.round(
      safeNumber(src.localTransportPerDayInr, base.localTransportPerDayInr, 0, 1_000_000),
    ),
    shoppingAllowanceInr: Math.round(
      safeNumber(src.shoppingAllowanceInr, base.shoppingAllowanceInr, 0, 50_000_000),
    ),
    emergencyReservePercent: Math.round(
      safeNumber(src.emergencyReservePercent, base.emergencyReservePercent, 0, 50),
    ),
    useFixedEmergencyReserve: Boolean(src.useFixedEmergencyReserve),
    emergencyReserveFixedInr: Math.round(
      safeNumber(src.emergencyReserveFixedInr, base.emergencyReserveFixedInr, 0, 50_000_000),
    ),
    miscellaneousInr: Math.round(
      safeNumber(src.miscellaneousInr, base.miscellaneousInr, 0, 50_000_000),
    ),
    roadTrip: {
      enabled: Boolean(rawRt.enabled),
      fuelType,
      distanceKm: safeNumber(rawRt.distanceKm, 0, 0, 50_000),
      mileage: safeNumber(rawRt.mileage, fuelMeta.defaultMileage, 0, 500),
      fuelPriceInr: safeNumber(rawRt.fuelPriceInr, fuelMeta.defaultPriceInr, 0, 5000),
      vehicleCount: Math.max(1, Math.round(safeNumber(rawRt.vehicleCount, 1, 1, 20))),
      estimatedTollsInr: Math.round(safeNumber(rawRt.estimatedTollsInr, 0, 0, 1_000_000)),
    },
    categoryOverridesInr: cleanOverrides,
  };
}

export function buildDefaultScenariosForTrip(trip: TripItinerary): BudgetScenario[] {
  const nowIso = new Date().toISOString();
  const seed = {
    totalBudgetInr: trip.budgetInr ?? 35000,
    travellers: Math.max(1, trip.travellers || trip.members.length || 2),
    days: Math.max(1, trip.days.length || 3),
  };
  return [
    {
      id: `${trip.id}_scn_budget`,
      name: 'Budget Trip',
      style: 'budget',
      config: buildStylePresetConfig(trip.id, 'budget', seed),
      savedAtIso: nowIso,
    },
    {
      id: `${trip.id}_scn_standard`,
      name: 'Standard Trip',
      style: 'standard',
      config: buildStylePresetConfig(trip.id, 'standard', seed),
      savedAtIso: nowIso,
    },
    {
      id: `${trip.id}_scn_premium`,
      name: 'Premium Trip',
      style: 'premium',
      config: buildStylePresetConfig(trip.id, 'premium', seed),
      savedAtIso: nowIso,
    },
  ];
}

export function calculateRoadTripCosts(roadTrip: RoadTripCalculatorConfig): RoadTripCostBreakdown {
  const meta = FUEL_TYPE_META[roadTrip.fuelType] ?? FUEL_TYPE_META.petrol;
  const distanceKm = safeNumber(roadTrip.distanceKm, 0, 0, 50_000);
  const mileage = safeNumber(roadTrip.mileage, 0, 0, 500);
  const fuelPriceInr = safeNumber(roadTrip.fuelPriceInr, 0, 0, 5000);
  const vehicleCount = Math.max(1, Math.round(safeNumber(roadTrip.vehicleCount, 1, 1, 20)));
  const tollsPaise = inrToPaise(safeNumber(roadTrip.estimatedTollsInr, 0, 0, 1_000_000));

  const missingInputs: string[] = [];
  if (roadTrip.enabled) {
    if (distanceKm <= 0) missingInputs.push('Planned travel distance (km)');
    if (mileage <= 0) missingInputs.push(`Vehicle mileage (${meta.mileageUnit})`);
    if (fuelPriceInr <= 0) missingInputs.push(`Fuel / energy price (${meta.priceUnit})`);
  }

  if (!roadTrip.enabled || distanceKm <= 0 || mileage <= 0 || fuelPriceInr <= 0) {
    const activeTolls = roadTrip.enabled ? tollsPaise : 0;
    return {
      enabled: roadTrip.enabled,
      fuelType: roadTrip.fuelType,
      energyUnitLabel: meta.energyUnit,
      mileageUnitLabel: meta.mileageUnit,
      priceUnitLabel: meta.priceUnit,
      unitsRequiredPerVehicle: 0,
      totalUnitsRequired: 0,
      fuelCostPaise: 0,
      tollsCostPaise: activeTolls,
      totalRoadTripPaise: activeTolls,
      costPerKmPaise: distanceKm > 0 ? Math.round(activeTolls / distanceKm) : 0,
      missingInputs,
      formulaDisplay: !roadTrip.enabled
        ? 'Personal vehicle road trip calculator is currently off.'
        : `Enter ${missingInputs.join(', ')} to calculate ${meta.label} cost.`,
    };
  }

  const unitsPerVehicle = distanceKm / mileage;
  const totalUnits = unitsPerVehicle * vehicleCount;
  const fuelCostPaise = Math.round(totalUnits * inrToPaise(fuelPriceInr));
  const totalRoadTripPaise = fuelCostPaise + tollsPaise;
  const costPerKmPaise = Math.round(totalRoadTripPaise / distanceKm);

  const formulaDisplay = `(${distanceKm.toLocaleString('en-IN')} km ÷ ${mileage} ${meta.mileageUnit}) × ₹${fuelPriceInr}/${meta.energyUnit} × ${vehicleCount} ${
    vehicleCount === 1 ? 'vehicle' : 'vehicles'
  } = ${formatPaiseInr(fuelCostPaise)}${
    tollsPaise > 0 ? ` + ${formatPaiseInr(tollsPaise)} tolls` : ''
  }`;

  return {
    enabled: true,
    fuelType: roadTrip.fuelType,
    energyUnitLabel: meta.energyUnit,
    mileageUnitLabel: meta.mileageUnit,
    priceUnitLabel: meta.priceUnit,
    unitsRequiredPerVehicle: Number(unitsPerVehicle.toFixed(2)),
    totalUnitsRequired: Number(totalUnits.toFixed(2)),
    fuelCostPaise,
    tollsCostPaise: tollsPaise,
    totalRoadTripPaise,
    costPerKmPaise,
    missingInputs: [],
    formulaDisplay,
  };
}

export function simulateTripBudget(config: BudgetSimulatorConfig): BudgetSimulationResult {
  const travellers = Math.max(1, Math.round(safeNumber(config.travellers, 1, 1, 100)));
  const days = Math.max(1, Math.round(safeNumber(config.days, 1, 1, 90)));
  const nights = Math.max(0, Math.round(safeNumber(config.nights, Math.max(0, days - 1), 0, 90)));
  const rooms = Math.max(1, Math.round(safeNumber(config.rooms, 1, 1, 50)));
  const mealsPerDay = Math.max(0, Math.round(safeNumber(config.mealsPerDay, 3, 0, 8)));

  const totalBudgetPaise = inrToPaise(safeNumber(config.totalBudgetInr, 0, 0, 100_000_000));
  const roadTrip = calculateRoadTripCosts(config.roadTrip);
  const overrides = config.categoryOverridesInr ?? {};
  const missingInputWarnings: string[] = [
    ...roadTrip.missingInputs.map((m) => `Road trip calculator missing: ${m}`),
  ];

  const resolveAmount = (
    id: BudgetCategoryId,
    computedPaise: number,
  ): {paise: number; isOverridden: boolean} => {
    const ov = overrides[id];
    if (typeof ov === 'number' && Number.isFinite(ov) && ov >= 0) {
      return {paise: inrToPaise(ov), isOverridden: true};
    }
    return {paise: Math.max(0, Math.round(computedPaise)), isOverridden: false};
  };

  const hotelPerNightPaise = inrToPaise(safeNumber(config.hotelPerNightInr, 0));
  const foodPerPersonPerDayPaise = inrToPaise(safeNumber(config.foodPerPersonPerDayInr, 0));
  const transportFarePerPersonPaise = inrToPaise(safeNumber(config.transportFarePerPersonInr, 0));
  const entryTicketsPerPersonPaise = inrToPaise(safeNumber(config.entryTicketsPerPersonInr, 0));
  const activitiesPerPersonPaise = inrToPaise(safeNumber(config.activitiesPerPersonInr, 0));
  const localTransportPerDayPaise = inrToPaise(safeNumber(config.localTransportPerDayInr, 0));
  const shoppingPaiseRaw = inrToPaise(safeNumber(config.shoppingAllowanceInr, 0));
  const miscPaiseRaw = inrToPaise(safeNumber(config.miscellaneousInr, 0));

  if (nights > 0 && hotelPerNightPaise === 0 && overrides.accommodation === undefined) {
    missingInputWarnings.push(
      'Hotel cost per night is ₹0 (set a stay estimate if overnight lodging is required).',
    );
  }
  if (!roadTrip.enabled && transportFarePerPersonPaise === 0 && overrides.transportation === undefined) {
    missingInputWarnings.push(
      'Intercity transport estimate is ₹0 (user-entered fares needed; live fares are not fabricated).',
    );
  }

  const mealScale = mealsPerDay === 0 ? 0 : mealsPerDay / 3;

  const transportation = resolveAmount(
    'transportation',
    roadTrip.enabled ? 0 : transportFarePerPersonPaise * travellers,
  );
  const fuel = resolveAmount('fuel', roadTrip.enabled ? roadTrip.fuelCostPaise : 0);
  const tolls = resolveAmount('tolls', roadTrip.enabled ? roadTrip.tollsCostPaise : 0);
  const accommodation = resolveAmount('accommodation', hotelPerNightPaise * nights * rooms);
  const foodDrinks = resolveAmount(
    'food_drinks',
    Math.round(foodPerPersonPerDayPaise * mealScale * travellers * days),
  );
  const entryTickets = resolveAmount('entry_tickets', entryTicketsPerPersonPaise * travellers);
  const activities = resolveAmount('activities', activitiesPerPersonPaise * travellers);
  const localTransport = resolveAmount('local_transport', localTransportPerDayPaise * days);
  const shopping = resolveAmount('shopping', shoppingPaiseRaw);
  const miscellaneous = resolveAmount('miscellaneous', miscPaiseRaw);

  const subtotalBeforeReservePaise =
    transportation.paise +
    fuel.paise +
    tolls.paise +
    accommodation.paise +
    foodDrinks.paise +
    entryTickets.paise +
    activities.paise +
    localTransport.paise +
    shopping.paise +
    miscellaneous.paise;

  const reservePct = safeNumber(config.emergencyReservePercent, 10, 0, 50);
  const computedReservePaise = config.useFixedEmergencyReserve
    ? inrToPaise(safeNumber(config.emergencyReserveFixedInr, 0))
    : Math.round((subtotalBeforeReservePaise * reservePct) / 100);
  const emergencyReserve = resolveAmount('emergency_reserve', computedReservePaise);

  const totalEstimatedPaise = subtotalBeforeReservePaise + emergencyReserve.paise;
  const costPerTravellerPaise = Math.round(totalEstimatedPaise / travellers);
  const costPerDayPaise = Math.round(totalEstimatedPaise / days);
  const remainingPaise = totalBudgetPaise - totalEstimatedPaise;
  const shortfallPaise = remainingPaise < 0 ? Math.abs(remainingPaise) : 0;
  const isOverBudget = remainingPaise < 0;
  const budgetUtilizationPercent =
    totalBudgetPaise > 0
      ? Math.round((totalEstimatedPaise / totalBudgetPaise) * 100)
      : totalEstimatedPaise > 0
        ? 100
        : 0;

  const rawList: Array<{
    id: BudgetCategoryId;
    paise: number;
    isOverridden: boolean;
    basisNote: string;
  }> = [
    {
      id: 'transportation',
      paise: transportation.paise,
      isOverridden: transportation.isOverridden,
      basisNote: roadTrip.enabled
        ? 'Personal vehicle enabled (intercity tickets ₹0)'
        : `${config.transportMode}: ${formatPaiseInr(transportFarePerPersonPaise)} × ${travellers} traveller${travellers === 1 ? '' : 's'} (estimate)`,
    },
    {
      id: 'fuel',
      paise: fuel.paise,
      isOverridden: fuel.isOverridden,
      basisNote: roadTrip.enabled ? roadTrip.formulaDisplay : 'Road trip fuel off',
    },
    {
      id: 'tolls',
      paise: tolls.paise,
      isOverridden: tolls.isOverridden,
      basisNote: roadTrip.enabled ? 'User-entered toll estimate' : 'Road trip tolls off',
    },
    {
      id: 'accommodation',
      paise: accommodation.paise,
      isOverridden: accommodation.isOverridden,
      basisNote: `${formatPaiseInr(hotelPerNightPaise)}/night × ${nights} night${nights === 1 ? '' : 's'} × ${rooms} room${rooms === 1 ? '' : 's'}`,
    },
    {
      id: 'food_drinks',
      paise: foodDrinks.paise,
      isOverridden: foodDrinks.isOverridden,
      basisNote: `${mealsPerDay} meals/day · ${formatPaiseInr(foodPerPersonPerDayPaise)}/person/day × ${travellers} × ${days}d`,
    },
    {
      id: 'entry_tickets',
      paise: entryTickets.paise,
      isOverridden: entryTickets.isOverridden,
      basisNote: `${formatPaiseInr(entryTicketsPerPersonPaise)} × ${travellers} traveller${travellers === 1 ? '' : 's'}`,
    },
    {
      id: 'activities',
      paise: activities.paise,
      isOverridden: activities.isOverridden,
      basisNote: `${formatPaiseInr(activitiesPerPersonPaise)} × ${travellers} traveller${travellers === 1 ? '' : 's'}`,
    },
    {
      id: 'local_transport',
      paise: localTransport.paise,
      isOverridden: localTransport.isOverridden,
      basisNote: `${formatPaiseInr(localTransportPerDayPaise)}/day × ${days} day${days === 1 ? '' : 's'}`,
    },
    {
      id: 'shopping',
      paise: shopping.paise,
      isOverridden: shopping.isOverridden,
      basisNote: 'Optional souvenirs & shopping allowance',
    },
    {
      id: 'emergency_reserve',
      paise: emergencyReserve.paise,
      isOverridden: emergencyReserve.isOverridden,
      basisNote: config.useFixedEmergencyReserve
        ? 'Fixed emergency buffer'
        : `${reservePct}% buffer on estimated trip subtotal`,
    },
    {
      id: 'miscellaneous',
      paise: miscellaneous.paise,
      isOverridden: miscellaneous.isOverridden,
      basisNote: 'Tips, snacks, SIM/data & incidentals',
    },
  ];

  const categories: BudgetCategoryBreakdownItem[] = rawList.map((row) => {
    const meta = BUDGET_CATEGORY_ORDER.find((c) => c.id === row.id)!;
    const sharePercent =
      totalEstimatedPaise > 0 ? Math.round((row.paise / totalEstimatedPaise) * 100) : 0;
    return {
      id: row.id,
      label: meta.label,
      plannedPaise: row.paise,
      plannedInr: paiseToInr(row.paise),
      sharePercent,
      isOverridden: row.isOverridden,
      basisNote: row.isOverridden ? 'Manual category override (user-entered)' : row.basisNote,
    };
  });

  const categoryMap = categories.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<BudgetCategoryId, BudgetCategoryBreakdownItem>,
  );

  const recommendations: BudgetRecommendation[] = [];

  if (nights > 0 && rooms > Math.ceil(travellers / 2)) {
    const optimalRooms = Math.max(1, Math.ceil(travellers / 2));
    const savedPaise = hotelPerNightPaise * nights * (rooms - optimalRooms);
    if (savedPaise > 0) {
      recommendations.push({
        id: 'rec_rooms',
        category: 'accommodation',
        title: `Adjust room count from ${rooms} to ${optimalRooms}`,
        detail: `Sharing ${optimalRooms} room${optimalRooms === 1 ? '' : 's'} across ${travellers} travellers keeps stay comfort while cutting lodging costs.`,
        estimatedSavingsPaise: savedPaise,
        actionLabel: `Set ${optimalRooms} Room${optimalRooms === 1 ? '' : 's'}`,
        patch: {rooms: optimalRooms, style: 'custom'},
      });
    }
  }

  const accommodationShare = categoryMap.accommodation.sharePercent;
  if (accommodation.paise > 0 && accommodationShare >= 32 && hotelPerNightPaise >= 2500_00) {
    const reducedNightInr = Math.max(1200, Math.round((config.hotelPerNightInr * 0.8) / 100) * 100);
    const savedPaise = (hotelPerNightPaise - inrToPaise(reducedNightInr)) * nights * rooms;
    if (savedPaise > 0) {
      recommendations.push({
        id: 'rec_stay_tier',
        category: 'accommodation',
        title: `Trim accommodation estimate to ₹${reducedNightInr.toLocaleString('en-IN')}/night`,
        detail: `Lodging currently accounts for ${accommodationShare}% of estimated spend. Shifting 20% down saves meaningfully without shortening the trip.`,
        estimatedSavingsPaise: savedPaise,
        actionLabel: 'Apply -20% Stay Estimate',
        patch: {hotelPerNightInr: reducedNightInr, style: 'custom'},
      });
    }
  }

  if (shopping.paise >= 2000_00) {
    const trimmedShoppingInr = Math.round((paiseToInr(shopping.paise) * 0.5) / 100) * 100;
    const savedPaise = shopping.paise - inrToPaise(trimmedShoppingInr);
    recommendations.push({
      id: 'rec_shopping',
      category: 'shopping',
      title: 'Reduce optional shopping allowance by 50%',
      detail: `Lowering optional shopping from ${formatPaiseInr(shopping.paise)} to ₹${trimmedShoppingInr.toLocaleString('en-IN')} protects your core itinerary budget.`,
      estimatedSavingsPaise: savedPaise,
      actionLabel: 'Halve Shopping Allowance',
      patch: {shoppingAllowanceInr: trimmedShoppingInr, style: 'custom'},
    });
  }

  const combinedActivityPaise = entryTickets.paise + activities.paise;
  if (
    combinedActivityPaise >= 3000_00 &&
    (isOverBudget || combinedActivityPaise > totalEstimatedPaise * 0.18)
  ) {
    const nextActPerPerson = Math.round((config.activitiesPerPersonInr * 0.7) / 100) * 100;
    const savedPaise = (activitiesPerPersonPaise - inrToPaise(nextActPerPerson)) * travellers;
    if (savedPaise > 0) {
      recommendations.push({
        id: 'rec_activities',
        category: 'activities',
        title: 'Mix in free viewpoints & lower-cost attractions',
        detail:
          'Replacing 30% of paid activities with scenic heritage walks or free sunrise viewpoints trims per-person spend.',
        estimatedSavingsPaise: savedPaise,
        actionLabel: 'Trim Activities -30%',
        patch: {activitiesPerPersonInr: nextActPerPerson, style: 'custom'},
      });
    }
  }

  if (!roadTrip.enabled && config.transportMode === 'Flight' && transportFarePerPersonPaise >= 4000_00) {
    const trainRefPerPerson = Math.round((config.transportFarePerPersonInr * 0.45) / 100) * 100;
    const savedPaise = (transportFarePerPersonPaise - inrToPaise(trainRefPerPerson)) * travellers;
    if (savedPaise > 0) {
      recommendations.push({
        id: 'rec_transport_compare',
        category: 'transport',
        title: 'Compare Train vs Flight transport estimate',
        detail: `Based on your entered flight estimate (${formatPaiseInr(transportFarePerPersonPaise)}/person), modeling a rail alternative at ~₹${trainRefPerPerson.toLocaleString('en-IN')}/person shows potential savings (verify actual IRCTC/airline fares separately).`,
        estimatedSavingsPaise: savedPaise,
        actionLabel: 'Simulate Train Estimate',
        patch: {
          transportMode: 'Train',
          transportFarePerPersonInr: trainRefPerPerson,
          style: 'custom',
        },
      });
    }
  }

  if (isOverBudget && days > 2) {
    const perDayVariablePaise =
      hotelPerNightPaise * rooms +
      Math.round(foodPerPersonPerDayPaise * mealScale * travellers) +
      localTransportPerDayPaise;
    if (perDayVariablePaise > 0) {
      recommendations.push({
        id: 'rec_duration_shorten',
        category: 'duration',
        title: `Shorten trip by 1 day (${days} → ${days - 1} days)`,
        detail: `Your estimate exceeds budget by ${formatPaiseInr(shortfallPaise)}. Reducing by 1 day/night saves daily lodging, food, and local transit.`,
        estimatedSavingsPaise: perDayVariablePaise,
        actionLabel: `Try ${days - 1} Days`,
        patch: {days: days - 1, nights: Math.max(0, nights - 1), style: 'custom'},
      });
    }
  } else if (!isOverBudget && remainingPaise >= costPerDayPaise && costPerDayPaise > 0 && days < 10) {
    recommendations.push({
      id: 'rec_duration_extend',
      category: 'duration',
      title: `Budget headroom supports extending to ${days + 1} days`,
      detail: `You have ${formatPaiseInr(remainingPaise)} remaining above your estimated cost (~${formatPaiseInr(costPerDayPaise)}/day), enough for an unhurried extra day.`,
      estimatedSavingsPaise: 0,
      actionLabel: `Simulate ${days + 1} Days`,
      patch: {days: days + 1, nights: nights + 1, style: 'custom'},
    });
  }

  return {
    totalBudgetPaise,
    totalEstimatedPaise,
    subtotalBeforeReservePaise,
    emergencyReservePaise: emergencyReserve.paise,
    costPerTravellerPaise,
    costPerDayPaise,
    remainingPaise,
    shortfallPaise,
    isOverBudget,
    budgetUtilizationPercent,
    categories,
    categoryMap,
    roadTrip,
    recommendations,
    missingInputWarnings,
  };
}

export interface PlannedVsActualCategoryRow {
  id: BudgetCategoryId;
  label: string;
  plannedPaise: number;
  actualPaise: number;
  remainingPaise: number;
  overspendPaise: number;
  percentUsed: number;
}

export interface PlannedVsActualSummary {
  totalPlannedPaise: number;
  totalActualPaise: number;
  remainingPaise: number;
  overspendPaise: number;
  categories: PlannedVsActualCategoryRow[];
  dailyBreakdown: DailyBudgetBreakdownItem[];
}

export function comparePlannedVsActual(
  simulation: BudgetSimulationResult,
  expenses: ExpenseEntry[],
  daysCount: number,
): PlannedVsActualSummary {
  const actualByCat: Record<BudgetCategoryId, number> = {
    transportation: 0,
    fuel: 0,
    tolls: 0,
    accommodation: 0,
    food_drinks: 0,
    entry_tickets: 0,
    activities: 0,
    local_transport: 0,
    shopping: 0,
    emergency_reserve: 0,
    miscellaneous: 0,
  };

  const actualByDay = new Map<number, number>();
  let totalActualPaise = 0;

  for (const exp of expenses) {
    const p = inrToPaise(safeNumber(exp.amountInr, 0, 0));
    const cat = mapExpenseToBudgetCategory(exp);
    actualByCat[cat] += p;
    totalActualPaise += p;
    const d = Math.max(1, Math.round(safeNumber(exp.dayNumber, 1, 1, 90)));
    actualByDay.set(d, (actualByDay.get(d) ?? 0) + p);
  }

  const categories: PlannedVsActualCategoryRow[] = simulation.categories.map((cat) => {
    const actualPaise = actualByCat[cat.id] ?? 0;
    const diff = cat.plannedPaise - actualPaise;
    const overspendPaise = diff < 0 ? Math.abs(diff) : 0;
    const percentUsed =
      cat.plannedPaise > 0
        ? Math.round((actualPaise / cat.plannedPaise) * 100)
        : actualPaise > 0
          ? 100
          : 0;
    return {
      id: cat.id,
      label: cat.label,
      plannedPaise: cat.plannedPaise,
      actualPaise,
      remainingPaise: diff,
      overspendPaise,
      percentUsed,
    };
  });

  const safeDays = Math.max(1, Math.round(safeNumber(daysCount, 1, 1, 60)));
  const maxLoggedDay = expenses.reduce(
    (m, e) => Math.max(m, Math.max(1, Math.round(safeNumber(e.dayNumber, 1, 1, 60)))),
    safeDays,
  );
  const totalDays = Math.min(60, Math.max(safeDays, maxLoggedDay));

  const basePerDay = Math.floor(simulation.totalEstimatedPaise / safeDays);
  const day1Remainder = simulation.totalEstimatedPaise - basePerDay * safeDays;

  const dailyBreakdown: DailyBudgetBreakdownItem[] = Array.from({length: totalDays}, (_, idx) => {
    const dayNum = idx + 1;
    const plannedPaise =
      dayNum <= safeDays ? basePerDay + (dayNum === 1 ? day1Remainder : 0) : 0;
    return {
      dayNumber: dayNum,
      plannedPaise,
      actualPaise: actualByDay.get(dayNum) ?? 0,
    };
  });

  const totalPlannedPaise = simulation.totalEstimatedPaise;
  const diffTotal = totalPlannedPaise - totalActualPaise;

  return {
    totalPlannedPaise,
    totalActualPaise,
    remainingPaise: diffTotal,
    overspendPaise: diffTotal < 0 ? Math.abs(diffTotal) : 0,
    categories,
    dailyBreakdown,
  };
}

export function computeExpenseSharesPaise(
  expense: ExpenseEntry,
  activeMemberNames: string[],
): Record<string, number> {
  const amountPaise = inrToPaise(safeNumber(expense.amountInr, 0, 0));
  const fallbackPool =
    activeMemberNames.length > 0 ? activeMemberNames : [expense.paidBy || 'Traveller 1'];
  const method = expense.splitMethod ?? 'equal';

  const participants =
    expense.participantNames && expense.participantNames.length > 0
      ? Array.from(new Set(expense.participantNames.map((n) => n.trim()).filter(Boolean)))
      : fallbackPool;

  if (participants.length === 0 || amountPaise === 0) {
    return {};
  }

  if (method === 'custom_amount' && expense.customSharesPaise) {
    const shares: Record<string, number> = {};
    let running = 0;
    for (const p of participants) {
      const val = Math.max(0, Math.round(safeNumber(expense.customSharesPaise[p], 0, 0)));
      shares[p] = val;
      running += val;
    }
    if (running === amountPaise) {
      return shares;
    }
    if (running > 0) {
      let allocated = 0;
      participants.forEach((p, idx) => {
        if (idx === participants.length - 1) {
          shares[p] = Math.max(0, amountPaise - allocated);
        } else {
          const scaled = Math.floor((shares[p] * amountPaise) / running);
          shares[p] = scaled;
          allocated += scaled;
        }
      });
      return shares;
    }
  }

  if (method === 'percentage' && expense.customPercentages) {
    const weights = participants.map((p) =>
      Math.max(0, safeNumber(expense.customPercentages?.[p], 0, 0, 100)),
    );
    const totalPct = weights.reduce((s, w) => s + w, 0);
    if (totalPct > 0) {
      const shares: Record<string, number> = {};
      const exactVals = weights.map((w) => (amountPaise * w) / totalPct);
      const floors = exactVals.map((v) => Math.floor(v));
      const rem = amountPaise - floors.reduce((s, v) => s + v, 0);
      const order = exactVals
        .map((v, idx) => ({idx, frac: v - floors[idx]}))
        .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
      for (let i = 0; i < rem; i++) {
        floors[order[i % order.length].idx] += 1;
      }
      participants.forEach((p, idx) => {
        shares[p] = floors[idx];
      });
      return shares;
    }
  }

  const base = Math.floor(amountPaise / participants.length);
  const remainder = amountPaise - base * participants.length;
  const shares: Record<string, number> = {};
  participants.forEach((p, idx) => {
    shares[p] = base + (idx < remainder ? 1 : 0);
  });
  return shares;
}

export function calculateGroupSettlementPaise(
  expenses: ExpenseEntry[],
  activeMemberNames: string[],
): GroupSettlementResult {
  const cleanActive = Array.from(new Set(activeMemberNames.map((n) => n.trim()).filter(Boolean)));
  const activeSet = new Set(cleanActive);

  const allNamesOrder: string[] = [...cleanActive];
  const registerName = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (!allNamesOrder.includes(clean)) {
      allNamesOrder.push(clean);
    }
  };

  for (const exp of expenses) {
    registerName(exp.paidBy);
    if (exp.participantNames) {
      exp.participantNames.forEach(registerName);
    }
    if (exp.customSharesPaise) {
      Object.keys(exp.customSharesPaise).forEach(registerName);
    }
  }

  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();
  allNamesOrder.forEach((n) => {
    paidMap.set(n, 0);
    owedMap.set(n, 0);
  });

  let totalExpensePaise = 0;
  for (const exp of expenses) {
    const amountPaise = inrToPaise(safeNumber(exp.amountInr, 0, 0));
    if (amountPaise <= 0) continue;
    totalExpensePaise += amountPaise;

    const payer = exp.paidBy.trim() || allNamesOrder[0] || 'Traveller 1';
    registerName(payer);
    paidMap.set(payer, (paidMap.get(payer) ?? 0) + amountPaise);

    const shares = computeExpenseSharesPaise(exp, cleanActive.length > 0 ? cleanActive : [payer]);
    for (const [person, sharePaise] of Object.entries(shares)) {
      registerName(person);
      owedMap.set(person, (owedMap.get(person) ?? 0) + sharePaise);
    }
  }

  const balances: GroupMemberSettlementBalance[] = allNamesOrder.map((name) => {
    const paidPaise = paidMap.get(name) ?? 0;
    const owedPaise = owedMap.get(name) ?? 0;
    return {
      name,
      isHistoricalRemoved: !activeSet.has(name),
      paidPaise,
      owedPaise,
      netBalancePaise: paidPaise - owedPaise,
    };
  });

  const reconciliationDeltaPaise = balances.reduce((sum, b) => sum + b.netBalancePaise, 0);

  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({name: b.name, remaining: Math.abs(b.netBalancePaise)}))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const creditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({name: b.name, remaining: b.netBalancePaise}))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const transfers: GroupSettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const payPaise = Math.min(debtors[i].remaining, creditors[j].remaining);
    if (payPaise > 0) {
      transfers.push({
        fromName: debtors[i].name,
        toName: creditors[j].name,
        amountPaise: payPaise,
      });
      debtors[i].remaining -= payPaise;
      creditors[j].remaining -= payPaise;
    }
    if (debtors[i].remaining === 0) i += 1;
    if (creditors[j].remaining === 0) j += 1;
  }

  return {
    totalExpensePaise,
    balances,
    transfers,
    reconciliationDeltaPaise,
    expenseCount: expenses.length,
  };
}

export function summarizeScenarioForComparison(scenario: BudgetScenario): {
  accommodationPaise: number;
  transportPaise: number;
  foodPaise: number;
  activitiesPaise: number;
  totalPaise: number;
  perTravellerPaise: number;
  isOverBudget: boolean;
} {
  const sim = simulateTripBudget(scenario.config);
  const accommodationPaise = sim.categoryMap.accommodation.plannedPaise;
  const transportPaise =
    sim.categoryMap.transportation.plannedPaise +
    sim.categoryMap.fuel.plannedPaise +
    sim.categoryMap.tolls.plannedPaise +
    sim.categoryMap.local_transport.plannedPaise;
  const foodPaise = sim.categoryMap.food_drinks.plannedPaise;
  const activitiesPaise =
    sim.categoryMap.entry_tickets.plannedPaise + sim.categoryMap.activities.plannedPaise;

  return {
    accommodationPaise,
    transportPaise,
    foodPaise,
    activitiesPaise,
    totalPaise: sim.totalEstimatedPaise,
    perTravellerPaise: sim.costPerTravellerPaise,
    isOverBudget: sim.isOverBudget,
  };
}

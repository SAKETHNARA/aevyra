import {useWorkspaceScope} from './workspaceScope';
import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {useItineraryStops} from './itineraryStore';
import {readStorage, writeStorage} from './storage';
import {
  buildDefaultScenariosForTrip,
  buildStylePresetConfig,
  paiseToInr,
  sanitizeBudgetConfig,
  simulateTripBudget,
} from '../services/budget/budgetSimulatorEngine';
import type {
  BudgetCategoryId,
  BudgetScenario,
  BudgetSimulatorConfig,
  BudgetTravelStyle,
  RoadTripCalculatorConfig,
  TripItinerary,
} from '../types';

const BUDGET_STORAGE_KEY = 'aevyra_budget_simulator_v1';

export interface StoredTripBudgetState {
  tripId: string;
  config: BudgetSimulatorConfig;
  scenarios: BudgetScenario[];
  activeScenarioId: string | null;
  updatedAtIso: string;
}

function buildFallbackScenariosForId(tripId: string): BudgetScenario[] {
  const nowIso = new Date().toISOString();
  const seed = {totalBudgetInr: 35000, travellers: 2, days: 4};
  return [
    {
      id: `${tripId}_scn_budget`,
      name: 'Budget Trip',
      style: 'budget',
      config: buildStylePresetConfig(tripId, 'budget', seed),
      savedAtIso: nowIso,
    },
    {
      id: `${tripId}_scn_standard`,
      name: 'Standard Trip',
      style: 'standard',
      config: buildStylePresetConfig(tripId, 'standard', seed),
      savedAtIso: nowIso,
    },
    {
      id: `${tripId}_scn_premium`,
      name: 'Premium Trip',
      style: 'premium',
      config: buildStylePresetConfig(tripId, 'premium', seed),
      savedAtIso: nowIso,
    },
  ];
}

function sanitizeStoredTripBudget(
  tripId: string,
  raw: unknown,
): StoredTripBudgetState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<StoredTripBudgetState>;
  const config = sanitizeBudgetConfig(obj.config, tripId);
  const rawScenarios = Array.isArray(obj.scenarios) ? obj.scenarios : [];
  const cleanScenarios: BudgetScenario[] = rawScenarios
    .filter((s): s is BudgetScenario => Boolean(s && typeof s === 'object'))
    .slice(0, 3)
    .map((s, idx) => {
      const scnConfig = sanitizeBudgetConfig(s.config, tripId);
      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id : `${tripId}_scn_${idx + 1}`,
        name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : `Scenario ${idx + 1}`,
        style: scnConfig.style,
        config: scnConfig,
        savedAtIso: typeof s.savedAtIso === 'string' ? s.savedAtIso : new Date().toISOString(),
      };
    });

  const fallbackScenarios = buildFallbackScenariosForId(tripId);
  while (cleanScenarios.length < 3) {
    cleanScenarios.push(fallbackScenarios[cleanScenarios.length]);
  }

  const activeScenarioId =
    typeof obj.activeScenarioId === 'string' &&
    cleanScenarios.some((s) => s.id === obj.activeScenarioId)
      ? obj.activeScenarioId
      : null;

  return {
    tripId,
    config,
    scenarios: cleanScenarios,
    activeScenarioId,
    updatedAtIso: typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso : new Date().toISOString(),
  };
}

function readStoredBudgets(prefix: string): Record<string, StoredTripBudgetState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = readStorage(prefix + BUDGET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, StoredTripBudgetState> = {};
    for (const [tripId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!tripId.trim()) continue;
      const sanitized = sanitizeStoredTripBudget(tripId, value);
      if (sanitized) out[tripId] = sanitized;
    }
    return out;
  } catch {
    return {};
  }
}

function buildInitialBudgetStateForTrip(trip: TripItinerary): StoredTripBudgetState {
  const scenarios = buildDefaultScenariosForTrip(trip);
  const standard = scenarios[1] ?? scenarios[0];
  return {
    tripId: trip.id,
    config: {
      ...standard.config,
      totalBudgetInr: trip.budgetInr ?? standard.config.totalBudgetInr,
    },
    scenarios,
    activeScenarioId: standard.id,
    updatedAtIso: new Date().toISOString(),
  };
}

interface BudgetContextValue {
  getTripBudgetState: (tripId: string) => StoredTripBudgetState;
  updateBudgetConfig: (tripId: string, patch: Partial<BudgetSimulatorConfig>) => void;
  updateRoadTripConfig: (tripId: string, patch: Partial<RoadTripCalculatorConfig>) => void;
  applyStylePreset: (tripId: string, style: BudgetTravelStyle) => void;
  setCategoryOverride: (tripId: string, category: BudgetCategoryId, amountInr: number | null) => void;
  clearAllOverrides: (tripId: string) => void;
  saveCurrentAsScenario: (tripId: string, slotIndex: 0 | 1 | 2, name: string) => void;
  applyScenarioToTrip: (tripId: string, scenarioId: string) => {
    appliedName: string;
    totalEstimatedInr: number;
  } | null;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({children}: {children: React.ReactNode}) {
  const prefix = useWorkspaceScope();
  const {trips, updateTripMeta} = useItineraryStops();
  const [byTrip, setByTrip] = useState<Record<string, StoredTripBudgetState>>(() =>
    readStoredBudgets(prefix),
  );

  useEffect(() => {
    try {
      writeStorage(prefix + BUDGET_STORAGE_KEY, JSON.stringify(byTrip));
    } catch {
      // ignore storage quota errors
    }
  }, [byTrip]);

  const getTripBudgetState = useCallback(
    (tripId: string): StoredTripBudgetState => {
      const existing = byTrip[tripId];
      if (existing) return existing;
      const exactTrip = trips.find((t) => t.id === tripId);
      if (exactTrip) {
        return buildInitialBudgetStateForTrip(exactTrip);
      }
      const fallbackScenarios = buildFallbackScenariosForId(tripId);
      const standard = fallbackScenarios[1];
      return {
        tripId,
        config: standard.config,
        scenarios: fallbackScenarios,
        activeScenarioId: standard.id,
        updatedAtIso: new Date().toISOString(),
      };
    },
    [byTrip, trips],
  );

  const mutateTripBudget = useCallback(
    (tripId: string, updater: (cur: StoredTripBudgetState) => StoredTripBudgetState) => {
      setByTrip((prev) => {
        const exactTrip = trips.find((t) => t.id === tripId);
        const current =
          prev[tripId] ??
          (exactTrip ? buildInitialBudgetStateForTrip(exactTrip) : getTripBudgetState(tripId));
        return {
          ...prev,
          [tripId]: {
            ...updater(current),
            tripId,
            updatedAtIso: new Date().toISOString(),
          },
        };
      });
    },
    [getTripBudgetState, trips],
  );

  const updateBudgetConfig = useCallback(
    (tripId: string, patch: Partial<BudgetSimulatorConfig>) => {
      mutateTripBudget(tripId, (cur) => {
        const nextDays =
          patch.days !== undefined && Number.isFinite(patch.days)
            ? Math.max(1, Math.min(60, Math.round(patch.days)))
            : cur.config.days;
        const nextNights =
          patch.nights !== undefined && Number.isFinite(patch.nights)
            ? Math.max(0, Math.min(60, Math.round(patch.nights)))
            : patch.days !== undefined
              ? Math.max(0, nextDays - 1)
              : cur.config.nights;
        const nextMode = patch.transportMode ?? cur.config.transportMode;
        const nextRoadTripEnabled =
          patch.roadTrip?.enabled !== undefined
            ? patch.roadTrip.enabled
            : patch.transportMode !== undefined
              ? nextMode === 'Car' || nextMode === 'Bike'
              : cur.config.roadTrip.enabled;
        const nextRoadTrip: RoadTripCalculatorConfig =
          patch.roadTrip !== undefined
            ? {...cur.config.roadTrip, ...patch.roadTrip}
            : patch.transportMode !== undefined
              ? {
                  ...cur.config.roadTrip,
                  enabled: nextRoadTripEnabled,
                  distanceKm:
                    nextRoadTripEnabled && cur.config.roadTrip.distanceKm <= 0
                      ? 650
                      : cur.config.roadTrip.distanceKm,
                }
              : cur.config.roadTrip;

        // Clear stale manual overrides when their direct driver control changes (prevents double-counting or silent no-ops)
        const nextOverrides = {...cur.config.categoryOverridesInr};
        if (nextRoadTrip.enabled && !cur.config.roadTrip.enabled) {
          delete nextOverrides.transportation;
        }
        if (!nextRoadTrip.enabled && cur.config.roadTrip.enabled) {
          delete nextOverrides.fuel;
          delete nextOverrides.tolls;
        }
        if (patch.hotelPerNightInr !== undefined || patch.rooms !== undefined || patch.nights !== undefined) {
          delete nextOverrides.accommodation;
        }
        if (patch.foodPerPersonPerDayInr !== undefined || patch.mealsPerDay !== undefined) {
          delete nextOverrides.food_drinks;
        }
        if (patch.transportFarePerPersonInr !== undefined || patch.transportMode !== undefined) {
          delete nextOverrides.transportation;
        }
        if (patch.entryTicketsPerPersonInr !== undefined) {
          delete nextOverrides.entry_tickets;
        }
        if (patch.activitiesPerPersonInr !== undefined) {
          delete nextOverrides.activities;
        }
        if (patch.localTransportPerDayInr !== undefined) {
          delete nextOverrides.local_transport;
        }
        if (patch.shoppingAllowanceInr !== undefined) {
          delete nextOverrides.shopping;
        }
        if (patch.miscellaneousInr !== undefined) {
          delete nextOverrides.miscellaneous;
        }
        if (
          patch.emergencyReservePercent !== undefined ||
          patch.emergencyReserveFixedInr !== undefined ||
          patch.useFixedEmergencyReserve !== undefined
        ) {
          delete nextOverrides.emergency_reserve;
        }

        const sanitized = sanitizeBudgetConfig(
          {
            ...cur.config,
            ...patch,
            days: nextDays,
            nights: nextNights,
            roadTrip: nextRoadTrip,
            categoryOverridesInr: patch.categoryOverridesInr ?? nextOverrides,
            style: patch.style ?? 'custom',
          },
          tripId,
        );

        return {
          ...cur,
          activeScenarioId: null,
          config: sanitized,
        };
      });
    },
    [mutateTripBudget],
  );

  const updateRoadTripConfig = useCallback(
    (tripId: string, patch: Partial<RoadTripCalculatorConfig>) => {
      mutateTripBudget(tripId, (cur) => {
        const nextRoadTrip: RoadTripCalculatorConfig = {
          ...cur.config.roadTrip,
          ...patch,
        };
        const nextOverrides = {...cur.config.categoryOverridesInr};
        if (nextRoadTrip.enabled) {
          // Ensure intercity transport override is never double-counted with personal vehicle fuel/tolls
          delete nextOverrides.transportation;
          if (patch.distanceKm !== undefined || patch.mileage !== undefined || patch.fuelPriceInr !== undefined || patch.vehicleCount !== undefined || patch.fuelType !== undefined) {
            delete nextOverrides.fuel;
          }
          if (patch.estimatedTollsInr !== undefined) {
            delete nextOverrides.tolls;
          }
        } else {
          delete nextOverrides.fuel;
          delete nextOverrides.tolls;
        }
        const sanitized = sanitizeBudgetConfig(
          {
            ...cur.config,
            style: 'custom',
            roadTrip: nextRoadTrip,
            categoryOverridesInr: nextOverrides,
          },
          tripId,
        );
        return {
          ...cur,
          activeScenarioId: null,
          config: sanitized,
        };
      });
    },
    [mutateTripBudget],
  );

  const applyStylePreset = useCallback(
    (tripId: string, style: BudgetTravelStyle) => {
      if (style === 'custom') {
        updateBudgetConfig(tripId, {style: 'custom'});
        return;
      }
      mutateTripBudget(tripId, (cur) => {
        const preset = buildStylePresetConfig(tripId, style, {
          totalBudgetInr: cur.config.totalBudgetInr,
          travellers: cur.config.travellers,
          days: cur.config.days,
          transportMode: cur.config.transportMode,
        });
        return {
          ...cur,
          activeScenarioId: null,
          config: {
            ...preset,
            nights: cur.config.nights,
          },
        };
      });
    },
    [mutateTripBudget, updateBudgetConfig],
  );

  const setCategoryOverride = useCallback(
    (tripId: string, category: BudgetCategoryId, amountInr: number | null) => {
      mutateTripBudget(tripId, (cur) => {
        const nextOverrides = {...cur.config.categoryOverridesInr};
        if (amountInr === null || !Number.isFinite(amountInr)) {
          delete nextOverrides[category];
        } else {
          nextOverrides[category] = Math.max(0, Math.min(100_000_000, Math.round(amountInr)));
        }
        return {
          ...cur,
          activeScenarioId: null,
          config: {
            ...cur.config,
            style: 'custom',
            categoryOverridesInr: nextOverrides,
          },
        };
      });
    },
    [mutateTripBudget],
  );

  const clearAllOverrides = useCallback(
    (tripId: string) => {
      mutateTripBudget(tripId, (cur) => ({
        ...cur,
        config: {
          ...cur.config,
          categoryOverridesInr: {},
        },
      }));
    },
    [mutateTripBudget],
  );

  const saveCurrentAsScenario = useCallback(
    (tripId: string, slotIndex: 0 | 1 | 2, name: string) => {
      mutateTripBudget(tripId, (cur) => {
        const fallbackScenarios = buildFallbackScenariosForId(tripId);
        const scenarios: BudgetScenario[] = [0, 1, 2].map(
          (i) => cur.scenarios[i] ?? fallbackScenarios[i],
        );
        const cleanName = name.trim() || `Scenario ${slotIndex + 1}`;
        const updatedScenario: BudgetScenario = {
          id: scenarios[slotIndex]?.id ?? `${tripId}_scn_${slotIndex + 1}`,
          name: cleanName,
          style: cur.config.style,
          config: {
            ...cur.config,
            roadTrip: {...cur.config.roadTrip},
            categoryOverridesInr: {...cur.config.categoryOverridesInr},
          },
          savedAtIso: new Date().toISOString(),
        };
        scenarios[slotIndex] = updatedScenario;
        return {
          ...cur,
          scenarios,
          activeScenarioId: updatedScenario.id,
        };
      });
    },
    [mutateTripBudget],
  );

  const applyScenarioToTrip = useCallback(
    (tripId: string, scenarioId: string) => {
      const state = getTripBudgetState(tripId);
      const scenario = state.scenarios.find((s) => s.id === scenarioId);
      if (!scenario) return null;

      const cleanConfig = sanitizeBudgetConfig(scenario.config, tripId);
      const sim = simulateTripBudget(cleanConfig);
      const totalEstimatedInr = Math.round(paiseToInr(sim.totalEstimatedPaise));

      mutateTripBudget(tripId, (cur) => ({
        ...cur,
        activeScenarioId: scenario.id,
        config: {
          ...cleanConfig,
          roadTrip: {...cleanConfig.roadTrip},
          categoryOverridesInr: {...cleanConfig.categoryOverridesInr},
        },
      }));

      const tripExists = trips.some((t) => t.id === tripId);
      if (tripExists) {
        updateTripMeta(tripId, {
          budgetInr: Math.max(0, scenario.config.totalBudgetInr ?? totalEstimatedInr),
          travellers: Math.max(1, scenario.config.travellers),
        });
      }

      return {
        appliedName: scenario.name,
        totalEstimatedInr,
      };
    },
    [getTripBudgetState, mutateTripBudget, trips, updateTripMeta],
  );

  const value = useMemo<BudgetContextValue>(
    () => ({
      getTripBudgetState,
      updateBudgetConfig,
      updateRoadTripConfig,
      applyStylePreset,
      setCategoryOverride,
      clearAllOverrides,
      saveCurrentAsScenario,
      applyScenarioToTrip,
    }),
    [
      getTripBudgetState,
      updateBudgetConfig,
      updateRoadTripConfig,
      applyStylePreset,
      setCategoryOverride,
      clearAllOverrides,
      saveCurrentAsScenario,
      applyScenarioToTrip,
    ],
  );

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudgetSimulator(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudgetSimulator must be used within BudgetProvider');
  return ctx;
}

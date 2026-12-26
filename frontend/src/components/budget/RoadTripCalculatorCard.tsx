import React, {useId} from 'react';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  Car,
  Fuel,
  Gauge,
  Info,
  Milestone,
  Minus,
  Plus,
  Route,
  Zap,
} from 'lucide-react';
import {AnimatedCounter, GLASS_INPUT_CLASS, GlassPanel} from '../glass';
import {
  FUEL_TYPE_META,
  formatPaiseInr,
} from '../../services/budget/budgetSimulatorEngine';
import {useTheme} from '../../store/themeStore';
import type {
  RoadTripCalculatorConfig,
  RoadTripCostBreakdown,
  VehicleFuelType,
} from '../../types';

const FUEL_TYPES: VehicleFuelType[] = ['petrol', 'diesel', 'cng', 'electric'];

function sliderFillStyle(value: number, min: number, max: number): React.CSSProperties {
  const span = Math.max(1, max - min);
  const clamped = Math.min(max, Math.max(min, value));
  const pct = ((clamped - min) / span) * 100;
  return {'--slider-pct': `${pct.toFixed(1)}%`} as React.CSSProperties;
}

interface RoadTripCalculatorCardProps {
  roadTrip: RoadTripCalculatorConfig;
  breakdown: RoadTripCostBreakdown;
  onChangeRoadTrip: (patch: Partial<RoadTripCalculatorConfig>) => void;
}

export function RoadTripCalculatorCard({
  roadTrip,
  breakdown,
  onChangeRoadTrip,
}: RoadTripCalculatorCardProps) {
  const {prefs} = useTheme();
  const fuelGroupId = useId();
  const meta = FUEL_TYPE_META[roadTrip.fuelType] ?? FUEL_TYPE_META.petrol;

  const handleSelectFuelType = (fuelType: VehicleFuelType) => {
    const nextMeta = FUEL_TYPE_META[fuelType];
    onChangeRoadTrip({
      enabled: true,
      fuelType,
      mileage: nextMeta.defaultMileage,
      fuelPriceInr: nextMeta.defaultPriceInr,
    });
  };

  return (
    <GlassPanel variant="strong" goldBorder className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
            {roadTrip.fuelType === 'electric' ? (
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Fuel className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Personal Vehicle Road Trip Calculator · User-Entered Fuel &amp; Toll Rates</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            Fuel, Energy &amp; Tolls Estimator
          </h2>
        </div>

        <label className="inline-flex items-center gap-2.5 min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={roadTrip.enabled}
            onChange={(e) =>
              onChangeRoadTrip({
                enabled: e.target.checked,
                distanceKm:
                  e.target.checked && roadTrip.distanceKm === 0 ? 650 : roadTrip.distanceKm,
              })
            }
            className="accent-[var(--primary)]"
          />
          <span>Include Personal Vehicle in Simulation</span>
        </label>
      </div>

      {/* Fuel Type Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {FUEL_TYPES.map((ft) => {
          const item = FUEL_TYPE_META[ft];
          const active = roadTrip.fuelType === ft;
          const Icon = ft === 'electric' ? Zap : Fuel;
          return (
            <button
              key={ft}
              type="button"
              onClick={() => handleSelectFuelType(ft)}
              aria-pressed={active}
              className={`relative min-h-[54px] px-3.5 py-2.5 rounded-[var(--radius-md)] text-left transition-all cursor-pointer overflow-hidden ${
                active
                  ? 'text-[var(--text-on-gold)]'
                  : 'aevyra-glass-inner text-[var(--text-secondary)] hover:border-[var(--glass-gold-border)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={prefs.reducedMotion ? undefined : `fuelType-${fuelGroupId}`}
                  transition={{type: 'spring', stiffness: 400, damping: 32}}
                  className="absolute inset-0 aevyra-gold-btn"
                  aria-hidden="true"
                />
              )}
              <div className="relative z-10 flex items-start justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold">{item.label}</span>
                  <span className="block text-[11px] opacity-80 font-mono-tabular">
                    {item.mileageUnit} · {item.priceUnit}
                  </span>
                </div>
                <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Inputs + Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 text-xs">
        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <label htmlFor="rt-distance" className="text-[var(--text-secondary)] font-medium inline-flex items-center gap-1">
              <Route className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Distance (km)</span>
            </label>
            <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
              {roadTrip.distanceKm} km
            </span>
          </div>
          <input
            id="rt-distance"
            type="number"
            min={0}
            step={10}
            value={roadTrip.distanceKm}
            onChange={(e) =>
              onChangeRoadTrip({
                enabled: true,
                distanceKm: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
          />
          <input
            type="range"
            min={0}
            max={3000}
            step={25}
            value={Math.min(3000, roadTrip.distanceKm)}
            onChange={(e) =>
              onChangeRoadTrip({enabled: true, distanceKm: Number(e.target.value)})
            }
            aria-label="Planned distance slider"
            style={sliderFillStyle(roadTrip.distanceKm, 0, 3000)}
            className="aevyra-slider"
          />
        </div>

        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <label htmlFor="rt-mileage" className="text-[var(--text-secondary)] font-medium inline-flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Mileage</span>
            </label>
            <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
              {roadTrip.mileage} {meta.mileageUnit}
            </span>
          </div>
          <input
            id="rt-mileage"
            type="number"
            min={0}
            step={0.5}
            value={roadTrip.mileage}
            onChange={(e) =>
              onChangeRoadTrip({
                enabled: true,
                mileage: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
          />
          <input
            type="range"
            min={1}
            max={40}
            step={0.5}
            value={Math.min(40, Math.max(1, roadTrip.mileage))}
            onChange={(e) =>
              onChangeRoadTrip({enabled: true, mileage: Number(e.target.value)})
            }
            aria-label="Vehicle mileage slider"
            style={sliderFillStyle(roadTrip.mileage, 1, 40)}
            className="aevyra-slider"
          />
        </div>

        <label className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2 block">
          <span className="text-[var(--text-secondary)] font-medium flex items-center justify-between">
            <span>{meta.label} Rate</span>
            <span className="font-mono-tabular text-[var(--text-muted)]">{meta.priceUnit}</span>
          </span>
          <input
            type="number"
            min={0}
            step={1}
            value={roadTrip.fuelPriceInr}
            onChange={(e) =>
              onChangeRoadTrip({
                enabled: true,
                fuelPriceInr: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
          />
          <span className="text-[11px] text-[var(--text-muted)] block">
            Enter your regional fuel rate
          </span>
        </label>

        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2">
          <span className="text-[var(--text-secondary)] font-medium block">Vehicles</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChangeRoadTrip({
                  enabled: true,
                  vehicleCount: Math.max(1, roadTrip.vehicleCount - 1),
                })
              }
              aria-label="Decrease vehicles"
              className="min-w-[44px] min-h-[44px] rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <input
              type="number"
              min={1}
              max={20}
              aria-label="Number of vehicles"
              value={roadTrip.vehicleCount}
              onChange={(e) =>
                onChangeRoadTrip({
                  enabled: true,
                  vehicleCount: Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 1))),
                })
              }
              className={`${GLASS_INPUT_CLASS} py-2 text-xs text-center font-mono-tabular`}
            />
            <button
              type="button"
              onClick={() =>
                onChangeRoadTrip({
                  enabled: true,
                  vehicleCount: Math.min(20, roadTrip.vehicleCount + 1),
                })
              }
              aria-label="Increase vehicles"
              className="min-w-[44px] min-h-[44px] rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] block">
            Multiplies required {breakdown.energyUnitLabel}
          </span>
        </div>

        <label className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5 space-y-2 block">
          <span className="text-[var(--text-secondary)] font-medium inline-flex items-center gap-1">
            <Milestone className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Estimated Tolls (₹)</span>
          </span>
          <input
            type="number"
            min={0}
            step={50}
            value={roadTrip.estimatedTollsInr}
            onChange={(e) =>
              onChangeRoadTrip({
                enabled: true,
                estimatedTollsInr: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
          />
          <span className="text-[11px] text-[var(--text-muted)] block">
            User-entered FASTag / highway tolls
          </span>
        </label>
      </div>

      {/* Missing Input Warning */}
      {breakdown.missingInputs.length > 0 && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] bg-amber-500/10 border border-amber-400/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Missing road trip inputs: {breakdown.missingInputs.join(', ')}. Fuel cost defaults to ₹0
            until all values are provided.
          </span>
        </div>
      )}

      {/* Calculated Summary + Animated Output Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">
            Total {meta.label} Required
          </span>
          <p className="text-lg font-semibold font-mono-tabular text-[var(--text-primary)] mt-0.5">
            {breakdown.totalUnitsRequired} {breakdown.energyUnitLabel}
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">
            Estimated Fuel / Energy
          </span>
          <p className="text-lg font-semibold font-mono-tabular text-[var(--text-primary)] mt-0.5">
            <AnimatedCounter
              value={Math.round(breakdown.fuelCostPaise / 100)}
              prefix="₹"
              formatIndian
            />
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] aevyra-glass-inner border-[var(--glass-gold-border)] p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">Total Road Trip Cost</span>
          <p className="text-lg font-semibold font-mono-tabular text-[var(--accent-text)] mt-0.5">
            <AnimatedCounter
              value={Math.round(breakdown.totalRoadTripPaise / 100)}
              prefix="₹"
              formatIndian
            />
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-3.5">
          <span className="text-[11px] text-[var(--text-muted)] block">Running Cost / km</span>
          <p className="text-lg font-semibold font-mono-tabular text-[var(--text-primary)] mt-0.5">
            {formatPaiseInr(breakdown.costPerKmPaise, {forceDecimals: true})}/km
          </p>
        </div>
      </div>

      {/* Explicit Formula + No Double Counting Verification Note */}
      <div className="rounded-[var(--radius-md)] aevyra-glass-inner px-4 py-3 text-xs text-[var(--text-secondary)] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <Car className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Calculation Method &amp; Simulator Sync</span>
          </p>
          <p className="font-mono-tabular text-[11px]">{breakdown.formulaDisplay}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            When personal vehicle mode is active, Fuel and Tolls flow directly into the 11-category
            simulator while intercity ticket fares automatically become ₹0 so transit is never
            double-counted.
          </p>
        </div>
      </div>
    </GlassPanel>
  );
}

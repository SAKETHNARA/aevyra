import React, {useId, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  BedDouble,
  Bike,
  Briefcase,
  Bus,
  Calendar,
  Car,
  Check,
  ChevronDown,
  Compass,
  Crown,
  Minus,
  PencilLine,
  Plane,
  Plus,
  RotateCcw,
  Shield,
  ShoppingBag,
  SlidersHorizontal,
  Ticket,
  Train,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import {AnimatedCounter, GLASS_INPUT_CLASS, GlassPanel, GlassTabs} from '../glass';
import {formatPaiseInr} from '../../services/budget/budgetSimulatorEngine';
import {BUDGET_CATEGORY_COLORS, getBudgetCategoryIcon} from './budgetCategoryMeta';
import {useTheme} from '../../store/themeStore';
import type {
  BudgetCategoryId,
  BudgetSimulationResult,
  BudgetSimulatorConfig,
  BudgetTravelStyle,
  TransportMode,
} from '../../types';

const STYLES: Array<{
  id: BudgetTravelStyle;
  label: string;
  desc: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {id: 'budget', label: 'Budget', desc: 'Hostels, rail & local eateries', icon: Compass},
  {id: 'standard', label: 'Standard', desc: 'Mid-range stays & balanced pace', icon: Briefcase},
  {id: 'premium', label: 'Premium', desc: 'Boutique stays & curated tours', icon: Crown},
  {id: 'custom', label: 'Custom', desc: 'Tailored inputs & overrides', icon: SlidersHorizontal},
];

const TRANSPORT_OPTIONS: Array<{
  mode: TransportMode;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {mode: 'Train', icon: Train},
  {mode: 'Flight', icon: Plane},
  {mode: 'Car', icon: Car},
  {mode: 'Bike', icon: Bike},
  {mode: 'Bus', icon: Bus},
];

const FIXED_RESERVE_PRESETS = [1500, 3000, 5000, 10000];

function sliderFillStyle(value: number, min: number, max: number): React.CSSProperties {
  const span = Math.max(1, max - min);
  const clamped = Math.min(max, Math.max(min, value));
  const pct = ((clamped - min) / span) * 100;
  return {'--slider-pct': `${pct.toFixed(1)}%`} as React.CSSProperties;
}

interface BudgetSimulatorControlsProps {
  config: BudgetSimulatorConfig;
  simulation: BudgetSimulationResult;
  onChangeConfig: (patch: Partial<BudgetSimulatorConfig>) => void;
  onApplyStyle: (style: BudgetTravelStyle) => void;
  onOverrideCategory: (category: BudgetCategoryId, amountInr: number | null) => void;
  onClearOverrides: () => void;
  onOpenRoadTripTab?: () => void;
}

export function BudgetSimulatorControls({
  config,
  simulation,
  onChangeConfig,
  onApplyStyle,
  onOverrideCategory,
  onClearOverrides,
  onOpenRoadTripTab,
}: BudgetSimulatorControlsProps) {
  const {prefs} = useTheme();
  const styleGroupId = useId();
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<BudgetCategoryId[]>([]);

  const overrideCount = Object.keys(config.categoryOverridesInr).length;

  const toggleCategoryExpand = (id: BudgetCategoryId) => {
    setExpandedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const allExpanded = expandedCategoryIds.length === simulation.categories.length;
  const toggleExpandAll = () => {
    setExpandedCategoryIds(allExpanded ? [] : simulation.categories.map((c) => c.id));
  };

  return (
    <div className="space-y-6">
      {/* 1. Travel Style Selection + Simulator Controls */}
      <GlassPanel variant="strong" goldBorder className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Real-Time Budget Simulator · Illustrative User-Editable Estimates</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Travel Style &amp; Cost Drivers
            </h2>
          </div>

          <span className="text-xs text-[var(--text-muted)]">
            Active style:{' '}
            <strong className="text-[var(--accent-text)] capitalize">{config.style}</strong>
          </span>
        </div>

        {/* Interactive Travel Style Glass Cards */}
        <div
          role="radiogroup"
          aria-label="Select travel style"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
        >
          {STYLES.map((st) => {
            const Icon = st.icon;
            const active = config.style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onApplyStyle(st.id)}
                className={`relative rounded-[var(--radius-md)] p-4 text-left transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-start justify-between gap-3 overflow-hidden ${
                  active
                    ? 'border border-[var(--glass-gold-border)] text-[var(--text-on-gold)]'
                    : 'aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={prefs.reducedMotion ? undefined : `travelStyle-${styleGroupId}`}
                    transition={{type: 'spring', stiffness: 400, damping: 32}}
                    className="absolute inset-0 aevyra-gold-btn"
                    aria-hidden="true"
                  />
                )}
                <div className="relative z-10 flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-[var(--radius-sm)] flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-black/15 text-[var(--text-on-gold)]'
                        : 'bg-[var(--glass-surface)] border border-[var(--glass-border)] text-[var(--accent-text)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight">{st.label}</p>
                    <p
                      className={`text-[11px] leading-snug mt-0.5 ${
                        active ? 'opacity-90' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {st.desc}
                    </p>
                  </div>
                </div>
                {active && (
                  <span className="relative z-10 w-5 h-5 rounded-full bg-black/15 flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Core Budget, Travellers, Duration, Transport */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Target Budget */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between text-xs gap-2">
              <label
                htmlFor="sim-total-budget"
                className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Target Budget (₹)</span>
              </label>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
                ₹{config.totalBudgetInr.toLocaleString('en-IN')}
              </span>
            </div>
            <input
              id="sim-total-budget"
              type="number"
              min={0}
              step={1}
              value={config.totalBudgetInr}
              onChange={(e) =>
                onChangeConfig({totalBudgetInr: Math.max(0, Number(e.target.value) || 0)})
              }
              className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
            />
            <input
              type="range"
              min={0}
              max={250000}
              step={100}
              value={Math.min(250000, Math.max(0, config.totalBudgetInr))}
              onChange={(e) => onChangeConfig({totalBudgetInr: Number(e.target.value)})}
              aria-label="Total trip budget slider"
              style={sliderFillStyle(config.totalBudgetInr, 0, 250000)}
              className="aevyra-slider"
            />
            <div className="flex justify-between text-[10px] font-mono-tabular text-[var(--text-muted)]">
              <span>₹0</span>
              <span>₹2.5L</span>
            </div>
          </div>

          {/* Travellers */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between text-xs gap-2">
              <label
                htmlFor="sim-travellers"
                className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Travellers</span>
              </label>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
                {config.travellers} {config.travellers === 1 ? 'person' : 'people'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextT = Math.max(1, config.travellers - 1);
                  onChangeConfig({
                    travellers: nextT,
                    rooms: Math.max(1, Math.ceil(nextT / 2)),
                  });
                }}
                aria-label="Decrease travellers"
                className="min-w-[44px] min-h-[44px] rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <input
                id="sim-travellers"
                type="number"
                min={1}
                max={50}
                value={config.travellers}
                onChange={(e) => {
                  const nextT = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)));
                  onChangeConfig({
                    travellers: nextT,
                    rooms: Math.max(1, Math.ceil(nextT / 2)),
                  });
                }}
                className={`${GLASS_INPUT_CLASS} py-2 text-xs text-center font-mono-tabular`}
              />
              <button
                type="button"
                onClick={() => {
                  const nextT = Math.min(50, config.travellers + 1);
                  onChangeConfig({
                    travellers: nextT,
                    rooms: Math.max(1, Math.ceil(nextT / 2)),
                  });
                }}
                aria-label="Increase travellers"
                className="min-w-[44px] min-h-[44px] rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <input
              type="range"
              min={1}
              max={12}
              value={Math.min(12, config.travellers)}
              onChange={(e) => {
                const nextT = Number(e.target.value);
                onChangeConfig({
                  travellers: nextT,
                  rooms: Math.max(1, Math.ceil(nextT / 2)),
                });
              }}
              aria-label="Travellers slider"
              style={sliderFillStyle(config.travellers, 1, 12)}
              className="aevyra-slider"
            />
          </div>

          {/* Days & Nights */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between text-xs gap-2">
              <label
                htmlFor="sim-days"
                className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Days / Nights</span>
              </label>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
                {config.days}D / {config.nights}N
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="sim-days"
                type="number"
                min={1}
                max={60}
                value={config.days}
                onChange={(e) => {
                  const d = Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1)));
                  onChangeConfig({days: d, nights: Math.max(0, d - 1)});
                }}
                aria-label="Number of days"
                className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
              />
              <input
                type="number"
                min={0}
                max={60}
                value={config.nights}
                onChange={(e) =>
                  onChangeConfig({
                    nights: Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))),
                  })
                }
                aria-label="Number of nights"
                className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
              />
            </div>
            <input
              type="range"
              min={1}
              max={15}
              value={Math.min(15, config.days)}
              onChange={(e) => {
                const d = Number(e.target.value);
                onChangeConfig({days: d, nights: Math.max(0, d - 1)});
              }}
              aria-label="Trip duration days slider"
              style={sliderFillStyle(config.days, 1, 15)}
              className="aevyra-slider"
            />
          </div>

          {/* Primary Transport Mode */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Transport Mode</span>
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
                {config.transportMode}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {TRANSPORT_OPTIONS.map(({mode, icon: Icon}) => {
                const active = config.transportMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeConfig({transportMode: mode})}
                    aria-pressed={active}
                    className={`min-h-[38px] px-2 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                      active
                        ? 'aevyra-gold-btn'
                        : 'bg-[var(--glass-surface)] border border-[var(--glass-border-subtle)] text-[var(--text-secondary)] hover:border-[var(--glass-gold-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{mode}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              {config.roadTrip.enabled
                ? 'Road trip fuel & tolls mode enabled.'
                : 'Uses per-traveller fare estimate below.'}
            </p>
          </div>
        </div>

        {/* Detailed Cost Driver Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Accommodation */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <BedDouble className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Accommodation</span>
              </p>
              <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                {formatPaiseInr(simulation.categoryMap.accommodation.plannedPaise)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Hotel / Night (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={200}
                  value={config.hotelPerNightInr}
                  onChange={(e) =>
                    onChangeConfig({hotelPerNightInr: Math.max(0, Number(e.target.value) || 0)})
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Rooms</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={config.rooms}
                  onChange={(e) =>
                    onChangeConfig({
                      rooms: Math.max(1, Math.min(25, Math.round(Number(e.target.value) || 1))),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={20000}
              step={250}
              value={Math.min(20000, config.hotelPerNightInr)}
              onChange={(e) => onChangeConfig({hotelPerNightInr: Number(e.target.value)})}
              aria-label="Hotel cost per night slider"
              style={sliderFillStyle(config.hotelPerNightInr, 0, 20000)}
              className="aevyra-slider"
            />
          </div>

          {/* Food & Drinks */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Food &amp; Drinks</span>
              </p>
              <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                {formatPaiseInr(simulation.categoryMap.food_drinks.plannedPaise)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Per Person / Day (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={config.foodPerPersonPerDayInr}
                  onChange={(e) =>
                    onChangeConfig({
                      foodPerPersonPerDayInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Meals / Day</span>
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={config.mealsPerDay}
                  onChange={(e) =>
                    onChangeConfig({
                      mealsPerDay: Math.max(0, Math.min(6, Math.round(Number(e.target.value) || 0))),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={4000}
              step={50}
              value={Math.min(4000, config.foodPerPersonPerDayInr)}
              onChange={(e) => onChangeConfig({foodPerPersonPerDayInr: Number(e.target.value)})}
              aria-label="Food budget per person slider"
              style={sliderFillStyle(config.foodPerPersonPerDayInr, 0, 4000)}
              className="aevyra-slider"
            />
          </div>

          {/* Intercity & Local Transit */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Intercity &amp; Local Transit</span>
              </p>
              <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                {formatPaiseInr(
                  simulation.categoryMap.transportation.plannedPaise +
                    simulation.categoryMap.local_transport.plannedPaise,
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Fare / Person (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  disabled={config.roadTrip.enabled}
                  value={config.transportFarePerPersonInr}
                  onChange={(e) =>
                    onChangeConfig({
                      transportFarePerPersonInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular disabled:opacity-50`}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Local / Day (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={config.localTransportPerDayInr}
                  onChange={(e) =>
                    onChangeConfig({
                      localTransportPerDayInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={5000}
              step={50}
              value={Math.min(5000, config.localTransportPerDayInr)}
              onChange={(e) => onChangeConfig({localTransportPerDayInr: Number(e.target.value)})}
              aria-label="Local transport per day slider"
              style={sliderFillStyle(config.localTransportPerDayInr, 0, 5000)}
              className="aevyra-slider"
            />
            {config.roadTrip.enabled && onOpenRoadTripTab && (
              <button
                type="button"
                onClick={onOpenRoadTripTab}
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                Road trip fuel &amp; tolls active — edit in Road Trip Calculator →
              </button>
            )}
          </div>

          {/* Entry Tickets & Activities */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Tickets &amp; Activities</span>
              </p>
              <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                {formatPaiseInr(
                  simulation.categoryMap.entry_tickets.plannedPaise +
                    simulation.categoryMap.activities.plannedPaise,
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Tickets / Person (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={config.entryTicketsPerPersonInr}
                  onChange={(e) =>
                    onChangeConfig({
                      entryTicketsPerPersonInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Activities / Person (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={config.activitiesPerPersonInr}
                  onChange={(e) =>
                    onChangeConfig({
                      activitiesPerPersonInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={10000}
              step={100}
              value={Math.min(10000, config.activitiesPerPersonInr)}
              onChange={(e) => onChangeConfig({activitiesPerPersonInr: Number(e.target.value)})}
              aria-label="Activities budget per person slider"
              style={sliderFillStyle(config.activitiesPerPersonInr, 0, 10000)}
              className="aevyra-slider"
            />
          </div>

          {/* Shopping & Miscellaneous */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Shopping &amp; Miscellaneous</span>
              </p>
              <span className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                {formatPaiseInr(
                  simulation.categoryMap.shopping.plannedPaise +
                    simulation.categoryMap.miscellaneous.plannedPaise,
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Shopping Total (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={config.shoppingAllowanceInr}
                  onChange={(e) =>
                    onChangeConfig({shoppingAllowanceInr: Math.max(0, Number(e.target.value) || 0)})
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">Misc Total (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={config.miscellaneousInr}
                  onChange={(e) =>
                    onChangeConfig({miscellaneousInr: Math.max(0, Number(e.target.value) || 0)})
                  }
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                />
              </label>
            </div>
            <input
              type="range"
              min={0}
              max={25000}
              step={250}
              value={Math.min(25000, config.shoppingAllowanceInr)}
              onChange={(e) => onChangeConfig({shoppingAllowanceInr: Number(e.target.value)})}
              aria-label="Shopping allowance slider"
              style={sliderFillStyle(config.shoppingAllowanceInr, 0, 25000)}
              className="aevyra-slider"
            />
          </div>

          {/* Dedicated Emergency Reserve Experience */}
          <div className="rounded-[var(--radius-md)] aevyra-glass-inner border-[var(--glass-gold-border)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Emergency Reserve</span>
              </p>
              <span className="font-mono-tabular text-sm font-semibold text-[var(--accent-text)]">
                <AnimatedCounter
                  value={Math.round(simulation.emergencyReservePaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </span>
            </div>

            <GlassTabs<'percent' | 'fixed'>
              ariaLabel="Emergency reserve calculation mode"
              value={config.useFixedEmergencyReserve ? 'fixed' : 'percent'}
              onChange={(mode) =>
                onChangeConfig({useFixedEmergencyReserve: mode === 'fixed'})
              }
              items={[
                {id: 'percent', label: 'Percentage %'},
                {id: 'fixed', label: 'Fixed Amount ₹'},
              ]}
              className="w-full grid grid-cols-2"
            />

            {config.useFixedEmergencyReserve ? (
              <div className="space-y-2 text-xs">
                <label className="space-y-1 block">
                  <span className="text-[var(--text-muted)] block">Fixed Reserve Buffer (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={config.emergencyReserveFixedInr}
                    onChange={(e) =>
                      onChangeConfig({
                        emergencyReserveFixedInr: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {FIXED_RESERVE_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => onChangeConfig({emergencyReserveFixedInr: amt})}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                        config.emergencyReserveFixedInr === amt
                          ? 'aevyra-gold-btn font-semibold'
                          : 'bg-[var(--glass-surface)] border border-[var(--glass-border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Subtotal Buffer (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={1}
                    value={config.emergencyReservePercent}
                    onChange={(e) =>
                      onChangeConfig({
                        emergencyReservePercent: Math.max(
                          0,
                          Math.min(30, Math.round(Number(e.target.value) || 0)),
                        ),
                      })
                    }
                    aria-label="Emergency reserve percentage"
                    className={`${GLASS_INPUT_CLASS} w-20 py-1.5 text-right text-xs font-mono-tabular`}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={config.emergencyReservePercent}
                  onChange={(e) =>
                    onChangeConfig({emergencyReservePercent: Number(e.target.value)})
                  }
                  aria-label="Emergency reserve percentage slider"
                  style={sliderFillStyle(config.emergencyReservePercent, 0, 30)}
                  className="aevyra-slider"
                />
              </div>
            )}

            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Accounts for{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">
                {simulation.categoryMap.emergency_reserve.sharePercent}%
              </strong>{' '}
              of total estimated spend (added once on top of the {formatPaiseInr(simulation.subtotalBeforeReservePaise)} subtotal).
            </p>
          </div>
        </div>
      </GlassPanel>

      {/* 2. Eleven Interactive Expense Category Cards */}
      <GlassPanel variant="strong" goldBorder className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div>
            <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              All 11 Expense Categories
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Inspect calculation basis, enter manual overrides per category, or reset back to formula.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleExpandAll}
              className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {allExpanded ? 'Collapse Details' : 'Expand All 11'}
            </button>
            {overrideCount > 0 && (
              <button
                type="button"
                onClick={onClearOverrides}
                className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Reset {overrideCount} Overrides</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {simulation.categories.map((cat) => {
            const CatIcon = getBudgetCategoryIcon(cat.id);
            const catColor = BUDGET_CATEGORY_COLORS[cat.id];
            const isExpanded = expandedCategoryIds.includes(cat.id);

            return (
              <div
                key={cat.id}
                className={`rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-3 transition-colors ${
                  cat.isOverridden ? 'border-[var(--glass-gold-border)]' : ''
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border-subtle)] flex items-center justify-center shrink-0"
                      style={{color: catColor}}
                    >
                      <CatIcon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {cat.label}
                        </span>
                        {cat.isOverridden && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-text)]">
                            <PencilLine className="w-3 h-3" aria-hidden="true" />
                            <span>Manual Override</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                        {cat.basisNote}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-tabular text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                      {formatPaiseInr(cat.plannedPaise)}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--accent-text)]">
                      {cat.sharePercent}% of total
                    </p>
                  </div>
                </div>

                {/* Contribution Progress Bar */}
                <div className="h-1.5 rounded-full bg-[var(--glass-surface)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${cat.plannedPaise > 0 ? Math.max(3, cat.sharePercent) : 0}%`,
                      backgroundColor: catColor,
                    }}
                  />
                </div>

                {/* Quick Override Input + Expand Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor={`cat-override-${cat.id}`} className="text-[11px] text-[var(--text-muted)]">
                      Estimate ₹
                    </label>
                    <input
                      id={`cat-override-${cat.id}`}
                      type="number"
                      min={0}
                      step={100}
                      value={Math.round(cat.plannedInr)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          onOverrideCategory(cat.id, 0);
                          return;
                        }
                        const parsed = Number(raw);
                        if (Number.isFinite(parsed) && parsed >= 0) {
                          onOverrideCategory(cat.id, parsed);
                        }
                      }}
                      aria-label={`Estimated INR for ${cat.label}`}
                      className={`${GLASS_INPUT_CLASS} w-28 py-1.5 text-right text-xs font-mono-tabular`}
                    />
                    {cat.isOverridden && (
                      <button
                        type="button"
                        onClick={() => onOverrideCategory(cat.id, null)}
                        title={`Reset ${cat.label} to formula`}
                        aria-label={`Reset ${cat.label} override`}
                        className="min-h-[34px] px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--glass-surface)] border border-[var(--glass-border-subtle)] hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleCategoryExpand(cat.id)}
                    aria-expanded={isExpanded}
                    className="min-h-[34px] px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{isExpanded ? 'Less' : 'Details'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Expandable Details Drawer */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={prefs.reducedMotion ? false : {opacity: 0, height: 0}}
                      animate={{opacity: 1, height: 'auto'}}
                      exit={prefs.reducedMotion ? undefined : {opacity: 0, height: 0}}
                      transition={
                        prefs.reducedMotion ? {duration: 0} : {duration: 0.2, ease: [0.16, 1, 0.3, 1]}
                      }
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5 border-t border-[var(--glass-border-subtle)] space-y-2 text-xs text-[var(--text-secondary)]">
                        <p>
                          <strong className="text-[var(--text-primary)]">Formula Basis:</strong>{' '}
                          {cat.basisNote}
                        </p>
                        {(cat.id === 'fuel' || cat.id === 'tolls') && onOpenRoadTripTab && (
                          <button
                            type="button"
                            onClick={onOpenRoadTripTab}
                            className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                          >
                            Configure distance, mileage &amp; tolls in Road Trip Calculator →
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </GlassPanel>
    </div>
  );
}

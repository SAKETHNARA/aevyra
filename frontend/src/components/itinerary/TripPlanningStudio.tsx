import React, {useId, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Bike,
  Bus,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Footprints,
  Landmark,
  Layers,
  MapPin,
  Minus,
  Mountain,
  Plane,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Train,
  Trees,
  User,
  Users,
  Utensils,
  Wallet,
  Waves,
  X,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {
  AnimatedCounter,
  GLASS_INPUT_CLASS,
  GlassButton,
  GlassTabs,
} from '../glass';
import {DestinationMedia} from '../ui/DestinationMedia';
import {useBudgetSimulator} from '../../store/budgetStore';
import {useTheme} from '../../store/themeStore';
import {paiseToInr, simulateTripBudget} from '../../services/budget/budgetSimulatorEngine';
import type {
  Destination,
  PlanningMode,
  TransportMode,
  TripItinerary,
  TripPlanFormValues,
  TripSummaryMetrics,
} from '../../types';

type PlanningStepId = 'destination' | 'dates' | 'travellers' | 'preferences' | 'budget';

const PLANNING_STEPS: Array<{
  id: PlanningStepId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {id: 'destination', label: 'Destination', shortLabel: 'Places', icon: MapPin},
  {id: 'dates', label: 'Travel Dates', shortLabel: 'Dates', icon: Calendar},
  {id: 'travellers', label: 'Travellers', shortLabel: 'Group', icon: Users},
  {id: 'preferences', label: 'Preferences', shortLabel: 'Style', icon: Compass},
  {id: 'budget', label: 'Budget & Review', shortLabel: 'Budget', icon: Wallet},
];

const TRANSPORT_OPTIONS: Array<{
  mode: TransportMode;
  hint: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {mode: 'Train', hint: 'Scenic Indian rail', icon: Train},
  {mode: 'Flight', hint: 'Fast regional hop', icon: Plane},
  {mode: 'Car', hint: 'Flexible road trip', icon: Car},
  {mode: 'Bike', hint: 'Mountain & coastal ride', icon: Bike},
  {mode: 'Bus', hint: 'Overnight & state coach', icon: Bus},
];

const INTEREST_CARDS: Array<{
  label: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {label: 'Mountains & Passes', icon: Mountain},
  {label: 'Heritage & Architecture', icon: Landmark},
  {label: 'Lakes & Coastline', icon: Waves},
  {label: 'Tea & Coffee Estates', icon: Trees},
  {label: 'Local Culinary', icon: Utensils},
  {label: 'Slow Walks', icon: Footprints},
];

const TRAVELLER_PRESETS: Array<{
  id: string;
  label: string;
  count: number;
  caption: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden']}>;
}> = [
  {id: 'solo', label: 'Solo', count: 1, caption: '1 traveller', icon: User},
  {id: 'couple', label: 'Couple', count: 2, caption: '2 travellers', icon: Users},
  {id: 'family', label: 'Family', count: 4, caption: '4 travellers', icon: Users},
  {id: 'group', label: 'Friends', count: 6, caption: '6 travellers', icon: Users},
];

const FOOD_PRESETS = [
  'Local Regional & Vegetarian',
  'Regional Cuisine & Seafood',
  'Strictly Vegetarian / Sattvic',
  'Café & Street Culinary',
];

const BUDGET_PRESETS = [500, 3000, 10000, 40000];

const DURATION_PRESETS = [
  {label: 'Weekend (3d)', days: 3},
  {label: 'Classic (5d)', days: 5},
  {label: 'Extended (7d)', days: 7},
];

function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

function addOffsetDaysIso(startIso: string, offsetDays: number): string {
  const start = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(start.getTime())) return startIso;
  const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offsetDays);
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const d = String(next.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface TripPlanningStudioProps {
  form: TripPlanFormValues;
  setForm: React.Dispatch<React.SetStateAction<TripPlanFormValues>>;
  todayIso: string;
  activeTrip: TripItinerary;
  summary: TripSummaryMetrics;
  customDestInput: string;
  setCustomDestInput: React.Dispatch<React.SetStateAction<string>>;
  errors: string[];
  validationStatus: string | null;
  setValidationStatus: React.Dispatch<React.SetStateAction<string | null>>;
  onToggleDestination: (name: string) => void;
  onAddCustomDestination: () => void;
  onToggleInterest: (interest: string) => void;
  onStartLocationChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onApplyAndOptimize: () => void;
  onAskAiDraft?: () => void;
  onCreateNewBlankTrip: () => void;
  onClose: () => void;
  onOpenDestinationInfo: (dest: Destination) => void;
}

export function TripPlanningStudio({
  form,
  setForm,
  todayIso,
  activeTrip,
  summary,
  customDestInput,
  setCustomDestInput,
  errors,
  validationStatus,
  setValidationStatus,
  onToggleDestination,
  onAddCustomDestination,
  onToggleInterest,
  onStartLocationChange,
  onSubmit,
  onApplyAndOptimize,
  onAskAiDraft,
  onCreateNewBlankTrip,
  onClose,
  onOpenDestinationInfo,
}: TripPlanningStudioProps) {
  const {prefs} = useTheme();
  const {getTripBudgetState} = useBudgetSimulator();
  const stepPillGroupId = useId();

  const [activeStep, setActiveStep] = useState<PlanningStepId>('destination');
  const [advanced, setAdvanced] = useState(false);
  const [showAllSections, setShowAllSections] = useState(false);
  const [destSearch, setDestSearch] = useState('');

  const stepIndex = PLANNING_STEPS.findIndex((s) => s.id === activeStep);

  const filteredDestinations = useMemo(() => {
    const q = destSearch.trim().toLowerCase();
    if (!q) return SAMPLE_DESTINATIONS;
    return SAMPLE_DESTINATIONS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q),
    );
  }, [destSearch]);

  const primaryDestination: Destination = useMemo(() => {
    for (const selectedName of form.destinations) {
      const matched = SAMPLE_DESTINATIONS.find(
        (d) => d.name.toLowerCase() === selectedName.toLowerCase(),
      );
      if (matched) return matched;
    }
    return SAMPLE_DESTINATIONS[0];
  }, [form.destinations]);

  const tripDaysCount = useMemo(() => {
    const d = diffDaysInclusive(form.startDate, form.endDate);
    return d > 0 ? d : 0;
  }, [form.startDate, form.endDate]);

  const nightsCount = Math.max(0, tripDaysCount - 1);
  const dateRangeInvalid =
    !form.startDate ||
    !form.endDate ||
    form.startDate < todayIso ||
    form.endDate < form.startDate ||
    tripDaysCount > 60;

  // Read live Intelligent Travel Budget Simulator state (zero duplication)
  const budgetState = getTripBudgetState(activeTrip.id);
  const simulatedBudget = useMemo(
    () =>
      simulateTripBudget({
        ...budgetState.config,
        totalBudgetInr: form.totalBudgetInr ?? budgetState.config.totalBudgetInr,
        travellers: Math.max(1, form.travellers || budgetState.config.travellers),
        days: Math.max(1, tripDaysCount || budgetState.config.days),
        nights: Math.max(0, (tripDaysCount || budgetState.config.days) - 1),
        transportMode: form.transport,
        hotelPerNightInr: form.hotelPerNightInr ?? budgetState.config.hotelPerNightInr,
      }),
    [budgetState.config, form.totalBudgetInr, form.travellers, tripDaysCount, form.transport, form.hotelPerNightInr],
  );

  const simulatedTotalInr = Math.round(paiseToInr(simulatedBudget.totalEstimatedPaise));
  const simulatedPerTravellerInr = Math.round(paiseToInr(simulatedBudget.costPerTravellerPaise));
  const targetBudget = Math.max(0, Number(form.totalBudgetInr) || 0);
  const utilizationPct =
    targetBudget > 0 ? Math.min(130, Math.round((simulatedTotalInr / targetBudget) * 100)) : 0;

  const isSectionVisible = (id: PlanningStepId) => showAllSections || activeStep === id;

  const handleSetDurationDays = (days: number) => {
    const baseStart = form.startDate && form.startDate >= todayIso ? form.startDate : todayIso;
    const nextEnd = addOffsetDaysIso(baseStart, Math.max(0, days - 1));
    setForm((p) => ({...p, startDate: baseStart, endDate: nextEnd}));
    setValidationStatus(null);
  };

  const goToNextStep = () => {
    if (stepIndex < PLANNING_STEPS.length - 1) {
      setActiveStep(PLANNING_STEPS[stepIndex + 1].id);
    }
  };

  const goToPrevStep = () => {
    if (stepIndex > 0) {
      setActiveStep(PLANNING_STEPS[stepIndex - 1].id);
    }
  };

  return (
    <motion.section
      aria-label="Trip planning setup workspace"
      initial={prefs.reducedMotion ? false : {opacity: 0, y: -10}}
      animate={{opacity: 1, y: 0}}
      exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -8}}
      transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.32, ease: [0.16, 1, 0.3, 1]}}
      className="rounded-[var(--radius-glass)] aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] p-5 sm:p-6 space-y-5"
    >
      {/* Top Studio Header + Guided/All Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--glass-border)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[var(--radius-md)] aevyra-glass-inner border border-[var(--glass-border-strong)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-tight">
              Trip Planning Studio
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Configure destinations, dates, travellers, and target budget — values stay preserved across sections.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAllSections((v) => !v)}
            className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{showAllSections ? 'Guided Steps' : 'Show All Sections'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip planning studio"
            className="min-w-[44px] min-h-[44px] rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div role="group" aria-label="Planning detail" className="flex flex-wrap gap-2">
        {['Quick Plan', 'Advanced Plan'].map((label, index) => (
          <button type="button" key={label} aria-pressed={advanced === Boolean(index)}
            onClick={() => setAdvanced(Boolean(index))}
            className="min-h-11 px-4 rounded-full aevyra-glass-inner aria-pressed:aevyra-gold-btn aria-pressed:font-bold">
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{advanced
        ? 'Select multiple stops, set travel hours and choose transport. Adjust accommodation and category allowances in Expenses.'
        : 'Choose your places, dates, group size, interests and budget. Advanced settings stay unchanged.'}</p>
      {/* Animated Step Indicator Rail */}
      {!showAllSections && (
        <div className="space-y-2.5">
          <div
            role="tablist"
            aria-label="Trip planning steps"
            className="flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar pb-1"
          >
            {PLANNING_STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isActive = step.id === activeStep;
              const isCompleted = idx < stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveStep(step.id)}
                  className={`relative min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    isActive
                      ? 'text-[var(--text-on-gold)]'
                      : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={prefs.reducedMotion ? undefined : `planStep-${stepPillGroupId}`}
                      transition={{type: 'spring', stiffness: 420, damping: 34}}
                      className="absolute inset-0 rounded-full aevyra-gold-btn"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span className="font-mono-tabular text-[11px] opacity-85">{idx + 1}.</span>
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">{step.label}</span>
                    <span className="sm:hidden">{step.shortLabel}</span>
                    {isCompleted && !isActive && (
                      <Check className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Refined Progress Bar */}
          <div className="h-1 w-full rounded-full bg-[var(--glass-light)] overflow-hidden">
            <motion.div
              className="h-full rounded-full"
              style={{background: 'var(--gold-gradient)'}}
              initial={false}
              animate={{width: `${((stepIndex + 1) / PLANNING_STEPS.length) * 100}%`}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.3, ease: [0.16, 1, 0.3, 1]}}
            />
          </div>
        </div>
      )}

      {/* Split-Screen Workspace: Form Controls (Left 7 cols) + Live Trip Summary (Right 5 cols) */}
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={showAllSections ? 'all-sections' : activeStep}
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -6}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}}
              className="space-y-5"
            >
              {/* STEP 1: DESTINATION SELECTION */}
              {isSectionVisible('destination') && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      01. Starting Point &amp; Destinations
                    </h3>
                    <span className="text-xs font-mono-tabular text-[var(--accent-text)]">
                      {form.destinations.length} selected
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="studio-start-location"
                        className="text-xs font-semibold text-[var(--text-secondary)] block"
                      >
                        Starting City
                      </label>
                      <input
                        id="studio-start-location"
                        type="text"
                        value={form.startingLocation}
                        onChange={(e) => onStartLocationChange(e.target.value)}
                        className={GLASS_INPUT_CLASS}
                        placeholder="e.g., Hyderabad, Bengaluru, Delhi"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="studio-dest-filter"
                        className="text-xs font-semibold text-[var(--text-secondary)] block"
                      >
                        Filter Curated Destinations
                      </label>
                      <div className="relative">
                        <Search
                          className="w-3.5 h-3.5 text-[var(--accent-text)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="studio-dest-filter"
                          type="search"
                          value={destSearch}
                          onChange={(e) => setDestSearch(e.target.value)}
                          placeholder="Search Manali, Ladakh, Jaipur, Goa..."
                          className={`${GLASS_INPUT_CLASS} pl-9`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Selected destinations removable chips */}
                  {form.destinations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {form.destinations.map((destName) => (
                        <button
                          key={destName}
                          type="button"
                          onClick={() => onToggleDestination(destName)}
                          aria-label={`Remove ${destName} from trip destinations`}
                          className="min-h-[34px] pl-3 pr-2.5 py-1 rounded-full aevyra-gold-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>{destName}</span>
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Cinematic Destination Selection Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {filteredDestinations.map((dest) => {
                      const active = form.destinations.includes(dest.name);
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => onToggleDestination(dest.name)}
                          aria-pressed={active}
                          className={`group relative rounded-xl overflow-hidden text-left border transition-all duration-200 cursor-pointer min-h-[104px] flex flex-col justify-end p-2.5 ${
                            active
                              ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/50'
                              : 'border-[var(--glass-border)] hover:border-[var(--glass-gold-border)]'
                          }`}
                        >
                          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                            <DestinationMedia
                              imageUrl={dest.imageUrl}
                              illustrationVariant={dest.illustrationVariant}
                              alt=""
                              className="transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15" />
                          </div>

                          <div
                            className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                              active
                                ? 'aevyra-gold-btn'
                                : 'bg-slate-950/55 border border-white/30 text-transparent'
                            }`}
                            aria-hidden="true"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </div>

                          <div className="relative z-10 space-y-0.5">
                            <p className="font-display text-base font-semibold text-white leading-tight truncate">
                              {dest.name}
                            </p>
                            <p className="text-[11px] text-white/75 truncate">
                              {dest.state} · {dest.category}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Add Custom Indian City */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customDestInput}
                      onChange={(e) => setCustomDestInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onAddCustomDestination();
                        }
                      }}
                      placeholder="Add any custom Indian city or region..."
                      aria-label="Add custom Indian destination"
                      className={`flex-1 min-w-0 ${GLASS_INPUT_CLASS} text-xs py-2`}
                    />
                    <GlassButton
                      type="button"
                      size="sm"
                      variant="glass"
                      onClick={onAddCustomDestination}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add City</span>
                    </GlassButton>
                  </div>
                </div>
              )}

              {/* STEP 2: TRAVEL DATES & DAILY WINDOW */}
              {isSectionVisible('dates') && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      02. Travel Dates &amp; Daily Hours
                    </h3>
                    <span className="text-xs font-mono-tabular text-[var(--accent-text)]">
                      {tripDaysCount > 0
                        ? `${tripDaysCount} ${tripDaysCount === 1 ? 'day' : 'days'} · ${nightsCount} ${
                            nightsCount === 1 ? 'night' : 'nights'
                          }`
                        : 'Select valid range'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                        Departure Date
                      </span>
                      <input
                        type="date"
                        min={todayIso}
                        value={form.startDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setForm((p) => ({
                            ...p,
                            startDate: nextStart,
                            endDate: p.endDate && p.endDate < nextStart ? nextStart : p.endDate,
                          }));
                          setValidationStatus(null);
                        }}
                        className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                      />
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                        Return Date
                      </span>
                      <input
                        type="date"
                        min={form.startDate || todayIso}
                        value={form.endDate}
                        onChange={(e) => {
                          setForm((p) => ({...p, endDate: e.target.value}));
                          setValidationStatus(null);
                        }}
                        className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                      />
                    </label>
                  </div>

                  {/* Quick Duration Presets */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--text-muted)]">Quick span:</span>
                    {DURATION_PRESETS.map((preset) => {
                      const active = tripDaysCount === preset.days;
                      return (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() => handleSetDurationDays(preset.days)}
                  className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                            active
                              ? 'aevyra-gold-btn font-semibold'
                              : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {dateRangeInvalid && (
                    <div
                      role="alert"
                      className="rounded-xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Choose dates starting today or later, with return date on or after departure (max 60 days).
                      </span>
                    </div>
                  )}

                  {advanced && <>
                  <div className="grid grid-cols-2 gap-3.5 pt-1">
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                        <span>Daily Start Time</span>
                      </span>
                      <input
                        type="time"
                        value={form.dailyStartTime}
                        onChange={(e) => setForm((p) => ({...p, dailyStartTime: e.target.value}))}
                        className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                      />
                    </label>
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                        <span>Daily End Time</span>
                      </span>
                      <input
                        type="time"
                        value={form.dailyEndTime}
                        onChange={(e) => setForm((p) => ({...p, dailyEndTime: e.target.value}))}
                        className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                      />
                    </label>
                  </div>
                  </>}
                </div>
              )}

              {/* STEP 3: TRAVELLERS & PLANNING MODE */}
              {isSectionVisible('travellers') && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      03. Travellers &amp; Workspace Mode
                    </h3>
                    <span className="text-xs font-mono-tabular text-[var(--accent-text)]">
                      {form.travellers} {form.travellers === 1 ? 'traveller' : 'travellers'}
                    </span>
                  </div>

                  {/* Traveller Group Selection Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {TRAVELLER_PRESETS.map((preset) => {
                      const Icon = preset.icon;
                      const active = form.travellers === preset.count;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setForm((p) => ({...p, travellers: preset.count}))}
                          aria-pressed={active}
                          className={`rounded-xl p-3.5 text-left transition-all cursor-pointer min-h-[76px] flex flex-col justify-between ${
                            active
                              ? 'aevyra-gold-btn'
                              : 'aevyra-glass-inner text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 ${
                              active ? 'text-[var(--text-on-gold)]' : 'text-[var(--accent-text)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div>
                            <p className="text-xs font-semibold leading-tight">{preset.label}</p>
                            <p
                              className={`text-[11px] font-mono-tabular ${
                                active ? 'opacity-85' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {preset.caption}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Exact Traveller Stepper (1–30) */}
                  <div className="rounded-xl aevyra-glass-inner p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Exact Traveller Count
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Supports solo journeys up to 30 group travellers.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({...p, travellers: Math.max(1, (p.travellers || 1) - 1)}))
                        }
                        aria-label="Decrease traveller count"
                        className="w-10 h-10 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        aria-label="Number of travellers"
                        value={form.travellers}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            travellers: Math.max(1, Math.min(30, Number(e.target.value) || 1)),
                          }))
                        }
                        className={`${GLASS_INPUT_CLASS} w-20 text-center font-mono-tabular py-2`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({...p, travellers: Math.min(30, (p.travellers || 1) + 1)}))
                        }
                        aria-label="Increase traveller count"
                        className="w-10 h-10 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {advanced && <>
                  {/* Planning Mode */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                      Itinerary Planning Mode
                    </span>
                    <GlassTabs<PlanningMode>
                      ariaLabel="Select planning mode"
                      value={form.planningMode}
                      onChange={(nextMode) => {
                        setForm((p) => ({...p, planningMode: nextMode}));
                        setValidationStatus(null);
                      }}
                      items={[
                        {id: 'auto', label: 'Automatic Sample'},
                        {id: 'manual', label: 'Manual Builder'},
                      ]}
                      className="w-full grid grid-cols-2"
                    />
                  </div>
                  </>}
                </div>
              )}

              {/* STEP 4: PREFERENCES & TRANSPORT */}
              {isSectionVisible('preferences') && (
                <div className="space-y-4">
                  <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {advanced ? '04. Transport, interests and dining' : '04. Interests'}
                  </h3>

                  {advanced && <>
                  {/* Transport Selection Cards */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                      Preferred Transport Mode
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {TRANSPORT_OPTIONS.map((item) => {
                        const Icon = item.icon;
                        const active = form.transport === item.mode;
                        return (
                          <button
                            key={item.mode}
                            type="button"
                            onClick={() => setForm((p) => ({...p, transport: item.mode}))}
                            aria-pressed={active}
                            className={`rounded-xl p-3 text-left transition-all cursor-pointer flex flex-col gap-1.5 min-h-[72px] ${
                              active
                                ? 'aevyra-gold-btn'
                                : 'aevyra-glass-inner text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 ${
                                active ? 'text-[var(--text-on-gold)]' : 'text-[var(--accent-text)]'
                              }`}
                              aria-hidden="true"
                            />
                            <div>
                              <p className="text-xs font-semibold leading-tight">{item.mode}</p>
                              <p
                                className={`text-[10px] leading-tight mt-0.5 ${
                                  active ? 'opacity-85' : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {item.hint}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  </>}

                  {/* Travel Interests Multi-Select */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                      Travel Interests ({form.interests.length} active)
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {INTEREST_CARDS.map((item) => {
                        const Icon = item.icon;
                        const active = form.interests.includes(item.label);
                        return (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => onToggleInterest(item.label)}
                            aria-pressed={active}
                            className={`min-h-[46px] px-3 py-2 rounded-xl text-xs font-medium text-left inline-flex items-center gap-2 transition-all cursor-pointer ${
                              active
                                ? 'aevyra-gold-btn font-semibold'
                                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                            }`}
                          >
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'text-[var(--text-on-gold)]' : 'text-[var(--accent-text)]'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {advanced && <>
                  <div className="grid sm:grid-cols-2 gap-3 text-sm">
                    <label>Room allowance per night (₹)
                      <input type="number" min={0} step={1} className={GLASS_INPUT_CLASS}
                        value={form.hotelPerNightInr ?? budgetState.config.hotelPerNightInr}
                        onChange={e => { const amount = Number(e.target.value); setForm(p => ({...p, hotelPerNightInr: amount})); }}/>
                    </label>
                    <label>Daily visit limit
                      <input type="number" min={1} max={30} className={GLASS_INPUT_CLASS} placeholder="Flexible"
                        value={form.maxStopsPerDay ?? ''} onChange={e => {
                          const limit = e.target.value ? Number(e.target.value) : undefined;
                          setForm(p => ({...p, maxStopsPerDay: limit}));
                        }}/>
                    </label>
                    <label className="flex items-center min-h-11 gap-2">
                      <input type="checkbox" checked={!!form.preserveStopOrder}
                        onChange={e => setForm(p => ({...p, preserveStopOrder: !p.preserveStopOrder}))}/>
                      Keep stop order during trip optimization
                    </label>
                  </div>
                  {/* Food Preference */}
                  <div className="space-y-2">
                    <label
                      htmlFor="studio-food-pref"
                      className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
                    >
                      <Coffee className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>Food &amp; Dietary Preference</span>
                    </label>
                    <input
                      id="studio-food-pref"
                      type="text"
                      value={form.foodPreference}
                      onChange={(e) => setForm((p) => ({...p, foodPreference: e.target.value}))}
                      className={GLASS_INPUT_CLASS}
                      placeholder="e.g., Local Regional & Vegetarian"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {FOOD_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setForm((p) => ({...p, foodPreference: preset}))}
                          className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                            form.foodPreference === preset
                              ? 'aevyra-gold-btn font-semibold'
                              : 'aevyra-glass-inner text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  </>}
                </div>
              )}

              {/* STEP 5: BUDGET & REVIEW */}
              {isSectionVisible('budget') && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      05. Target Budget &amp; Sync Review
                    </h3>
                    <Link
                      to={`/expenses?trip=${encodeURIComponent(activeTrip.id)}&tab=simulator`}
                      className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open Full 11-Category Simulator</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>

                  <div className="space-y-2.5">
                    <label className="space-y-1.5 block">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                        Total group budget (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={form.totalBudgetInr}
                        onChange={(e) =>
                          setForm((p) => ({...p, totalBudgetInr: Number(e.target.value)}))
                        }
                        className={`${GLASS_INPUT_CLASS} font-mono-tabular text-base font-semibold`}
                      />
                    </label>

                    <div className="flex flex-wrap gap-2">
                      {BUDGET_PRESETS.map((amount) => {
                        const active = form.totalBudgetInr === amount;
                        return (
                          <button
                            key={amount}
                            type="button"
                            onClick={() => setForm((p) => ({...p, totalBudgetInr: amount}))}
                            className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-mono-tabular font-medium cursor-pointer transition-all ${
                              active
                                ? 'aevyra-gold-btn font-semibold'
                                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            ₹{amount.toLocaleString('en-IN')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Connected Budget Simulator Quick Insight */}
                  <div className="rounded-xl aevyra-glass-inner p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">
                        Budget Simulator Projection ({budgetState.config.style} style)
                      </span>
                      <span className="font-mono-tabular text-[var(--accent-text)]">
                        {utilizationPct}% of target
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--glass-light)] overflow-hidden">
                      <motion.div
                        className="h-full rounded-full"
                        style={{
                          background: simulatedBudget.isOverBudget
                            ? 'var(--semantic-warning)'
                            : 'var(--gold-gradient)',
                        }}
                        initial={false}
                        animate={{width: `${Math.min(100, utilizationPct)}%`}}
                        transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.4, ease: [0.16, 1, 0.3, 1]}}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                      <div>
                        <span className="text-[11px] text-[var(--text-muted)] block">
                          Simulated Est.
                        </span>
                        <AnimatedCounter
                          value={simulatedTotalInr}
                          prefix="₹"
                          formatIndian
                          className="font-semibold text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <span className="text-[11px] text-[var(--text-muted)] block">
                          Per Traveller
                        </span>
                        <AnimatedCounter
                          value={simulatedPerTravellerInr}
                          prefix="₹"
                          formatIndian
                          className="font-semibold text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <span className="text-[11px] text-[var(--text-muted)] block">
                          {simulatedBudget.isOverBudget ? 'Over Target' : 'Headroom'}
                        </span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            simulatedBudget.isOverBudget
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-[var(--accent-text)]'
                          }`}
                        >
                          ₹
                          {Math.abs(targetBudget - simulatedTotalInr).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Validation Feedback */}
          {errors.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/45 bg-red-500/15 p-3.5 space-y-1 text-xs text-red-700 dark:text-red-200"
            >
              {errors.map((err) => (
                <p key={err} className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{err}</span>
                </p>
              ))}
            </div>
          )}

          {validationStatus && errors.length === 0 && (
            <div
              role="status"
              className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3 flex items-center gap-2 text-xs text-[var(--text-primary)]"
            >
              <CheckCircle2
                className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span>{validationStatus}</span>
            </div>
          )}

          {/* Form Step Navigation & Primary Submit Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[var(--glass-border)]">
            <div className="flex items-center gap-2">
              {!showAllSections && stepIndex > 0 && (
                <GlassButton type="button" size="sm" variant="glass" onClick={goToPrevStep}>
                  Back
                </GlassButton>
              )}
              {!showAllSections && stepIndex < PLANNING_STEPS.length - 1 && (
                <GlassButton type="button" size="sm" variant="glass" onClick={goToNextStep}>
                  <span>Next: {PLANNING_STEPS[stepIndex + 1].shortLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </GlassButton>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCreateNewBlankTrip}
                className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>New Blank Trip</span>
              </button>

              <button
                type="button"
                onClick={onApplyAndOptimize}
                className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Apply &amp; Optimize</span>
              </button>
              {onAskAiDraft && (
                <button
                  type="button"
                  onClick={onAskAiDraft}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border border-[var(--glass-border-strong)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Groq Draft Preview</span>
                </button>
              )}

              <button
                type="submit"
                className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Apply &amp; Sync Trip</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: Live Cinematic Trip Summary */}
        <aside className="lg:col-span-5 rounded-2xl aevyra-glass-inner border border-[var(--glass-border)] overflow-hidden space-y-4">
          {/* Destination Cover Preview */}
          <div className="relative h-44 sm:h-48 overflow-hidden">
            <DestinationMedia
              imageUrl={primaryDestination.imageUrl}
              illustrationVariant={primaryDestination.illustrationVariant}
              alt={`${primaryDestination.name}, ${primaryDestination.state}`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/42 to-slate-950/15" />
            <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--primary-light)] truncate">
                  Live Trip Preview · {primaryDestination.state}
                </p>
                <h3 className="font-display text-2xl font-semibold text-white leading-tight truncate">
                  {form.destinations.length > 0
                    ? form.destinations.join(' & ')
                    : 'Choose a destination'}
                </h3>
                <p className="text-xs text-white/80 truncate">
                  {form.startingLocation || 'Origin'} →{' '}
                  {form.destinations.length > 0 ? form.destinations.join(' → ') : 'India'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenDestinationInfo(primaryDestination)}
                className="min-h-[34px] px-3 py-1 rounded-full bg-slate-950/60 hover:bg-slate-950/80 backdrop-blur-md border border-white/25 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Place Guide
              </button>
            </div>
          </div>

          {/* Live Summary Metrics */}
          <div className="px-4 pb-4 space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] p-3">
                <span className="text-[11px] text-[var(--text-muted)] block">Dates &amp; Span</span>
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)] mt-0.5 block">
                  <AnimatedCounter value={tripDaysCount} suffix="d" /> ·{' '}
                  <AnimatedCounter value={nightsCount} suffix="n" />
                </span>
                <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] truncate block">
                  {form.startDate} → {form.endDate}
                </span>
              </div>

              <div className="rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] p-3">
                <span className="text-[11px] text-[var(--text-muted)] block">Group &amp; Transit</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
                  <AnimatedCounter
                    value={form.travellers || 1}
                    suffix={form.travellers === 1 ? ' Traveller' : ' Travellers'}
                  />
                </span>
                <span className="text-[10px] text-[var(--text-muted)] block">
                  {form.transport} · {form.dailyStartTime}–{form.dailyEndTime}
                </span>
              </div>

              <div className="rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] p-3">
                <span className="text-[11px] text-[var(--text-muted)] block">Target Budget</span>
                <AnimatedCounter
                  value={targetBudget}
                  prefix="₹"
                  formatIndian
                  className="font-semibold text-[var(--accent-text)] mt-0.5 block"
                />
                <span className="text-[10px] text-[var(--text-muted)] block">
                  Planned cap (INR)
                </span>
              </div>

              <div className="rounded-xl bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] p-3">
                <span className="text-[11px] text-[var(--text-muted)] block">
                  Itinerary Stop Est.
                </span>
                <AnimatedCounter
                  value={summary.totalEstimatedInr}
                  prefix="₹"
                  formatIndian
                  className="font-semibold text-[var(--text-primary)] mt-0.5 block"
                />
                <span className="text-[10px] text-[var(--text-muted)] block">
                  Est. stops only (not actuals)
                </span>
              </div>
            </div>

            {/* Selected Preferences & Primary Destination Curated Highlights */}
            <div className="space-y-2 pt-2 border-t border-[var(--glass-border-subtle)] text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  Curated Highlights · {primaryDestination.name}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {primaryDestination.bestSeason}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                {primaryDestination.highlights.join(' · ')}
              </p>
              {form.interests.length > 0 && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Focus: {form.interests.join(' · ')}
                </p>
              )}
            </div>
          </div>
        </aside>
      </form>
    </motion.section>
  );
}

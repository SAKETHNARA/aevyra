import {useWorkspaceScope} from '../store/workspaceScope';
import {useEffect, useMemo, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertCircle,
  Calendar,
  CalendarRange,
  CheckCircle2,
  Compass,
  Fuel,
  MapPin,
  Receipt,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import {CinematicBackground, GLASS_INPUT_CLASS, GlassPanel, GlassTabs} from '../components/glass';
import {readStorage, writeStorage} from '../store/storage';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {BudgetVisualDashboard} from '../components/budget/BudgetVisualDashboard';
import {BudgetSimulatorControls} from '../components/budget/BudgetSimulatorControls';
import {RoadTripCalculatorCard} from '../components/budget/RoadTripCalculatorCard';
import {BudgetScenariosAndIntelligence} from '../components/budget/BudgetScenariosAndIntelligence';
import {PlannedVsActualAndGroupSplit} from '../components/budget/PlannedVsActualAndGroupSplit';
import {getBudgetStatusDescriptor} from '../components/budget/budgetCategoryMeta';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {
  comparePlannedVsActual,
  formatPaiseInr,
  simulateTripBudget,
} from '../services/budget/budgetSimulatorEngine';
import {useBudgetSimulator} from '../store/budgetStore';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {useTheme} from '../store/themeStore';
import type {BudgetSimulatorConfig} from '../types';

type BudgetTabId = 'simulator' | 'roadtrip' | 'ledger';

const EXPENSE_MEMBERS_STORAGE_KEY = 'aevyra_expense_members_v1';

function readStoredMembers(prefix: string): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = readStorage(prefix + EXPENSE_MEMBERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

function parseTabParam(raw: string | null): BudgetTabId {
  if (raw === 'roadtrip' || raw === 'ledger' || raw === 'simulator') return raw;
  return 'simulator';
}

export function ExpensesPage() {
  const prefix = useWorkspaceScope();
  const [searchParams, setSearchParams] = useSearchParams();
  const tripParam = searchParams.get('trip');
  const tabParam = parseTabParam(searchParams.get('tab'));

  const {prefs} = useTheme();
  const {trips, activeTrip} = useItineraryStops();
  const {expenses: allExpenses, addExpense, removeExpense} = useJourney();
  const {
    getTripBudgetState,
    updateBudgetConfig,
    updateRoadTripConfig,
    applyStylePreset,
    setCategoryOverride,
    clearAllOverrides,
    saveCurrentAsScenario,
    applyScenarioToTrip,
  } = useBudgetSimulator();

  const defaultTripId = activeTrip?.id ?? trips[0]?.id ?? 'all';
  const resolveValidTripSelection = (candidate: string | null): string => {
    if (!candidate) return defaultTripId;
    if (candidate === 'all') return 'all';
    return trips.some((t) => t.id === candidate) ? candidate : defaultTripId;
  };
  const [selectedTripId, setSelectedTripId] = useState<string>(() =>
    resolveValidTripSelection(tripParam),
  );
  const [activeTab, setActiveTab] = useState<BudgetTabId>(tabParam);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [membersByTrip, setMembersByTrip] = useState<Record<string, string[]>>(() =>
    readStoredMembers(prefix),
  );

  useEffect(() => {
    if (tripParam) {
      const valid = tripParam === 'all' || trips.some((t) => t.id === tripParam);
      if (valid) {
        setSelectedTripId(tripParam);
      } else if (defaultTripId) {
        setSelectedTripId(defaultTripId);
      }
    }
  }, [tripParam, trips, defaultTripId]);

  useEffect(() => {
    setActiveTab(tabParam);
  }, [tabParam]);

  useEffect(() => {
    const persisted = writeStorage(prefix + EXPENSE_MEMBERS_STORAGE_KEY, JSON.stringify(membersByTrip));
    if (persisted) {
      setStorageError(null);
    } else {
      setStorageError(
        'Browser local storage is full or restricted; member updates may not persist after reload.',
      );
    }
  }, [membersByTrip]);

  const simulatorTrip = useMemo(() => {
    if (selectedTripId !== 'all') {
      return trips.find((t) => t.id === selectedTripId) ?? activeTrip ?? trips[0] ?? null;
    }
    return activeTrip ?? trips[0] ?? null;
  }, [selectedTripId, trips, activeTrip]);

  const simulatorTripId = simulatorTrip?.id ?? 'default_trip';
  const budgetState = getTripBudgetState(simulatorTripId);

  const simulation = useMemo(
    () => simulateTripBudget(budgetState.config),
    [budgetState.config],
  );

  const statusInfo = useMemo(() => getBudgetStatusDescriptor(simulation), [simulation]);
  const StatusIcon = statusInfo.Icon;

  const simulatorTripExpenses = useMemo(
    () => allExpenses.filter((e) => e.tripId === simulatorTripId),
    [allExpenses, simulatorTripId],
  );

  const filteredExpenses = useMemo(() => {
    if (selectedTripId === 'all') return allExpenses;
    return allExpenses.filter((e) => e.tripId === simulatorTripId);
  }, [allExpenses, selectedTripId, simulatorTripId]);

  // Single-trip simulator charts & header actuals NEVER mix other trips' expenses
  const simulatorPlannedVsActual = useMemo(
    () => comparePlannedVsActual(simulation, simulatorTripExpenses, budgetState.config.days),
    [simulation, simulatorTripExpenses, budgetState.config.days],
  );

  // Ledger planned-vs-actual aggregates across all trips when 'all' is selected so totals match accurately
  const ledgerPlannedVsActual = useMemo(() => {
    if (selectedTripId !== 'all') return simulatorPlannedVsActual;
    if (trips.length <= 1) return comparePlannedVsActual(simulation, filteredExpenses, budgetState.config.days);

    const perTripSims = trips.map((t) => {
      const st = getTripBudgetState(t.id);
      return {days: st.config.days, sim: simulateTripBudget(st.config)};
    });
    const summedCategories = simulation.categories.map((cat) => {
      const plannedPaise = perTripSims.reduce(
        (sum, entry) => sum + (entry.sim.categoryMap[cat.id]?.plannedPaise ?? 0),
        0,
      );
      return {
        ...cat,
        plannedPaise,
        plannedInr: plannedPaise / 100,
      };
    });
    const totalEstimatedPaise = summedCategories.reduce((s, c) => s + c.plannedPaise, 0);
    const totalDays = Math.max(
      1,
      perTripSims.reduce((maxD, entry) => Math.max(maxD, entry.days), 1),
    );
    return comparePlannedVsActual(
      {
        ...simulation,
        totalEstimatedPaise,
        categories: summedCategories,
      },
      filteredExpenses,
      totalDays,
    );
  }, [
    selectedTripId,
    simulatorPlannedVsActual,
    trips,
    simulation,
    filteredExpenses,
    budgetState.config.days,
    getTripBudgetState,
  ]);

  const activeMembers = useMemo(() => {
    const stored = membersByTrip[simulatorTripId];
    if (stored && stored.length > 0) return stored;
    if (simulatorTrip && simulatorTrip.members.length > 0) {
      return simulatorTrip.members.map((m) => m.name);
    }
    return ['Aarav', 'Kavya', 'Rohan'];
  }, [membersByTrip, simulatorTripId, simulatorTrip]);

  const heroDestinationMedia = useMemo(() => {
    if (!simulatorTrip) return SAMPLE_DESTINATIONS[0];
    if (simulatorTrip.imageUrl) {
      return {
        imageUrl: simulatorTrip.imageUrl,
        illustrationVariant: simulatorTrip.illustrationVariant,
        name: simulatorTrip.title,
      };
    }
    const primaryName = simulatorTrip.destinations[0] ?? '';
    const matched = SAMPLE_DESTINATIONS.find(
      (d) =>
        d.name.toLowerCase() === primaryName.toLowerCase() ||
        simulatorTrip.title.toLowerCase().includes(d.name.toLowerCase()),
    );
    return matched ?? SAMPLE_DESTINATIONS[0];
  }, [simulatorTrip]);

  const handleUpdateActiveMembers = (next: string[]) => {
    setMembersByTrip((prev) => ({
      ...prev,
      [simulatorTripId]: next,
    }));
  };

  const handleTripFilterChange = (nextId: string) => {
    setSelectedTripId(nextId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('trip', nextId);
      return next;
    });
  };

  const handleTabChange = (nextTab: BudgetTabId) => {
    setActiveTab(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nextTab);
      return next;
    });
  };

  const handleApplyScenario = (scenarioId: string) => {
    const res = applyScenarioToTrip(simulatorTripId, scenarioId);
    if (res) {
      setStatusNotice(
        `Applied "${res.appliedName}" (₹${res.totalEstimatedInr.toLocaleString('en-IN')} est.) and synced budget & travellers to your itinerary.`,
      );
    }
  };

  const handleApplyRecommendationPatch = (patch: Partial<BudgetSimulatorConfig>) => {
    updateBudgetConfig(simulatorTripId, patch);
    setStatusNotice('Applied budget optimization recommendation to your active simulation.');
  };

  const styleDisplayLabel =
    budgetState.config.style.charAt(0).toUpperCase() + budgetState.config.style.slice(1);

  return (
    <CinematicBackground variant="expenses">
      <div className="min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        {/* Compact Cinematic Financial Overview Header */}
        <header aria-labelledby="expenses-page-title" className="relative rounded-[var(--radius-xl)] overflow-hidden aevyra-glass-medium aevyra-card-glow border border-[var(--glass-gold-border)]">
          {/* Destination Photography Backdrop */}
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <DestinationMedia
              imageUrl={heroDestinationMedia.imageUrl}
              illustrationVariant={heroDestinationMedia.illustrationVariant}
              alt=""
              className="opacity-50 dark:opacity-45"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(125deg, var(--bg-overlay-bottom) 0%, var(--bg-overlay-mid) 54%, var(--bg-overlay-top) 100%)',
              }}
            />
            <div
              className="absolute inset-0 opacity-65"
              style={{background: 'var(--bg-scrim-radial)'}}
            />
          </div>

          <div className="relative z-10 p-5 sm:p-7 space-y-5">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5">
              <div className="space-y-2.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Intelligent Budget Simulator · Exact Paise Group Ledger</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${statusInfo.surfaceClass} ${statusInfo.textClass}`}
                  >
                    <StatusIcon className="w-3 h-3" aria-hidden="true" />
                    <span>{statusInfo.label}</span>
                  </span>
                </div>

                <h1 id="expenses-page-title" className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
                  Travel smarter. Spend confidently.
                </h1>

                {simulatorTrip ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>{simulatorTrip.title}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>
                        {simulatorTrip.startDate} → {simulatorTrip.endDate}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {budgetState.config.days}D / {budgetState.config.nights}N
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>
                        {budgetState.config.travellers}{' '}
                        {budgetState.config.travellers === 1 ? 'traveller' : 'travellers'}
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    Model stays, transport, road-trip fuel, and 11 expense categories using your own
                    editable estimates.
                  </p>
                )}
              </div>

              {/* Trip Selector & Connected Route Actions */}
              <div className="flex flex-wrap items-center gap-2">
                  <select
                  value={selectedTripId}
                  onChange={(e) => handleTripFilterChange(e.target.value)}
                  aria-label="Select trip for budget simulator and expense ledger"
                  className={`${GLASS_INPUT_CLASS} min-h-[44px] w-full sm:w-auto sm:min-w-[215px] py-2 text-xs font-medium [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                  <option value="all">All Trips Ledger ({allExpenses.length} entries)</option>
                </select>

                {simulatorTrip && (
                  <>
                    <Link
                      to={`/plan?trip=${encodeURIComponent(simulatorTrip.id)}`}
                      className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <CalendarRange
                        className="w-3.5 h-3.5 text-[var(--accent-text)]"
                        aria-hidden="true"
                      />
                      <span>Plan Trip</span>
                    </Link>
                    <Link
                      to={`/trips/${encodeURIComponent(simulatorTrip.id)}/collaborate`}
                      className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>Group &amp; Voting</span>
                    </Link>
                    <Link
                      to={`/journey/${encodeURIComponent(simulatorTrip.id)}`}
                      className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-gold-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Journey</span>
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Quick Trip Switcher Pills + Instant Header Financial Summary */}
            {trips.length > 0 && (
              <div className="pt-3 border-t border-[var(--glass-border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar">
                  {trips.slice(0, 5).map((t) => {
                    const active =
                      selectedTripId === t.id ||
                      (selectedTripId === 'all' && simulatorTrip?.id === t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTripFilterChange(t.id)}
                        aria-pressed={active}
                        className={`min-h-[44px] px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                          active
                            ? 'aevyra-gold-btn font-semibold'
                            : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                        }`}
                      >
                        {t.title}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular shrink-0">
                  <span className="text-[var(--text-secondary)]">
                    Target budget:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatPaiseInr(simulation.totalBudgetPaise)}
                    </strong>
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    Estimated:{' '}
                    <strong className="text-[var(--accent-text)]">
                      {formatPaiseInr(simulation.totalEstimatedPaise)}
                    </strong>
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    Recorded actual:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatPaiseInr(simulatorPlannedVsActual.totalActualPaise)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Storage or Action Status Banners */}
        {storageError && (
          <div
            role="alert"
            className="rounded-[var(--radius-glass)] bg-amber-500/12 border border-amber-400/45 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{storageError}</span>
          </div>
        )}

        {statusNotice && (
          <motion.div
            role="status"
            initial={prefs.reducedMotion ? false : {opacity: 0, y: -6}}
            animate={{opacity: 1, y: 0}}
            transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.2}}
            className="rounded-[var(--radius-glass)] aevyra-glass-gold px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2
                className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span>{statusNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-[11px] font-semibold text-[var(--accent-text)] underline cursor-pointer"
            >
              Dismiss
            </button>
          </motion.div>
        )}

        {/* Empty Trip Recovery State (if user has 0 trips in workspace) */}
        {trips.length === 0 ? (
          <GlassPanel variant="strong" goldBorder className="p-8 text-center space-y-4">
            <Wallet className="w-10 h-10 text-[var(--accent-text)] mx-auto" aria-hidden="true" />
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                No Active Trip Selected
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Create a trip itinerary or generate a destination with Surprise Me to bind your
                budget simulator and expense ledger to a journey.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/plan"
                className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2"
              >
                <CalendarRange className="w-4 h-4" aria-hidden="true" />
                <span>Plan New Trip</span>
              </Link>
              <Link
                to="/surprise"
                className="aevyra-glass-surface min-h-[44px] px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 text-[var(--text-primary)]"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Try Surprise Me</span>
              </Link>
            </div>
          </GlassPanel>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <GlassTabs<BudgetTabId>
                ariaLabel="Budget simulator sections"
                value={activeTab}
                onChange={handleTabChange}
                items={[
                  {
                    id: 'simulator',
                    label: 'Budget Simulator',
                    icon: <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />,
                  },
                  {
                    id: 'roadtrip',
                    label: 'Road Trip & Scenarios',
                    icon: <Fuel className="w-3.5 h-3.5" aria-hidden="true" />,
                  },
                  {
                    id: 'ledger',
                    label: `Actuals & Group Split (${filteredExpenses.length})`,
                    icon: <Receipt className="w-3.5 h-3.5" aria-hidden="true" />,
                  },
                ]}
              />

              {selectedTripId === 'all' && simulatorTrip && (
                <p className="text-xs text-[var(--text-muted)]">
                  Simulator bound to{' '}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {simulatorTrip.title}
                  </span>{' '}
                  · Ledger showing all trips
                </p>
              )}
            </div>

            {/* Active Workspace Tab Content */}
            <AnimatePresence mode="wait">
              {activeTab === 'simulator' && (
                <motion.div
                  key={`simulator-${simulatorTripId}`}
                  initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -6}}
                  transition={
                    prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
                  }
                  className="space-y-6"
                >
                  <BudgetVisualDashboard
                    simulation={simulation}
                    plannedVsActual={simulatorPlannedVsActual}
                    travellers={budgetState.config.travellers}
                    days={budgetState.config.days}
                    nights={budgetState.config.nights}
                    useFixedReserve={budgetState.config.useFixedEmergencyReserve}
                    reservePercent={budgetState.config.emergencyReservePercent}
                    styleLabel={styleDisplayLabel}
                  />
                  <BudgetSimulatorControls
                    config={budgetState.config}
                    simulation={simulation}
                    onChangeConfig={(patch) => updateBudgetConfig(simulatorTripId, patch)}
                    onApplyStyle={(style) => applyStylePreset(simulatorTripId, style)}
                    onOverrideCategory={(cat, amountInr) =>
                      setCategoryOverride(simulatorTripId, cat, amountInr)
                    }
                    onClearOverrides={() => clearAllOverrides(simulatorTripId)}
                    onOpenRoadTripTab={() => handleTabChange('roadtrip')}
                  />
                </motion.div>
              )}

              {activeTab === 'roadtrip' && (
                <motion.div
                  key={`roadtrip-${simulatorTripId}`}
                  initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -6}}
                  transition={
                    prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
                  }
                  className="space-y-6"
                >
                  <RoadTripCalculatorCard
                    roadTrip={budgetState.config.roadTrip}
                    breakdown={simulation.roadTrip}
                    onChangeRoadTrip={(patch) => updateRoadTripConfig(simulatorTripId, patch)}
                  />
                  <BudgetScenariosAndIntelligence
                    scenarios={budgetState.scenarios}
                    activeScenarioId={budgetState.activeScenarioId}
                    simulation={simulation}
                    onApplyScenario={handleApplyScenario}
                    onSaveCurrentToSlot={(slotIndex, name) =>
                      saveCurrentAsScenario(simulatorTripId, slotIndex, name)
                    }
                    onApplyRecommendationPatch={handleApplyRecommendationPatch}
                  />
                </motion.div>
              )}

              {activeTab === 'ledger' && (
                <motion.div
                  key={`ledger-${selectedTripId}`}
                  initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -6}}
                  transition={
                    prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
                  }
                >
                  <PlannedVsActualAndGroupSplit
                    tripId={selectedTripId !== 'all' ? selectedTripId : simulatorTrip?.id}
                    tripTitle={
                      selectedTripId === 'all'
                        ? 'All Trips'
                        : (simulatorTrip?.title ?? 'Current Trip')
                    }
                    plannedVsActual={ledgerPlannedVsActual}
                    expenses={filteredExpenses}
                    activeMembers={activeMembers}
                    onChangeActiveMembers={handleUpdateActiveMembers}
                    onAddExpense={addExpense}
                    onRemoveExpense={removeExpense}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </CinematicBackground>
  );
}

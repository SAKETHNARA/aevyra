import {useId, useMemo, useState} from 'react';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Gauge,
  PieChart,
  Receipt,
  Shield,
  Target,
  TrendingDown,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AnimatedCounter,
  GlassCard,
  GlassPanel,
  GlassStaggerContainer,
  GlassStaggerItem,
  GlassTabs,
} from '../glass';
import {
  formatPaiseInr,
  type PlannedVsActualSummary,
} from '../../services/budget/budgetSimulatorEngine';
import {
  BUDGET_CATEGORY_COLORS,
  getBudgetCategoryIcon,
  getBudgetStatusDescriptor,
} from './budgetCategoryMeta';
import {MOTION_EASE, useMotionTier} from '../../motion';
import type {BudgetCategoryId, BudgetSimulationResult} from '../../types';

type ComparisonChartMode = 'estimated' | 'planned_vs_actual';

interface BudgetVisualDashboardProps {
  simulation: BudgetSimulationResult;
  plannedVsActual: PlannedVsActualSummary;
  travellers: number;
  days: number;
  nights: number;
  useFixedReserve: boolean;
  reservePercent: number;
  styleLabel: string;
}

export function BudgetVisualDashboard({
  simulation,
  plannedVsActual,
  travellers,
  days,
  nights,
  useFixedReserve,
  reservePercent,
  styleLabel,
}: BudgetVisualDashboardProps) {
  const {isReduced, isLightweight, transition} = useMotionTier();
  const gaugeGradId = useId();
  const [hoveredCatId, setHoveredCatId] = useState<BudgetCategoryId | null>(null);
  const [pinnedCatId, setPinnedCatId] = useState<BudgetCategoryId | null>(null);
  const [showZeroCategoriesInLegend, setShowZeroCategoriesInLegend] = useState(false);
  const [comparisonMode, setComparisonMode] = useState<ComparisonChartMode>('estimated');

  const activeInspectId = hoveredCatId ?? pinnedCatId;
  const statusInfo = useMemo(() => getBudgetStatusDescriptor(simulation), [simulation]);
  const StatusIcon = statusInfo.Icon;

  const actualByCat = useMemo(() => {
    const map = new Map<BudgetCategoryId, number>();
    for (const row of plannedVsActual.categories) {
      map.set(row.id, row.actualPaise);
    }
    return map;
  }, [plannedVsActual.categories]);

  const activeCategories = useMemo(
    () => simulation.categories.filter((c) => c.plannedPaise > 0),
    [simulation.categories],
  );

  const legendCategories = showZeroCategoriesInLegend
    ? simulation.categories
    : activeCategories.length > 0
      ? activeCategories
      : simulation.categories;

  const totalForDonut = simulation.totalEstimatedPaise;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const donutSegments = useMemo(() => {
    if (totalForDonut <= 0) return [];
    let runningOffset = 0;
    return activeCategories.map((cat) => {
      const frac = cat.plannedPaise / totalForDonut;
      const rawLen = frac * circumference;
      const gap = activeCategories.length > 1 ? Math.min(2.6, rawLen * 0.22) : 0;
      const strokeLen = Math.max(0.8, rawLen - gap);
      const offset = runningOffset;
      runningOffset += rawLen;
      return {
        ...cat,
        strokeLen,
        offset,
        color: BUDGET_CATEGORY_COLORS[cat.id],
        actualPaise: actualByCat.get(cat.id) ?? 0,
      };
    });
  }, [activeCategories, totalForDonut, circumference, actualByCat]);

  const inspectedCategory = activeInspectId
    ? simulation.categories.find((c) => c.id === activeInspectId) ?? null
    : null;
  const inspectedActualPaise = inspectedCategory ? actualByCat.get(inspectedCategory.id) ?? 0 : 0;

  // Horizontal Comparison Bar Data (all 11 categories, using exact same simulation results)
  const comparisonRows = useMemo(() => {
    return simulation.categories.map((cat) => {
      const pva = plannedVsActual.categories.find((r) => r.id === cat.id);
      return {
        id: cat.id,
        label: cat.label,
        plannedPaise: cat.plannedPaise,
        actualPaise: pva?.actualPaise ?? 0,
        overspendPaise: pva?.overspendPaise ?? 0,
        sharePercent: cat.sharePercent,
        isOverridden: cat.isOverridden,
        color: BUDGET_CATEGORY_COLORS[cat.id],
      };
    });
  }, [simulation.categories, plannedVsActual.categories]);

  const maxComparisonPaise = useMemo(() => {
    const vals = comparisonRows.map((r) =>
      comparisonMode === 'estimated' ? r.plannedPaise : Math.max(r.plannedPaise, r.actualPaise),
    );
    return Math.max(1, ...vals);
  }, [comparisonRows, comparisonMode]);

  const maxDailyPaise = useMemo(
    () =>
      Math.max(
        1,
        ...plannedVsActual.dailyBreakdown.map((d) => Math.max(d.plannedPaise, d.actualPaise)),
      ),
    [plannedVsActual.dailyBreakdown],
  );

  // Budget Utilization Gauge Math (no divide-by-zero)
  const hasTarget = simulation.totalBudgetPaise > 0;
  const utilizationBarWidth = hasTarget ? Math.min(100, simulation.budgetUtilizationPercent) : 0;
  const gaugeRadius = 42;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeProgressRatio = hasTarget
    ? Math.min(1, Math.max(0, simulation.budgetUtilizationPercent / 100))
    : 0;
  const gaugeDashOffset = gaugeCircumference * (1 - gaugeProgressRatio);

  const zeroTotalEstimate = simulation.totalEstimatedPaise <= 0;

  return (
    <div className="space-y-6">
      {/* Contextual Warnings (Over Budget & Missing Inputs) */}
      {simulation.isOverBudget && hasTarget && (
        <motion.div
          role="alert"
          initial={isReduced ? false : {opacity: 0, y: -6}}
          animate={{opacity: 1, y: 0}}
          transition={transition('layout')}
          className="rounded-[var(--radius-glass)] bg-red-500/12 border border-red-400/50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-700 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-sm">
                Estimated Cost Exceeds Target Budget by{' '}
                <span className="font-mono-tabular">
                  {formatPaiseInr(simulation.shortfallPaise)}
                </span>
              </p>
              <p>
                Remaining balance is{' '}
                <span className="font-mono-tabular font-semibold">
                  {formatPaiseInr(simulation.remainingPaise)}
                </span>
                . Adjust accommodation, duration, or category estimates below to bring costs within
                target.
              </p>
            </div>
          </div>
          <span className="font-mono-tabular font-semibold shrink-0 px-3 py-1.5 rounded-full bg-red-500/15 border border-red-400/35">
            {simulation.budgetUtilizationPercent}% utilized
          </span>
        </motion.div>
      )}

      {simulation.missingInputWarnings.length > 0 && (
        <div
          role="status"
          className="rounded-[var(--radius-glass)] aevyra-glass-surface border-amber-400/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 space-y-1"
        >
          {simulation.missingInputWarnings.map((w, idx) => (
            <p key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Bento Top Row: Prominent Budget Utilization Panel + 7 KPI Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Prominent Budget Utilization Command Panel */}
        <GlassPanel
          variant="strong"
          goldBorder
          className="xl:col-span-5 flex flex-col justify-between gap-5"
          aria-label="Budget Utilization Summary"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Simulated Budget Health · {styleLabel} Style
              </p>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] leading-tight">
                Budget Utilization
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${statusInfo.surfaceClass} ${statusInfo.textClass}`}
            >
              <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{statusInfo.label}</span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Circular Radial Utilization Gauge */}
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
              <svg
                viewBox="0 0 100 100"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label={`Budget utilization gauge showing ${
                  hasTarget ? `${simulation.budgetUtilizationPercent}%` : 'no target budget set'
                }`}
              >
                <defs>
                  <linearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="var(--primary-dark)" />
                    <stop offset="55%" stopColor="var(--primary)" />
                    <stop offset="100%" stopColor="var(--primary-light)" />
                  </linearGradient>
                </defs>
                <circle
                  cx="50"
                  cy="50"
                  r={gaugeRadius}
                  fill="none"
                  stroke="var(--glass-border-subtle)"
                  strokeWidth="9"
                />
                <motion.circle
                  cx="50"
                  cy="50"
                  r={gaugeRadius}
                  fill="none"
                  stroke={
                    simulation.isOverBudget
                      ? 'var(--semantic-error)'
                      : statusInfo.state === 'approaching'
                        ? 'var(--semantic-warning)'
                        : `url(#${gaugeGradId})`
                  }
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={gaugeCircumference}
                  initial={isReduced ? false : {strokeDashoffset: gaugeCircumference}}
                  animate={{strokeDashoffset: gaugeDashOffset}}
                  transition={transition('chart')}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                <span className={`font-display text-2xl font-semibold leading-none ${statusInfo.textClass}`}>
                  {hasTarget ? (
                    <AnimatedCounter value={simulation.budgetUtilizationPercent} suffix="%" />
                  ) : (
                    '—'
                  )}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] mt-1">
                  {hasTarget ? 'utilized' : 'no cap'}
                </span>
              </div>
            </div>

            {/* Key Figures + Bar */}
            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-2.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Target</span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {formatPaiseInr(simulation.totalBudgetPaise)}
                  </span>
                </div>
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-2.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">Estimated</span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {formatPaiseInr(simulation.totalEstimatedPaise)}
                  </span>
                </div>
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-2.5">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    {simulation.isOverBudget ? 'Exceeded' : 'Remaining'}
                  </span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      simulation.isOverBudget
                        ? 'text-red-600 dark:text-red-300'
                        : 'text-[var(--accent-text)]'
                    }`}
                  >
                    {formatPaiseInr(simulation.remainingPaise)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div
                  role="progressbar"
                  aria-valuenow={hasTarget ? Math.min(200, simulation.budgetUtilizationPercent) : 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Target budget utilization"
                  className="h-2.5 rounded-full bg-[var(--glass-light)] border border-[var(--glass-border-subtle)] overflow-hidden"
                >
                  <motion.div
                    initial={isReduced ? false : {width: 0}}
                    animate={{width: `${utilizationBarWidth}%`}}
                    transition={transition('chart')}
                    className="h-full rounded-full"
                    style={{
                      background:
                        simulation.isOverBudget
                          ? 'var(--semantic-error)'
                          : statusInfo.state === 'approaching'
                            ? 'var(--semantic-warning)'
                            : 'var(--gold-gradient)',
                    }}
                  />
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-snug">
                  {statusInfo.description}
                </p>
              </div>
            </div>
          </div>

          {/* Explicit Estimated vs Logged Actual Separation */}
          <div className="pt-3 border-t border-[var(--glass-border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
              <Receipt className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Logged Actual Spend (Separate Ledger)</span>
            </span>
            <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
              {formatPaiseInr(plannedVsActual.totalActualPaise)}
            </span>
          </div>
        </GlassPanel>

        {/* 7 Animated Financial KPI Cards Bento Grid */}
        <GlassStaggerContainer className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* 1. Total Estimated Cost */}
          <GlassStaggerItem>
            <GlassCard variant="medium" goldBorder padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Total Estimated Cost</span>
                </span>
                <span className="text-[11px] font-medium text-[var(--accent-text)]">Simulated</span>
              </div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                <AnimatedCounter
                  value={Math.round(simulation.totalEstimatedPaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                Subtotal {formatPaiseInr(simulation.subtotalBeforeReservePaise)} + Reserve
              </p>
            </GlassCard>
          </GlassStaggerItem>

          {/* 2. Target Travel Budget */}
          <GlassStaggerItem>
            <GlassCard variant="medium" padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Target Travel Budget</span>
              </span>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                <AnimatedCounter
                  value={Math.round(simulation.totalBudgetPaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                {days} {days === 1 ? 'day' : 'days'} · {nights} {nights === 1 ? 'night' : 'nights'}
              </p>
            </GlassCard>
          </GlassStaggerItem>

          {/* 3. Remaining Budget / Shortfall (Always displays negative if over budget) */}
          <GlassStaggerItem>
            <GlassCard variant="medium" padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                {simulation.isOverBudget ? (
                  <TrendingDown className="w-4 h-4 text-red-500 dark:text-red-300" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                )}
                <span>{simulation.isOverBudget ? 'Budget Exceeded' : 'Remaining Budget'}</span>
              </span>
              <p
                className={`font-display text-2xl sm:text-3xl font-semibold ${
                  simulation.isOverBudget
                    ? 'text-red-600 dark:text-red-300'
                    : 'text-[var(--accent-text)]'
                }`}
              >
                <AnimatedCounter
                  value={Math.round(simulation.remainingPaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {simulation.isOverBudget
                  ? `Exceeds target by ${formatPaiseInr(simulation.shortfallPaise)}`
                  : hasTarget
                    ? 'Target cap minus simulated total'
                    : 'Set a target cap to track surplus'}
              </p>
            </GlassCard>
          </GlassStaggerItem>

          {/* 4. Cost per Traveller */}
          <GlassStaggerItem>
            <GlassCard variant="medium" padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Cost per Traveller</span>
              </span>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                <AnimatedCounter
                  value={Math.round(simulation.costPerTravellerPaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                Shared across {travellers} {travellers === 1 ? 'traveller' : 'travellers'}
              </p>
            </GlassCard>
          </GlassStaggerItem>

          {/* 5. Cost per Day */}
          <GlassStaggerItem>
            <GlassCard variant="medium" padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Cost per Day</span>
              </span>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                <AnimatedCounter
                  value={Math.round(simulation.costPerDayPaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                Averaged over {days} {days === 1 ? 'day' : 'days'}
              </p>
            </GlassCard>
          </GlassStaggerItem>

          {/* 6. Emergency Reserve + Utilization */}
          <GlassStaggerItem>
            <GlassCard variant="medium" padding="md" className="h-full flex flex-col justify-between gap-2 hover:-translate-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Emergency Reserve</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] inline-flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  {hasTarget ? `${simulation.budgetUtilizationPercent}% cap` : 'No cap'}
                </span>
              </div>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                <AnimatedCounter
                  value={Math.round(simulation.emergencyReservePaise / 100)}
                  prefix="₹"
                  formatIndian
                />
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {useFixedReserve ? 'Fixed INR buffer included once' : `${reservePercent}% subtotal buffer`}
              </p>
            </GlassCard>
          </GlassStaggerItem>
        </GlassStaggerContainer>
      </div>

      {/* Charts Row: Interactive 11-Category Donut + Category Comparison Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive 11-Category Donut Chart */}
        <GlassPanel
          variant="strong"
          goldBorder
          className="lg:col-span-5 flex flex-col justify-between gap-4"
          aria-label="Expense Distribution Donut Chart"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Expense Distribution</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                All 11 categories · Tap or hover segments to inspect
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowZeroCategoriesInLegend((v) => !v)}
              className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              {showZeroCategoriesInLegend ? 'Active Only' : `All 11 (${simulation.categories.length})`}
            </button>
          </div>

          {zeroTotalEstimate ? (
            <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-6 text-center space-y-2 my-auto">
              <PieChart className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-70" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Zero Estimated Expenses
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Adjust travel style, stay, food, or category sliders below to see your live 11-category distribution.
              </p>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5">
              {/* SVG Interactive Donut */}
              <div className="relative w-44 h-44 shrink-0">
                <svg
                  viewBox="0 0 140 140"
                  className="w-full h-full -rotate-90 overflow-visible"
                  role="img"
                  aria-label={`Expense distribution across ${activeCategories.length} active categories totaling ${formatPaiseInr(simulation.totalEstimatedPaise)}`}
                >
                  <title>
                    Total estimated trip cost {formatPaiseInr(simulation.totalEstimatedPaise)}
                  </title>
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke="var(--glass-border-subtle)"
                    strokeWidth="15"
                  />
                  {donutSegments.map((seg, idx) => {
                    const isFocused = activeInspectId === seg.id;
                    const dimmed = activeInspectId !== null && !isFocused;
                    return (
                      <motion.circle
                        key={seg.id}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isFocused ? 19 : 15}
                        strokeLinecap="butt"
                        initial={isReduced ? false : {opacity: 0}}
                        animate={{
                          strokeDasharray: `${seg.strokeLen} ${circumference}`,
                          strokeDashoffset: -seg.offset,
                          opacity: dimmed ? 0.34 : 1,
                        }}
                        transition={
                          isReduced
                            ? {duration: 0}
                            : {
                                duration: isLightweight ? 0.34 : 0.48,
                                delay: isLightweight ? 0 : idx * 0.02,
                                ease: MOTION_EASE.outExpo,
                              }
                        }
                        className="cursor-pointer transition-[stroke-width] duration-150"
                        onMouseEnter={() => setHoveredCatId(seg.id)}
                        onMouseLeave={() => setHoveredCatId(null)}
                        onClick={() =>
                          setPinnedCatId((prev) => (prev === seg.id ? null : seg.id))
                        }
                      />
                    );
                  })}
                </svg>

                {/* Center Total / Inspected Readout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                  <span className="text-[10px] font-medium text-[var(--accent-text)] truncate max-w-[96px]">
                    {inspectedCategory ? inspectedCategory.label : 'Estimated Total'}
                  </span>
                  <span className="text-base font-bold font-mono-tabular text-[var(--text-primary)] leading-tight mt-0.5">
                    {formatPaiseInr(
                      inspectedCategory
                        ? inspectedCategory.plannedPaise
                        : simulation.totalEstimatedPaise,
                    )}
                  </span>
                  <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                    {inspectedCategory
                      ? `${inspectedCategory.sharePercent}% share`
                      : `${activeCategories.length}/11 active`}
                  </span>
                </div>
              </div>

              {/* Interactive Accessible Category Legend */}
              <div className="flex-1 w-full space-y-1 max-h-56 overflow-y-auto pr-1">
                {legendCategories.map((cat) => {
                  const isFocused = activeInspectId === cat.id;
                  const CatIcon = getBudgetCategoryIcon(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onMouseEnter={() => setHoveredCatId(cat.id)}
                      onMouseLeave={() => setHoveredCatId(null)}
                      onFocus={() => setHoveredCatId(cat.id)}
                      onBlur={() => setHoveredCatId(null)}
                      onClick={() =>
                        setPinnedCatId((prev) => (prev === cat.id ? null : cat.id))
                      }
                      aria-pressed={pinnedCatId === cat.id}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer ${
                        isFocused
                          ? 'bg-[var(--glass-hover)] border border-[var(--glass-gold-border)]'
                          : 'hover:bg-[var(--glass-light)] border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{backgroundColor: BUDGET_CATEGORY_COLORS[cat.id]}}
                          aria-hidden="true"
                        />
                        <CatIcon
                          className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate text-[var(--text-primary)] font-medium">
                          {cat.label}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-[var(--text-secondary)] shrink-0">
                        {formatPaiseInr(cat.plannedPaise)}{' '}
                        <span className="text-[10px] text-[var(--text-muted)]">
                          ({cat.sharePercent}%)
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Accessible Live Tooltip Strip */}
          <div
            aria-live="polite"
            className="rounded-[var(--radius-md)] aevyra-glass-inner px-3.5 py-2.5 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2 min-h-[40px]"
          >
            {inspectedCategory ? (
              <>
                <span className="min-w-0 truncate">
                  <strong className="text-[var(--text-primary)]">{inspectedCategory.label}:</strong>{' '}
                  {inspectedCategory.basisNote}
                </span>
                <span className="font-mono-tabular text-[var(--accent-text)] shrink-0">
                  Est {formatPaiseInr(inspectedCategory.plannedPaise)} · Actual{' '}
                  {formatPaiseInr(inspectedActualPaise)}
                </span>
              </>
            ) : (
              <>
                <span className="truncate">
                  Hover or tap any slice to inspect its calculation formula &amp; logged actual spend
                </span>
                {pinnedCatId && (
                  <button
                    type="button"
                    onClick={() => setPinnedCatId(null)}
                    className="text-[11px] font-semibold text-[var(--accent-text)] underline cursor-pointer"
                  >
                    Clear selection
                  </button>
                )}
              </>
            )}
          </div>

          {/* Screen-reader accessible textual alternative table */}
          <table className="sr-only">
            <caption>All 11 expense category estimates</caption>
            <thead>
              <tr>
                <th>Category</th>
                <th>Estimated Amount</th>
                <th>Share Percentage</th>
              </tr>
            </thead>
            <tbody>
              {simulation.categories.map((cat) => (
                <tr key={cat.id}>
                  <td>{cat.label}</td>
                  <td>{formatPaiseInr(cat.plannedPaise)}</td>
                  <td>{cat.sharePercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassPanel>

        {/* Horizontal 11-Category Comparison Chart */}
        <GlassPanel
          variant="strong"
          goldBorder
          className="lg:col-span-7 flex flex-col justify-between gap-4"
          aria-label="Expense Category Comparison Chart"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Category Comparison</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Connected to live simulator &amp; logged ledger data
              </p>
            </div>

            <GlassTabs<ComparisonChartMode>
              ariaLabel="Comparison chart mode"
              value={comparisonMode}
              onChange={setComparisonMode}
              items={[
                {id: 'estimated', label: 'Estimated Totals'},
                {id: 'planned_vs_actual', label: 'Planned vs Actuals'},
              ]}
            />
          </div>

          <div className="space-y-2.5 flex-1">
            {comparisonRows.map((row, idx) => {
              const plannedPct =
                row.plannedPaise > 0
                  ? Math.max(2, Math.round((row.plannedPaise / maxComparisonPaise) * 100))
                  : 0;
              const actualPct =
                row.actualPaise > 0
                  ? Math.max(2, Math.round((row.actualPaise / maxComparisonPaise) * 100))
                  : 0;
              const isOver = row.overspendPaise > 0;
              const isFocused = activeInspectId === row.id;

              return (
                <div
                  key={row.id}
                  onMouseEnter={() => setHoveredCatId(row.id)}
                  onMouseLeave={() => setHoveredCatId(null)}
                  className={`rounded-[var(--radius-sm)] px-2.5 py-1.5 transition-colors space-y-1.5 text-xs ${
                    isFocused ? 'bg-[var(--glass-hover)]' : 'hover:bg-[var(--glass-light)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{backgroundColor: row.color}}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {row.label}
                      </span>
                      {row.isOverridden && (
                        <span className="text-[10px] font-medium text-[var(--accent-text)] shrink-0">
                          Override
                        </span>
                      )}
                    </div>

                    {comparisonMode === 'estimated' ? (
                      <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-primary)] shrink-0">
                        {formatPaiseInr(row.plannedPaise)}{' '}
                        <span className="text-[var(--text-muted)] font-normal">
                          ({row.sharePercent}%)
                        </span>
                      </span>
                    ) : (
                      <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)] shrink-0">
                        Plan {formatPaiseInr(row.plannedPaise)} · Actual{' '}
                        <strong className={isOver ? 'text-red-500 dark:text-red-300' : 'text-[var(--text-primary)]'}>
                          {formatPaiseInr(row.actualPaise)}
                        </strong>
                      </span>
                    )}
                  </div>

                  {comparisonMode === 'estimated' ? (
                    <div
                      className="h-2 rounded-full bg-[var(--glass-light)] overflow-hidden"
                      title={`${row.label}: ${formatPaiseInr(row.plannedPaise)} (${row.sharePercent}%)`}
                    >
                      <motion.div
                        initial={isReduced ? false : {width: 0}}
                        animate={{width: `${plannedPct}%`}}
                        transition={
                          isReduced
                            ? {duration: 0}
                            : {
                                duration: isLightweight ? 0.3 : 0.42,
                                delay: isLightweight ? 0 : idx * 0.015,
                                ease: MOTION_EASE.outExpo,
                              }
                        }
                        className="h-full rounded-full"
                        style={{backgroundColor: row.color}}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div
                        className="h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden"
                        title={`Planned ${row.label}: ${formatPaiseInr(row.plannedPaise)}`}
                      >
                        <motion.div
                          initial={isReduced ? false : {width: 0}}
                          animate={{width: `${plannedPct}%`}}
                          transition={transition('chart')}
                          className="h-full rounded-full"
                          style={{backgroundImage: 'var(--gold-gradient)'}}
                        />
                      </div>
                      <div
                        className="h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden"
                        title={`Logged actual ${row.label}: ${formatPaiseInr(row.actualPaise)}`}
                      >
                        <motion.div
                          initial={isReduced ? false : {width: 0}}
                          animate={{width: `${actualPct}%`}}
                          transition={transition('chart')}
                          className="h-full rounded-full"
                          style={{
                            backgroundColor: isOver ? 'var(--semantic-error)' : 'var(--chart-3)',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </GlassPanel>
      </div>

      {/* Daily Spending Breakdown */}
      <GlassPanel variant="medium" className="space-y-3.5" aria-label="Daily Spending Breakdown">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
            Daily Spending Breakdown
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            Even daily estimate allocation vs user-logged daily spend
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {plannedVsActual.dailyBreakdown.map((d) => {
            const pHeight =
              d.plannedPaise > 0
                ? Math.max(8, Math.round((d.plannedPaise / maxDailyPaise) * 60))
                : 0;
            const aHeight =
              d.actualPaise > 0
                ? Math.max(8, Math.round((d.actualPaise / maxDailyPaise) * 60))
                : 0;
            const overDay = d.actualPaise > d.plannedPaise && d.plannedPaise > 0;
            return (
              <div
                key={d.dayNumber}
                className="rounded-[var(--radius-md)] aevyra-glass-inner p-3 flex flex-col justify-between gap-2"
              >
                <div className="flex items-end justify-center gap-2 h-16">
                  <div
                    className="w-4 rounded-t-md transition-all duration-300"
                    style={{height: `${pHeight}px`, backgroundImage: 'var(--gold-gradient)'}}
                    title={`Day ${d.dayNumber} Estimated: ${formatPaiseInr(d.plannedPaise)}`}
                  />
                  <div
                    className="w-4 rounded-t-md transition-all duration-300"
                    style={{
                      height: `${aHeight}px`,
                      backgroundColor: overDay ? 'var(--semantic-error)' : 'var(--chart-3)',
                    }}
                    title={`Day ${d.dayNumber} Actual: ${formatPaiseInr(d.actualPaise)}`}
                  />
                </div>
                <div className="text-center space-y-0.5">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Day {d.dayNumber}
                  </p>
                  <p className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                    Est {formatPaiseInr(d.plannedPaise)}
                  </p>
                  <p className="text-[10px] font-mono-tabular text-[var(--accent-text)]">
                    Act {formatPaiseInr(d.actualPaise)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </GlassPanel>
    </div>
  );
}

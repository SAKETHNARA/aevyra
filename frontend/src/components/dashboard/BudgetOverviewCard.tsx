import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {AlertTriangle, ArrowRight, ChevronDown, ChevronUp, Wallet} from 'lucide-react';
import {AnimatedCounter, GlassPanel} from '../glass';
import {formatPaiseInr, type PlannedVsActualSummary} from '../../services/budget/budgetSimulatorEngine';
import {MOTION_EASE, useMotionTier} from '../../motion';
import type {BudgetCategoryBreakdownItem, BudgetSimulationResult} from '../../types';

const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];

export interface BudgetOverviewCardProps {
  tripId?: string;
  tripTitle?: string;
  simulation: BudgetSimulationResult | null;
  plannedVsActual: PlannedVsActualSummary | null;
}

interface DonutSegment {
  cat: BudgetCategoryBreakdownItem;
  color: string;
  length: number;
  offset: number;
  actualPaise: number;
}

export function BudgetOverviewCard({
  tripId,
  tripTitle,
  simulation,
  plannedVsActual,
}: BudgetOverviewCardProps) {
  const {isReduced, isLightweight, transition} = useMotionTier();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showAllCategories, setShowAllCategories] = useState(false);

  const expensesHref = tripId ? `/expenses?trip=${encodeURIComponent(tripId)}` : '/expenses';

  const actualByCategory = useMemo(() => {
    const map = new Map<string, number>();
    if (plannedVsActual) {
      for (const row of plannedVsActual.categories) {
        map.set(row.id, row.actualPaise);
      }
    }
    return map;
  }, [plannedVsActual]);

  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  const {segments, orderedCategories} = useMemo(() => {
    if (!simulation) return {segments: [] as DonutSegment[], orderedCategories: [] as BudgetCategoryBreakdownItem[]};

    const sortedAll = [...simulation.categories].sort((a, b) => b.plannedPaise - a.plannedPaise);
    const positive = sortedAll.filter((c) => c.plannedPaise > 0);
    const totalPaise = simulation.totalEstimatedPaise || 1;

    let cumulative = 0;
    const built: DonutSegment[] = positive.map((cat, idx) => {
      const fraction = cat.plannedPaise / totalPaise;
      const rawLength = fraction * circumference;
      const gap = positive.length > 1 ? Math.min(3, rawLength * 0.25) : 0;
      const segLength = Math.max(0.5, rawLength - gap);
      const offset = -cumulative;
      cumulative += rawLength;
      return {
        cat,
        color: CHART_COLORS[idx % CHART_COLORS.length],
        length: segLength,
        offset,
        actualPaise: actualByCategory.get(cat.id) ?? 0,
      };
    });

    return {segments: built, orderedCategories: sortedAll};
  }, [simulation, circumference, actualByCategory]);

  if (!simulation) {
    return (
      <GlassPanel
        variant="medium"
        className="lg:col-span-5 flex flex-col justify-between gap-5 min-h-[380px]"
        aria-label="Interactive Budget Overview"
      >
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--accent-text)]">Budget Simulator</p>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Travel Budget Overview
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            No budget simulation is configured yet. Open the Intelligent Travel Budget Simulator to
            estimate costs across all 11 expense categories in INR.
          </p>
        </div>

        <Link
          to="/expenses"
          className="aevyra-gold-btn min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 w-fit"
        >
          <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Configure Budget Simulator</span>
        </Link>
      </GlassPanel>
    );
  }

  const activeSegment = segments.find((s) => s.cat.id === hoveredId) ?? null;
  const activeCategory = orderedCategories.find((c) => c.id === hoveredId) ?? null;
  const activeCategoryActualPaise = activeCategory
    ? (actualByCategory.get(activeCategory.id) ?? 0)
    : 0;
  const displayedCategories = showAllCategories
    ? orderedCategories
    : orderedCategories.filter((c) => c.plannedPaise > 0).slice(0, 5);

  const estimatedInr = Math.round(simulation.totalEstimatedPaise / 100);
  const targetInr = Math.round(simulation.totalBudgetPaise / 100);
  const perTravellerInr = Math.round(simulation.costPerTravellerPaise / 100);
  const remainingOrShortfallPaise = simulation.isOverBudget
    ? simulation.shortfallPaise
    : simulation.remainingPaise;
  const actualTotalPaise = plannedVsActual?.totalActualPaise ?? 0;
  const actualPctOfEstimate =
    simulation.totalEstimatedPaise > 0
      ? Math.min(100, Math.round((actualTotalPaise / simulation.totalEstimatedPaise) * 100))
      : 0;

  return (
    <motion.div
      initial={isReduced ? false : {opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={transition('card')}
      className="lg:col-span-5 flex"
    >
      <GlassPanel
        variant="medium"
        className="w-full flex flex-col justify-between gap-4"
        aria-label="Interactive Budget Overview"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--accent-text)]">
              Budget Simulator · 11 Categories
            </p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)] truncate">
              Budget Overview
            </h2>
          </div>
          <Link
            to={expensesHref}
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 shrink-0 pt-1 whitespace-nowrap"
          >
            <span>Open Simulator</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Interactive Multi-Segment Donut Chart + Key Financial Readout */}
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90 overflow-visible"
              role="img"
              aria-label={`Budget breakdown donut chart for ${tripTitle ?? 'current trip'}. Estimated total ${formatPaiseInr(simulation.totalEstimatedPaise)}, ${simulation.budgetUtilizationPercent}% of target budget.`}
            >
              <title>
                Estimated cost {formatPaiseInr(simulation.totalEstimatedPaise)} across{' '}
                {segments.length} active categories
              </title>
              {/* Base Track */}
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="var(--glass-border-subtle)"
                strokeWidth="12"
              />

              {/* Animated Category Slices */}
              {segments.map((seg, idx) => {
                const isActive = hoveredId === seg.cat.id;
                const dimmed = activeSegment !== null && !isActive;
                return (
                  <motion.circle
                    key={seg.cat.id}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? 15 : 12}
                    strokeLinecap="butt"
                    initial={
                      isReduced
                        ? false
                        : {
                            strokeDasharray: `0 ${circumference}`,
                            strokeDashoffset: seg.offset,
                            opacity: 0.45,
                          }
                    }
                    animate={{
                      strokeDasharray: `${seg.length} ${circumference}`,
                      strokeDashoffset: seg.offset,
                      opacity: dimmed ? 0.34 : 1,
                    }}
                    transition={
                      isReduced
                        ? {duration: 0}
                        : {
                            duration: isLightweight ? 0.36 : 0.56,
                            delay: isLightweight ? 0 : idx * 0.03,
                            ease: MOTION_EASE.outExpo,
                          }
                    }
                    className="cursor-pointer transition-[stroke-width] duration-150"
                    onMouseEnter={() => setHoveredId(seg.cat.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>

            {/* Dynamic Center Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
              {activeSegment ? (
                <>
                  <span className="text-[10px] font-medium text-[var(--accent-text)] truncate max-w-[84px]">
                    {activeSegment.cat.label}
                  </span>
                  <span className="text-sm font-bold font-mono-tabular text-[var(--text-primary)] leading-tight">
                    ₹{Math.round(activeSegment.cat.plannedPaise / 100).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                    {activeSegment.cat.sharePercent}% share
                  </span>
                </>
              ) : (
                <>
                  <span
                    className={`text-lg font-bold font-mono-tabular leading-tight ${
                      simulation.isOverBudget
                        ? 'text-red-500 dark:text-red-300'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <AnimatedCounter value={simulation.budgetUtilizationPercent} suffix="%" />
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {simulation.isOverBudget ? 'over target' : 'of target'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Core Estimated Metrics */}
          <div className="flex-1 w-full grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div className="space-y-0.5">
              <span className="text-[11px] text-[var(--text-muted)] block">Simulated Est.</span>
              <span className="font-mono-tabular text-base sm:text-lg font-bold text-[var(--text-primary)]">
                <AnimatedCounter value={estimatedInr} prefix="₹" formatIndian />
              </span>
            </div>

            <div className="space-y-0.5">
              <span className="text-[11px] text-[var(--text-muted)] block">Target Budget</span>
              <span className="font-mono-tabular text-base sm:text-lg font-bold text-[var(--text-primary)]">
                ₹{targetInr.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="space-y-0.5">
              <span className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                {simulation.isOverBudget && (
                  <AlertTriangle className="w-3 h-3 text-red-500 dark:text-red-300" aria-hidden="true" />
                )}
                <span>{simulation.isOverBudget ? 'Over Budget' : 'Remaining'}</span>
              </span>
              <span
                className={`font-mono-tabular text-base sm:text-lg font-bold block ${
                  simulation.isOverBudget
                    ? 'text-red-600 dark:text-red-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {simulation.isOverBudget ? '-' : '+'}
                {formatPaiseInr(remainingOrShortfallPaise)}
              </span>
            </div>

            <div className="space-y-0.5">
              <span className="text-[11px] text-[var(--text-muted)] block">Per Traveller</span>
              <span className="font-mono-tabular text-base sm:text-lg font-bold text-[var(--accent-text)]">
                ₹{perTravellerInr.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        {/* Accessible Tooltip Context Strip (updates on slice/row hover or focus) */}
        <div
          aria-live="polite"
          className="border-y border-[var(--glass-border-subtle)] py-2 text-[11px] text-[var(--text-secondary)] flex items-center justify-between gap-2 min-h-[34px]"
        >
          {activeCategory ? (
            <>
              <span className="truncate">
                <strong className="text-[var(--text-primary)]">{activeCategory.label}:</strong>{' '}
                {activeCategory.basisNote}
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)] shrink-0">
                Actual {formatPaiseInr(activeCategoryActualPaise)}
              </span>
            </>
          ) : (
            <>
              <span className="truncate">
                Hover or focus any category below to inspect estimate basis &amp; actual spend
              </span>
              <span className="font-mono-tabular text-[var(--text-muted)] shrink-0">
                {segments.length}/11 active
              </span>
            </>
          )}
        </div>

        {/* Estimated vs. Logged Actual Expenses Separation Bar */}
        <div className="space-y-1.5 pt-1 border-t border-[var(--glass-border-subtle)]">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--text-muted)]">
              Logged actual spend vs. simulated estimate
            </span>
            <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
              {formatPaiseInr(actualTotalPaise)} / {formatPaiseInr(simulation.totalEstimatedPaise)}
            </span>
          </div>
          <div
            className="h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden"
            role="progressbar"
            aria-valuenow={actualPctOfEstimate}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Actual logged expenses are ${actualPctOfEstimate}% of simulated estimate`}
          >
            <motion.div
              initial={isReduced ? false : {width: 0}}
              animate={{width: `${actualPctOfEstimate}%`}}
              transition={transition('chart')}
              className="h-full rounded-full"
              style={{backgroundColor: 'var(--chart-2)'}}
            />
          </div>
        </div>

        {/* Interactive Horizontal Category Breakdown Bars */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              Estimated Breakdown ({showAllCategories ? 'All 11' : `Top ${displayedCategories.length}`})
            </span>
            <button
              type="button"
              onClick={() => setShowAllCategories((prev) => !prev)}
              className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{showAllCategories ? 'Show top 5' : 'All 11 categories'}</span>
              {showAllCategories ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
            {displayedCategories.map((cat, idx) => {
              const color = CHART_COLORS[idx % CHART_COLORS.length];
              const isHighlighted = hoveredId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onMouseEnter={() => setHoveredId(cat.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(cat.id)}
                  onBlur={() => setHoveredId(null)}
                  className={`w-full text-left rounded-[var(--radius-sm)] px-2 py-1.5 transition-colors cursor-pointer ${
                    isHighlighted ? 'bg-[var(--glass-hover)]' : 'hover:bg-[var(--glass-light)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs gap-2 mb-1">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{backgroundColor: color}}
                        aria-hidden="true"
                      />
                      <span className="text-[var(--text-secondary)] truncate">{cat.label}</span>
                    </span>
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)] shrink-0">
                      ₹{Math.round(cat.plannedPaise / 100).toLocaleString('en-IN')}{' '}
                      <span className="text-[10px] font-normal text-[var(--text-muted)]">
                        ({cat.sharePercent}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden">
                    <motion.div
                      initial={isReduced ? false : {width: 0}}
                      animate={{width: `${cat.plannedPaise > 0 ? Math.max(3, cat.sharePercent) : 0}%`}}
                      transition={
                        isReduced
                          ? {duration: 0}
                          : {
                              duration: isLightweight ? 0.32 : 0.48,
                              delay: isLightweight ? 0 : Math.min(idx, 5) * 0.035,
                              ease: MOTION_EASE.outExpo,
                            }
                      }
                      className="h-full rounded-full"
                      style={{backgroundColor: color}}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </GlassPanel>
    </motion.div>
  );
}

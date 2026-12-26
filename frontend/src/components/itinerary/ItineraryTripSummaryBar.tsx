import {useId, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Info,
  Layers,
  List,
  Lock,
  Map as MapIcon,
  Play,
  Redo2,
  Route,
  Save,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Users,
  Wallet,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {AnimatedCounter, GlassPanel} from '../glass';
import {DestinationMedia} from '../ui/DestinationMedia';
import {formatMinutesReadable} from '../../services/itinerary/itineraryBuilderEngine';
import {useTheme} from '../../store/themeStore';
import type {
  Destination,
  ItineraryIssue,
  JourneyState,
  TripItinerary,
  TripSummaryMetrics,
} from '../../types';

export type BuilderViewMode = 'timeline' | 'day' | 'map' | 'compact';

interface ItineraryTripSummaryBarProps {
  trip: TripItinerary;
  summary: TripSummaryMetrics;
  viewMode: BuilderViewMode;
  onChangeViewMode: (mode: BuilderViewMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  onSaveTrip: () => void;
  showTripSettings: boolean;
  onToggleTripSettings: () => void;
  onJumpToDay?: (dayNumber: number, activityId?: string) => void;
  onOptimizeTrip: () => void;
  journeyState?: JourneyState;
  onStartJourney?: () => void;
  onOpenDestinationGuide?: (destination: Destination) => void;
  statusBanner?: string | null;
}

const VIEW_MODES: Array<{id: BuilderViewMode; label: string; icon: typeof Calendar}> = [
  {id: 'day', label: 'Day-by-Day', icon: Calendar},
  {id: 'timeline', label: 'Timeline', icon: Layers},
  {id: 'compact', label: 'Compact List', icon: List},
  {id: 'map', label: 'Map', icon: MapIcon},
];

export function ItineraryTripSummaryBar({
  trip,
  summary,
  viewMode,
  onChangeViewMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasUnsavedChanges,
  lastSavedAt,
  onSaveTrip,
  showTripSettings,
  onToggleTripSettings,
  onJumpToDay,
  onOptimizeTrip,
  journeyState,
  onStartJourney,
  onOpenDestinationGuide,
  statusBanner,
}: ItineraryTripSummaryBarProps) {
  const {prefs} = useTheme();
  const viewTabId = useId();
  const [warningsExpanded, setWarningsExpanded] = useState(false);

  const errorCount = summary.issues.filter((i) => i.severity === 'error').length;
  const warningCount = summary.issues.filter((i) => i.severity === 'warning').length;
  const infoCount = summary.issues.filter((i) => i.severity === 'info').length;

  const matchedDestination = useMemo(() => {
    for (const destName of trip.destinations) {
      const found = SAMPLE_DESTINATIONS.find(
        (d) => d.name.toLowerCase() === destName.toLowerCase(),
      );
      if (found) return found;
    }
    const routeLower = `${trip.title} ${trip.routeLabel}`.toLowerCase();
    return (
      SAMPLE_DESTINATIONS.find((d) => routeLower.includes(d.name.toLowerCase())) ??
      SAMPLE_DESTINATIONS[0]
    );
  }, [trip.destinations, trip.title, trip.routeLabel]);

  const completionPct =
    summary.totalActivities > 0
      ? Math.round((summary.completedCount / summary.totalActivities) * 100)
      : 0;

  const badgeTone = (issue: ItineraryIssue) => {
    if (issue.severity === 'error') {
      return 'border-red-400/50 bg-red-500/12 text-red-600 dark:text-red-300';
    }
    if (issue.severity === 'warning') {
      return 'border-amber-400/50 bg-amber-500/12 text-amber-700 dark:text-amber-300';
    }
    return 'border-[var(--glass-border)] aevyra-glass-inner text-[var(--text-secondary)]';
  };

  const journeyButtonLabel =
    journeyState === 'active'
      ? 'Resume Active Journey'
      : journeyState === 'paused'
        ? 'Resume Paused Journey'
        : journeyState === 'completed'
          ? 'View Journey Summary'
          : 'Start Journey Mode';

  return (
    <GlassPanel variant="medium" goldBorder density="compact" className="p-0 overflow-hidden">
      {/* Cinematic Trip Cover Overview Banner */}
      <div className="relative overflow-hidden border-b border-[var(--glass-border)]">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <DestinationMedia
            imageUrl={trip.imageUrl || matchedDestination.imageUrl}
            illustrationVariant={trip.illustrationVariant || matchedDestination.illustrationVariant}
            alt=""
            className="scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/76 to-slate-950/58" />
          <div
            className="absolute inset-0 opacity-65"
            style={{
              background:
                'radial-gradient(circle at 14% 22%, var(--ambient-orb-1), transparent 52%), radial-gradient(circle at 86% 78%, var(--ambient-orb-2), transparent 52%)',
            }}
          />
        </div>

        <div className="relative z-10 p-4 sm:p-6 flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/80">
              <span className="font-semibold text-[var(--primary-light)]">
                {trip.planningMode === 'manual' ? 'Manual Builder' : 'Interactive Itinerary'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[280px] sm:max-w-md">{trip.routeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {trip.startDate} to {trip.endDate}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-[var(--primary-light)]" aria-hidden="true" />
                {trip.travellers} {trip.travellers === 1 ? 'traveller' : 'travellers'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white leading-tight truncate">
                {trip.title}
              </h2>
              {journeyState && journeyState !== 'upcoming' && (
                <span className="text-xs font-medium text-[var(--primary-light)]">
                  ·{' '}
                  {journeyState === 'active'
                    ? 'Active Journey in Progress'
                    : journeyState === 'paused'
                      ? 'Journey Paused'
                      : journeyState === 'completed'
                        ? 'Journey Completed'
                        : 'Journey Cancelled'}
                </span>
              )}
            </div>
          </div>

          {/* Primary Floating Glass Workspace Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center rounded-full bg-slate-950/55 backdrop-blur-md border border-white/20 p-0.5"
              role="group"
              aria-label="Undo and redo itinerary changes"
            >
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo last change"
                aria-label="Undo last itinerary change"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-full inline-flex items-center justify-center gap-1 text-xs font-medium text-white hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo itinerary change"
                aria-label="Redo itinerary change"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-full inline-flex items-center justify-center gap-1 text-xs font-medium text-white hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Redo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleTripSettings}
              aria-expanded={showTripSettings}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                showTripSettings
                  ? 'aevyra-gold-btn'
                  : 'bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showTripSettings ? 'Hide Setup' : 'Edit Trip Setup'}</span>
            </button>

            <button
              type="button"
              onClick={onOptimizeTrip}
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md border border-white/22 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Optimize Trip</span>
            </button>

            {onOpenDestinationGuide && (
              <button
                type="button"
                onClick={() => onOpenDestinationGuide(matchedDestination)}
                className="min-h-[44px] px-3.5 py-2 rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md border border-white/22 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all"
              >
                <Compass className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                <span className="hidden md:inline">Place Guide</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSaveTrip}
              className="min-h-[44px] px-4 py-2 rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md border border-white/25 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              {hasUnsavedChanges ? (
                <Save className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
              ) : (
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              )}
              <span>{hasUnsavedChanges ? 'Save Trip' : 'Save trip'}</span>
            </button>

            {onStartJourney && (
              <button
                type="button"
                onClick={onStartJourney}
                className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{journeyButtonLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body Controls, View Switcher, KPIs & Schedule Intelligence */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* View Switcher + Draft Auto-Save Status */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full aevyra-glass-inner"
            role="tablist"
            aria-label="Itinerary workspace view"
          >
            {VIEW_MODES.map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeViewMode(mode.id)}
                className={`relative min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    active
                      ? 'text-[var(--text-on-gold)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={prefs.reducedMotion ? undefined : `builderView-${viewTabId}`}
                      transition={{type: 'spring', stiffness: 420, damping: 34}}
                      className="absolute inset-0 rounded-full aevyra-gold-btn"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{mode.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>
                Local workspace
                {lastSavedAt
                  ? ` · Saved ${new Date(lastSavedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </span>
            </span>
            {summary.lockedCount > 0 && (
              <span className="inline-flex items-center gap-1 font-mono-tabular text-[var(--text-secondary)]">
                <Lock className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{summary.lockedCount} locked</span>
              </span>
            )}
          </div>
        </div>

        {/* KPI Metrics Grid (aevyra-glass-inner for crisp non-nested GPU performance) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 text-xs">
          <div className="rounded-xl aevyra-glass-inner p-3 min-w-0 space-y-1">
            <span className="text-[11px] text-[var(--text-muted)] block">Days &amp; Progress</span>
            <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block">
              <AnimatedCounter value={summary.dayCount} suffix="d" /> ·{' '}
              <AnimatedCounter value={summary.totalActivities} suffix=" stops" />
            </span>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-[var(--glass-light)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{width: `${completionPct}%`, background: 'var(--gold-gradient)'}}
                />
              </div>
              <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular shrink-0">
                {completionPct}%
              </span>
            </div>
          </div>

          <Link
            to={`/expenses?trip=${encodeURIComponent(trip.id)}&tab=simulator`}
            className="rounded-xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] p-3 min-w-0 space-y-0.5 transition-colors block"
          >
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Wallet className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Stop Estimates</span>
            </span>
            <span
              className={`font-semibold font-mono-tabular block ${
                summary.budgetOverrun
                  ? 'text-amber-600 dark:text-amber-300'
                  : 'text-[var(--accent-text)]'
              }`}
            >
              <AnimatedCounter value={summary.totalEstimatedInr} prefix="₹" formatIndian />
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular block truncate">
              Cap ₹{summary.budgetInr.toLocaleString('en-IN')} · Simulator
            </span>
          </Link>

          <div className="rounded-xl aevyra-glass-inner p-3 min-w-0 space-y-0.5">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Clock className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Planned Visit</span>
            </span>
            <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block">
              {formatMinutesReadable(summary.plannedVisitMinutes)}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] block">Across all days</span>
          </div>

          <div className="rounded-xl aevyra-glass-inner p-3 min-w-0 space-y-0.5">
            <span className="text-[11px] text-[var(--text-muted)] block">Free Buffer Time</span>
            <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block">
              {formatMinutesReadable(summary.remainingFreeMinutes)}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular block">
              {trip.dailyStartTime}–{trip.dailyEndTime}
            </span>
          </div>

          <div className="rounded-xl aevyra-glass-inner p-3 min-w-0 space-y-0.5">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Route className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Verified Travel</span>
            </span>
            <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block truncate">
              {summary.verifiedTravelKm !== null && summary.verifiedTravelMinutes !== null
                ? `${summary.verifiedTravelKm} km · ${formatMinutesReadable(
                    summary.verifiedTravelMinutes,
                  )}`
                : 'Not verified yet'}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular block">
              {summary.verifiedLegs}/{summary.totalLegs} legs verified
            </span>
          </div>

          <button
            type="button"
            onClick={() => setWarningsExpanded((v) => !v)}
            aria-expanded={warningsExpanded}
            className="rounded-xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] p-3 min-w-0 text-left transition-colors cursor-pointer space-y-0.5"
          >
            <span className="text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle
                  className={`w-3 h-3 ${
                    errorCount > 0
                      ? 'text-red-500 dark:text-red-300'
                      : warningCount > 0
                        ? 'text-amber-500 dark:text-amber-300'
                        : 'text-[var(--accent-text)]'
                  }`}
                  aria-hidden="true"
                />
                <span>Schedule Checks</span>
              </span>
              {warningsExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </span>
            <span className="font-semibold font-mono-tabular text-[var(--text-primary)] block">
              {summary.issues.length === 0
                ? 'All Clear'
                : `${errorCount + warningCount} alerts · ${infoCount} info`}
            </span>
            <span className="text-[10px] text-[var(--accent-text)] block">
              {warningsExpanded ? 'Hide breakdown' : 'Inspect alerts'}
            </span>
          </button>
        </div>

        {/* Deterministic Action Feedback Banner */}
        <AnimatePresence>
          {statusBanner && (
            <motion.div
              key={statusBanner}
              initial={prefs.reducedMotion ? false : {opacity: 0, y: -4}}
              animate={{opacity: 1, y: 0}}
              exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -4}}
              transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
              role="status"
              className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] flex items-center gap-2"
            >
              <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>{statusBanner}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Expandable Schedule Intelligence Panel */}
        <AnimatePresence initial={false}>
          {warningsExpanded && (
            <motion.div
              initial={prefs.reducedMotion ? false : {opacity: 0, y: -6}}
              animate={{opacity: 1, y: 0}}
              exit={prefs.reducedMotion ? undefined : {opacity: 0, y: -6}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.22}}
              className="pt-3 border-t border-[var(--glass-border)] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Schedule Intelligence ({summary.issues.length})
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Distinguishes verified opening hours &amp; routes from calculated estimates
                </span>
              </div>

              {summary.issues.length === 0 ? (
                <div className="rounded-xl aevyra-glass-inner p-3 text-xs text-[var(--text-secondary)]">
                  No timing conflicts, budget overruns, or missing break warnings detected.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                  {summary.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`rounded-xl border p-3 text-xs space-y-1 ${badgeTone(issue)}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {issue.title}
                        </span>
                        <span className="text-[11px] font-medium shrink-0 text-[var(--text-muted)]">
                          {issue.basis === 'verified' ? 'Verified' : 'Estimate'}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {issue.message}
                      </p>
                      {issue.dayNumber && onJumpToDay && (
                        <button
                          type="button"
                          onClick={() => onJumpToDay(issue.dayNumber!, issue.activityId)}
                          className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                        >
                          Jump to Day {issue.dayNumber}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlassPanel>
  );
}

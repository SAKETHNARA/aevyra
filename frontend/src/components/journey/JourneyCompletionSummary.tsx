import {Link} from 'react-router-dom';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  MapPin,
  RotateCcw,
  SkipForward,
  Wallet,
} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {GlassPanel} from '../glass';
import type {JourneyCompletionReport} from '../../services/journey/journeyEngine';
import type {TripItinerary} from '../../types';

interface JourneyCompletionSummaryProps {
  trip: TripItinerary;
  report: JourneyCompletionReport;
  onRestartJourney: () => void;
}

export function JourneyCompletionSummary({
  trip,
  report,
  onRestartJourney,
}: JourneyCompletionSummaryProps) {
  const expenseDelta = report.actualExpenseInr - report.plannedExpenseInr;

  return (
    <div className="space-y-6">
      {/* Completion Hero Summary */}
      <GlassPanel variant="surface" goldBorder density="spacious" className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[var(--accent-text)] inline-flex items-center gap-1.5">
              <Award className="w-4 h-4" aria-hidden="true" />
              <span>Journey Completed · Post-Trip Archive</span>
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)]">
              {trip.title}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {trip.routeLabel} · Tracked active duration:{' '}
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {report.journeyDurationLabel}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={`/memories?trip=${encodeURIComponent(trip.id)}`}
              className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" aria-hidden="true" />
              <span>View Memories</span>
            </Link>
            <Link
              to={`/expenses?trip=${encodeURIComponent(trip.id)}`}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors hover:bg-[var(--glass-hover)]"
            >
              <Wallet className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Review Expenses</span>
            </Link>
            <Link
              to={`/plan?trip=${encodeURIComponent(trip.id)}`}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs sm:text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
            >
              <Calendar className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Revisit Trip</span>
            </Link>
            <button
              type="button"
              onClick={onRestartJourney}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restart Companion</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="rounded-2xl aevyra-glass-inner p-4">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Visited Attractions</span>
            </span>
            <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)] mt-1">
              {report.visitedAttractions.length}
            </p>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-4">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Completed Activities</span>
            </span>
            <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)] mt-1">
              {report.completedActivities.length}
            </p>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-4">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <SkipForward className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Skipped Activities</span>
            </span>
            <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)] mt-1">
              {report.skippedActivities.length}
            </p>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-4">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Actual Entered Spend</span>
            </span>
            <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--accent-text)] mt-1">
              ₹{report.actualExpenseInr.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
              Planned est. ₹{report.plannedExpenseInr.toLocaleString('en-IN')}
              {report.enteredExpenses.length > 0
                ? ` (${expenseDelta >= 0 ? '+' : '-'}₹${Math.abs(expenseDelta).toLocaleString('en-IN')})`
                : ' · No actuals logged'}
            </p>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-4 col-span-2 lg:col-span-1">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Journey Duration</span>
            </span>
            <p className="font-display text-2xl font-semibold font-mono-tabular text-[var(--text-primary)] mt-1">
              {report.journeyDurationLabel}
            </p>
            <p className="text-[10px] text-[var(--text-muted)]">
              {report.capturedMemories.length} captured{' '}
              {report.capturedMemories.length === 1 ? 'memory' : 'memories'}
            </p>
          </div>
        </div>
      </GlassPanel>

      {/* Planned vs Actual Schedule Comparison */}
      <GlassPanel variant="surface" goldBorder className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--accent-text)]">Timeline Review</p>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Planned vs Actual Schedule
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
            {report.scheduleComparison.length} scheduled stops
          </span>
        </div>

        <div className="divide-y divide-[var(--glass-border-subtle)] rounded-2xl aevyra-glass-inner overflow-hidden">
          {report.scheduleComparison.map((row) => (
            <div
              key={row.activity.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)] truncate">
                  Day {row.dayNumber} · {row.activity.title}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {row.activity.location}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:text-right shrink-0">
                <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                  Planned {row.plannedRange}
                </span>
                <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent-text)]">
                  {row.actualSummary}
                </span>
              </div>
            </div>
          ))}
        </div>
      </GlassPanel>

      {/* Captured Memories Preview */}
      <GlassPanel variant="surface" goldBorder className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--accent-text)]">Saved During Trip</p>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Captured Memories ({report.capturedMemories.length})
            </h3>
          </div>
          <Link
            to={`/memories?trip=${encodeURIComponent(trip.id)}`}
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
          >
            Open Full Gallery
          </Link>
        </div>

        {report.capturedMemories.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            No photos or memories were logged during this active journey session.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {report.capturedMemories.slice(0, 6).map((mem) => (
              <article
                key={mem.id}
                className="relative rounded-2xl overflow-hidden border border-[var(--glass-gold-border)] aspect-[4/3] flex flex-col justify-end"
              >
                <div className="absolute inset-0">
                  <DestinationMedia
                    imageUrl={mem.imageUrl}
                    illustrationVariant={mem.illustrationVariant}
                    alt={mem.location}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/20 to-transparent"
                  aria-hidden="true"
                />
                <div className="relative z-10 p-3.5 space-y-0.5 text-white">
                  <p className="text-[10px] font-mono-tabular text-[var(--primary-light)]">
                    {mem.capturedLabel}
                  </p>
                  <p className="font-display text-base font-semibold truncate">{mem.location}</p>
                  <p className="text-xs text-white/85 line-clamp-2">{mem.caption}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}

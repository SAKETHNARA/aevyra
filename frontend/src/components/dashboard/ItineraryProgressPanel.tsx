import {useEffect, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Info,
  MapPin,
  Plus,
} from 'lucide-react';
import {GlassPanel} from '../glass';
import {placeFromItineraryActivity} from '../../services/maps/placeDetailsService';
import {usePlaceInfo} from '../../store/placeInfoStore';
import {useTheme} from '../../store/themeStore';
import type {ItineraryActivity, JourneySession, TripItinerary} from '../../types';

export interface ItineraryProgressPanelProps {
  selectedTrip: TripItinerary | null;
  journeySession: JourneySession | null;
  completedStops: number;
  totalStops: number;
  progressPct: number;
}

export function ItineraryProgressPanel({
  selectedTrip,
  journeySession,
  completedStops,
  totalStops,
  progressPct,
}: ItineraryProgressPanelProps) {
  const {prefs} = useTheme();
  const {openPlaceInfo} = usePlaceInfo();

  const [selectedDayNum, setSelectedDayNum] = useState<number>(
    journeySession?.currentDayNumber ?? selectedTrip?.days[0]?.dayNumber ?? 1,
  );

  useEffect(() => {
    if (!selectedTrip) return;
    const preferred = journeySession?.currentDayNumber ?? selectedTrip.days[0]?.dayNumber ?? 1;
    const valid = selectedTrip.days.some((d) => d.dayNumber === preferred);
    setSelectedDayNum(valid ? preferred : (selectedTrip.days[0]?.dayNumber ?? 1));
  }, [selectedTrip?.id, journeySession?.currentDayNumber]);

  const activeDay = useMemo(() => {
    if (!selectedTrip) return null;
    return (
      selectedTrip.days.find((d) => d.dayNumber === selectedDayNum) ??
      selectedTrip.days[0] ??
      null
    );
  }, [selectedTrip, selectedDayNum]);

  const nextUpcomingActivity = useMemo<{dayNumber: number; act: ItineraryActivity} | null>(() => {
    if (!selectedTrip) return null;
    for (const day of selectedTrip.days) {
      for (const act of day.activities) {
        const runtimeStatus = journeySession?.activityStates?.[act.id]?.status;
        const done = act.completed || runtimeStatus === 'completed' || runtimeStatus === 'skipped';
        if (!done) {
          return {dayNumber: day.dayNumber, act};
        }
      }
    }
    return null;
  }, [selectedTrip, journeySession]);

  if (!selectedTrip) {
    return (
      <GlassPanel
        variant="medium"
        className="lg:col-span-7 flex flex-col justify-between gap-5"
        aria-label="Itinerary Progress"
      >
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--accent-text)]">Itinerary Builder</p>
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Day-by-Day Progress
          </h2>
          <p className="text-sm text-[var(--text-secondary)] max-w-md leading-relaxed">
            Once you create a trip, your planned days, upcoming stops, and completion progress will
            appear here with one-click access to the drag-and-drop builder.
          </p>
        </div>

        <Link
          to="/plan"
          className="aevyra-gold-btn min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 w-fit"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Build First Itinerary</span>
        </Link>
      </GlassPanel>
    );
  }

  return (
    <motion.div
      initial={prefs.reducedMotion ? false : {opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.42, delay: 0.14, ease: [0.16, 1, 0.3, 1]}}
      className="lg:col-span-7 flex"
    >
      <GlassPanel
        variant="surface"
        className="w-full flex flex-col justify-between gap-5"
        aria-label={`Itinerary Progress for ${selectedTrip.title}`}
      >
        <div className="space-y-4">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Itinerary Progress · {selectedTrip.days.length}{' '}
                {selectedTrip.days.length === 1 ? 'Day' : 'Days'} Planned
              </p>
              <h2 className="font-display text-2xl sm:text-[1.75rem] font-semibold text-[var(--text-primary)] truncate">
                {selectedTrip.title}
              </h2>
            </div>

            <Link
              to={`/plan?trip=${encodeURIComponent(selectedTrip.id)}`}
              className="min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-all duration-150 active:scale-95 whitespace-nowrap shrink-0"
            >
              <span>Continue Planning</span>
              <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            </Link>
          </div>

          {/* Overall Progress Meter + Next Activity Summary */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Overall completion ·{' '}
                <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {completedStops}/{totalStops}
                </span>{' '}
                activities
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
                {progressPct}%
              </span>
            </div>
            <div
              className="h-2 rounded-full bg-[var(--glass-light)] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Overall itinerary progress ${progressPct}%`}
            >
              <motion.div
                initial={prefs.reducedMotion ? false : {width: 0}}
                animate={{width: `${progressPct}%`}}
                transition={
                  prefs.reducedMotion ? {duration: 0} : {duration: 0.6, ease: [0.16, 1, 0.3, 1]}
                }
                className="h-full rounded-full"
                style={{background: 'var(--gold-gradient)'}}
              />
            </div>

            {nextUpcomingActivity && (
              <div className="rounded-[var(--radius-md)] bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Next up · Day {nextUpcomingActivity.dayNumber} at{' '}
                      <span className="font-mono-tabular text-[var(--accent-text)]">
                        {nextUpcomingActivity.act.arrivalTime}
                      </span>
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] truncate block">
                      {nextUpcomingActivity.act.title}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openPlaceInfo(placeFromItineraryActivity(nextUpcomingActivity.act))
                  }
                  className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Details</span>
                </button>
              </div>
            )}
          </div>

          {/* Interactive Day Selector */}
          {selectedTrip.days.length > 0 && (
            <div
              role="tablist"
              aria-label="Select itinerary day"
              className="flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar pb-0.5"
            >
              {selectedTrip.days.map((day) => {
                const isSelected = activeDay?.dayNumber === day.dayNumber;
                const doneCount = day.activities.filter(
                  (a) => a.completed || journeySession?.activityStates?.[a.id]?.status === 'completed',
                ).length;
                return (
                  <button
                    key={day.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedDayNum(day.dayNumber)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 border transition-all duration-150 active:scale-95 cursor-pointer shrink-0 ${
                      isSelected
                        ? 'bg-[var(--sidebar-active-bg)] border-[var(--sidebar-active-border)] text-[var(--text-primary)]'
                        : 'bg-[var(--glass-light)] border-[var(--glass-border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-hover)]'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Day {day.dayNumber}</span>
                    <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {doneCount}/{day.activities.length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Day Timeline */}
          {!activeDay || activeDay.activities.length === 0 ? (
            <div className="border-t border-[var(--glass-border-subtle)] pt-4 space-y-2.5 text-xs text-[var(--text-secondary)]">
              <p>No activities scheduled for this day yet. Add stops in the builder or from Explore.</p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={`/plan?trip=${encodeURIComponent(selectedTrip.id)}`}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Itinerary Builder</span>
                </Link>
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors"
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Browse Nearby Attractions</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
                <span className="truncate font-medium text-[var(--text-secondary)]">
                  {activeDay.title}
                </span>
                <span className="shrink-0 font-mono-tabular">
                  {activeDay.destinationName}
                </span>
              </div>

              <ol className="divide-y divide-[var(--glass-border-subtle)] border-t border-[var(--glass-border-subtle)]">
                {activeDay.activities.slice(0, 4).map((act) => {
                  const runtimeStatus = journeySession?.activityStates?.[act.id]?.status;
                  const isDone = act.completed || runtimeStatus === 'completed';
                  const isNext = nextUpcomingActivity?.act.id === act.id;

                  return (
                    <li
                      key={act.id}
                      className={`py-2.5 px-2.5 -mx-1 rounded-[var(--radius-sm)] flex items-center justify-between gap-3 transition-colors ${
                        isNext
                          ? 'bg-[var(--sidebar-active-bg)]'
                          : 'hover:bg-[var(--glass-light)]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="mt-0.5 shrink-0" aria-hidden="true">
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-300" />
                          ) : isNext ? (
                            <Clock className="w-4 h-4 text-[var(--accent-text)]" />
                          ) : (
                            <Circle className="w-4 h-4 text-[var(--text-muted)]" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                            <span className="text-[var(--accent-text)] font-semibold">
                              {act.arrivalTime} – {act.departureTime}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{act.durationMinutes} min</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {isDone ? 'Completed' : isNext ? 'Next up' : act.category}
                            </span>
                          </div>
                          <p
                            className={`text-xs sm:text-sm font-semibold truncate mt-0.5 ${
                              isDone
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {act.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1 truncate max-w-full">
                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{act.location}</span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openPlaceInfo(placeFromItineraryActivity(act))}
                        aria-label={`Inspect ${act.title}`}
                        className="min-h-[34px] px-2.5 rounded-[var(--radius-sm)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:bg-[var(--glass-hover)] transition-colors shrink-0 cursor-pointer"
                      >
                        Info
                      </button>
                    </li>
                  );
                })}
              </ol>

              {activeDay.activities.length > 4 && (
                <Link
                  to={`/plan?trip=${encodeURIComponent(selectedTrip.id)}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline px-1 pt-0.5"
                >
                  <span>View all {activeDay.activities.length} activities in Day {activeDay.dayNumber}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </div>

        <p className="text-[11px] text-[var(--text-muted)] pt-3 border-t border-[var(--glass-border-subtle)]">
          Synced live with the Drag-and-Drop Itinerary Builder and Active Journey Mode
        </p>
      </GlassPanel>
    </motion.div>
  );
}

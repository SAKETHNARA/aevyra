import {useMemo} from 'react';
import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Play,
  Plus,
  Shuffle,
  Users,
  Vote,
  Wallet,
} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {StackedMemberAvatars} from '../collaboration/TripMembersSection';
import {useTheme} from '../../store/themeStore';
import type {
  JourneySession,
  TripCollaborationWorkspace,
  TripItinerary,
} from '../../types';
import {
  computeTripCountdown,
  formatShortDateRange,
  resolveTripScenicMedia,
} from './dashboardUtils';

export interface UpcomingTripSpotlightProps {
  trips: TripItinerary[];
  selectedTrip: TripItinerary | null;
  onSelectTrip: (tripId: string) => void;
  completedStops: number;
  totalStops: number;
  progressPct: number;
  estimatedBudgetInr: number;
  collabWorkspace: TripCollaborationWorkspace | null;
  journeySession: JourneySession | null;
  onLaunchJourney: () => void;
}

export function UpcomingTripSpotlight({
  trips,
  selectedTrip,
  onSelectTrip,
  completedStops,
  totalStops,
  progressPct,
  estimatedBudgetInr,
  collabWorkspace,
  journeySession,
  onLaunchJourney,
}: UpcomingTripSpotlightProps) {
  const {prefs} = useTheme();

  const media = useMemo(() => resolveTripScenicMedia(selectedTrip), [selectedTrip]);
  const countdown = useMemo(
    () => (selectedTrip ? computeTripCountdown(selectedTrip) : null),
    [selectedTrip],
  );

  const openPollsCount = useMemo(
    () => collabWorkspace?.polls.filter((p) => p.status === 'open').length ?? 0,
    [collabWorkspace],
  );

  if (!selectedTrip) {
    return (
      <section
        aria-label="Upcoming Trip Spotlight"
        className="lg:col-span-7 relative rounded-[var(--radius-glass)] overflow-hidden aevyra-glass-medium aevyra-card-glow p-6 sm:p-8 flex flex-col justify-between gap-6 min-h-[340px]"
      >
        <div className="space-y-2 max-w-md">
          <p className="text-xs font-medium text-[var(--accent-text)]">Upcoming Trip Spotlight</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            Your next Indian route awaits
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            No upcoming trips are saved yet. Create a custom day-by-day itinerary or let Surprise Me
            match destinations to your days, mood, and INR budget.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/plan"
            className="aevyra-gold-btn min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Plan a Trip</span>
          </Link>
          <Link
            to="/surprise"
            className="min-h-[42px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Surprise Me</span>
          </Link>
        </div>
      </section>
    );
  }

  const isResumeJourney =
    journeySession?.state === 'active' || journeySession?.state === 'paused';

  return (
    <motion.section
      initial={prefs.reducedMotion ? false : {opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1]}}
      aria-label={`Upcoming Trip Spotlight: ${selectedTrip.title}`}
      className="lg:col-span-7 group relative rounded-[var(--radius-glass)] overflow-hidden border border-[var(--glass-border-strong)] shadow-[var(--shadow-glass-lg)] min-h-[380px] flex flex-col justify-between text-white"
    >
      {/* Full-bleed scenic destination photography */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <DestinationMedia
          imageUrl={media.imageUrl}
          illustrationVariant={media.illustrationVariant}
          alt={`${selectedTrip.title} scenic destination`}
          className="transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />
      </div>

      {/* Measured top & bottom gradient scrims for crisp contrast across palettes */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(4, 14, 22, 0.64) 0%, rgba(4, 14, 22, 0.16) 44%, rgba(4, 14, 22, 0.84) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Top Overlay: Section Kicker + Interactive Trip Switcher */}
      <div className="relative z-10 p-4 sm:p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/85">
            <span className="font-semibold text-[var(--primary-light)]">
              Upcoming Trip Spotlight
            </span>
            {countdown && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-white">
                  <Clock className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                  <span>{countdown.label}</span>
                </span>
              </>
            )}
          </div>
          <p className="text-[11px] text-white/75 truncate">
            {countdown?.detail ?? 'Synced with local itinerary workspace'}
          </p>
        </div>

        {trips.length > 1 && (
          <div
            role="tablist"
            aria-label="Select spotlight trip"
            className="flex items-center gap-1 p-1 rounded-[var(--radius-md)] bg-slate-950/42 backdrop-blur-md border border-white/20 max-w-full overflow-x-auto aevyra-no-scrollbar"
          >
            {(trips.slice(0, 4).some((tr) => tr.id === selectedTrip.id)
              ? trips.slice(0, 4)
              : [selectedTrip, ...trips.filter((tr) => tr.id !== selectedTrip.id).slice(0, 3)]
            ).map((tr) => {
              const active = tr.id === selectedTrip.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTrip(tr.id)}
                  className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold whitespace-nowrap transition-all duration-150 active:scale-95 cursor-pointer ${
                    active
                      ? 'aevyra-gold-btn'
                      : 'text-white/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {tr.title.split(' ').slice(0, 2).join(' ')}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Floating Frosted Glass Information Overlay */}
      <div className="relative z-10 m-3 sm:m-4 rounded-[var(--radius-glass)] bg-slate-950/44 backdrop-blur-xl backdrop-saturate-[1.45] border border-white/20 p-4 sm:p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-2xl sm:text-[2rem] font-semibold text-white leading-tight truncate">
              {selectedTrip.title}
            </h2>
            <p className="text-xs text-white/80 inline-flex items-center gap-1.5 truncate max-w-full">
              <MapPin className="w-3.5 h-3.5 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
              <span className="truncate">{selectedTrip.routeLabel}</span>
            </p>
          </div>

          {collabWorkspace && (
            <div className="flex items-center gap-2 shrink-0">
              <StackedMemberAvatars members={collabWorkspace.members} size="sm" />
              <Link
                to={`/trips/${encodeURIComponent(selectedTrip.id)}/collaborate`}
                className="text-[11px] font-medium text-white/80 hover:text-[var(--primary-light)] transition-colors whitespace-nowrap"
              >
                {collabWorkspace.members.length} crew
                {import.meta.env.VITE_ADVANCED_COLLABORATION === 'true' && openPollsCount > 0 ? ` · ${openPollsCount} open ${openPollsCount === 1 ? 'poll' : 'polls'}` : ''}
              </Link>
            </div>
          )}
        </div>

        {/* Clean Unboxed Trip Facts Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/14 text-xs">
          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] text-white/65 inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Dates</span>
            </span>
            <p className="font-mono-tabular font-semibold text-white truncate">
              {formatShortDateRange(selectedTrip.startDate, selectedTrip.endDate)}
            </p>
          </div>

          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] text-white/65 inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Duration</span>
            </span>
            <p className="font-mono-tabular font-semibold text-white">
              {selectedTrip.days.length} {selectedTrip.days.length === 1 ? 'Day' : 'Days'} · {totalStops} stops
            </p>
          </div>

          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] text-white/65 inline-flex items-center gap-1">
              <Users className="w-3 h-3 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Travellers</span>
            </span>
            <p className="font-mono-tabular font-semibold text-white">
              {selectedTrip.travellers} {selectedTrip.travellers === 1 ? 'Explorer' : 'Explorers'}
            </p>
          </div>

          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] text-white/65 inline-flex items-center gap-1">
              <Wallet className="w-3 h-3 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Est. Cost</span>
            </span>
            <p className="font-mono-tabular font-semibold text-[var(--primary-light)]">
              ₹{estimatedBudgetInr.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {/* Itinerary Completion Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-white/80">
            <span>Itinerary readiness</span>
            <span className="font-mono-tabular font-semibold text-white">
              {completedStops} / {totalStops} completed ({progressPct}%)
            </span>
          </div>
          <div
            className="h-1.5 rounded-full bg-white/15 overflow-hidden"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Itinerary completion ${progressPct}%`}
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
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/plan?trip=${encodeURIComponent(selectedTrip.id)}`}
              className="min-h-[40px] px-4 py-2 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-all duration-150 active:scale-95 whitespace-nowrap"
            >
              <span>Continue Planning</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={onLaunchJourney}
              className="aevyra-gold-btn min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isResumeJourney ? 'Resume Journey' : 'Start Journey'}</span>
            </button>
          </div>

          <Link
            to={`/trips/${encodeURIComponent(selectedTrip.id)}/collaborate`}
            className="min-h-[38px] px-3 py-1.5 rounded-full hover:bg-white/10 text-xs font-medium text-white/85 hover:text-[var(--primary-light)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Vote className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Collaborate</span>
          </Link>
        </div>
      </div>
    </motion.section>
  );
}

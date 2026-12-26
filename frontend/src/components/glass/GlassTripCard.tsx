import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {ArrowRight, Calendar, Compass, Info, Play, Vote, Wallet} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {StackedMemberAvatars} from '../collaboration/TripMembersSection';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {usePlaceInfo} from '../../store/placeInfoStore';
import {useCollaboration} from '../../store/collaborationStore';
import {useMotionTier, usePerspectiveTilt} from '../../motion';
import {placeFromCuratedDestination} from '../../services/maps/placeDetailsService';
import type {JourneyState, PlaceInfoSubject, TripSummary} from '../../types';

export function GlassTripCard({
  trip,
  stopCount,
  daysCount,
  completedStopCount,
  travellersCount,
  journeyState,
  onSelectTrip,
  onStartJourney,
}: {
  trip: TripSummary;
  stopCount?: number;
  daysCount?: number;
  completedStopCount?: number;
  travellersCount?: number;
  journeyState?: JourneyState;
  onSelectTrip?: (tripId: string) => void;
  onStartJourney?: (tripId: string) => void;
}) {
  const {openPlaceInfo} = usePlaceInfo();
  const {getWorkspace} = useCollaboration();
  const {isReduced, transition} = useMotionTier();
  const {ref, tiltEnabled, tiltHandlers} = usePerspectiveTilt<HTMLElement>({
    maxDeg: 5.5,
    liftPx: 5,
  });
  const collabWs = getWorkspace(trip.id);
  const openPollsCount = collabWs.polls.filter((p) => p.status === 'open').length;

  const totalStops = typeof stopCount === 'number' ? stopCount : 0;
  const doneStops = typeof completedStopCount === 'number' ? completedStopCount : 0;
  const progressPct =
    totalStops > 0 ? Math.min(100, Math.round((doneStops / totalStops) * 100)) : 0;

  const journeyButtonLabel =
    journeyState === 'active'
      ? 'Resume Journey'
      : journeyState === 'paused'
        ? 'Resume Paused'
        : journeyState === 'completed'
          ? 'Journey Summary'
          : 'Start Journey';

  const statusTone =
    journeyState === 'active'
      ? 'bg-emerald-500/25 border-emerald-300/50 text-emerald-100'
      : journeyState === 'paused'
        ? 'bg-amber-500/25 border-amber-300/50 text-amber-100'
        : trip.status === 'completed' || journeyState === 'completed'
          ? 'bg-sky-500/25 border-sky-300/50 text-sky-100'
          : 'bg-slate-950/48 border-white/25 text-white/90';

  const handleOpenDestinationInfo = () => {
    const hay = `${trip.title} ${trip.routeLabel}`.toLowerCase();
    const matchedDest = SAMPLE_DESTINATIONS.find((d) => hay.includes(d.name.toLowerCase()));
    if (matchedDest) {
      openPlaceInfo(placeFromCuratedDestination(matchedDest));
      return;
    }
    const fallbackSubject: PlaceInfoSubject = {
      id: `trip:${trip.id}`,
      origin: 'curated_demo',
      originLabel: 'Trip Destination Guide (Demo)',
      name: trip.title,
      category: 'India Trip Route',
      formattedAddress: trip.routeLabel,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        trip.title + ', India',
      )}`,
      shortDescription: `${trip.routeLabel} · ${trip.dateRange}`,
      editorialSummary: `${trip.title} along ${trip.routeLabel}. Demonstration trip summary.`,
      photos: trip.imageUrl
        ? [{uri: trip.imageUrl, attribution: 'Aevyra Editorial Media', sourceLabel: 'Editorial'}]
        : [],
      freshnessTimestamp: new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      detailsHydrated: true,
    };
    openPlaceInfo(fallbackSubject);
  };

  return (
    <article
      ref={ref}
      {...tiltHandlers}
      aria-label={`${trip.title}, ${journeyButtonLabel.toLowerCase()}`}
      className={`group relative rounded-[var(--radius-glass)] overflow-hidden bg-[var(--surface)] border border-[var(--glass-border)] hover:border-[var(--glass-border-strong)] focus-within:border-[var(--border-focus)] aevyra-card-glow min-h-[295px] sm:min-h-[320px] flex flex-col justify-between ${
        tiltEnabled
          ? 'aevyra-tilt-card'
          : isReduced
            ? ''
            : 'transition-all duration-300 hover:-translate-y-1 active:scale-[0.985] sm:active:scale-100'
      }`}
    >
      {/* Full-bleed destination photograph */}
      <div className="absolute inset-0">
        <DestinationMedia
          imageUrl={trip.imageUrl}
          illustrationVariant={trip.illustrationVariant}
          alt={trip.title}
          className={
            isReduced
              ? ''
              : 'transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.055]'
          }
        />
      </div>

      {/* Measured contrast scrim & specular highlight */}
      {tiltEnabled && (
        <div
          className="absolute inset-0 aevyra-tilt-glare pointer-events-none z-[2]"
          aria-hidden="true"
        />
      )}
      <div
        className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-slate-950/72 via-slate-950/28 to-transparent pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/28 to-transparent pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Top row: status badge + date range */}
      <div className="relative z-10 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md border text-[11px] font-semibold capitalize tracking-wide ${statusTone}`}
        >
          <Compass className="w-3 h-3" aria-hidden="true" />
          <span>
            {journeyState === 'active'
              ? 'Active Journey'
              : journeyState === 'paused'
                ? 'Paused Journey'
                : `${trip.status} Trip`}
          </span>
          {typeof daysCount === 'number' && daysCount > 0 && (
            <span className="font-mono-tabular opacity-90">· {daysCount}d</span>
          )}
        </span>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/48 backdrop-blur-md border border-white/18 text-white/95 font-mono-tabular text-[11px]">
          <Calendar className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
          <span>{trip.dateRange}</span>
        </span>
      </div>

      {/* Crystal-frosted glass details tray */}
      <div className="relative z-10 m-3 rounded-[var(--radius-md)] bg-slate-950/50 backdrop-blur-xl backdrop-saturate-[1.35] border border-white/20 shadow-[0_12px_30px_-10px_rgba(2,10,18,0.72),inset_0_1px_0_rgba(255,255,255,0.20)] p-4 space-y-3 transition-colors duration-200 group-hover:border-[var(--glass-gold-border)]">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-display text-2xl font-semibold text-white leading-tight truncate">
              {trip.title}
            </h2>
            <p className="text-xs text-white/85 truncate">{trip.routeLabel}</p>
          </div>
          <span className="inline-flex items-center gap-1 font-semibold font-mono-tabular text-sm text-white shrink-0">
            <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />₹
            {trip.budgetInr.toLocaleString('en-IN')}
          </span>
        </div>

        {/* Live Itinerary Progress Indicator */}
        {totalStops > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-white/80 font-mono-tabular">
              <span>
                {doneStops > 0
                  ? `${doneStops}/${totalStops} stops completed`
                  : `${totalStops} planned ${totalStops === 1 ? 'stop' : 'stops'}`}
              </span>
              {doneStops > 0 && (
                <span className="text-[var(--accent-text)] font-semibold">{progressPct}%</span>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
              <motion.div
                initial={false}
                animate={{width: `${doneStops > 0 ? Math.max(6, progressPct) : 100}%`}}
                transition={transition('chart')}
                className={`h-full rounded-full ${
                  doneStops > 0
                    ? 'bg-[var(--accent-gradient)]'
                    : 'bg-white/25'
                }`}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/85 pt-2 border-t border-white/14">
          <div className="inline-flex items-center gap-2 min-w-0">
            <StackedMemberAvatars members={collabWs.members} size="sm" maxVisible={3} />
            <span className="truncate">
              {travellersCount ?? collabWs.members.length}{' '}
              {(travellersCount ?? collabWs.members.length) === 1 ? 'traveller' : 'travellers'}
              {openPollsCount > 0
                ? ` · ${openPollsCount} open ${openPollsCount === 1 ? 'poll' : 'polls'}`
                : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to={`/trips/${encodeURIComponent(trip.id)}/collaborate`}
              onClick={() => onSelectTrip?.(trip.id)}
              className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] rounded-md"
            >
              <Vote className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Group</span>
            </Link>
            <Link
              to={`/expenses?trip=${encodeURIComponent(trip.id)}`}
              className="min-h-[44px] inline-flex items-center text-xs font-medium text-white/80 hover:text-[var(--accent-text)] transition-colors underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] rounded-md"
            >
              Expenses
            </Link>
            <button
              type="button"
              onClick={handleOpenDestinationInfo}
              className="min-h-[44px] inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-[var(--accent-text)] transition-colors underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] rounded-md cursor-pointer"
            >
              <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Guide</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Link
            to={`/plan?trip=${encodeURIComponent(trip.id)}`}
            onClick={() => onSelectTrip?.(trip.id)}
            className="min-h-[44px] px-4 py-1.5 rounded-full bg-slate-950/50 backdrop-blur-md border border-white/25 hover:border-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] inline-flex items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Open Itinerary</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => {
              onSelectTrip?.(trip.id);
              onStartJourney?.(trip.id);
            }}
            className="aevyra-gold-btn min-h-[44px] px-4 py-1.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{journeyButtonLabel}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

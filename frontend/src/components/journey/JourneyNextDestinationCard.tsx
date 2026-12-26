import {useState} from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  SkipForward,
  Timer,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {DestinationMedia} from '../ui/DestinationMedia';
import {GlassPanel} from '../glass';
import {
  buildGoogleMapsNavigationUrl,
  type VerifiedLegResult,
} from '../../services/journey/journeyEngine';
import type {
  ItineraryActivity,
  JourneyActivityRuntime,
  JourneyLocationReading,
  JourneyProximityAssessment,
} from '../../types';

interface JourneyNextDestinationCardProps {
  activity: ItineraryActivity;
  runtime: JourneyActivityRuntime;
  roleLabel: 'Current Stop' | 'Next Destination';
  dayNumber: number;
  effectiveLocation: JourneyLocationReading | null;
  proximity: JourneyProximityAssessment;
  verifiedLiveLeg: VerifiedLegResult | null;
  verifyingLeg: boolean;
  verifyLegMessage: string | null;
  canVerifyRoadRoute: boolean;
  onVerifyRoadRoute: () => void;
  onMarkArrived: () => void;
  onMarkCompleted: () => void;
  onSkip: () => void;
  onDelay: (minutes: number) => void;
  onReplace: () => void;
  onViewPlaceDetails: () => void;
  disabledActions?: boolean;
}

const DELAY_PRESETS = [15, 30, 60];

export function JourneyNextDestinationCard({
  activity,
  runtime,
  roleLabel,
  dayNumber,
  effectiveLocation,
  proximity,
  verifiedLiveLeg,
  verifyingLeg,
  verifyLegMessage,
  canVerifyRoadRoute,
  onVerifyRoadRoute,
  onMarkArrived,
  onMarkCompleted,
  onSkip,
  onDelay,
  onReplace,
  onViewPlaceDetails,
  disabledActions = false,
}: JourneyNextDestinationCardProps) {
  const [showDelayPicker, setShowDelayPicker] = useState(false);
  const [customDelayMin, setCustomDelayMin] = useState(20);

  const matchedDest = SAMPLE_DESTINATIONS.find((d) =>
    `${activity.title} ${activity.location}`.toLowerCase().includes(d.name.toLowerCase()),
  );

  const navUrl = buildGoogleMapsNavigationUrl(
    {
      lat: activity.coordinates.lat,
      lng: activity.coordinates.lng,
      title: activity.title,
      location: activity.location,
    },
    effectiveLocation ? {lat: effectiveLocation.lat, lng: effectiveLocation.lng} : null,
  );

  const openingStatusLabel =
    activity.openNow === true
      ? 'Open now (provider data)'
      : activity.openNow === false
        ? 'Currently closed (provider data)'
        : activity.openingHours && activity.openingHours.length > 0
          ? 'Hours published (check schedule)'
          : 'Opening status not verified';

  const hasStoredVerifiedRoute =
    activity.travelDataSource === 'verified_route' &&
    typeof activity.travelFromPrevKm === 'number' &&
    typeof activity.travelFromPrevMinutes === 'number';

  const isArrived = runtime.status === 'arrived';
  const isCompleted = runtime.status === 'completed';

  return (
    <GlassPanel variant="surface" goldBorder density="compact" className="p-0 overflow-hidden">
      {/* Cinematic Header Media with High-Contrast Scrim for Outdoor Legibility */}
      <div className="relative h-52 sm:h-60 w-full overflow-hidden">
        <DestinationMedia
          imageUrl={matchedDest?.imageUrl}
          illustrationVariant={matchedDest?.illustrationVariant}
          alt={activity.title}
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-slate-950/75 via-slate-950/28 to-transparent"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/42 to-transparent"
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 top-0 p-4 flex items-center justify-between gap-2 text-xs text-white">
          <span className="px-3 py-1 rounded-full bg-slate-950/55 backdrop-blur-md border border-white/20 font-semibold tracking-wider uppercase text-[11px] text-[var(--primary-light)]">
            {roleLabel} · Day {dayNumber}
          </span>
          <span
            className={`px-3 py-1 rounded-full backdrop-blur-md border font-mono-tabular text-[11px] font-semibold ${
              isArrived
                ? 'bg-emerald-500/25 border-emerald-300/50 text-emerald-100'
                : isCompleted
                  ? 'bg-sky-500/25 border-sky-300/50 text-sky-100'
                  : 'bg-slate-950/50 border-white/20 text-white/95'
            }`}
          >
            {isArrived ? 'Arrived' : isCompleted ? 'Completed' : 'Planned Stop'}
          </span>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 space-y-1">
          <p className="text-xs text-white/85 flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[var(--primary-light)]">{activity.category}</span>
            <span aria-hidden="true">·</span>
            <span>{openingStatusLabel}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white leading-tight text-balance drop-shadow">
            {activity.title}
          </h2>
          <p className="text-xs sm:text-sm text-white/88 flex items-center gap-1.5 truncate">
            <MapPin
              className="w-3.5 h-3.5 text-[var(--primary-light)] shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">{activity.location}</span>
          </p>
        </div>
      </div>

      {/* Structured Planned vs Live Metrics */}
      <div className="p-4 sm:p-6 space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl aevyra-glass-inner p-3.5">
            <span className="text-[11px] text-[var(--text-muted)] block">Planned Arrival</span>
            <span className="font-mono-tabular text-sm font-semibold text-[var(--text-primary)] mt-0.5 block">
              {activity.arrivalTime}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
              Depart {activity.departureTime}
            </span>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-3.5">
            <span className="text-[11px] text-[var(--text-muted)] block">Planned Duration</span>
            <span className="font-mono-tabular text-sm font-semibold text-[var(--text-primary)] mt-0.5 block">
              {activity.durationMinutes} min
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-mono-tabular">
              Est. ₹{(activity.estimatedExpenseInr || 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-3.5">
            <span className="text-[11px] text-[var(--text-muted)] block">Verified Road Travel</span>
            {verifiedLiveLeg ? (
              <>
                <span className="font-mono-tabular text-sm font-semibold text-[var(--accent-text)] mt-0.5 block">
                  {verifiedLiveLeg.distanceKm} km · {verifiedLiveLeg.durationMinutes}m
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">From current location</span>
              </>
            ) : hasStoredVerifiedRoute ? (
              <>
                <span className="font-mono-tabular text-sm font-semibold text-[var(--accent-text)] mt-0.5 block">
                  {activity.travelFromPrevKm} km · {activity.travelFromPrevMinutes}m
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">From previous stop</span>
              </>
            ) : (
              <>
                <span className="text-xs font-medium text-[var(--text-secondary)] mt-0.5 block">
                  Not verified
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Open map to verify</span>
              </>
            )}
          </div>

          <div className="rounded-2xl aevyra-glass-inner p-3.5">
            <span className="text-[11px] text-[var(--text-muted)] block">Live Arrival Status</span>
            <span className="text-xs font-semibold text-[var(--text-primary)] mt-0.5 block">
              {isArrived
                ? `Arrived ${
                    runtime.arrivedAt
                      ? new Date(runtime.arrivedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''
                  }`
                : proximity.status === 'within_range'
                  ? `Near stop (~${proximity.straightLineMeters}m)`
                  : runtime.delayMinutes
                    ? `Delayed +${runtime.delayMinutes}m`
                    : 'Awaiting arrival'}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] truncate block">
              {proximity.status === 'within_range'
                ? 'Straight-line proximity'
                : effectiveLocation
                  ? effectiveLocation.source === 'gps'
                    ? 'Foreground GPS active'
                    : 'Manual location set'
                  : 'Manual confirmation'}
            </span>
          </div>
        </div>

        {/* Proximity or Route Verification Feedback */}
        {(proximity.status === 'within_range' || verifyLegMessage) && (
          <div className="rounded-2xl aevyra-glass-gold px-4 py-3 text-xs text-[var(--text-primary)] space-y-1">
            {proximity.status === 'within_range' && !isArrived && (
              <p className="font-medium">{proximity.message}</p>
            )}
            {verifyLegMessage && <p className="text-[var(--text-secondary)]">{verifyLegMessage}</p>}
          </div>
        )}

        {/* Primary Thumb-Zone Navigation & Arrival Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <a
            href={navUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="aevyra-gold-btn min-h-[48px] px-4 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Navigation className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Start Navigation</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" aria-hidden="true" />
          </a>

          {!isArrived ? (
            <button
              type="button"
              disabled={disabledActions}
              onClick={onMarkArrived}
              className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors"
            >
              <MapPin className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>Mark as Arrived</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabledActions}
              onClick={onMarkCompleted}
              className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-gold text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2
                className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span>Mark as Completed</span>
            </button>
          )}

          {!isArrived ? (
            <button
              type="button"
              disabled={disabledActions}
              onClick={onMarkCompleted}
              className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors"
            >
              <CheckCircle2
                className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                aria-hidden="true"
              />
              <span>Mark as Completed</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onViewPlaceDetails}
              className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>View Place Details</span>
            </button>
          )}
        </div>

        {/* Secondary Controls: Delay, Skip, Replace, Place Details, Verify Road Route */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--glass-border-subtle)] text-xs">
          <button
            type="button"
            disabled={disabledActions}
            onClick={() => setShowDelayPicker((v) => !v)}
            aria-expanded={showDelayPicker}
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <Timer className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Delay Activity</span>
          </button>

          <button
            type="button"
            disabled={disabledActions}
            onClick={onSkip}
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Skip Attraction</span>
          </button>

          <button
            type="button"
            disabled={disabledActions}
            onClick={onReplace}
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Replace Attraction</span>
          </button>

          {!isArrived && (
            <button
              type="button"
              onClick={onViewPlaceDetails}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>View Place Details</span>
            </button>
          )}

          {canVerifyRoadRoute && effectiveLocation && (
            <button
              type="button"
              disabled={verifyingLeg}
              onClick={onVerifyRoadRoute}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--accent-text)] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {verifyingLeg ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Route className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{verifyingLeg ? 'Verifying...' : 'Verify Road Distance'}</span>
            </button>
          )}
        </div>

        {/* Inline Delay Picker */}
        {showDelayPicker && (
          <div className="rounded-2xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Log delay &amp; preview schedule impact</span>
              </span>
              <button
                type="button"
                onClick={() => setShowDelayPicker(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {DELAY_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setShowDelayPicker(false);
                    onDelay(mins);
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-gold-btn font-mono-tabular font-semibold cursor-pointer"
                >
                  +{mins} min
                </button>
              ))}
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={240}
                  step={5}
                  value={customDelayMin}
                  onChange={(e) =>
                    setCustomDelayMin(Math.max(5, Math.min(240, Number(e.target.value) || 15)))
                  }
                  aria-label="Custom delay minutes"
                  className="w-20 min-h-[40px] px-2.5 rounded-full bg-[var(--glass-light)] border border-[var(--glass-border)] text-xs font-mono-tabular text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowDelayPicker(false);
                    onDelay(customDelayMin);
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] text-[var(--text-primary)] font-semibold cursor-pointer"
                >
                  Apply Delay
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </GlassPanel>
  );
}

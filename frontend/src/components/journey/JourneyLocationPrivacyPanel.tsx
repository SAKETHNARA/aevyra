import {useState} from 'react';
import {
  AlertTriangle,
  Crosshair,
  MapPin,
  ShieldCheck,
  Smartphone,
  StopCircle,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {GLASS_INPUT_CLASS, GlassBadge, GlassPanel} from '../glass';
import type {GpsPermissionStatus} from '../../store/journeyStore';
import {androidJourneyBridge} from '../../services/journey/journeyEngine';
import type {
  ItineraryActivity,
  JourneyLocationMode,
  JourneyLocationReading,
  JourneyProximityAssessment,
  TripItinerary,
} from '../../types';

interface JourneyLocationPrivacyPanelProps {
  trip: TripItinerary;
  locationMode: JourneyLocationMode;
  effectiveLocation: JourneyLocationReading | null;
  gpsStatus: GpsPermissionStatus;
  gpsErrorMessage: string | null;
  proximity: JourneyProximityAssessment;
  focusStop: ItineraryActivity | null;
  isJourneyActive: boolean;
  onEnableGps: () => void;
  onStopTracking: () => void;
  onSelectManualLocation: (reading: JourneyLocationReading) => void;
  onManualArrivalConfirm: () => void;
}

export function JourneyLocationPrivacyPanel({
  trip,
  locationMode,
  effectiveLocation,
  gpsStatus,
  gpsErrorMessage,
  proximity,
  focusStop,
  isJourneyActive,
  onEnableGps,
  onStopTracking,
  onSelectManualLocation,
  onManualArrivalConfirm,
}: JourneyLocationPrivacyPanelProps) {
  const [selectedPresetKey, setSelectedPresetKey] = useState('');

  const manualOptions = [
    ...trip.days.flatMap((d) =>
      d.activities.map((a) => ({
        key: `stop:${a.id}`,
        label: `Day ${d.dayNumber} · ${a.title}`,
        lat: a.coordinates.lat,
        lng: a.coordinates.lng,
      })),
    ),
    ...SAMPLE_DESTINATIONS.slice(0, 6).map((dest) => ({
      key: `city:${dest.id}`,
      label: `${dest.name}, ${dest.state}`,
      lat: dest.coordinates.lat,
      lng: dest.coordinates.lng,
    })),
  ];

  const handleApplyManual = (key: string) => {
    setSelectedPresetKey(key);
    const match = manualOptions.find((o) => o.key === key);
    if (!match) return;
    onSelectManualLocation({
      lat: match.lat,
      lng: match.lng,
      label: match.label,
      source: 'manual',
      updatedAt: new Date().toISOString(),
    });
  };

  const isTrackingGps =
    locationMode === 'gps' && (gpsStatus === 'granted' || gpsStatus === 'requesting');

  const locationStatusLabel =
    locationMode === 'manual'
      ? 'Manual Location'
      : gpsStatus === 'granted'
        ? 'Foreground GPS On'
        : gpsStatus === 'requesting'
          ? 'Acquiring Location'
          : gpsStatus === 'denied'
            ? 'Permission Denied'
            : gpsStatus === 'unsupported'
              ? 'GPS Unavailable'
              : gpsStatus === 'error'
                ? 'Location Error'
                : 'Location Not Requested';

  return (
    <GlassPanel variant="surface" goldBorder className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-text)]">
            Location &amp; Arrival Tracking
          </p>
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Foreground GPS &amp; Privacy Controls
          </h3>
        </div>
        <GlassBadge
          variant={
            locationMode === 'gps' && gpsStatus === 'granted'
              ? 'success'
              : locationMode === 'manual'
                ? 'accent'
                : 'neutral'
          }
        >
          {locationStatusLabel}
        </GlassBadge>
      </div>

      {/* Explicit Consent Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!isTrackingGps ? (
          <button
            type="button"
            disabled={!isJourneyActive}
            onClick={onEnableGps}
            className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Enable Foreground GPS</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopTracking}
            className="min-h-[44px] px-4 py-2 rounded-full border border-red-400/55 bg-red-500/15 text-red-700 dark:text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <StopCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stop Location Tracking</span>
          </button>
        )}

        {locationMode === 'manual' && (
          <button
            type="button"
            onClick={onStopTracking}
            className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            Clear Manual Location
          </button>
        )}

        {focusStop && isJourneyActive && (
          <button
            type="button"
            onClick={onManualArrivalConfirm}
            className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Confirm Arrival Manually</span>
          </button>
        )}
      </div>

      {/* Manual Location Picker */}
      <label className="block space-y-1.5 text-xs">
        <span className="text-[var(--text-secondary)] font-medium block">
          Or select a manual reference location
        </span>
        <select
          value={selectedPresetKey}
          onChange={(e) => handleApplyManual(e.target.value)}
          className={`${GLASS_INPUT_CLASS} min-h-[44px] text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
        >
          <option value="">Choose a trip stop or Indian city...</option>
          {manualOptions.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      {/* Permission Denial / Error State */}
      {gpsErrorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2.5 text-xs text-[var(--text-primary)] flex items-start gap-2"
        >
          <AlertTriangle
            className="w-4 h-4 text-amber-500 dark:text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{gpsErrorMessage}</span>
        </div>
      )}

      {/* Current Live Reading & Proximity Assessment */}
      {effectiveLocation && (
        <div className="rounded-2xl aevyra-glass-inner p-3.5 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {effectiveLocation.source === 'gps' ? 'Live Foreground GPS' : effectiveLocation.label}
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {effectiveLocation.lat.toFixed(4)}°N, {effectiveLocation.lng.toFixed(4)}°E
              {typeof effectiveLocation.accuracyMeters === 'number'
                ? ` · ±${Math.round(effectiveLocation.accuracyMeters)}m`
                : ''}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">{proximity.message}</p>
        </div>
      )}

      {/* Privacy & Browser-vs-Android Capability Transparency */}
      <div className="pt-2.5 border-t border-[var(--glass-border-subtle)] space-y-2 text-[11px] text-[var(--text-muted)]">
        <p className="flex items-start gap-2">
          <ShieldCheck
            className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>
            Privacy-first: No continuous GPS history is stored, live location is never shared
            automatically, and tracking stops immediately when you pause, end, or turn it off.
          </span>
        </p>
        <p className="flex items-start gap-2">
          <Smartphone
            className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>
            {androidJourneyBridge.platformLabel}: Location updates work while this tab is open.
            Persistent background GPS &amp; geofencing require the future Android foreground
            service.
          </span>
        </p>
      </div>
    </GlassPanel>
  );
}

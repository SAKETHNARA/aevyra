import {browserMapKey, browserMapId} from '../../services/maps/browserConfig';
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Info,
  Loader2,
  Map as MapIcon,
  Route,
  X,
} from 'lucide-react';
import {InteractiveMap, type InteractiveMapRouteLeg} from '../maps/InteractiveMap';
import {useTheme} from '../../store/themeStore';
import {safeExternalHttpUrl} from '../../utils/safeUrl';
import {THEME_PALETTES} from '../../themes/palettes';
import type {RouteLeg} from '../../../../shared/tripPlannerContracts';
import type {PlacesLibMinimal} from '../../services/maps/nearbyAttractions';
import type {RoutesLibLike} from '../../services/maps/placeDetailsService';
import type {ItineraryActivity, ItineraryDay} from '../../types';

interface PlannerMapStop {
  id: string;
  dayNumber: number;
  stepNumber: number;
  activity: ItineraryActivity;
}

interface ItineraryPlannerMapProps {
  activeDay?: ItineraryDay;
  allDays: ItineraryDay[];
  selectedActivityId: string | null;
  onSelectActivity: (activityId: string, dayNumber: number) => void;
  onViewPlaceInfo: (activity: ItineraryActivity) => void;
  routeLegs?: RouteLeg[];
  onVerifyDayRoutes?: (routesLib: RoutesLibLike | null) => Promise<void> | void;
  onPlacesLibReady?: (placesLib: PlacesLibMinimal | null) => void;
  onRoutesLibReady?: (routesLib: RoutesLibLike | null) => void;
  verifyingRoutes?: boolean;
  verifyMessage?: string | null;
  heightClass?: string;
}

interface MapsPolyLineCtorLike {
  Polyline: new (options: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
    setOptions: (options: Record<string, unknown>) => void;
  };
}

interface CoreBoundsLike {
  LatLngBounds: new () => {
    extend: (pt: {lat: number; lng: number}) => void;
  };
}

function StopAdvancedPin({
  stop,
  isSelected,
  isInfoOpen,
  pinBg,
  pinSelectedBg,
  pinBorder,
  pinGlyph,
  onSelect,
  onViewPlaceInfo,
  onCloseInfo,
}: {
  stop: PlannerMapStop;
  isSelected: boolean;
  isInfoOpen: boolean;
  pinBg: string;
  pinSelectedBg: string;
  pinBorder: string;
  pinGlyph: string;
  onSelect: () => void;
  onViewPlaceInfo: () => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const act = stop.activity;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={act.coordinates}
        title={`Day ${stop.dayNumber} · Stop ${stop.stepNumber}: ${act.title}`}
        onClick={onSelect}
        zIndex={isSelected ? 40 : 10 + stop.stepNumber}
      >
        <Pin
          background={isSelected ? pinSelectedBg : pinBg}
          borderColor={pinBorder}
          glyphColor={pinGlyph}
          scale={isSelected ? 1.18 : 1}
        >
          <span className="text-[11px] font-bold font-mono-tabular">{stop.stepNumber}</span>
        </Pin>
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={280}>
          <div className="aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] rounded-2xl p-3.5 space-y-2 text-[var(--text-primary)] min-w-[225px]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[var(--accent-text)] font-mono-tabular">
                  Day {stop.dayNumber} · Stop {stop.stepNumber} · {act.category}
                </p>
                <h4 className="font-display text-base font-semibold leading-snug text-[var(--text-primary)]">
                  {act.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={onCloseInfo}
                aria-label="Close stop info"
                className="w-7 h-7 rounded-full hover:bg-[var(--glass-light)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[11px] text-[var(--text-secondary)]">
              {act.location} ·{' '}
              <span className="font-mono-tabular">
                {act.arrivalTime}–{act.departureTime}
              </span>
            </p>

            {act.travelDataSource === 'verified_route' &&
              typeof act.travelFromPrevKm === 'number' &&
              typeof act.travelFromPrevMinutes === 'number' && (
                <p className="text-[11px] font-mono-tabular text-[var(--accent-text)]">
                  Verified leg: {act.travelFromPrevKm} km · {act.travelFromPrevMinutes} min
                </p>
              )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={onViewPlaceInfo}
                className="aevyra-gold-btn min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Info className="w-3 h-3" aria-hidden="true" />
                <span>Place Info</span>
              </button>
              {safeExternalHttpUrl(act.googleMapsUrl) && (
                <a
                  href={safeExternalHttpUrl(act.googleMapsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[32px] px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Directions</span>
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function classifyPlannerLeg(
  fromStop: PlannerMapStop,
  toStop: PlannerMapStop,
  explicitLegs?: RouteLeg[],
): 'verified' | 'straight_line' | 'unverified' {
  const matched = explicitLegs?.find(
    (leg) => leg.fromStopId === fromStop.id && leg.toStopId === toStop.id,
  );
  if (matched) {
    if (matched.mode === 'road' && !matched.isEstimate) return 'verified';
    if (matched.mode === 'straight_line' || matched.source === 'haversine_estimate') return 'straight_line';
    return 'unverified';
  }
  if (toStop.dayNumber === fromStop.dayNumber && toStop.activity.travelDataSource === 'verified_route') {
    return 'verified';
  }
  return 'unverified';
}

function GoogleRouteViewportAndLine({
  stops,
  classifiedLegs,
  selectedStop,
  strokeColor,
  mutedStrokeColor,
  onRoutesReady,
  onPlacesReady,
  onApiUnavailable,
}: {
  stops: PlannerMapStop[];
  classifiedLegs: InteractiveMapRouteLeg[];
  selectedStop?: PlannerMapStop;
  strokeColor: string;
  mutedStrokeColor: string;
  onRoutesReady: (lib: RoutesLibLike | null) => void;
  onPlacesReady?: (lib: PlacesLibMinimal | null) => void;
  onApiUnavailable: () => void;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core') as unknown as CoreBoundsLike | null;
  const mapsLib = useMapsLibrary('maps') as unknown as MapsPolyLineCtorLike | null;
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibMinimal | null;
  const status = useApiLoadingStatus();
  const polylinesRef = useRef<
    Array<{
      setMap: (m: unknown) => void;
      setOptions: (o: Record<string, unknown>) => void;
    }>
  >([]);

  useEffect(() => {
    onRoutesReady(routesLib ?? null);
  }, [routesLib, onRoutesReady]);

  useEffect(() => {
    onPlacesReady?.(placesLib ?? null);
  }, [placesLib, onPlacesReady]);

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onApiUnavailable();
    }
  }, [status, onApiUnavailable]);

  useEffect(() => {
    if (!map || stops.length === 0) return;
    if (selectedStop) {
      map.panTo(selectedStop.activity.coordinates);
      const currZoom = map.getZoom?.();
      if (!currZoom || currZoom < 11) {
        map.setZoom?.(12);
      }
      return;
    }
    if (stops.length === 1) {
      map.panTo(stops[0].activity.coordinates);
      map.setZoom?.(12);
      return;
    }
    if (coreLib?.LatLngBounds) {
      const bounds = new coreLib.LatLngBounds();
      stops.forEach((s) => bounds.extend(s.activity.coordinates));
      map.fitBounds(bounds as never, 56);
    }
  }, [map, coreLib, stops, selectedStop]);

  useEffect(() => {
    polylinesRef.current.forEach((poly) => poly.setMap(null));
    polylinesRef.current = [];
    if (!map || !mapsLib?.Polyline || stops.length < 2) return;

    const byId = new Map(stops.map((s) => [s.id, s]));
    polylinesRef.current = classifiedLegs
      .map((leg) => {
        const from = byId.get(leg.fromId);
        const to = byId.get(leg.toId);
        if (!from || !to) return null;
        const isVerified = leg.kind === 'verified';
        const isStraight = leg.kind === 'straight_line';
        return new mapsLib.Polyline({
          map,
          path: [from.activity.coordinates, to.activity.coordinates],
          geodesic: true,
          strokeColor: isVerified || isStraight ? strokeColor : mutedStrokeColor,
          strokeOpacity: isVerified ? 0.9 : isStraight ? 0.65 : 0.45,
          strokeWeight: isVerified ? 3.5 : 2.5,
          icons: isVerified
            ? undefined
            : [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeOpacity: 1,
                    scale: isStraight ? 3 : 2,
                  },
                  offset: '0',
                  repeat: isStraight ? '14px' : '10px',
                },
              ],
        });
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    return () => {
      polylinesRef.current.forEach((poly) => poly.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, mapsLib, stops, classifiedLegs, strokeColor, mutedStrokeColor]);

  return null;
}

export function ItineraryPlannerMap({
  activeDay,
  allDays,
  selectedActivityId,
  onSelectActivity,
  onViewPlaceInfo,
  routeLegs,
  onVerifyDayRoutes,
  onPlacesLibReady,
  onRoutesLibReady,
  verifyingRoutes = false,
  verifyMessage,
  heightClass = 'h-[320px] lg:h-[420px]',
}: ItineraryPlannerMapProps) {
  const {prefs, resolvedDark} = useTheme();
  const scopeTabId = useId();
  const apiKey = browserMapKey;

  const [scope, setScope] = useState<'day' | 'trip'>('day');
  const [engine, setEngine] = useState<'google' | 'vector'>(apiKey ? 'google' : 'vector');
  const [googleFailed, setGoogleFailed] = useState(false);
  const [infoStopId, setInfoStopId] = useState<string | null>(null);
  const routesLibRef = useRef<RoutesLibLike | null>(null);

  const stops = useMemo<PlannerMapStop[]>(() => {
    if (scope === 'day') {
      if (!activeDay) return [];
      return activeDay.activities.map((activity, idx) => ({
        id: activity.id,
        dayNumber: activeDay.dayNumber,
        stepNumber: idx + 1,
        activity,
      }));
    }
    const flat: PlannerMapStop[] = [];
    let counter = 1;
    for (const day of allDays) {
      for (const activity of day.activities) {
        flat.push({
          id: activity.id,
          dayNumber: day.dayNumber,
          stepNumber: counter++,
          activity,
        });
      }
    }
    return flat;
  }, [scope, activeDay, allDays]);

  const selectedStop = useMemo(
    () => stops.find((s) => s.id === selectedActivityId),
    [stops, selectedActivityId],
  );

  const activePalette = THEME_PALETTES[prefs.palette] ?? THEME_PALETTES.sandstone;
  const activeVars = resolvedDark ? activePalette.dark : activePalette.light;
  const pinBg = activePalette.dark.primary;
  const pinSelectedBg = activePalette.dark.primaryLight;
  const pinBorder = resolvedDark ? activePalette.dark.bgCanvas : activePalette.light.bgCanvas;
  const pinGlyph = activePalette.dark.textOnGold;
  const mutedStrokeColor = activeVars['--text-muted'] || '#64748b';

  const classifiedLegs = useMemo<InteractiveMapRouteLeg[]>(() => {
    if (stops.length < 2) return [];
    return stops.slice(1).map((toStop, idx) => {
      const fromStop = stops[idx];
      return {
        fromId: fromStop.id,
        toId: toStop.id,
        kind: classifyPlannerLeg(fromStop, toStop, routeLegs),
      };
    });
  }, [stops, routeLegs]);

  const legCounts = useMemo(() => {
    return classifiedLegs.reduce(
      (acc, leg) => {
        acc[leg.kind] += 1;
        return acc;
      },
      {verified: 0, straight_line: 0, unverified: 0},
    );
  }, [classifiedLegs]);

  const useGoogle = Boolean(apiKey) && engine === 'google' && !googleFailed;

  const vectorMarkers = useMemo(
    () =>
      stops.map((s) => ({
        id: s.id,
        label: `D${s.dayNumber}·${s.activity.title}`,
        lat: s.activity.coordinates.lat,
        lng: s.activity.coordinates.lng,
        stepNumber: s.stepNumber,
        isSelected: s.id === selectedActivityId,
      })),
    [stops, selectedActivityId],
  );

  const totalTripStops = useMemo(
    () => allDays.reduce((s, d) => s + d.activities.length, 0),
    [allDays],
  );

  return (
    <div className="space-y-3">
      {/* Compact Floating-Style Map Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-full aevyra-glass-inner"
          role="group"
          aria-label="Map route scope"
        >
          {(['day', 'trip'] as const).map((nextScope) => {
            const active = scope === nextScope;
            return (
              <button
                key={nextScope}
                type="button"
                onClick={() => setScope(nextScope)}
                className={`relative min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'text-[var(--text-on-gold)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={prefs.reducedMotion ? undefined : `mapScope-${scopeTabId}`}
                    transition={{type: 'spring', stiffness: 420, damping: 34}}
                    className="absolute inset-0 rounded-full aevyra-gold-btn"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 whitespace-nowrap">
                  {nextScope === 'day'
                    ? activeDay
                      ? `Day ${activeDay.dayNumber} Stops`
                      : 'Day Stops'
                    : `Entire Trip (${totalTripStops})`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {useGoogle && onVerifyDayRoutes && (activeDay?.activities.length ?? 0) >= 2 && (
            <button
              type="button"
              onClick={() => void onVerifyDayRoutes(routesLibRef.current)}
              disabled={verifyingRoutes}
              className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              {verifyingRoutes ? (
                <Loader2 className="w-3 h-3 animate-spin text-[var(--accent-text)]" />
              ) : (
                <Route className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              )}
              <span>{verifyingRoutes ? 'Verifying...' : 'Verify Road Times'}</span>
            </button>
          )}

          {apiKey && !googleFailed && (
            <button
              type="button"
              onClick={() => setEngine((e) => (e === 'google' ? 'vector' : 'google'))}
              className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <MapIcon className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{engine === 'google' ? 'Schematic View' : 'Google Maps'}</span>
            </button>
          )}
        </div>
      </div>

      {verifyMessage && (
        <p className="text-[11px] text-[var(--text-secondary)] px-1">{verifyMessage}</p>
      )}

      {/* Map Canvas (Zero backdrop-blur applied over geographic surface) */}
      {useGoogle ? (
        <div
          className={`aevyra-gm-map-wrap relative w-full ${heightClass} rounded-2xl border border-[var(--glass-gold-border)] overflow-hidden`}
        >
          <APIProvider
            apiKey={apiKey}
            libraries={['marker', 'core', 'maps', 'routes', 'places']}
            language="en"
            region="IN"
          >
            <GoogleRouteViewportAndLine
              stops={stops}
              classifiedLegs={classifiedLegs}
              selectedStop={selectedStop}
              strokeColor={pinBg}
              mutedStrokeColor={mutedStrokeColor}
              onRoutesReady={(lib) => {
                routesLibRef.current = lib;
                onRoutesLibReady?.(lib);
              }}
              onPlacesReady={onPlacesLibReady}
              onApiUnavailable={() => setGoogleFailed(true)}
            />
            <GoogleMap
              mapId={browserMapId}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={stops[0]?.activity.coordinates ?? {lat: 22.5937, lng: 78.9629}}
              defaultZoom={stops.length > 0 ? 11 : 4.5}
              colorScheme={resolvedDark ? 'DARK' : 'LIGHT'}
              gestureHandling="cooperative"
              disableDefaultUI
              zoomControl
            >
              {stops.map((stop) => (
                <StopAdvancedPin
                  key={stop.id}
                  stop={stop}
                  isSelected={stop.id === selectedActivityId}
                  isInfoOpen={infoStopId === stop.id}
                  pinBg={pinBg}
                  pinSelectedBg={pinSelectedBg}
                  pinBorder={pinBorder}
                  pinGlyph={pinGlyph}
                  onSelect={() => {
                    setInfoStopId(stop.id);
                    onSelectActivity(stop.id, stop.dayNumber);
                  }}
                  onViewPlaceInfo={() => onViewPlaceInfo(stop.activity)}
                  onCloseInfo={() => setInfoStopId(null)}
                />
              ))}
            </GoogleMap>
          </APIProvider>

          <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl aevyra-glass-strong text-[11px] text-[var(--text-secondary)]">
            <span className="truncate">
              {stops.length === 0
                ? 'Add stops to visualize your route'
                : 'Sequential stop pins · Tap pin to inspect or open Place Info'}
            </span>
            <span className="font-mono-tabular text-[var(--accent-text)] shrink-0">
              {stops.length} {stops.length === 1 ? 'pin' : 'pins'}
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <InteractiveMap
            markers={vectorMarkers}
            selectedId={selectedActivityId}
            onSelectMarker={(id) => {
              const found = stops.find((s) => s.id === id);
              if (found) onSelectActivity(found.id, found.dayNumber);
            }}
            showRouteLine
            routeLegs={classifiedLegs}
            heightClass={heightClass}
          />
          {!apiKey && (
            <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 px-1">
              <Compass className="w-3 h-3 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>
                Zero-cost vector route preview · straight-line and unverified legs are not road ETAs.
              </span>
            </p>
          )}
        </div>
      )}

      {/* Explicit Route Leg Legend */}
      {classifiedLegs.length > 0 && (
        <div
          data-testid="planner-route-leg-legend"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl aevyra-glass-inner px-3 py-2 text-[11px] text-[var(--text-secondary)] font-mono-tabular"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 h-0.5 bg-[var(--primary)]" aria-hidden="true" />
            <span>Verified road ({legCounts.verified})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dashed border-[var(--primary)]" aria-hidden="true" />
            <span>Straight-line est. ({legCounts.straight_line})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dotted border-[var(--text-muted)]" aria-hidden="true" />
            <span>Unverified ({legCounts.unverified})</span>
          </span>
        </div>
      )}

      {/* Synchronized Selected Activity Quick Focus Strip */}
      <AnimatePresence>
        {selectedStop && (
          <motion.div
            key={selectedStop.id}
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 6}}
            animate={{opacity: 1, y: 0}}
            exit={prefs.reducedMotion ? undefined : {opacity: 0, y: 4}}
            transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
            className="rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] p-3 flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-mono-tabular text-[var(--accent-text)]">
                Day {selectedStop.dayNumber} · Stop {selectedStop.stepNumber} ·{' '}
                {selectedStop.activity.arrivalTime}–{selectedStop.activity.departureTime}
              </p>
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {selectedStop.activity.title}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onViewPlaceInfo(selectedStop.activity)}
                className="min-h-[32px] px-3 py-1 rounded-full aevyra-gold-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Info className="w-3 h-3" aria-hidden="true" />
                <span>Details</span>
              </button>
              {safeExternalHttpUrl(selectedStop.activity.googleMapsUrl) && (
                <a
                  href={safeExternalHttpUrl(selectedStop.activity.googleMapsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[32px] px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Directions</span>
                </a>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

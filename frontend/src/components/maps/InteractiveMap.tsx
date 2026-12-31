import {useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {Compass, MapPin, Minus, Plus, RotateCcw} from 'lucide-react';
import {getActiveMapProvider, type MapMarker} from '../../services/maps/mapProvider';
import {MOTION_EASE, useMotionTier} from '../../motion';

export interface InteractiveMapRouteLeg {
  fromId: string;
  toId: string;
  kind: 'verified' | 'straight_line' | 'unverified';
}

interface InteractiveMapProps {
  markers: MapMarker[];
  selectedId?: string | null;
  onSelectMarker?: (id: string) => void;
  showRouteLine?: boolean;
  routeLegs?: InteractiveMapRouteLeg[];
  heightClass?: string;
}

const VIEW_W = 540;
const VIEW_H = 560;

// Simplified cartographic outline of India for zero-cost vector fallback
const INDIA_OUTLINE_PATH =
  'M 230 48 L 265 42 L 296 64 L 310 105 L 352 140 L 420 156 L 468 152 L 492 178 L 462 214 L 425 225 L 395 215 L 380 245 L 368 292 L 328 332 L 295 376 L 268 446 L 238 510 L 210 475 L 188 408 L 165 344 L 152 292 L 106 266 L 94 236 L 138 214 L 132 178 L 168 140 L 185 96 L 215 62 Z';

export function InteractiveMap({
  markers,
  selectedId,
  onSelectMarker,
  showRouteLine = false,
  routeLegs,
  heightClass = 'h-[420px] lg:h-[620px]',
}: InteractiveMapProps) {
  const provider = useMemo(() => getActiveMapProvider(), []);
  const {isReduced, isLightweight} = useMotionTier();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({x: 0, y: 0});

  const projectedMarkers = useMemo(
    () =>
      markers.map((marker) => {
        const pt = provider.projectToViewport(marker.lat, marker.lng, VIEW_W, VIEW_H);
        return {...marker, ...pt};
      }),
    [markers, provider],
  );

  const selectedMarker = useMemo(
    () => projectedMarkers.find((m) => m.id === selectedId || m.isSelected),
    [projectedMarkers, selectedId],
  );

  const renderedLegSegments = useMemo(() => {
    if (!showRouteLine || projectedMarkers.length < 2) return [];
    const byId = new Map(projectedMarkers.map((m) => [m.id, m]));
    if (routeLegs && routeLegs.length > 0) {
      return routeLegs
        .map((leg) => {
          const from = byId.get(leg.fromId);
          const to = byId.get(leg.toId);
          if (!from || !to) return null;
          return {
            key: `${leg.fromId}->${leg.toId}`,
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y,
            kind: leg.kind,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
    }
    return projectedMarkers.slice(1).map((to, idx) => {
      const from = projectedMarkers[idx];
      return {
        key: `${from.id}->${to.id}`,
        x1: from.x,
        y1: from.y,
        x2: to.x,
        y2: to.y,
        kind: 'unverified' as const,
      };
    });
  }, [projectedMarkers, routeLegs, showRouteLine]);

  return (
    <div
      className={`relative w-full ${heightClass} rounded-[var(--radius-glass)] bg-[var(--bg-surface)] border border-[var(--glass-border-strong)] aevyra-card-glow overflow-hidden select-none`}
      aria-label="Interactive India Route Map"
    >
      {/* Palette-aware subtle cartographic horizon tint (map surface remains crisp, zero blur) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 52% 22%, var(--ambient-orb-1), transparent 58%), radial-gradient(circle at 48% 84%, var(--ambient-orb-2), transparent 62%)',
        }}
        aria-hidden="true"
      />

      {/* Top-left floating frosted glass provider badge */}
      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-10rem)] px-3.5 py-2 rounded-xl aevyra-glass-strong text-xs text-[var(--text-primary)]">
        <span className="font-semibold flex items-center gap-1.5 truncate">
          <Compass className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
          <span className="truncate">{provider.name}</span>
        </span>
        <span className="text-[11px] text-[var(--text-muted)] block truncate">
          {markers.length} {markers.length === 1 ? 'destination' : 'destinations'} plotted
        </span>
      </div>

      {/* Top-right floating glass zoom & reset controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 aevyra-glass-strong rounded-full p-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(1)))}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--interactive-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--text-primary)] transition-colors cursor-pointer"
          aria-label="Zoom in map"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.9, +(z - 0.2).toFixed(1)))}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--interactive-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--text-primary)] transition-colors cursor-pointer"
          aria-label="Zoom out map"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({x: 0, y: 0});
          }}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--interactive-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--text-primary)] transition-colors cursor-pointer"
          aria-label="Reset map view"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="relative z-[1] w-full h-full"
        role="img"
        aria-label="Map of India with destination pins"
      >
        <defs>
          <linearGradient id="aevyraMapRouteAccent" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--primary-dark)" />
            <stop offset="50%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--primary-light)" />
          </linearGradient>
        </defs>

        {/* Subtle latitude / longitude grid */}
        <g stroke="var(--glass-border)" strokeWidth="1" strokeDasharray="3 5" strokeOpacity="0.65">
          {[110, 220, 330, 440].map((y) => (
            <line key={`lat-${y}`} x1="0" y1={y} x2={VIEW_W} y2={y} />
          ))}
          {[120, 240, 360, 480].map((x) => (
            <line key={`lng-${x}`} x1={x} y1="0" x2={x} y2={VIEW_H} />
          ))}
        </g>

        <g
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* India silhouette */}
          <path
            d={INDIA_OUTLINE_PATH}
            fill="var(--glass-surface)"
            stroke="var(--primary)"
            strokeOpacity="0.72"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />

          {/* Subtle Himalayan topographical ridge line */}
          <path
            d="M 190 88 Q 250 72 308 108 T 412 152"
            fill="none"
            stroke="var(--primary-light)"
            strokeOpacity="0.55"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />

          {/* Progressive route segments distinguishing verified road vs straight-line/unverified legs */}
          {renderedLegSegments.map((seg) => (
            <motion.line
              key={seg.key}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke={seg.kind === 'verified' ? 'url(#aevyraMapRouteAccent)' : seg.kind === 'straight_line' ? 'var(--primary)' : 'var(--text-muted)'}
              strokeWidth={seg.kind === 'verified' ? '3' : '2.2'}
              strokeDasharray={seg.kind === 'verified' ? undefined : seg.kind === 'straight_line' ? '6 4' : '2 5'}
              strokeOpacity={seg.kind === 'unverified' ? 0.72 : 0.92}
              strokeLinecap="round"
              data-route-leg-kind={seg.kind}
              initial={isReduced ? false : {pathLength: 0, opacity: 0.35}}
              animate={{pathLength: 1, opacity: seg.kind === 'unverified' ? 0.72 : 0.92}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: isLightweight ? 0.42 : 0.68, ease: MOTION_EASE.outExpo}
              }
            />
          ))}

          {/* Destination markers */}
          {projectedMarkers.map((m) => {
            const active = m.id === selectedId || m.isSelected;
            return (
              <g
                key={m.id}
                transform={`translate(${m.x}, ${m.y})`}
                onClick={() => onSelectMarker?.(m.id)}
                className="cursor-pointer transition-transform duration-200"
                role="button"
                tabIndex={0}
                aria-label={`Select ${m.label}`}
                aria-pressed={active}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMarker?.(m.id);
                  }
                }}
              >
                {active && (
                  <motion.g
                    initial={isReduced ? false : {scale: 0.6, opacity: 0}}
                    animate={{scale: 1, opacity: 1}}
                    transition={
                      isReduced ? {duration: 0} : {duration: 0.28, ease: MOTION_EASE.outExpo}
                    }
                  >
                    <circle
                      r="20"
                      fill="var(--primary-light)"
                      fillOpacity="0.14"
                      stroke="var(--primary-light)"
                      strokeOpacity="0.45"
                      strokeWidth="1"
                    />
                    <circle
                      r="13"
                      fill="var(--primary)"
                      fillOpacity="0.24"
                      stroke="var(--primary-light)"
                      strokeWidth="1.3"
                    />
                  </motion.g>
                )}
                <circle
                  r={m.stepNumber !== undefined ? 10 : active ? 8.5 : 6.5}
                  fill={active ? 'var(--primary-light)' : 'var(--primary)'}
                  stroke="var(--text-on-gold)"
                  strokeWidth="2"
                />
                {m.stepNumber !== undefined && (
                  <text
                    y="3.3"
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="var(--text-on-gold)"
                  >
                    {m.stepNumber}
                  </text>
                )}
                <g transform="translate(13, 4)">
                  <rect
                    x="-4"
                    y="-12"
                    width={Math.max(62, m.label.length * 7.2 + 14)}
                    height="19"
                    rx="7"
                    fill="var(--glass-strong)"
                    stroke={active ? 'var(--primary-light)' : 'var(--glass-border)'}
                    strokeWidth={active ? '1.3' : '1'}
                  />
                  <text
                    x="3"
                    y="1"
                    fontSize="10.5"
                    fontWeight={active ? '600' : '500'}
                    fill="var(--text-primary)"
                  >
                    {m.label}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Bottom floating glass legend & active marker indicator */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl aevyra-glass-strong text-xs text-[var(--text-secondary)]">
        <AnimatePresence mode="wait" initial={false}>
          {selectedMarker ? (
            <motion.span
              key={selectedMarker.id}
              initial={isReduced ? false : {opacity: 0, y: 4}}
              animate={{opacity: 1, y: 0}}
              exit={isReduced ? undefined : {opacity: 0, y: -4}}
              transition={isReduced ? {duration: 0} : {duration: 0.18, ease: MOTION_EASE.outExpo}}
              className="inline-flex items-center gap-1.5 min-w-0 truncate"
            >
              <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="font-semibold text-[var(--text-primary)] truncate">
                {selectedMarker.label}
              </span>
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] hidden sm:inline shrink-0">
                · {selectedMarker.lat.toFixed(2)}° N, {selectedMarker.lng.toFixed(2)}° E
              </span>
            </motion.span>
          ) : (
            <motion.span
              key="empty"
              initial={isReduced ? false : {opacity: 0}}
              animate={{opacity: 1}}
              exit={isReduced ? undefined : {opacity: 0}}
              transition={{duration: isReduced ? 0 : 0.16}}
              className="truncate"
            >
              Click any pin to inspect curated destination coordinates
            </motion.span>
          )}
        </AnimatePresence>
        <span className="font-mono-tabular font-semibold text-[var(--accent-text)] shrink-0">
          {zoom.toFixed(1)}×
        </span>
      </div>
    </div>
  );
}

import {useEffect, useRef, useState} from 'react';
import {motion} from 'motion/react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  MapPin,
  Navigation,
  Plus,
  Star,
  Ticket,
} from 'lucide-react';
import {useTheme} from '../../store/themeStore';
import type {NearbyAnchor, NearbyAttraction} from '../../types';

interface NearbyAttractionCardProps {
  attraction: NearbyAttraction;
  anchor: NearbyAnchor;
  selected: boolean;
  saved: boolean;
  visited: boolean;
  inItinerary: boolean;
  onSelect: (attraction: NearbyAttraction) => void;
  onViewDetails: (attraction: NearbyAttraction) => void;
  onShowOnMap: (attraction: NearbyAttraction) => void;
  onToggleItinerary: (attraction: NearbyAttraction) => void;
  onToggleSaved: (attraction: NearbyAttraction) => void;
  onToggleVisited: (attraction: NearbyAttraction) => void;
  swipeable?: boolean;
}

export function NearbyAttractionCard({
  attraction,
  anchor,
  selected,
  saved,
  visited,
  inItinerary,
  onSelect,
  onViewDetails,
  onShowOnMap,
  onToggleItinerary,
  onToggleSaved,
  onToggleVisited,
  swipeable = false,
}: NearbyAttractionCardProps) {
  const {prefs} = useTheme();
  const rawPhotoUri = attraction.photos?.[0]?.uri;
  const [photoFailed, setPhotoFailed] = useState(false);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setPhotoFailed(false);
    const el = imgRef.current;
    setPhotoLoaded(Boolean(el && el.complete && el.naturalWidth > 0));
  }, [rawPhotoUri]);

  const photo = !photoFailed ? attraction.photos?.[0] : undefined;

  const distanceLabel =
    attraction.distanceKm < 1
      ? `${Math.max(50, Math.round(attraction.distanceKm * 1000))} m`
      : `${attraction.distanceKm.toFixed(1)} km`;

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    `${anchor.lat},${anchor.lng}`,
  )}&destination=${encodeURIComponent(`${attraction.lat},${attraction.lng}`)}`;

  const cleanCategory = attraction.categoryLabel.replace(/\s*·\s*Curated Demo/i, '').trim();
  const summaryText =
    attraction.liveOverview || attraction.shortDescription || attraction.formattedAddress;

  return (
    <article
      onClick={() => onSelect(attraction)}
      className={`group rounded-[var(--radius-glass)] aevyra-glass-surface aevyra-card-glow overflow-hidden transition-all duration-300 ease-out cursor-pointer flex flex-col ${
        prefs.reducedMotion ? '' : 'hover:-translate-y-1'
      } ${
          selected
          ? 'border-[var(--border-accent)] ring-1 ring-[var(--border-focus)] shadow-[0_0_36px_-6px_var(--gold-glow),0_18px_40px_-14px_var(--glass-shadow)]'
          : 'border-[var(--glass-border)] hover:border-[var(--glass-border-strong)]'
      } ${swipeable ? 'min-w-[292px] max-w-[314px] snap-start shrink-0' : 'w-full'}`}
      aria-label={`${attraction.name} nearby attraction card`}
    >
      {/* Full-bleed Photographic Top Header with Layered Scrims & Floating Glass Controls */}
      <div
        className={`relative w-full overflow-hidden bg-[var(--surface)] shrink-0 ${
          swipeable ? 'h-40' : 'h-48 sm:h-52'
        }`}
      >
        {photo ? (
          <>
            {!photoLoaded && (
              <div
                className="absolute inset-0 aevyra-shimmer pointer-events-none"
                aria-hidden="true"
              />
            )}
            <img
              ref={imgRef}
              src={photo.uri}
              alt={attraction.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={() => setPhotoLoaded(true)}
              onError={() => setPhotoFailed(true)}
              className={`w-full h-full object-cover transition-all duration-500 ease-out ${
                photoLoaded ? 'opacity-100' : 'opacity-0'
              } ${prefs.reducedMotion ? '' : 'group-hover:scale-[1.05]'}`}
            />
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[var(--primary-dark)]/40 via-[var(--surface)] to-[var(--accent-secondary)]/30">
            <Compass className="w-7 h-7 text-[var(--primary-light)] opacity-85" aria-hidden="true" />
            <span className="text-xs font-medium text-[var(--text-secondary)] line-clamp-1">
              {cleanCategory || 'Nearby Place'}
            </span>
          </div>
        )}

        {/* Measured contrast scrims */}
        <div
          className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-slate-950/65 via-slate-950/20 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/26 to-transparent pointer-events-none"
          aria-hidden="true"
        />

        {/* Top-left floating glass distance & live status */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 max-w-[calc(100%-6.5rem)]">
          <span className="px-2.5 py-1 rounded-full bg-slate-950/58 backdrop-blur-md border border-white/20 text-[11px] font-semibold font-mono-tabular text-white inline-flex items-center gap-1 shrink-0">
            <MapPin className="w-3 h-3 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
            <span
              title="Straight-line distance from the selected location; road distance may differ"
              aria-label={`Straight-line distance ${distanceLabel}; road distance may differ`}
            >
              {distanceLabel}
            </span>
          </span>
          {typeof attraction.openNow === 'boolean' && (
            <span
              className={`px-2.5 py-1 rounded-full bg-slate-950/58 backdrop-blur-md border border-white/18 text-[11px] font-semibold truncate ${
                attraction.openNow ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {attraction.openNow ? 'Open' : 'Closed'}
            </span>
          )}
        </div>

        {/* Top-right floating animated Save & Visited controls */}
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleVisited(attraction);
            }}
            aria-pressed={visited}
            aria-label={visited ? `Unmark ${attraction.name} as visited` : `Mark ${attraction.name} visited`}
            title={visited ? 'Visited' : 'Mark Visited'}
            className={`min-w-[44px] min-h-[44px] rounded-full backdrop-blur-md border flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              visited
                ? 'bg-[var(--primary)]/35 border-[var(--primary-light)] text-[var(--primary-light)]'
                : 'bg-slate-950/52 border-white/22 text-white hover:border-[var(--primary-light)] hover:text-[var(--primary-light)]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSaved(attraction);
            }}
            aria-label={saved ? `Remove ${attraction.name} from saved` : `Save ${attraction.name}`}
            aria-pressed={saved}
            title={saved ? 'Saved' : 'Save place'}
            className={`min-w-[44px] min-h-[44px] rounded-full backdrop-blur-md border flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              saved
                ? 'bg-[var(--primary)]/35 border-[var(--primary-light)] text-[var(--primary-light)] shadow-[0_6px_18px_-6px_var(--gold-glow)]'
                : 'bg-slate-950/52 border-white/22 text-white hover:border-[var(--primary-light)] hover:text-[var(--primary-light)]'
            }`}
          >
            <motion.span
              key={saved ? 'saved' : 'unsaved'}
              initial={prefs.reducedMotion ? false : {scale: 0.78}}
              animate={{scale: 1}}
              transition={
                prefs.reducedMotion
                  ? {duration: 0}
                  : {type: 'spring', stiffness: 460, damping: 22}
              }
              className="inline-flex items-center justify-center"
            >
              {saved ? (
                <BookmarkCheck className="w-4 h-4 text-[var(--primary-light)]" aria-hidden="true" />
              ) : (
                <Bookmark className="w-4 h-4" aria-hidden="true" />
              )}
            </motion.span>
          </button>
        </div>

        {/* Bottom-left title & category anchored over scrim */}
        <div className="absolute bottom-3 inset-x-3.5 z-10 space-y-0.5 pointer-events-none">
          <p className="text-[11px] font-medium text-[var(--primary-light)] truncate">
            {cleanCategory}
            {attraction.source === 'curated_demo' ? ' · Curated catalog' : ''}
          </p>
          <h3 className="font-display text-lg sm:text-xl font-semibold leading-snug text-white line-clamp-2 group-hover:text-[var(--primary-light)] transition-colors">
            {attraction.name}
          </h3>
        </div>
      </div>

      {/* Translucent Glass Body with Real Available Metrics & Crisp Actions */}
      <div className="flex-1 min-w-0 p-3.5 sm:p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          {/* Unboxed real metrics row (rating, reviews, status, entry fee, visit duration) */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            {typeof attraction.rating === 'number' && (
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] font-mono-tabular">
                <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>{attraction.rating.toFixed(1)}</span>
                {typeof attraction.userRatingCount === 'number' && (
                  <span className="font-normal text-[var(--text-muted)]">
                    ({attraction.userRatingCount.toLocaleString('en-IN')})
                  </span>
                )}
              </span>
            )}

            {attraction.openNow === undefined && attraction.businessStatus && (
              <span className="text-[var(--text-muted)]">{attraction.businessStatus}</span>
            )}

            {attraction.entryFeeLabel && (
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <Ticket className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{attraction.entryFeeLabel}</span>
              </span>
            )}

            {attraction.estimatedVisitDurationLabel && (
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-mono-tabular">
                <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{attraction.estimatedVisitDurationLabel}</span>
              </span>
            )}
          </div>

          {summaryText && (
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
              {summaryText}
            </p>
          )}
        </div>

        {/* Action Strip (Accessible >= 40px touch controls, no nested backdrop-filter clutter) */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[var(--glass-border-subtle)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onViewDetails(attraction);
            }}
            className="min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Details</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleItinerary(attraction);
            }}
            aria-pressed={inItinerary}
            className={`min-h-[44px] flex-1 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              inItinerary
                ? 'aevyra-glass-gold text-[var(--text-primary)]'
                : 'aevyra-gold-btn'
            }`}
          >
            {inItinerary ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>In Itinerary</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add to Itinerary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onShowOnMap(attraction);
            }}
            aria-label={`Show ${attraction.name} on map`}
            title="Show on Map"
            className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-xl aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span className="hidden sm:inline">Map</span>
          </button>

          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Get Google Maps directions to ${attraction.name}`}
            title="Directions"
            className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-xl aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1 transition-colors"
          >
            <Navigation className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span className="sr-only">Directions</span>
          </a>
        </div>
      </div>
    </article>
  );
}

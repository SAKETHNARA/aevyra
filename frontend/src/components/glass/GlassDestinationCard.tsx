import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {ArrowRight, Bookmark, BookmarkCheck, Info, MapPin, Plus} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {MOTION_SPRING, useMotionTier, usePerspectiveTilt} from '../../motion';
import type {Destination} from '../../types';

export interface GlassDestinationCardProps {
  destination: Destination;
  saved?: boolean;
  onToggleSaved?: (id: string) => void;
  onSelect?: (id: string) => void;
  onInspect?: (destination: Destination) => void;
  onAddToItinerary?: (destination: Destination) => void;
  actionTo?: string;
  actionLabel?: string;
  selected?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Full-bleed edge-to-edge cinematic destination card with floating glass info tray,
 * palette-reactive luminous border, floating bookmark/info/add-to-itinerary controls,
 * and subtle desktop perspective tilt.
 */
export function GlassDestinationCard({
  destination,
  saved = false,
  onToggleSaved,
  onSelect,
  onInspect,
  onAddToItinerary,
  actionTo,
  actionLabel = 'Explore',
  selected = false,
  compact = false,
  className = '',
}: GlassDestinationCardProps) {
  const {isReduced} = useMotionTier();
  const {ref, tiltEnabled, tiltHandlers} = usePerspectiveTilt<HTMLElement>({
    maxDeg: 6,
    liftPx: 5,
  });

  const targetHref = actionTo ?? `/explore?selected=${destination.id}`;
  const heightClass = compact
    ? 'aspect-[16/10] min-h-[220px] sm:min-h-[240px]'
    : 'aspect-[4/3] sm:aspect-[16/11] min-h-[250px] sm:min-h-[290px]';

  return (
    <article
      ref={ref}
      {...tiltHandlers}
      className={`group relative rounded-[var(--radius-glass)] overflow-hidden bg-[var(--surface)] border aevyra-card-glow select-none active:scale-[0.985] sm:active:scale-100 ${
        tiltEnabled ? 'aevyra-tilt-card' : isReduced ? '' : 'transition-all duration-300 ease-out hover:-translate-y-1'
      } ${heightClass} ${
        selected
          ? 'border-[var(--primary-light)] ring-1 ring-[var(--primary-light)]/75 shadow-[0_0_40px_-4px_var(--gold-glow),0_20px_46px_-14px_var(--glass-shadow)]'
          : 'border-[var(--glass-border)] hover:border-[var(--glass-border-strong)]'
      } ${className}`}
    >
      {/* Edge-to-edge full-card destination photograph */}
      <div
        className="absolute inset-0 cursor-pointer"
        onClick={
          onSelect
            ? () => onSelect(destination.id)
            : onInspect
              ? () => onInspect(destination)
              : undefined
        }
      >
        <DestinationMedia
          imageUrl={destination.imageUrl}
          illustrationVariant={destination.illustrationVariant}
          alt={`${destination.name}, ${destination.state}`}
          className={
            isReduced
              ? ''
              : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.055]'
          }
        />
      </div>

      {/* Subtle diagonal frosted glass reflection & dynamic specular pointer glare */}
      <div
        className="absolute inset-0 bg-gradient-to-br from-white/12 via-transparent to-transparent opacity-50 group-hover:opacity-80 transition-opacity duration-300 pointer-events-none"
        aria-hidden="true"
      />
      {tiltEnabled && (
        <div
          className="absolute inset-0 aevyra-tilt-glare pointer-events-none z-[2]"
          aria-hidden="true"
        />
      )}
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Measured contrast scrims keeping photograph vivid and text high-contrast */}
      <div
        className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-slate-950/65 via-slate-950/22 to-transparent pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-slate-950/84 via-slate-950/22 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Top row: clean unboxed location metadata + floating action buttons */}
      <div className="absolute top-3 left-3.5 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/95 drop-shadow-[0_2px_6px_rgba(4,8,16,0.92)] truncate">
          <MapPin className="w-3 h-3 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
          <span className="truncate">
            {destination.state} · {destination.elevationLabel}
          </span>
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {onAddToItinerary && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddToItinerary(destination);
              }}
              aria-label={`Add ${destination.name} to itinerary`}
              title={`Add ${destination.name} to itinerary`}
              className="pointer-events-auto min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full backdrop-blur-md border bg-slate-950/50 border-white/25 text-white hover:border-[var(--primary-light)] hover:bg-slate-950/75 hover:text-[var(--primary-light)] transition-all duration-150 cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onInspect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInspect(destination);
              }}
              aria-label={`View complete place details for ${destination.name}`}
              title={`View details for ${destination.name}`}
              className="pointer-events-auto min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full backdrop-blur-md border bg-slate-950/50 border-white/25 text-white hover:border-[var(--primary-light)] hover:bg-slate-950/75 hover:text-[var(--primary-light)] transition-all duration-150 cursor-pointer active:scale-95"
            >
              <Info className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onToggleSaved && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSaved(destination.id);
              }}
              aria-pressed={saved}
              aria-label={saved ? `Unsave ${destination.name}` : `Save ${destination.name}`}
              title={saved ? `Saved · Click to remove` : `Save ${destination.name}`}
              className={`pointer-events-auto min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full backdrop-blur-md border transition-all duration-150 cursor-pointer shrink-0 active:scale-95 ${
                saved
                  ? 'bg-[var(--primary)]/35 border-[var(--primary-light)] text-[var(--primary-light)] shadow-[0_6px_18px_-6px_var(--gold-glow)]'
                  : 'bg-slate-950/50 border-white/25 text-white hover:border-[var(--primary-light)] hover:bg-slate-950/75 hover:text-[var(--primary-light)]'
              }`}
            >
              <motion.span
                key={saved ? 'saved' : 'unsaved'}
                initial={isReduced ? false : {scale: 0.78}}
                animate={{scale: 1}}
                transition={isReduced ? {duration: 0} : MOTION_SPRING.microPop}
                className="inline-flex items-center justify-center"
              >
                {saved ? (
                  <BookmarkCheck className="w-4 h-4 text-[var(--primary-light)]" aria-hidden="true" />
                ) : (
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                )}
              </motion.span>
            </button>
          )}
        </div>
      </div>

      {/* Floating frosted glass information panel */}
      <div className="absolute inset-x-2.5 bottom-2.5 z-10 rounded-[var(--radius-md)] bg-slate-950/48 backdrop-blur-xl backdrop-saturate-[1.35] border border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_12px_28px_-10px_rgba(2,10,18,0.72)] p-3.5 sm:p-4 space-y-2 transition-colors duration-200 group-hover:border-[var(--glass-border-strong)]">
        <div className="flex items-end justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-medium text-[var(--primary-light)] truncate">
              {destination.category} · {destination.bestSeason}
            </p>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(destination.id)}
                className="text-left block w-full cursor-pointer"
              >
                <h3 className="font-display text-2xl sm:text-[26px] font-semibold text-white leading-tight truncate group-hover:text-[var(--primary-light)] transition-colors">
                  {destination.name}
                </h3>
              </button>
            ) : (
              <Link to={targetHref} className="block">
                <h3 className="font-display text-2xl sm:text-[26px] font-semibold text-white leading-tight truncate group-hover:text-[var(--primary-light)] transition-colors">
                  {destination.name}
                </h3>
              </Link>
            )}
          </div>

          {onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(destination.id)}
              className="aevyra-gold-btn min-h-[38px] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <Link
              to={targetHref}
              className="aevyra-gold-btn min-h-[38px] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {!compact && (
          <p className="text-xs text-white/85 leading-relaxed line-clamp-1">
            {destination.tagline}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/15 text-[11px] text-white/80">
          <span className="font-mono-tabular truncate">{destination.sampleDailyEstimateInr}</span>
          <span className="text-white/75 shrink-0">{destination.region} India</span>
        </div>
      </div>
    </article>
  );
}

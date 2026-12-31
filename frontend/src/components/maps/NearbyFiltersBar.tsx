import React, {useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  Accessibility,
  Binoculars,
  CalendarDays,
  Compass,
  Droplets,
  Filter,
  Flame,
  Footprints,
  Landmark,
  Loader2,
  LocateFixed,
  Mountain,
  Palmtree,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tent,
  Theater,
  Ticket,
  Trees,
  Users,
  Utensils,
  Waves,
} from 'lucide-react';
import {useTheme} from '../../store/themeStore';
import {
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
  NEARBY_CATEGORIES,
  RADIUS_PRESETS,
  type NearbyFilterAvailability,
} from '../../services/maps/nearbyAttractions';
import type {
  NearbyAnchor,
  NearbyCategoryId,
  NearbyDurationFilter,
  NearbyEntryCostFilter,
  NearbyFilterState,
  NearbySortOption,
} from '../../types';

interface NearbyFiltersBarProps {
  anchor: NearbyAnchor;
  filters: NearbyFilterState;
  availability: NearbyFilterAvailability;
  totalFetchedCount: number;
  filteredCount: number;
  gpsLoading: boolean;
  gpsMessage: string | null;
  onChangeFilters: (updater: (prev: NearbyFilterState) => NearbyFilterState) => void;
  onResetFilters: () => void;
  onRequestGps: () => void;
  sourceLabel?: string;
  onDiscover?: () => void;
  discoveryLoading?: boolean;
  discoveryMessage?: string | null;
}

const CATEGORY_ICONS: Record<NearbyCategoryId, React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>> = {
  all: Compass,
  historical: Landmark,
  temples_spiritual: Flame,
  mountains_hills: Mountain,
  beaches: Waves,
  waterfalls: Droplets,
  forests_wildlife: Trees,
  museums: Landmark,
  adventure: Footprints,
  theme_parks: Ticket,
  gardens_parks: Palmtree,
  shopping: ShoppingBag,
  local_food: Utensils,
  cultural: Theater,
  scenic_viewpoints: Binoculars,
  camping: Tent,
  festivals_events: CalendarDays,
  hidden_gems: Sparkles,
};

export function NearbyFiltersBar({
  anchor,
  filters,
  availability,
  totalFetchedCount,
  filteredCount,
  gpsLoading,
  gpsMessage,
  onChangeFilters,
  onResetFilters,
  onRequestGps,
  sourceLabel = 'Nearby Attractions Explorer',
  onDiscover,
  discoveryLoading = false,
  discoveryMessage = null,
}: NearbyFiltersBarProps) {
  const {prefs} = useTheme();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customMode, setCustomMode] = useState(
    !RADIUS_PRESETS.includes(filters.radiusKm as (typeof RADIUS_PRESETS)[number]),
  );
  const [customDraft, setCustomDraft] = useState(String(filters.radiusKm));
  const [allCategoriesExpanded, setAllCategoriesExpanded] = useState(false);

  const activeAdvancedCount = [
    filters.sortBy !== 'recommended',
    filters.maxDistanceKm !== null,
    filters.minRating !== null,
    filters.openNowOnly,
    filters.freeEntryOnly,
    filters.entryCost !== 'any',
    filters.familyFriendlyOnly,
    filters.adventureOnly,
    filters.accessibleOnly,
    filters.duration !== 'any',
    filters.mustVisitOnly,
    filters.hiddenGemsOnly,
  ].filter(Boolean).length;

  const handleSelectPresetRadius = (km: number) => {
    setCustomMode(false);
    setCustomDraft(String(km));
    onChangeFilters((prev) => ({
      ...prev,
      radiusKm: km,
      maxDistanceKm: prev.maxDistanceKm && prev.maxDistanceKm > km ? null : prev.maxDistanceKm,
    }));
  };

  const handleApplyCustomRadius = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(customDraft));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, parsed));
    setCustomDraft(String(clamped));
    onChangeFilters((prev) => ({
      ...prev,
      radiusKm: clamped,
      maxDistanceKm:
        prev.maxDistanceKm && prev.maxDistanceKm > clamped ? null : prev.maxDistanceKm,
    }));
  };

  const visibleCategories = allCategoriesExpanded
    ? NEARBY_CATEGORIES
    : NEARBY_CATEGORIES.slice(0, 9);

  return (
    <div className="rounded-[var(--radius-glass)] aevyra-glass-medium aevyra-card-glow border-[var(--glass-border-strong)] p-4 sm:p-5 space-y-4">
      {/* Anchor Status + GPS Discovery + Advanced Filters Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{sourceLabel}</span>
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] truncate">
            Around {anchor.name}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Showing{' '}
            <span className="font-mono-tabular font-semibold text-[var(--text-secondary)]">
              {filteredCount}
            </span>{' '}
            of{' '}
            <span className="font-mono-tabular font-semibold text-[var(--text-secondary)]">
              {totalFetchedCount}
            </span>{' '}
            discovered within{' '}
            <span className="font-mono-tabular font-semibold text-[var(--accent-text)]">
              {filters.radiusKm} km
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onDiscover && (
            <button
              type="button"
              onClick={onDiscover}
              disabled={discoveryLoading}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-gold-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {discoveryLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Compass className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{discoveryLoading ? 'Discovering...' : 'Discover Nearby'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRequestGps}
            disabled={gpsLoading}
          className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            title="Discover attractions around your current device location (requires permission)"
          >
            {gpsLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            )}
            <span>{gpsLoading ? 'Locating...' : 'Use My GPS'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            aria-expanded={advancedOpen}
          className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              advancedOpen || activeAdvancedCount > 0
                ? 'aevyra-gold-btn'
                : 'aevyra-glass-inner text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Filters</span>
            {activeAdvancedCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] font-mono-tabular">
                {activeAdvancedCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {gpsMessage && (
        <p
          role="status"
          className="text-xs text-[var(--text-secondary)] px-3.5 py-2.5 rounded-xl aevyra-glass-inner"
        >
          {gpsMessage}
        </p>
      )}

      {discoveryMessage && (
        <p role="status" className="text-xs text-[var(--text-secondary)] px-3.5 py-2.5 rounded-xl aevyra-glass-inner">
          {discoveryMessage}
        </p>
      )}

      {/* Search Radius Selector (5, 10, 25, 50, 75, 100 km + Custom) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">Search Radius</span>
          <span className="text-xs font-mono-tabular text-[var(--accent-text)] font-semibold">
            {filters.radiusKm} km
          </span>
        </div>

        <div
          className="flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar pb-0.5"
          role="group"
          aria-label="Search radius presets"
        >
          {RADIUS_PRESETS.map((km) => {
            const active = !customMode && filters.radiusKm === km;
            return (
              <button
                key={km}
                type="button"
                onClick={() => handleSelectPresetRadius(km)}
                aria-pressed={active}
                className={`relative min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium font-mono-tabular whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  active
                    ? 'text-[var(--text-on-gold)] font-semibold'
                    : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={prefs.reducedMotion ? undefined : 'nearby-radius-active-pill'}
                    transition={
                      prefs.reducedMotion
                        ? {duration: 0}
                        : {type: 'spring', stiffness: 420, damping: 32}
                    }
                    className="absolute inset-0 rounded-full aevyra-gold-btn"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{km} km</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setCustomMode((prev) => !prev)}
            aria-pressed={customMode}
            className={`relative min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
              customMode
                ? 'aevyra-gold-btn font-semibold'
                : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
            }`}
          >
            Custom
          </button>
        </div>

        <AnimatePresence initial={false}>
          {customMode && (
            <motion.form
              initial={prefs.reducedMotion ? false : {opacity: 0, height: 0}}
              animate={{opacity: 1, height: 'auto'}}
              exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, height: 0}}
              transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.2}}
              onSubmit={handleApplyCustomRadius}
              className="flex flex-wrap items-center gap-2 pt-1 overflow-hidden"
            >
              <label htmlFor="custom-radius-input" className="text-xs text-[var(--text-muted)]">
                Radius ({MIN_RADIUS_KM}–{MAX_RADIUS_KM} km):
              </label>
              <input
                id="custom-radius-input"
                type="number"
                min={MIN_RADIUS_KM}
                max={MAX_RADIUS_KM}
                value={customDraft}
                onChange={(e) => setCustomDraft(e.target.value)}
            className="w-24 min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
              />
              <button
                type="submit"
            className="min-h-[44px] px-3.5 py-1.5 rounded-xl aevyra-gold-btn text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                Apply
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </div>

      {/* Supported Attraction Categories Selector with Icons & Animated Active Highlight */}
      <div className="space-y-2 pt-2 border-t border-[var(--glass-border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Attraction Categories
          </span>
          <button
            type="button"
            onClick={() => setAllCategoriesExpanded((prev) => !prev)}
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
          >
            {allCategoriesExpanded
              ? 'Show Fewer'
              : `View All ${NEARBY_CATEGORIES.length - 1} Categories`}
          </button>
        </div>

        <div
          className={
            allCategoriesExpanded
              ? 'flex flex-wrap gap-1.5'
              : 'flex items-center gap-1.5 overflow-x-auto aevyra-no-scrollbar pb-1'
          }
          role="group"
          aria-label="Attraction category filters"
        >
          {visibleCategories.map((cat) => {
            const active = filters.category === cat.id;
            const Icon = CATEGORY_ICONS[cat.id] ?? Compass;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  onChangeFilters((prev) => ({
                    ...prev,
                    category: cat.id as NearbyCategoryId,
                  }))
                }
                aria-pressed={active}
                className={`relative min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  active
                    ? 'text-[var(--text-on-gold)] font-semibold'
                    : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={prefs.reducedMotion ? undefined : 'nearby-category-active-pill'}
                    transition={
                      prefs.reducedMotion
                        ? {duration: 0}
                        : {type: 'spring', stiffness: 420, damping: 32}
                    }
                    className="absolute inset-0 rounded-full aevyra-gold-btn"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`relative z-10 w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-[var(--text-on-gold)]' : 'text-[var(--accent-text)]'
                  }`}
                  aria-hidden={true}
                />
                <span className="relative z-10">{cat.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Expandable Floating Glass Advanced Filters */}
      <AnimatePresence initial={false}>
        {advancedOpen && (
          <motion.div
            initial={prefs.reducedMotion ? false : {opacity: 0, height: 0}}
            animate={{opacity: 1, height: 'auto'}}
            exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, height: 0}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
            }
            className="overflow-hidden"
          >
            <div className="pt-3.5 border-t border-[var(--glass-border-subtle)] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Advanced Filters · Verified Attributes Only</span>
                </span>
                {activeAdvancedCount > 0 && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Sort By, Max Distance, Min Rating */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Sort Results</span>
                  <select
                    value={filters.sortBy}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        sortBy: e.target.value as NearbySortOption,
                      }))
                    }
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  >
                    <option value="recommended">Recommended</option>
                    <option value="distance">Distance (straight-line)</option>
                    <option value="rating" disabled={!availability.hasRating}>
                      Rating (Highest){!availability.hasRating ? ' — Unavailable' : ''}
                    </option>
                    <option value="popularity" disabled={!availability.hasPopularity}>
                      Popularity (Most Reviewed){!availability.hasPopularity ? ' — Unavailable' : ''}
                    </option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Distance Cap</span>
                  <select
                    value={filters.maxDistanceKm === null ? 'any' : String(filters.maxDistanceKm)}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        maxDistanceKm: e.target.value === 'any' ? null : Number(e.target.value),
                      }))
                    }
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  >
                    <option value="any">Within {filters.radiusKm} km</option>
                    {[5, 10, 25, 50].filter((d) => d < filters.radiusKm).map((d) => (
                      <option key={d} value={String(d)}>
                        Within {d} km
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Minimum Rating</span>
                  <select
                    value={filters.minRating === null ? 'any' : String(filters.minRating)}
                    disabled={!availability.hasRating}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        minRating: e.target.value === 'any' ? null : Number(e.target.value),
                      }))
                    }
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] disabled:opacity-50 focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  >
                    <option value="any">
                      {availability.hasRating ? 'Any Rating' : 'Rating Unavailable'}
                    </option>
                    <option value="4">4.0★ &amp; above</option>
                    <option value="4.5">4.5★ &amp; above</option>
                  </select>
                </label>
              </div>

              {/* Entry Cost & Visit Duration Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    Estimated Entry Cost {!availability.hasEntryCost && '(Unavailable)'}
                  </span>
                  <select
                    value={filters.entryCost}
                    disabled={!availability.hasEntryCost}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        entryCost: e.target.value as NearbyEntryCostFilter,
                      }))
                    }
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] disabled:opacity-50 focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  >
                    <option value="any">
                      {availability.hasEntryCost ? 'Any Entry Cost' : 'Unavailable for current places'}
                    </option>
                    <option value="free">Free Entry</option>
                    <option value="budget">Budget (₹)</option>
                    <option value="moderate">Moderate (₹₹)</option>
                    <option value="premium">Premium (₹₹₹+)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    Visit Duration {!availability.hasDuration && '(Unavailable from live Places)'}
                  </span>
                  <select
                    value={filters.duration}
                    disabled={!availability.hasDuration}
                    onChange={(e) =>
                      onChangeFilters((prev) => ({
                        ...prev,
                        duration: e.target.value as NearbyDurationFilter,
                      }))
                    }
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl aevyra-glass-inner text-xs text-[var(--text-primary)] [&>option]:bg-[var(--background)] disabled:opacity-50 focus:outline-none focus:border-[var(--border-focus)] focus:ring-2 focus:ring-[var(--border-focus)]/40"
                  >
                    <option value="any">
                      {availability.hasDuration ? 'Any Duration' : 'Unavailable for current places'}
                    </option>
                    <option value="quick">Quick Visit (&lt; 1 hr)</option>
                    <option value="half_day">Half Day (2–4 hrs)</option>
                    <option value="full_day">Full Day (4+ hrs)</option>
                  </select>
                </label>
              </div>

              {/* Attribute Toggle Pills (Disabled automatically when underlying data is missing) */}
              <div className="flex flex-wrap gap-1.5">
                <FilterTogglePill
                  label="Open Now"
                  active={filters.openNowOnly}
                  enabled={availability.hasOpenNow}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, openNowOnly: !p.openNowOnly}))
                  }
                />
                <FilterTogglePill
                  label="Free Entry"
                  active={filters.freeEntryOnly}
                  enabled={availability.hasFreeEntry}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, freeEntryOnly: !p.freeEntryOnly}))
                  }
                />
                <FilterTogglePill
                  label="Must-Visit (4.4★+)"
                  icon={<Star className="w-3 h-3" aria-hidden="true" />}
                  active={filters.mustVisitOnly}
                  enabled={availability.hasMustVisit}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, mustVisitOnly: !p.mustVisitOnly}))
                  }
                />
                <FilterTogglePill
                  label="Hidden Gems"
                  icon={<Sparkles className="w-3 h-3" aria-hidden="true" />}
                  active={filters.hiddenGemsOnly}
                  enabled={availability.hasHiddenGems}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, hiddenGemsOnly: !p.hiddenGemsOnly}))
                  }
                />
                <FilterTogglePill
                  label="Family-Friendly"
                  icon={<Users className="w-3 h-3" aria-hidden="true" />}
                  active={filters.familyFriendlyOnly}
                  enabled={availability.hasFamilyFriendly}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, familyFriendlyOnly: !p.familyFriendlyOnly}))
                  }
                />
                <FilterTogglePill
                  label="Adventure"
                  active={filters.adventureOnly}
                  enabled={availability.hasAdventure}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, adventureOnly: !p.adventureOnly}))
                  }
                />
                <FilterTogglePill
                  label="Wheelchair Accessible"
                  icon={<Accessibility className="w-3 h-3" aria-hidden="true" />}
                  active={filters.accessibleOnly}
                  enabled={availability.hasAccessibility}
                  onClick={() =>
                    onChangeFilters((p) => ({...p, accessibleOnly: !p.accessibleOnly}))
                  }
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FilterTogglePill({
  label,
  icon,
  active,
  enabled,
  onClick,
}: {
  label: string;
  icon?: React.ReactNode;
  active: boolean;
  enabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onClick}
      aria-pressed={active}
      title={
        enabled
          ? `Filter by ${label}`
          : `${label} filter disabled — attribute not provided for current results`
      }
            className={`min-h-[44px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
        !enabled
          ? 'aevyra-glass-inner text-[var(--text-muted)] opacity-45 cursor-not-allowed'
          : active
            ? 'aevyra-gold-btn font-semibold cursor-pointer'
            : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--glass-border-strong)] cursor-pointer'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

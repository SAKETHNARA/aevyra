import {motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Compass,
  Info,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {GlassPanel} from '../glass';
import {MOTION_EASE, MotionReveal, useMotionTier} from '../../motion';
import type {
  SurpriseConstraintFailure,
  SurpriseRecommendationItem,
  SurpriseRecommendationResult,
} from '../../types';

interface SurpriseRevealStageProps {
  result: SurpriseRecommendationResult;
  revealNonce: number;
  isDestinationSaved: (destId: string) => boolean;
  onGenerateItinerary: (item: SurpriseRecommendationItem) => void;
  onChooseAlternative: (item: SurpriseRecommendationItem) => void;
  onSurpriseAgain: () => void;
  onModifyPreferences: () => void;
  onViewDetails: (item: SurpriseRecommendationItem) => void;
  onToggleSave: (item: SurpriseRecommendationItem) => void;
  onQuickRelaxConstraint: (constraint: SurpriseConstraintFailure['constraint']) => void;
}

export function SurpriseRevealStage({
  result,
  revealNonce,
  isDestinationSaved,
  onGenerateItinerary,
  onChooseAlternative,
  onSurpriseAgain,
  onModifyPreferences,
  onViewDetails,
  onToggleSave,
  onQuickRelaxConstraint,
}: SurpriseRevealStageProps) {
  const {isReduced, isLightweight} = useMotionTier();

  // Failure Handling State (Tier 2 Budget-Fit Adaptations when Tier 1 Exact Match is empty)
  if (result.status === 'no_match' || !result.primary) {
    const budgetFit = result.budgetFitSuggestions ?? [];
    return (
      <div className="space-y-6">
        {budgetFit.length > 0 && (
          <GlassPanel
            variant="surface"
            goldBorder
            className="p-6 sm:p-8 space-y-5 aevyra-card-glow"
            role="region"
            aria-label="Smart budget-fit suggestions"
            data-testid="budget-fit-suggestions"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Smart Budget-Fit Adaptations · Estimates Only</span>
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                Adjusted Options to Fit Your Budget
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Full-duration catalog trips exceeded your exact budget, so Aevyra adapted shorter
                duration, backpacker-tier, and local-origin options.{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  Estimates only — not guaranteed achievable.
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {budgetFit.map((item) => {
                const d = item.destination;
                return (
                  <div
                    key={d.id}
                    className="rounded-2xl aevyra-glass-inner border border-[var(--glass-gold-border)] overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-40 w-full overflow-hidden">
                        <DestinationMedia
                          imageUrl={d.imageUrl}
                          illustrationVariant={d.illustrationVariant}
                          alt={`${d.name}, ${d.state}`}
                          className="w-full h-full object-cover"
                        />
                        <div
                          className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/28 to-transparent"
                          aria-hidden="true"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-3.5 text-white space-y-0.5">
                          {item.adjustmentLabel && (
                            <p className="text-[11px] font-semibold text-amber-200">
                              {item.adjustmentLabel}
                            </p>
                          )}
                          <h3 className="font-display text-xl font-semibold leading-tight">
                            {d.name}
                          </h3>
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-tabular text-sm font-semibold text-[var(--accent-text)]">
                            Est. ₹{item.estimatedBudgetRangeInr.min.toLocaleString('en-IN')} – ₹
                            {item.estimatedBudgetRangeInr.max.toLocaleString('en-IN')}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-amber-700 dark:text-amber-300">
                            isEstimate: {String(item.isEstimate ?? true)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Estimates only — not guaranteed achievable. {item.whyMatches[0] ?? ''}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Highlights: {item.topAttractions.slice(0, 3).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 pt-3 border-t border-[var(--glass-border-subtle)] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onGenerateItinerary(item)}
                        className="aevyra-gold-btn flex-1 min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Create Trip Draft</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onGenerateItinerary(item)}
                        className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        Open in Planner
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassPanel>
        )}

        <GlassPanel variant="surface" goldBorder className="p-6 sm:p-8 space-y-6 aevyra-card-glow" role="status" aria-live="polite">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl border border-amber-400/50 bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
              No Exact Full-Duration Match · Constraints Preserved
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Your Exact Constraints Filtered Out Full-Duration Destinations
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Aevyra never silently ignores your budget, trip length, travel distance, or excluded
              destinations. Use a budget-fit option above or modify your preferences below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {result.failures.map((fail, idx) => (
            <div
              key={`${fail.constraint}-${idx}`}
              className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5 text-xs"
            >
              <p className="font-semibold text-sm text-[var(--text-primary)]">{fail.title}</p>
              <p className="text-[var(--text-secondary)] leading-relaxed">{fail.detail}</p>
              <p className="text-[var(--accent-text)] font-medium">{fail.suggestion}</p>
              <button
                type="button"
                onClick={() => onQuickRelaxConstraint(fail.constraint)}
                 className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] border border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                {fail.constraint === 'budget'
                  ? 'Edit budget or trip length'
                  : fail.constraint === 'duration'
                    ? 'Set Duration to 4 Days'
                    : fail.constraint === 'distance'
                      ? 'Set Distance to Anywhere in India'
                      : fail.constraint === 'excluded'
                        ? 'Include Previously Visited Places'
                        : 'Adjust Preferences'}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--glass-border-subtle)]">
          <button
            type="button"
            onClick={onModifyPreferences}
            className="aevyra-gold-btn min-h-[46px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Modify Preferences</span>
          </button>
        </div>
      </GlassPanel>
      </div>
    );
  }

  const primary = result.primary;
  const dest = primary.destination;
  const saved = isDestinationSaved(dest.id);

  return (
    <div className="space-y-8">
      {/* Immersive Signature Cinematic Destination Reveal (~760ms total, immediately interactive) */}
      <motion.div
        key={`${dest.id}-${revealNonce}`}
        initial={isReduced ? false : {opacity: 0, y: 16, scale: 0.985}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={
          isReduced
            ? {duration: 0}
            : {duration: isLightweight ? 0.3 : 0.46, ease: MOTION_EASE.outExpo}
        }
      >
        <GlassPanel variant="surface" goldBorder className="p-0 overflow-hidden aevyra-card-glow">
          {/* Step 1–3: Full-bleed Hero Destination Photograph + Ambient Horizon Lighting + Title */}
          <div className="relative h-80 sm:h-[420px] w-full overflow-hidden group">
            <motion.div
              initial={isReduced ? false : {scale: isLightweight ? 1.02 : 1.06, opacity: 0.5}}
              animate={{scale: 1, opacity: 1}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: isLightweight ? 0.34 : 0.62, ease: MOTION_EASE.outExpo}
              }
              className="w-full h-full"
            >
              <DestinationMedia
                imageUrl={dest.imageUrl}
                illustrationVariant={dest.illustrationVariant}
                alt={`${dest.name}, ${dest.state}`}
                className={
                  isReduced
                    ? 'w-full h-full object-cover'
                    : 'w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105'
                }
              />
            </motion.div>

            <div
              className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/30 to-slate-950/15"
              aria-hidden="true"
            />

            {/* Ambient horizon lighting bloom synced to palette */}
            <motion.div
              initial={isReduced ? false : {opacity: 0}}
              animate={{opacity: 0.85}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.52, delay: isLightweight ? 0 : 0.08, ease: MOTION_EASE.outExpo}
              }
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(ellipse 68% 54% at 82% 16%, var(--ambient-orb-1) 0%, transparent 72%)',
              }}
              aria-hidden="true"
            />

            {/* Top Unboxed Metadata Strip */}
            <motion.div
              initial={isReduced ? false : {opacity: 0, y: -6}}
              animate={{opacity: 1, y: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.36, delay: isLightweight ? 0 : 0.12, ease: MOTION_EASE.outExpo}
              }
              className="absolute inset-x-0 top-0 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-2 text-xs text-white"
            >
                 <span className="font-semibold tracking-[0.14em] uppercase text-[var(--accent-text)] drop-shadow">
                Your Surprise Match · {dest.region} India
              </span>
              <span className="font-mono-tabular text-white/88 drop-shadow">
                {primary.sourceLabel}
              </span>
            </motion.div>

            {/* Bottom Title & Tagline */}
            <motion.div
              initial={isReduced ? false : {opacity: 0, y: 14}}
              animate={{opacity: 1, y: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.44, delay: isLightweight ? 0.04 : 0.16, ease: MOTION_EASE.outExpo}
              }
              className="absolute inset-x-0 bottom-0 p-5 sm:p-8 space-y-2"
            >
              <p className="text-xs sm:text-sm text-white/90 flex flex-wrap items-center gap-2">
                <span>{dest.state}</span>
                <span aria-hidden="true">·</span>
                <span>{dest.category}</span>
                <span aria-hidden="true">·</span>
                <span>Best Season: {dest.bestSeason}</span>
                {primary.straightLineDistanceKm !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      ~{primary.straightLineDistanceKm.toLocaleString('en-IN')} km straight-line
                    </span>
                  </>
                )}
              </p>
              <h2 className="font-display text-4xl sm:text-5xl font-semibold text-white leading-tight [text-wrap:balance] drop-shadow">
                {dest.name}
              </h2>
              <p className="text-sm sm:text-base text-white/92 max-w-2xl leading-relaxed">
                {dest.tagline}
              </p>
            </motion.div>
          </div>

          {/* Step 4–6: Structured Reveal Details */}
          <div className="p-5 sm:p-8 space-y-6">
            {result.exhaustedPool && (
               <div className="rounded-xl bg-[var(--surface-selected)] border border-[var(--glass-border-strong)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
                You have cycled through all {result.totalEligibleCount} eligible catalog matches for
                these constraints — restarting from your highest-ranked destination.
              </div>
            )}

            {/* Key Metrics Strip — Duration, Budget & Terrain */}
            <motion.div
              initial={isReduced ? false : {opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.38, delay: isLightweight ? 0.06 : 0.24, ease: MOTION_EASE.outExpo}
              }
              className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--glass-border-subtle)] rounded-[var(--radius-md)] aevyra-glass-inner text-xs"
            >
              <div className="p-4">
                <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Recommended Duration</span>
                </span>
                <p className="font-display text-2xl font-bold font-mono-tabular text-[var(--text-primary)] mt-1">
                  {primary.recommendedDaysRange}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Best window: {dest.bestSeason}
                </p>
              </div>

              <div className="p-4">
                <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Estimated Budget Range</span>
                </span>
                <p className="font-display text-2xl font-bold font-mono-tabular text-[var(--accent-text)] mt-1">
                  ₹{primary.estimatedBudgetRangeInr.min.toLocaleString('en-IN')} – ₹
                  {primary.estimatedBudgetRangeInr.max.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {primary.estimatedBudgetRangeInr.basisNote}
                </p>
              </div>

              <div className="p-4">
                <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Elevation &amp; Terrain</span>
                </span>
                <p className="font-display text-2xl font-bold font-mono-tabular text-[var(--text-primary)] mt-1">
                  {dest.elevationLabel}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {dest.category} · {dest.region} India
                </p>
              </div>
            </motion.div>

            {/* Why It Matches + Suggested Experience + Top Attractions */}
            <motion.div
              initial={isReduced ? false : {opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.4, delay: isLightweight ? 0.08 : 0.32, ease: MOTION_EASE.outExpo}
              }
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-2.5">
                  <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    Why {dest.name} Matches Your Preferences
                  </h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-[var(--text-secondary)]">
                    {primary.whyMatches.map((reason, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2
                          className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2 pt-4 border-t border-[var(--glass-border-subtle)]">
                  <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    Suggested Travel Experience
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {primary.suggestedExperience}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-[var(--radius-md)] aevyra-glass-inner p-4 space-y-2.5">
                  <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Top Attractions
                  </h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-[var(--text-secondary)]">
                    {primary.topAttractions.map((spot) => (
                      <li key={spot} className="flex items-center gap-2">
                        <MapPin
                          className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{spot}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-[var(--radius-md)] border border-amber-400/40 bg-amber-500/8 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Relevant Limitations &amp; Notes</span>
                  </h3>
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {primary.limitations.map((lim, idx) => (
                      <li key={idx}>· {lim}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>

            {/* Primary & Secondary Action Bar (Immediately interactive) */}
            <motion.div
              initial={isReduced ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={
                isReduced
                  ? {duration: 0}
                  : {duration: 0.36, delay: isLightweight ? 0.1 : 0.38, ease: MOTION_EASE.outExpo}
              }
              className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-[var(--glass-border-subtle)]"
            >
              <button
                type="button"
                onClick={() => onGenerateItinerary(primary)}
                 className="aevyra-gold-btn min-h-[48px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Generate Itinerary</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onSurpriseAgain}
                 className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] border border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Surprise Me Again</span>
              </button>

              <button
                type="button"
                onClick={() => onViewDetails(primary)}
                 className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs sm:text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Info className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>View Destination Details</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleSave(primary)}
                aria-pressed={saved}
                 className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs sm:text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {saved ? (
                  <BookmarkCheck className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                ) : (
                  <Bookmark className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                )}
                <span>{saved ? 'Saved' : 'Save Recommendation'}</span>
              </button>

              <button
                type="button"
                onClick={onModifyPreferences}
                 className="min-h-[48px] px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs sm:text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                <span>Modify Preferences</span>
              </button>
            </motion.div>
          </div>
        </GlassPanel>
      </motion.div>

      {/* Alternative Recommendations (Up to 3 suitable alternatives) */}
      {result.alternatives.length > 0 && (
        <MotionReveal y={14}>
          <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Also Fits Your Constraints · {result.alternatives.length} Alternative{' '}
                {result.alternatives.length === 1 ? 'Match' : 'Matches'}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                Alternative Recommendations
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {result.alternatives.map((alt) => {
              const altDest = alt.destination;
              const altSaved = isDestinationSaved(altDest.id);
              return (
                <GlassPanel
                  key={altDest.id}
                  variant="surface"
                  goldBorder
                  className="p-0 overflow-hidden flex flex-col justify-between group"
                >
                  <div>
                    <div className="relative h-48 w-full overflow-hidden">
                      <DestinationMedia
                        imageUrl={altDest.imageUrl}
                        illustrationVariant={altDest.illustrationVariant}
                        alt={`${altDest.name}, ${altDest.state}`}
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-slate-950/86 via-slate-950/18 to-transparent"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                         <p className="text-[11px] text-[var(--accent-text)] font-medium">
                          {altDest.state} · {alt.recommendedDaysRange}
                        </p>
                        <h4 className="font-display text-2xl font-semibold leading-tight">
                          {altDest.name}
                        </h4>
                      </div>
                    </div>

                    <div className="p-4 space-y-3 text-xs">
                      <p className="text-[var(--text-secondary)] leading-relaxed">
                        {alt.whyMatches[0] || altDest.tagline}
                      </p>
                      <p className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                        Est. ₹{alt.estimatedBudgetRangeInr.min.toLocaleString('en-IN')} – ₹
                        {alt.estimatedBudgetRangeInr.max.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                        Highlights: {alt.topAttractions.slice(0, 3).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 pt-3 border-t border-[var(--glass-border-subtle)] space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onChooseAlternative(alt)}
                         className="flex-1 min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] border border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        Choose This Destination
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(alt)}
                        aria-label={altSaved ? `Unsave ${altDest.name}` : `Save ${altDest.name}`}
                         className="min-w-[44px] min-h-[44px] rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--accent-text)] cursor-pointer transition-colors"
                      >
                        {altSaved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onViewDetails(alt)}
                        className="text-[var(--text-secondary)] hover:text-[var(--accent-text)] font-medium underline underline-offset-4 cursor-pointer"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => onGenerateItinerary(alt)}
                        className="font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Generate Itinerary</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </GlassPanel>
              );
            })}
          </div>
        </section>
        </MotionReveal>
      )}
    </div>
  );
}

import {Link} from 'react-router-dom';
import {motion} from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  Compass,
  CreditCard,
  Image as ImageIcon,
  Lightbulb,
  Map,
  Navigation,
  Plus,
  Shuffle,
  Sparkles,
  Vote,
  Wallet,
} from 'lucide-react';
import {GlassPanel} from '../glass';
import {formatPaiseInr} from '../../services/budget/budgetSimulatorEngine';
import {useTheme} from '../../store/themeStore';
import type {BudgetRecommendation} from '../../types';

export interface ActivityFeedItem {
  id: string;
  title: string;
  detail: string;
  kind: 'expense' | 'memory' | 'poll' | 'trip';
  to: string;
}

export interface QuickActionsAndActivityPanelProps {
  selectedTripId?: string;
  hasActiveJourney: boolean;
  onLaunchJourney: () => void;
  budgetRecommendation: BudgetRecommendation | null;
  recentActivity: ActivityFeedItem[];
}

const ACTION_TILE_CLASS =
  'min-h-[44px] px-3 py-2.5 rounded-[var(--radius-md)] aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center gap-2.5 text-left text-xs font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

export function QuickActionsAndActivityPanel({
  selectedTripId,
  hasActiveJourney,
  onLaunchJourney,
  budgetRecommendation,
  recentActivity,
}: QuickActionsAndActivityPanelProps) {
  const {prefs} = useTheme();

  const planTripHref = selectedTripId
    ? `/plan?trip=${encodeURIComponent(selectedTripId)}`
    : '/plan';
  const expensesHref = selectedTripId
    ? `/expenses?trip=${encodeURIComponent(selectedTripId)}`
    : '/expenses';
  const collabHref = selectedTripId
    ? `/trips/${encodeURIComponent(selectedTripId)}/collaborate`
    : '/collaborate';

  return (
    <motion.div
      initial={prefs.reducedMotion ? false : {opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={prefs.reducedMotion ? {duration: 0} : {duration: 0.42, delay: 0.18, ease: [0.16, 1, 0.3, 1]}}
      className="lg:col-span-5 flex flex-col gap-5"
    >
      {/* Quick Travel Actions */}
      <GlassPanel variant="surface" className="space-y-3.5" aria-label="Quick Travel Actions">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)]">Workspace Shortcuts</p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            Quick Travel Actions
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Link to="/plan" className={ACTION_TILE_CLASS}>
            <Plus className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Plan New Trip</span>
          </Link>

          <Link to="/explore" className={ACTION_TILE_CLASS}>
            <Compass className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Explore Nearby</span>
          </Link>

          <Link to="/surprise" className={ACTION_TILE_CLASS}>
            <Shuffle className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Surprise Me</span>
          </Link>

          <Link to={planTripHref} className={ACTION_TILE_CLASS}>
            <Map className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Open Itinerary</span>
          </Link>

          <Link to={expensesHref} className={ACTION_TILE_CLASS}>
            <Wallet className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Manage Expenses</span>
          </Link>

          <Link to={collabHref} className={ACTION_TILE_CLASS}>
            <Vote className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
            <span className="truncate">Trip members</span>
          </Link>

          <button
            type="button"
            onClick={onLaunchJourney}
            className="min-h-[46px] px-3.5 py-2.5 rounded-[var(--radius-md)] border border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] hover:bg-[var(--glass-hover)] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center justify-between gap-2.5 text-left text-xs font-semibold text-[var(--text-primary)] cursor-pointer col-span-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Navigation className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {hasActiveJourney ? 'Resume Active Journey' : 'Start Active Journey'}
              </span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
          </button>
        </div>
      </GlassPanel>

      {/* AI Assistant Preview & Smart Budget Recommendation */}
      <GlassPanel variant="surface" className="space-y-3" aria-label="Travel Guidance and Recent Activity">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--accent-text)]">
              Local Guidance &amp; Feed
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
              Insights &amp; Recent Activity
            </h2>
          </div>
          <Link
            to="/assistant"
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Assistant</span>
          </Link>
        </div>

        {/* Real Budget Simulator Recommendation OR Offline AI Assistant Preview Banner */}
        {budgetRecommendation ? (
          <Link
            to={expensesHref}
            className="block rounded-[var(--radius-md)] bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] hover:border-[var(--glass-border-strong)] p-3.5 space-y-1 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--accent-text)] font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Budget Simulator Tip</span>
              </span>
              {budgetRecommendation.estimatedSavingsPaise > 0 && (
                <span className="font-mono-tabular">
                  Save ~{formatPaiseInr(budgetRecommendation.estimatedSavingsPaise)}
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {budgetRecommendation.title}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
              {budgetRecommendation.detail}
            </p>
          </Link>
        ) : (
          <Link
            to="/assistant"
            className="block rounded-[var(--radius-md)] bg-[var(--sidebar-active-bg)] border border-[var(--sidebar-active-border)] hover:border-[var(--glass-border-strong)] p-3.5 space-y-1 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-text)]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Travel Assistant (Offline Preview)</span>
            </span>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Explore sample route pacing for Manali, Ladakh acclimatization seasons, and INR budget splits.
            </p>
          </Link>
        )}

        {/* Recent Workspace Activity — clean hairline-divided list */}
        {recentActivity.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-2">
            No recent expenses or memories yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--glass-border-subtle)] border-t border-[var(--glass-border-subtle)]">
            {recentActivity.slice(0, 3).map((entry) => (
              <Link
                key={entry.id}
                to={entry.to}
                className="flex items-center justify-between gap-2.5 py-2.5 px-1 rounded-[var(--radius-sm)] hover:bg-[var(--glass-light)] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-[var(--radius-sm)] bg-[var(--glass-light)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                    {entry.kind === 'expense' ? (
                      <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : entry.kind === 'memory' ? (
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : entry.kind === 'poll' ? (
                      <Vote className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {entry.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">{entry.detail}</p>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </GlassPanel>
    </motion.div>
  );
}

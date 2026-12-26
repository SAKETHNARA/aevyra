import {Link} from 'react-router-dom';
import {Bookmark, Briefcase, CheckCircle2, Wallet} from 'lucide-react';
import {
  AnimatedCounter,
  GlassCard,
  GlassStaggerContainer,
  GlassStaggerItem,
} from '../glass';

export interface DashboardStatsStripProps {
  totalTrips: number;
  upcomingTripsCount: number;
  completedJourneysCount: number;
  totalActivities: number;
  completedActivities: number;
  totalDays: number;
  estimatedBudgetInr: number;
  actualLoggedInr: number;
  budgetUtilizationPct: number;
  savedCount: number;
  visitedCount: number;
  memoriesCount: number;
  selectedTripId?: string;
}

export function DashboardStatsStrip({
  totalTrips,
  upcomingTripsCount,
  completedJourneysCount,
  totalActivities,
  completedActivities,
  totalDays,
  estimatedBudgetInr,
  actualLoggedInr,
  budgetUtilizationPct,
  savedCount,
  visitedCount,
  memoriesCount,
  selectedTripId,
}: DashboardStatsStripProps) {
  const expensesHref = selectedTripId
    ? `/expenses?trip=${encodeURIComponent(selectedTripId)}`
    : '/expenses';
  const planHref = selectedTripId
    ? `/plan?trip=${encodeURIComponent(selectedTripId)}`
    : '/plan';

  const cards = [
    {
      id: 'trips',
      to: '/trips',
      label: 'Planned Trips',
      icon: Briefcase,
      value: totalTrips,
      prefix: '',
      formatIndian: false,
      context: `${upcomingTripsCount} upcoming · ${completedJourneysCount} completed`,
    },
    {
      id: 'activities',
      to: planHref,
      label: 'Itinerary Activities',
      icon: CheckCircle2,
      value: totalActivities,
      prefix: '',
      formatIndian: false,
      context: `${completedActivities} completed across ${totalDays} ${totalDays === 1 ? 'day' : 'days'}`,
    },
    {
      id: 'budget',
      to: expensesHref,
      label: 'Estimated Trip Cost',
      icon: Wallet,
      value: estimatedBudgetInr,
      prefix: '₹',
      formatIndian: true,
      context:
        actualLoggedInr > 0
          ? `Actual logged ₹${actualLoggedInr.toLocaleString('en-IN')} · ${budgetUtilizationPct}% of target`
          : `${budgetUtilizationPct}% of target · Simulated estimate`,
    },
    {
      id: 'saved',
      to: '/profile',
      label: 'Saved Destinations',
      icon: Bookmark,
      value: savedCount,
      prefix: '',
      formatIndian: false,
      context: `${visitedCount} visited · ${memoriesCount} memories`,
    },
  ];

  return (
    <GlassStaggerContainer className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <GlassStaggerItem key={card.id}>
            <Link
              to={card.to}
              className="block h-full rounded-[var(--radius-glass)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <GlassCard
                variant="surface"
                interactive
                className="p-4 sm:p-5 h-full flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {card.label}
                  </span>
                  <span className="w-8 h-8 rounded-[var(--radius-sm)] aevyra-glass-inner flex items-center justify-center text-[var(--accent-text)] shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p className="font-display text-3xl sm:text-[2rem] font-bold tracking-tight text-[var(--text-primary)] leading-none">
                    <AnimatedCounter
                      value={card.value}
                      prefix={card.prefix}
                      formatIndian={card.formatIndian}
                    />
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] leading-snug truncate">
                    {card.context}
                  </p>
                </div>
              </GlassCard>
            </Link>
          </GlassStaggerItem>
        );
      })}
    </GlassStaggerContainer>
  );
}

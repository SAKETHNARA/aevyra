import {useMemo, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {
  comparePlannedVsActual,
  simulateTripBudget,
} from '../../services/budget/budgetSimulatorEngine';
import {useItineraryStops} from '../../store/itineraryStore';
import {useBudgetSimulator} from '../../store/budgetStore';
import {useJourney} from '../../store/journeyStore';
import {useSavedDestinations} from '../../store/savedStore';
import {useCollaboration} from '../../store/collaborationStore';
import {DashboardHero} from './DashboardHero';
import {DashboardStatsStrip} from './DashboardStatsStrip';
import {UpcomingTripSpotlight} from './UpcomingTripSpotlight';
import {BudgetOverviewCard} from './BudgetOverviewCard';
import {ItineraryProgressPanel} from './ItineraryProgressPanel';
import {
  QuickActionsAndActivityPanel,
  type ActivityFeedItem,
} from './QuickActionsAndActivityPanel';
import {SavedAndRecommendedSection} from './SavedAndRecommendedSection';
import {MotionReveal} from '../../motion';

export function TravelCommandBento() {
  const navigate = useNavigate();
  const {trips: allTrips, activeTrip: current, setActiveTripId} = useItineraryStops();
  const trips = useMemo(() => allTrips.filter(t => !t.isSampleDemo && !t.isArchived &&
    !(t.id === 'trip-current-draft' && t.revision === 1)), [allTrips]);
  const activeTrip = trips.find(t => t.id === current?.id);
  const {getTripBudgetState} = useBudgetSimulator();
  const {
    sessions,
    activeJourneySession,
    expenses,
    memories: allMemories,
    getExpensesForTrip,
    getSessionForTrip,
  } = useJourney();
  const memories = useMemo(() => allMemories.filter(m => !m.isSampleDemo), [allMemories]);
  const {savedIds, visitedIds} = useSavedDestinations();
  const {getWorkspace} = useCollaboration();

  const [focusedTripId, setFocusedTripId] = useState<string>(
    activeJourneySession?.tripId ?? activeTrip?.id ?? trips[0]?.id ?? '',
  );

  const selectedTrip = useMemo(() => {
    return trips.find((t) => t.id === focusedTripId) ?? activeTrip ?? trips[0] ?? null;
  }, [trips, focusedTripId, activeTrip]);

  const activeJourneyTrip = useMemo(() => {
    if (!activeJourneySession) return null;
    return trips.find((t) => t.id === activeJourneySession.tripId) ?? null;
  }, [trips, activeJourneySession]);

  const explorerName = useMemo(() => {
    const organizer = selectedTrip?.members.find((m) => m.role === 'organizer');
    return organizer?.name?.trim() || 'Guest Explorer';
  }, [selectedTrip]);

  // Real aggregated workspace metrics across persisted local trips
  const workspaceTotals = useMemo(() => {
    let upcomingTripsCount = 0;
    let completedJourneysCount = 0;
    let totalActivities = 0;
    let completedActivities = 0;
    let totalDays = 0;

    for (const trip of trips) {
      const sess = sessions[trip.id];
      const isCompleted = trip.status === 'completed' || sess?.state === 'completed';
      if (isCompleted) {
        completedJourneysCount += 1;
      } else {
        upcomingTripsCount += 1;
      }

      totalDays += trip.days.length;
      for (const day of trip.days) {
        for (const act of day.activities) {
          totalActivities += 1;
          const runtimeStatus = sess?.activityStates?.[act.id]?.status;
          if (act.completed || runtimeStatus === 'completed') {
            completedActivities += 1;
          }
        }
      }
    }

    return {
      upcomingTripsCount,
      completedJourneysCount,
      totalActivities,
      completedActivities,
      totalDays,
    };
  }, [trips, sessions]);

  // Selected trip real itinerary, budget simulation, actual spend, collaboration, and journey metrics
  const selectedTripMetrics = useMemo(() => {
    if (!selectedTrip) return null;

    const session = getSessionForTrip(selectedTrip.id);
    const allActivities = selectedTrip.days.flatMap((d) => d.activities);
    const totalStops = allActivities.length;
    const completedStops = allActivities.filter((act) => {
      const runtimeStatus = session?.activityStates?.[act.id]?.status;
      return act.completed || runtimeStatus === 'completed';
    }).length;
    const progressPct = totalStops > 0 ? Math.round((completedStops / totalStops) * 100) : 0;

    const budgetState = getTripBudgetState(selectedTrip.id);
    const simulation = simulateTripBudget(budgetState.config);
    const tripExpenses = getExpensesForTrip(selectedTrip.id);
    const plannedVsActual = comparePlannedVsActual(
      simulation,
      tripExpenses,
      Math.max(1, selectedTrip.days.length),
    );
    const collabWs = getWorkspace(selectedTrip.id);

    return {
      totalStops,
      completedStops,
      progressPct,
      simulation,
      plannedVsActual,
      collabWs,
      session,
    };
  }, [selectedTrip, getSessionForTrip, getTripBudgetState, getExpensesForTrip, getWorkspace]);

  // Real workspace activity feed derived from polls, expenses, memories, and trips
  const recentActivity = useMemo<ActivityFeedItem[]>(() => {
    const feed: ActivityFeedItem[] = [];

    if (import.meta.env.VITE_ADVANCED_COLLABORATION === 'true' && selectedTrip && selectedTripMetrics) {
      const openPoll = selectedTripMetrics.collabWs.polls.find((p) => p.status === 'open');
      if (openPoll) {
        feed.push({
          id: `poll-${openPoll.id}`,
          title: openPoll.question,
          detail: `Open group poll · ${selectedTrip.title}`,
          kind: 'poll',
          to: `/trips/${encodeURIComponent(selectedTrip.id)}/collaborate?tab=voting`,
        });
      }
    }

    for (const exp of expenses.filter(e => !e.isSampleDemo).slice(0, 2)) {
      feed.push({
        id: `exp-${exp.id}`,
        title: `${exp.title} · ₹${exp.amountInr.toLocaleString('en-IN')}`,
        detail: `${exp.category} · Paid by ${exp.paidBy}`,
        kind: 'expense',
        to: exp.tripId ? `/expenses?trip=${encodeURIComponent(exp.tripId)}&tab=ledger` : '/expenses',
      });
    }

    for (const mem of memories.slice(0, 2)) {
      feed.push({
        id: `mem-${mem.id}`,
        title: mem.location,
        detail: `${mem.tripTitle} · Day ${mem.dayNumber}`,
        kind: 'memory',
        to: mem.tripId ? `/memories?trip=${encodeURIComponent(mem.tripId)}` : '/memories',
      });
    }

    if (feed.length < 3 && selectedTrip) {
      feed.push({
        id: `trip-${selectedTrip.id}`,
        title: `${selectedTrip.title} · continue planning`,
        detail: `${selectedTrip.days.length} days · ${selectedTrip.routeLabel}`,
        kind: 'trip',
        to: `/plan?trip=${encodeURIComponent(selectedTrip.id)}`,
      });
    }

    return feed.slice(0, 4);
  }, [selectedTrip, selectedTripMetrics, expenses, memories]);

  const handleSelectTrip = (tripId: string) => {
    setFocusedTripId(tripId);
    setActiveTripId(tripId);
  };

  const handleLaunchJourney = () => {
    if (!selectedTrip) {
      navigate('/journey');
      return;
    }
    setActiveTripId(selectedTrip.id);
    navigate(`/journey/${encodeURIComponent(selectedTrip.id)}`);
  };

  const estimatedBudgetInr = Math.round(
    (selectedTripMetrics?.simulation.totalEstimatedPaise ?? 0) / 100,
  );
  const actualLoggedInr = Math.round(
    (selectedTripMetrics?.plannedVsActual.totalActualPaise ?? 0) / 100,
  );
  const budgetUtilizationPct = selectedTripMetrics?.simulation.budgetUtilizationPercent ?? 0;
  const topRecommendation = selectedTripMetrics?.simulation.recommendations[0] ?? null;

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* 1. Compact Cinematic Welcome Hero + Quick Search */}
      <DashboardHero
        featuredTrip={selectedTrip}
        activeJourneySession={activeJourneySession}
        activeJourneyTrip={activeJourneyTrip}
        explorerName={explorerName}
        onStartFeaturedJourney={handleLaunchJourney}
      />

      {/* 2. Animated 4-Card Travel Statistics Strip (100% Real Workspace Data) */}
      <DashboardStatsStrip
        totalTrips={trips.length}
        upcomingTripsCount={workspaceTotals.upcomingTripsCount}
        completedJourneysCount={workspaceTotals.completedJourneysCount}
        totalActivities={workspaceTotals.totalActivities}
        completedActivities={workspaceTotals.completedActivities}
        totalDays={workspaceTotals.totalDays}
        estimatedBudgetInr={estimatedBudgetInr}
        actualLoggedInr={actualLoggedInr}
        budgetUtilizationPct={budgetUtilizationPct}
        savedCount={savedIds.length}
        visitedCount={visitedIds.length}
        memoriesCount={memories.length}
        selectedTripId={selectedTrip?.id}
      />

      {/* 3. Bento Row 1: Upcoming Trip Spotlight (7 cols) + Interactive Budget Overview (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <UpcomingTripSpotlight
          trips={trips}
          selectedTrip={selectedTrip}
          onSelectTrip={handleSelectTrip}
          completedStops={selectedTripMetrics?.completedStops ?? 0}
          totalStops={selectedTripMetrics?.totalStops ?? 0}
          progressPct={selectedTripMetrics?.progressPct ?? 0}
          estimatedBudgetInr={estimatedBudgetInr}
          collabWorkspace={selectedTripMetrics?.collabWs ?? null}
          journeySession={selectedTripMetrics?.session ?? null}
          onLaunchJourney={handleLaunchJourney}
        />

        <BudgetOverviewCard
          tripId={selectedTrip?.id}
          tripTitle={selectedTrip?.title}
          simulation={selectedTripMetrics?.simulation ?? null}
          plannedVsActual={selectedTripMetrics?.plannedVsActual ?? null}
        />
      </div>

      {/* 4. Bento Row 2: Itinerary Progress Panel (7 cols) + Quick Actions & Activity Feed (5 cols) */}
      <MotionReveal y={14}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <ItineraryProgressPanel
            selectedTrip={selectedTrip}
            journeySession={selectedTripMetrics?.session ?? null}
            completedStops={selectedTripMetrics?.completedStops ?? 0}
            totalStops={selectedTripMetrics?.totalStops ?? 0}
            progressPct={selectedTripMetrics?.progressPct ?? 0}
          />

          <QuickActionsAndActivityPanel
            selectedTripId={selectedTrip?.id}
            hasActiveJourney={Boolean(activeJourneySession)}
            onLaunchJourney={handleLaunchJourney}
            budgetRecommendation={topRecommendation}
            recentActivity={recentActivity}
          />
        </div>
      </MotionReveal>

      {/* 5. Cinematic Saved & Recommended Destinations + Curated Collections */}
      <MotionReveal y={16}>
        <SavedAndRecommendedSection />
      </MotionReveal>
    </div>
  );
}

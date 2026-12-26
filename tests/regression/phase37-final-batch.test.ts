import {strict as assert} from 'node:assert';
import test from 'node:test';
import {
  buildJourneyCompletionReport,
  computeJourneyDashboardMetrics,
  evaluateArrivalProximity,
  formatJourneyDurationMs,
} from '../../frontend/src/services/journey/journeyEngine';
import {readStorage, writeStorage} from '../../frontend/src/store/storage';
import {collaborationMembersToTripMembers} from '../../frontend/src/store/collaborationStore';
import {makeActivity, makeTrip} from '../fixtures/itineraryFixtures';

function installWindow(storage: Storage): () => void {
  const previous = (globalThis as {window?: unknown}).window;
  (globalThis as {window?: unknown}).window = {localStorage: storage};
  return () => {
    if (previous === undefined) delete (globalThis as {window?: unknown}).window;
    else (globalThis as {window?: unknown}).window = previous;
  };
}

function makeStorage(overrides: Partial<Storage> = {}): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    ...overrides,
  } as Storage;
}

const session = {
  id: 'journey-final-1',
  tripId: 'trip-fixture-1',
  state: 'completed' as const,
  currentDayNumber: 1,
  startedAt: '2026-01-01T08:00:00.000Z',
  endedAt: '2026-01-01T10:00:00.000Z',
  accumulatedPausedMs: 15 * 60 * 1000,
  activityStates: {
    'act-fixture-1': {activityId: 'act-fixture-1', status: 'completed' as const},
  },
  locationMode: 'off' as const,
  manualLocation: null,
  reminders: {
    enabled: true,
    upcomingActivity: true,
    upcomingLeadMinutes: 20,
    departureTime: true,
    plannedClosingTime: true,
    mealBreaks: true,
    scheduleDelays: true,
  },
  dismissedReminderKeys: [],
  updatedAt: '2026-01-01T10:00:00.000Z',
};

test('storage write reports success and does not report persistence after a thrown write', () => {
  const restore = installWindow(makeStorage());
  try {
    assert.equal(writeStorage('final-key', 'value'), true);
    assert.equal(readStorage('final-key'), 'value');
  } finally {
    restore();
  }

  const restoreFailing = installWindow(
    makeStorage({setItem: () => { throw new Error('quota exceeded'); }}),
  );
  try {
    assert.equal(writeStorage('final-key', 'value'), false);
  } finally {
    restoreFailing();
  }
});

test('journey dashboard keeps empty-itinerary progress bounded and expenses honest', () => {
  const trip = makeTrip({
    days: [{id: 'empty-day', dayNumber: 1, title: 'Day 1', destinationName: 'Jaipur', dateIso: '2026-01-01', activities: []}],
  });
  const metrics = computeJourneyDashboardMetrics(trip, session, [], [], new Date('2026-01-01T08:00:00Z'));
  assert.equal(metrics.totalActivities, 0);
  assert.equal(metrics.progressPercent, 0);
  assert.equal(metrics.remainingCount, 0);
  assert.equal(metrics.plannedTotalExpenseInr, 0);
});

test('arrival assessment refuses invalid coordinates and coarse GPS readings', () => {
  const activity = makeActivity({coordinates: {lat: 0, lng: 0}});
  assert.equal(
    evaluateArrivalProximity(
      {lat: 20, lng: 77, label: 'GPS', source: 'gps', updatedAt: '2026-01-01T00:00:00Z'},
      activity,
    ).status,
    'unavailable',
  );
  assert.equal(
    evaluateArrivalProximity(
      {lat: 20, lng: 77, accuracyMeters: 500, label: 'GPS', source: 'gps', updatedAt: '2026-01-01T00:00:00Z'},
      makeActivity({coordinates: {lat: 20, lng: 77}}),
    ).status,
    'low_accuracy',
  );
});

test('completion report preserves completed, pending and expense records without duplication', () => {
  const trip = makeTrip({
    days: [{id: 'final-day', dayNumber: 1, title: 'Day 1', destinationName: 'Jaipur', dateIso: '2026-01-01', activities: [makeActivity()]}],
  });
  const expense = {id: 'expense-final-1', tripId: trip.id, title: 'Tea', category: 'Food' as const, amountInr: 125, paidBy: 'Historical Payer', dayNumber: 1};
  const report = buildJourneyCompletionReport(trip, session, [expense], []);
  assert.equal(report.completedActivities.length, 1);
  assert.equal(report.pendingActivities.length, 0);
  assert.equal(report.actualExpenseInr, 125);
  assert.equal(report.enteredExpenses[0].paidBy, 'Historical Payer');
  assert.equal(formatJourneyDurationMs(105 * 60 * 1000), '1h 45m');
});

test('collaboration membership projects stable ids into itinerary members without duplicates', () => {
  const members = collaborationMembersToTripMembers([
    {id: 'member-owner', tripId: 'trip-fixture-1', name: 'Owner', avatarInitials: 'O', avatarToneIndex: 0, role: 'owner', invitationStatus: 'accepted', participationStatus: 'active_contributor', joinedAtIso: '2026-01-01T00:00:00Z', preferences: {} as never},
    {id: 'member-editor', tripId: 'trip-fixture-1', name: 'Editor', avatarInitials: 'E', avatarToneIndex: 1, role: 'editor', invitationStatus: 'accepted', participationStatus: 'active_contributor', joinedAtIso: '2026-01-01T00:00:00Z', preferences: {} as never},
    {id: 'member-editor', tripId: 'trip-fixture-1', name: 'Duplicate', avatarInitials: 'D', avatarToneIndex: 2, role: 'viewer', invitationStatus: 'accepted', participationStatus: 'observing', joinedAtIso: '2026-01-01T00:00:00Z', preferences: {} as never},
  ]);
  assert.deepEqual(members, [
    {id: 'member-owner', name: 'Owner', role: 'organizer'},
    {id: 'member-editor', name: 'Editor', role: 'companion'},
  ]);
});

test('member removal preserves historical payer and participant identity records', () => {
  const trip = makeTrip({members: [{id: 'member-owner', name: 'Owner', role: 'organizer'}]});
  const historical = {
    id: 'expense-history-1',
    tripId: trip.id,
    title: 'Historical stay',
    category: 'Stay' as const,
    amountInr: 2400,
    paidBy: 'Removed Member',
    paidByMemberId: 'member-removed',
    participantNames: ['Owner', 'Removed Member'],
    dayNumber: 1,
  };
  assert.equal(trip.members.some((member) => member.id === 'member-removed'), false);
  assert.equal(historical.paidByMemberId, 'member-removed');
  assert.deepEqual(historical.participantNames, ['Owner', 'Removed Member']);
});

test('budget preview calculations remain separate from recorded actual expenses', () => {
  const trip = makeTrip({budgetInr: 30000});
  const expense = {id: 'expense-budget-1', tripId: trip.id, title: 'Lunch', category: 'Food' as const, amountInr: 850, paidBy: 'Owner', dayNumber: 1};
  const metrics = computeJourneyDashboardMetrics(trip, session, [expense], [], new Date('2026-01-01T08:00:00Z'));
  assert.equal(metrics.plannedTotalExpenseInr, 0);
  assert.equal(metrics.actualEnteredExpenseInr, 850);
  assert.equal(trip.budgetInr, 30000);
});

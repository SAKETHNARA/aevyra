import {strict as assert} from 'node:assert';
import test from 'node:test';
import {computeExpenseSharesPaise} from '../../frontend/src/services/budget/budgetSimulatorEngine';
import {getActivityStatus} from '../../frontend/src/services/journey/journeyEngine';
import {evaluatePollResults, getRolePermissionMatrix} from '../../frontend/src/services/supabase/collaborationContracts';
import {makeActivity} from '../fixtures/itineraryFixtures';

test('equal expense splitting reconciles every paise deterministically', () => {
  const shares = computeExpenseSharesPaise(
    {
      id: 'expense-fixture-1',
      title: 'Tea',
      category: 'Food',
      amountInr: 100.01,
      paidBy: 'A',
      dayNumber: 1,
      splitMethod: 'equal',
      participantNames: ['A', 'B', 'C'],
    },
    ['A', 'B', 'C'],
  );

  assert.deepEqual(shares, {A: 3334, B: 3334, C: 3333});
  assert.equal(Object.values(shares).reduce((sum, value) => sum + value, 0), 10001);
});

test('journey status derives pending and completed states from itinerary activity data', () => {
  assert.equal(getActivityStatus(makeActivity()).status, 'pending');
  assert.equal(getActivityStatus(makeActivity({completed: true})).status, 'completed');
  assert.equal(
    getActivityStatus(makeActivity(), {['act-fixture-1']: {activityId: 'act-fixture-1', status: 'skipped'}}).status,
    'skipped',
  );
});

test('collaboration permissions preserve owner-only edit policy for editors and viewers', () => {
  const privacy = {
    viewerCanVote: false,
    viewerCanSuggest: false,
    editPolicy: 'owner_only' as const,
  };
  assert.equal(getRolePermissionMatrix('owner', privacy).canEditItinerary, true);
  assert.equal(getRolePermissionMatrix('editor', privacy).canEditItinerary, false);
  assert.equal(getRolePermissionMatrix('viewer', privacy).canEditItinerary, false);
});

test('single-choice poll evaluation counts a legacy voter only once', () => {
  const result = evaluatePollResults(
    {
      id: 'poll-fixture-1',
      tripId: 'trip-fixture-1',
      topic: 'destination',
      question: 'Choose one',
      mode: 'single',
      status: 'open',
      createdByMemberId: 'member-a',
      createdAtIso: '2026-01-01T00:00:00.000Z',
      options: [
        {id: 'option-a', label: 'A', voterMemberIds: ['member-a']},
        {id: 'option-b', label: 'B', voterMemberIds: ['member-a']},
      ],
    },
    2,
  );

  assert.equal(result.totalVotesCast, 1);
  assert.equal(result.options[0].voteCount, 1);
  assert.equal(result.options[1].voteCount, 0);
  assert.equal(result.options[0].percentage, 100);
});

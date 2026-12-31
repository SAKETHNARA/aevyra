import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {
  buildSurpriseDraftItinerary,
  defaultSurpriseProvider,
} from '../../frontend/src/services/surprise/surpriseRecommendationEngine';
import type {SurprisePreferences} from '../../frontend/src/types';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

const lowBudgetPrefs: SurprisePreferences = {
  startingLocation: 'Hyderabad',
  dateMode: 'days',
  startDate: '2027-01-10',
  endDate: '2027-01-13',
  numDays: 4,
  totalBudgetInr: 2500,
  travellers: 1,
  travellerType: 'Solo',
  transport: 'Train',
  maxDistanceKm: null,
  pace: 'Balanced',
  moods: ['Nature', 'Adventurous'],
  interests: ['Mountains & Passes'],
  foodPreference: 'Local Regional & Vegetarian',
  excludeVisited: false,
  excludedDestinationIds: [],
};

test('Surprise Me returns actionable budget-fit adaptations for Hyderabad · 4 days · ₹2,500 · Solo · Train', async () => {
  const result = await defaultSurpriseProvider.generateRecommendation(lowBudgetPrefs);

  // Strict Tier 1 contract stays honest (no false full-duration claim)
  assert.equal(result.status, 'no_match');
  assert.equal(result.matchTier, 'budget_fit_adapted');
  assert.ok(Array.isArray(result.budgetFitSuggestions));
  assert.ok(result.budgetFitSuggestions.length >= 2);

  // Every adapted option is explicitly labeled as an estimate with adjusted duration/tier
  for (const item of result.budgetFitSuggestions) {
    assert.equal(item.matchTier, 'budget_fit_adapted');
    assert.equal(item.isEstimate, true);
    assert.ok(item.adjustedDays && item.adjustedDays >= 1 && item.adjustedDays <= lowBudgetPrefs.numDays);
    assert.match(item.adjustmentLabel ?? '', /Adjusted to fit ₹2,500/);
    assert.match(item.estimatedBudgetRangeInr.basisNote, /Estimates only — not guaranteed achievable/);
    assert.ok(item.estimatedBudgetRangeInr.min <= lowBudgetPrefs.totalBudgetInr);
  }

  // Includes a local-origin explorer anchored to Hyderabad
  const localOption = result.budgetFitSuggestions.find((item) =>
    item.destination.id.startsWith('local-origin:hyderabad'),
  );
  assert.ok(localOption);
  assert.equal(localOption.adjustedDays, 2);

  // Draft itinerary built from an adapted catalog option respects adjustedDays and INR budget cap
  const catalogAdapted = result.budgetFitSuggestions.find(
    (item) => !item.destination.id.startsWith('local-origin:'),
  );
  assert.ok(catalogAdapted);
  const draft = buildSurpriseDraftItinerary(catalogAdapted, lowBudgetPrefs);
  assert.equal(draft.days.length, catalogAdapted.adjustedDays);
  assert.equal(draft.budgetInr, 2500);
});

test('SurpriseRevealStage renders budget-fit cards with Create Trip Draft, Open in Planner, and estimate labels', () => {
  const reveal = read('frontend/src/components/surprise/SurpriseRevealStage.tsx');
  assert.match(reveal, /data-testid="budget-fit-suggestions"/);
  assert.match(reveal, /Estimates only — not guaranteed achievable/);
  assert.match(reveal, /Create Trip Draft/);
  assert.match(reveal, /Open in Planner/);
  assert.match(reveal, /Modify Preferences/);
  assert.match(reveal, /min-h-\[44px\]/);
});

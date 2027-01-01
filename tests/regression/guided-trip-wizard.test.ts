import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';

const projectRoot = process.cwd();
const read = (relativePath: string): string => readFileSync(resolve(projectRoot, relativePath), 'utf8');

test('4-step Guided Trip Wizard wires Steps 1-4, GPS fallback, Suggest Places, Build My Itinerary, and Edit Trip Setup', () => {
  const wizard = read('frontend/src/components/itinerary/GroundedPlannerPanel.tsx');
  const planPage = read('frontend/src/pages/PlanTripPage.tsx');

  // Default open when empty/0 stops; collapsible via "Edit Trip Setup"
  assert.match(planPage, /hasExistingStops=\{Boolean\(activeTrip && activeTrip\.days\.some/);
  assert.match(planPage, /initialOrigin=\{activeTrip \? form\.startingLocation : ''\}/);
  assert.match(wizard, /useState\(!hasExistingStops\)/);
  assert.match(wizard, /Edit Trip Setup/);

  // Exact 4 steps
  assert.match(wizard, /Start & Basics/);
  assert.match(wizard, /Destinations & Style/);
  assert.match(wizard, /AI Location Suggestions/);
  assert.match(wizard, /Full Itinerary/);
  assert.match(wizard, /data-testid="wizard-step-1"/);
  assert.match(wizard, /data-testid="wizard-step-2"/);
  assert.match(wizard, /data-testid="wizard-step-3"/);
  assert.match(wizard, /data-testid="wizard-step-4"/);

  // Step 1 GPS capture, Destination field & Swap button
  assert.match(wizard, /Use My GPS/);
  assert.match(wizard, /id="wizard-destination"/);
  assert.match(wizard, /Swap current location and destination/);
  assert.match(wizard, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(wizard, /PERMISSION_DENIED/);
  assert.match(wizard, /Location permission was denied/);

  // New Blank Trip creates a clean "New Trip" (never copies previous trip name) and focuses wizard Step 1
  assert.match(planPage, /title:\s*'New Trip'/);
  assert.match(planPage, /startingLocation:\s*''/);
  assert.match(planPage, /destinations:\s*\[\]/);
  assert.match(planPage, /setBlankWizardFocusNonce\(\(n\) => n \+ 1\)/);
  assert.match(planPage, /focusWizardNonce=\{blankWizardFocusNonce\}/);
  assert.match(wizard, /scrollIntoView\(\{behavior:\s*'smooth',\s*block:\s*'start'\}\)/);

  // Step 2 multi-stop destinations & optional INR budget
  assert.match(wizard, /Primary Next Destination/);
  assert.match(wizard, /extraDestinations/);
  assert.match(wizard, /INTEREST_CHIPS/);
  assert.match(wizard, /Unavailable \(never ₹0\)/);

  // Step 3 Suggest Places via discoverTripCandidates + checkable cards + quick custom stop
  assert.match(wizard, /Suggest Places/);
  assert.match(wizard, /discoverTripCandidates/);
  assert.match(wizard, /role="checkbox"/);
  assert.match(wizard, /\+ Add Custom Stop/);

  // Step 4 Build My Itinerary via generateGroundedItinerary + Stage6BudgetPanel
  assert.match(wizard, /Build My Itinerary/);
  assert.match(wizard, /generateGroundedItinerary/);
  assert.match(wizard, /runGroundedAiAutoPlan/);
  assert.match(wizard, /<Stage6BudgetPanel/);
  assert.match(wizard, /Estimates only — not guaranteed achievable/);
  assert.match(wizard, /min-h-\[44px\]/);
});

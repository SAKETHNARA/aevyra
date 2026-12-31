# Phase 3.7 Batch 1 Regression Test Plan

## Architecture

Tests use Node.js 24's built-in `node:test` runner. Existing project dependencies are reused; no test dependency was installed. `tests/run-tests.mjs` bundles TypeScript test entrypoints with the already-installed `esbuild`, using data-URL loaders for Vite image imports, then invokes `node --test` on the isolated bundles.

## Structure

- `tests/fixtures/itineraryFixtures.ts` — deterministic synthetic trip/activity fixtures.
- `tests/regression/phase37-place-identifiers.test.ts` — place ID and candidate mapping regressions.
- `tests/regression/phase37-itinerary-integrity.test.ts` — dates, duration, scheduling, overlap, duplicates, lock/mandatory behavior.
- `tests/regression/phase37-foundation-contracts.test.ts` — paise splitting, journey status, collaboration permission contracts.
- `tests/regression/phase37-financial-integrity.test.ts` — exact paise allocation, historical payer/settlement conservation, budget safety, and petrol/EV formulas.
- `tests/regression/phase37-final-batch.test.ts` — storage write outcome, empty-journey progress, GPS coordinate/accuracy safety, completion summaries and historical expense preservation.
- `tests/run-tests.mjs` — dependency-free test orchestration using installed tooling.

## Commands

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Baseline and final results

- Initial baseline before Batch 1 edits: lint passed; build passed with the existing large `vendor-three` chunk warning; no test script existed.
- Initial regression reproduction after the test foundation: 9 passed, 3 failed. The three failures reproduced P37-001; none were hidden or weakened.
- Post-fix targeted and final suite: 15 passed, 0 failed, 0 skipped.
- Batch 2 collaboration addition: 1 new regression case for cross-option duplicate voters; passed.
- Batch 2 financial additions: 7 new invariant cases; passed.
- Final Batch 2 suite: 23 passed, 0 failed, 0 skipped, 0 expected failures.
- Final combined batch suite: 27 passed, 0 failed, 0 skipped, 0 expected failures.
- Final lint: passed (`tsc --noEmit`).
- Final build: passed; existing large `vendor-three` warning only.

## Coverage and limitations

Tests execute actual production pure functions. They do not claim React component rendering, browser storage behavior, drag/touch interaction, GPS permission behavior, live external providers, or browser refresh recovery. Those cases require the manual checklist in the Batch 1 report.

Batch 2 additionally does not claim backend authorization, cross-device invitation acceptance, stable identity recovery for legacy display-name-only expense records, or live payment/UPI behavior. These remain deferred architectural or integration work.

## Phase 3.7 final combined batch coverage

`tests/regression/phase37-final-batch.test.ts` exercises actual production functions for storage success/failure reporting, empty-itinerary progress bounds, invalid coordinates, coarse GPS handling, completion report classification, duration formatting and historical payer preservation. Browser-only GPS watcher cleanup, FileReader/canvas behavior, localStorage refresh recovery, route rendering, responsive navigation and fault-injection UX remain in the consolidated manual checklist. The runner uses only installed project tooling, performs no network requests, and never accesses real browser storage or user media.


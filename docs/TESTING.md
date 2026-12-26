# Aevyra testing and quality assurance

## Test architecture

The repository uses Node’s test runner through `tests/run-tests.mjs`. The runner loads the focused regression suites under `tests/regression/` and covers authentication, collaboration, Drive disconnect/reconnect, Drive key contracts, map discovery, Supabase contracts, itinerary integrity, financial calculations, place identifiers and final corrections.

The separate `tests/production-smoke.mjs` script starts the Express server in production mode with optional provider values blank and checks the SPA shell, security headers, local API error contracts and rate limiting.

## Commands

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
node tests/production-smoke.mjs
```

## Latest verified results

| Area | Result | Evidence |
| --- | --- | --- |
| Regression suite | **110/110 passed** (106 baseline + 4 restructuring checks) | `npm.cmd test` |
| TypeScript | **Passed** | `npm.cmd run lint` (`tsc --noEmit`) |
| Production build | **Passed** | `npm.cmd run build` |
| Responsive route samples | **63 passed** | Stage C browser run, 320–1920px |
| Remote database catalog | **235 required checks passed** | Owner-executed Stage B verification |
| Remote database failures | **0 required failures** | Owner-executed Stage B verification |
| Approximate record counts | **24 informational reviews** | Not integrity failures |
| Stage C owner checks | **17 passed** | Owner manual verification |
| Map quota fallback | **Passed** | Local browser event simulation |
| Production credential-pattern scan | **Passed** | Built `dist/` scan |

## Important automated workflows

- Safe internal auth redirect handling and Google OAuth callback contracts.
- Account-generation guards for logout/account switching and asynchronous cloud reads.
- Authenticated collaboration permissions and protected cloud repository writes.
- Drive disconnect metadata preservation, revocation reporting and same-account mapping reuse.
- Drive upload limits, bounded concurrency, OAuth state binding and token rotation contracts.
- Supabase migration contracts for ownership, RLS, deletion guards, reconciliation and restrictive foreign keys.
- Itinerary validation, schedule conflict detection, place identity mapping and bounded AI response validation.
- Exact paise splitting, settlements, budget simulation and finite zero-budget calculations.
- Storage failure honesty and retry-safe local/cloud persistence behavior.

## Browser and responsive coverage

The integrated Chromium-compatible browser loaded all declared routes, including the 404 fallback, and completed route smoke checks without an error boundary or lingering loader. Home, Explore, Plan, Trips, Memories, Expenses and Settings were sampled at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 pixels. No horizontal overflow was observed in the Stage C run.

The Stage D screenshots are authentic guest-safe local captures. They are visual evidence, not a substitute for browser certification.

## Manual and database verification

Stage B owner verification covered the required remote database objects, RLS, policies, RPCs, triggers, constraints, privileges, indexes and Realtime checks. Stage C owner verification covered authenticated and Drive-related workflows, map behavior and the website release checks. These actions are not automatically repeatable from this repository and no remote SQL is executed by the local test commands.

## Known untested or limited areas

- Firefox, Safari, iOS Safari and Android Chrome were not separately certified.
- Full screen-reader, keyboard-only, contrast and touch-device certification remains manual.
- Live Google Maps and Groq calls were not stress-tested; quotas and provider availability vary.
- Google Drive live operations require the owner’s account and were not mutated during Stage D screenshot capture.
- No performance score or coverage percentage is claimed.
- Three.js emits a non-blocking `THREE.Clock` deprecation warning.
- Vite reports a large Three.js vendor chunk; no unrelated performance refactor was introduced.
- Stage D restructuring checks verify frontend/backend/shared boundaries, root commands, root build output, server-only credential boundaries and publication rules.

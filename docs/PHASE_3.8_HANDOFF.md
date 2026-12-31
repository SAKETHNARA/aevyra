# Phase 3.8 Handoff

Phase 3.7 is complete within its approved frontend/local-storage scope. Phase 3.8 has not started.

Milestone 1 completed the local active-membership projection: persisted collaboration members now synchronize into itinerary trip members by stable ID, while historical financial, vote and media references remain unchanged. The remaining items below are backend-readiness and migration decisions, not unresolved local membership drift.

## Sources of truth today

- Itinerary and trip identity: `src/store/itineraryStore.tsx`.
- Journey sessions, expenses and memories: `src/store/journeyStore.tsx`.
- Collaboration membership, invitations, permissions and polls: `src/store/collaborationStore.tsx` plus `src/services/supabase/collaborationContracts.ts`.
- Budget scenarios: `src/store/budgetStore.tsx` and `src/services/budget/budgetSimulatorEngine.ts`.
- Saved destinations/reports/start location: `src/store/savedStore.tsx`.
- Preferences: theme, locale, notification and layout stores.
- Shared persistence helper: `src/store/storage.ts`; writes now report success/failure but stores remain independently owned.

## Issues to address in Phase 3.8

1. Define the backend canonical membership entity across itinerary, collaboration, expenses and memories. Legacy expenses may contain display-name-only payer/participant values; do not reinterpret ambiguous names automatically.
2. Decide how budget configuration synchronizes with trip membership and expense history without rewriting historical payer/member identities.
3. Define cross-store reference handling for deleted trips, deleted activities, orphaned journeys, memories and expenses. Preserve historical records until an explicit migration policy exists.
4. Define persistence ownership, write-status UX, schema versioning and non-destructive migrations before introducing shared backend state.
5. Preserve existing place IDs, activity IDs, journey IDs, expense IDs, memory IDs and member IDs through any migration.
6. Keep browser-local limitations explicit until authentication, authorization, Supabase, Drive, Maps, Gemini and native background GPS are approved and implemented.

## Required compatibility gate

Before any Phase 3.8 migration, keep all 27 current regression tests passing, rerun the place, itinerary, collaboration, financial, journey and storage suites, and manually validate the consolidated checklist in `PHASE_3.7_FINAL_BATCH_REPORT.md` using temporary data and an isolated browser profile.

# Aevyra Phase 3.2 Project Requirements

## Approved product direction

- Version 2 cinematic homepage at `/` (implemented in Phase 3.3).
- Version 3 Travel Command Centre at `/dashboard` (implemented in Phase 3.3).
- Unified premium glassmorphism, responsive desktop/tablet/mobile layouts, and one shared application state model.
- Five selectable palettes plus light, dark, and system appearance modes.
- Zero additional development cost; no paid APIs or external account setup.

## Implemented in Phase 3.2

- Isolated V3 foundation copied to `D:\Aevyra-Final`.
- V2 cinematic homepage integrated at `/` with lazy mountain scene and static fallback.
- V3 dashboard composition exposed at `/dashboard` without redesign.
- V3 routes and visual appearance preserved without the V2 homepage merge.
- Express backend, server-side API key boundary, validation, rate limiting, and clearly labelled map/demo fallbacks preserved.
- Error boundary added around route rendering and defensive storage wrappers applied to existing storage keys.
- npm is canonical; Bun lockfile archived under `docs/archive/bun.lock`.
- Localhost-only server binding and Windows-compatible cleanup script added.

## Planned, not implemented

- V2 cinematic homepage and interactive Himalayan mountain scene restoration.
- `/dashboard` route extraction and unified cross-page navigation.
- Trip membership and budget store consolidation.
- Supabase authentication/persistence, Google Drive OAuth, and server-side Gemini production integration.

## Constraints

Reference projects are read-only inputs. No Git initialization, deployment, private credentials, paid APIs, or unrelated redesign is permitted in Phase 3.2.

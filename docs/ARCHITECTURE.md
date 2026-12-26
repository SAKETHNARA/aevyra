# Aevyra Architecture

This document describes the architecture implemented in the project workspace. It excludes planned infrastructure, deployment services and unverified components.

## System overview

Aevyra is a React/Vite single-page application hosted by an Express server. Guest workflows are browser-local. When configured, the browser uses Supabase Auth and account-scoped repositories; server-only API routes handle AI, Google Drive and selected live place operations.

```mermaid
flowchart TB
  User[Traveller] --> SPA[React + TypeScript SPA]
  SPA --> Routes[React Router route tree]
  Routes --> Stores[Context stores and localStorage]
  SPA --> Maps[Map provider abstraction]
  Maps --> Vector[Curated Vector Map]
  Maps --> Google[Optional local Google Maps]
  SPA --> API[Express backend/src/server.ts]
  SPA --> Auth[Supabase Auth]
  Auth --> DB[(Supabase PostgreSQL + RLS + RPCs)]
  API --> DB
  API --> AI[Groq AI endpoints]
  API --> Drive[Google Drive OAuth/API]
  API --> Places[Live place endpoints + Wikipedia fallback]
```

## Frontend architecture

`frontend/src/App.tsx` composes providers and a lazy route tree. Routes include the cinematic homepage (`/`), Travel Command Centre (`/dashboard`), Explore, Surprise Me, Plan, Trips, Collaboration, Journey, Memories, Expenses, Assistant, Policies, Profile, Settings and authentication routes.

- `frontend/src/components/layout/`: desktop shell, mobile navigation, footer and shared chrome.
- `frontend/src/components/maps/`, `frontend/src/services/maps/`: map UI, provider abstraction, nearby discovery and place details.
- `frontend/src/components/itinerary/`, `frontend/src/components/places/`, `frontend/src/components/journey/`: planning and travel modules.
- `frontend/src/pages/`: route-level views.
- `frontend/src/store/`: auth, theme, locale, saved places, itinerary, budget, journey, collaboration and place-information contexts.
- `frontend/src/services/`: browser AI client, auth, budget, Drive client, itinerary, journey, maps, memories and Supabase boundaries.
- `frontend/src/data/`: curated India destinations and safe demonstration fixtures.
- `frontend/src/themes/` and `frontend/src/motion/`: design tokens, palettes and reduced-motion primitives.
- `shared/`: browser/server-safe Drive OAuth state and AI response validation contracts. No credentials, filesystem operations or privileged clients are placed here.

Route-level pages are lazy loaded. `GlassRouteFallback` provides a loading surface and the error boundary prevents a single render failure from taking down the shell.

## State and storage boundaries

Guest state is persisted in feature-specific browser storage keys. Authenticated account state is bound to the current Supabase user and guarded with account-generation checks so an old request cannot overwrite a newly selected account. Supported stores can load or synchronize through Supabase repositories after authentication.

Theme and locale remain local preferences. Settings distinguishes guest-local data from authenticated cloud synchronization.

## Authentication flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as AuthProvider
  participant A as Supabase Auth
  participant D as PostgreSQL/RLS
  B->>S: Sign in, register, Google OAuth or reset
  S->>A: Auth API call
  A-->>S: Session and user identity
  S->>D: Ensure/read profile under current identity
  D-->>S: Profile or controlled error
  S-->>B: Auth context and account generation
  B->>D: Repository request
  D-->>B: RLS-filtered data
```

OAuth callback destinations are restricted to safe internal paths. The auth store listens for session events, updates account identity generation and clears the previous identity on sign-out.

## Backend API boundaries

`backend/src/server.ts` runs Express, applies security headers, cache controls, JSON limits and an API rate limiter. Implemented routes include:

- `GET /api/ai/status` and `POST /api/ai/chat`.
- `GET /api/drive/status`, OAuth start/callback, trip-folder creation, file upload/list/read/delete and connection deletion.
- `POST /api/maps-grounding`, `/api/place-live-brief` and `/api/place-intelligence`.

The same process serves Vite middleware in development and `dist/` plus SPA fallback in production. `npm run preview` is frontend-only and does not provide these APIs.

## Database authorization model

The migrations define profiles, trips, days, activities, members, invitations, saved destinations, expenses, splits, budgets, polls, suggestions, history, journey sessions, memories, guest migrations, public shares and settlements. Later migrations add Drive storage, trip-deletion protection and transactional reconciliation.

Ownership is represented by `owner_id`; membership is represented by `trip_members`. RLS policies and security-definer functions such as `is_trip_owner`, `is_trip_member`, `is_trip_editor` and `trip_role` enforce access. Restrictive foreign keys preserve dependency integrity.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : owns
  AUTH_USERS ||--o{ TRIPS : owns
  TRIPS ||--o{ TRIP_DAYS : contains
  TRIP_DAYS ||--o{ TRIP_ACTIVITIES : contains
  TRIPS ||--o{ TRIP_MEMBERS : has
  TRIPS ||--o{ EXPENSES : records
  EXPENSES ||--o{ EXPENSE_SPLITS : allocates
  TRIPS ||--o{ MEMORIES : archives
  TRIPS ||--o{ JOURNEY_SESSIONS : tracks
  AUTH_USERS ||--o{ SAVED_DESTINATIONS : saves
```

## Transactional itinerary reconciliation

The repository compares local and cloud revisions. Equal revisions are read-only; a valid next revision calls the protected `reconcile_trip_snapshot` RPC. The RPC locks the trip, checks ownership, validates payload bounds and consistency, updates the authoritative snapshot and reconciles normalized days and activities while preserving stable activity identity. It does not delete unrelated expenses, memories, members or history.

```mermaid
sequenceDiagram
  participant I as Itinerary store
  participant R as Cloud repository
  participant P as PostgREST/RPC
  participant DB as PostgreSQL
  I->>R: Save local trip with expected revision
  R->>P: Read existing cloud trip
  alt Same revision
    P-->>R: Existing cloud id; no write
  else Next revision
    R->>P: reconcile_trip_snapshot(payload)
    P->>DB: Lock, authorize and validate
    P->>DB: Update snapshot and reconcile normalized data
    DB-->>P: New revision
    P-->>R: Success
  else Conflict or invalid payload
    P-->>R: Controlled failure
  end
  R-->>I: Cloud id, new revision or error
```

## Trip deletion and resurrection protection

Trip deletion is owner-bound and dependency-aware. The deletion RPC removes eligible trip-owned normalized records in a controlled order while preserving Drive objects by default. The deletion guard stores deleted local trip identities and `prevent_trip_resurrection` rejects stale or replayed inserts that would recreate a deleted identity.

## AI generation flow

```mermaid
sequenceDiagram
  participant U as Planner or Assistant UI
  participant C as Client AI service
  participant E as Express API
  participant G as Groq provider
  participant V as Response validator
  U->>C: Structured traveller request
  C->>E: POST /api/ai/chat
  E->>E: Validate size, mode and shape
  E->>G: Generate with server configuration
  G-->>E: Candidate response
  E-->>C: Sanitized response/status
  C->>V: Validate bounded itinerary structure
  V-->>U: Draft or honest error/offline state
```

AI output is not treated as verified live travel availability.

## Map provider selection

`frontend/src/services/maps/browserConfig.ts` and root `vite.config.ts` separate local Maps configuration from production. The Vector provider remains available without a key. Local development may expose `VITE_GOOGLE_MAPS_*` variables when explicitly enabled; production builds expose only intended public prefixes, so a Maps demo key is not embedded in the public bundle.

Quota or service failures show a user-facing fallback notice while curated map content remains usable. The Vector Map is India-focused and does not provide global live routing, traffic or universal place coverage.

## Google Drive authorization and media flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Express Drive routes
  participant O as Google OAuth
  participant DB as Supabase Drive tables
  participant F as Google Drive
  B->>E: Start OAuth with authenticated session
  E->>E: Create short-lived account-bound state
  E-->>B: Authorization URL
  B->>O: Consent and callback
  O-->>E: Authorization response
  E->>E: Validate state, identity and redirect
  E->>O: Exchange code server-side
  E->>DB: Store encrypted token metadata
  B->>E: Upload/list/delete request
  E->>DB: Verify account and mapping ownership
  E->>F: Authorized Drive operation
  F-->>E: File result
  E-->>B: Sanitized result
```

Drive client secrets, OAuth state secrets, encryption keys and tokens remain server-only. Disconnect removes stored connection credentials while preserving application metadata and Drive objects according to the completed Stage A behavior.

## Local-first behavior and security boundaries

Guest mode makes the portfolio demo usable without cloud setup, but browser-local data is device-local and is not a backup. Authenticated synchronization provides account-scoped persistence but depends on Supabase availability, RLS configuration and the migration sequence. Express rejects unknown API routes, applies no-store API cache headers, bounds request sizes, sanitizes errors and keeps privileged credentials outside the browser bundle.

## Design trade-offs

A single Express host keeps the personal project simple and ₹0-friendly, but static-only hosting cannot provide AI or Drive endpoints. A provider abstraction keeps the public map usable, but curated coordinates are less capable than live global mapping. Transactional reconciliation protects consistency, but requires approved database migrations. Three.js improves the visual portfolio presentation, while static and reduced-motion fallbacks protect constrained devices.

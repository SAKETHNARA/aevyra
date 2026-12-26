# Aevyra project overview

## Project idea

Aevyra is a travel discovery, itinerary planning and trip management application focused on Indian destinations. It gives travellers one workspace for destination research, personalized planning, budget simulation, group expense tracking and memory archiving.

## Problem statement

Travel planning is fragmented across map searches, notes, spreadsheets, chat messages and photo storage. Aevyra demonstrates how those workflows can be joined into a coherent product while remaining useful in a ₹0 guest-local mode.

## Target audience

Solo travellers, couples, families, friend groups and budget-conscious travellers exploring India.

## Main features

- Curated destination discovery and accessible Vector Map.
- Optional local Google Maps demo integration.
- Multi-day itinerary builder with schedule validation and deterministic optimization.
- AI-assisted planning through a server-side Groq integration when configured.
- INR budget simulator, road-trip calculations, group expenses and exact settlements.
- Active Journey Mode with foreground progress and optional GPS arrival checks.
- Memories interface with optional Google Drive OAuth media storage.
- Supabase authentication, RLS-protected cloud synchronization and collaboration contracts.
- Responsive themes, palettes, localization scaffolding and reduced-motion support.

## Architecture summary

React and TypeScript provide the SPA. Context stores coordinate browser-local and authenticated state. Express provides the server trust boundary for AI, Drive and live place routes. Supabase provides Auth and PostgreSQL with RLS and protected RPCs. The map abstraction selects the curated Vector Map by default and keeps local Google Maps optional.

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed diagrams and data flows.

## Engineering challenges

- Designing a useful guest mode without pretending that browser-local data is a cloud backup.
- Keeping server-only AI, OAuth and encryption credentials out of the browser bundle.
- Supporting a live-map demo while preserving a zero-cost public fallback.
- Validating itinerary revisions and normalized days/activities transactionally.
- Protecting ownership, membership and deletion behavior with database authorization.
- Handling asynchronous account changes without leaking one account’s data into another.
- Maintaining a cinematic visual experience with static and reduced-motion fallbacks.

## Security considerations

The project uses Supabase Auth, ownership-aware RLS, protected RPC functions, restrictive foreign keys, server-only credentials, account-bound Drive OAuth state, encrypted Drive token storage and sanitized API errors. Stage A and Stage B reports provide the completed security and database evidence. The project does not claim independent penetration testing or absolute security.

## Testing achievements

- 110/110 automated regression tests passed (106 baseline plus 4 focused restructuring checks).
- 235 required remote database checks passed with zero required failures.
- 63 responsive route/viewport samples passed from 320px to 1920px.
- 17 final Stage C owner checks passed.
- TypeScript lint and production build passed.
- Production bundle credential-pattern scan and map quota fallback simulation passed.

## Design decisions

- Curated Vector Map is the public default to preserve a ₹0 experience and avoid exposing a demo key.
- Optional providers are explicit so a missing key or quota does not make the core demo unusable.
- Express keeps secrets and provider calls outside the browser, at the cost of requiring a full-stack host for AI and Drive.
- RLS and protected RPCs keep authorization close to the data.
- Demonstration prices, schedules and editorial content are labelled rather than presented as live booking facts.

## Skills demonstrated

React, TypeScript, responsive UI development, component architecture, Vite, Tailwind CSS, Express API design, Supabase Auth, PostgreSQL, RLS, RPC authorization, state synchronization, AI integration, OAuth boundaries, Google Drive integration, error handling, regression testing, performance-aware lazy loading and technical documentation.

AI-assisted development tools were used during implementation and review. The project is not presented as having been manually authored line-by-line without tool assistance.

## Current limitations

Production map coverage is curated India data. Live travel information, AI output and Drive operations depend on optional services and quotas. Browser, accessibility and performance certification is limited to the documented checks. Android/Capacitor packaging, background tracking/notifications and further offline capabilities are deferred.

## Portfolio positioning

This project is appropriate for a frontend, React, JavaScript, TypeScript or entry-level full-stack portfolio. It demonstrates an end-to-end product foundation without claiming commercial customers, production traffic, business outcomes or invented professional experience.

## Author information

No owner-approved name, GitHub username, email, LinkedIn or personal-site details were supplied. Add those details only after approval.

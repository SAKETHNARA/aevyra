# Architecture Decisions

## D3.2-001 — Version 3 foundation

Use Version 3 as the implementation base because it contains the latest Travel Command Centre, Trip Planning Studio, feature modules, theme engine, map abstraction, and Express boundary. Keep V2 and the original project as read-only references.

## D3.2-002 — npm canonical package manager

Use npm on Windows 11 and Node.js 24. The copied Bun lockfile is archived rather than used as an installation authority. No force or legacy-peer-deps flags are permitted.

## D3.2-003 — Preserve storage schemas

Introduce a defensive storage utility without renaming keys or changing payload formats. This preserves guest migration behavior and avoids silently discarding existing local data.

## D3.2-004 — Error isolation at route boundary

Use the original React error boundary around lazy route rendering so an optional route or WebGL failure does not take down the application shell.

## D3.2-005 — Localhost by default

Bind the Express/Vite development integration to `127.0.0.1` and expose no unnecessary LAN listener during local validation.

## Deferred decisions

The `/dashboard` route move, V2 homepage integration, shared membership model, budget synchronization, Supabase schema, OAuth, and paid/live provider activation require a later approved phase.

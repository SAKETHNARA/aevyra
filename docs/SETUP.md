# Aevyra setup guide

This guide is for a clean local development checkout. It does not require Docker, WSL, local Supabase, paid services or remote SQL execution.

## Prerequisites

- Node.js 22+ is recommended; Stage D checks ran on Node.js 24.14.0.
- npm 11.9.0 was used for validation.
- A current browser.
- Optional: owner-managed Supabase, Groq, Google OAuth or local Google Maps demo configuration.

## Install dependencies

```powershell
npm install
```

## Safe environment setup

```powershell
Copy-Item .env.example .env.local
```

Only add credentials required for the local capability being tested. Keep server-only values out of `VITE_` variables and never commit `.env.local`. The public ₹0 configuration leaves optional provider keys blank and uses the curated Vector Map.

See [.env.example](../.env.example) for the sanitized variable names and comments.

## Start the application

```powershell
npm run dev
```

Open `http://127.0.0.1:3000`. This runs `backend/src/server.ts` through the root package script, injects Vite middleware and serves the API boundary. A frontend-only Vite preview is not equivalent because it does not provide the AI, place-information or Drive routes.

## Supabase setup for a fresh development project

1. Create or select an owner-approved Supabase project.
2. Configure the publishable URL/key and server values locally.
3. Apply `supabase/migrations/` in timestamp order in a new development database.
4. Use the owner-approved read-only database verification procedure separately; operational verification SQL is not part of the public publication manifest.
5. Confirm RLS, RPC, trigger, index and Realtime checks before using authenticated workflows.

Do not blindly reapply migrations to an existing database. Use the approved Stage B correction package and verification process. This repository does not execute remote SQL.

## Optional integrations

- **Groq:** add the server-side key and model, restart Express, then exercise AI in a low-volume local session.
- **Google Maps demo:** add a browser-restricted local key and explicitly enable live Maps; public builds should leave this disabled and use Vector Map.
- **Google Drive:** configure the owner-approved OAuth redirect and server-only secrets, then test with the owner’s manual reconnect procedure. Do not use private media in screenshots.

## Test and build commands

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
node tests/production-smoke.mjs
```

The production smoke test starts an isolated server process with optional AI/Supabase values blank, checks the SPA shell, security headers, local API error contracts and rate limiting, then terminates the process.

## Production-mode local run

```powershell
npm.cmd run build
$env:NODE_ENV = 'production'
npm.cmd start
```

`npm.cmd start` runs `backend/src/server.ts`, which serves `dist/` and the API boundary. Use `npm.cmd run preview` only to inspect the frontend bundle independently.

## Common setup errors

### Blank or unavailable AI response

Confirm the server-side Groq variables, restart the server and check the UI’s honest offline/quota message. Do not add a browser-exposed AI key.

### Live map is not shown

This is expected when local Maps is disabled or unconfigured. The curated Vector Map is the supported ₹0 fallback. Do not activate billing for the portfolio demo.

### Drive callback fails

Check the owner-approved redirect URI and server-only OAuth variables, then retry from a fresh authenticated session. Do not bypass OAuth state or ownership validation.

### Authenticated data is missing

Confirm Supabase URL/publishable configuration, current session and remote Stage B verification status. Guest-local data is device-local and is not automatically cloud data.

## Debugging guide

Use the final directory boundaries to narrow local failures:

| Symptom | First files to inspect |
| --- | --- |
| UI layout, component or route error | `frontend/src/pages/`, `frontend/src/components/`, `frontend/src/App.tsx` |
| Theme, responsive or visual regression | `frontend/src/index.css`, `frontend/src/themes/`, `frontend/src/components/layout/` |
| Map or itinerary behavior | `frontend/src/components/maps/`, `frontend/src/services/maps/`, `frontend/src/components/itinerary/` |
| API request, AI or Drive failure | `backend/src/server.ts`, `frontend/src/services/ai/`, `frontend/src/services/drive/` |
| Auth or synchronization failure | `frontend/src/store/authStore.tsx`, `frontend/src/services/supabase/`, `supabase/migrations/` |
| Shared contract mismatch | `shared/driveContracts.ts`, `shared/aiResponseValidation.ts` |
| Database permission or reconciliation failure | `supabase/migrations/` and the owner-approved remote verification procedure |
| Test, lint or build failure | `tests/`, `package.json`, `tsconfig.json`, `vite.config.ts` |

Keep server-only changes in `backend/`, browser-only changes in `frontend/` and browser/server-safe contracts in `shared/`. Do not move privileged clients, credentials or filesystem code into `shared/`.

## Known limitations

The public map is curated India data. Live routes, reviews, prices and AI responses depend on optional providers and quotas. Full browser compatibility, accessibility certification and deployment verification are recorded in [TESTING.md](TESTING.md).

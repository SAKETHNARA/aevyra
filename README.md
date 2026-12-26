# Aevyra

## The Art of Exploring

Aevyra is an India-focused travel discovery and trip-planning application. It combines curated destination exploration, itinerary planning, INR budget simulation, expense tracking, travel memories and optional authenticated cloud synchronization in one responsive React and Express application.

It is a portfolio project demonstrating practical frontend, full-stack and AI integration skills without requiring paid infrastructure.

## Why Aevyra exists

Planning a trip often means switching between destination research, maps, itinerary notes, budget spreadsheets and photo storage. Aevyra brings those workflows together so a traveller can discover destinations, inspect attractions, plan an itinerary, review a budget, manage expenses and preserve memories.

The public-cost default is curated Vector Map data and browser-local guest mode. Optional Supabase, Groq, Google Maps and Google Drive integrations are kept behind explicit configuration boundaries.

## Project highlights

- React 19 and TypeScript interface with a cinematic homepage and Travel Command Centre.
- Curated India destination catalog with search, categories, nearby corridors and an accessible Vector Map.
- Optional browser-restricted Google Maps demo mode for local development; production-safe builds use the Vector Map fallback.
- Multi-day itinerary builder with timing checks, duplicate detection and deterministic optimization.
- INR budget simulator, road-trip calculator, planned-vs-actual expenses and paise-exact group settlement math.
- Active Journey Mode with foreground progress, delay/skip proposals and optional GPS arrival checks.
- Supabase authentication and PostgreSQL synchronization with RLS, protected RPCs and transactional reconciliation.
- Google Drive OAuth/media integration with server-only token handling and ownership checks.
- Guest-local state, account-bound synchronization guards, error boundaries, lazy routes and reduced-motion controls.

## Screenshots

These are authentic local captures of the guest-safe demonstration application. They do not contain credentials, private account information or private media.

| View | Capture |
| --- | --- |
| Homepage | ![Aevyra homepage](docs/screenshots/homepage-desktop.webp) |
| Explore and Vector Map | ![Explore destinations](docs/screenshots/explore-destinations.webp) |
| Itinerary planner | ![Itinerary planner](docs/screenshots/itinerary-planner.webp) |
| Expenses and budget | ![Expenses](docs/screenshots/expenses.webp) |
| Memories | ![Memories](docs/screenshots/memories.webp) |
| Settings and theme preferences | ![Settings](docs/screenshots/settings-light.webp) |
| Dark theme | ![Aevyra dark theme](docs/screenshots/homepage-dark.webp) |
| Explore mobile viewport | ![Explore mobile viewport](docs/screenshots/explore-mobile.webp) |
| Dashboard mobile viewport | ![Dashboard mobile viewport](docs/screenshots/dashboard-mobile.webp) |

## Features

### Destination discovery and maps

- Curated Indian destinations with region, terrain, elevation, season and demonstration cost context.
- Search, terrain filters, saved destinations, featured collections and nearby curated corridors.
- Place Information Panel with overview, visit, travel, nearby and review sections.
- `IMapProvider` abstraction with `OpenVectorIndiaMapProvider` as the zero-cost public fallback.
- Optional local Google Maps JavaScript mode; production Vite configuration does not expose the demo key.

### AI itinerary assistance

The planner supports structured itinerary drafts and deterministic client-side validation. The Express server exposes AI endpoints using the configured Groq provider when a server-side key is available. Offline or unavailable-provider states are reported honestly and sample assistant content is labelled as demonstration data.

### Trips, collaboration and journey mode

Multi-day trips support activities, timing, locking, reordering, schedule review and Active Journey Mode. Guest workspaces use browser-local persistence; authenticated accounts can synchronize supported data through Supabase. Collaboration pages support owner/editor/viewer permissions where the account and project are configured.

### Budgets, expenses and memories

The application includes eleven INR expense categories, travel styles, emergency reserve, road-trip calculations, planned-vs-actual views, exact paise splitting and settlement suggestions. Memories provide browser-local previews and optional authenticated Google Drive storage for owner-authorized media.

### Authentication, themes and responsive design

Supabase email/password and Google OAuth flows are available when configured. Safe callback destinations and account-generation guards prevent stale account data from crossing sessions. Five palettes, Light/Dark/System modes, English/Hindi/Telugu localization scaffolding, reduced motion and static visual fallbacks are included.

## Technology stack

| Technology | Purpose | Location |
| --- | --- | --- |
| React 19 | Component-based UI and route views | `frontend/src/` |
| TypeScript | Application, service and server contracts | `frontend/src/`, `backend/src/`, `shared/`, `tests/` |
| Vite 8 | Development server and production bundle | `vite.config.ts` |
| Tailwind CSS v4 | Utility styling and design tokens | `frontend/src/index.css`, `frontend/src/themes/` |
| React Router | SPA routing | `frontend/src/App.tsx` |
| Motion | Reduced-motion-aware animation | `frontend/src/motion/` and components |
| Three.js / React Three Fiber | Optional Himalayan scene | `frontend/src/components/three/` |
| Express | API boundary and SPA host | `backend/src/server.ts` |
| Supabase | Auth, PostgreSQL, RLS and Realtime | `frontend/src/services/supabase/`, `supabase/` |
| Groq via `@google/genai` | Optional server-side AI | `backend/src/server.ts`, `shared/aiResponseValidation.ts` |
| Google Maps JavaScript API | Optional local map demo | `frontend/src/services/maps/` |
| Google Drive API | Optional OAuth media storage | `frontend/src/services/drive/`, `backend/src/server.ts` |
| Node test runner | Regression and contract tests | `tests/run-tests.mjs` |

## System architecture

```mermaid
flowchart LR
  Browser[React + TypeScript browser app]
  Router[React Router routes]
  Stores[Context stores and localStorage]
  Maps[Map provider abstraction]
  Express[Express backend/src/server.ts]
  Supabase[Supabase Auth + PostgreSQL]
  AI[Groq AI endpoint]
  Drive[Google Drive OAuth/API]
  Vector[Curated Vector Map]
  Google[Local Google Maps demo]

  Browser --> Router
  Router --> Stores
  Browser --> Maps
  Maps --> Vector
  Maps --> Google
  Browser --> Express
  Express --> AI
  Express --> Drive
  Browser --> Supabase
  Express --> Supabase
```

More detailed diagrams and data-flow notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Free Cloudflare Pages and Render deployment settings, environment-variable boundaries and the split-origin verification checklist are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). A live deployment is not claimed until the owner completes the external verification steps there.

## Installation and local development

The project was validated with Node.js 24.14.0 and npm 11.9.0. Use a current Node.js LTS-compatible runtime. Docker, WSL, local Supabase and paid services are not required.

```powershell
# Clone after the owner creates the GitHub repository
git clone <approved-repository-url>
Set-Location aevyra
npm install
Copy-Item .env.example .env.local

# Full Express + Vite development runtime
npm run dev

# Checks
npm test
npm run lint
npm run build

# Optional production-mode local server after building
$env:NODE_ENV = 'production'
npm start

# Optional Vite-only preview of dist/
npm run preview
```

`npm run dev` and `npm start` run `backend/src/server.ts` through the root package scripts. The Express server provides AI, place-information and Drive API boundaries. `npm run preview` serves the Vite output but does not replace the backend.

For a fresh Supabase development project, apply `supabase/migrations/` in timestamp order and then run the read-only verification scripts. Do not blindly reapply migrations to an existing project; use the owner-approved Stage B procedure.

## Environment variables

The safe variable template is [.env.example](.env.example). It contains placeholders only. Never read, commit or publish `.env.local`.

| Variable | Scope | Required? | Purpose |
| --- | --- | --- | --- |
| `PORT`, `APP_URL` | Server | Optional | Express port and callback/base URL. |
| `VITE_SUPABASE_URL` | Browser/public | Optional for guest mode | Supabase project URL. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY` | Browser/public | Optional for guest mode | Publishable Supabase client key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Privileged operations | Never expose to Vite or the browser. |
| `GROQ_API_KEY`, `GROQ_MODEL` | Server | AI optional | Groq credential and model. |
| `VITE_GOOGLE_MAPS_API_KEY` | Local browser demo | Optional | Browser-restricted local Maps key only. Never use for public production. |
| `VITE_ENABLE_LIVE_MAPS`, `VITE_GOOGLE_MAPS_MAP_ID` | Local browser demo | Optional | Local live-map controls. |
| `VITE_GOOGLE_DRIVE_CLIENT_ID` | OAuth config | Optional | Drive OAuth client identifier. |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Server-only | Optional | Drive OAuth client secret. |
| `GOOGLE_DRIVE_REDIRECT_URI` | Server | Optional | Drive OAuth callback URL. |
| `DRIVE_OAUTH_STATE_SECRET` | Server-only | Optional | Short-lived OAuth state signing secret. |
| `DRIVE_TOKEN_ENCRYPTION_KEY` | Server-only | Optional | AES-256-GCM key for stored Drive tokens. |
| `TRUST_SINGLE_PROXY` | Server | Optional | Explicit single trusted proxy mode. |
| `VITE_ADVANCED_COLLABORATION` | Browser/public | Optional | Existing collaboration capability flag. |

Supabase publishable configuration is intended for the frontend. Service-role credentials, Groq credentials, OAuth client secrets, Drive encryption keys and access tokens must remain server-side. Production Vite configuration intentionally does not expose the Google Maps demo key.

## Database and security

The database design uses Supabase Auth identities, PostgreSQL ownership columns, RLS policies, protected RPC functions and restrictive foreign keys. Stage B verified the required remote catalog and authorization checks; this repository does not claim independent penetration testing or absolute security.

Key protections include authenticated account binding, owner/member/editor/viewer RLS, protected invitation and deletion RPCs, transactional itinerary reconciliation, deleted-trip resurrection guards, short-lived account-bound Drive OAuth state, server-only credentials and account-generation guards for asynchronous synchronization.

## Testing and quality assurance

The latest results are summarized in [docs/TESTING.md](docs/TESTING.md):

- **110/110** regression tests passed (106 baseline plus 4 focused restructuring checks).
- **235** required remote database verification checks passed, with zero required failures and 24 informational approximate-count reviews.
- **63** responsive route/viewport samples passed from 320px through 1920px.
- **17** final Stage C owner verification checks passed.
- TypeScript lint, production build, production credential-pattern scan and map quota fallback simulation passed.

Automated tests, database catalog verification and owner manual checks are separate evidence types. No browser certification, coverage percentage or independent security certification is claimed.

## Project structure

```text
frontend/src/        React pages, components, services, stores, themes and browser types
frontend/public/     Favicon and static public assets
frontend/index.html  Vite HTML entry point
backend/src/         Express API boundary and production SPA host
shared/              Browser/server-safe OAuth and AI validation contracts
supabase/migrations/ Timestamped PostgreSQL migrations
supabase/              Database migrations are the reviewed publication candidate; operational verification SQL remains owner-only
tests/               Regression, smoke and fixture files
docs/                Public technical, setup, testing and portfolio documentation
vite.config.ts       Root Vite configuration targeting frontend/
package.json         Root development, test, lint and build commands
```

## Engineering decisions and trade-offs

- **₹0 default:** guest-local storage and Vector Map keep the core demonstration usable without billing; optional providers introduce quotas and operational dependencies.
- **Provider abstraction:** local Google Maps can be demonstrated without making the public build dependent on a key.
- **Transactional synchronization:** revision checks and one-step reconciliation reduce lost updates but require the documented database sequence.
- **Server trust boundary:** AI and Drive secrets stay in Express, so static-only hosting cannot provide those server features alone.
- **Curated labels:** demonstration prices, schedules and editorial content are labelled rather than presented as live booking data.
- **Static visual fallbacks:** reduced-motion, software-GL and low-power devices retain a usable experience.

## Current limitations

Public production maps are curated Vector Map data rather than live global coverage. Live places, routes, prices, reviews and AI output depend on optional providers and free-tier quotas. Google Drive requires owner-approved OAuth configuration. Full screen-reader, contrast and cross-browser certification was not performed. Three.js reports a non-blocking `THREE.Clock` deprecation advisory and Vite reports a large Three.js vendor chunk. Android/Capacitor packaging, background GPS/notifications and advanced offline sync remain deferred.

## Future improvements

1. Add a real free deployment and verify the production Vector Map path.
2. Improve image compression and route chunking after measuring the deployed build.
3. Expand accessibility and cross-browser certification.
4. Evaluate Capacitor packaging only when the owner approves a later phase.

## Developer information

The repository owner is Saketh Nara on GitHub as [SAKETHNARA](https://github.com/SAKETHNARA). No additional personal contact details are published here.

## License

This project is licensed under the [MIT License](LICENSE). Third-party dependencies and assets remain subject to their respective licenses.

## Repository status

The approved public repository is available at [github.com/SAKETHNARA/aevyra](https://github.com/SAKETHNARA/aevyra) on the `main` branch. Stage E deployment is intentionally out of scope.

The owner-facing GitHub publication checklist and final restructuring report are maintained as ignored local release material; the publishable documentation set is listed above.

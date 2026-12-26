# Aevyra Free Deployment Guide

This guide describes the reviewed ₹0 deployment shape for the portfolio application. It does not contain credentials and it does not claim that a live deployment has been completed.

## Architecture

```mermaid
flowchart LR
  Browser[Cloudflare Pages\nReact/Vite static app]
  Api[Render Free Web Service\nExpress backend]
  Supabase[Supabase Auth/PostgreSQL]
  Groq[Groq API]
  Drive[Google Drive OAuth/API]

  Browser -->|HTTPS API calls| Api
  Browser -->|Auth client| Supabase
  Api --> Supabase
  Api --> Groq
  Api --> Drive
```

The frontend is static and uses the curated Vector Map in public production. The backend remains the server-only boundary for Groq and Google Drive credentials. The frontend must never receive a service-role key, Groq key, Drive client secret, OAuth state secret, token-encryption key or access token.

## Cloudflare Pages

Use the existing GitHub connection for `SAKETHNARA/aevyra`:

| Setting | Value |
| --- | --- |
| Project name | `aevyra` |
| Production branch | `main` |
| Root directory | repository root (`/`) |
| Framework/preset | Vite or manual configuration |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Plan | Free |
| Proposed URL | `https://aevyra-avs.pages.dev` |
| Functions/Workers | none required |

Set only browser-safe build variables in Pages:

| Variable | Value/policy |
| --- | --- |
| `VITE_API_BASE_URL` | exact Render HTTPS origin, for example `https://<service>.onrender.com`; no trailing path |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anonymous browser key |
| `VITE_ADVANCED_COLLABORATION` | existing non-secret feature flag, only if used |

Do not set `VITE_GOOGLE_MAPS_API_KEY` or `VITE_ENABLE_LIVE_MAPS` for the public portfolio build. The production Vite configuration exposes Google Maps only for local development, so the public provider remains Vector Map and does not require billing. `VITE_API_BASE_URL` is required for a production split-origin build; if it is missing, the app fails closed with a configuration error rather than calling localhost.

Cloudflare Pages supplies SPA fallback behavior for this Vite application when no matching asset or custom 404 is present. No `_redirects` file or Pages Function is required. Keep the repository root and output directory exactly as shown so `frontend/` is included in the build.

## Render backend

Create one **Web Service** from `SAKETHNARA/aevyra` after the owner is ready to deploy. Do not create a database or paid resource.

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Root directory | repository root (`/`) |
| Region | Singapore is the nearest listed Render region for India; use the owner’s preferred free region if different |
| Plan | Free |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/healthz` |
| `NODE_ENV` | `production` |
| `TRUST_SINGLE_PROXY` | `true` |
| `FRONTEND_ORIGIN` | `https://aevyra-avs.pages.dev` |
| `PORT` | leave to Render; the server reads `process.env.PORT` |

The server binds to `0.0.0.0` in production and returns `200` JSON from `/healthz`. CORS permits only the exact `FRONTEND_ORIGIN`; credentialed requests are not allowed from wildcard origins. Render’s service URL is not known until the owner creates the service. After it exists, use its exact origin in both `VITE_API_BASE_URL` on Pages and `GOOGLE_DRIVE_REDIRECT_URI` on Render.

Set these private Render variables without placing their values in the repository:

| Variable | Required for | Scope |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | authenticated backend operations | server configuration |
| `SUPABASE_SERVICE_ROLE_KEY` | privileged backend operations | server-only |
| `GROQ_API_KEY` | Groq AI routes | server-only |
| `GROQ_MODEL` | selected Groq model | server configuration |
| `VITE_GOOGLE_DRIVE_CLIENT_ID` | Drive OAuth client identifier | backend OAuth configuration |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Drive OAuth exchange | server-only |
| `GOOGLE_DRIVE_REDIRECT_URI` | Drive callback | `https://<service>.onrender.com/api/drive/oauth/callback` |
| `DRIVE_OAUTH_STATE_SECRET` | signed OAuth state | server-only |
| `DRIVE_TOKEN_ENCRYPTION_KEY` | encrypted Drive tokens | server-only |

`VITE_SUPABASE_PUBLISHABLE_KEY` or the existing `VITE_SUPABASE_ANON_KEY` may also be retained where the backend environment uses the same safe Supabase client configuration. Do not copy `.env.local` to Render or Pages.

## Supabase and OAuth allowlists

After the Pages origin is known, add these Supabase Auth URLs:

- Site URL: `https://aevyra-avs.pages.dev`
- `https://aevyra-avs.pages.dev/auth/callback`
- `https://aevyra-avs.pages.dev/reset-password`
- Retain local development URLs only when local testing is still required: `http://127.0.0.1:3000/auth/callback`, `http://127.0.0.1:3000/reset-password`, and equivalent `localhost` URLs.

Add the exact Render Drive callback to the existing Google OAuth client:

```text
https://<service>.onrender.com/api/drive/oauth/callback
```

Retain the local callback only if local Drive testing is still needed. Keep the existing `drive.file` scope and the application’s account/ownership validation. The Google OAuth callback is handled by Render, then the backend redirects to the Pages Memories route.

## Supported behavior and limitations

- Vector Map, curated destinations, destination markers, curated nearby attractions and itinerary integration remain available without a Maps key.
- Google Maps is a local-only optional demo path. It is not required for the public build and should not be enabled for the portfolio deployment.
- Groq and Google Drive are optional backend integrations and depend on free-tier availability, correct allowlists and secrets.
- Render Free services may sleep after inactivity and can take about a minute to wake. Their filesystem is ephemeral; Aevyra stores durable records in Supabase and Drive rather than relying on local Render files.
- Render free usage is bounded. Keep a zero spend limit, do not add a payment method, and monitor included usage. If the free quota is exhausted without payment, Render suspends/pauses the affected free service or new builds according to its policy.
- Cloudflare Pages is appropriate for the static frontend; no paid add-on, custom domain or Worker is required for this setup.

## Owner deployment and verification sequence

1. Create the Render Free Web Service with the settings above; do not add billing or a persistent disk.
2. Wait for the first build and copy the exact `https://<service>.onrender.com` origin.
3. Set Render private variables and `FRONTEND_ORIGIN`; verify `https://<service>.onrender.com/healthz` returns `status: ok`.
4. Set Cloudflare `VITE_API_BASE_URL` to that origin and redeploy Pages from `main`.
5. Configure the Supabase site/redirect URLs and the Google Drive callback URI.
6. Open the Pages URL and verify Home, Explore, Plan, Trips, Memories, Expenses, Assistant, Profile, Settings and Auth routes.
7. Verify Vector Map search, curated markers and itinerary flow. Treat live Google Maps, Groq and Drive as separate optional checks.
8. Test Drive OAuth only after checking the callback URI and secret values in the dashboards. Confirm the callback returns to the Pages Memories route and that no token is shown in browser output.
9. Record the real frontend/backend URLs and results in the private readiness report. Do not mark Stage E complete until these owner-run checks pass.

## Official platform references

- [Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
- [Cloudflare billing policy](https://developers.cloudflare.com/billing/understand/billing-policy/)
- [Render free services](https://render.com/docs/free)
- [Render web services](https://render.com/docs/web-services)
- [Render build pipeline and spend limits](https://render.com/docs/build-pipeline)
- [Render FAQ](https://render.com/docs/faq)

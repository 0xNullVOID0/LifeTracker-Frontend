# LifeTracker — Frontend

The web UI for [LifeTracker](../LifeTracker). Browse sleep, heart rate, stress, room climate, and weather charts, with refresh and sync(demo disabled) controls and notices for missing data. A separate receipt scanner matches grocery items to nutrition data and exports the results.

Built with React 19 + TypeScript, bundled by Vite. Routing is react-router, charts are Recharts and date picking is react-day-picker.

## Stack

| Concern | Choice |
| --- | --- |
| UI | React 19 (`react-dom/client`, StrictMode) |
| Build/dev | Vite 8, TypeScript 6 (`tsc -b` before build) |
| Routing | react-router-dom 7 (BrowserRouter) |
| Charts | Recharts 3 |
| Dates | react-day-picker 10 |
| Lint | ESLint 10 + typescript-eslint, react-hooks, react-refresh |

## Prerequisites

- npm and a Node.js version supported by both Vite and ESLint in `package-lock.json`: `^20.19.0`, `^22.13.0`, or `>=24`.
- The LifeTracker backend running locally at `http://127.0.0.1:5071` (the default dev proxy target).

## Quick start

```bash
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`) and log in with the password configured on your backend. The login page lists `demo` as the demo password.

## Configuration

Vite reads these client-side variables at build time. Rebuild after changing them for production, or restart the dev server after changing its environment.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE` | Empty (same origin) | Prefix for requests sent by `apiFetch` in `src/api/client.ts`. |
| `VITE_AZURE_API` | `/azure-api` in dev, empty (same origin) in production | Prefix for requests sent by `azureFetch` in `src/api/azure.ts`, including Azure sign-in. |

The ASP.NET app configures no CORS policy, so app API calls must be same-origin or go through a proxy — `VITE_API_BASE` cannot point the browser at a different origin directly.

### Dev proxy

`vite.config.ts` proxies two prefixes so the browser stays same-origin in development:

| Prefix | Target |
| --- | --- |
| `/api` | `http://127.0.0.1:5071`, path unchanged |
| `/azure-api` | `https://lifetracker-adfrcsapexfubea8.swedencentral-01.azurewebsites.net`, with `/azure-api` stripped |

Change `apiOrigin` in `vite.config.ts` if the backend runs elsewhere.

### Production

`npm run build` writes `dist/`. The LifeTracker backend's SPA container build copies it into `wwwroot` and serves `index.html` for client-side routes. The container build leaves both API prefixes empty, so browser requests go to the same origin without the Vite dev proxy.

## Authentication

- The app exchanges the password for a JWT via `POST /api/auth/token`. `apiFetch` reads `lifetracker.token` from `sessionStorage` and sends it as `Authorization: Bearer ...` when present.
- On an app API `401`, `apiFetch` clears the app token and notifies `AuthProvider`. Away from the login page, the provider redirects to `/login?next=<encoded path and query>`. After sign-in the login page uses a validated same-app destination, or `/home` if none is valid.
- The `prod` sensor source uses `azureFetch`. Its separate form posts to `/api/auth/token` through the Azure client and stores the token in `sessionStorage` as `lifetracker.azure.token`. Production builds fall back to the app token when no separate Azure token is stored. An Azure `401` clears the separate token without triggering the app's login redirect; sensor reads that receive it show the Azure form.

## Data sources and environments

`GET /api/env` returns `{ environment, demo }`. The Home page disables Garmin backfill when `demo` is true. Otherwise the **Sync** control accepts up to 31 days inclusive, with 7- and 31-day presets. It posts to `/api/garmin/sync/range?start=YYYY-MM-DD&end=YYYY-MM-DD`, then reloads the Garmin overview when the request returns successfully.

Climate, Weather, and Inside / outside share a sensor source:

- In Vite development (`import.meta.env.DEV`), **Local** uses the app API and **Production** uses the Azure client. The choice defaults to Production and is saved in `localStorage` under `lifetracker.dataSource`. Switching drops the `room-climate:` and `buienradar` cache entries and triggers a reload from the selected source.
- Production builds hide the switch and always use the `prod` source. That selects the Azure client, not necessarily a remote host: the production default for that client is same-origin.

### Data endpoints

| Data | Requests |
| --- | --- |
| Garmin (`src/api/garmin.ts`) | `GET /api/garmin/all` for the overview; `GET /api/garmin/heartrate`, `/api/garmin/stress`, `/api/garmin/sleep`, and `/api/garmin/sleep/awake-window` for daily data (`?date=YYYY-MM-DD`). |
| Room climate (`src/api/climate.ts`) | `GET /api/room-climate/day?date=YYYY-MM-DD` for a day; `GET /api/room-climate?start=...&end=...` for a week (Amsterdam day boundaries sent as UTC timestamps). |
| Weather (`src/api/buienradar.ts`) | `GET /api/buienradar` for the measurement series; **Sync now** on Weather sends `POST /api/buienradar` and then refetches the series. |

## Routes

| Path | Page | Notes |
| --- | --- | --- |
| `/login` | Login | Password form; honours `?next=` |
| `/home` | Home | Day/week/month sleep and heart-rate overview; awake timer and recommended bed/wake times for the current period when data is available |
| `/heartrate` | Heart rate | Day/week/month, with gaps and sleep windows |
| `/stress` | Stress | Daily summary and a separately selectable monthly trend |
| `/sleep` | Sleep | Daily sleep stages and awake window; week/month overviews |
| `/climate` | Room climate | Day/week charts for ESP32 + SCD40 measurements |
| `/weather` | Weather | Day/week Buienradar charts (Heino station) |
| `/inside-outside` | Inside / outside | Day/week comparisons of indoor and outdoor temperature and humidity |
| `/receipt` | Receipt (WIP) | Upload a receipt photo, scan items, match nutrition, export |
| `*` | — | Redirects to `/home` |

All data pages are behind `RequireAuth`; the wildcard redirects to the protected `/home` page.

### URL state

- The dated pages read `?date=YYYY-MM-DD` and default to today in the browser's local time. The date picker disables future dates; a future date in the URL or from the stepper is clamped to today.
- Home, Heart rate, and Sleep accept `?range=day|week|month` (default: week on Home, day on Heart rate and Sleep). Climate, Weather, and Inside / outside accept day or week and display day for other values. Stress uses `?date=` for its daily summary, but its trend month is not stored in the URL. Login and Receipt do not use date or range state.

## Live data, caching, and gaps

### Refresh

`useLiveRefresh` runs on the telemetry pages: `initial` on mount or when its reload key or interval changes, `poll` on an interval, and `manual` from **Update now**. When an interval is configured, ticks skip hidden tabs and a poll runs immediately when the tab becomes visible again.

| Page | Poll interval | Initial cache max age |
| --- | --- | --- |
| Home | 60 s callback; no network request on poll | 5 min (Garmin days) |
| Climate / Weather / Inside-outside | 60 s | 60 s |
| Heart rate / Stress | 5 min | 5 min |
| Sleep | none (initial + manual only) | 5 min |

Sensor pages pause polling while the `prod` source is waiting for Azure sign-in; the local source uses the app token. Sensor polls, the daily heart-rate poll, and both Stress requests on a poll use `maxAge: 0` to skip cached values while still sharing in-flight requests. The Heart rate overview request keeps its 5-minute cache window on polls.

**Update now** has separate cooldown scopes for Home, the sensor pages, and Heart rate / Stress / Sleep. The first completed attempt has no cooldown, the second starts a 60 s cooldown, and each later attempt starts a 5-minute cooldown. The button is disabled during the cooldown and shows the remaining time, updated once a second.

### Cache

`src/dataCache.ts` stores fetched data, derived values, and cooldowns in memory. Reloading the page clears them; they are not written to browser storage.

- `loadCache(key, load, {force, maxAge})` returns a value younger than `maxAge` when one is available; otherwise non-forced calls share a pending request for that key or start a new one. `force: true` bypasses both checks. A version guard stops an older request from overwriting a newer one in the same cache slot.
- `cachedSlice(source, key, compute)` reuses a derived value when the slice key and source object's identity match. `seriesCache.ts` uses it for climate day slices and Buienradar day/range slices.
- `dropCache` and `dropCachePrefixes` remove fetched-data slots by key or prefix. `garminCache.ts` publishes combined Garmin days into per-date slots for heart rate, stress, and sleep when those values are present.
- Pages can seed their state from `readCache`. The `warm` option skips the initial loading indicator without skipping the load. **Update now** and the reloads after Garmin and Weather sync use `force: true`.

### Gaps

`DataGapNote` / `DayGapNote` surface missing samples and missing whole days. The coverage math (`analyzeCoverage`, `missingDates`) lives in `gaps.ts`.

## Receipt scanning (WIP)

`/receipt` sends a photo as the multipart `photo` field to `POST /api/cronometer/receipts/scan/nutrition`. The UI shows the returned receipt lines and candidate foods. When a line has multiple matches, you can choose the candidate; when a weight is available, the UI also shows nutrients scaled to that weight. Exports use per-100 g values and are available as Markdown, JSON, plain text, or CSV.

Results may be inaccurate. The backend rate-limits scan requests, and its receipt bridge attempts to save the uploaded image and JSON result after a successful scan. Avoid uploading receipts you do not want retained.

## Project layout

```
src/
  main.tsx              App bootstrap: Router + AuthProvider
  App.tsx               Route table and auth guard
  pages/                One component per route (+ NavBar, StoredWeeks helper)
  charts/               Recharts components and shared axis/scale/theme helpers
  api/                  Typed fetch wrappers (client, auth, azure, garmin,
                        climate, buienradar, receipts, env)
  auth/                 AuthProvider: token state, login/logout, 401 handling
  types/                API payload types
  dataCache.ts          In-memory cache, in-flight dedupe, cooldowns, scopes
  garminCache.ts        Shared Garmin day slices
  seriesCache.ts        Cached sensor series slices
  dataSource.ts         Local/prod source switch + request routing
  useLiveRefresh.ts     Polling + manual refresh hook
  useRange.ts           Range state and date stepping
  useRequestedDate.ts   `?date=` state, clamped to today
  dates.ts, range.ts    ISO date and day/week/month helpers
  gaps.ts, sleepMath.ts Coverage analysis and sleep statistics
  SyncPopout.tsx        Garmin range backfill (max 31 days)
  DataSourceToggle.tsx  Dev-only local/prod switch
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with HMR and API proxying |
| `npm run build` | Type-check (`tsc -b`) then emit the production bundle to `dist/` |
| `npm run lint` | ESLint over the project |
| `npm run preview` | Serve the built `dist/` locally |
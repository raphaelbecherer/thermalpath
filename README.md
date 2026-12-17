<p align="center">
  <img src="docs/readme-banner.jpg" alt="ThermalPath: an illustrated paraglider above alpine valleys" width="100%" />
</p>

# ThermalPath

**Thermal forecast and route planning for paraglider pilots.** ThermalPath fuses weather models,
terrain and sun exposure, historical thermal hotspots and (optionally) live pilot data into one
map, and turns it into a ranked "where to fly next": before the flight, during it and after it.

**Live app:** https://raphaelbecherer.github.io/thermalpath/ (installable PWA, works offline
for areas you have viewed or saved)

> [!IMPORTANT]
> **ThermalPath gives estimates, not guarantees.** It is not a flight instrument. Always use your
> own judgement, an approved instrument and official weather and airspace briefings.

<p align="center">
  <img src="docs/screenshots/map-desktop.jpg" alt="Map tab on a desktop: thermal score heatmap over the Salzkammergut, wind arrows, launch sites, time slider and legend" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/sites-phone.jpg" alt="Launch site detail on a phone: best window and an hourly thermal score chart with the launch-wind fit" width="32%" />
  &nbsp;
  <img src="docs/screenshots/fly-phone.jpg" alt="Fly mode HUD in demo replay: big arrow to the next thermal, distance, expected climb and a green glide-margin block" width="32%" />
</p>

<p align="center">
  <img src="docs/screenshots/plan-desktop.jpg" alt="Plan tab on a desktop: launch and goal, glider polar, take-off time and a suggested route with its confidence" width="100%" />
</p>

Screenshots are rendered by `npm run screenshots` with mocked forecast data (see
[Getting started](#getting-started)), so the numbers are illustrative.

## Features

- **Thermal score map.** A 0–100 score per ~500 m cell from DWD ICON-D2 / ICON-EU (via
  Open-Meteo), terrain slope and aspect against the sun, and hotspots, with a **confidence**
  for every value (model agreement, lead time, data density). Low confidence is hatched.
  Layers for usable ceiling, cloud cover, wind at three levels, KK7 hotspots, your own hotspots
  and airspace. Tap anywhere for the breakdown: climb, ceiling, cloud base, wind, sun on the
  slope and overdevelopment risk.
- **Launch sites and best window.** A curated list for Upper Austria and the Salzkammergut,
  rated for the day with the launch-wind direction, and an hourly chart that highlights the best
  window.
- **Plan.** Launch → goal or triangle tasks, glider polars (EN-A/B/C or custom), A\* over
  thermal waypoints with a glide margin, alternatives, airspace check (OpenAIP), export to
  **XCTrack (.xctsk)** and **GPX**, saved plans.
- **Learn.** Upload an IGC file: the track coloured by climb, detected thermals, flight stats,
  a comparison with the archived forecast (missed thermals within glide, time lost in weak
  climbs) and a personal hotspot layer that feeds back into the score.
- **Fly.** A minimal, high-contrast in-flight display: arrow to the next thermal or turnpoint,
  distance, expected climb, glide margin (green/amber/red), GPS altitude and vario, spoken
  cues, wake lock, battery saver, re-routing every 30 s, and optional live climbs of nearby
  pilots from the Open Glider Network. Includes a demo replay.
- **Offline and installable.** The app shell, the last forecast and saved areas (map, terrain,
  KK7 tiles around a launch) work without a connection; update and install prompts.
- **Designed for the outdoors.** Dark by default with a sunlight theme, 48 px touch targets for
  gloves, English and German, WCAG AA contrast checked in CI. See [docs/DESIGN.md](docs/DESIGN.md).

## Status

| Milestone                                                                   | Status |
| --------------------------------------------------------------------------- | ------ |
| 1. Setup: Vite/React/TS, Tailwind, MapLibre base map, GitHub Pages deploy   | ✅     |
| 2. Forecast layer (Open-Meteo, caching, time slider, wind/cloud/BLH)        | ✅     |
| 3. Scoring: terrain + sun factor, thermal score heatmap, info card          | ✅     |
| 4. Sites & best window (+ KK7 hotspots, airspace layer)                     | ✅     |
| 5. Plan mode: polar, A\* route, airspace check, XCTrack/GPX export          | ✅     |
| 6. Learn mode: IGC upload, thermal detection, forecast comparison, hotspots | ✅     |
| 7. PWA: offline caching, installable                                        | ✅     |
| 8. Fly mode + OGN relay (relay built and tested, not deployed)              | ✅     |
| Design pass: design system, welcome screen, themes, contrast checks, README | ✅     |

How each milestone works in detail (models, thresholds, caching, decisions) is in
[docs/MILESTONES.md](docs/MILESTONES.md).

## Getting started

Requires Node.js 22.

```bash
npm install
npm run dev          # http://localhost:5173/thermalpath/
npm test             # unit and component tests (Vitest)
npm run test:e2e     # Playwright E2E; APIs are mocked from tests/fixtures
npm run lint         # ESLint
npm run format       # Prettier (CI runs format:check)
npm run typecheck
npm run build        # production build to dist/
npm run contrast     # WCAG contrast table of the design tokens
npm run screenshots  # render every screen (phone + desktop) to docs/screenshots/qa/
npm run icons        # regenerate PWA icons from public/favicon.svg (output is committed)
```

With a preinstalled Chromium, point Playwright at it: `PW_CHROMIUM_PATH=/path/to/chromium npm run test:e2e`.
`README_SHOTS=1 npm run screenshots` refreshes the images in this README.

### Enable airspace (OpenAIP)

Airspace polygons and the route planner's airspace check need a free API key from
[openaip.net](https://www.openaip.net). Without it the app works, but every route and the map
say clearly that **airspace was not checked**.

- Locally: copy `.env.example` to `.env` and set `VITE_OPENAIP_KEY=…`.
- On GitHub Pages: add a repository secret `VITE_OPENAIP_KEY` (Settings → Secrets and variables →
  Actions). The deploy workflow passes it to the build.

### Enable live pilot data (OGN relay)

Fly mode can show climbs of nearby pilots from the Open Glider Network through a small FastAPI
relay in [`server/`](server/README.md) (built and tested, not deployed yet).

```bash
cd server && python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check . && pytest
uvicorn app.main:app --port 8000
```

Then set `VITE_RELAY_URL=http://localhost:8000` in `.env`. For the live site, deploy the relay
(Fly.io and Azure Container Apps notes in [server/README.md](server/README.md)) and add a
repository **variable** `VITE_RELAY_URL`. Without it Fly mode says "Live pilot data not
configured". The relay honours OGN's data rules: no-tracking and stealth aircraft are never
stored or shown, ids are anonymous and change daily, nothing is persisted.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`: lint, format check, unit tests, build,
Playwright E2E, then deploy to GitHub Pages; a separate job lints and tests the relay. For a fresh
fork, set **Settings → Pages → Source** to **GitHub Actions**.

## Data sources and licences

| Data                       | Source                                                                                                                                                    | Licence / terms            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Weather forecast           | [Open-Meteo](https://open-meteo.com) (DWD ICON-D2/EU, NOAA GFS)                                                                                           | CC BY 4.0                  |
| Archived forecasts (Learn) | [Open-Meteo Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api)                                                              | CC BY 4.0                  |
| Base map                   | [OpenFreeMap](https://openfreemap.org), [OpenMapTiles](https://openmaptiles.org), © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL (data)                |
| Elevation                  | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, Terrarium)                                                                     | Open data, attribution     |
| Thermal hotspots           | [KK7 thermal maps](https://thermal.kk7.ch) (Michael von Känel)                                                                                            | CC BY-NC-SA 4.0            |
| Airspace                   | [OpenAIP](https://www.openaip.net)                                                                                                                        | CC BY-NC 4.0               |
| Live climbs (optional)     | [Open Glider Network](https://www.glidernet.org) via the relay                                                                                            | OGN data usage rules       |
| Launch sites               | Hand-curated (`public/data/sites.json`)                                                                                                                   | Approximate, check locally |
| Libraries                  | MapLibre GL JS (BSD-3), suncalc (BSD-2), Turf (MIT), React, Zustand, i18next                                                                              | as published               |
| UI font                    | [Inter](https://rsms.me/inter/) by Rasmus Andersson, self-hosted                                                                                          | SIL Open Font License 1.1  |
| Illustrations              | Generated for ThermalPath with Higgsfield ([docs/BRAND.md](docs/BRAND.md))                                                                                | Project owner              |

The in-app **About** screen lists the same attributions. The KK7 and OpenAIP terms are
non-commercial. The repository has no licence file of its own yet.

## Limits

- **Estimates only.** The score is a heuristic on top of numerical weather models (2–7 km grids,
  interpolated to ~500 m); local effects, sea breezes and overdevelopment timing are often wrong.
  Confidence and the always-on weather-risk warnings are there for a reason.
- Coverage: ICON-D2 covers the Alps and Central Europe; elsewhere ICON-EU (7 km) and GFS fill in.
  Launch sites are only curated for Upper Austria and the Salzkammergut.
- Routing uses one forecast hour per plan, no thermal drift, no landing-field database.
- Fly mode is not tested in flight; GPS altitude and the GPS vario lag by several seconds, and
  compass headings vary between devices. It does not replace a vario or an airspace device.
- Airspace is only checked with an OpenAIP key; vertical limits are interpreted conservatively.
- The OGN relay is not deployed; "live" thermals are heuristics from other pilots' tracks.
- No accounts or sync: plans, hotspots and settings stay in the browser (localStorage /
  IndexedDB).

## Project docs

- [SPEC.md](SPEC.md): the original product spec and milestones
- [docs/DESIGN.md](docs/DESIGN.md): design system (tokens, type, components, layout, accessibility)
- [docs/BRAND.md](docs/BRAND.md): brand imagery and palette
- [docs/MILESTONES.md](docs/MILESTONES.md): build notes per milestone
- [server/README.md](server/README.md): the OGN relay
- [tests/fixtures/README.md](tests/fixtures/README.md): test fixtures

## Tech stack

Vite · React · TypeScript · Tailwind CSS v4 · MapLibre GL JS · Zustand · react-i18next ·
vite-plugin-pwa (Workbox) · suncalc · Turf · Vitest · Testing Library · Playwright ·
FastAPI (relay; pytest, ruff) · Web Speech, Wake Lock and Geolocation APIs.

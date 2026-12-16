# ThermalPath — App Concept & Build Spec

> Build spec for Claude Code. Owner: Raphael Becherer (GitHub: `raphaelbecherer`).
> Target repo: `github.com/raphaelbecherer/thermalpath`

---

## 1. Vision

ThermalPath is a web app for paraglider pilots that fuses **weather forecasts, historical thermal hotspots, terrain/sun exposure and (later) live pilot data** into one map, and turns it into a **ranked "where to fly next" suggestion** — before the flight (route planning) and during the flight (next-thermal guidance).

Thermals are probabilistic. The app never claims a "perfect" path; every suggestion carries a **confidence score** and is framed as a *suggestion, not an instruction*.

### Goals
- One map that shows all thermal-relevant data for a chosen day and time.
- A **thermal score** per map cell (0–100) with a confidence value.
- Route planning from launch to goal / triangle along the best-scoring corridor.
- Mobile-friendly PWA that works in the air with a minimal "Fly" screen.
- Post-flight analysis: upload an IGC file and compare it to the forecast.

### Non-goals (for now)
- No native apps (web/PWA only).
- No user accounts in the MVP (local storage only).
- Not a certified flight instrument. No replacing a vario or airspace device.

---

## 2. Tech stack

Frontend-only MVP, no backend needed for Phases 1–3.

| Concern | Choice |
|---|---|
| Framework | **Vite + React + TypeScript** |
| Map | **MapLibre GL JS** (open source, vector + raster tiles, 3D terrain) |
| Data overlays | **deck.gl** (heatmaps/grid layers on MapLibre) |
| State | Zustand |
| Styling | Tailwind CSS |
| Sun position | `suncalc` |
| IGC parsing | `igc-parser` (npm) |
| Geo utils | `@turf/turf` |
| PWA | `vite-plugin-pwa` (offline caching of tiles + last forecast) |
| Tests | Vitest + React Testing Library; Playwright for one E2E smoke test |
| Hosting | **GitHub Pages**, deployed via GitHub Actions on push to `main` |
| Lint/format | ESLint + Prettier |

Phase 4 (live data) needs a small backend: **FastAPI** (Python) on a cheap host (e.g. Fly.io / Azure Container Apps) for an OGN websocket relay. Not part of the MVP.

---

## 3. Data sources

Verify availability, licence and CORS for each source before building on it. Put every API base URL and key in `src/config.ts` / `.env`.

| Layer | Source | Notes |
|---|---|---|
| Weather forecast | **Open-Meteo API** (`api.open-meteo.com`) | Free, CORS-enabled, no key. Use the `icon_d2` model (2 km, covers the Alps) with `icon_eu` as fallback. Hourly variables to request (check each exists for the model): `boundary_layer_height`, `cape`, `lifted_index`, `convective_inhibition`, `cloud_cover_low/mid/high`, `temperature_2m`, `dew_point_2m`, `shortwave_radiation`, `sensible_heat_flux` (if available), `wind_speed_10m`, `wind_direction_10m`, plus winds at 850/700 hPa, `freezing_level_height`, `precipitation`. |
| Historical thermal hotspots | **KK7 thermal maps** (thermal.kk7.ch) as a raster tile overlay | Check the licence/terms. If tile use isn't allowed, fall back to building our own hotspot layer from uploaded IGC files (see Phase 3). |
| Terrain / elevation | AWS Terrain Tiles (Terrarium PNG, open) | Used for 3D terrain, slope and aspect calculation. |
| Base map | OpenFreeMap or MapTiler (free tier) vector style with topo look | |
| Airspace | **OpenAIP** API (free key) | Show as polygons; warn if a route crosses restricted airspace. |
| Launch sites | OpenAIP or DHV site database export; otherwise a hand-curated JSON in `/public/data/sites.json` (start with Upper Austria and Salzkammergut). | |
| Live tracking (Phase 4) | Open Glider Network (OGN) APRS feed via backend relay | |

---

## 4. Thermal score model (core logic)

Implement in `src/lib/scoring/` as **pure, unit-tested functions**. Grid resolution: ~500 m cells over the visible region. Forecast is bilinearly interpolated from the model grid.

### 4.1 Inputs per cell and hour
- `blh`: boundary layer height (m AGL)
- `wStar`: convective velocity. If `sensible_heat_flux` is available, use the Deardorff formula `w* = ((g / T) * (H / (ρ·cp)) * blh)^(1/3)`; otherwise use the heuristic in 4.2.
- `cape`, `lifted_index`, `cin`
- `cloudLow`, `cloudTotal`, `precip`
- `wind` at surface, 850 hPa, 700 hPa
- `sunFactor`: dot product of the terrain surface normal and the sun vector (from `suncalc`), clamped to 0..1, 0 if the cell is in terrain shadow (later improvement)
- `hotspot`: 0..1 from the KK7 tile intensity or our IGC-derived hotspot layer
- `elevation`, `slope`, `aspect`

### 4.2 Score (v1 heuristic — make weights configurable)
```
climbEstimate (m/s) = wStar if available
                     else clamp( 0.004 * blh * (shortwave/800) * (1 - cloudLow/100), 0, 5 )

base       = normalize(climbEstimate, 0, 4)            // 0..1
terrain    = 0.5 + 0.5 * sunFactor                     // sunny slopes boost
hotspotB   = 0.6 + 0.4 * hotspot                       // historical reliability
windPen    = penalty if wind850 > 25 km/h (linear to 0 at 45 km/h)
odPen      = overdevelopment penalty: high CAPE (>1000) with low CIN and
             rising cloud cover in the afternoon; also precip > 0.2 mm
score      = 100 * base * terrain * hotspotB * windPen * odPen
confidence = function of model agreement (icon_d2 vs icon_eu spread),
             hotspot data density, and forecast lead time
```
Also derive **usable ceiling** = terrain elevation + `blh` (cap at cloud base if cumulus is forecast; cloud base ≈ 125 m × (T − Td) AGL).

### 4.3 Route planner
- Graph over the scored grid. Edge cost = glide time + expected climb time, with headwind/tailwind from the 850 hPa wind.
- Glider model: configurable polar (default EN-B: trim 38 km/h, best glide 9:1, min sink 1.1 m/s).
- Must keep a **glide margin** to the next reachable thermal/landing field (default: arrive ≥ 300 m AGL).
- Algorithm: A* over thermal waypoints (cells with score > threshold, clustered to waypoints), not raw cells.
- Output: route polyline, waypoint list with ETA, expected climb, altitude band, and a total confidence score.
- Reject edges that cross restricted airspace (OpenAIP).

---

## 5. Features by phase

### Phase 1 — Map & Forecast (MVP)
- Map centred on Upper Austria / Alps, 3D terrain toggle.
- Date + hour slider (today + 2 days, 08:00–19:00).
- Layer toggles: Thermal Score heatmap, Boundary layer / ceiling, Wind (arrows at surface/850/700), Cloud cover, KK7 hotspots, Airspace.
- Tap any point → info card: score, confidence, est. climb, ceiling, cloud base, wind at 3 levels, sun factor, overdevelopment risk.
- "Best window" chart for a chosen launch site: score per hour across the day.
- Launch site list with a quick "today's rating".

**Acceptance:** loads in < 3 s on 4G, all layers toggle, slider updates the heatmap in < 500 ms (cached forecast), scoring functions have unit tests.

### Phase 2 — Plan mode
- Choose launch + goal, or launch + triangle turnpoints, by tapping the map.
- Glider polar selector (EN-A / EN-B / EN-C / custom).
- Compute and draw the suggested route with waypoints, ETAs, altitude bands and a confidence rating.
- Show 1–2 alternative routes.
- Export route as **XCTrack task (.xctsk)** and **GPX**.
- Save plans to localStorage.

**Acceptance:** route computes in < 2 s for a 100 km task; never routes through restricted airspace; export files open in XCTrack.

### Phase 3 — Learn mode (post-flight)
- Upload an IGC file → parse → show track on the map coloured by climb rate.
- Detect thermals in the track (circling + positive climb segments) → list with avg climb, height gained, time.
- Overlay the forecast for that day/time and the suggested route; show "missed thermals within glide range" and time lost in weak climbs.
- Store detected thermals locally and build a **personal hotspot layer** (feeds back into `hotspot` input).

**Acceptance:** a 3 h IGC parses in < 2 s; thermal detection is tested against sample IGC files in `/tests/fixtures`.

### Phase 4 — Fly mode (in-flight, needs backend)
- Fullscreen minimal UI: large arrow to next suggested thermal, distance, expected climb, glide margin (green/amber/red), current altitude/vario from device GPS.
- Re-route every 30 s from position + live data.
- Live climbs of nearby pilots from OGN (via FastAPI websocket relay).
- Audio cues (Web Speech API): "Next thermal 1.2 km, bearing 240, expected 2 metres."
- Wake Lock API to keep the screen on; battery-saver mode.
- Big, clear disclaimer on entry.

---

## 6. UI / UX

- **Mobile first** (pilots use phones at launch and in the air), works on desktop too.
- High contrast, readable in sunlight; dark mode default for Fly mode.
- Bottom tab bar: **Map · Plan · Learn · Fly**.
- Heatmap palette: transparent (score 0) → yellow → orange → red (score 100). Confidence shown as layer opacity or a hatched overlay for low confidence.
- Large touch targets (gloves).
- English UI, structured for i18n (`react-i18next`), with German as the second language.

---

## 7. Project structure

```
thermalpath/
├─ .github/workflows/deploy.yml     # build + deploy to GitHub Pages
├─ public/
│  ├─ data/sites.json               # launch sites
│  └─ manifest.webmanifest
├─ src/
│  ├─ app/                          # routes/pages: Map, Plan, Learn, Fly
│  ├─ components/                   # UI components
│  ├─ map/                          # MapLibre setup, layers (deck.gl)
│  ├─ lib/
│  │  ├─ forecast/                  # Open-Meteo client, caching, interpolation
│  │  ├─ scoring/                   # thermal score, ceiling, confidence (pure)
│  │  ├─ routing/                   # polar, glide calc, A*, airspace check
│  │  ├─ igc/                       # parsing, thermal detection
│  │  ├─ terrain/                   # elevation, slope, aspect, sun factor
│  │  └─ export/                    # xctsk + gpx writers
│  ├─ store/                        # Zustand stores
│  ├─ config.ts
│  └─ main.tsx
├─ tests/
│  ├─ fixtures/                     # sample IGC files, sample forecast JSON
│  └─ e2e/
├─ SPEC.md                          # this file
├─ CLAUDE.md                        # short working rules for Claude Code
└─ README.md
```

---

## 8. Engineering rules (copy into CLAUDE.md)

- TypeScript strict mode. No `any` in `lib/`.
- All scoring, routing, glide and IGC logic are **pure functions with unit tests**.
- Cache forecast responses in IndexedDB (key: model + bbox + date), TTL 1 h.
- Respect API rate limits; batch Open-Meteo requests over a coarse grid (e.g. 0.05°) and interpolate client-side.
- No secrets in the repo; OpenAIP key via `VITE_OPENAIP_KEY` (GitHub Actions secret).
- Every phase ends with: tests green, lint clean, deployed to GitHub Pages, README updated.
- Commit in small steps with clear messages.

---

## 9. Safety & legal

- Persistent disclaimer: "ThermalPath gives estimates, not guarantees. Always use your own judgement, an approved instrument and official weather/airspace briefings."
- Never hide airspace or weather-risk warnings behind toggles.
- Attribute all data sources (Open-Meteo, DWD ICON, KK7, OpenAIP, map tiles) in an About screen as their licences require.

---

## 10. Milestones

1. **Setup:** repo, Vite/React/TS, Tailwind, MapLibre base map, GitHub Pages deploy working.
2. **Forecast layer:** Open-Meteo client, caching, time slider, wind/cloud/BLH layers.
3. **Scoring:** terrain + sun factor, thermal score heatmap, info card, unit tests.
4. **Sites & best window:** launch site list and hourly chart.
5. **Plan mode:** polar, A* route, airspace check, XCTrack/GPX export.
6. **Learn mode:** IGC upload, thermal detection, forecast comparison, personal hotspots.
7. **PWA:** offline caching, installable.
8. *(Later)* **Fly mode + FastAPI OGN relay.**

---

## 11. First prompt for Claude Code

> Read SPEC.md. Create the repo `raphaelbecherer/thermalpath` (public) with `gh`, scaffold the project as described in sections 2 and 7, create CLAUDE.md from section 8, and complete Milestone 1 (deployed empty map on GitHub Pages). Then stop and summarise. We'll do one milestone per session after that.

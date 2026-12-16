# ThermalPath

Thermal forecast and route planning for paraglider pilots. ThermalPath combines weather forecasts, historical
thermal hotspots, terrain and sun exposure into one map, and suggests where to fly next.

> **ThermalPath gives estimates, not guarantees.** Always use your own judgement, an approved instrument and
> official weather/airspace briefings.

**Live:** https://raphaelbecherer.github.io/thermalpath/

## Status

| Milestone                                                                 | Status |
| ------------------------------------------------------------------------- | ------ |
| 1. Setup: Vite/React/TS, Tailwind, MapLibre base map, GitHub Pages deploy | ✅     |
| 2. Forecast layer (Open-Meteo, caching, time slider, wind/cloud/BLH)      | ✅     |
| 3. Scoring: terrain + sun factor, thermal score heatmap, info card        | ✅     |
| 4. Sites & best window                                                    | ⏳     |
| 5. Plan mode                                                              | ⏳     |
| 6. Learn mode                                                             | ⏳     |
| 7. PWA                                                                    | ⏳     |
| 8. Fly mode + OGN relay                                                   | later  |

What's in Milestone 1:

- A MapLibre map centred on Upper Austria / Salzkammergut (OpenFreeMap base map), with a 3D terrain toggle (AWS Terrarium tiles).
- Bottom tab bar: Map · Plan · Learn · Fly. Plan, Learn and Fly are placeholders for now.
- The disclaimer is always shown, and an About dialog lists the data source attributions.
- English and German UI (react-i18next).

What's in Milestone 2:

- **Open-Meteo client** (`src/lib/forecast/`, pure functions with unit tests). It uses DWD ICON-D2 (2 km, 48 h) as
  the primary model and ICON-EU (7 km, 120 h) as the fallback. ICON-EU fills hours beyond ICON-D2's horizon (so
  usually the third day) and covers areas outside the ICON-D2 domain. If ICON-D2 fails, ICON-EU is tried.
- **Batched requests** over a coarse grid (0.05°, coarsened to 0.1°–0.5° for wider views) using Open-Meteo's
  multi-location requests: at most 150 points, 50 per request, 1 s apart, with retry on HTTP 429. Below zoom 6.5
  nothing is loaded. Values are bilinearly interpolated client-side (wind via u/v components).
- **IndexedDB cache**, keyed by model + bbox + grid step + date, with a 1 h TTL.
- **Day and hour selector**: today + 2 days, 08:00–19:00 local time.
- **Map layers** with toggles: usable ceiling, total cloud cover, wind arrows (surface / 850 hPa / 700 hPa). The
  slider redraws from memory (checked to be < 500 ms in the E2E test).
- **Weather-risk warnings** (strong 850 hPa wind, precipitation, overdevelopment) are always shown when they apply.
  They are never behind a toggle.
- MapLibre is code-split into its own lazily loaded chunk; the main bundle is ~300 kB. The MapLibre web worker is
  now shipped as an asset; before this fix it failed to load in production builds.

### Forecast variables

ThermalPath requests the SPEC §3 variable list. The ICON models in Open-Meteo provide CAPE, CIN, cloud cover
(total / low / mid / high), 2 m temperature and dew point, shortwave radiation, sensible heat flux, wind at
10 m / 850 hPa / 700 hPa, freezing level and precipitation.

**`boundary_layer_height` and `lifted_index` are not provided by ICON** (nor by ECMWF IFS; checked against the
live API in Milestone 3, see `tests/fixtures/`). Since Milestone 3 they are fetched from **GFS** (`gfs_seamless`)
as a coarse supplement (0.25°–2°, ≤ 30 points, 2 variables) and bilinearly resampled onto the forecast grid. The
ceiling legend says "from GFS" when that worked. If GFS fails (rate limit, offline), the ceiling falls back to the
convective cloud base 125 m × (T − Td) and the score to an estimated BLH (below).

### Milestone 3: thermal score

- **Terrain library** (`src/lib/terrain/`): AWS Terrarium tiles decoded to elevations, a ~500 m cell grid over
  the visible part of the forecast area, slope and aspect (Horn's method), and the **sun factor**: the dot
  product of the surface normal and the sun vector from `suncalc`, clamped to 0..1 (0 when the sun is down).
  Terrain shadowing is not modelled yet.
- **Score library** (`src/lib/scoring/`, all pure functions with unit tests), SPEC §4.2:
  `score = 100 · base · terrain · hotspotB · windPen · odPen · precipPen`. Every weight and threshold is in
  `src/lib/scoring/config.ts` (`DEFAULT_SCORE_CONFIG`).
  - **Climb:** Deardorff w\* when the surface sensible heat flux is available (ICON provides it; the sign
    convention is detected per hour from sunny points), otherwise the SPEC heuristic
    `0.004 · blh · (shortwave/800) · (1 − cloudLow/100)`, both clamped to 0–5 m/s. `base` = climb over 0–4 m/s.
  - **BLH estimate** when no model provides one: with cumulus (low cloud ≥ 20 %) the cloud base; without
    cumulus `300 + 2200 · √(shortwave/800)` m, never above the cloud base, max 3500 m. This is a documented
    heuristic, not physics, and lowers the confidence by 10 %.
  - **terrain** = 0.5 + 0.5 · sun factor. **hotspotB** = 0.6 + 0.4 · hotspot. The hotspot input is a
    `HotspotProvider` interface (value and data density per point); until the KK7 / IGC hotspot layers exist it
    returns no data and hotspot = 0.5, so **scores currently top out at 80**.
  - **Wind penalty:** none up to 25 km/h at 850 hPa, linear to 0 at 45 km/h.
  - **Overdevelopment risk** (0..1): CAPE from 500 to 1500 J/kg, reduced when CIN is strong (> 25, fully capped
    at 100 J/kg; missing CIN counts as uncapped), at least 0.5 with lifted index ≤ −4, and lower (×0.7) unless
    cloud cover rises ≥ 10 points over 2 h in the afternoon. Penalty = 1 − 0.7 · risk. Shown as low / moderate /
    high. **Precipitation** above 0.2 mm/h reduces the score to 0 at 1 mm/h.
  - **Usable ceiling** = terrain + BLH, capped at cloud base where cumulus is forecast. The terrain elevation
    here is Open-Meteo's point elevation (interpolated), consistent with the ceiling layer; the info card also
    shows the height above the 500 m DEM cell.
  - **Confidence** (0..1) = 0.5 · model agreement + 0.3 · lead time + 0.2 · hotspot density, × 0.9 if BLH is
    estimated. Agreement compares ICON-D2 with a coarse **ICON-EU** fetch (5 variables, ≤ 40 points) on climb,
    low cloud and 850 hPa wind; lead time is full up to 12 h and falls to 0.3 at 72 h. Unknown parts (no
    comparison model, e.g. on day 3 where ICON-EU is the main model; no hotspot data) count as 0.5.
- **Thermal score heatmap** (new default layer "Thermals", on together with Wind; Ceiling is now off by
  default): ~500 m cells (coarsened to stay ≤ 40 000 cells), palette transparent → yellow → orange → red. Low
  confidence (< 50 %) is drawn **faded and hatched**. A full redraw (score grid + heatmap + the other layers)
  took ~130 ms in the E2E test, so it runs on the main thread; no web worker was needed.
- **Info card:** tap any point for score, confidence, estimated climb (and whether it came from w\* or the
  heuristic), usable ceiling, BLH source, cloud base, wind at surface / 850 / 700 hPa, sun factor with the slope
  and aspect, and overdevelopment risk. Large touch targets, English and German.
- **Weather-risk warnings** for the tapped point (overdevelopment, wind above 25 km/h at 850 hPa,
  precipitation) are always shown in the card, in addition to the area-wide warning banner. Neither can be
  switched off.

Design decisions (made autonomously, revisit as needed):

- **No deck.gl.** The heatmap is a MapLibre image source like the other forecast layers. This avoids a
  dependency of several hundred kB and MapLibre 6 compatibility risk, drapes over 3D terrain, and is well
  within the 500 ms budget.
- **Terrain tiles** are fetched at the lowest zoom whose pixels are ≤ half a cell (zoom 9 for 500 m cells), at
  most 16 tiles, cached in memory. If they fail, slopes come from the coarse Open-Meteo point elevations and the
  legend says so.
- The **sun position** is computed once per hour at the centre of the forecast area (it varies by well under a
  degree across a view), using the location's UTC offset from Open-Meteo.
- The supplementary GFS and ICON-EU requests are cached in IndexedDB like the main forecast and never fail the
  load. They add one or two small requests per area and day.
- No API key is needed for this milestone. (OpenAIP still waits for the airspace milestone.)

## Development

```bash
npm install
npm run dev        # http://localhost:5173/thermalpath/
npm test           # unit tests
npm run test:e2e   # Playwright E2E (Open-Meteo is mocked from tests/fixtures)
npm run lint
npm run build
```

Copy `.env.example` to `.env` and set `VITE_OPENAIP_KEY` once the airspace layer lands.

## Deployment

On every push to `main`, `.github/workflows/deploy.yml` lints, tests, builds and deploys to GitHub Pages.
For a first deploy:

1. Go to repo **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Optional: add a `VITE_OPENAIP_KEY` repository secret.

## Tech stack

Vite · React · TypeScript · MapLibre GL JS · Open-Meteo (DWD ICON, NOAA GFS) · suncalc · Zustand · Tailwind CSS · Vitest · Playwright. See [SPEC.md](SPEC.md) for the full plan.

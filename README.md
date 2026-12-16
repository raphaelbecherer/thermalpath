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
| 3. Scoring: terrain + sun factor, thermal score heatmap, info card        | ⏳     |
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

**`boundary_layer_height` and `lifted_index` are not provided by ICON.** They are still requested. If they come back
empty, they are marked unavailable; if the API rejects them, the request is retried without them. Without a
boundary layer height, the **ceiling layer shows an estimate from the convective cloud base**:
125 m × (T − Td) above the terrain. The legend says which source is in use.

Model availability above was checked against the Open-Meteo source code. The live API could not be reached from
the environment where Milestone 2 was built, so `tests/fixtures/open-meteo-icon_d2-3x3.json` is a synthetic sample
in the documented response format (see `tests/fixtures/README.md`). Replacing it with a recorded response is a good
follow-up.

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

Vite · React · TypeScript · MapLibre GL JS · Open-Meteo (DWD ICON) · Zustand · Tailwind CSS · Vitest · Playwright. See [SPEC.md](SPEC.md) for the full plan.

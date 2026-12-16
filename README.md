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
| 2. Forecast layer (Open-Meteo, caching, time slider, wind/cloud/BLH)      | ⏳     |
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

## Development

```bash
npm install
npm run dev        # http://localhost:5173/thermalpath/
npm test           # unit tests
npm run test:e2e   # Playwright smoke test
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

Vite · React · TypeScript · MapLibre GL JS · Zustand · Tailwind CSS · Vitest · Playwright. See [SPEC.md](SPEC.md) for the full plan.

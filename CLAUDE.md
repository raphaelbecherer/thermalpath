# CLAUDE.md — working rules for ThermalPath

Read `SPEC.md` for the full product spec. We do one milestone (SPEC §10) per session.

## Commands

- `npm run dev` — local dev server (http://localhost:5173/thermalpath/)
- `npm test` — Vitest unit tests
- `npm run test:e2e` — Playwright smoke test (set `PW_CHROMIUM_PATH` to use a preinstalled Chromium)
- `npm run lint` / `npm run format` / `npm run typecheck`
- `npm run build` — production build to `dist/`
- OGN relay (`server/`, Python 3.12): `pip install -r requirements-dev.txt`, then `ruff check .`, `ruff format --check .`, `pytest`

## Engineering rules

- TypeScript strict mode. No `any` in `src/lib/` (enforced by ESLint).
- All scoring, routing, glide and IGC logic are **pure functions with unit tests** (`src/lib/**`, tests in `tests/unit/`).
- Cache forecast responses in IndexedDB (key: model + bbox + date), TTL 1 h.
- Respect API rate limits; batch Open-Meteo requests over a coarse grid (e.g. 0.05°) and interpolate client-side.
- No secrets in the repo; OpenAIP key via `VITE_OPENAIP_KEY` (GitHub Actions secret).
- Every external URL/key goes in `src/config.ts`.
- All UI strings go through i18n (`src/i18n/en.ts` + `de.ts`).
- Every phase ends with: tests green, lint clean, deployed to GitHub Pages, README updated.
- Commit in small steps with clear messages.

## Safety

- The disclaimer is persistent and never dismissible.
- Never hide airspace or weather-risk warnings behind toggles.
- Attribute every data source in the About dialog (`src/components/AboutDialog.tsx`).

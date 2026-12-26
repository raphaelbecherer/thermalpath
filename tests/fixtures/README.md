# Test fixtures

## `open-meteo-icon_d2-3x3.json`

A sample Open-Meteo multi-location response (`/v1/forecast?models=icon_d2&hourly=...`) for a
3 × 3 grid at 0.05° around Traunstein / Gmunden (lat 47.75–47.85, lon 13.55–13.65), one day,
08:00–19:00 local time, `wind_speed_unit=kmh`.

It follows the documented response layout (an array with one object per requested location, in
request order; `latitude`/`longitude` snapped to the model grid; `hourly.time` plus one array per
variable). The values are **synthetic but plausible** (a summer day with afternoon CAPE build-up
and a shower in the north-east at 18–19 h). The live API was not reachable from the environment
where this fixture was written, so it was not recorded from a real response.

`boundary_layer_height` and `lifted_index` are `null` throughout: Open-Meteo's DWD ICON models do
not provide them (they come from GFS), and the client must cope with that.

## `open-meteo-gfs_seamless-blh-recorded.json` and `open-meteo-ecmwf_ifs025-recorded.json`

**Real responses** recorded on 2026-12-16 from `api.open-meteo.com` for one point (lat 47.8,
lon 13.6), `forecast_days=1`, `timezone=auto`:

- `models=gfs_seamless&hourly=boundary_layer_height,lifted_index` — GFS **does** provide both.
  ThermalPath fetches them as a coarse supplementary source (Milestone 3).
- `models=ecmwf_ifs025&hourly=boundary_layer_height,lifted_index,sensible_heat_flux` — ECMWF
  IFS 0.25° provides **none** of them (all `null`).

A full ICON-D2 3 × 3 recording was attempted but Open-Meteo answered "Daily API request limit
exceeded" (the build environment shares its egress IP), so the synthetic fixture above remains
the main one.

## `terrarium-ridges.png`

A synthetic 256 × 256 Terrarium-encoded elevation tile (generated, not downloaded): east–west
ridges (`800 + 300·sin(2π·x/64)` m) on a gentle slope rising to the north. The E2E test serves
it for every AWS terrain tile request so slope/aspect and the sun factor have real structure.

## `sample-task.xctsk` and `sample-route.gpx`

Sample outputs of the XCTrack task (format version 1) and GPX writers for a synthetic triangle
near Gmunden (`tests/unit/export.test.ts`, which compares the writers' output with these files;
regenerate with `npx vitest -u tests/unit/export.test.ts`). They are meant for checking the
import in XCTrack and GPX viewers by hand.

## `igc/` — synthetic IGC flights

No real flights were available, so the IGC fixtures are **generated** by a deterministic flight
model (`tests/unit/helpers/igcSynth.ts`): a paraglider at constant airspeed in a constant wind,
flying a list of segments (ground, glide, thermal circles with a known climb and height gain,
circling in sink, S-turns, a straight-line climb), with small position and altitude noise. The
files are valid IGC (A, H and B records, `HFDTEDATE:DDMMYY,NN`, a G record) and are checked by
`tests/unit/igc.test.ts` with `toMatchFileSnapshot`: change the model and run `npx vitest -u` to
regenerate them.

- `xc-3h-feuerkogel.igc`: 2026-07-15, 1 s fixes, baro + GPS altitudes, ~3 h 03 min from
  Feuerkogel (5 min on the ground before takeoff, 3 min after landing), 11 thermals between
  0.6 and 3.0 m/s (three weak ones), plus searching circles in sink, S-turns and a straight
  climb that must not be counted as thermals.
- `local-gps-only.igc`: 2026-06-02, 2 s fixes, GPS-only logger (pressure altitude `00000`),
  40 min from Gmundnerberg with two thermals.
- `fly-demo.igc`: 2026-07-15, 2 s fixes, GPS-only, ~52 min airborne from the first fix east of
  Feuerkogel (three thermals of 1.6–2.5 m/s, glides, a final glide down to 700 m). Replayed as
  the GPS by Fly mode's demo and the Fly E2E test (snapshot-checked in `tests/unit/fly.test.ts`).
- `thermals-truth.json`: the ground truth (entry/exit time, climb, gain, position) of every
  thermal in both files.

### The sample flight of the Learn tab

`src/assets/sample-flight.igc` comes from the same model (`SAMPLE_XC` in `igcSynth.ts`) and is
snapshot-checked in `tests/unit/igc.test.ts` too, but it is part of the app: "Open the sample
flight" loads it for people who have no IGC file at hand. It is **simulated**, the app says so,
and it is never added to the personal hotspots.

It goes from Feuerkogel over the Traunstein, the Kasberg and the Sengsengebirge and back to
Ebensee in 4 h 09 min (92 km over three turnpoints, 13 thermals of 0.7–3.3 m/s). The way points
were laid out against the real terrain tiles: launch and landing are at ground level, and between
them the track stays more than 100 m above the ground. The date is 2023-07-08, so the app compares
it with the real archived forecast of that day; the simulated thermals know nothing about it.

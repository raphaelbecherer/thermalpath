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

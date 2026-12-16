# ThermalPath

Thermal forecast and route planning for paraglider pilots. ThermalPath combines weather forecasts, historical
thermal hotspots, terrain and sun exposure into one map, and suggests where to fly next.

> **ThermalPath gives estimates, not guarantees.** Always use your own judgement, an approved instrument and
> official weather/airspace briefings.

**Live:** https://raphaelbecherer.github.io/thermalpath/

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

What's in Milestone 1:

- A MapLibre map centred on Upper Austria / Salzkammergut (OpenFreeMap base map), with a 3D terrain toggle (AWS Terrarium tiles).
- Bottom tab bar: Map · Plan · Learn · Fly. (Plan, Learn and Fly arrived in Milestones 5, 6 and 8.)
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
    returns no data and hotspot = 0.5, so **scores currently top out at 80**. _(Changed in Milestone 6: the
    hotspot factor is now relative to the no-data default, so scores reach 100; see "Score scale" below.)_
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
- No API key is needed for this milestone.

### Milestone 4: launch sites and best window

- **Launch sites** (`public/data/sites.json`, 14 sites): Gmundnerberg, Grünberg, Feuerkogel, Katrin,
  Krippenstein, Schafberg, Zwölferhorn, Loser, Kasberg, Wurbauerkogel, Hochficht, Gaisberg, Stoderzinken
  and Planai. Each has id, name, region, lat/lon, launch elevation, usable wind directions (16-point compass,
  where the wind blows from), a short note in English and German, and optionally slope and aspect. The
  type is `SitesFile` in `src/lib/sites/types.ts`; `parseSites` validates it, and a unit test checks the
  shipped file. **Coordinates, elevations and wind directions are approximate.** They come from general
  public knowledge, not from an official site database or a site visit, and the file and the UI say so.
  Please check and correct them against the local clubs' site guides (DHV / ÖAeC data were not
  accessible from the build environment).
- **Map markers** for every site (24 px touch radius), coloured by the day's best launchable score. Tapping
  one opens its chart instead of the point info card.
- **Site list** ("Launch sites" button): search (ignores case and accents: "zwolf" finds Zwölferhorn), sort
  by rating, name or elevation, 64 px rows. Each row shows the day's rating: the best score among hours
  when the surface wind fits the launch, and its hour, or "Wind does not fit the launch".
- **Best-window chart**: one bar per hour 08:00–19:00 on a single 0–100 axis, coloured like the heatmap,
  hatched and faded below 50 % confidence. Under each bar: the confidence (%) and an arrow for the surface
  wind with a fit marker (✓ fits, ○ light, ! crosswind, ✕ wrong direction or too strong). The best window
  is highlighted, with peak and mean confidence above the chart. Tapping an hour moves the map's time
  slider there. A table view lists all hourly values. Weather-risk warnings for the site
  (overdevelopment, precipitation, wind at 850 hPa, too strong at launch) are always shown.
- **Pure functions with tests** (`src/lib/sites/`): `windFit`, `launchAspect`, `siteHourlyScores` (SPEC
  §4.2 score per hour at the launch), `bestWindow`, `siteRating`, `filterAndSortSites`, `parseSites`.

How a site is scored:

- **Point forecasts.** All sites are fetched together, one multi-location request per model
  (`loadPointForecasts` in `src/lib/forecast/points.ts`): ICON-D2 (ICON-EU fills missing hours), the GFS
  boundary layer height and the ICON-EU comparison for the confidence. That is 3 requests per day, cached in
  IndexedDB for 1 h. They are only made while the sites panel is open. Each site is a 1 × 1 forecast
  grid, so the score code is the same as for the heatmap.
- **Terrain at a launch**: the launch elevation, and a 25° slope facing the mean of the usable wind
  directions (a launch faces into its wind) for the sun factor. The sun position is computed at the site.
  A site can override both with `slope` / `aspect`.
- **Wind fit** (surface wind, `config.sites.windFit`): below 5 km/h counts as light (fine from any launch),
  above 25 km/h is too strong, within ±22.5° of a listed direction fits, up to 30° beyond that is
  crosswind, anything else is the wrong direction.
- **Best window** (`config.sites.bestWindow`): only hours whose wind fits (or is light) count. The best
  launchable hour must reach 20. The window is the run of consecutive such hours scoring ≥ 75 % of that
  peak with the highest total (ties go to the earlier run).

### Rest of Phase 1

- **KK7 hotspots** layer toggle (off by default): KK7's thermal hotspot raster tiles
  (`thermals_all_all`) at 65 % opacity. Since Milestone 6 the tile intensity is also read into the
  score while the layer is on (see Milestone 6). **Not verified:** thermal.kk7.ch was
  not reachable from the build environment, so the tile URL template (XYZ, `?src=` parameter) and the licence
  (CC BY-NC-SA 4.0, attribution to thermal.kk7.ch) are from memory. Please check them on thermal.kk7.ch. If
  tile use turns out not to be allowed, drop the layer (`config.hotspots`).
- **Airspace** layer toggle (on by default): OpenAIP airspaces for the view (snapped to 0.5°, cached in
  memory), red for restricted, danger, prohibited, CTR, TMA and similar, blue for the rest, with labels
  for name, class and limits. **It needs `VITE_OPENAIP_KEY`.** Without a key the forecast panel always
  shows "Airspace layer unavailable … check official airspace charts", even when the toggle is off. The
  OpenAIP response parsing (`src/lib/airspace/`) follows OpenAIP's documented enums but was only tested
  against a hand-written fixture, since no key was available. The key is sent as the `apiKey` query
  parameter to avoid a CORS preflight.
- **Load time:** an E2E test throttles the network to 4G (9 Mbit/s, 60 ms) and checks that the map is ready
  in < 3 s (about 1.1 s locally, uncompressed). The main bundle is ~115 kB gzip; MapLibre (~310 kB gzip)
  loads lazily.

With this, every Phase 1 feature in SPEC §5 is in place.

### Milestone 5: plan mode

The **Plan** tab keeps the map and adds a planning panel (left on wide screens, a bottom sheet on
phones). Weather-risk warnings stay visible on top.

- **Task:** launch → goal, or a triangle (launch → turnpoint 1 → turnpoint 2 → back to launch).
  Pick the launch from the site list, or tap the map: taps fill the launch, then the goal or the
  turnpoints; tapping a launch-site marker uses that site (with its launch elevation). A complete
  task moves its last point on the next tap.
- **Glider polar:** EN-A, EN-B (default), EN-C or custom (trim speed, best glide, min sink, top
  speed; custom values are validated). Presets: EN-A 36 km/h · 8.5 · 1.1 m/s · 46 km/h; **EN-B
  38 km/h · 9 · 1.1 m/s · 50 km/h** (SPEC); EN-C 39 km/h · 10 · 1.0 m/s · 55 km/h.
- **Glide margin** (default 300 m above the terrain on arrival), **take-off day and hour**.
- **Compute route** draws the suggested route (cyan), up to two **alternatives** (grey, dashed;
  tap one to select it), the task, and the selected route's thermal waypoints with ETA, expected
  climb and altitude band. The panel lists distance, duration, arrival time and a **confidence
  rating** per route, and a waypoint table (ETA, climb and climb time, altitude band).
- **Export:** XCTrack task (`.xctsk`) and GPX. **Save / load / delete plans** in localStorage
  (`thermalpath.plans.v1`; the task and settings are saved, routes are recomputed).
- **Airspace:** the route is checked against the loaded OpenAIP airspace. **Without
  `VITE_OPENAIP_KEY` the panel always shows "Route NOT checked against airspace"** (also when
  collapsed); the same warning appears if airspace for the task area is not loaded. Airspace is
  now fetched even while its layer is hidden, because the planner needs it.

How the planner works (`src/lib/routing/`, pure functions, unit-tested):

- **Polar** (`polar.ts`): a parabola `sink(v) = minSink + k·(v − vMinSink)²`, fitted so that the
  best glide (tangent from the origin) is at trim speed with the given glide ratio.
- **Glide in wind** (`glide.ts`): the 850 hPa wind (interpolated via u/v) at each leg's
  midpoint. The airspeed between min-sink speed and full bar that maximises the glide ratio over
  the ground is flown; the crosswind is crabbed out. Head- and tailwind change both speed and
  height loss; a headwind faster than the glider makes the leg impossible.
- **Thermal waypoints** (`thermals.ts`): the score model is evaluated on every ~500 m terrain
  cell (score, confidence, climb, ceiling). Cells scoring **≥ 25** are clustered greedily (the
  strongest first; within 1.5 km of a waypoint seed they join it; at most 800 waypoints). The
  threshold was 25 because, without hotspot data, scores topped out at 80 and an average 2 m/s day
  scored ~35. _(Milestone 6: on the new relative scale the threshold is **30**, see "Score scale".)_ The launch gets its own "house thermal" waypoint when a qualifying cell is within
  600 m.
- **Net climb** = climb estimate × 0.8 − (glider min sink − 1.1 m/s); thermals under 0.5 m/s are
  ignored. A thermal's top is its usable ceiling − 100 m, and below any restricted-airspace floor
  above it.
- **A\*** (`astar.ts`, `planner.ts`) over (thermal, task leg) states. Edge cost = glide time +
  time to climb at the next thermal to its top. The climb time is divided by
  `0.7 + 0.3 · confidence`, so doubtful thermals count as slower. The heuristic (remaining
  distance via the turnpoints at the fastest possible ground speed) is admissible. Turnpoints are
  flown through (to their centre). In the route itself the last climb before goal only goes as
  high as the final glide needs.
- **Terrain:** every glide arrives at a thermal or goal at least the **glide margin** above the
  terrain, and keeps **150 m** clearance en route (terrain sampled every 250 m). Leaving the
  launch you fly along the slope, so the first glide needs 50 m (en route and on arrival) and
  ignores terrain within 1.5 km of the launch. The launch altitude is the site's launch
  elevation, but never below the terrain model there.
- **Airspace** (`airspace.ts`, Turf): restrictive types (restricted, danger, prohibited, CTR, TMA,
  TRA, TSA, ATZ, CTA, …) are obstacles. A glide that touches one whose floor is the ground or
  given AGL (unknown in MSL) is rejected. A floor in MSL or as a flight level caps the departure
  altitude of the glide at floor − 100 m. Upper limits are ignored: flying over airspace is never
  planned. A task point inside a ground-based restricted area is reported instead of a route. A
  randomised unit test checks that no route ever touches restricted airspace below its floor.
- **Alternatives:** the search is repeated with a 15-minute penalty for every thermal the better
  routes already use; an alternative must differ and be at most 1.75 × slower.
- **Confidence** of a route = 0.7 × mean + 0.3 × lowest confidence of its thermals (high ≥ 65 %,
  medium ≥ 45 %, low below).
- **Performance:** a 100 km task over a full 40 000-cell view (800 thermal waypoints, hilly
  terrain, wind, three airspaces) with two alternatives takes ~0.3–0.4 s in the unit test
  (limit 2 s); in the E2E test the route computes in ~0.1 s.

Where the data comes from: the planner uses the forecast, terrain and airspace **loaded for the
visible map area**. If the task is not inside it, the map first moves to the task area, waits for
the forecast and terrain there, then computes. The route uses **one forecast hour** (the take-off
hour) for the whole flight.

**XCTrack task** (`src/lib/export/xctsk.ts`, JSON format version 1): `TAKEOFF` at the launch
(400 m), `SSS` at the launch (exit start, 1000 m, start gate at the take-off time), the
turnpoints (400 m), and the goal as `ESS` and last turnpoint (400 m cylinder, deadline 8 h after
take-off, at most 23:59 UTC). Optionally the route's thermals are added as turnpoints between
the task points. **GPX 1.1** (`gpx.ts`): task points and thermals as waypoints, the route and
each alternative as `rte` with ETAs as point times. Sample outputs: `tests/fixtures/sample-task.xctsk`
and `tests/fixtures/sample-route.gpx`. **Not verified in the XCTrack app** (no device in the build
environment); the format follows XCTrack's published task format v1. Please import the sample
task on a phone once and report any problem.

Design decisions and limitations (made autonomously, revisit as needed):

- No ridge or wave lift, no thermal drift with the wind, no changing forecast during the flight,
  no final-glide MacCready optimisation; thermal climbs go to the top of each thermal.
- Thermals are as good as the score model. Since Milestone 6 your own uploaded flights (and KK7,
  while its layer is on) shift the score; without that data thermal positions follow sun,
  terrain and the forecast only.
- Turnpoint cylinders are flown to their centre (slightly conservative).
- Airspace vertical limits use OpenAIP's limits as parsed; AGL floors are treated as touching the
  ground. Without an OpenAIP key nothing is checked, and the UI says so.
- The plan panel and Turf are loaded lazily with the Plan tab; the main bundle stays ~117 kB
  gzip.

### Milestone 6: learn mode

The **Learn** tab keeps the map and adds a panel (left on wide screens, a bottom sheet on phones).
Weather-risk warnings stay visible on top.

- **Upload** an IGC file with the file picker or by dropping it on the panel or the map. A 3 h
  flight at 1 s parses and is analysed in ~25–30 ms in the browser (E2E) and ~10 ms in the unit test
  (limit 2 s). Files that are not IGC, have no fixes or no date are reported.
- **Track** on the map, coloured by climb rate (dark blue −3 m/s … grey 0 … red +3 m/s), the
  detected thermals as markers (grey = weak), stats (takeoff/landing time, duration, track and
  straight distance, max distance from takeoff, max altitude, total climb, best climb and worst
  sink, average climb in thermals, time in thermals, glide ratio while gliding) and a **thermal
  list** (time, average climb, height gained, duration, forecast score there). Tapping a thermal
  (in the list or on the map) flies the map to it and sets the forecast hour to that thermal's.
- **Forecast comparison** for the flight's day: the thermal score heatmap for the flight's hour
  (hour selector), the **planner's suggested route** for the same task (takeoff → landing, or
  takeoff → farthest point → landing when the flight returned near its takeoff), **missed thermals
  within glide range** (tap to show) and **time lost in weak climbs**, plus how many of your
  thermals were in forecast thermal areas and the measured / forecast climb ratio (a calibration
  hint for the score model).
- **Personal hotspots**: every uploaded flight's thermals and a coarse trace of the track (a point
  every 500 m) are stored locally in IndexedDB (`thermalpath-learn`); nothing is uploaded. They
  build a personal hotspot grid that feeds the score's hotspot input everywhere (heatmap, info
  card, launch-site ratings, Plan mode). A **My hotspots** layer toggle (Map tab layers and Learn
  panel) shows it; **Clear my hotspot data** (with confirmation) deletes it.

How it works (all pure functions with unit tests):

- **IGC parser** (`src/lib/igc/parser.ts`): a small typed parser instead of the `igc-parser`
  package (no dependency, no `any`, only what we need). A record (logger), H records (date in
  both `HFDTE` forms, pilot, glider type and id, site), B records (time, position, validity,
  pressure and GNSS altitude). Times roll over past midnight UTC; duplicate or broken fixes are
  skipped with a warning. The analysis uses the pressure altitude when ≥ 90 % of the fixes have
  one, else GPS.
- **Analysis** (`analysis.ts`, thresholds in `DEFAULT_ANALYSIS_CONFIG`): vario and ground speed
  over a centred 10 s window, **turn rate** as the net heading change over a centred 20 s window
  (so S-turns cancel out). **Circling** = |turn rate| ≥ 6 °/s; circling runs ≥ 40 s, merged
  across gaps ≤ 20 s. A **thermal** is a circling run with a positive climb (≥ 0.3 m/s average and
  ≥ 50 m gain), **trimmed** to the part from its lowest point to its top, so searching circles in
  sink before or after it don't dilute the climb. Position = mean of the circles (drifted centre);
  the circling entry is kept as well (closer to the trigger). Takeoff and landing = first / last
  moment of ≥ 20 s at ≥ 4 m/s ground speed. Tested against synthetic IGC fixtures with known
  thermals (`tests/fixtures/igc/`, see its README): every thermal found, nothing else (searching
  circles, S-turns, straight climbs), climb within 0.25 m/s, entry/exit within 20 s.
- **Comparison** (`src/lib/learn/compare.ts`, `DEFAULT_COMPARE_CONFIG`):
  - The forecast thermal waypoints are computed for **every flight hour** (same score model and
    clustering as Plan mode); the track is checked every 30 s while gliding against the waypoints
    of that hour.
  - **Missed thermal** = forecast waypoint with score ≥ 45, within **safe glide** (the polar's
    best glide × 0.8 for wind and speed-to-fly, arriving ≥ 300 m above the terrain at the
    waypoint) at some moment, and no thermal of yours within 1.5 km. Listed by score, one per
    2 km, at most 10, with when it was in reach, how far, and the arrival height.
  - **Weak climb** = a thermal below 60 % of your **reference climb** (mean of your best third of
    thermals). **Time lost** = time in it − height gained / reference climb.
  - **Suggested route**: the Plan-mode planner (A\*, polar from the Plan tab, 300 m glide margin)
    with the forecast of the takeoff hour. **It is not checked against airspace** (post-flight
    comparison) and the panel says so. The flight's own thermals are left out of the hotspot
    input for the whole comparison, so the forecast is not "helped" by the flight it is compared
    with.
- **Forecast for the flight's day** (`src/lib/learn/archive.ts`, `src/store/learnStore.ts`):
  dates up to 85 days back use the normal endpoint (`api.open-meteo.com` also serves past days,
  about three months; verified from the build environment); older dates use Open-Meteo's
  **historical forecast API** (`historical-forecast-api.open-meteo.com`, ICON-D2/EU, from 2022).
  The same grid batching, model fallback, GFS boundary-layer supplement and ICON-EU comparison as
  the Map tab apply (≈ 4–6 requests per flight). Past days are cached for **7 days** in a separate
  IndexedDB database (`thermalpath-archive`): an archived forecast does not change, so the 1 h TTL
  of live forecasts would only waste requests. Flights in the future, before 2022 or in an area too
  large for the request budget get a message instead, and the analysis still works offline.
  **Not verified:** the historical-forecast host was blocked by the build environment's network
  policy, so only its documented interface (identical to `/v1/forecast` with
  `start_date`/`end_date`) was used; the E2E test mocks it. While the Learn tab is open the map
  does not load today's forecast for the view.
- **Personal hotspot grid** (`src/lib/hotspots/personal.ts`, `DEFAULT_HOTSPOT_CONFIG`): a sparse
  ~250 m kernel-density grid. Each thermal adds a Gaussian (σ 600 m) weighted by its climb
  (climb / 1.5 m/s, clamped 0.4–1.5) → K; the stored track adds a Gaussian (σ 1 km) normalised so
  one pass ≈ 1 → C. Then H = 1 − e^(−K/1.5) (one thermal ≈ 0.5, three ≈ 0.86),
  c = 1 − e^(−C/2), and
  **hotspot = 0.5 + 0.5·H − 0.2·c·(1 − H)** (0..1), **density = max(H, c)** (feeds the
  confidence). A thermal raises the value above the neutral 0.5; a place you often flew over
  without finding lift drops it to at most 0.3; where you never flew there is **no data** and the
  score uses the neutral default. Building the grid takes a few ms per flight.
- **KK7 in the score** (`src/lib/hotspots/kk7.ts`): while the KK7 layer is on, the tiles of the
  view (zoom 10, ≤ 16 tiles) are fetched, decoded and read as intensities. KK7's palette is not
  documented; the hue is mapped from blue (0.2) to red (1), scaled by opacity. KK7 marks only
  places where thermals were recorded, so a marked pixel never lowers the score:
  hotspot = 0.5 + 0.5·intensity, density 0.6. **Reading pixels needs CORS headers on the tiles**;
  if thermal.kk7.ch does not send them, the layer still displays and the score silently ignores
  KK7 (not verifiable from the build environment). Where both exist, personal and KK7 values are
  averaged weighted by their densities.

#### Score scale (the former 80 cap) and the Plan threshold

Until now `hotspotB = 0.6 + 0.4 · hotspot` with hotspot = 0.5 everywhere, so every score was
multiplied by 0.8 and **topped out at 80**, and the Plan threshold (25) and the best-window minimum
(20) were tuned to that. With hotspot data some cells would now gain up to +25 % and others lose,
on a scale whose "neutral" was 80 % of the maximum. That made the heatmap colours, the threshold
and the scores of cells with and without data hard to compare. Decision:

- The hotspot factor is **relative to the no-data default**: `hotspotB / hotspotB(0.5)` = 0.75
  (hotspot 0) … **1 (no data or neutral)** … 1.25 (hotspot 1), and the score is clamped to 100.
  Without hotspot data scores now reach 100 (all old scores × 1.25); with data a cell moves at most
  ±25 % from its forecast-only score. Set `hotspot.relative: false` in `DEFAULT_SCORE_CONFIG` for
  the literal SPEC form.
- The **Plan threshold is 30** (the old 25 × 1.25 ≈ 31, rounded down to stay a little more
  permissive) and the **best-window minimum 25** (20 × 1.25). Because the threshold is applied to
  the hotspot-adjusted score, it adapts by itself once hotspot data exists: a known house thermal
  (hotspot ≈ 1) qualifies when the forecast alone gives ≥ 24, a place you often flew over without
  lift needs ≥ ~37, and areas without data behave exactly as before.
- The confidence now uses the hotspot density where there is data (it counted 0.5 before).

Design decisions and limitations (made autonomously, revisit as needed):

- Thermal detection is circling-based by design (SPEC); straight-line lift (ridge, convergence,
  dolphin flight) is not a thermal. Weak circling climbs below 0.3 m/s are not counted.
- Missed thermals use still-air glide with a 0.8 safety factor, not the actual wind along the
  line; they are forecast candidates, not proof that lift was there.
- The comparison uses the forecast grid that the flight area needs (0.05°–0.1° for a typical
  XC), terrain from AWS tiles, and the polar selected in the Plan tab (EN-B by default).
- The personal hotspot grid is rebuilt in memory from the stored flights at start-up; at around
  a hundred flights this still takes well under a second.
- The suggested route uses one forecast hour (the takeoff hour), like Plan mode.

### Milestone 7: PWA (offline, installable)

- **Installable PWA** via `vite-plugin-pwa` (`generateSW`). The web app manifest is generated
  from `src/config.ts` (`config.pwa`) by `src/pwa/workbox.ts`; `id`, `scope` and `start_url` follow
  the deploy base (`/thermalpath/`, or `VITE_BASE`). Icons (192, 512, maskable 512, Apple touch
  180, favicon.ico) are generated from `public/favicon.svg` with `npm run icons`
  (`@vite-pwa/assets-generator`, config in `pwa-assets.config.ts`) and **committed**, so the
  build and CI do not need `sharp`.
- **App shell precached**: every built JS/CSS/HTML/icon file, including the lazily loaded MapLibre,
  Plan and Learn chunks, the MapLibre worker and `data/sites.json`. Navigations fall back to
  `index.html` offline.
- **Runtime caching** (rules in `src/pwa/workbox.ts`, limits in `config.pwa.caches`):

  | Resource                      | Strategy                         | Limit               |
  | ----------------------------- | -------------------------------- | ------------------- |
  | OpenFreeMap style + TileJSON  | NetworkFirst (4 s timeout)       | 30 entries, 30 days |
  | OpenFreeMap vector tiles      | CacheFirst                       | 4000, 30 days       |
  | OpenFreeMap glyphs            | CacheFirst                       | 200, 365 days       |
  | OpenFreeMap sprites           | StaleWhileRevalidate             | 20, 30 days         |
  | Terrarium terrain tiles (AWS) | CacheFirst                       | 3000, 60 days       |
  | KK7 hotspot tiles             | CacheFirst                       | 1000, 60 days       |
  | Open-Meteo                    | not cached by the SW (IndexedDB) | –                   |
  | OpenAIP                       | **never** cached by the SW       | –                   |

  Only CORS `200` responses are cached (opaque responses would cost ~7 MB of quota each), and
  every cache purges itself on quota errors. The style/TileJSON are network-first because the
  TileJSON names the current, versioned tile set.

- **OpenAIP key never stored**: the airspace request URL carries the API key, so the service worker
  does not touch it. Instead the app keeps the **parsed** airspace GeoJSON in IndexedDB
  (`thermalpath-airspace`) keyed only by the snapped bbox: fresh for 24 h, and a copy up to 30 days
  old is shown when OpenAIP cannot be reached, labelled "saved copy: offline, may be outdated".
  Without a key the layer still degrades as before (notice shown, routes marked unchecked).
- **Last forecast offline, never shown as current**: expired forecasts (TTL still 1 h) are now kept
  in IndexedDB for 48 h. When the device is offline, or Open-Meteo fails (e.g. the daily rate
  limit), the loaders fall back to the saved copy (`ForecastCache.getOrFetch`) and report its fetch
  time (`staleSince`). If the view moved, the last fetched forecast of the same day is used. A
  non-dismissible banner then says **"Offline: forecast from 14:05"** (or "Forecast service
  unreachable"), and for a saved copy older than the TTL "fetched N hours ago — NOT current",
  and the status line reads "saved copy". The **confidence is scaled down by age**
  (`DEFAULT_SCORE_CONFIG.confidence.stale`: × 1 up to 1 h, linearly to × 0.4 at 24 h) in the
  heatmap, info card, site ratings and the route planner. Back online, the forecast and site
  ratings reload automatically. Weather-risk and airspace warnings are unaffected and stay visible.
- **Save area offline** (site detail in the Sites panel): stores the base map (style, TileJSON,
  vector tiles z6–14, sprites, Latin glyph ranges), Terrarium terrain (z6–13) and, if the KK7 layer
  is on, KK7 tiles (z8–12) within 15 km of the launch into the same runtime caches. The tile list
  comes from pure helpers in `src/lib/offline/tiles.ts`; `planTiles` keeps it within **1500 tiles**
  by dropping the highest zoom levels first (a 15 km area at these zooms needs ~800 tiles,
  roughly 20–40 MB, so the limit only matters if the settings are raised). Already cached tiles
  are skipped; the app asks for persistent storage. Forecasts are not part of this; they are saved as you view them.
- **Update flow**: `registerType: 'prompt'`. When a new version is waiting, a "A new version of
  ThermalPath is available — Reload / Later" prompt appears; the app also checks for updates hourly.
  On first install a short "ready to work offline" note is shown.
- **Install**: on browsers with `beforeinstallprompt` (Chrome, Edge, Android) an "Install" prompt
  appears; on iPhone/iPad Safari a hint explains Share → "Add to Home Screen" (dismissible, once).

Design decisions and limitations (made autonomously, revisit as needed):

- `generateSW` over `injectManifest`: every rule is declarative, and "Save area offline" writes
  straight into the same named caches from the page, so no custom worker code is needed. Tiles
  saved this way are not counted by Workbox's expiration until they are first served, so the entry
  limits are soft for saved areas.
- The E2E suite runs with `serviceWorkers: 'block'` (Playwright's `page.route` mocks don't see
  requests a service worker makes); `tests/e2e/pwa.spec.ts` turns it on and mocks on the browser
  context. It checks registration and scope, the manifest and its icons, the app shell offline
  (`context.setOffline`), the fresh-cache offline banner, an aged (stale) forecast with "NOT
  current", lazy chunks offline, and recovery when back online.
- Saved forecasts are only kept for 48 h: older weather is not worth showing, even marked.
- The service worker only exists in production builds (`npm run build && npm run preview`), not
  in `npm run dev`.

### Milestone 8: Fly mode and the OGN relay

The **Fly** tab is an in-flight display (SPEC §5 Phase 4). **It is not a certified flight
instrument and does not replace a vario or an airspace device.**

- **Disclaimer on entry:** a big, clear notice (not an instrument, no replacement for a vario,
  airspace device or briefing; GPS altitude and vario are delayed) must be acknowledged once
  per browser session (`sessionStorage`). The app-wide disclaimer bar stays visible.
- **Position source:** device GPS (`navigator.geolocation.watchPosition`, high accuracy) or a
  **demo** that replays a synthetic IGC flight (`tests/fixtures/igc/fly-demo.igc`, generated by
  the test flight model) as if it were the GPS, at ×1 / ×4 / ×16. The demo is clearly marked
  "DEMO — simulated flight".
- **HUD** (dark, high contrast, glove-size buttons): a large arrow to the next target relative
  to the **GPS course** while moving (≥ 2 m/s), else the **compass** (`deviceorientation`,
  permission asked on iOS), else north-up; distance and bearing; expected climb; the
  **glide margin** (green / amber / red); GPS altitude; a **GPS vario** labelled "GPS vario,
  delayed" (least-squares slope of GPS altitude over 10 s); a small north-up radar (target,
  live pilots and thermals) instead of a map; the spoken cue as text.
- **Data:** the map is hidden in Fly mode, but the existing stores load the forecast (today,
  current hour), terrain and airspace for 15 km around the pilot, and reload when the pilot gets
  within 5 km of the edge. Weather-risk warnings, the offline/stale-forecast banner and the
  airspace status ("Airspace NOT checked" without an OpenAIP key; "Inside restricted airspace"
  when the position is inside one) are always shown.
- **Re-routing every 30 s** (`src/lib/fly/decide.ts`, pure and unit-tested), and at once when
  new data arrives, a turnpoint or the target is reached, or the plan changes:
  - **With a plan** (the Plan tab's task or a saved plan): `planRoute` from the current
    position and altitude through the remaining task points; the arrow points to the route's
    next waypoint (thermal, turnpoint or goal). In flight the launch relaxations are off (the
    first glide keeps the 150 m en-route clearance and the glide margin applies on arrival).
    Turnpoints count as reached inside 400 m (as in the XCTrack export). If there is no route
    from here, the best reachable thermal is shown with a note.
  - **Without a plan: best reachable thermal.** A thermal waypoint qualifies when a straight
    glide there in the 850 hPa wind arrives with the glide margin, keeps 150 m above the
    terrain on the way, stays below any restricted-airspace floor, its top is ≥ 100 m above the
    arrival altitude and its net climb is ≥ 0.5 m/s. The winner maximises
    `netClimb · (0.7 + 0.3 · confidence) / (1 + glideTime / 300 s)`. Thermals within 300 m
    (the one you are in) are skipped. If none qualifies the HUD says "No thermal reachable with
    the glide margin. Look for a landing field."
- **Glide margin class** (`src/lib/fly/glide.ts`): the routing library's speed-to-fly in the
  850 hPa wind, terrain sampled every 250 m. **Green:** arrival ≥ the plan's glide margin
  (default 300 m AGL) and ≥ 150 m clearance en route. **Amber:** arrival ≥ 100 m and ≥ 50 m
  clearance. **Red:** less, or not reachable against the wind. For every glide calculation
  **50 m are subtracted from the GPS altitude** (`config.fly.gpsAltSafetyM`): browsers report
  height above the WGS84 ellipsoid (~48 m above MSL in the Alps) or MSL depending on the device,
  and GPS altitude is noisy. The displayed altitude is the raw GPS value.
- **Audio cues** (Web Speech API, en + de): "Next thermal 1.2 kilometres, bearing 240,
  expected 2 metres." / "Nächste Thermik 1,2 Kilometer, Kurs 240, erwartet 2 Meter."; turnpoint
  and goal variants; "Warning, glide margin low." first when red. Rate limit: at most one cue per
  15 s; spoken when the target changes, when the margin turns red, otherwise every 60 s. Mute
  toggle (remembered).
- **Screen Wake Lock** keeps the screen on (re-acquired when the page becomes visible); where the
  API is missing or refused, the HUD says to disable auto-lock. A **Full screen** button where
  supported.
- **Battery saver** (remembered): GPS polled every 10 s instead of watched, re-routing every
  90 s, a 40 s vario window, no radar, no animations, a 10 s display refresh.
- **Live pilot data:** when `VITE_RELAY_URL` is set, the app opens a WebSocket to the relay
  (`/ws?lat&lon&radius_km=30`, position rounded to 0.01°), reconnects with backoff and
  re-subscribes after moving 5 km. Otherwise the HUD says **"Live pilot data not configured"**.
  **How live climbs change the target** (`src/lib/fly/live.ts`): live thermals up to 10 minutes
  old count, with freshness `f = 1 − age/10 min`. A forecast thermal within 1 km of a live
  climb gets its climb × `1 + 0.5 · f · min(1, liveClimb / 2 m/s)` and its confidence raised to
  at least `0.5 + 0.4 · f`; a live climb with no forecast thermal within 1 km becomes a target of
  its own (net climb = the observed climb, confidence `0.2 + 0.6 · f`, top = forecast ceiling or
  the highest altitude seen + 300 m). Targets boosted this way are marked "boosted by live
  climbs". The same merged list feeds the plan re-routing.
- Fly mode is its own lazily loaded chunk (~12 kB gzip plus the 17 kB demo flight); the main
  bundle is unchanged.

**OGN relay** (`server/`, FastAPI, Python 3.12; details in [server/README.md](server/README.md)):
reads the OGN APRS feed (read-only login, passcode −1, range filter around the Alps), parses
position beacons with a small tested parser, keeps minutes of positions per aircraft (gliders,
hang gliders, paragliders), derives climb (least squares over 30 s) and circling (≥ 300° turned in
40 s), merges circling climbs into live thermals, and streams nearby aircraft and thermals on
`/ws?lat&lon&radius_km` every 5 s; `/health` reports its state. **OGN data usage rules:**
aircraft with the no-tracking or stealth flag and devices registered as "not tracked" in the OGN
device database are never stored or streamed; clients only get anonymous ids that change daily;
nothing is persisted. CI runs `ruff` and `pytest` for it (separate job; the Pages deploy does
not depend on it). **Not deployed** (no hosting account): see server/README.md for Fly.io and
Azure Container Apps, then set the repository variable `VITE_RELAY_URL`.

Testing: unit tests for vario, heading, glide margin, live boost, target selection (with and
without a plan, live climbs, terrain, airspace), cue text (en/de) and rate limit, replay;
component tests for the disclaimer gate and HUD; Playwright E2E for the demo replay (arrow,
distance, climb, margin, vario, cue text, battery saver, disclaimer once per session), a
scripted GPS (`navigator.geolocation` replaced by an init script, with altitude) including plan
re-routing to a goal, permission denied, and Playwright's geolocation mock (no altitude →
"Waiting for GPS altitude"). The E2E pins the browser clock to 13:00 because Fly mode uses the
current hour's forecast.

Design decisions and limitations (made autonomously, revisit as needed):

- Not tested on a phone in flight. GPS altitude and the GPS vario lag by several seconds;
  compass headings from `deviceorientation` vary a lot between devices.
- The forecast is today's, for the current hour (08–19 h); at night the HUD will find no
  thermals. One forecast hour is used per decision, no thermal drift with the wind.
- No landing-field database: when nothing is reachable the HUD only says so.
- Speech needs a voice for the language on the device; the cue is also shown as text.
- The relay's live thermals are heuristics from other pilots' tracks; a "live" thermal can be
  gone by the time you get there (hence the 10-minute fade).

## Development

```bash
npm install
npm run dev        # http://localhost:5173/thermalpath/
npm test           # unit tests
npm run test:e2e   # Playwright E2E (Open-Meteo is mocked from tests/fixtures)
npm run lint
npm run build
npm run icons      # regenerate PWA icons from public/favicon.svg (output is committed)
```

Copy `.env.example` to `.env` and set `VITE_OPENAIP_KEY` to enable the airspace layer and the
airspace check in route planning. Without it, routes are planned but marked as not checked.
Set `VITE_RELAY_URL` (e.g. `http://localhost:8000`) to show live pilots from a running relay in
Fly mode; without it Fly mode says "Live pilot data not configured".

OGN relay (`server/`, Python 3.12):

```bash
cd server && python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
ruff check . && ruff format --check . && pytest
uvicorn app.main:app --port 8000
```

## Deployment

On every push to `main`, `.github/workflows/deploy.yml` lints, tests, builds and deploys to GitHub Pages.
For a first deploy:

1. Go to repo **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Add a `VITE_OPENAIP_KEY` repository secret (free key from openaip.net) for the airspace layer
   and the route planner's airspace check.
3. Optional, once the OGN relay is deployed (see [server/README.md](server/README.md)): add a
   repository variable `VITE_RELAY_URL` for live pilot data in Fly mode. The workflow's
   `server` job lints and tests the relay; it does not deploy it.

## Tech stack

Vite · React · TypeScript · vite-plugin-pwa (Workbox) · Web Speech / Wake Lock / Geolocation APIs · MapLibre GL JS · Open-Meteo (DWD ICON, NOAA GFS) · OpenAIP · KK7 · suncalc · Turf · Zustand · Tailwind CSS · Vitest · Playwright · FastAPI (OGN relay, pytest, ruff) · Open Glider Network. See [SPEC.md](SPEC.md) for the full plan.

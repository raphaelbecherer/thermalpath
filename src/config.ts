/// <reference types="vite/client" />
/**
 * Central configuration: every external URL and key lives here (SPEC §3). Also imported by
 * vite.config.ts (for the service worker's runtime caching), so it must not depend on the DOM.
 */

export const config = {
  map: {
    /** OpenFreeMap OpenMapTiles vector tiles (TileJSON), styled by src/map/basemapStyle.ts. */
    vectorTilesUrl: 'https://tiles.openfreemap.org/planet',
    /** Salzkammergut: the curated launch sites fill the first view. [lng, lat] */
    initialCenter: [13.62, 47.7] as [number, number],
    initialZoom: 9.2,
    /** Narrow screens start a little further out. */
    initialZoomNarrow: 8.6,
    /** "Show my position" zooms in at least this far. */
    locateMinZoom: 9,
    maxPitch: 75,
  },
  terrain: {
    /** AWS open terrain tiles, Terrarium PNG encoding. */
    terrariumTilesUrl: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    maxZoom: 15,
    exaggeration: 1.3,
  },
  forecast: {
    openMeteoBaseUrl: 'https://api.open-meteo.com/v1/forecast',
    /** DWD ICON-D2 (2 km, 48 h). */
    primaryModel: 'icon_d2',
    /** DWD ICON-EU (7 km, 120 h): fills hours beyond ICON-D2's horizon and areas outside it. */
    fallbackModel: 'icon_eu',
    /** ICON-D2 grid extent [w, s, e, n] (open-meteo Icon.swift: 43.18N/-3.94E, 1215×746 @ 0.02°). */
    primaryDomain: [-3.94, 43.18, 20.34, 58.08],
    /**
     * Coarse request grids in degrees, finest first. The finest one whose point count fits
     * maxGridPoints is used; values are bilinearly interpolated client-side.
     */
    gridSteps: [0.05, 0.1, 0.15, 0.2, 0.25, 0.5],
    /**
     * Rate limits: Open-Meteo's free tier allows 600 calls/min and 10 000/day, and every
     * location in a multi-location request counts (×2 for our 20 variables). Keep grids small.
     */
    maxGridPoints: 150,
    /**
     * One request per view: a pause between smaller ones would save no quota, only make people
     * wait (Open-Meteo takes up to 1000 locations and works on one request per client at a time).
     */
    maxLocationsPerRequest: 150,
    /** Between further requests for longer lists; after HTTP 429 a multiple of it. */
    requestDelayMs: 1000,
    /**
     * A view whose forecast failed is not asked for again by itself before this (ms); longer
     * when the service has no more requests for us this hour or day.
     */
    retryAfterMs: 60_000,
    quotaRetryAfterMs: 15 * 60_000,
    /** Each location's own local time zone; all slider hours are local. */
    timezone: 'auto',
    cacheTtlMs: 60 * 60 * 1000,
    cacheDbName: 'thermalpath-forecast',
    cacheStoreName: 'grids',
    /** Slider: today + 2 days, 08:00–19:00 local (SPEC §5). */
    extraDays: 2,
    firstHour: 8,
    lastHour: 19,
    /** Map overlay rendering. */
    rasterSize: 256,
    maxWindArrows: 260,
    /** Minimum zoom for loading forecasts (wider views exceed the rate-limit budget). */
    minZoom: 6.5,
    /**
     * Cheap supplementary requests on coarse grids (few points, few variables). Failures are
     * ignored. ICON on Open-Meteo has no boundary_layer_height / lifted_index; GFS does.
     */
    supplements: {
      blh: {
        model: 'gfs_seamless',
        variables: ['boundary_layer_height', 'lifted_index'],
        gridSteps: [0.25, 0.5, 1, 2],
        maxGridPoints: 30,
        tag: 'blh',
      },
      /** ICON-EU next to ICON-D2: model agreement feeds the confidence value. */
      comparison: {
        model: 'icon_eu',
        variables: [
          'temperature_2m',
          'dew_point_2m',
          'shortwave_radiation',
          'cloud_cover_low',
          'wind_speed_850hPa',
        ],
        gridSteps: [0.1, 0.15, 0.2, 0.25, 0.5, 1],
        maxGridPoints: 40,
        tag: 'cmp',
      },
    },
  },
  scoring: {
    /** Thermal score grid resolution (SPEC §4: ~500 m), coarsened to stay within maxCells. */
    cellSizeM: 500,
    maxCells: 40_000,
    /** Terrarium tiles fetched for slope/aspect; zoom drops until the view fits the budget. */
    maxTerrainTiles: 16,
    terrainMaxZoom: 12,
    /** Heatmap raster: about this many pixels per cell, clamped to [min, max] per side. */
    rasterPxPerCell: 3,
    rasterMin: 256,
    rasterMax: 1024,
  },
  sites: {
    /** Hand-curated launch sites, relative to the app's base URL. */
    dataPath: 'data/sites.json',
    /** Slope (degrees) assumed around a launch for the sun factor, unless the site gives one. */
    defaultSlope: 25,
    /** Surface wind fit for a launch (km/h, degrees). */
    windFit: { calmKmh: 5, strongKmh: 25, sectorHalfWidth: 22.5, crossMargin: 30 },
    /** Best window: a day needs a launchable hour ≥ minScore; window hours ≥ relative · peak. */
    bestWindow: { minScore: 25, relative: 0.75 },
  },
  hotspots: {
    /**
     * KK7 thermal hotspot raster tiles (thermal.kk7.ch, Michael von Känel), non-commercial use
     * with attribution. `src` identifies this app to KK7. Not verifiable from the build
     * environment; see README.
     */
    kk7TilesUrl:
      'https://thermal.kk7.ch/tiles/thermals_all_all/{z}/{x}/{y}.png?src=raphaelbecherer.github.io',
    maxZoom: 12,
    opacity: 0.65,
    attribution: 'Thermal hotspots © thermal.kk7.ch (CC BY-NC-SA 4.0)',
    /**
     * Reading KK7 intensities into the score (only while the KK7 layer is on): tiles at this
     * zoom, at most this many per view. Needs CORS on the tiles; silently skipped otherwise.
     */
    scoreZoom: 10,
    maxScoreTiles: 16,
    /** Personal hotspot raster: about this many pixels per side (clamped to the view). */
    personalRasterPx: 512,
  },
  learn: {
    /**
     * Forecast for a flight's date. The live endpoint also serves past days (~3 months);
     * older dates come from Open-Meteo's historical forecast archive (ICON from 2022).
     */
    archive: {
      forecastUrl: 'https://api.open-meteo.com/v1/forecast',
      historicalUrl: 'https://historical-forecast-api.open-meteo.com/v1/forecast',
      recentDays: 85,
      earliestDate: '2022-01-01',
      aheadDays: 2,
    },
    /** Past forecasts do not change: keep them a week (separate IndexedDB database). */
    archiveCacheTtlMs: 7 * 24 * 60 * 60 * 1000,
    archiveCacheDbName: 'thermalpath-archive',
    /** Uploaded flights' thermals and coarse tracks (personal hotspots), local only. */
    flightsDbName: 'thermalpath-learn',
    flightsStoreName: 'flights',
    /** Refuse files larger than this (bytes); a 10 h flight at 1 s is ~1.5 MB. */
    maxFileBytes: 20 * 1024 * 1024,
    /**
     * Padding around the flown track for the forecast and terrain (degrees). Leaves room for
     * thermals off the track (6 km) and the soft edge of the heatmap (cells of ~500 m).
     */
    areaPadDeg: 0.08,
    heatmapFadeCells: 6,
  },
  airspace: {
    openAipBaseUrl: 'https://api.core.openaip.net/api',
    // `?.`: undefined when vite.config.ts loads this file in Node.
    apiKey: import.meta.env?.VITE_OPENAIP_KEY ?? '',
    /** Requests are made for the view snapped to this grid (degrees), below this zoom none. */
    snapStep: 0.5,
    minZoom: 7,
    attribution: 'Airspace © OpenAIP (CC BY-NC 4.0)',
    /**
     * Parsed airspaces are kept in IndexedDB per snapped bbox (never the request URL, which
     * carries the key). Fresh for a day; older copies are only used when the request fails.
     */
    cacheDbName: 'thermalpath-airspace',
    cacheTtlMs: 24 * 60 * 60 * 1000,
    staleMaxAgeMs: 30 * 24 * 60 * 60 * 1000,
  },
  /**
   * PWA (vite-plugin-pwa / Workbox). The app shell is precached; map resources are cached at
   * runtime. Open-Meteo is never cached by the service worker (forecasts live in IndexedDB) and
   * neither is OpenAIP (its URL carries the API key).
   */
  pwa: {
    name: 'ThermalPath',
    shortName: 'ThermalPath',
    description: 'Thermal forecast and route planning for paraglider pilots',
    themeColor: '#0a0e12',
    backgroundColor: '#0a0e12',
    /** Runtime caches: name, entry limit and max age (days). Shared with "Save area offline". */
    caches: {
      mapStyle: { name: 'tp-map-style', maxEntries: 30, maxAgeDays: 30 },
      mapTiles: { name: 'tp-map-tiles', maxEntries: 4000, maxAgeDays: 30 },
      terrain: { name: 'tp-terrain', maxEntries: 3000, maxAgeDays: 60 },
      kk7: { name: 'tp-kk7', maxEntries: 1000, maxAgeDays: 60 },
      /** Same-origin illustrations (public/brand), fetched on first use. */
      media: { name: 'tp-media', maxEntries: 30, maxAgeDays: 365 },
    },
    /** URL prefixes the runtime cache routes match on. */
    openFreeMapOrigin: 'https://tiles.openfreemap.org',
    terrariumPrefix: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',
    kk7Prefix: 'https://thermal.kk7.ch/tiles/',
    /** "Save area offline" around a launch site: radius, zoom ranges and tile budget. */
    saveArea: {
      radiusKm: 15,
      mapZooms: [6, 14] as [number, number],
      terrainZooms: [6, 13] as [number, number],
      kk7Zooms: [8, 12] as [number, number],
      maxTiles: 1500,
      concurrency: 6,
    },
  },
  /** Fly mode (SPEC §5 Phase 4): in-flight next-thermal guidance. */
  fly: {
    /** Re-route from the current position this often (ms); battery saver: less often. */
    rerouteMs: 30_000,
    batteryRerouteMs: 90_000,
    /** Battery saver polls the GPS instead of watching it (ms). Demo replay tick (ms). */
    batteryGpsMs: 10_000,
    demoTickMs: 1_000,
    /** Forecast and terrain are loaded for this radius around the pilot (km)… */
    areaRadiusKm: 15,
    /** …and reloaded when the pilot gets this close to the edge (km). */
    areaMarginKm: 5,
    /**
     * Subtracted from the GPS altitude for every glide calculation (m): browsers report height
     * above the WGS84 ellipsoid (~+48 m in the Alps) or MSL depending on the device, and GPS
     * altitude errors are tens of metres. The displayed altitude is the raw GPS value.
     */
    gpsAltSafetyM: 50,
    /** GPS vario least-squares window (s); battery saver uses a longer one. */
    varioWindowS: 10,
    batteryVarioWindowS: 40,
    /** "GPS lost" after this long without a fix (ms). */
    gpsLostMs: 15_000,
    /** A target closer than this (m) counts as reached: re-route at once. */
    targetReachedM: 200,
    /** Task turnpoints are reached inside this cylinder (m), as in the XCTrack export. */
    cylinderM: 400,
    /** Spoken cues: at most one per minIntervalMs, repeated every repeatMs. */
    cues: { minIntervalMs: 15_000, repeatMs: 60_000 },
    /** Radar view radius (km). */
    radarKm: 5,
    /**
     * Live pilot data from the FastAPI OGN relay in /server (WebSocket). Not deployed by
     * default: without VITE_RELAY_URL the Fly screen says "Live pilot data not configured".
     */
    relayUrl: import.meta.env?.VITE_RELAY_URL ?? '',
    relayRadiusKm: 30,
    /** Re-subscribe after moving this far (km); reconnect backoff (ms). */
    relayResubscribeKm: 5,
    relayRetryMs: [2_000, 5_000, 15_000, 30_000, 60_000],
  },
  /**
   * Saved forecasts stay usable (clearly marked, reduced confidence) when offline. The
   * confidence reduction is DEFAULT_SCORE_CONFIG.confidence.stale.
   */
  offline: {
    /** Expired forecasts are kept this long for offline use, then pruned. */
    forecastStaleMaxAgeMs: 48 * 60 * 60 * 1000,
  },
} as const;

export const DISCLAIMER_KEY = 'disclaimer';

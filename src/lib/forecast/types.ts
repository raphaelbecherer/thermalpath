/** Shared forecast types. Everything here is plain data (structured-clone safe for IndexedDB). */

/**
 * icon_d2 / icon_eu are the main models; gfs_seamless is only used as a coarse supplementary
 * source for variables ICON lacks (boundary_layer_height, lifted_index).
 */
export type ForecastModel = 'icon_d2' | 'icon_eu' | 'gfs_seamless';

/** Hourly Open-Meteo variables we request (SPEC §3). Not every model provides every one. */
export const HOURLY_VARIABLES = [
  'boundary_layer_height',
  'cape',
  'lifted_index',
  'convective_inhibition',
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'temperature_2m',
  'dew_point_2m',
  'shortwave_radiation',
  'sensible_heat_flux',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_speed_850hPa',
  'wind_direction_850hPa',
  'wind_speed_700hPa',
  'wind_direction_700hPa',
  'freezing_level_height',
  'precipitation',
] as const;

export type HourlyVariable = (typeof HOURLY_VARIABLES)[number];

/**
 * Variables that the DWD ICON models in Open-Meteo do not provide (they come from other models
 * such as GFS). They are still requested, but the app must work without them. If the API
 * rejects them for a model, the client retries with {@link CORE_VARIABLES}.
 */
export const OPTIONAL_VARIABLES: readonly HourlyVariable[] = [
  'boundary_layer_height',
  'lifted_index',
  'sensible_heat_flux',
];

export const CORE_VARIABLES: readonly HourlyVariable[] = HOURLY_VARIABLES.filter(
  (v) => !OPTIONAL_VARIABLES.includes(v),
);

/** [west, south, east, north] in degrees. */
export type BBox = readonly [number, number, number, number];

/** A regular lat/lon grid, row-major from the south-west corner. */
export interface GridSpec {
  lonMin: number;
  latMin: number;
  step: number;
  nLon: number;
  nLat: number;
}

/**
 * Forecast for one local date over one grid. `values[v]` is a flat array indexed
 * `t * nPoints + p` (p = iy * nLon + ix); missing values are NaN.
 */
export interface ForecastGrid {
  grid: GridSpec;
  /** Local times, "YYYY-MM-DDTHH:MM". */
  times: string[];
  /** Model that supplied each time step (icon_d2 where it covers, else the fallback). */
  modelByTime: ForecastModel[];
  /** Terrain elevation per grid point (m MSL), as reported by Open-Meteo. */
  elevation: number[];
  values: Partial<Record<HourlyVariable, number[]>>;
  /** Variables that have at least one value. */
  available: HourlyVariable[];
  fetchedAt: number;
  /** Offset of the local times from UTC (from Open-Meteo), if known. */
  utcOffsetSeconds?: number;
  /** Variables filled in from a supplementary model (resampled onto this grid). */
  supplements?: Partial<Record<HourlyVariable, ForecastModel>>;
}

export type WindLevel = '10m' | '850hPa' | '700hPa';

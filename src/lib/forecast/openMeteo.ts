import { gridPoints, pointCount, chunk } from './grid';
import {
  HOURLY_VARIABLES,
  CORE_VARIABLES,
  type ForecastGrid,
  type ForecastModel,
  type GridSpec,
  type HourlyVariable,
} from './types';

/** One location object in an Open-Meteo response (multi-location requests return an array). */
export interface OpenMeteoLocation {
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
  utc_offset_seconds?: number;
  hourly?: { time: string[] } & Record<string, Array<number | null> | string[] | undefined>;
}

export interface OpenMeteoError {
  error: true;
  reason: string;
}

export interface RequestOptions {
  baseUrl: string;
  model: ForecastModel;
  /** Local date "YYYY-MM-DD". */
  date: string;
  /** Last local date (inclusive) of a range; default: just `date`. */
  endDate?: string;
  timezone: string;
  variables: readonly HourlyVariable[];
}

/** Build a multi-location Open-Meteo forecast URL. Points are [lat, lon]. */
export function buildForecastUrl(points: ReadonlyArray<[number, number]>, opts: RequestOptions) {
  const params = new URLSearchParams({
    latitude: points.map((p) => p[0]).join(','),
    longitude: points.map((p) => p[1]).join(','),
    hourly: opts.variables.join(','),
    models: opts.model,
    timezone: opts.timezone,
    start_date: opts.date,
    end_date: opts.endDate ?? opts.date,
    wind_speed_unit: 'kmh',
  });
  // Keep commas readable (and the URL shorter); Open-Meteo accepts both forms.
  return `${opts.baseUrl}?${params.toString().replace(/%2C/g, ',')}`;
}

export function isOpenMeteoError(x: unknown): x is OpenMeteoError {
  return typeof x === 'object' && x !== null && (x as { error?: unknown }).error === true;
}

/** Normalise single- and multi-location responses to an array. */
export function asLocationArray(json: unknown): OpenMeteoLocation[] {
  if (isOpenMeteoError(json)) throw new ForecastApiError(json.reason, 400);
  if (Array.isArray(json)) return json as OpenMeteoLocation[];
  if (typeof json === 'object' && json !== null) return [json as OpenMeteoLocation];
  throw new ForecastApiError('Unexpected response', 0);
}

/** The request quota the service calls used up: "Hourly API request limit exceeded. …" */
export function exceededLimit(reason: string): 'minute' | 'hour' | 'day' | null {
  const word = /^(minutely|hourly|daily)\b.*limit/i.exec(reason)?.[1]?.toLowerCase();
  return word === 'minutely' ? 'minute' : word === 'hourly' ? 'hour' : word ? 'day' : null;
}

export class ForecastApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ForecastApiError';
  }
}

function toNumber(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
}

/**
 * Assemble per-location responses (in request order — Open-Meteo snaps the returned
 * coordinates to its own model grid, so we never match by coordinates) into a ForecastGrid.
 */
export function assembleGrid(
  grid: GridSpec,
  locations: readonly OpenMeteoLocation[],
  model: ForecastModel,
  fetchedAt: number,
): ForecastGrid {
  const nPts = pointCount(grid);
  if (locations.length !== nPts) {
    throw new ForecastApiError(`Expected ${nPts} locations, got ${locations.length}`, 0);
  }
  const times = locations[0]?.hourly?.time ?? [];
  const nT = times.length;
  const values: Partial<Record<HourlyVariable, number[]>> = {};
  const available: HourlyVariable[] = [];
  for (const v of HOURLY_VARIABLES) {
    const arr = new Array<number>(nT * nPts).fill(NaN);
    let any = false;
    locations.forEach((loc, p) => {
      const series = loc.hourly?.[v];
      if (!Array.isArray(series)) return;
      for (let t = 0; t < nT; t++) {
        const x = toNumber(series[t]);
        arr[t * nPts + p] = x;
        if (!Number.isNaN(x)) any = true;
      }
    });
    if (any) {
      values[v] = arr;
      available.push(v);
    }
  }
  return {
    grid,
    times: [...times],
    modelByTime: times.map(() => model),
    elevation: locations.map((l) => toNumber(l.elevation)),
    values,
    available,
    fetchedAt,
    ...(typeof locations[0]?.utc_offset_seconds === 'number'
      ? { utcOffsetSeconds: locations[0].utc_offset_seconds }
      : {}),
  };
}

export type FetchLike = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export interface FetchGridOptions extends Omit<RequestOptions, 'variables'> {
  fetch: FetchLike;
  maxLocationsPerRequest: number;
  /** Pause between batched requests (rate limiting). */
  delayMs: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Variables to request; defaults to the full SPEC list (with a core-set retry on HTTP 400). */
  variables?: readonly HourlyVariable[];
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function fetchBatch(
  points: ReadonlyArray<[number, number]>,
  opts: FetchGridOptions,
  variables: readonly HourlyVariable[],
): Promise<OpenMeteoLocation[]> {
  const url = buildForecastUrl(points, { ...opts, variables });
  const sleep = opts.sleep ?? defaultSleep;
  for (let attempt = 0; ; attempt++) {
    const res = await opts.fetch(url);
    const json = await res.json().catch(() => undefined);
    if (res.ok && json !== undefined) return asLocationArray(json);
    const reason = isOpenMeteoError(json) ? json.reason : `HTTP ${res.status}`;
    // Too many at once passes in a moment; a used-up quota does not, and asking on is impolite.
    if (res.status !== 429 || exceededLimit(reason) || attempt >= 2)
      throw new ForecastApiError(reason, res.status);
    await sleep(opts.delayMs * 4 * (attempt + 1));
  }
}

/**
 * Fetch one model for one date at a list of [lat, lon] points, batching locations into several
 * requests. Returns the locations in request order. If the model rejects an optional variable
 * (HTTP 400), retries once with the core set.
 */
export async function fetchLocations(
  points: ReadonlyArray<[number, number]>,
  opts: FetchGridOptions,
): Promise<OpenMeteoLocation[]> {
  const batches = chunk(points, opts.maxLocationsPerRequest);
  const sleep = opts.sleep ?? defaultSleep;
  let variables: readonly HourlyVariable[] = opts.variables ?? HOURLY_VARIABLES;
  const locations: OpenMeteoLocation[] = [];
  for (let i = 0; i < batches.length; i++) {
    if (i > 0) await sleep(opts.delayMs);
    const batch = batches[i]!;
    try {
      locations.push(...(await fetchBatch(batch, opts, variables)));
    } catch (e) {
      if (e instanceof ForecastApiError && e.status === 400 && variables === HOURLY_VARIABLES) {
        variables = CORE_VARIABLES;
        locations.length = 0;
        i = -1; // restart all batches with the reduced set
        continue;
      }
      throw e;
    }
  }
  return locations;
}

/** Fetch one model for one date over a grid (see {@link fetchLocations}). */
export async function fetchForecastGrid(
  grid: GridSpec,
  opts: FetchGridOptions,
): Promise<ForecastGrid> {
  const locations = await fetchLocations(gridPoints(grid), opts);
  return assembleGrid(grid, locations, opts.model, (opts.now ?? Date.now)());
}

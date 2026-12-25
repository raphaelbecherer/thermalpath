import { cacheKey, type ForecastCache } from './cache';
import { bboxWithin, round6 } from './grid';
import type { LoadConfig } from './load';
import { mergeForecasts, missingHours } from './merge';
import { assembleGrid, fetchLocations, type FetchLike } from './openMeteo';
import { resampleInto, type SupplementSpec } from './supplement';
import type { BBox, ForecastGrid, ForecastModel, GridSpec } from './types';
import { oldestStale } from '../offline/stale';

/**
 * A degenerate 1 × 1 grid at a point, so point forecasts work with everything built for grids
 * (SliceSampler, the score, resampling, merging).
 */
export function pointGrid(lat: number, lon: number): GridSpec {
  return { lonMin: round6(lon), latMin: round6(lat), step: 0.01, nLon: 1, nLat: 1 };
}

export function pointsBBox(points: ReadonlyArray<[number, number]>): BBox {
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  return [
    round6(Math.min(...lons)),
    round6(Math.min(...lats)),
    round6(Math.max(...lons)),
    round6(Math.max(...lats)),
  ];
}

/** Short stable hash of a point list (distinguishes cache entries for different site lists). */
export function pointsHash(points: ReadonlyArray<[number, number]>): string {
  let h = 2166136261;
  for (const c of points.map((p) => `${round6(p[0])},${round6(p[1])}`).join(';')) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface PointLoadDeps {
  fetch: FetchLike;
  cache: ForecastCache<ForecastGrid[]>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** True when offline: use saved (expired) forecasts instead of fetching. */
  offline?: () => boolean;
}

export interface PointSupplements {
  /** Variables the main models lack (GFS boundary layer height). */
  blh?: SupplementSpec;
  /** Second model for the confidence's model agreement (ICON-EU). */
  comparison?: SupplementSpec;
}

export interface PointForecasts {
  /** One 1 × 1 forecast per requested point, in order. */
  forecasts: ForecastGrid[];
  /** Comparison model per point, or null if not loaded. */
  comparison: ForecastGrid[] | null;
  fromCache: boolean;
  /** Fetch time of the oldest expired (saved) part used because fetching failed. */
  staleSince?: number;
}

/**
 * Forecasts at a list of points (launch sites) for one date, or for the days up to `endDate`:
 * one multi-location request per model instead of a grid. Open-Meteo weighs a request by its
 * locations and variables, not by a few extra days, so all days together cost the same as one.
 * Same model logic as `loadForecast` (primary model, fallback for missing hours or outside its
 * domain), plus the supplements. Supplement failures are ignored.
 */
export async function loadPointForecasts(
  points: ReadonlyArray<[number, number]>,
  date: string,
  cfg: LoadConfig,
  deps: PointLoadDeps,
  supplements: PointSupplements = {},
  endDate: string = date,
): Promise<PointForecasts> {
  const period = endDate === date ? date : `${date}..${endDate}`;
  const bbox = pointsBBox(points);
  const tag = `pts-${pointsHash(points)}`;
  let fromCache = true;
  let staleSince: number | undefined;
  const load = async (model: ForecastModel, spec?: SupplementSpec): Promise<ForecastGrid[]> => {
    const key = cacheKey(model, bbox, 0, period, spec ? `${tag}-${spec.tag}` : tag);
    const r = await deps.cache.getOrFetch(key, () => fetchIt(model, spec), deps.offline);
    if (!r.fromCache) fromCache = false;
    staleSince = oldestStale(staleSince, r.staleSince);
    return r.data;
  };
  const fetchIt = async (model: ForecastModel, spec?: SupplementSpec) => {
    const locations = await fetchLocations(points, {
      baseUrl: cfg.baseUrl,
      model,
      date,
      endDate,
      timezone: cfg.timezone,
      fetch: deps.fetch,
      maxLocationsPerRequest: cfg.maxLocationsPerRequest,
      delayMs: cfg.requestDelayMs,
      sleep: deps.sleep,
      now: deps.now,
      ...(spec ? { variables: spec.variables } : {}),
    });
    const at = (deps.now ?? Date.now)();
    return points.map((p, i) => assembleGrid(pointGrid(p[0], p[1]), [locations[i]!], model, at));
  };

  const usePrimary = bboxWithin(bbox, cfg.primaryDomain);
  let forecasts: ForecastGrid[];
  if (!usePrimary) {
    forecasts = await load(cfg.fallbackModel);
  } else {
    try {
      forecasts = await load(cfg.primaryModel);
      if (forecasts.some((f) => missingHours(f, cfg.hours).length > 0)) {
        // Offline with nothing saved for the fallback: keep the primary's hours.
        const fb = await load(cfg.fallbackModel).catch(() => null);
        if (fb) {
          forecasts = forecasts.map((f, i) =>
            f.times.length === 0 ? fb[i]! : mergeForecasts(f, fb[i]!),
          );
        }
      }
    } catch (e) {
      forecasts = await load(cfg.fallbackModel).catch(() => {
        throw e;
      });
    }
  }

  const blh = supplements.blh;
  if (blh && forecasts.some((f) => !f.available.includes('boundary_layer_height'))) {
    const src = await load(blh.model, blh).catch(() => null);
    if (src) forecasts = forecasts.map((f, i) => resampleInto(f, src[i]!, blh.variables));
  }

  let comparison: ForecastGrid[] | null = null;
  const cmp = supplements.comparison;
  if (cmp && forecasts.some((f) => f.modelByTime.includes(cfg.primaryModel))) {
    comparison = await load(cmp.model, cmp).catch(() => null);
  }
  return staleSince === undefined
    ? { forecasts, comparison, fromCache }
    : { forecasts, comparison, fromCache, staleSince };
}

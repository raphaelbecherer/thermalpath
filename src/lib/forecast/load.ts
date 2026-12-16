import { bboxWithin, chooseGrid, gridBBox } from './grid';
import { cacheKey, type ForecastCache } from './cache';
import { fetchForecastGrid, type FetchLike } from './openMeteo';
import { mergeForecasts, missingHours } from './merge';
import type { BBox, ForecastGrid, ForecastModel } from './types';
import { oldestStale } from '../offline/stale';

export interface LoadConfig {
  baseUrl: string;
  primaryModel: ForecastModel;
  fallbackModel: ForecastModel;
  /** Area covered by the primary model, [w, s, e, n]. */
  primaryDomain: BBox;
  gridSteps: readonly number[];
  maxGridPoints: number;
  maxLocationsPerRequest: number;
  requestDelayMs: number;
  timezone: string;
  /** Local hours the UI needs (slider range). */
  hours: readonly number[];
}

export interface LoadDeps {
  fetch: FetchLike;
  cache: ForecastCache<ForecastGrid>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** True when the device is offline: skip fetching and use saved (expired) data, if any. */
  offline?: () => boolean;
}

export type LoadResult =
  | {
      status: 'ok';
      forecast: ForecastGrid;
      fromCache: boolean;
      /** Set when expired cached data was used (fetch failed/offline): its fetch time. */
      staleSince?: number;
    }
  | { status: 'tooLarge' };

/**
 * Load the forecast for a bbox and date: choose a grid, read the cache, otherwise fetch the
 * primary model and fill any missing hours from the fallback model.
 */
export async function loadForecast(
  bbox: BBox,
  date: string,
  cfg: LoadConfig,
  deps: LoadDeps,
): Promise<LoadResult> {
  const grid = chooseGrid(bbox, cfg.gridSteps, cfg.maxGridPoints);
  if (!grid) return { status: 'tooLarge' };
  const snapped = gridBBox(grid);
  const usePrimary = bboxWithin(snapped, cfg.primaryDomain);
  const fetchModel = (model: ForecastModel) =>
    fetchForecastGrid(grid, {
      baseUrl: cfg.baseUrl,
      model,
      date,
      timezone: cfg.timezone,
      fetch: deps.fetch,
      maxLocationsPerRequest: cfg.maxLocationsPerRequest,
      delayMs: cfg.requestDelayMs,
      sleep: deps.sleep,
      now: deps.now,
    });
  const cached = async (model: ForecastModel) => {
    const key = cacheKey(model, snapped, grid.step, date);
    const r = await deps.cache.getOrFetch(key, () => fetchModel(model), deps.offline);
    return { fc: r.data, fromCache: r.fromCache, staleSince: r.staleSince };
  };
  const ok = (forecast: ForecastGrid, fromCache: boolean, staleSince?: number): LoadResult =>
    staleSince === undefined
      ? { status: 'ok', forecast, fromCache }
      : { status: 'ok', forecast, fromCache, staleSince };

  if (!usePrimary) {
    const r = await cached(cfg.fallbackModel);
    return ok(r.fc, r.fromCache, r.staleSince);
  }

  let primary: Awaited<ReturnType<typeof cached>>;
  try {
    primary = await cached(cfg.primaryModel);
  } catch (e) {
    // Primary model failed entirely: try the fallback before giving up.
    const r = await cached(cfg.fallbackModel).catch(() => {
      throw e;
    });
    return ok(r.fc, r.fromCache, r.staleSince);
  }
  if (missingHours(primary.fc, cfg.hours).length === 0) {
    return ok(primary.fc, primary.fromCache, primary.staleSince);
  }
  // Missing hours stay missing when the fallback can't be had (e.g. offline, nothing saved).
  const fallback = await cached(cfg.fallbackModel).catch(() => null);
  if (!fallback) return ok(primary.fc, primary.fromCache, primary.staleSince);
  if (primary.fc.times.length === 0) {
    return ok(fallback.fc, fallback.fromCache, fallback.staleSince);
  }
  return ok(
    mergeForecasts(primary.fc, fallback.fc),
    primary.fromCache && fallback.fromCache,
    oldestStale(primary.staleSince, fallback.staleSince),
  );
}

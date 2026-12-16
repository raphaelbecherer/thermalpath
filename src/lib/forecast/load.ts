import { bboxWithin, chooseGrid, gridBBox } from './grid';
import { cacheKey, type ForecastCache } from './cache';
import { fetchForecastGrid, type FetchLike } from './openMeteo';
import { mergeForecasts, missingHours } from './merge';
import type { BBox, ForecastGrid, ForecastModel } from './types';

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
}

export type LoadResult =
  { status: 'ok'; forecast: ForecastGrid; fromCache: boolean } | { status: 'tooLarge' };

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
    const hit = await deps.cache.get(key);
    if (hit) return { fc: hit, fromCache: true };
    const fc = await fetchModel(model);
    await deps.cache.set(key, fc);
    return { fc, fromCache: false };
  };

  if (!usePrimary) {
    const r = await cached(cfg.fallbackModel);
    return { status: 'ok', forecast: r.fc, fromCache: r.fromCache };
  }

  let primary: { fc: ForecastGrid; fromCache: boolean };
  try {
    primary = await cached(cfg.primaryModel);
  } catch (e) {
    // Primary model failed entirely: try the fallback before giving up.
    const r = await cached(cfg.fallbackModel).catch(() => {
      throw e;
    });
    return { status: 'ok', forecast: r.fc, fromCache: r.fromCache };
  }
  if (missingHours(primary.fc, cfg.hours).length === 0) {
    return { status: 'ok', forecast: primary.fc, fromCache: primary.fromCache };
  }
  const fallback = await cached(cfg.fallbackModel);
  if (primary.fc.times.length === 0) {
    return { status: 'ok', forecast: fallback.fc, fromCache: fallback.fromCache };
  }
  return {
    status: 'ok',
    forecast: mergeForecasts(primary.fc, fallback.fc),
    fromCache: primary.fromCache && fallback.fromCache,
  };
}

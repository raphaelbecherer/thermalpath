import { cacheKey } from './cache';
import { chooseGrid, gridBBox, gridPoints, pointCount } from './grid';
import { bilinear } from './interpolate';
import type { LoadConfig, LoadDeps } from './load';
import { fetchForecastGrid } from './openMeteo';
import type { ForecastGrid, ForecastModel, HourlyVariable } from './types';

/**
 * A coarse, cheap extra request: a few variables from another model on a coarse grid.
 * Used for boundary_layer_height / lifted_index (GFS) and for the icon_d2 vs icon_eu
 * comparison that feeds the confidence value.
 */
export interface SupplementSpec {
  model: ForecastModel;
  variables: readonly HourlyVariable[];
  /** Coarse grid steps (degrees), finest first. */
  gridSteps: readonly number[];
  maxGridPoints: number;
  /** Distinguishes cache entries from full-variable fetches of the same model. */
  tag: string;
}

export type SupplementLoadConfig = Pick<
  LoadConfig,
  'baseUrl' | 'timezone' | 'maxLocationsPerRequest' | 'requestDelayMs'
>;

/**
 * Fetch (or read from cache) a supplementary grid covering `target`. Never throws: any
 * failure (rate limit, model rejects a variable, offline) yields null and the app keeps
 * working without it.
 */
export async function loadSupplement(
  target: ForecastGrid,
  date: string,
  spec: SupplementSpec,
  cfg: SupplementLoadConfig,
  deps: LoadDeps,
): Promise<{ forecast: ForecastGrid; fromCache: boolean; staleSince?: number } | null> {
  try {
    const grid = chooseGrid(gridBBox(target.grid), spec.gridSteps, spec.maxGridPoints);
    if (!grid) return null;
    const key = cacheKey(spec.model, gridBBox(grid), grid.step, date, spec.tag);
    const fetchIt = () =>
      fetchForecastGrid(grid, {
        baseUrl: cfg.baseUrl,
        model: spec.model,
        date,
        timezone: cfg.timezone,
        fetch: deps.fetch,
        maxLocationsPerRequest: cfg.maxLocationsPerRequest,
        delayMs: cfg.requestDelayMs,
        sleep: deps.sleep,
        now: deps.now,
        variables: spec.variables,
      });
    const r = await deps.cache.getOrFetch(key, fetchIt, deps.offline);
    return { forecast: r.data, fromCache: r.fromCache, staleSince: r.staleSince };
  } catch {
    return null;
  }
}

/**
 * Fill variables that `target` lacks from `source` (another grid and model), bilinearly
 * resampled onto the target grid and matched by time string. Variables the target already
 * has are left alone. Records the source model in `supplements`.
 */
export function resampleInto(
  target: ForecastGrid,
  source: ForecastGrid,
  variables: readonly HourlyVariable[],
): ForecastGrid {
  const n = pointCount(target.grid);
  const ns = pointCount(source.grid);
  const pts = gridPoints(target.grid);
  const values = { ...target.values };
  const available = [...target.available];
  const supplements = { ...target.supplements };
  const model = source.modelByTime[0];
  for (const v of variables) {
    const src = source.values[v];
    if (target.available.includes(v) || !src) continue;
    const out = new Array<number>(target.times.length * n).fill(NaN);
    let any = false;
    target.times.forEach((time, t) => {
      const st = source.times.indexOf(time);
      if (st < 0) return;
      const sl = src.slice(st * ns, (st + 1) * ns);
      pts.forEach(([lat, lon], p) => {
        const x = bilinear(source.grid, sl, lat, lon);
        out[t * n + p] = x;
        if (!Number.isNaN(x)) any = true;
      });
    });
    if (!any) continue;
    values[v] = out;
    available.push(v);
    if (model) supplements[v] = model;
  }
  return { ...target, values, available, supplements };
}

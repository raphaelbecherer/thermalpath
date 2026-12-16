import { pointCount } from './grid';
import type { ForecastGrid, HourlyVariable } from './types';

/** Variables a time step must have to count as covered by a model. */
const COVERAGE_VARIABLES: readonly HourlyVariable[] = ['temperature_2m', 'wind_speed_10m'];

/** True if time step `t` has data for the coverage variables at most grid points. */
export function hasTimeStep(fc: ForecastGrid, t: number, minFraction = 0.5): boolean {
  const n = pointCount(fc.grid);
  return COVERAGE_VARIABLES.every((v) => {
    const arr = fc.values[v];
    if (!arr) return false;
    let ok = 0;
    for (let p = 0; p < n; p++) if (!Number.isNaN(arr[t * n + p] ?? NaN)) ok++;
    return ok / n >= minFraction;
  });
}

/** Indices of time steps (restricted to `hours`, local hour-of-day) that `fc` lacks. */
export function missingHours(fc: ForecastGrid, hours: readonly number[]): number[] {
  return fc.times
    .map((time, t) => ({ t, h: Number(time.slice(11, 13)) }))
    .filter(({ t, h }) => hours.includes(h) && !hasTimeStep(fc, t))
    .map(({ t }) => t);
}

/**
 * Fill time steps the primary model lacks (e.g. beyond ICON-D2's 48 h horizon) from the
 * fallback model. Both grids must share the same GridSpec and time axis.
 */
export function mergeForecasts(primary: ForecastGrid, fallback: ForecastGrid): ForecastGrid {
  const n = pointCount(primary.grid);
  const values: Partial<Record<HourlyVariable, number[]>> = {};
  const modelByTime = [...primary.modelByTime];
  const fill = primary.times.map((time, t) => {
    const ft = fallback.times.indexOf(time);
    return !hasTimeStep(primary, t) && ft >= 0 && hasTimeStep(fallback, ft) ? ft : -1;
  });
  fill.forEach((ft, t) => {
    if (ft >= 0) modelByTime[t] = fallback.modelByTime[ft] ?? modelByTime[t]!;
  });
  const vars = new Set<HourlyVariable>([...primary.available, ...fallback.available]);
  for (const v of vars) {
    const a = primary.values[v];
    const b = fallback.values[v];
    const out = a ? [...a] : new Array<number>(primary.times.length * n).fill(NaN);
    fill.forEach((ft, t) => {
      if (ft < 0) return;
      for (let p = 0; p < n; p++) out[t * n + p] = b ? (b[ft * n + p] ?? NaN) : NaN;
    });
    values[v] = out;
  }
  return {
    ...primary,
    modelByTime,
    values,
    available: [...vars].filter((v) => values[v]!.some((x) => !Number.isNaN(x))),
  };
}

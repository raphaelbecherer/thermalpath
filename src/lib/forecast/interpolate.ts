import { pointCount } from './grid';
import type { ForecastGrid, GridSpec, HourlyVariable, WindLevel } from './types';

/**
 * Bilinear interpolation on a regular grid. `values` is one time slice (length nLon*nLat,
 * row-major from the south-west). Points outside the grid are clamped to the edge.
 * NaN corners are ignored (weights renormalised); returns NaN if all four are NaN.
 */
export function bilinear(
  grid: GridSpec,
  values: ArrayLike<number>,
  lat: number,
  lon: number,
): number {
  const fx = clamp((lon - grid.lonMin) / grid.step, 0, grid.nLon - 1);
  const fy = clamp((lat - grid.latMin) / grid.step, 0, grid.nLat - 1);
  const x0 = Math.min(Math.floor(fx), Math.max(grid.nLon - 2, 0));
  const y0 = Math.min(Math.floor(fy), Math.max(grid.nLat - 2, 0));
  const x1 = Math.min(x0 + 1, grid.nLon - 1);
  const y1 = Math.min(y0 + 1, grid.nLat - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const corners: Array<[number, number]> = [
    [values[y0 * grid.nLon + x0] ?? NaN, (1 - tx) * (1 - ty)],
    [values[y0 * grid.nLon + x1] ?? NaN, tx * (1 - ty)],
    [values[y1 * grid.nLon + x0] ?? NaN, (1 - tx) * ty],
    [values[y1 * grid.nLon + x1] ?? NaN, tx * ty],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [v, w] of corners) {
    if (Number.isNaN(v) || w === 0) continue;
    sum += v * w;
    wsum += w;
  }
  return wsum === 0 ? NaN : sum / wsum;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** One time slice of a variable (a view, not a copy). */
export function slice(fc: ForecastGrid, v: HourlyVariable, t: number): Float64Array | null {
  const arr = fc.values[v];
  if (!arr) return null;
  const n = pointCount(fc.grid);
  return Float64Array.from(arr.slice(t * n, (t + 1) * n));
}

export function sample(
  fc: ForecastGrid,
  v: HourlyVariable,
  t: number,
  lat: number,
  lon: number,
): number {
  const s = slice(fc, v, t);
  return s ? bilinear(fc.grid, s, lat, lon) : NaN;
}

const DEG = Math.PI / 180;

/** Meteorological convention: direction the wind comes FROM, degrees. Returns [u, v] (m/s or km/h). */
export function windToUV(speed: number, dirFrom: number): [number, number] {
  return [-speed * Math.sin(dirFrom * DEG), -speed * Math.cos(dirFrom * DEG)];
}

export function uvToWind(u: number, v: number): { speed: number; dirFrom: number } {
  const speed = Math.hypot(u, v);
  const dirFrom = (Math.atan2(-u, -v) / DEG + 360) % 360;
  return { speed, dirFrom };
}

export const WIND_VARS: Record<WindLevel, [HourlyVariable, HourlyVariable]> = {
  '10m': ['wind_speed_10m', 'wind_direction_10m'],
  '850hPa': ['wind_speed_850hPa', 'wind_direction_850hPa'],
  '700hPa': ['wind_speed_700hPa', 'wind_direction_700hPa'],
};

/** Interpolate wind via u/v components (interpolating directions directly breaks at 0/360°). */
export function sampleWind(
  fc: ForecastGrid,
  level: WindLevel,
  t: number,
  lat: number,
  lon: number,
): { speed: number; dirFrom: number } | null {
  const [sv, dv] = WIND_VARS[level];
  const sp = slice(fc, sv, t);
  const dir = slice(fc, dv, t);
  if (!sp || !dir) return null;
  const n = sp.length;
  const u = new Float64Array(n);
  const vv = new Float64Array(n);
  for (let i = 0; i < n; i++) [u[i], vv[i]] = windToUV(sp[i]!, dir[i]!);
  const ui = bilinear(fc.grid, u, lat, lon);
  const vi = bilinear(fc.grid, vv, lat, lon);
  if (Number.isNaN(ui) || Number.isNaN(vi)) return null;
  return uvToWind(ui, vi);
}

import { gridBBox, pointCount } from './grid';
import { bilinear, slice, uvToWind, windToUV, WIND_VARS } from './interpolate';
import type { BBox, ForecastGrid, WindLevel } from './types';
import { usableCeiling, type Ceiling } from '../scoring/ceiling';

// Ceiling helpers live in the scoring library (SPEC §7); re-exported here for the map layers.
export { cloudBaseAgl, usableCeiling, CUMULUS_THRESHOLD } from '../scoring/ceiling';
export type { Ceiling, CeilingInput } from '../scoring/ceiling';

/** Usable ceiling (m MSL) at every grid point for time step t. NaN where unknown. */
export function ceilingSlice(
  fc: ForecastGrid,
  t: number,
): { values: Float64Array; source: Ceiling['source'] | null } {
  const n = pointCount(fc.grid);
  const blh = slice(fc, 'boundary_layer_height', t);
  const tt = slice(fc, 'temperature_2m', t);
  const td = slice(fc, 'dew_point_2m', t);
  const low = slice(fc, 'cloud_cover_low', t);
  const out = new Float64Array(n).fill(NaN);
  let source: Ceiling['source'] | null = null;
  for (let p = 0; p < n; p++) {
    const c = usableCeiling({
      blh: blh?.[p],
      temperature: tt?.[p],
      dewPoint: td?.[p],
      cloudLow: low?.[p],
      elevation: fc.elevation[p],
    });
    if (c) {
      out[p] = c.msl;
      source ??= c.source;
    }
  }
  return { values: out, source };
}

export type Rgba = [number, number, number, number];

interface Stop {
  at: number;
  color: Rgba;
}

/** Piecewise-linear colour ramp. Values outside the stops clamp to the end colours. */
export function rampColor(stops: readonly Stop[], x: number): Rgba {
  if (Number.isNaN(x) || stops.length === 0) return [0, 0, 0, 0];
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  if (x <= first.at) return [...first.color];
  if (x >= last.at) return [...last.color];
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i]!;
    if (x <= b.at) {
      const a = stops[i - 1]!;
      const f = (x - a.at) / (b.at - a.at);
      return a.color.map((c, k) => Math.round(c + (b.color[k]! - c) * f)) as Rgba;
    }
  }
  return [...last.color];
}

/** Ceiling (m MSL): low = purple/blue, high = green/yellow. */
export const CEILING_STOPS: readonly Stop[] = [
  { at: 800, color: [68, 1, 84, 170] },
  { at: 1500, color: [59, 82, 139, 170] },
  { at: 2000, color: [33, 145, 140, 170] },
  { at: 2500, color: [94, 201, 98, 170] },
  { at: 3200, color: [253, 231, 37, 170] },
];

/** Total cloud cover (%): transparent when clear, opaque white/grey when overcast. */
export const CLOUD_STOPS: readonly Stop[] = [
  { at: 0, color: [255, 255, 255, 0] },
  { at: 30, color: [235, 240, 245, 60] },
  { at: 70, color: [200, 205, 215, 150] },
  { at: 100, color: [150, 155, 165, 210] },
];

/** Latitude at fractional mercator position f (0 = north edge, 1 = south edge). */
export function mercatorLat(north: number, south: number, f: number): number {
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const yn = y(north);
  const ys = y(south);
  const yy = yn + (ys - yn) * f;
  return ((2 * Math.atan(Math.exp(yy)) - Math.PI / 2) * 180) / Math.PI;
}

/**
 * Render a scalar field to RGBA pixels covering [west, south, east, north]. Rows are spaced
 * in Web Mercator so the image lines up when MapLibre stretches it between its corners.
 */
export function renderRaster(
  bbox: readonly [number, number, number, number],
  width: number,
  height: number,
  valueAt: (lat: number, lon: number) => number,
  colorOf: (x: number) => Rgba,
): Uint8ClampedArray<ArrayBuffer> {
  const [w, s, e, n] = bbox;
  const px = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const lat = mercatorLat(n, s, (row + 0.5) / height);
    for (let col = 0; col < width; col++) {
      const lon = w + ((e - w) * (col + 0.5)) / width;
      const c = colorOf(valueAt(lat, lon));
      px.set(c, (row * width + col) * 4);
    }
  }
  return px;
}

export interface WindPoint {
  lat: number;
  lon: number;
  speed: number;
  dirFrom: number;
}

/** Lattice steps (degrees of latitude) for wind arrows. */
const WIND_STEPS = [0.01, 0.02, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.4, 0.6, 0.8, 1.2, 2, 3];

/**
 * Wind arrows for one level and time on an even, staggered lattice inside `bbox` (default: the
 * whole forecast area), interpolated via u/v. The finest lattice with at most `maxPoints`
 * arrows is used, and it is anchored to the globe, so arrows stay put when the map is panned.
 */
export function windPoints(
  fc: ForecastGrid,
  level: WindLevel,
  t: number,
  maxPoints: number,
  bbox?: BBox,
): WindPoint[] {
  const [sv, dv] = WIND_VARS[level];
  const sp = slice(fc, sv, t);
  const dir = slice(fc, dv, t);
  if (!sp || !dir) return [];
  const u = new Float64Array(sp.length);
  const v = new Float64Array(sp.length);
  for (let i = 0; i < sp.length; i++) [u[i], v[i]] = windToUV(sp[i]!, dir[i]!);

  const area = gridBBox(fc.grid);
  const w = Math.max(area[0], bbox?.[0] ?? -Infinity);
  const s = Math.max(area[1], bbox?.[1] ?? -Infinity);
  const e = Math.min(area[2], bbox?.[2] ?? Infinity);
  const n = Math.min(area[3], bbox?.[3] ?? Infinity);
  if (!(e >= w) || !(n >= s)) return [];
  // Even spacing on the map: a degree of longitude is shorter by cos(latitude).
  const shrink = Math.max(0.2, Math.cos((((s + n) / 2) * Math.PI) / 180));
  // The anchor must not depend on the view, so round the stretch factor to steps.
  const stretch = Math.round(10 / shrink) / 10;
  const lattice = (dLat: number): Array<[number, number]> => {
    const dLon = dLat * stretch;
    const eps = 1e-9;
    const pts: Array<[number, number]> = [];
    for (let iy = Math.ceil(s / dLat - eps); iy * dLat <= n + eps; iy++) {
      const shift = iy % 2 === 0 ? 0 : 0.5;
      for (let ix = Math.ceil(w / dLon - shift - eps); (ix + shift) * dLon <= e + eps; ix++)
        pts.push([iy * dLat, (ix + shift) * dLon]);
    }
    return pts;
  };
  const estimate = (dLat: number) => ((n - s) / dLat + 1) * ((e - w) / (dLat * stretch) + 1);
  const step =
    WIND_STEPS.find((d) => estimate(d) <= maxPoints) ?? WIND_STEPS[WIND_STEPS.length - 1]!;
  const out: WindPoint[] = [];
  for (const [lat, lon] of lattice(step)) {
    const uu = bilinear(fc.grid, u, lat, lon);
    const vv = bilinear(fc.grid, v, lat, lon);
    if (Number.isNaN(uu) || Number.isNaN(vv)) continue;
    out.push({ lat, lon, ...uvToWind(uu, vv) });
  }
  return out;
}

/** Wind speed bands (km/h) used for arrow colours and the legend. */
export const WIND_BANDS = [
  // Calm winds stay neutral (they are information, not a warning); only strong wind is coloured.
  { max: 15, color: '#9fb2c0' },
  { max: 25, color: '#e9eff3' },
  { max: 35, color: '#f5a524' },
  { max: Infinity, color: '#f0506e' },
] as const;

export type WeatherWarning = 'strongWind' | 'precipitation' | 'overdevelopment';

export const WARNING_THRESHOLDS = {
  /** km/h at 850 hPa; SPEC §4.2 starts penalising at 25 km/h and reaches zero at 45. */
  wind850: 35,
  precipitationMm: 0.2,
  cape: 1000,
  /** CIN magnitude (J/kg) below which convection is barely capped. */
  cinWeak: 25,
};

function maxOf(arr: Float64Array | null): number {
  if (!arr) return NaN;
  let m = NaN;
  for (const x of arr) if (!Number.isNaN(x) && !(x <= m)) m = x;
  return m;
}

/**
 * Weather-risk warnings anywhere in the loaded area at time step t. These are shown
 * unconditionally (never behind a layer toggle).
 */
export function weatherWarnings(fc: ForecastGrid, t: number): WeatherWarning[] {
  const out: WeatherWarning[] = [];
  if (maxOf(slice(fc, 'wind_speed_850hPa', t)) > WARNING_THRESHOLDS.wind850) out.push('strongWind');
  if (maxOf(slice(fc, 'precipitation', t)) > WARNING_THRESHOLDS.precipitationMm)
    out.push('precipitation');
  const cape = slice(fc, 'cape', t);
  const cin = slice(fc, 'convective_inhibition', t);
  if (cape) {
    for (let p = 0; p < cape.length; p++) {
      const c = cape[p]!;
      // Open-Meteo reports CIN as a positive magnitude; treat missing CIN as uncapped.
      const inh = Math.abs(cin?.[p] ?? 0);
      if (c > WARNING_THRESHOLDS.cape && !(inh > WARNING_THRESHOLDS.cinWeak)) {
        out.push('overdevelopment');
        break;
      }
    }
  }
  return out;
}

export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type CompassPoint = (typeof COMPASS_POINTS)[number];

/** Nearest of the eight compass points for a direction in degrees. */
export function compassPoint(deg: number): CompassPoint {
  const d = Number.isFinite(deg) ? ((deg % 360) + 360) % 360 : 0;
  return COMPASS_POINTS[Math.round(d / 45) % 8]!;
}

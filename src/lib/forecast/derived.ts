import { pointCount } from './grid';
import { slice, WIND_VARS } from './interpolate';
import type { ForecastGrid, WindLevel } from './types';

/** Convective cloud base above ground (m), Espy's approximation: 125 m per °C of spread. */
export function cloudBaseAgl(temperature: number, dewPoint: number): number {
  return Math.max(0, 125 * (temperature - dewPoint));
}

export interface CeilingInput {
  blh?: number;
  temperature?: number;
  dewPoint?: number;
  cloudLow?: number;
  elevation?: number;
}

export interface Ceiling {
  agl: number;
  msl: number;
  source: 'blh' | 'cloudbase';
}

/** Low cloud cover (%) above which we assume cumulus caps the climb at cloud base. */
export const CUMULUS_THRESHOLD = 20;

/**
 * Usable ceiling (SPEC §4.2): terrain + boundary layer height, capped at cloud base if
 * cumulus is forecast. Without BLH (not provided by ICON) the cloud base estimate is used.
 */
export function usableCeiling(i: CeilingInput): Ceiling | null {
  const elev = finite(i.elevation) ? i.elevation : 0;
  const base =
    finite(i.temperature) && finite(i.dewPoint) ? cloudBaseAgl(i.temperature, i.dewPoint) : NaN;
  if (finite(i.blh)) {
    const capped =
      finite(base) && finite(i.cloudLow) && i.cloudLow >= CUMULUS_THRESHOLD
        ? Math.min(i.blh, base)
        : i.blh;
    return { agl: capped, msl: elev + capped, source: 'blh' };
  }
  if (finite(base)) return { agl: base, msl: elev + base, source: 'cloudbase' };
  return null;
}

function finite(x: number | undefined): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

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

/** Wind at grid points for one level/time, thinned so at most ~maxPoints arrows are drawn. */
export function windPoints(
  fc: ForecastGrid,
  level: WindLevel,
  t: number,
  maxPoints: number,
): WindPoint[] {
  const [sv, dv] = WIND_VARS[level];
  const sp = slice(fc, sv, t);
  const dir = slice(fc, dv, t);
  if (!sp || !dir) return [];
  const { nLon, nLat, lonMin, latMin, step } = fc.grid;
  const stride = Math.max(1, Math.ceil(Math.sqrt((nLon * nLat) / maxPoints)));
  const out: WindPoint[] = [];
  for (let iy = 0; iy < nLat; iy += stride) {
    for (let ix = 0; ix < nLon; ix += stride) {
      const p = iy * nLon + ix;
      const speed = sp[p]!;
      const dirFrom = dir[p]!;
      if (Number.isNaN(speed) || Number.isNaN(dirFrom)) continue;
      out.push({ lat: latMin + iy * step, lon: lonMin + ix * step, speed, dirFrom });
    }
  }
  return out;
}

/** Wind speed bands (km/h) used for arrow colours and the legend. */
export const WIND_BANDS = [
  { max: 15, color: '#22c55e' },
  { max: 25, color: '#eab308' },
  { max: 35, color: '#f97316' },
  { max: Infinity, color: '#dc2626' },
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

import { COMPASS_16, type Compass16 } from './types';

/**
 * How the surface wind suits a launch:
 * - `on`: blowing from one of the launch's usable directions
 * - `calm`: too light to matter (nil-wind launches are possible from any launch)
 * - `cross`: just outside the usable sector (marginal, crosswind on launch)
 * - `off`: from another direction (tail wind / lee)
 * - `strong`: too strong to launch safely
 * - `unknown`: no wind forecast
 */
export type WindFit = 'on' | 'calm' | 'cross' | 'off' | 'strong' | 'unknown';

export interface WindFitConfig {
  /** Below this speed (km/h) the direction does not matter. */
  calmKmh: number;
  /** Above this speed (km/h) the launch is not usable. */
  strongKmh: number;
  /** Each listed compass point covers ± this many degrees. */
  sectorHalfWidth: number;
  /** Directions up to this many degrees outside the sector count as crosswind. */
  crossMargin: number;
}

export const DEFAULT_WIND_FIT: WindFitConfig = {
  calmKmh: 5,
  strongKmh: 25,
  sectorHalfWidth: 22.5,
  crossMargin: 30,
};

/** Hours with these fits count as flyable for the best window and the rating. */
export const LAUNCHABLE: readonly WindFit[] = ['on', 'calm'];

export function compassDegrees(p: Compass16): number {
  return COMPASS_16.indexOf(p) * 22.5;
}

/** Smallest absolute angle between two directions (0..180°). */
export function angleDiff(a: number, b: number): number {
  const d = (((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

/** Fit of a surface wind (speed km/h, direction it blows FROM) for a launch. */
export function windFit(
  speed: number,
  dirFrom: number,
  usable: readonly Compass16[],
  cfg: WindFitConfig = DEFAULT_WIND_FIT,
): WindFit {
  if (!Number.isFinite(speed)) return 'unknown';
  if (speed > cfg.strongKmh) return 'strong';
  if (speed < cfg.calmKmh) return 'calm';
  if (!Number.isFinite(dirFrom) || usable.length === 0) return 'unknown';
  const off = Math.min(...usable.map((p) => angleDiff(dirFrom, compassDegrees(p))));
  if (off <= cfg.sectorHalfWidth) return 'on';
  if (off <= cfg.sectorHalfWidth + cfg.crossMargin) return 'cross';
  return 'off';
}

/**
 * Direction the launch faces (degrees from north): the circular mean of its usable wind
 * directions (a launch faces into the wind it is used with). Used for the sun factor when the
 * site has no explicit aspect.
 */
export function launchAspect(usable: readonly Compass16[]): number {
  let x = 0;
  let y = 0;
  for (const p of usable) {
    const r = (compassDegrees(p) * Math.PI) / 180;
    x += Math.sin(r);
    y += Math.cos(r);
  }
  if (Math.hypot(x, y) < 1e-9) return NaN;
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/** Nearest 16-point compass direction for a bearing (degrees). */
export function compass16(deg: number): Compass16 {
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS_16[i]!;
}

import { bearingDeg, distanceM, type LatLon } from '../routing/geo';
import { bestGlide, type Wind } from '../routing/glide';
import type { Polar } from '../routing/polar';

export interface GlideCheck {
  /** False when the glider cannot make progress against the wind along the track. */
  reachable: boolean;
  distanceM: number;
  bearingDeg: number;
  /** Glide time, s (Infinity when not reachable). */
  timeS: number;
  /** Altitude on arrival, m MSL, and above the terrain there. NaN when not reachable. */
  arrivalAltM: number;
  arrivalAglM: number;
  /** Lowest height above the terrain anywhere along the glide (incl. arrival), m. */
  minClearanceM: number;
}

export interface GlideInput {
  from: LatLon;
  /** Current altitude, m MSL. */
  altM: number;
  to: LatLon;
  polar: Polar;
  /** Wind at glide altitude (850 hPa), m/s. */
  windAt: (lat: number, lon: number) => Wind;
  /** Terrain elevation, m MSL. */
  elevationAt: (lat: number, lon: number) => number;
  /** Terrain is sampled along the glide at this spacing, m. */
  sampleM?: number;
}

/**
 * Straight final glide from the current position to a target with the routing library's
 * speed-to-fly in the 850 hPa wind (SPEC §4.3), checked against the terrain along the way.
 */
export function glideToTarget(g: GlideInput): GlideCheck {
  const d = distanceM(g.from, g.to);
  const brg = bearingDeg(g.from, g.to);
  const terrainEnd = g.elevationAt(g.to.lat, g.to.lon);
  if (d < 1) {
    const agl = g.altM - terrainEnd;
    return {
      reachable: true,
      distanceM: d,
      bearingDeg: brg,
      timeS: 0,
      arrivalAltM: g.altM,
      arrivalAglM: agl,
      minClearanceM: agl,
    };
  }
  const sol = bestGlide(
    g.polar,
    brg,
    g.windAt((g.from.lat + g.to.lat) / 2, (g.from.lon + g.to.lon) / 2),
  );
  if (!sol)
    return {
      reachable: false,
      distanceM: d,
      bearingDeg: brg,
      timeS: Infinity,
      arrivalAltM: NaN,
      arrivalAglM: NaN,
      minClearanceM: NaN,
    };
  const step = g.sampleM ?? 250;
  const n = Math.max(1, Math.ceil(d / step));
  let minClear = Infinity;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    const lat = g.from.lat + f * (g.to.lat - g.from.lat);
    const lon = g.from.lon + f * (g.to.lon - g.from.lon);
    const terrain = i === n ? terrainEnd : g.elevationAt(lat, lon);
    if (!Number.isFinite(terrain)) continue;
    minClear = Math.min(minClear, g.altM - (f * d) / sol.ratio - terrain);
  }
  const arrivalAltM = g.altM - d / sol.ratio;
  const arrivalAglM = Number.isFinite(terrainEnd) ? arrivalAltM - terrainEnd : NaN;
  return {
    reachable: true,
    distanceM: d,
    bearingDeg: brg,
    timeS: d / sol.groundSpeed,
    arrivalAltM,
    arrivalAglM,
    minClearanceM: Number.isFinite(minClear) ? minClear : arrivalAglM,
  };
}

export type MarginClass = 'green' | 'amber' | 'red' | 'unknown';

export interface MarginConfig {
  /** Green: arrive at least this high above the terrain (the planner's glide margin)… */
  greenArrivalM: number;
  /** …and keep this clearance en route. */
  greenEnRouteM: number;
  /** Amber: still arrive this high and keep this clearance; anything less is red. */
  amberArrivalM: number;
  amberEnRouteM: number;
}

export const DEFAULT_MARGIN_CONFIG: MarginConfig = {
  greenArrivalM: 300,
  greenEnRouteM: 150,
  amberArrivalM: 100,
  amberEnRouteM: 50,
};

/**
 * Glide margin class for the HUD: green = arrives with the full margin, amber = arrives but
 * with less, red = below the minimum or not reachable (headwind). Unknown without altitude.
 */
export function marginClass(
  check: GlideCheck | null,
  cfg: MarginConfig = DEFAULT_MARGIN_CONFIG,
): MarginClass {
  if (!check) return 'unknown';
  if (!check.reachable) return 'red';
  const arr = check.arrivalAglM;
  const clr = check.minClearanceM;
  if (!Number.isFinite(arr)) return 'unknown';
  if (arr >= cfg.greenArrivalM && clr >= cfg.greenEnRouteM) return 'green';
  if (arr >= cfg.amberArrivalM && clr >= cfg.amberEnRouteM) return 'amber';
  return 'red';
}

/** Margin thresholds for a glide margin setting (green arrival = the setting). */
export function marginConfigFor(glideMarginM: number): MarginConfig {
  return {
    ...DEFAULT_MARGIN_CONFIG,
    greenArrivalM: glideMarginM,
    amberArrivalM: Math.min(DEFAULT_MARGIN_CONFIG.amberArrivalM, glideMarginM / 2),
  };
}

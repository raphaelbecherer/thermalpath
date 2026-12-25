import { DEFAULT_ROUTE_CONFIG } from './config';
import { distanceM, type LatLon } from './geo';
import type { PlannedRoute } from './planner';

/** One moment of the planned flight. */
export interface ProfilePoint extends LatLon {
  /** Seconds after take-off. */
  timeS: number;
  /** Metres flown over the ground. */
  distM: number;
  altM: number;
  /** Terrain below, m MSL (NaN when unknown). */
  groundM: number;
}

export interface ProfileClimb {
  /** Index of the thermal among the route's waypoints. */
  waypoint: number;
  startS: number;
  endS: number;
  fromM: number;
  toM: number;
  climbMs: number;
  score: number;
}

export interface RouteProfile {
  points: ProfilePoint[];
  climbs: ProfileClimb[];
  /** Where the route comes closest to the terrain once it has left the launch slope. */
  lowest: ProfilePoint | null;
}

export interface ProfileOptions {
  /** Longest glide between two samples (m). */
  stepM: number;
  /** The planner ignores the terrain this close to the launch (m); so does `lowest`. */
  skipM: number;
}

export const DEFAULT_PROFILE: ProfileOptions = {
  stepM: 200,
  skipM: DEFAULT_ROUTE_CONFIG.launchClearSkipM,
};

/**
 * Side view of a planned route: altitude and terrain over time. Glides are straight lines
 * between the planner's altitudes, sampled closely enough to show the terrain below them;
 * climbs stand still over their thermal.
 */
export function routeProfile(
  route: PlannedRoute,
  elevationAt: (lat: number, lon: number) => number,
  opts: ProfileOptions = DEFAULT_PROFILE,
): RouteProfile {
  const wps = route.waypoints;
  const points: ProfilePoint[] = [];
  const climbs: ProfileClimb[] = [];
  const legs = wps.slice(1).map((b, i) => distanceM(wps[i]!, b));
  const total = legs.reduce((s, d) => s + d, 0);
  // The planner measures in a local projection; keep its total so both show the same distance.
  const scale = total > 0 ? route.distanceM / total : 1;
  let dist = 0;
  wps.forEach((w, i) => {
    const here = { lat: w.lat, lon: w.lon, distM: dist, groundM: elevationAt(w.lat, w.lon) };
    points.push({ ...here, timeS: w.etaS, altM: w.arrivalAltM });
    const climbS = w.climbTimeS ?? 0;
    const departS = w.etaS + climbS;
    if (climbS > 0) {
      points.push({ ...here, timeS: departS, altM: w.departAltM });
      climbs.push({
        waypoint: i,
        startS: w.etaS,
        endS: departS,
        fromM: w.arrivalAltM,
        toM: w.departAltM,
        climbMs: w.climbMs ?? NaN,
        score: w.score ?? NaN,
      });
    }
    const next = wps[i + 1];
    if (!next) return;
    const leg = legs[i]! * scale;
    const n = Math.max(1, Math.ceil(leg / opts.stepM));
    for (let k = 1; k < n; k++) {
      const f = k / n;
      const lat = w.lat + f * (next.lat - w.lat);
      const lon = w.lon + f * (next.lon - w.lon);
      points.push({
        lat,
        lon,
        distM: dist + f * leg,
        timeS: departS + f * (next.etaS - departS),
        altM: w.departAltM + f * (next.arrivalAltM - w.departAltM),
        groundM: elevationAt(lat, lon),
      });
    }
    dist += leg;
  });
  let lowest: ProfilePoint | null = null;
  points.forEach((p, i) => {
    const counts = p.distM >= opts.skipM || i === points.length - 1;
    if (!counts || !Number.isFinite(p.groundM)) return;
    if (!lowest || p.altM - p.groundM < lowest.altM - lowest.groundM) lowest = p;
  });
  return { points, climbs, lowest };
}

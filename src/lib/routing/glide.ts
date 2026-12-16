import { sinkRate, type Polar } from './polar';

/** Wind in m/s, meteorological direction (where it blows FROM, degrees). */
export interface Wind {
  speedMs: number;
  fromDeg: number;
}

export const CALM: Wind = { speedMs: 0, fromDeg: 0 };

export interface GlideSolution {
  /** Airspeed flown, m/s. */
  airspeed: number;
  /** Speed over the ground along the track, m/s. */
  groundSpeed: number;
  /** Sink rate at that airspeed, m/s. */
  sink: number;
  /** Ground distance per metre of height lost. */
  ratio: number;
}

/** Head/tail and cross wind components for a track. Tailwind positive. */
export function windComponents(trackDeg: number, wind: Wind): { tail: number; cross: number } {
  const toRad = ((wind.fromDeg + 180 - trackDeg) * Math.PI) / 180;
  return { tail: wind.speedMs * Math.cos(toRad), cross: wind.speedMs * Math.sin(toRad) };
}

/** Airspeed sample step for the speed-to-fly search, m/s. */
const SPEED_STEP = 0.25;

/**
 * Best glide over the ground along a track in wind: the airspeed between min-sink speed and
 * full bar that maximises ground distance per height lost (pilots speed up into a headwind and
 * slow down with a tailwind). The crosswind is crabbed out. Returns null if the glider cannot
 * make progress along the track.
 */
export function bestGlide(polar: Polar, trackDeg: number, wind: Wind): GlideSolution | null {
  const { tail, cross } = windComponents(trackDeg, wind);
  const c2 = cross * cross;
  let best: GlideSolution | null = null;
  for (let v = polar.vMinSink; v <= polar.vMax + 1e-9; v += SPEED_STEP) {
    if (v * v <= c2) continue;
    const g = Math.sqrt(v * v - c2) + tail;
    if (g <= 0.5) continue;
    const s = sinkRate(polar, v);
    const ratio = g / s;
    if (!best || ratio > best.ratio) best = { airspeed: v, groundSpeed: g, sink: s, ratio };
  }
  return best;
}

/** Height (m) lost and time (s) for a glide of `distance` metres with a solution. */
export function glideCost(sol: GlideSolution, distance: number): { loss: number; time: number } {
  return { loss: distance / sol.ratio, time: distance / sol.groundSpeed };
}

/** Upper bound on ground speed (for an admissible A* heuristic). */
export function maxGroundSpeed(polar: Polar, maxWindMs: number): number {
  return polar.vMax + Math.max(0, maxWindMs);
}

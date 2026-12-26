import type { FlightAnalysis, TrackPoint } from './analysis';

/** Time on the ground before take-off or after landing that makes an altitude usable (s). */
const GROUND_S = 10;
/** Weather moves pressure altitude by up to this much; more means something else is wrong (m). */
const MAX_SHIFT_M = 400;

/**
 * How far the recorded altitudes are below the real ones (m, add it to a recorded altitude).
 * Loggers write pressure altitude for the standard atmosphere, on a warm day 100–200 m too low,
 * and some GPS altitudes are ~45 m too high. On the ground the terrain says how high the pilot
 * really was, so this compares the two at take-off and landing. 0 when the file starts and ends
 * in the air or the terrain is unknown.
 */
export function altitudeShift(
  { points, stats }: Pick<FlightAnalysis, 'points' | 'stats'>,
  elevationAt: (lat: number, lon: number) => number,
): number {
  const at = (p: TrackPoint) => elevationAt(p.lat, p.lon) - p.alt;
  const { takeoffIndex: a, landingIndex: b } = stats;
  const first = points[0];
  const last = points[points.length - 1];
  const off = points[a];
  const down = points[b];
  if (!first || !last || !off || !down) return 0;
  const shifts: number[] = [];
  if (off.time - first.time >= GROUND_S * 1000) shifts.push(at(first));
  if (last.time - down.time >= GROUND_S * 1000) shifts.push(at(last));
  const usable = shifts.filter((s) => Math.abs(s) <= MAX_SHIFT_M);
  if (usable.length === 0) return 0;
  return usable.reduce((x, y) => x + y, 0) / usable.length;
}

/**
 * Terrain heights under points of the track, averaged over `halfS` seconds to either side, so
 * that circling over a slope does not make the ground ripple. NaN stays NaN.
 */
export function smoothGround(
  points: readonly Pick<TrackPoint, 'time'>[],
  ground: readonly number[],
  halfS = 40,
): number[] {
  let from = 0;
  return points.map((p, i) => {
    if (!Number.isFinite(ground[i])) return NaN;
    while (p.time - points[from]!.time > halfS * 1000) from++;
    let sum = 0;
    let n = 0;
    for (let k = from; k < points.length && points[k]!.time - p.time <= halfS * 1000; k++) {
      const g = ground[k]!;
      if (!Number.isFinite(g)) continue;
      sum += g;
      n++;
    }
    return sum / n;
  });
}

/** The flight with corrected altitudes, to compare it with terrain and forecast heights. */
export function shiftAltitudes(a: FlightAnalysis, shift: number): FlightAnalysis {
  if (shift === 0) return a;
  const s = a.stats;
  return {
    points: a.points.map((p) => ({ ...p, alt: p.alt + shift })),
    thermals: a.thermals.map((t) => ({
      ...t,
      entryAlt: t.entryAlt + shift,
      exitAlt: t.exitAlt + shift,
    })),
    stats: {
      ...s,
      takeoff: { ...s.takeoff, alt: s.takeoff.alt + shift },
      landing: { ...s.landing, alt: s.landing.alt + shift },
      maxAlt: s.maxAlt + shift,
      minAlt: s.minAlt + shift,
    },
  };
}

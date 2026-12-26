import { distanceM, type LatLon } from '../routing/geo';

/** Points kept for the search; more only change the result by a few metres per leg. */
const MAX_POINTS = 400;

/** The track thinned out, with the distance (m) from each point to every earlier one. */
function prepare(track: readonly LatLon[]): { p: LatLon[]; d: Float64Array[] } {
  const step = Math.max(1, Math.ceil(track.length / MAX_POINTS));
  const p = track.filter((_, i) => i % step === 0 || i === track.length - 1);
  const d = p.map((a, j) => {
    const row = new Float64Array(j);
    for (let i = 0; i < j; i++) row[i] = distanceM(p[i]!, a);
    return row;
  });
  return { p, d };
}

/**
 * Free distance over up to `turnpoints` turnpoints (m), the figure flight contests score: the
 * longest line start → turnpoints → end through places of the track in the order flown. Unlike
 * the length of the track it does not count circling.
 */
export function freeDistanceM(track: readonly LatLon[], turnpoints = 3): number {
  const { p, d } = prepare(track);
  const n = p.length;
  if (n < 2) return 0;
  // best[j] = longest line with the legs so far that ends at point j.
  let best = new Float64Array(n);
  for (let leg = 0; leg <= turnpoints; leg++) {
    const next = new Float64Array(n);
    for (let j = 1; j < n; j++) {
      let max = 0;
      for (let i = 0; i < j; i++) max = Math.max(max, best[i]! + d[j]![i]!);
      next[j] = max;
    }
    best = next;
  }
  return Math.max(...best);
}

/**
 * The task a flight amounts to: the turnpoints between take-off and landing, as few as cover
 * `cover` of the distance that `max` of them would. None for a flight straight to its landing,
 * one for an out-and-return, two for a triangle.
 */
export function flownTurnpoints(track: readonly LatLon[], max = 3, cover = 0.9): LatLon[] {
  const { p, d } = prepare(track);
  const n = p.length;
  if (n < 3) return [];
  // Like above, but from the take-off, and remembering the point before each one.
  let best = new Float64Array(n).fill(-Infinity);
  best[0] = 0;
  const before: Int32Array[] = [];
  const total: number[] = [];
  for (let leg = 0; leg <= max; leg++) {
    const next = new Float64Array(n).fill(-Infinity);
    const prev = new Int32Array(n);
    for (let j = 1; j < n; j++)
      for (let i = 0; i < j; i++) {
        const m = best[i]! + d[j]![i]!;
        if (m <= next[j]!) continue;
        next[j] = m;
        prev[j] = i;
      }
    best = next;
    before.push(prev);
    total.push(next[n - 1]!);
  }
  const enough = cover * Math.max(...total);
  const out: LatLon[] = [];
  let j = n - 1;
  for (let leg = total.findIndex((m) => m >= enough); leg > 0; leg--) {
    j = before[leg]![j]!;
    out.unshift({ lat: p[j]!.lat, lon: p[j]!.lon });
  }
  return out;
}

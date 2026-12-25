import type { TrackPoint } from './analysis';

/**
 * Track points between take-off and landing for drawing altitude over time: at most about `max`
 * of them, keeping the lowest and highest of every stretch so no peak is lost.
 */
export function barogram(
  points: readonly TrackPoint[],
  takeoffIndex: number,
  landingIndex: number,
  max = 600,
): TrackPoint[] {
  const flight = points.slice(takeoffIndex, landingIndex + 1);
  if (flight.length <= Math.max(4, max)) return flight;
  const inner = flight.slice(1, -1);
  const buckets = Math.max(1, Math.floor((max - 2) / 2));
  const out: TrackPoint[] = [flight[0]!];
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor((b * inner.length) / buckets);
    const to = Math.floor(((b + 1) * inner.length) / buckets);
    let lo = -1;
    let hi = -1;
    for (let i = from; i < to; i++) {
      if (lo < 0 || inner[i]!.alt < inner[lo]!.alt) lo = i;
      if (hi < 0 || inner[i]!.alt > inner[hi]!.alt) hi = i;
    }
    if (lo < 0) continue;
    out.push(inner[Math.min(lo, hi)]!);
    if (lo !== hi) out.push(inner[Math.max(lo, hi)]!);
  }
  out.push(flight[flight.length - 1]!);
  return out;
}

/** Finding places along a chart's x axis. Pure geometry, no DOM. */

/** Index of the item whose `x` is nearest to `at`; items are sorted by x, −1 when empty. */
export function nearestIndex<T>(items: readonly T[], x: (item: T) => number, at: number): number {
  if (items.length === 0) return -1;
  let lo = 0;
  let hi = items.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x(items[mid]!) <= at) lo = mid;
    else hi = mid;
  }
  return at - x(items[lo]!) <= x(items[hi]!) - at ? lo : hi;
}

/** Steps of a clock axis in minutes, from every five minutes to every six hours. */
const CLOCK_STEPS = [5, 10, 15, 30, 60, 120, 180, 360];

/**
 * Round clock times inside [from, to] (ms, UTC), at most `max` of them: every 5, 10, 15, 30
 * minutes or whole hours. `offsetS` is the place's UTC offset, so half-hour zones stay round.
 */
export function clockTicks(from: number, to: number, max: number, offsetS = 0): number[] {
  if (!(to > from) || max < 1) return [];
  const shift = offsetS * 1000;
  for (const min of CLOCK_STEPS) {
    const step = min * 60_000;
    const first = Math.ceil((from + shift) / step) * step - shift;
    const n = first > to ? 0 : Math.floor((to - first) / step) + 1;
    if (n <= max) return Array.from({ length: n }, (_, i) => first + i * step);
  }
  return [];
}

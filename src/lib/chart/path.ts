/** SVG path helpers for the app's small charts. Pure geometry, no DOM. */

export type Point = readonly [x: number, y: number];

const f = (x: number) => String(Math.round(x * 100) / 100);

/**
 * Smooth path through the points (monotone cubic, Fritsch–Carlson). It never overshoots: between
 * two points the curve stays between their values, so a smoothed chart cannot show a peak that
 * is not in the data. Points must be sorted by x.
 */
export function monotonePath(points: readonly Point[]): string {
  const n = points.length;
  if (n === 0) return '';
  const start = `M${f(points[0]![0])},${f(points[0]![1])}`;
  if (n === 1) return start;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1]![0] - points[i]![0]);
    slope.push(dx[i]! === 0 ? 0 : (points[i + 1]![1] - points[i]![1]) / dx[i]!);
  }
  // Tangents: zero at local extremes, otherwise the weighted harmonic mean of the slopes.
  const m = points.map((_, i) => {
    if (i === 0) return slope[0]!;
    if (i === n - 1) return slope[n - 2]!;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    if (a * b <= 0) return 0;
    const w1 = 2 * dx[i]! + dx[i - 1]!;
    const w2 = dx[i]! + 2 * dx[i - 1]!;
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  let d = start;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const h = dx[i]! / 3;
    d += `C${f(x0 + h)},${f(y0 + m[i]! * h)} ${f(x1 - h)},${f(y1 - m[i + 1]! * h)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

/** The same curve closed down to `baseline`, for the area under it. */
export function monotoneArea(points: readonly Point[], baseline: number): string {
  if (points.length < 2) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${monotonePath(points)}L${f(last[0])},${f(baseline)}L${f(first[0])},${f(baseline)}Z`;
}

/** Straight segments through the points. */
export function linePath(points: readonly Point[]): string {
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${f(x)},${f(y)}`).join('');
}

/** Split a series into runs without gaps: items for which `ok` is false end a run. */
export function runs<T>(items: readonly T[], ok: (x: T) => boolean): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  for (const x of items) {
    if (ok(x)) cur.push(x);
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Round axis ticks covering [lo, hi]: a step of 1, 2, 2.5 or 5 × 10ⁿ giving at most `max`
 * intervals. The first tick is at or below `lo`, the last at or above `hi`.
 */
export function niceTicks(lo: number, hi: number, max = 4): number[] {
  if (!(Number.isFinite(lo) && Number.isFinite(hi))) return [];
  const span = Math.max(hi - lo, 1e-9);
  const raw = span / max;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const k of [1, 2, 2.5, 5, 10, 20]) {
    const step = k * mag;
    const a = Math.floor(lo / step + 1e-9);
    const b = Math.ceil(hi / step - 1e-9);
    if (b - a <= max)
      return Array.from({ length: Math.max(1, b - a) + 1 }, (_, i) => round9((a + i) * step));
  }
  return [lo, hi];
}

const round9 = (x: number) => Math.round(x * 1e9) / 1e9;

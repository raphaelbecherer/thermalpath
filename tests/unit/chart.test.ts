import {
  clockTicks,
  linePath,
  monotoneArea,
  monotonePath,
  nearestIndex,
  niceTicks,
  runs,
} from '../../src/lib/chart';

/** Evaluate a path made of one M and cubic C segments at many points. */
function sample(d: string): Array<[number, number]> {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  let p: [number, number] = [nums[0]!, nums[1]!];
  const out: Array<[number, number]> = [p];
  for (let i = 2; i < nums.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = nums.slice(i, i + 6) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      const u = 1 - t;
      const b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
      out.push([
        b[0] * p[0] + b[1] * x1 + b[2] * x2 + b[3] * x3,
        b[0] * p[1] + b[1] * y1 + b[2] * y2 + b[3] * y3,
      ]);
    }
    p = [x3, y3];
  }
  return out;
}

describe('chart paths', () => {
  const pts: Array<[number, number]> = [
    [0, 10],
    [10, 12],
    [20, 60],
    [30, 61],
    [40, 5],
    [50, 5],
  ];

  it('passes through every point and never overshoots the data', () => {
    const curve = sample(monotonePath(pts));
    for (const [x, y] of pts)
      expect(curve.some(([a, b]) => Math.abs(a - x) < 0.02 && Math.abs(b - y) < 0.02)).toBe(true);
    for (const [x, y] of curve) {
      const i = Math.min(pts.length - 2, Math.floor(x / 10 - 1e-9 < 0 ? 0 : x / 10 - 1e-9));
      const lo = Math.min(pts[i]![1], pts[i + 1]![1]);
      const hi = Math.max(pts[i]![1], pts[i + 1]![1]);
      expect(y).toBeGreaterThanOrEqual(lo - 0.05);
      expect(y).toBeLessThanOrEqual(hi + 0.05);
    }
  });

  it('handles empty and single-point series', () => {
    expect(monotonePath([])).toBe('');
    expect(monotonePath([[1, 2]])).toBe('M1,2');
    expect(monotoneArea([[1, 2]], 0)).toBe('');
  });

  it('closes the area to the baseline', () => {
    expect(monotoneArea(pts, 100)).toMatch(/L50,100L0,100Z$/);
    expect(linePath(pts.slice(0, 2))).toBe('M0,10L10,12');
  });

  it('splits a series at gaps', () => {
    expect(runs([1, 2, NaN, 3, NaN, NaN, 4], Number.isFinite)).toEqual([[1, 2], [3], [4]]);
  });

  it('gives round ticks that cover the range', () => {
    expect(niceTicks(0, 100, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(430, 2870, 4)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(812, 1530, 4)).toEqual([800, 1000, 1200, 1400, 1600]);
    expect(niceTicks(5, 5, 4).length).toBeGreaterThan(1);
    expect(niceTicks(NaN, 1)).toEqual([]);
  });
});

describe('chart scales', () => {
  it('finds the item nearest to a position', () => {
    const xs = [0, 10, 20, 35];
    const at = (x: number) => nearestIndex(xs, (v) => v, x);
    expect([-5, 4, 6, 16, 27, 28, 99].map(at)).toEqual([0, 0, 1, 2, 2, 3, 3]);
    expect(nearestIndex([], (v: number) => v, 1)).toBe(-1);
  });

  it('places clock ticks on round local times', () => {
    const t = (hhmm: string) => Date.parse(`2026-06-20T${hhmm}:00Z`);
    const clock = (xs: number[]) => xs.map((x) => new Date(x).toISOString().slice(11, 16));
    expect(clock(clockTicks(t('12:03'), t('12:49'), 6))).toEqual([
      '12:10',
      '12:20',
      '12:30',
      '12:40',
    ]);
    expect(clock(clockTicks(t('09:40'), t('13:10'), 5))).toEqual([
      '10:00',
      '11:00',
      '12:00',
      '13:00',
    ]);
    // Half-hour time zone (UTC+5:30): whole local hours fall on half UTC hours.
    expect(clock(clockTicks(t('06:00'), t('09:59'), 4, 19_800))).toEqual([
      '06:30',
      '07:30',
      '08:30',
      '09:30',
    ]);
    expect(clockTicks(5, 5, 4)).toEqual([]);
  });
});

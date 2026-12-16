import { pointCount } from './grid';
import type { ForecastGrid, HourlyVariable } from './types';

/**
 * Fast repeated bilinear sampling of one time step: slices are extracted once and the four
 * corner weights are computed once per point, then reused for every variable. Same semantics
 * as `bilinear` (edges clamped, NaN corners ignored).
 */
export class SliceSampler {
  private readonly slices = new Map<HourlyVariable, Float64Array | null>();
  private readonly idx = new Int32Array(4);
  private readonly w = new Float64Array(4);
  readonly n: number;

  constructor(
    readonly fc: ForecastGrid,
    readonly t: number,
  ) {
    this.n = pointCount(fc.grid);
  }

  /** Raw slice for variable v at this time step (cached), or null if unavailable. */
  slice(v: HourlyVariable): Float64Array | null {
    let s = this.slices.get(v);
    if (s === undefined) {
      const arr = this.fc.values[v];
      s =
        arr && this.t >= 0 && this.t < this.fc.times.length
          ? Float64Array.from(arr.slice(this.t * this.n, (this.t + 1) * this.n))
          : null;
      this.slices.set(v, s);
    }
    return s;
  }

  /** Position the sampler at a point. */
  locate(lat: number, lon: number): this {
    const g = this.fc.grid;
    const fx = Math.min(g.nLon - 1, Math.max(0, (lon - g.lonMin) / g.step));
    const fy = Math.min(g.nLat - 1, Math.max(0, (lat - g.latMin) / g.step));
    const x0 = Math.min(Math.floor(fx), Math.max(g.nLon - 2, 0));
    const y0 = Math.min(Math.floor(fy), Math.max(g.nLat - 2, 0));
    const x1 = Math.min(x0 + 1, g.nLon - 1);
    const y1 = Math.min(y0 + 1, g.nLat - 1);
    const tx = fx - x0;
    const ty = fy - y0;
    this.idx[0] = y0 * g.nLon + x0;
    this.idx[1] = y0 * g.nLon + x1;
    this.idx[2] = y1 * g.nLon + x0;
    this.idx[3] = y1 * g.nLon + x1;
    this.w[0] = (1 - tx) * (1 - ty);
    this.w[1] = tx * (1 - ty);
    this.w[2] = (1 - tx) * ty;
    this.w[3] = tx * ty;
    return this;
  }

  private interp(s: ArrayLike<number>): number {
    let sum = 0;
    let wsum = 0;
    for (let k = 0; k < 4; k++) {
      const v = s[this.idx[k]!]!;
      const wk = this.w[k]!;
      if (Number.isNaN(v) || wk === 0) continue;
      sum += v * wk;
      wsum += wk;
    }
    return wsum === 0 ? NaN : sum / wsum;
  }

  /** Value of v at the located point (NaN if unavailable). */
  get(v: HourlyVariable): number {
    const s = this.slice(v);
    return s ? this.interp(s) : NaN;
  }

  /** Open-Meteo point elevation at the located point. */
  elevation(): number {
    return this.interp(this.fc.elevation);
  }
}

import type { CellGridSpec } from '../terrain/grid';

export type Rgba = [number, number, number, number];

export interface ColorStop {
  at: number;
  color: Rgba;
}

/**
 * SPEC §6: transparent (0) → yellow → orange → red (100). The hue is absolute, so hours and days
 * compare: a red hour is a strong hour anywhere. Realistic scores run from about 10 (clear winter
 * noon) to 80 (very good summer day), so that is where most of the ramp goes.
 */
export const SCORE_STOPS: readonly ColorStop[] = [
  { at: 0, color: [255, 233, 158, 0] },
  { at: 6, color: [255, 233, 158, 0] },
  { at: 20, color: [255, 222, 118, 120] },
  { at: 38, color: [255, 196, 66, 200] },
  { at: 50, color: [252, 154, 40, 226] },
  { at: 61, color: [242, 102, 32, 232] },
  { at: 72, color: [224, 54, 34, 238] },
  { at: 85, color: [190, 22, 38, 242] },
  { at: 100, color: [142, 8, 46, 245] },
];

/**
 * Local contrast. Within one hour the score usually varies by only 10–15 points across a view,
 * which an absolute ramp paints as one flat wash. So opacity carries the comparison: full at
 * `hi` and above, `floor` at `lo` and below. Hue stays absolute.
 */
export interface ScoreContrast {
  lo: number;
  hi: number;
  /** Opacity multiplier for the least good cells, 0..1 (never fully hidden). */
  floor: number;
}

export interface ContrastOptions {
  /** Percentiles (0..1) of the view's scores that map to `lo` and `hi`. */
  loPct: number;
  hiPct: number;
  /** A smaller spread than this (score points) is not stretched further, so noise stays quiet. */
  minSpread: number;
  floor: number;
}

export const DEFAULT_CONTRAST: ContrastOptions = {
  loPct: 0.35,
  hiPct: 0.98,
  minSpread: 10,
  floor: 0.16,
};

/** Percentile anchors for {@link ScoreContrast} from a score grid; null when it has no values. */
export function scoreContrast(
  score: Float32Array,
  opts: ContrastOptions = DEFAULT_CONTRAST,
): ScoreContrast | null {
  // A histogram over 0..100 in half points: O(n) and no sorting of 40 000 cells per redraw.
  const bins = new Uint32Array(201);
  let n = 0;
  for (let i = 0; i < score.length; i++) {
    const x = score[i]!;
    if (Number.isNaN(x)) continue;
    bins[Math.round(Math.min(100, Math.max(0, x)) * 2)]!++;
    n++;
  }
  if (n === 0) return null;
  const at = (p: number) => {
    const target = p * (n - 1);
    let seen = 0;
    for (let b = 0; b < bins.length; b++) {
      seen += bins[b]!;
      if (seen > target) return b / 2;
    }
    return 100;
  };
  const hi = at(opts.hiPct);
  const lo = Math.min(at(opts.loPct), hi - opts.minSpread);
  return { lo, hi, floor: opts.floor };
}

function contrastFactor(c: ScoreContrast, x: number): number {
  const t = Math.min(1, Math.max(0, (x - c.lo) / (c.hi - c.lo)));
  return c.floor + (1 - c.floor) * t * t * (3 - 2 * t);
}

/** Colour for a score, written into `out` (no allocation). */
export function scoreColor(stops: readonly ColorStop[], x: number, out: Rgba): Rgba {
  if (Number.isNaN(x) || stops.length === 0) {
    out[0] = out[1] = out[2] = out[3] = 0;
    return out;
  }
  let a = stops[0]!;
  let b = stops[stops.length - 1]!;
  if (x <= a.at) b = a;
  else if (x >= b.at) a = b;
  else {
    for (let i = 1; i < stops.length; i++) {
      if (x <= stops[i]!.at) {
        a = stops[i - 1]!;
        b = stops[i]!;
        break;
      }
    }
  }
  const f = b.at === a.at ? 0 : (x - a.at) / (b.at - a.at);
  for (let k = 0; k < 4; k++) out[k] = Math.round(a.color[k]! + (b.color[k]! - a.color[k]!) * f);
  return out;
}

export interface HeatmapOptions {
  stops?: readonly ColorStop[];
  /** Opacity by local contrast; omit for the plain ramp. */
  contrast?: ScoreContrast | null;
  /** Confidence below this is drawn striped. */
  lowConfidence: number;
  /** Alpha multiplier between the stripes. */
  lowConfidenceAlpha: number;
  /** Stripe period in pixels (measured across the image, diagonal stripes). */
  hatchPeriod: number;
  /** Fade out over this many cells towards the edges, where the area ends within the view. */
  fadeCells?: number;
}

export const DEFAULT_HEATMAP: HeatmapOptions = {
  stops: SCORE_STOPS,
  lowConfidence: 0.5,
  lowConfidenceAlpha: 0.28,
  hatchPeriod: 8,
};

/** Latitude at fractional mercator position f (0 = north edge, 1 = south edge). */
function mercatorLat(north: number, south: number, f: number): number {
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const yy = y(north) + (y(south) - y(north)) * f;
  return ((2 * Math.atan(Math.exp(yy)) - Math.PI / 2) * 180) / Math.PI;
}

/** Bilinear sample of a cell-centred field (NaN-aware, edges clamped). */
function sampleCells(g: CellGridSpec, v: Float32Array, lat: number, lon: number): number {
  const fx = Math.min(g.nx - 1, Math.max(0, (lon - g.lonMin) / g.dLon - 0.5));
  const fy = Math.min(g.ny - 1, Math.max(0, (lat - g.latMin) / g.dLat - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, g.nx - 1);
  const y1 = Math.min(y0 + 1, g.ny - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  let sum = 0;
  let wsum = 0;
  const add = (i: number, w: number) => {
    const x = v[i]!;
    if (Number.isNaN(x) || w === 0) return;
    sum += x * w;
    wsum += w;
  };
  add(y0 * g.nx + x0, (1 - tx) * (1 - ty));
  add(y0 * g.nx + x1, tx * (1 - ty));
  add(y1 * g.nx + x0, (1 - tx) * ty);
  add(y1 * g.nx + x1, tx * ty);
  return wsum === 0 ? NaN : sum / wsum;
}

/** 0 at both ends of `n` pixels, 1 from `width` pixels inwards, eased in between. */
function edgeFade(i: number, n: number, width: number): number {
  const x = Math.min(i + 0.5, n - i - 0.5) / width;
  return x >= 1 ? 1 : x * x * (3 - 2 * x);
}

/**
 * Render a score grid to RGBA pixels covering the grid's bbox (rows spaced in Web Mercator,
 * so the image lines up when the map stretches it between its corners). Low confidence is
 * shown as diagonal stripes: the colour is only drawn at full strength on every other band.
 */
export function renderScoreHeatmap(
  g: CellGridSpec,
  score: Float32Array,
  conf: Float32Array,
  width: number,
  height: number,
  opts: HeatmapOptions = DEFAULT_HEATMAP,
): Uint8ClampedArray<ArrayBuffer> {
  const stops = opts.stops ?? SCORE_STOPS;
  const px = new Uint8ClampedArray(width * height * 4);
  const north = g.latMin + g.ny * g.dLat;
  const east = g.lonMin + g.nx * g.dLon;
  const c: Rgba = [0, 0, 0, 0];
  const cells = opts.fadeCells ?? 0;
  const fadeX = Array.from({ length: width }, (_, col) =>
    cells > 0 ? edgeFade(col, width, (cells * width) / g.nx) : 1,
  );
  for (let row = 0; row < height; row++) {
    const lat = mercatorLat(north, g.latMin, (row + 0.5) / height);
    const fadeY = cells > 0 ? edgeFade(row, height, (cells * height) / g.ny) : 1;
    for (let col = 0; col < width; col++) {
      const lon = g.lonMin + ((east - g.lonMin) * (col + 0.5)) / width;
      const s = sampleCells(g, score, lat, lon);
      scoreColor(stops, s, c);
      if (c[3] === 0) continue;
      let alpha = c[3];
      if (opts.contrast) alpha *= contrastFactor(opts.contrast, s);
      alpha *= fadeX[col]! * fadeY;
      if (
        sampleCells(g, conf, lat, lon) < opts.lowConfidence &&
        (row + col) % opts.hatchPeriod >= opts.hatchPeriod / 2
      )
        alpha *= opts.lowConfidenceAlpha;
      const o = (row * width + col) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = Math.round(alpha);
    }
  }
  return px;
}

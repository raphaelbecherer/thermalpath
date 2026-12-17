import type { CellGridSpec } from '../terrain/grid';

export type Rgba = [number, number, number, number];

export interface ColorStop {
  at: number;
  color: Rgba;
}

/**
 * SPEC §6: transparent (0) → yellow → orange → red (100). Weak scores stay fully transparent so
 * the terrain reads through, and colour (and opacity) only builds where thermals are worth
 * flying: the map then shows *where*, not a uniform wash.
 */
export const SCORE_STOPS: readonly ColorStop[] = [
  // Magma-style ramp: poor hours stay clear, good ones glow brighter, best are near-white gold.
  { at: 0, color: [140, 34, 116, 0] },
  { at: 44, color: [140, 34, 116, 0] },
  { at: 54, color: [168, 42, 120, 60] },
  { at: 64, color: [222, 70, 72, 140] },
  { at: 74, color: [248, 128, 34, 195] },
  { at: 87, color: [252, 194, 52, 220] },
  { at: 100, color: [253, 246, 170, 238] },
];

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
  /** Confidence below this is drawn faded with diagonal hatching. */
  lowConfidence: number;
  /** Alpha multiplier for low-confidence cells (between the hatch lines). */
  lowConfidenceAlpha: number;
  /** Hatch period in pixels. */
  hatchPeriod: number;
}

export const DEFAULT_HEATMAP: HeatmapOptions = {
  stops: SCORE_STOPS,
  lowConfidence: 0.5,
  lowConfidenceAlpha: 0.45,
  hatchPeriod: 7,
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

/**
 * Render a score grid to RGBA pixels covering the grid's bbox (rows spaced in Web Mercator,
 * so the image lines up when the map stretches it between its corners). Low confidence is
 * shown as reduced opacity plus diagonal hatching.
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
  for (let row = 0; row < height; row++) {
    const lat = mercatorLat(north, g.latMin, (row + 0.5) / height);
    for (let col = 0; col < width; col++) {
      const lon = g.lonMin + ((east - g.lonMin) * (col + 0.5)) / width;
      const s = sampleCells(g, score, lat, lon);
      scoreColor(stops, s, c);
      const o = (row * width + col) * 4;
      if (c[3] > 0) {
        const k = sampleCells(g, conf, lat, lon);
        if (k < opts.lowConfidence) {
          const onHatch = (row + col) % opts.hatchPeriod < 1.5;
          if (onHatch) {
            // Fine light hatch: reads on the dark base map without turning into a grey wash.
            px[o] = 226;
            px[o + 1] = 234;
            px[o + 2] = 240;
            px[o + 3] = Math.max(70, Math.round(c[3] * 0.8));
            continue;
          }
          c[3] = Math.round(c[3] * opts.lowConfidenceAlpha);
        }
      }
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = c[3];
    }
  }
  return px;
}

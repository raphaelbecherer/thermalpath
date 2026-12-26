import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import { bilinear, slice } from '../../src/lib/forecast/interpolate';
import { SliceSampler } from '../../src/lib/forecast/sampler';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';
import { buildTerrainGrid, cellGridSpec } from '../../src/lib/terrain';
import {
  DEFAULT_CONTRAST,
  DEFAULT_HEATMAP,
  DEFAULT_SCORE_CONFIG as CFG,
  SCORE_STOPS,
  computeScoreGrid,
  createScoreContext,
  evaluatePoint,
  renderScoreHeatmap,
  scoreColor,
  scoreContrast,
  type HotspotProvider,
  type Rgba,
} from '../../src/lib/scoring';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
const fc = (): ForecastGrid => assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);
const T14 = 6; // 08:00 + 6 h
const sun = { altitude: 55, azimuth: 200 };
const flat = { elevation: 500, slope: 0, aspect: 0 };

describe('SliceSampler', () => {
  it('matches bilinear() for every variable', () => {
    const f = fc();
    const s = new SliceSampler(f, T14).locate(47.78, 13.61);
    for (const v of ['temperature_2m', 'cape', 'cloud_cover_low'] as const) {
      expect(s.get(v)).toBeCloseTo(bilinear(f.grid, slice(f, v, T14)!, 47.78, 13.61), 9);
    }
    expect(s.get('boundary_layer_height')).toBeNaN();
    expect(new SliceSampler(f, 99).locate(47.8, 13.6).get('cape')).toBeNaN();
    expect(s.elevation()).toBeGreaterThan(0);
  });
});

describe('evaluatePoint', () => {
  it('evaluates the fixture with an estimated BLH and no comparison model', () => {
    const ctx = createScoreContext({ forecast: fc(), t: T14, sun, leadHours: 5, config: CFG });
    expect(ctx.hour).toBe(14);
    const e = evaluatePoint(ctx, 47.8, 13.6, flat);
    expect(e.blhSource).toBe('estimate');
    expect(e.score).toBeGreaterThan(0);
    expect(e.score).toBeLessThanOrEqual(100);
    expect(e.agreement).toBeNaN();
    expect(e.sunFactor).toBeCloseTo(Math.sin((55 * Math.PI) / 180), 9);
    // Unknown agreement & density (0.5), fresh forecast (1), BLH estimated (×0.9).
    expect(e.confidence).toBeCloseTo(0.65 * 0.9, 9);
    expect(Number.isFinite(e.input.cloudTrend!)).toBe(true);
  });

  it('a sun-facing slope scores higher than a shaded one', () => {
    const ctx = createScoreContext({ forecast: fc(), t: T14, sun, leadHours: 5, config: CFG });
    const facing = evaluatePoint(ctx, 47.8, 13.6, { elevation: 900, slope: 35, aspect: 200 });
    const shaded = evaluatePoint(ctx, 47.8, 13.6, { elevation: 900, slope: 35, aspect: 20 });
    expect(facing.score).toBeGreaterThan(shaded.score);
  });

  it('uses model BLH and the comparison model when present', () => {
    const f = fc();
    const n = 9;
    const blh = new Array<number>(f.times.length * n).fill(1600);
    const withBlh: ForecastGrid = {
      ...f,
      values: { ...f.values, boundary_layer_height: blh },
      available: [...f.available, 'boundary_layer_height'],
    };
    const eu: ForecastGrid = { ...f, modelByTime: f.modelByTime.map(() => 'icon_eu' as const) };
    const ctx = createScoreContext({
      forecast: withBlh,
      comparison: eu,
      t: T14,
      sun,
      leadHours: 5,
      config: CFG,
    });
    const e = evaluatePoint(ctx, 47.8, 13.6, flat);
    expect(e.blhSource).toBe('model');
    expect(e.blh).toBeCloseTo(1600, 6);
    expect(e.agreement).toBe(1);
    // agreement 1, lead 1, density unknown 0.5 → 0.5 + 0.3 + 0.1
    expect(e.confidence).toBeCloseTo(0.9, 9);
  });

  it('feeds hotspot values and density into score and confidence', () => {
    const hot: HotspotProvider = { valueAt: () => 1, densityAt: () => 1 };
    const cold: HotspotProvider = { valueAt: () => 0, densityAt: () => 0 };
    const mk = (h: HotspotProvider) =>
      evaluatePoint(
        createScoreContext({ forecast: fc(), t: T14, sun, leadHours: 5, config: CFG, hotspots: h }),
        47.8,
        13.6,
        flat,
      );
    const a = mk(hot);
    const b = mk(cold);
    expect(a.score / b.score).toBeCloseTo(1 / 0.6, 6);
    expect(a.confidence).toBeGreaterThan(b.confidence);
  });

  it('flags the fixture shower at 19:00 through the precipitation penalty', () => {
    const ctx = createScoreContext({ forecast: fc(), t: 11, sun, leadHours: 5, config: CFG });
    const ne = evaluatePoint(ctx, 47.85, 13.65, flat);
    expect(ne.precipPen).toBeLessThan(1);
  });
});

describe('computeScoreGrid', () => {
  it('scores every ~500 m cell over the area', () => {
    const spec = cellGridSpec([13.56, 47.76, 13.64, 47.84], 500, 40_000)!;
    const terrain = buildTerrainGrid(spec, (lat) => 500 + (lat - 47.76) * 20_000);
    const ctx = createScoreContext({ forecast: fc(), t: T14, sun, leadHours: 5, config: CFG });
    const g = computeScoreGrid(ctx, terrain);
    expect(g.score.length).toBe(spec.nx * spec.ny);
    expect(spec.cellSizeM).toBe(500);
    for (const s of g.score) {
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
    }
    for (const c of g.confidence) expect(c).toBeGreaterThan(0);
  });

  it('is fast enough for a 40 000-cell grid', () => {
    const spec = cellGridSpec([13.3, 47.6, 13.9, 48.0], 300, 40_000)!;
    const terrain = buildTerrainGrid(spec, () => 600);
    const ctx = createScoreContext({ forecast: fc(), t: T14, sun, leadHours: 5, config: CFG });
    const t0 = performance.now();
    computeScoreGrid(ctx, terrain);
    // Generous bound for slow CI machines; typically ~30 ms.
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('heatmap', () => {
  it('palette: transparent → yellow → orange → red (SPEC §6), denser = better', () => {
    const c: Rgba = [0, 0, 0, 0];
    const at = (x: number) => [...scoreColor(SCORE_STOPS, x, c)] as Rgba;
    const hue = ([r, g, b]: Rgba) => {
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    expect(at(0)[3]).toBe(0);
    expect(at(NaN)).toEqual([0, 0, 0, 0]);
    expect(hue(at(25))).toBeGreaterThan(40); // yellow
    expect(hue(at(25))).toBeLessThan(60);
    expect(hue(at(55))).toBeGreaterThan(15); // orange
    expect(hue(at(55))).toBeLessThan(40);
    expect(hue(at(80)) < 10 || hue(at(80)) > 340).toBe(true); // red
    // Darker and denser all the way up, so the order also reads without colour vision.
    const lum = (x: Rgba) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
    for (let x = 20; x < 100; x += 5) {
      expect(lum(at(x + 5))).toBeLessThan(lum(at(x)));
      expect(at(x + 5)[3]).toBeGreaterThanOrEqual(at(x)[3]);
    }
    expect(at(150)).toEqual(SCORE_STOPS[SCORE_STOPS.length - 1]!.color);
  });

  const g = { lonMin: 13, latMin: 47, dLon: 0.01, dLat: 0.01, nx: 4, ny: 4, cellSizeM: 750 };
  const score = new Float32Array(16).fill(80);

  it('renders opaque colour for confident cells', () => {
    const px = renderScoreHeatmap(g, score, new Float32Array(16).fill(0.9), 8, 8);
    expect(px.length).toBe(8 * 8 * 4);
    const alphas = new Set<number>();
    for (let i = 3; i < px.length; i += 4) alphas.add(px[i]!);
    expect(alphas.size).toBe(1);
    expect([...alphas][0]).toBeGreaterThan(150);
  });

  it('fades out towards the edges of an area that ends within the view', () => {
    const conf = new Float32Array(16).fill(0.9);
    const size = 40;
    const hard = renderScoreHeatmap(g, score, conf, size, size);
    const soft = renderScoreHeatmap(g, score, conf, size, size, {
      ...DEFAULT_HEATMAP,
      fadeCells: 1,
    });
    const alpha = (px: Uint8ClampedArray, row: number, col: number) =>
      px[(row * size + col) * 4 + 3]!;
    // Untouched one cell (10 px) inside, gone at the edge, and never a step in between.
    expect(alpha(soft, 20, 20)).toBe(alpha(hard, 20, 20));
    expect(alpha(soft, 20, 0)).toBeLessThan(5);
    expect(alpha(soft, 39, 20)).toBeLessThan(5);
    const share = Array.from({ length: 12 }, (_, c) => alpha(soft, 20, c) / alpha(hard, 20, c));
    for (let c = 1; c < share.length; c++) {
      expect(share[c]!).toBeGreaterThanOrEqual(share[c - 1]! - 0.01);
      expect(share[c]! - share[c - 1]!).toBeLessThan(0.2);
    }
  });

  it('stripes low-confidence cells in the heat colour itself', () => {
    const px = renderScoreHeatmap(g, score, new Float32Array(16).fill(0.2), 16, 16);
    const full = renderScoreHeatmap(g, score, new Float32Array(16).fill(0.9), 16, 16);
    const alphas = new Set<number>();
    for (let i = 0; i < px.length; i += 4) {
      expect([px[i], px[i + 1], px[i + 2]]).toEqual([full[i], full[i + 1], full[i + 2]]);
      alphas.add(px[i + 3]!);
    }
    expect([...alphas].sort((a, b) => b - a)).toEqual([
      full[3],
      Math.round(full[3]! * DEFAULT_HEATMAP.lowConfidenceAlpha),
    ]);
    expect(DEFAULT_HEATMAP.lowConfidence).toBe(CFG.confidence.lowThreshold);
  });

  it('local contrast: opacity singles out the better cells, colour stays absolute', () => {
    const flatDay = new Float32Array(16).map((_, i) => 55 + (i % 4) * 5); // columns 55..70
    const conf = new Float32Array(16).fill(0.9);
    const contrast = scoreContrast(flatDay)!;
    const plain = renderScoreHeatmap(g, flatDay, conf, 8, 8);
    const px = renderScoreHeatmap(g, flatDay, conf, 8, 8, { ...DEFAULT_HEATMAP, contrast });
    const spread = (p: Uint8ClampedArray) => p[7 * 4 + 3]! / p[3]!; // best / worst column
    expect(spread(px)).toBeGreaterThan(2);
    expect(spread(plain)).toBeLessThan(1.1);
    expect([px[0], px[1], px[2]]).toEqual([plain[0], plain[1], plain[2]]);
  });

  it('contrast anchors ignore gaps and never stretch noise', () => {
    expect(scoreContrast(new Float32Array(9).fill(NaN))).toBeNull();
    const even = scoreContrast(new Float32Array([50, NaN, 50, 50.4, 50]))!;
    expect(even.hi - even.lo).toBeGreaterThanOrEqual(DEFAULT_CONTRAST.minSpread);
    const wide = scoreContrast(Float32Array.from({ length: 101 }, (_, i) => i))!;
    // Scores 0..100, evenly spread: the anchors sit at the configured percentiles.
    expect(wide.lo).toBeCloseTo(DEFAULT_CONTRAST.loPct * 100, 0);
    expect(wide.hi).toBeCloseTo(DEFAULT_CONTRAST.hiPct * 100, 0);
  });

  it('leaves cells without data and zero scores transparent', () => {
    const px = renderScoreHeatmap(
      g,
      new Float32Array(16).fill(NaN),
      new Float32Array(16).fill(0.2),
      4,
      4,
    );
    expect(Math.max(...px)).toBe(0);
    const zero = renderScoreHeatmap(g, new Float32Array(16), new Float32Array(16).fill(0.1), 4, 4);
    for (let i = 3; i < zero.length; i += 4) expect(zero[i]).toBe(0);
  });
});

import {
  bilinear,
  windToUV,
  uvToWind,
  sampleWind,
  sample,
} from '../../src/lib/forecast/interpolate';
import { assembleGrid, asLocationArray } from '../../src/lib/forecast/openMeteo';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import type { GridSpec } from '../../src/lib/forecast/types';

const g: GridSpec = { lonMin: 0, latMin: 0, step: 1, nLon: 2, nLat: 2 };
// SW=0, SE=10, NW=20, NE=30
const v = [0, 10, 20, 30];

describe('bilinear', () => {
  it('returns corner values exactly', () => {
    expect(bilinear(g, v, 0, 0)).toBe(0);
    expect(bilinear(g, v, 0, 1)).toBe(10);
    expect(bilinear(g, v, 1, 0)).toBe(20);
    expect(bilinear(g, v, 1, 1)).toBe(30);
  });

  it('interpolates in the middle and along edges', () => {
    expect(bilinear(g, v, 0.5, 0.5)).toBeCloseTo(15);
    expect(bilinear(g, v, 0, 0.25)).toBeCloseTo(2.5);
    expect(bilinear(g, v, 0.75, 0)).toBeCloseTo(15);
  });

  it('clamps outside the grid', () => {
    expect(bilinear(g, v, -5, -5)).toBe(0);
    expect(bilinear(g, v, 9, 9)).toBe(30);
  });

  it('ignores NaN corners and renormalises', () => {
    expect(bilinear(g, [NaN, 10, 20, 30], 0.5, 0.5)).toBeCloseTo(20);
    expect(bilinear(g, [NaN, NaN, NaN, NaN], 0.5, 0.5)).toBeNaN();
  });

  it('works on a 1×1 grid', () => {
    expect(bilinear({ lonMin: 0, latMin: 0, step: 1, nLon: 1, nLat: 1 }, [7], 3, 3)).toBe(7);
  });
});

describe('wind components', () => {
  it('round-trips speed and direction', () => {
    for (const dir of [0, 45, 90, 180, 270, 359]) {
      const [u, vv] = windToUV(20, dir);
      const w = uvToWind(u, vv);
      expect(w.speed).toBeCloseTo(20);
      expect(w.dirFrom).toBeCloseTo(dir === 0 ? 0 : dir);
    }
  });

  it('a westerly (from 270°) blows towards the east (u > 0)', () => {
    const [u, vv] = windToUV(10, 270);
    expect(u).toBeCloseTo(10);
    expect(vv).toBeCloseTo(0);
  });

  it('interpolates across north without averaging to south', () => {
    // 350° and 10° should average to ~0°, not 180°.
    const grid: GridSpec = { lonMin: 0, latMin: 0, step: 1, nLon: 2, nLat: 1 };
    const fc = {
      grid,
      times: ['2026-06-15T12:00'],
      modelByTime: ['icon_d2' as const],
      elevation: [0, 0],
      values: { wind_speed_10m: [10, 10], wind_direction_10m: [350, 10] },
      available: [],
      fetchedAt: 0,
    };
    const w = sampleWind(fc, '10m', 0, 0, 0.5)!;
    expect(Math.min(w.dirFrom, 360 - w.dirFrom)).toBeLessThan(1);
    expect(w.speed).toBeCloseTo(10 * Math.cos((10 * Math.PI) / 180));
  });
});

describe('sample on the fixture', () => {
  const fc = assembleGrid(
    { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 },
    asLocationArray(fixture),
    'icon_d2',
    0,
  );
  it('returns the grid value at a grid point and a blend between points', () => {
    const t = 4; // 12:00
    const centre = fixture[4]!.hourly.temperature_2m[t]!;
    const east = fixture[5]!.hourly.temperature_2m[t]!;
    expect(sample(fc, 'temperature_2m', t, 47.8, 13.6)).toBeCloseTo(centre);
    expect(sample(fc, 'temperature_2m', t, 47.8, 13.625)).toBeCloseTo((centre + east) / 2);
    expect(sample(fc, 'boundary_layer_height', t, 47.8, 13.6)).toBeNaN();
  });
});

import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import gfsRecorded from '../fixtures/open-meteo-gfs_seamless-blh-recorded.json';
import ecmwfRecorded from '../fixtures/open-meteo-ecmwf_ifs025-recorded.json';
import { assembleGrid, asLocationArray, type FetchLike } from '../../src/lib/forecast/openMeteo';
import {
  loadSupplement,
  resampleInto,
  type SupplementSpec,
} from '../../src/lib/forecast/supplement';
import {
  ForecastCache,
  MemoryStore,
  cacheKey,
  type CacheEntry,
} from '../../src/lib/forecast/cache';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
const target = () => assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);

/** A 2×2 GFS-like grid at 0.25° with constant BLH 1200 m and LI −2. */
function gfsResponse(times: string[]) {
  return Array.from({ length: 4 }, () => ({
    latitude: 47.75,
    longitude: 13.5,
    elevation: 500,
    hourly: {
      time: times,
      boundary_layer_height: times.map(() => 1200),
      lifted_index: times.map(() => -2),
    },
  }));
}

const spec: SupplementSpec = {
  model: 'gfs_seamless',
  variables: ['boundary_layer_height', 'lifted_index'],
  gridSteps: [0.25],
  maxGridPoints: 30,
  tag: 'blh',
};
const cfg = {
  baseUrl: 'https://example.test/forecast',
  timezone: 'auto',
  maxLocationsPerRequest: 50,
  requestDelayMs: 0,
};

function deps(respond: (url: URL) => unknown) {
  const urls: URL[] = [];
  const fetch: FetchLike = async (u) => {
    const url = new URL(u);
    urls.push(url);
    const body = respond(url);
    if (!body) return { ok: false, status: 429, json: async () => ({ error: true, reason: 'x' }) };
    return { ok: true, status: 200, json: async () => body };
  };
  const cache = new ForecastCache<ForecastGrid>(new MemoryStore<CacheEntry<ForecastGrid>>(), 1e7);
  return { urls, d: { fetch, cache, sleep: async () => {} } };
}

describe('loadSupplement', () => {
  it('requests only the supplementary variables on a coarse grid and caches them', async () => {
    const t = target();
    const { urls, d } = deps(() => gfsResponse(t.times));
    const r = await loadSupplement(t, '2026-06-15', spec, cfg, d);
    expect(r?.fromCache).toBe(false);
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get('models')).toBe('gfs_seamless');
    expect(urls[0]!.searchParams.get('hourly')).toBe('boundary_layer_height,lifted_index');
    expect(urls[0]!.searchParams.get('latitude')!.split(',')).toHaveLength(4);
    expect(r!.forecast.available).toEqual(['boundary_layer_height', 'lifted_index']);
    const again = await loadSupplement(t, '2026-06-15', spec, cfg, d);
    expect(again?.fromCache).toBe(true);
    expect(urls).toHaveLength(1);
  });

  it('never throws: failures yield null', async () => {
    const { d } = deps(() => null);
    expect(await loadSupplement(target(), '2026-06-15', spec, cfg, d)).toBeNull();
  });

  it('cache keys are tagged so they never collide with full fetches', () => {
    expect(cacheKey('icon_eu', [1, 2, 3, 4], 0.25, '2026-06-15', 'cmp')).not.toBe(
      cacheKey('icon_eu', [1, 2, 3, 4], 0.25, '2026-06-15'),
    );
  });
});

describe('resampleInto', () => {
  it('fills missing variables onto the target grid and records the source', async () => {
    const t = target();
    const { d } = deps(() => gfsResponse(t.times));
    const sup = (await loadSupplement(t, '2026-06-15', spec, cfg, d))!.forecast;
    const merged = resampleInto(t, sup, spec.variables);
    expect(merged.available).toContain('boundary_layer_height');
    expect(merged.supplements).toEqual({
      boundary_layer_height: 'gfs_seamless',
      lifted_index: 'gfs_seamless',
    });
    expect(merged.values.boundary_layer_height!.every((x) => x === 1200)).toBe(true);
    expect(merged.values.boundary_layer_height!.length).toBe(t.times.length * 9);
    // The original grid is untouched.
    expect(t.available).not.toContain('boundary_layer_height');
  });

  it('keeps variables the target already has and skips empty sources', () => {
    const t = target();
    const other = { ...t, modelByTime: t.modelByTime.map(() => 'gfs_seamless' as const) };
    const merged = resampleInto(t, other, ['cape', 'boundary_layer_height']);
    expect(merged.values.cape).toBe(t.values.cape);
    expect(merged.supplements).toEqual({});
  });

  it('only fills matching times', async () => {
    const t = target();
    const { d } = deps(() => gfsResponse(t.times.slice(0, 3)));
    const sup = (await loadSupplement(t, '2026-06-15', spec, cfg, d))!.forecast;
    const merged = resampleInto(t, sup, spec.variables);
    const blh = merged.values.boundary_layer_height!;
    expect(blh[0]).toBe(1200);
    expect(blh[5 * 9]).toBeNaN();
  });
});

describe('recorded Open-Meteo responses (2026-12-16, lat 47.8 lon 13.6)', () => {
  const one: GridSpec = { lonMin: 13.6, latMin: 47.8, step: 0.25, nLon: 1, nLat: 1 };

  it('GFS (gfs_seamless) provides boundary_layer_height and lifted_index', () => {
    const fc = assembleGrid(one, asLocationArray(gfsRecorded), 'gfs_seamless', 0);
    expect(fc.available).toEqual(['boundary_layer_height', 'lifted_index']);
    expect(fc.times).toHaveLength(24);
    expect(fc.utcOffsetSeconds).toBe(3600);
    const blh = fc.values.boundary_layer_height!;
    expect(Math.max(...blh)).toBeGreaterThan(0);
  });

  it('ECMWF IFS 0.25° provides neither (nor sensible heat flux)', () => {
    const fc = assembleGrid(one, asLocationArray(ecmwfRecorded), 'icon_eu', 0);
    expect(fc.available).toEqual([]);
  });
});

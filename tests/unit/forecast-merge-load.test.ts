import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import { assembleGrid, asLocationArray, type FetchLike } from '../../src/lib/forecast/openMeteo';
import { hasTimeStep, missingHours, mergeForecasts } from '../../src/lib/forecast/merge';
import { loadForecast, type LoadConfig } from '../../src/lib/forecast/load';
import { ForecastCache, MemoryStore, type CacheEntry } from '../../src/lib/forecast/cache';
import type { ForecastGrid, GridSpec } from '../../src/lib/forecast/types';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };
const base = () => assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 0);

/** Copy of the fixture grid with the given time steps blanked out. */
function withGaps(fc: ForecastGrid, gaps: number[]): ForecastGrid {
  const values = Object.fromEntries(
    Object.entries(fc.values).map(([k, arr]) => [
      k,
      arr.map((x, i) => (gaps.includes(Math.floor(i / 9)) ? NaN : x)),
    ]),
  );
  return { ...fc, values };
}

describe('merge', () => {
  it('detects missing time steps', () => {
    const fc = withGaps(base(), [10, 11]);
    expect(hasTimeStep(fc, 0)).toBe(true);
    expect(hasTimeStep(fc, 10)).toBe(false);
    expect(missingHours(fc, [8, 9, 18, 19])).toEqual([10, 11]);
    expect(missingHours(fc, [8, 9])).toEqual([]);
  });

  it('fills missing hours from the fallback model and records the source', () => {
    const primary = withGaps(base(), [11]);
    const fallback = { ...base(), modelByTime: base().modelByTime.map(() => 'icon_eu' as const) };
    const merged = mergeForecasts(primary, fallback);
    expect(merged.modelByTime[10]).toBe('icon_d2');
    expect(merged.modelByTime[11]).toBe('icon_eu');
    expect(merged.values.temperature_2m![11 * 9 + 4]).toBe(
      fallback.values.temperature_2m![11 * 9 + 4],
    );
    expect(hasTimeStep(merged, 11)).toBe(true);
  });
});

describe('loadForecast', () => {
  const cfg: LoadConfig = {
    baseUrl: 'https://example.test/forecast',
    primaryModel: 'icon_d2',
    fallbackModel: 'icon_eu',
    primaryDomain: [-3.94, 43.18, 20.34, 58.08],
    gridSteps: [0.05, 0.1],
    maxGridPoints: 9,
    maxLocationsPerRequest: 50,
    requestDelayMs: 0,
    timezone: 'auto',
    hours: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  };
  const bbox = [13.56, 47.76, 13.64, 47.84] as const; // snaps to the 3×3 fixture grid

  function setup(responses: Record<string, unknown>) {
    const calls: string[] = [];
    const fetch: FetchLike = async (url) => {
      const model = new URL(url).searchParams.get('models')!;
      calls.push(model);
      const body = responses[model];
      if (!body)
        return { ok: false, status: 400, json: async () => ({ error: true, reason: model }) };
      return { ok: true, status: 200, json: async () => body };
    };
    const cache = new ForecastCache<ForecastGrid>(
      new MemoryStore<CacheEntry<ForecastGrid>>(),
      3_600_000,
    );
    return { calls, deps: { fetch, cache, sleep: async () => {} } };
  }

  it('fetches the primary model once, then serves from cache', async () => {
    const { calls, deps } = setup({ icon_d2: fixture });
    const a = await loadForecast(bbox, '2026-06-15', cfg, deps);
    expect(a).toMatchObject({ status: 'ok', fromCache: false });
    const b = await loadForecast(bbox, '2026-06-15', cfg, deps);
    expect(b).toMatchObject({ status: 'ok', fromCache: true });
    expect(calls).toEqual(['icon_d2']);
  });

  it('falls back to icon_eu for hours icon_d2 does not cover', async () => {
    const gappy = fixture.map((loc) => ({
      ...loc,
      hourly: Object.fromEntries(
        Object.entries(loc.hourly).map(([k, arr]) =>
          k === 'time' ? [k, arr] : [k, (arr as unknown[]).map((x, t) => (t >= 10 ? null : x))],
        ),
      ),
    }));
    const { calls, deps } = setup({ icon_d2: gappy, icon_eu: fixture });
    const r = await loadForecast(bbox, '2026-06-15', cfg, deps);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(calls).toEqual(['icon_d2', 'icon_eu']);
    expect(r.forecast.modelByTime.slice(9)).toEqual(['icon_d2', 'icon_eu', 'icon_eu']);
  });

  it('uses the fallback when the primary model errors', async () => {
    const { calls, deps } = setup({ icon_eu: fixture });
    const r = await loadForecast(bbox, '2026-06-15', cfg, deps);
    expect(r.status).toBe('ok');
    // icon_d2 is tried with all variables, then with the core set, then icon_eu.
    expect(calls).toEqual(['icon_d2', 'icon_d2', 'icon_eu']);
  });

  it('goes straight to the fallback outside the ICON-D2 domain', async () => {
    const { calls, deps } = setup({ icon_eu: fixture });
    const far = await loadForecast([25.01, 47.76, 25.09, 47.84], '2026-06-15', cfg, deps);
    expect(far.status).toBe('ok');
    expect(calls).toEqual(['icon_eu']);
  });

  it('shows a saved forecast (marked stale) when offline, and never fetches', async () => {
    let now = 1_000_000;
    const { calls, deps } = setup({ icon_d2: fixture });
    const cache = new ForecastCache<ForecastGrid>(
      new MemoryStore<CacheEntry<ForecastGrid>>(),
      3_600_000,
      () => now,
      48 * 3_600_000,
    );
    const online = { ...deps, cache };
    await loadForecast(bbox, '2026-06-15', cfg, online);
    now += 5 * 3_600_000; // expired
    let offline = true;
    const r = await loadForecast(bbox, '2026-06-15', cfg, { ...online, offline: () => offline });
    expect(r).toMatchObject({ status: 'ok', fromCache: true, staleSince: 1_000_000 });
    expect(calls).toEqual(['icon_d2']);
    // Back online: fetched again, no longer stale.
    offline = false;
    const again = await loadForecast(bbox, '2026-06-15', cfg, {
      ...online,
      offline: () => offline,
    });
    expect(again).toMatchObject({ status: 'ok', fromCache: false });
    expect(again).not.toHaveProperty('staleSince');
  });

  it('fails offline when nothing is saved', async () => {
    const { calls, deps } = setup({ icon_d2: fixture });
    await expect(
      loadForecast(bbox, '2026-06-15', cfg, { ...deps, offline: () => true }),
    ).rejects.toThrow('offline');
    expect(calls).toEqual([]);
  });

  it('reports areas too large for the request budget', async () => {
    const { deps } = setup({});
    expect(await loadForecast([10, 45, 16, 49], '2026-06-15', cfg, deps)).toEqual({
      status: 'tooLarge',
    });
  });
});

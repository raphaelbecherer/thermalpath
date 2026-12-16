import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import type { FetchLike } from '../../src/lib/forecast/openMeteo';
import { ForecastCache, MemoryStore, type CacheEntry } from '../../src/lib/forecast/cache';
import type { LoadConfig } from '../../src/lib/forecast/load';
import {
  loadPointForecasts,
  pointGrid,
  pointsBBox,
  pointsHash,
} from '../../src/lib/forecast/points';
import type { ForecastGrid } from '../../src/lib/forecast/types';

const points: Array<[number, number]> = [
  [47.8, 13.6],
  [47.7, 13.4],
  [48.74, 13.93],
];

const cfg: LoadConfig = {
  baseUrl: 'https://example.test/forecast',
  primaryModel: 'icon_d2',
  fallbackModel: 'icon_eu',
  primaryDomain: [-3.94, 43.18, 20.34, 58.08],
  gridSteps: [0.05],
  maxGridPoints: 150,
  maxLocationsPerRequest: 50,
  requestDelayMs: 0,
  timezone: 'auto',
  hours: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
};

const blh = {
  model: 'gfs_seamless' as const,
  variables: ['boundary_layer_height' as const, 'lifted_index' as const],
  gridSteps: [0.25],
  maxGridPoints: 30,
  tag: 'blh',
};
const comparison = {
  model: 'icon_eu' as const,
  variables: ['temperature_2m' as const, 'cloud_cover_low' as const],
  gridSteps: [0.1],
  maxGridPoints: 40,
  tag: 'cmp',
};

function setup(respond: (url: URL) => unknown) {
  const urls: URL[] = [];
  const fetch: FetchLike = async (u) => {
    const url = new URL(u);
    urls.push(url);
    const body = respond(url);
    if (!body) return { ok: false, status: 429, json: async () => ({ error: true, reason: 'x' }) };
    return { ok: true, status: 200, json: async () => body };
  };
  const cache = new ForecastCache<ForecastGrid[]>(
    new MemoryStore<CacheEntry<ForecastGrid[]>>(),
    1e7,
  );
  return { urls, deps: { fetch, cache, sleep: async () => {} } };
}

/** One fixture location per requested point; GFS adds a BLH of 1300 m. */
function respond(url: URL) {
  const n = url.searchParams.get('latitude')!.split(',').length;
  const model = url.searchParams.get('models');
  return Array.from({ length: n }, (_, i) => {
    const loc = fixture[i % fixture.length]!;
    if (model === 'gfs_seamless') {
      return {
        ...loc,
        hourly: {
          time: loc.hourly.time,
          boundary_layer_height: loc.hourly.time.map(() => 1300),
          lifted_index: loc.hourly.time.map(() => -1),
        },
      };
    }
    return loc;
  });
}

describe('point forecasts', () => {
  it('helpers: 1×1 grid, bbox, stable hash', () => {
    expect(pointGrid(47.8, 13.6)).toMatchObject({ nLon: 1, nLat: 1, latMin: 47.8, lonMin: 13.6 });
    expect(pointsBBox(points)).toEqual([13.4, 47.7, 13.93, 48.74]);
    expect(pointsHash(points)).toBe(pointsHash([...points]));
    expect(pointsHash(points)).not.toBe(pointsHash(points.slice(1)));
  });

  it('loads all points in one request per model, adds GFS BLH and the comparison', async () => {
    const { urls, deps } = setup(respond);
    const r = await loadPointForecasts(points, '2026-06-15', cfg, deps, { blh, comparison });
    expect(urls.map((u) => u.searchParams.get('models'))).toEqual([
      'icon_d2',
      'gfs_seamless',
      'icon_eu',
    ]);
    expect(urls[0]!.searchParams.get('latitude')).toBe('47.8,47.7,48.74');
    expect(r.forecasts).toHaveLength(3);
    expect(r.forecasts[0]!.grid).toMatchObject({ nLon: 1, nLat: 1 });
    expect(r.forecasts[0]!.values.boundary_layer_height![0]).toBe(1300);
    expect(r.forecasts[0]!.supplements?.boundary_layer_height).toBe('gfs_seamless');
    expect(r.comparison).toHaveLength(3);
    expect(r.fromCache).toBe(false);

    // Second load: everything from the cache.
    const again = await loadPointForecasts(points, '2026-06-15', cfg, deps, { blh, comparison });
    expect(urls).toHaveLength(3);
    expect(again.fromCache).toBe(true);
  });

  it('keeps working when the supplements fail', async () => {
    const { deps } = setup((u) => (u.searchParams.get('models') === 'icon_d2' ? respond(u) : null));
    const r = await loadPointForecasts(points, '2026-06-15', cfg, deps, { blh, comparison });
    expect(r.forecasts).toHaveLength(3);
    expect(r.forecasts[0]!.available).not.toContain('boundary_layer_height');
    expect(r.comparison).toBeNull();
  });

  it('falls back to ICON-EU when ICON-D2 fails, and outside its domain', async () => {
    const a = setup((u) => (u.searchParams.get('models') === 'icon_d2' ? null : respond(u)));
    const r = await loadPointForecasts(points, '2026-06-15', cfg, a.deps);
    expect(r.forecasts[0]!.modelByTime[0]).toBe('icon_eu');

    const b = setup(respond);
    await loadPointForecasts([[40, 10]], '2026-06-15', cfg, b.deps);
    expect(b.urls.map((u) => u.searchParams.get('models'))).toEqual(['icon_eu']);
  });

  it('fills hours ICON-D2 lacks from ICON-EU', async () => {
    const { urls, deps } = setup((u) => {
      const body = respond(u) as Array<{ hourly: Record<string, unknown> }>;
      if (u.searchParams.get('models') !== 'icon_d2') return body;
      // ICON-D2 without the last hour of temperature/wind.
      return body.map((l) => ({
        ...l,
        hourly: {
          ...l.hourly,
          temperature_2m: (l.hourly.temperature_2m as number[]).map((x, i) =>
            i === 11 ? null : x,
          ),
        },
      }));
    });
    const r = await loadPointForecasts(points, '2026-06-15', cfg, deps);
    expect(urls.map((u) => u.searchParams.get('models'))).toEqual(['icon_d2', 'icon_eu']);
    expect(r.forecasts[0]!.modelByTime[11]).toBe('icon_eu');
    expect(r.forecasts[0]!.modelByTime[0]).toBe('icon_d2');
  });
});

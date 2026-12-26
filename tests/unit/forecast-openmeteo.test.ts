import fixture from '../fixtures/open-meteo-icon_d2-3x3.json';
import {
  buildForecastUrl,
  assembleGrid,
  asLocationArray,
  fetchForecastGrid,
  ForecastApiError,
  type FetchLike,
} from '../../src/lib/forecast/openMeteo';
import { OfflineError, loadFailure } from '../../src/lib/forecast';
import { CORE_VARIABLES, HOURLY_VARIABLES } from '../../src/lib/forecast/types';
import type { GridSpec } from '../../src/lib/forecast/types';

const grid: GridSpec = { lonMin: 13.55, latMin: 47.75, step: 0.05, nLon: 3, nLat: 3 };

describe('buildForecastUrl', () => {
  it('encodes multi-location coordinates, model, date and variables', () => {
    const url = new URL(
      buildForecastUrl(
        [
          [47.75, 13.55],
          [47.8, 13.6],
        ],
        {
          baseUrl: 'https://api.open-meteo.com/v1/forecast',
          model: 'icon_d2',
          date: '2026-06-15',
          timezone: 'auto',
          variables: ['cape', 'wind_speed_850hPa'],
        },
      ),
    );
    expect(url.searchParams.get('latitude')).toBe('47.75,47.8');
    expect(url.searchParams.get('longitude')).toBe('13.55,13.6');
    expect(url.searchParams.get('models')).toBe('icon_d2');
    expect(url.searchParams.get('hourly')).toBe('cape,wind_speed_850hPa');
    expect(url.searchParams.get('start_date')).toBe('2026-06-15');
    expect(url.searchParams.get('end_date')).toBe('2026-06-15');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kmh');
  });
});

describe('assembleGrid', () => {
  const fc = assembleGrid(grid, asLocationArray(fixture), 'icon_d2', 123);

  it('keeps the time axis and request order', () => {
    expect(fc.times).toHaveLength(12);
    expect(fc.times[0]).toBe('2026-06-15T08:00');
    expect(fc.modelByTime.every((m) => m === 'icon_d2')).toBe(true);
    expect(fc.elevation[4]).toBe(1593);
    expect(fc.fetchedAt).toBe(123);
  });

  it('flattens values as t * nPoints + p', () => {
    const loc = fixture[4]!.hourly;
    expect(fc.values.temperature_2m![2 * 9 + 4]).toBe(loc.temperature_2m[2]);
  });

  it('marks all-null variables (BLH, lifted index on ICON) as unavailable', () => {
    expect(fc.available).not.toContain('boundary_layer_height');
    expect(fc.available).not.toContain('lifted_index');
    expect(fc.available).toContain('wind_speed_700hPa');
    expect(fc.available).toContain('sensible_heat_flux');
    expect(fc.values.boundary_layer_height).toBeUndefined();
  });

  it('rejects a location count mismatch', () => {
    expect(() => assembleGrid(grid, asLocationArray(fixture).slice(1), 'icon_d2', 0)).toThrow(
      ForecastApiError,
    );
  });

  it('turns an API error object into an exception', () => {
    expect(() => asLocationArray({ error: true, reason: 'bad' })).toThrow('bad');
  });
});

describe('fetchForecastGrid', () => {
  const baseOpts = {
    baseUrl: 'https://example.test/forecast',
    model: 'icon_d2' as const,
    date: '2026-06-15',
    timezone: 'auto',
    maxLocationsPerRequest: 4,
    delayMs: 10,
  };

  function fixtureFetch(calls: string[]): FetchLike {
    return async (url) => {
      calls.push(url);
      const lats = new URL(url).searchParams.get('latitude')!.split(',');
      const start = calls.reduce(
        (n, u, i) =>
          i < calls.length - 1 ? n + new URL(u).searchParams.get('latitude')!.split(',').length : n,
        0,
      );
      return { ok: true, status: 200, json: async () => fixture.slice(start, start + lats.length) };
    };
  }

  it('batches locations and waits between requests', async () => {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const fc = await fetchForecastGrid(grid, {
      ...baseOpts,
      fetch: fixtureFetch(calls),
      sleep: async (ms) => void sleeps.push(ms),
      now: () => 1,
    });
    expect(calls).toHaveLength(3); // 9 points / 4 per request
    expect(sleeps).toEqual([10, 10]);
    expect(fc.elevation).toEqual(fixture.map((l) => l.elevation));
  });

  it('retries with core variables when the model rejects one (HTTP 400)', async () => {
    const vars: string[] = [];
    const fetch: FetchLike = async (url) => {
      const hourly = new URL(url).searchParams.get('hourly')!;
      vars.push(hourly);
      if (hourly.includes('boundary_layer_height')) {
        return { ok: false, status: 400, json: async () => ({ error: true, reason: 'nope' }) };
      }
      const n = new URL(url).searchParams.get('latitude')!.split(',').length;
      return { ok: true, status: 200, json: async () => fixture.slice(0, n) };
    };
    await fetchForecastGrid(grid, {
      ...baseOpts,
      maxLocationsPerRequest: 9,
      fetch,
      sleep: async () => {},
    });
    expect(vars[0]).toBe(HOURLY_VARIABLES.join(','));
    expect(vars[1]).toBe(CORE_VARIABLES.join(','));
  });

  it('retries on HTTP 429 and surfaces other errors', async () => {
    let n = 0;
    const fetch: FetchLike = async () => {
      n++;
      if (n === 1) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: false, status: 500, json: async () => ({ error: true, reason: 'boom' }) };
    };
    await expect(
      fetchForecastGrid(grid, {
        ...baseOpts,
        maxLocationsPerRequest: 9,
        fetch,
        sleep: async () => {},
      }),
    ).rejects.toThrow('boom');
    expect(n).toBe(2);
  });

  it('does not ask again once a request quota is used up, and says which', async () => {
    const waits: number[] = [];
    const ask = async (reason: string) => {
      let n = 0;
      const e: unknown = await fetchForecastGrid(grid, {
        ...baseOpts,
        maxLocationsPerRequest: 9,
        fetch: async () => {
          n++;
          return { ok: false, status: 429, json: async () => ({ error: true, reason }) };
        },
        sleep: async (ms) => void waits.push(ms),
      }).catch((x: unknown) => x);
      return [loadFailure(e).kind, n];
    };
    // The service's own words (RateLimiter.swift in open-meteo/open-meteo).
    expect(await ask('Daily API request limit exceeded. Please try again tomorrow.')).toEqual([
      'day',
      1,
    ]);
    expect(
      await ask('Hourly API request limit exceeded. Please try again in the next hour.'),
    ).toEqual(['hour', 1]);
    expect(
      await ask('Minutely API request limit exceeded. Please try again in one minute.'),
    ).toEqual(['minute', 1]);
    expect(waits).toEqual([]);
    // Too many at the same time passes: wait a little, twice.
    expect(await ask('Too many concurrent requests')).toEqual(['minute', 3]);
    expect(waits).toHaveLength(2);
    expect(loadFailure(new TypeError('Failed to fetch')).kind).toBe('down');
    expect(loadFailure(new OfflineError()).kind).toBe('offline');
  });
});

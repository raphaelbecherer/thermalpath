import {
  fetchTimeLabel,
  forecastAgeHours,
  oldestStale,
  staleConfidenceFactor,
} from '../../src/lib/offline/stale';
import { confidence } from '../../src/lib/scoring/confidence';
import { DEFAULT_SCORE_CONFIG } from '../../src/lib/scoring/config';
import {
  ForecastCache,
  MemoryStore,
  OfflineError,
  type CacheEntry,
} from '../../src/lib/forecast/cache';

const H = 3_600_000;
const cfg = { fullHours: 1, zeroHours: 24, min: 0.4 };

describe('stale forecasts', () => {
  it('computes the age in hours, never negative', () => {
    expect(forecastAgeHours(0, 3 * H)).toBe(3);
    expect(forecastAgeHours(5 * H, 0)).toBe(0);
  });

  it('scales confidence down with age', () => {
    expect(staleConfidenceFactor(0.5, cfg)).toBe(1);
    expect(staleConfidenceFactor(1, cfg)).toBe(1);
    expect(staleConfidenceFactor(12.5, cfg)).toBeCloseTo(0.7, 9);
    expect(staleConfidenceFactor(24, cfg)).toBe(0.4);
    expect(staleConfidenceFactor(100, cfg)).toBe(0.4);
    expect(staleConfidenceFactor(NaN, cfg)).toBe(0.4);
  });

  it('reduces the score confidence for saved forecasts', () => {
    const c = DEFAULT_SCORE_CONFIG.confidence;
    const base = { agreement: 1, leadHours: 2, hotspotDensity: 1, blhEstimated: false };
    const fresh = confidence(base, c);
    expect(confidence({ ...base, staleHours: 0 }, c)).toBe(fresh);
    expect(confidence({ ...base, staleHours: 30 }, c)).toBeCloseTo(fresh * c.stale.min, 9);
  });

  it('picks the oldest fetch time', () => {
    expect(oldestStale(undefined, null)).toBeUndefined();
    expect(oldestStale(5, undefined, 3)).toBe(3);
  });

  it('labels fetch times with the weekday only on other days', () => {
    const now = new Date(2026, 5, 15, 16, 0);
    expect(fetchTimeLabel(new Date(2026, 5, 15, 14, 5).getTime(), 'en-GB', now)).toBe('14:05');
    expect(fetchTimeLabel(new Date(2026, 5, 14, 14, 5).getTime(), 'en-GB', now)).toMatch(
      /^Sun,? 14:05$/,
    );
  });
});

describe('forecast cache offline fallback', () => {
  const setup = () => {
    let now = 0;
    const store = new MemoryStore<CacheEntry<string>>();
    const cache = new ForecastCache(store, H, () => now, 48 * H);
    return { cache, store, at: (t: number) => (now = t) };
  };

  it('fetches and stores when nothing is cached', async () => {
    const { cache } = setup();
    expect(await cache.getOrFetch('k', async () => 'A')).toEqual({ data: 'A', fromCache: false });
    expect(await cache.getOrFetch('k', async () => 'B')).toEqual({ data: 'A', fromCache: true });
  });

  it('never returns expired data as current, but uses it when fetching fails', async () => {
    const { cache, at } = setup();
    await cache.set('k', 'old');
    at(2 * H);
    expect(await cache.get('k')).toBeUndefined();
    const fail = async (): Promise<string> => {
      throw new Error('network');
    };
    expect(await cache.getOrFetch('k', fail)).toEqual({
      data: 'old',
      fromCache: true,
      staleSince: 0,
    });
    // Online and fetch works: fresh data replaces the saved copy.
    expect(await cache.getOrFetch('k', async () => 'new')).toEqual({
      data: 'new',
      fromCache: false,
    });
  });

  it('does not fetch while offline', async () => {
    const { cache, at } = setup();
    await cache.set('k', 'old');
    at(3 * H);
    let calls = 0;
    const r = await cache.getOrFetch(
      'k',
      async () => {
        calls++;
        return 'x';
      },
      () => true,
    );
    expect(calls).toBe(0);
    expect(r.staleSince).toBe(0);
    await expect(
      cache.getOrFetch(
        'other',
        async () => 'x',
        () => true,
      ),
    ).rejects.toBeInstanceOf(OfflineError);
  });

  it('rethrows the fetch error when nothing is saved', async () => {
    const { cache } = setup();
    await expect(
      cache.getOrFetch('k', async () => {
        throw new Error('HTTP 429');
      }),
    ).rejects.toThrow('HTTP 429');
  });

  it('keeps expired entries until the stale max age, then prunes them', async () => {
    const { cache, store, at } = setup();
    await cache.set('k', 'old');
    at(10 * H);
    await cache.prune();
    expect(await store.keys()).toEqual(['k']);
    expect((await cache.getStale('k'))?.data).toBe('old');
    at(49 * H);
    expect(await cache.getStale('k')).toBeUndefined();
    await cache.prune();
    expect(await store.keys()).toEqual([]);
  });
});

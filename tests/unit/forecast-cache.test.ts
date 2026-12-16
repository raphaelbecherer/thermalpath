import { cacheKey, isFresh, ForecastCache, MemoryStore } from '../../src/lib/forecast/cache';
import type { CacheEntry } from '../../src/lib/forecast/cache';

describe('forecast cache', () => {
  it('builds keys from model + bbox + step + date', () => {
    expect(cacheKey('icon_d2', [13.5, 47.7, 13.7, 47.9], 0.05, '2026-06-15')).toBe(
      'icon_d2|13.5,47.7,13.7,47.9|0.05|2026-06-15',
    );
  });

  it('treats entries younger than the TTL as fresh', () => {
    expect(isFresh({ storedAt: 1000 }, 1000 + 3_599_999, 3_600_000)).toBe(true);
    expect(isFresh({ storedAt: 1000 }, 1000 + 3_600_000, 3_600_000)).toBe(false);
    expect(isFresh({ storedAt: 5000 }, 1000, 3_600_000)).toBe(false); // clock went backwards
  });

  it('returns fresh data and evicts expired entries', async () => {
    let now = 0;
    const store = new MemoryStore<CacheEntry<string>>();
    const cache = new ForecastCache(store, 1000, () => now);
    await cache.set('a', 'A');
    now = 999;
    expect(await cache.get('a')).toBe('A');
    now = 1000;
    expect(await cache.get('a')).toBeUndefined();
    expect(await store.keys()).toEqual([]);
  });

  it('prunes only expired entries', async () => {
    let now = 0;
    const store = new MemoryStore<CacheEntry<number>>();
    const cache = new ForecastCache(store, 1000, () => now);
    await cache.set('old', 1);
    now = 600;
    await cache.set('new', 2);
    now = 1200;
    await cache.prune();
    expect(await store.keys()).toEqual(['new']);
  });
});

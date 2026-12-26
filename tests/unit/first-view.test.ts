import {
  ForecastCache,
  MemoryStore,
  sameBBox,
  viewBBox,
  type BBox,
  type CacheEntry,
} from '../../src/lib/forecast';
import { lonLatToTile } from '../../src/lib/terrain';
import { useForecastStore } from '../../src/store/forecastStore';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };

describe('viewBBox', () => {
  const camera = { center: [13.62, 47.7] as const, zoom: 9.2 };

  it('is the whole Mercator world for one 512 px tile', () => {
    const [w, s, e, n] = viewBBox({ center: [0, 0], zoom: 0 }, 512, 512);
    expect(w).toBeCloseTo(-180, 6);
    expect(e).toBeCloseTo(180, 6);
    expect(n).toBeCloseTo(85.0511, 3);
    expect(s).toBeCloseTo(-85.0511, 3);
  });

  it('is as many tiles wide and high as the screen, with the centre in the middle', () => {
    const [w, s, e, n] = viewBBox(camera, 800, 600);
    const nw = lonLatToTile(w, n, camera.zoom);
    const se = lonLatToTile(e, s, camera.zoom);
    const mid = lonLatToTile(13.62, 47.7, camera.zoom);
    expect((se.x - nw.x) * 512).toBeCloseTo(800, 3);
    expect((se.y - nw.y) * 512).toBeCloseTo(600, 3);
    expect((se.x + nw.x) / 2).toBeCloseTo(mid.x, 6);
    expect((se.y + nw.y) / 2).toBeCloseTo(mid.y, 6);
  });

  it('puts the centre where the offset says', () => {
    // 100 px of the lower edge covered: the centre sits 50 px above the middle.
    const [w, s, e, n] = viewBBox(camera, 800, 600, [0, -50]);
    const top = lonLatToTile(w, n, camera.zoom);
    const mid = lonLatToTile(13.62, 47.7, camera.zoom);
    expect((mid.y - top.y) * 512).toBeCloseTo(250, 3);
    expect((mid.x - top.x) * 512).toBeCloseTo(400, 3);
    expect(e - 13.62).toBeCloseTo(13.62 - w, 6);
    expect(47.7 - s).toBeGreaterThan(n - 47.7);
  });

  it('tells views apart by more than about ten metres', () => {
    const a: BBox = [13, 47, 14, 48];
    expect(sameBBox(a, [13.00005, 47, 14, 47.99996])).toBe(true);
    expect(sameBBox(a, [13.001, 47, 14, 48])).toBe(false);
  });
});

describe('requests under way', () => {
  const cacheWith = () => new ForecastCache<string>(new MemoryStore<CacheEntry<string>>(), 1000);

  it('are shared by everyone who asks for the same thing', async () => {
    const cache = cacheWith();
    let finish: (value: string) => void = () => undefined;
    const fetcher = vi.fn(() => new Promise<string>((r) => (finish = r)));
    const first = cache.getOrFetch('a', fetcher);
    const second = cache.getOrFetch('a', fetcher);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
    await cache.getOrFetch('b', () => Promise.resolve('B'));
    finish('A');
    expect(await first).toEqual({ data: 'A', fromCache: false });
    expect(await second).toEqual({ data: 'A', fromCache: false });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await cache.getOrFetch('a', fetcher)).fromCache).toBe(true);
  });

  it('that fail are not kept: the next one tries again', async () => {
    const cache = cacheWith();
    const fetcher = vi.fn(() => Promise.reject(new Error('down')));
    await expect(cache.getOrFetch('a', fetcher)).rejects.toThrow('down');
    await expect(cache.getOrFetch('a', () => Promise.resolve('A'))).resolves.toMatchObject({
      data: 'A',
    });
  });

  it('succeed even when the result cannot be saved', async () => {
    const store = new MemoryStore<CacheEntry<string>>();
    store.set = () => Promise.reject(new Error('quota exceeded'));
    const cache = new ForecastCache<string>(store, 1000);
    expect((await cache.getOrFetch('a', () => Promise.resolve('A'))).data).toBe('A');
  });
});

describe('the map confirming the view its forecast was asked for', () => {
  const view: BBox = [13.55, 47.75, 13.65, 47.85];
  const mainRequests = () =>
    fetched.filter((u) => u.includes('models=icon_d2') && !u.includes('hotspot')).length;
  let fetched: string[] = [];

  beforeEach(() => {
    fetched = [];
    vi.stubGlobal('fetch', (url: string) => {
      fetched.push(url);
      const n = new URL(url).searchParams.get('latitude')!.split(',').length;
      const date = new URL(url).searchParams.get('start_date')!;
      const locations = Array.from({ length: n }, (_, i) => {
        const loc = structuredClone(fixture[i % fixture.length]!);
        loc.hourly.time = loc.hourly.time.map((t) => date + t.slice(10));
        return loc;
      });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(locations) });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves a view that just failed to the pilot', async () => {
    const store = useForecastStore.getState();
    const failed = () => vi.waitFor(() => expect(useForecastStore.getState().status).toBe('error'));
    const answer = globalThis.fetch;
    const refuse = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: true, reason: 'Daily API request limit exceeded.' }),
    }));
    vi.stubGlobal('fetch', refuse);
    const there: BBox = [12.55, 47.25, 12.65, 47.35];
    store.setView(there, 9);
    await failed();
    const asked = refuse.mock.calls.length;
    store.setView(there, 9);
    expect(useForecastStore.getState().status).toBe('error');
    expect(refuse).toHaveBeenCalledTimes(asked);
    // The button asks at once, and after a while the view may be asked for again.
    vi.stubGlobal('fetch', answer);
    await store.reload();
    expect(useForecastStore.getState().status).toBe('ready');
  });

  it('does not ask again, but does for another view or date', async () => {
    const store = useForecastStore.getState();
    const ready = () => vi.waitFor(() => expect(useForecastStore.getState().status).toBe('ready'));
    store.setView(view, 9);
    // Still on its way.
    store.setView([13.55001, 47.75, 13.65, 47.85], 9);
    await ready();
    expect(mainRequests()).toBe(1);
    // Already here.
    const shown = useForecastStore.getState().forecast;
    store.setView(view, 9);
    expect(useForecastStore.getState().status).toBe('ready');
    expect(useForecastStore.getState().forecast?.fetchedAt).toBe(shown?.fetchedAt);

    // Elsewhere: a new request.
    store.setView([14.05, 47.75, 14.15, 47.85], 9);
    await vi.waitFor(() => expect(mainRequests()).toBe(2));
    await ready();
    // Fly sets the date directly before it asks for its area.
    useForecastStore.setState({ date: useForecastStore.getState().dates[1]! });
    store.setView([14.05, 47.75, 14.15, 47.85], 9);
    await vi.waitFor(() => expect(mainRequests()).toBe(3));
    await ready();
  });
});

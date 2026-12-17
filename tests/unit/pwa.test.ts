import { patterns, pwaManifest, runtimeCaching } from '../../src/pwa/workbox';
import { isIosSafari } from '../../src/pwa/detect';
import { config } from '../../src/config';

describe('PWA manifest', () => {
  it('uses the deploy base for scope, start_url and id', () => {
    const m = pwaManifest('/thermalpath/');
    expect(m.scope).toBe('/thermalpath/');
    expect(m.start_url).toBe('/thermalpath/');
    expect(m.id).toBe('/thermalpath/');
    expect(m.display).toBe('standalone');
    const icons = m.icons ?? [];
    for (const size of ['192x192', '512x512'])
      expect(icons.some((i) => i.sizes === size && i.type === 'image/png')).toBe(true);
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });
});

describe('runtime caching rules', () => {
  const style = 'https://tiles.openfreemap.org/styles/liberty';
  const tilejson = 'https://tiles.openfreemap.org/planet';
  const tile = 'https://tiles.openfreemap.org/planet/20250101_001001_pt/10/550/359.pbf';
  const glyph = 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf';
  const sprite = 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm@2x.png';
  const terrain = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/550/359.png';
  const kk7 = 'https://thermal.kk7.ch/tiles/thermals_all_all/10/550/359.png?src=x';
  const openMeteo = 'https://api.open-meteo.com/v1/forecast?latitude=47';
  const openAip = 'https://api.core.openaip.net/api/airspaces?bbox=1,2,3,4&apiKey=secret';

  const which = (url: string) =>
    Object.entries(patterns)
      .filter(([, re]) => re.test(url))
      .map(([k]) => k);

  it('routes each resource to exactly one cache', () => {
    expect(which(style)).toEqual(['mapStyle']);
    expect(which(tilejson)).toEqual(['mapStyle']);
    expect(which(tile)).toEqual(['mapTiles']);
    expect(which(glyph)).toEqual(['glyphs']);
    expect(which(sprite)).toEqual(['sprites']);
    expect(which(terrain)).toEqual(['terrain']);
    expect(which(kk7)).toEqual(['kk7']);
    const site = 'https://raphaelbecherer.github.io/thermalpath';
    expect(which(`${site}/brand/hero-800.webp`)).toEqual(['media']);
    expect(which(`${site}/assets/inter-latin-ext-wght-normal-abc123.woff2`)).toEqual(['media']);
    expect(which(`${site}/assets/index-abc123.js`)).toEqual([]);
    expect(which(`${site}/data/sites.json`)).toEqual([]);
  });

  it('never caches Open-Meteo or OpenAIP (API key in the URL)', () => {
    expect(which(openMeteo)).toEqual([]);
    expect(which(openAip)).toEqual([]);
    for (const r of runtimeCaching()) {
      const re = r.urlPattern as RegExp;
      expect(re.test(openAip)).toBe(false);
      expect(re.source).toMatch(/^\^https\??:/);
    }
  });

  it('bounds every runtime cache', () => {
    const rules = runtimeCaching();
    expect(rules).toHaveLength(Object.keys(config.pwa.caches).length);
    for (const r of rules) {
      expect(r.options?.expiration?.maxEntries).toBeGreaterThan(0);
      expect(r.options?.expiration?.maxAgeSeconds).toBeGreaterThan(0);
      expect(r.options?.cacheableResponse?.statuses).toEqual([200]);
    }
    const handlers = Object.fromEntries(rules.map((r) => [r.options?.cacheName, r.handler]));
    expect(handlers[config.pwa.caches.mapTiles.name]).toBe('CacheFirst');
    expect(handlers[config.pwa.caches.terrain.name]).toBe('CacheFirst');
    expect(handlers[config.pwa.caches.mapStyle.name]).toBe('NetworkFirst');
  });
});

describe('iOS install hint detection', () => {
  it('detects iOS Safari only', () => {
    const iphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const ipadOs =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const chromeIos = iphone.replace('Version/18.0', 'CriOS/130.0');
    const android =
      'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
    expect(isIosSafari(iphone, 5)).toBe(true);
    expect(isIosSafari(ipadOs, 5)).toBe(true);
    expect(isIosSafari(ipadOs, 0)).toBe(false); // desktop Mac
    expect(isIosSafari(chromeIos, 5)).toBe(false);
    expect(isIosSafari(android, 5)).toBe(false);
  });
});

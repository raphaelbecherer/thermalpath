/**
 * Web app manifest and Workbox runtime caching rules, built from src/config.ts. Used by
 * vite.config.ts at build time (Node) and by unit tests; no DOM access here.
 *
 * Workbox serialises these rules into the generated service worker, so URL patterns are
 * RegExps (functions would lose their closure). Cross-origin patterns must match from the start
 * of the URL.
 */
import type { ManifestOptions } from 'vite-plugin-pwa';
import type { RuntimeCaching } from 'workbox-build';
import { config } from '../config.ts';

const p = config.pwa;
const DAY = 24 * 60 * 60;

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** URL patterns per runtime cache. */
export const patterns = {
  /** Style JSON and TileJSON (e.g. /planet): small, must stay consistent with the tiles. */
  mapStyle: new RegExp(
    `^${escapeRegExp(p.openFreeMapOrigin)}/(?:styles/[^?]+|[a-z0-9_-]+)(?:\\?.*)?$`,
  ),
  mapTiles: new RegExp(
    `^${escapeRegExp(p.openFreeMapOrigin)}/(?!fonts/|sprites/|styles/)[^?]+\\.pbf(?:\\?.*)?$`,
  ),
  glyphs: new RegExp(`^${escapeRegExp(p.openFreeMapOrigin)}/fonts/`),
  sprites: new RegExp(`^${escapeRegExp(p.openFreeMapOrigin)}/sprites/`),
  terrain: new RegExp(`^${escapeRegExp(p.terrariumPrefix)}`),
  kk7: new RegExp(`^${escapeRegExp(p.kk7Prefix)}`),
  /**
   * Same origin (any host and base): brand illustrations and font files that are not in the
   * precache. The shell precaches only the Latin font subset (vite.config.ts).
   */
  media: /^https?:\/\/[^?#]+\/(?:brand\/[^/?#]+\.(?:webp|jpg|png)|assets\/[^/?#]+\.woff2)$/,
};

type CacheName = keyof typeof p.caches;

function expiring(
  key: CacheName,
  handler: 'CacheFirst' | 'StaleWhileRevalidate' | 'NetworkFirst',
  extra: { networkTimeoutSeconds?: number } = {},
): RuntimeCaching {
  const c = p.caches[key];
  return {
    urlPattern: patterns[key],
    handler,
    options: {
      cacheName: c.name,
      expiration: {
        maxEntries: c.maxEntries,
        maxAgeSeconds: c.maxAgeDays * DAY,
        purgeOnQuotaError: true,
      },
      // Only cache real (CORS) 200 responses: opaque ones cost ~7 MB of quota each in Chrome.
      cacheableResponse: { statuses: [200] },
      ...extra,
    },
  };
}

/**
 * - Style/TileJSON: network first (the TileJSON names the current, versioned tile set), cached
 *   copy after 4 s or offline.
 * - Vector tiles, glyphs, terrain, KK7: cache first (immutable or slow-changing).
 * - Sprites: stale-while-revalidate.
 * - Brand illustrations and extra font subsets (same origin): cache first, not precached.
 * - Open-Meteo and OpenAIP are deliberately not listed: they go straight to the network.
 */
export function runtimeCaching(): RuntimeCaching[] {
  return [
    expiring('mapStyle', 'NetworkFirst', { networkTimeoutSeconds: 4 }),
    expiring('mapTiles', 'CacheFirst'),
    expiring('glyphs', 'CacheFirst'),
    expiring('sprites', 'StaleWhileRevalidate'),
    expiring('terrain', 'CacheFirst'),
    expiring('kk7', 'CacheFirst'),
    expiring('media', 'CacheFirst'),
  ];
}

/** Web app manifest; scope, start URL and id follow the deploy base (e.g. /thermalpath/). */
export function pwaManifest(base: string): Partial<ManifestOptions> {
  return {
    id: base,
    name: p.name,
    short_name: p.shortName,
    description: p.description,
    lang: 'en',
    start_url: base,
    scope: base,
    display: 'standalone',
    orientation: 'any',
    background_color: p.backgroundColor,
    theme_color: p.themeColor,
    categories: ['weather', 'sports', 'navigation'],
    icons: [
      { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
}

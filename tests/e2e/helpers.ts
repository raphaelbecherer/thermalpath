import type { BrowserContext, Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };

const terrainTile = readFileSync(new URL('../fixtures/terrarium-ridges.png', import.meta.url));

/**
 * Serve Open-Meteo from the fixture (one fixture location per requested point, cycled, with the
 * requested date) and the base map from a blank style, so the test is deterministic and offline.
 * Pass the browser context instead of the page to also catch requests made by a service worker.
 */
export async function mockNetwork(
  page: Page | BrowserContext,
  requests: string[],
  tiles: { ok: boolean },
  opts: { strongDay?: boolean; realBaseMap?: boolean; welcome?: boolean; varied?: boolean } = {},
) {
  // The first-run welcome screen is covered by its own test; skip it elsewhere.
  if (!opts.welcome)
    await page.addInitScript(() => {
      try {
        localStorage.setItem('thermalpath.welcomeSeen', '1');
      } catch {
        // Opaque origins (about:blank) have no storage.
      }
    });
  const openMeteo = async (route: Route) => {
    const url = new URL(route.request().url());
    const model = url.searchParams.get('models') ?? '';
    requests.push(model);
    const lats = url.searchParams.get('latitude')!.split(',');
    const lons = url.searchParams.get('longitude')!.split(',');
    const date = url.searchParams.get('start_date')!;
    const body = lats.map((_, i) => {
      const loc = fixture[i % fixture.length]!;
      const time = loc.hourly.time.map((t) => `${date}${t.slice(10)}`);
      // GFS supplies the boundary layer height that ICON lacks.
      const blh =
        model === 'gfs_seamless'
          ? time.map(() => (opts.strongDay ? 2500 : 1400))
          : loc.hourly.boundary_layer_height;
      const hourly = { ...loc.hourly, time, boundary_layer_height: blh };
      if (opts.strongDay) {
        // A good thermal day for route planning: deeper boundary layer, stronger heating, no
        // overdevelopment, less wind.
        const scale = (xs: Array<number | null>, f: number) =>
          xs.map((x) => (x === null ? x : x * f));
        Object.assign(hourly, {
          sensible_heat_flux: scale(loc.hourly.sensible_heat_flux, 1.8),
          cape: loc.hourly.cape.map(() => 150),
          wind_speed_850hPa: scale(loc.hourly.wind_speed_850hPa, 0.5),
          cloud_cover_low: loc.hourly.cloud_cover_low.map(() => 10),
        });
      }
      if (opts.varied) {
        // Screenshots: a smooth spatial pattern so the heatmap shows structure.
        const la = Number(lats[i]);
        const lo = Number(lons[i]);
        const f = Math.max(
          0.05,
          0.5 + 0.5 * Math.sin(la * 14 + lo * 5) * Math.cos(lo * 9 - la * 4),
        );
        const scale = (xs: Array<number | null>, k: number) =>
          xs.map((x) => (x === null ? x : x * k));
        Object.assign(hourly, {
          sensible_heat_flux: scale(hourly.sensible_heat_flux, 0.3 + 1.2 * f),
          boundary_layer_height: scale(hourly.boundary_layer_height, 0.5 + 0.9 * f),
          cloud_cover_low: hourly.cloud_cover_low.map((x) =>
            x === null ? x : Math.min(100, x + 60 * (1 - f)),
          ),
        });
      }
      return { ...loc, hourly };
    });
    await route.fulfill({ json: body });
  };
  await page.route('https://api.open-meteo.com/**', openMeteo);
  // Archived forecasts for past flights (Learn mode).
  await page.route('https://historical-forecast-api.open-meteo.com/**', openMeteo);
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) =>
    tiles.ok
      ? route.fulfill({ body: terrainTile, contentType: 'image/png' })
      : route.fulfill({ status: 503, body: '' }),
  );
  await page.route('https://thermal.kk7.ch/**', (route) =>
    route.fulfill({ body: terrainTile, contentType: 'image/png' }),
  );
  await page.route('https://api.core.openaip.net/**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            _id: 'x',
            name: 'TEST CTR',
            type: 4,
            icaoClass: 3,
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [13.5, 47.7],
                  [13.7, 47.7],
                  [13.7, 47.9],
                  [13.5, 47.9],
                  [13.5, 47.7],
                ],
              ],
            },
            lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
            upperLimit: { value: 6000, unit: 1, referenceDatum: 1 },
          },
        ],
      },
    }),
  );
  if (opts.realBaseMap) return;
  // The basemap style is built in code (src/map/basemapStyle.ts); serve its TileJSON, tiles and
  // glyphs empty so tests do not depend on the real tile server.
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/planet')
      return route.fulfill({
        json: {
          tilejson: '3.0.0',
          tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'],
          minzoom: 0,
          maxzoom: 14,
        },
      });
    return route.fulfill({
      status: 200,
      body: Buffer.alloc(0),
      contentType: 'application/x-protobuf',
    });
  });
}

export type MapHandle = {
  getLayoutProperty: (id: string, p: string) => string;
  queryRenderedFeatures: (o: object) => unknown[];
  project: (ll: [number, number]) => { x: number; y: number };
};

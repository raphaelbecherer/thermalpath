import type { BrowserContext, Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };
import { serveCachedTile } from '../preview/tiles';
import { dateRange, previewForecast, type Scenario } from '../preview/weather';

const terrainTile = readFileSync(new URL('../fixtures/terrarium-ridges.png', import.meta.url));

type FixtureLocation = (typeof fixture)[number];

function repeatDays(loc: FixtureLocation, dates: string[]): FixtureLocation {
  const hourly = Object.fromEntries(
    Object.entries(loc.hourly).map(([k, xs]) => [
      k,
      dates.flatMap((d) =>
        k === 'time' ? (xs as string[]).map((t) => `${d}${t.slice(10)}`) : (xs as unknown[]),
      ),
    ]),
  );
  return { ...loc, hourly: hourly as unknown as FixtureLocation['hourly'] };
}

/**
 * Serve Open-Meteo from the fixture (one fixture location per requested point, cycled, with the
 * requested date) and the base map from a blank style, so the test is deterministic and offline.
 * Pass the browser context instead of the page to also catch requests made by a service worker.
 */
export async function mockNetwork(
  page: Page | BrowserContext,
  requests: string[],
  tiles: { ok: boolean },
  opts: {
    strongDay?: boolean;
    welcome?: boolean;
    /** Screenshots: synthetic weather on the real base map and real terrain. */
    preview?: Scenario;
  } = {},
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
    if (opts.preview) return route.fulfill({ json: previewForecast(url, opts.preview) });
    const dates = dateRange(url.searchParams.get('start_date')!, url.searchParams.get('end_date')!);
    const body = lats.map((_, i) => {
      // The same fixture day for every requested date.
      const loc = repeatDays(fixture[i % fixture.length]!, dates);
      const time = loc.hourly.time;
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
      return { ...loc, hourly };
    });
    await route.fulfill({ json: body });
  };
  await page.route('https://api.open-meteo.com/**', openMeteo);
  // Archived forecasts for past flights (Learn mode).
  await page.route('https://historical-forecast-api.open-meteo.com/**', openMeteo);
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) =>
    !tiles.ok
      ? route.fulfill({ status: 503, body: '' })
      : opts.preview
        ? serveCachedTile(route)
        : route.fulfill({ body: terrainTile, contentType: 'image/png' }),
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
  if (opts.preview) {
    await page.route('https://tiles.openfreemap.org/**', serveCachedTile);
    return;
  }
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

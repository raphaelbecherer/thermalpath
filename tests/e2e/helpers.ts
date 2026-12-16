import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };

const terrainTile = readFileSync(new URL('../fixtures/terrarium-ridges.png', import.meta.url));

/**
 * Serve Open-Meteo from the fixture (one fixture location per requested point, cycled, with the
 * requested date) and the base map from a blank style, so the test is deterministic and offline.
 */
export async function mockNetwork(page: Page, requests: string[], tiles: { ok: boolean }) {
  await page.route('https://api.open-meteo.com/**', async (route) => {
    const url = new URL(route.request().url());
    const model = url.searchParams.get('models') ?? '';
    requests.push(model);
    const lats = url.searchParams.get('latitude')!.split(',');
    const date = url.searchParams.get('start_date')!;
    const body = lats.map((_, i) => {
      const loc = fixture[i % fixture.length]!;
      const time = loc.hourly.time.map((t) => `${date}${t.slice(10)}`);
      // GFS supplies the boundary layer height that ICON lacks.
      const blh =
        model === 'gfs_seamless' ? time.map(() => 1400) : loc.hourly.boundary_layer_height;
      return { ...loc, hourly: { ...loc.hourly, time, boundary_layer_height: blh } };
    });
    await route.fulfill({ json: body });
  });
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
  await page.route('https://tiles.openfreemap.org/styles/**', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dde' } }],
      },
    }),
  );
}

export type MapHandle = {
  getLayoutProperty: (id: string, p: string) => string;
  queryRenderedFeatures: (o: object) => unknown[];
  project: (ll: [number, number]) => { x: number; y: number };
};

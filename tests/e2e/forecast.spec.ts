import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };

const terrainTile = readFileSync(new URL('../fixtures/terrarium-ridges.png', import.meta.url));

/**
 * Serve Open-Meteo from the fixture (one fixture location per requested point, cycled, with the
 * requested date) and the base map from a blank style, so the test is deterministic and offline.
 */
async function mockNetwork(page: Page, requests: string[], tiles: { ok: boolean }) {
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

type MapHandle = {
  getLayoutProperty: (id: string, p: string) => string;
  queryRenderedFeatures: (o: object) => unknown[];
  project: (ll: [number, number]) => { x: number; y: number };
};

test('forecast layers load, the slider redraws quickly from cache, layers toggle', async ({
  page,
}) => {
  const requests: string[] = [];
  await mockNetwork(page, requests, { ok: true });
  await page.goto('./');

  const status = page.getByTestId('forecast-status');
  await expect(status).toContainText('ICON-D2', { timeout: 20_000 });
  // Main model first, then the coarse supplements: GFS (BLH) and ICON-EU (confidence).
  await expect
    .poll(() => [...new Set(requests)].sort())
    .toEqual(['gfs_seamless', 'icon_d2', 'icon_eu']);
  expect(requests[0]).toBe('icon_d2');

  // The map has our overlay layers, visible per the default toggles.
  const visibility = () =>
    page.evaluate(() => {
      const map = (
        globalThis as unknown as {
          __thermalpathMap: { getLayoutProperty: (id: string, p: string) => string };
        }
      ).__thermalpathMap;
      return ['fc-score', 'fc-ceiling', 'fc-cloud', 'fc-wind'].map((id) =>
        map.getLayoutProperty(id, 'visibility'),
      );
    });
  // Thermal score heatmap (needs the terrain grid) and wind are on by default.
  await expect.poll(visibility).toEqual(['visible', 'none', 'none', 'visible']);
  await expect(page.getByTestId('score-legend')).not.toContainText('Loading terrain');
  // Wind arrows are actually drawn (needs MapLibre's web worker to load).
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            globalThis as unknown as {
              __thermalpathMap: { queryRenderedFeatures: (o: object) => unknown[] };
            }
          ).__thermalpathMap.queryRenderedFeatures({ layers: ['fc-wind'] }).length,
      ),
    )
    .toBeGreaterThan(0);

  // Slider: redraw from the in-memory forecast must take < 500 ms.
  const slider = page.getByRole('slider');
  await slider.fill('15');
  await expect(page.locator('output')).toHaveText('15:00');
  const t0 = Date.now();
  await slider.fill('16');
  await expect(page.locator('output')).toHaveText('16:00');
  // Includes the thermal score grid and heatmap (SPEC §5: < 500 ms from a cached forecast).
  const renderMs = await page.evaluate(
    () =>
      (globalThis as unknown as { __thermalpathForecastRenderMs: number })
        .__thermalpathForecastRenderMs,
  );
  expect(renderMs).toBeLessThan(500);
  expect(Date.now() - t0).toBeLessThan(1500);

  await page.getByRole('button', { name: 'Ceiling' }).click();
  await page.getByRole('button', { name: 'Clouds' }).click();
  await page.getByRole('button', { name: 'Wind', exact: true }).click();
  await expect.poll(visibility).toEqual(['visible', 'visible', 'visible', 'none']);
  // The ceiling now uses the GFS boundary layer height.
  await expect(page.getByText(/Boundary layer height from GFS/)).toBeVisible();
  await page.getByRole('button', { name: 'Thermals' }).click();
  await expect.poll(visibility).toEqual(['none', 'visible', 'visible', 'none']);
  await page.getByRole('button', { name: 'Thermals' }).click();

  // Tap the map: the info card opens with the score breakdown.
  await slider.fill('14');
  const pt = await page.evaluate(() =>
    (globalThis as unknown as { __thermalpathMap: MapHandle }).__thermalpathMap.project([
      13.6, 47.8,
    ]),
  );
  const box = (await page.getByTestId('map').boundingBox())!;
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
  const card = page.getByTestId('info-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Confidence');
  await expect(card).toContainText('Sun on slope');
  await expect(card).toContainText('(GFS)');
  await expect(page.getByTestId('info-score')).toHaveText(/^\d+$/);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(card).toBeHidden();

  // Weather-risk warnings are always shown when present (fixture: shower at 19:00).
  await slider.fill('19');
  await expect(page.getByRole('alert')).toContainText('Precipitation');

  // Reload: served from the IndexedDB cache without new requests.
  const before = requests.length;
  await page.reload();
  await expect(status).toContainText('cached', { timeout: 20_000 });
  expect(requests.length).toBe(before);
});

test('without terrain tiles the score falls back to forecast elevations', async ({ page }) => {
  const requests: string[] = [];
  await mockNetwork(page, requests, { ok: false });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  await expect(page.getByTestId('score-legend')).toContainText('Terrain tiles unavailable');
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          globalThis as unknown as { __thermalpathMap: MapHandle }
        ).__thermalpathMap.getLayoutProperty('fc-score', 'visibility'),
      ),
    )
    .toBe('visible');
});

import { test, expect, type Page } from '@playwright/test';
import fixture from '../fixtures/open-meteo-icon_d2-3x3.json' with { type: 'json' };

/**
 * Serve Open-Meteo from the fixture (one fixture location per requested point, cycled, with the
 * requested date) and the base map from a blank style, so the test is deterministic and offline.
 */
async function mockNetwork(page: Page, requests: string[]) {
  await page.route('https://api.open-meteo.com/**', async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.searchParams.get('models') ?? '');
    const lats = url.searchParams.get('latitude')!.split(',');
    const date = url.searchParams.get('start_date')!;
    const body = lats.map((_, i) => {
      const loc = fixture[i % fixture.length]!;
      return {
        ...loc,
        hourly: { ...loc.hourly, time: loc.hourly.time.map((t) => `${date}${t.slice(10)}`) },
      };
    });
    await route.fulfill({ json: body });
  });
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

test('forecast layers load, the slider redraws quickly from cache, layers toggle', async ({
  page,
}) => {
  const requests: string[] = [];
  await mockNetwork(page, requests);
  await page.goto('./');

  const status = page.getByTestId('forecast-status');
  await expect(status).toContainText('ICON-D2', { timeout: 20_000 });
  expect(requests.every((m) => m === 'icon_d2')).toBe(true);

  // The map has our overlay layers, visible per the default toggles.
  const visibility = () =>
    page.evaluate(() => {
      const map = (
        globalThis as unknown as {
          __thermalpathMap: { getLayoutProperty: (id: string, p: string) => string };
        }
      ).__thermalpathMap;
      return ['fc-ceiling', 'fc-cloud', 'fc-wind'].map((id) =>
        map.getLayoutProperty(id, 'visibility'),
      );
    });
  await expect.poll(visibility).toEqual(['visible', 'none', 'visible']);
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
  const renderMs = await page.evaluate(
    () =>
      (globalThis as unknown as { __thermalpathForecastRenderMs: number })
        .__thermalpathForecastRenderMs,
  );
  expect(renderMs).toBeLessThan(500);
  expect(Date.now() - t0).toBeLessThan(1500);

  await page.getByRole('button', { name: 'Clouds' }).click();
  await page.getByRole('button', { name: 'Wind', exact: true }).click();
  await expect.poll(visibility).toEqual(['visible', 'visible', 'none']);

  // Weather-risk warnings are always shown when present (fixture: shower at 19:00).
  await slider.fill('19');
  await expect(page.getByRole('alert')).toContainText('Precipitation');

  // Reload: served from the IndexedDB cache without new requests.
  const before = requests.length;
  await page.reload();
  await expect(status).toContainText('cached', { timeout: 20_000 });
  expect(requests.length).toBe(before);
});

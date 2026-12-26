import { test, expect } from '@playwright/test';
import { mockNetwork, type MapHandle } from './helpers';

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

  // The legend is folded until asked for and then follows the layers that are on.
  await expect(page.getByTestId('score-legend')).toBeHidden();
  await page.getByRole('button', { name: 'Legend' }).click();
  await expect(page.getByTestId('score-legend')).toBeVisible();

  // Layer toggles live in the layer sheet.
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByTestId('layer-sheet')).toBeVisible();
  await page.getByRole('button', { name: 'Ceiling' }).click();
  await page.getByRole('button', { name: 'Clouds' }).click();
  await page.getByRole('button', { name: 'Wind', exact: true }).click();
  await expect.poll(visibility).toEqual(['visible', 'visible', 'visible', 'none']);
  // The ceiling now uses the GFS boundary layer height.
  await expect(page.getByText(/Boundary layer height from GFS/)).toBeVisible();
  await page.getByRole('button', { name: 'Thermals' }).click();
  await expect.poll(visibility).toEqual(['none', 'visible', 'visible', 'none']);
  await page.getByRole('button', { name: 'Thermals' }).click();

  // KK7 hotspot tiles toggle; the airspace layer is on by default and reports its status
  // (without an OpenAIP key it says so).
  const layerVis = (id: string) =>
    page.evaluate(
      (i) =>
        (
          globalThis as unknown as { __thermalpathMap: MapHandle }
        ).__thermalpathMap.getLayoutProperty(i, 'visibility'),
      id,
    );
  await expect.poll(() => layerVis('kk7-hotspots')).toBe('none');
  await page.getByRole('button', { name: 'KK7 hotspots' }).click();
  await expect.poll(() => layerVis('kk7-hotspots')).toBe('visible');
  await expect(page.getByText(/thermal\.kk7\.ch/).first()).toBeVisible();
  await page.getByRole('button', { name: 'KK7 hotspots' }).click();
  await expect(page.getByTestId('airspace-status')).toContainText(/OpenAIP/);
  await page.getByRole('button', { name: 'Close layers' }).click();
  await expect(page.getByTestId('layer-sheet')).toBeHidden();
  await page.getByRole('button', { name: 'Legend' }).click();
  await expect(page.getByTestId('airspace-status')).toBeVisible();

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
  // On wide screens it takes the place of the day panel, and gives it back.
  await expect(page.getByTestId('day-panel')).toBeHidden();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(card).toBeHidden();
  await expect(page.getByTestId('day-panel')).toBeVisible();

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

test('the first forecast is asked for once, without waiting for the map', async ({ page }) => {
  const grids: Array<{ lats: number[]; lons: number[] }> = [];
  page.on('request', (r) => {
    const q = new URL(r.url()).searchParams;
    if (q.get('models') !== 'icon_d2') return;
    const numbers = (key: string) => q.get(key)!.split(',').map(Number);
    // The launch sites are asked for as a short list, one day range at a time.
    if (q.get('start_date') === q.get('end_date'))
      grids.push({ lats: numbers('latitude'), lons: numbers('longitude') });
  });
  await mockNetwork(page, [], { ok: true });
  // The map's code only arrives once the forecast has been asked for.
  const asked = page.waitForRequest((r) => r.url().includes('models=icon_d2'));
  await page.route(/\/assets\/MapView-[^/]*\.js$/, async (route) => {
    await asked;
    await route.continue();
  });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
  await page.waitForFunction(() =>
    (
      globalThis as unknown as { __thermalpathMap?: { loaded: () => boolean } }
    ).__thermalpathMap?.loaded(),
  );
  // Longer than the map waits before it reports a view.
  await page.waitForTimeout(600);
  expect(grids).toHaveLength(1);
  // It covers exactly what the map shows, no more than one grid step around it.
  const [w, s, e, n] = await page.evaluate(() => {
    type Bounds = Record<'getWest' | 'getSouth' | 'getEast' | 'getNorth', () => number>;
    const b = (
      globalThis as unknown as { __thermalpathMap: { getBounds: () => Bounds } }
    ).__thermalpathMap.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] as const;
  });
  const { lats, lons } = grids[0]!;
  const step = [...new Set(lats)]
    .sort((a, b) => a - b)
    .reduce((d, x, i, xs) => (i ? x - xs[i - 1]! : d), 0);
  for (const [gap, name] of [
    [w - Math.min(...lons), 'west'],
    [s - Math.min(...lats), 'south'],
    [Math.max(...lons) - e, 'east'],
    [Math.max(...lats) - n, 'north'],
  ] as const) {
    expect(gap, name).toBeGreaterThanOrEqual(0);
    expect(gap, name).toBeLessThanOrEqual(step + 1e-6);
  }
});

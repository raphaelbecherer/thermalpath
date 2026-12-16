import { test, expect } from '@playwright/test';
import { mockNetwork, type MapHandle } from './helpers';

const map = (page: import('@playwright/test').Page) => ({
  dots: () =>
    page.evaluate(
      () =>
        (
          globalThis as unknown as { __thermalpathMap: MapHandle }
        ).__thermalpathMap.queryRenderedFeatures({ layers: ['sites-dot'] }).length,
    ),
  project: (ll: [number, number]) =>
    page.evaluate(
      (p) => (globalThis as unknown as { __thermalpathMap: MapHandle }).__thermalpathMap.project(p),
      ll,
    ),
});

test('launch sites: list with ratings, search and sort, best-window chart, map markers', async ({
  page,
}) => {
  const requests: string[] = [];
  await mockNetwork(page, requests, { ok: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });

  // Markers are drawn from sites.json without any forecast request.
  await expect.poll(() => map(page).dots()).toBeGreaterThan(5);
  // The view's supplementary loads (GFS BLH, then the ICON-EU comparison) finish after the
  // status shows ICON-D2: wait for them so they are not counted as site requests.
  await expect
    .poll(() => requests.includes('gfs_seamless') && requests.includes('icon_eu'))
    .toBe(true);
  await page.waitForTimeout(300);
  const before = requests.length;

  await page.getByRole('button', { name: 'Launch sites' }).click();
  const panel = page.getByTestId('sites-panel');
  await expect(panel).toBeVisible();
  const items = page.getByTestId('site-list').getByRole('button');
  await expect(items).toHaveCount(14);
  // One point request per model for all sites: ICON-D2, GFS (BLH) and ICON-EU (confidence).
  await expect
    .poll(() => requests.slice(before).sort())
    .toEqual(['gfs_seamless', 'icon_d2', 'icon_eu']);
  await expect(panel).toContainText(/Best \d+ at \d\d:00/);
  await expect(panel).toContainText('approximate');

  // Search (accent-insensitive) and sort.
  const search = page.getByRole('searchbox', { name: 'Search sites' });
  await search.fill('zwolf');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('Zwölferhorn');
  await search.fill('');
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  await expect(items.first()).toContainText('Feuerkogel');
  await page.getByRole('button', { name: 'Elevation', exact: true }).click();
  await expect(items.first()).toContainText('Krippenstein');

  // Best-window chart for a site.
  await page.getByRole('button', { name: /^Gmundnerberg/ }).click();
  const detail = page.getByTestId('site-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('button', { name: /^\d\d:00: / })).toHaveCount(12);
  await expect(page.getByTestId('best-window')).toContainText(
    /Best window \d\d:00–\d\d:00|No flyable window/,
  );
  await expect(detail).toContainText('Launch wind: NE, E, SE');
  // Tapping an hour moves the map's time slider there.
  await page.getByTestId('bw-hour-15').click();
  await expect(page.locator('output')).toHaveText('15:00');
  await expect(page.getByTestId('bw-hour-15')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('site-hour')).toContainText('15:00');

  // Reopening is served from the cache.
  const n = requests.length;
  await page.getByRole('button', { name: 'Close sites' }).click();
  await expect(panel).toBeHidden();

  // Tapping a marker opens that site's chart, not the point info card.
  const pt = await map(page).project([13.82, 47.913]);
  const box = (await page.getByTestId('map').boundingBox())!;
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
  await expect(page.getByTestId('site-detail')).toContainText('Grünberg');
  await expect(page.getByTestId('info-card')).toBeHidden();
  expect(requests.length).toBe(n);

  // Show on map: closes the panel and centres the site.
  await page.getByRole('button', { name: 'Show on map' }).click();
  await expect(panel).toBeHidden();
});

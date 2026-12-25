import { test, expect, type Page } from '@playwright/test';
import { mockNetwork, type MapHandle } from './helpers';

const SITES = 14;

const map = (page: Page) => ({
  dots: () =>
    page.evaluate(
      () =>
        (
          globalThis as unknown as { __thermalpathMap: MapHandle }
        ).__thermalpathMap.queryRenderedFeatures({ layers: ['sites-dot'] }).length,
    ),
  tap: async (ll: [number, number]) => {
    const pt = await page.evaluate(
      (p) => (globalThis as unknown as { __thermalpathMap: MapHandle }).__thermalpathMap.project(p),
      ll,
    );
    const box = (await page.getByTestId('map').boundingBox())!;
    await page.mouse.click(box.x + pt.x, box.y + pt.y);
  },
});

/** Models of the requests for launch-site points, told apart by how many points they ask for. */
function watchSiteRequests(page: Page): string[] {
  const models: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.host !== 'api.open-meteo.com') return;
    if (url.searchParams.get('latitude')?.split(',').length === SITES)
      models.push(url.searchParams.get('models') ?? '');
  });
  return models;
}

test('launch sites on a wide screen: rated list, search and sort, best window, markers', async ({
  page,
}) => {
  const requests: string[] = [];
  const siteRequests = watchSiteRequests(page);
  await mockNetwork(page, requests, { ok: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });

  // The list is part of the day panel; there is no button for it.
  const panel = page.getByTestId('day-panel');
  const items = page.getByTestId('site-list').getByRole('button');
  await expect(items).toHaveCount(SITES);
  await expect(page.getByRole('button', { name: 'Launch sites' })).toHaveCount(0);
  await expect.poll(() => map(page).dots()).toBeGreaterThan(5);

  // One point request per model covers all sites and all three days: ICON-D2, GFS (boundary
  // layer) and ICON-EU (confidence).
  await expect.poll(() => [...siteRequests].sort()).toEqual(['gfs_seamless', 'icon_d2', 'icon_eu']);
  await expect(items.first()).toHaveAccessibleName(/best \d+ at \d\d:00/);
  await expect(panel).toContainText('approximate');
  const days = page.getByRole('group', { name: 'Day' }).getByRole('button');
  await expect(days).toHaveCount(3);
  await expect(days.first()).toHaveAccessibleName(/^Today, best launch site \d+$/);

  // Search (accent-insensitive) and sort.
  const search = page.getByRole('searchbox', { name: 'Search sites' });
  await search.fill('zwolf');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('Zwölferhorn');
  await search.fill('');
  await page.getByLabel('Sort by').selectOption('name');
  await expect(items.first()).toContainText('Feuerkogel');
  await page.getByLabel('Sort by').selectOption('elevation');
  await expect(items.first()).toContainText('Krippenstein');

  // Best-window chart for a site.
  await page.getByRole('button', { name: /^Gmundnerberg/ }).click();
  const detail = page.getByTestId('site-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('button', { name: /^\d\d:00: / })).toHaveCount(12);
  await expect(page.getByTestId('best-window')).toContainText(
    /Best window\s*\d\d:00–\d\d:00|No flyable window/,
  );
  await expect(detail).toContainText('Launch wind: NE, E, SE');
  // Tapping an hour moves the map's time slider there.
  await page.getByTestId('bw-hour-15').click();
  await expect(page.locator('output')).toHaveText('15:00');
  await expect(page.getByTestId('bw-hour-15')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('site-hour')).toContainText('15:00');
  await page.getByRole('button', { name: 'All sites' }).click();
  await expect(items).toHaveCount(SITES);

  // Tapping a marker opens that site, not the point card, without loading anything again.
  const n = requests.length;
  await map(page).tap([13.774, 47.664]);
  await expect(detail).toContainText('Loser');
  await expect(page.getByTestId('info-card')).toBeHidden();
  expect(requests.length).toBe(n);

  // A tap beside the markers shows that point instead.
  await map(page).tap([13.6, 47.75]);
  await expect(page.getByTestId('info-card')).toBeVisible();
  await expect(detail).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('launch sites: best one on the map, sheet, card and details', async ({ page }) => {
    await mockNetwork(page, [], { ok: true });
    await page.goto('./');
    await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('day-headline')).toBeVisible();

    // The button names the day's best site and opens the list.
    const button = page.getByRole('button', { name: /^Launch sites\. Best: / });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await button.click();
    const panel = page.getByTestId('sites-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('site-list').getByRole('button')).toHaveCount(SITES);
    await page.getByRole('button', { name: /^Grünberg/ }).click();
    await expect(page.getByTestId('site-detail')).toContainText('Grünberg');
    await page.getByRole('button', { name: 'Show on map' }).click();
    await expect(panel).toBeHidden();

    // The site stays selected as a card above the time dock.
    const card = page.getByTestId('site-card');
    await expect(card).toContainText('Grünberg');
    await card.getByRole('button', { name: 'Hour by hour' }).click();
    await expect(page.getByTestId('site-detail')).toBeVisible();
    await page.getByRole('button', { name: 'Close sites' }).click();
    await card.getByRole('button', { name: 'Close' }).click();
    await expect(card).toBeHidden();

    // From a site straight into planning, with the launch filled in.
    await button.click();
    await page.getByRole('button', { name: /^Feuerkogel/ }).click();
    await page.getByTestId('site-detail').getByRole('button', { name: 'Plan from here' }).click();
    await expect(page.getByTestId('plan-points')).toContainText('Feuerkogel');
  });
});

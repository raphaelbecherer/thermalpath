import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockNetwork, type MapHandle } from './helpers';

const mapApi = (page: Page) => ({
  count: (layer: string) =>
    page.evaluate(
      (l) =>
        (
          globalThis as unknown as { __thermalpathMap: MapHandle }
        ).__thermalpathMap.queryRenderedFeatures({ layers: [l] }).length,
      layer,
    ),
  project: (ll: [number, number]) =>
    page.evaluate(
      (p) => (globalThis as unknown as { __thermalpathMap: MapHandle }).__thermalpathMap.project(p),
      ll,
    ),
});

async function tapMap(page: Page, lon: number, lat: number) {
  const pt = await mapApi(page).project([lon, lat]);
  const box = (await page.getByTestId('map').boundingBox())!;
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
}

test('plan mode: task by site and tap, route with alternatives, export, saved plans', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const requests: string[] = [];
  await mockNetwork(page, requests, { ok: false }, { strongDay: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });

  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  const panel = page.getByTestId('plan-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('plan-hint')).toContainText('Launch');

  // Launch from the site list (east of the mocked test CTR), goal by tapping the map.
  await page.getByLabel('Launch site', { exact: true }).selectOption('gruenberg');
  await expect(page.getByTestId('plan-points')).toContainText('Grünberg');
  await expect(page.getByTestId('plan-hint')).toContainText('Goal');
  await tapMap(page, 13.97, 47.86);
  await expect(page.getByTestId('plan-hint')).toContainText('Task complete');
  // Hour with the strongest fixture thermals.
  const takeoff = page.getByRole('slider', { name: 'Take-off time' });
  await takeoff.fill('14');

  const t0 = Date.now();
  await page.getByRole('button', { name: 'Find routes' }).click();
  await expect(page.getByTestId('plan-routes')).toBeVisible({ timeout: 20_000 });
  const elapsed = Date.now() - t0;
  const ms = Number(await page.getByTestId('plan-results').getAttribute('data-plan-ms'));
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(2000);
  console.info(`plan computed in ${ms} ms (${elapsed} ms incl. map move)`);

  // Airspace: checked against the mocked OpenAIP data, or an explicit warning without a key.
  await expect(
    page.getByTestId('plan-airspace').or(page.getByTestId('plan-airspace-nokey')),
  ).toContainText(/Checked against \d+ restricted airspaces|NOT checked against airspace/);
  const routes = page.getByTestId('plan-routes').getByRole('button');
  await expect(routes.first()).toContainText('Suggested route');
  await expect(routes.first()).toContainText(/Confidence \d+ %/);
  const rows = page.getByTestId('plan-waypoints').locator('li');
  await expect(rows.first()).toHaveAttribute('data-kind', 'launch');
  await expect(rows.last()).toHaveAttribute('data-kind', 'goal');
  await expect(
    page.getByTestId('plan-waypoints').locator('li[data-kind="thermal"]').first(),
  ).toContainText(/\+\d\.\d m\/s/);
  await expect(rows.first()).toContainText('14:00');

  // Side view of the route; a moment picked there or in the steps shows on the map.
  const profile = page.getByTestId('plan-profile');
  await expect(profile).toContainText('Route profile');
  await profile.getByRole('slider', { name: 'Position along the route' }).focus();
  await expect(page.locator('.tp-probe')).toBeVisible();
  await rows.last().hover();
  await expect(profile).toContainText('Above terrain');

  // Drawn on the map: route, task points and (when found) muted alternatives.
  await expect.poll(() => mapApi(page).count('plan-route-line')).toBeGreaterThan(0);
  await expect.poll(() => mapApi(page).count('plan-task-pts')).toBe(2);
  const nRoutes = await routes.count();
  if (nRoutes > 1) {
    await expect.poll(() => mapApi(page).count('plan-alt-line')).toBeGreaterThan(0);
    await routes.nth(1).click();
    await expect(routes.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await routes.first().click();
  }

  // Taps no longer move the goal; another take-off time plans again on its own.
  await tapMap(page, 13.9, 47.7);
  await expect(page.getByTestId('plan-routes')).toBeVisible();
  await takeoff.fill('13');
  await expect(rows.first()).toContainText('13:00');
  await takeoff.fill('14');
  await expect(rows.first()).toContainText('14:00');

  // Exports.
  const [xctsk] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'XCTrack task' }).click(),
  ]);
  expect(xctsk.suggestedFilename()).toMatch(
    /^thermalpath-\d{4}-\d\d-\d\d-grunberg-gmunden\.xctsk$/,
  );
  const task = JSON.parse(readFileSync((await xctsk.path())!, 'utf8'));
  expect(task.version).toBe(1);
  expect(task.turnpoints.map((t: { type?: string }) => t.type ?? 'TP')).toEqual([
    'TAKEOFF',
    'SSS',
    'ESS',
  ]);
  const [gpx] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'GPX' }).click(),
  ]);
  const gpxText = readFileSync((await gpx.path())!, 'utf8');
  expect(gpxText).toContain('<gpx version="1.1"');
  expect(gpxText).toContain('<rte>');

  // Save, reload, load.
  await page.getByRole('textbox', { name: 'Plan name' }).fill('E2E task');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByTestId('saved-plans')).toContainText('E2E task');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByTestId('plan-points')).toContainText('Grünberg');
  await expect(page.getByTestId('plan-hint')).toContainText('Task complete');

  // Back on the Map tab, taps open the info card again and the plan is hidden.
  await page.getByRole('navigation').getByRole('button', { name: 'Map' }).click();
  await expect(panel).toBeHidden();
});

test('plan mode: triangle turnpoints by tapping', async ({ page }) => {
  const requests: string[] = [];
  await mockNetwork(page, requests, { ok: false }, { strongDay: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  await page.getByRole('button', { name: 'Triangle' }).click();
  await tapMap(page, 13.97, 47.84);
  await tapMap(page, 13.98, 47.72);
  await expect(page.getByTestId('plan-hint')).toContainText('Turnpoint 2');
  await tapMap(page, 13.85, 47.74);
  await expect(page.getByTestId('plan-points')).toContainText('Turnpoint 2');
  await expect(page.getByTestId('plan-hint')).toContainText('Task complete');
  await expect(page.getByTestId('info-card')).toBeHidden();
  await expect.poll(() => mapApi(page).count('plan-task-pts')).toBe(3);
  await page.getByRole('button', { name: 'Find routes' }).click();
  await expect(page.getByTestId('plan-results')).toContainText(/Suggested route|No route found/, {
    timeout: 20_000,
  });

  // Back to the task: it is still there, and taps set its points again.
  await page.getByRole('button', { name: 'Edit task' }).click();
  await expect(page.getByTestId('plan-hint')).toContainText('Task complete');
  await page.getByRole('button', { name: 'Remove Turnpoint 2' }).click();
  await expect(page.getByTestId('plan-hint')).toContainText('Turnpoint 2');
});

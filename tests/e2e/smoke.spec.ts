import { test, expect } from '@playwright/test';
import { mockNetwork } from './helpers';

test('app loads with welcome screen, map, disclaimer and tab bar', async ({ page }) => {
  await page.goto('./');
  // First run: the welcome screen, shown once.
  const welcome = page.getByRole('dialog', { name: 'ThermalPath' });
  await expect(welcome).toBeVisible();
  await expect(welcome.locator('img[src*="brand/hero"]')).toBeVisible();
  await welcome.getByRole('button', { name: 'Start' }).click();
  await expect(welcome).toBeHidden();

  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
  for (const name of ['Map', 'Plan', 'Learn', 'Fly']) {
    await expect(page.getByRole('navigation').getByRole('button', { name })).toBeVisible();
  }

  // Not shown again after a reload; re-openable from the settings.
  await page.reload();
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Show welcome screen' }).click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('welcome')).toHaveCount(0);

  await page.getByRole('button', { name: 'Fly' }).click();
  await expect(page.getByRole('heading', { name: 'Fly' })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the map credits are folded behind their button', async ({ page }) => {
    await mockNetwork(page, [], { ok: true });
    await page.goto('./');
    await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2');
    await page.waitForFunction(() =>
      (
        globalThis as unknown as { __thermalpathMap?: { loaded: () => boolean } }
      ).__thermalpathMap?.loaded(),
    );
    const credits = page.locator('.maplibregl-ctrl-attrib-inner');
    await expect(credits).toBeHidden();
    await page.locator('.maplibregl-ctrl-attrib-button').click();
    await expect(credits).toBeVisible();
    await expect(credits).toContainText('AWS Terrain Tiles');
  });
});

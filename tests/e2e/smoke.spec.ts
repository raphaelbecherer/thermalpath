import { test, expect } from '@playwright/test';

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

import { test, expect } from '@playwright/test';

test('app loads with map, disclaimer and tab bar', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
  for (const name of ['Map', 'Plan', 'Learn', 'Fly']) {
    await expect(page.getByRole('navigation').getByRole('button', { name })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Fly' }).click();
  await expect(page.getByRole('heading', { name: 'Fly' })).toBeVisible();
});

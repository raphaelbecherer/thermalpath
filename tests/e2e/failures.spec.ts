import { test, expect } from '@playwright/test';
import { mockNetwork } from './helpers';

/** When a part of the app cannot be loaded, it says so and the rest keeps working. */

test('without WebGL there is a message instead of the map, and still a forecast', async ({
  page,
}) => {
  await mockNetwork(page, [], { ok: true });
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      return args[0] === 'webgl2' ? null : Reflect.apply(real, this, args);
    } as typeof real;
  });
  await page.goto('./');
  await expect(page.getByText('The map could not be loaded')).toBeVisible();
  await expect(page.getByText(/WebGL 2 is switched off/)).toBeVisible();
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');
  // The day and the launch sites do not need the map.
  await expect(page.getByTestId('day-headline')).toContainText(/thermals/i);
  await expect(page.getByTestId('site-list').getByRole('button').first()).toHaveAccessibleName(
    /\d+ at \d\d:00/,
  );
});

test('a tab whose code does not arrive offers to load the app again', async ({ page }) => {
  await mockNetwork(page, [], { ok: true });
  const code = /\/assets\/PlanPanel-[^/]*\.js$/;
  await page.route(code, (route) => route.abort());
  await page.goto('./');
  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'could not be loaded' });
  await expect(alert).toBeVisible();
  // The other tabs are not affected.
  await page.getByRole('navigation').getByRole('button', { name: 'Map' }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByTestId('day-insight')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  await page.unroute(code);
  await alert.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByRole('heading', { name: 'Plan a route' })).toBeVisible();
});

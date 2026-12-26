import { test, expect, type Route } from '@playwright/test';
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

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a refused forecast is explained and loads on the next try', async ({ page }) => {
    await mockNetwork(page, [], { ok: true });
    const service = 'https://api.open-meteo.com/**';
    let asked = 0;
    const refuse = (route: Route) => {
      asked++;
      return route.fulfill({
        status: 429,
        json: { error: true, reason: 'Minutely API request limit exceeded. Please try again.' },
      });
    };
    await page.route(service, refuse);
    await page.goto('./');
    await expect(page.getByTestId('day-headline')).toHaveText('Forecast unavailable');
    const alert = page.getByTestId('forecast-failed');
    await expect(alert).toContainText('The weather service is busy. Try again in a minute.');
    await expect(alert).not.toContainText('API');
    // Once for the map with each model, once for the launch sites: no knocking on a closed door.
    expect(asked).toBeLessThanOrEqual(4);

    await page.unroute(service, refuse);
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('day-headline')).toContainText(/thermals/i);
    await expect(alert).toHaveCount(0);
    // The launch sites follow by themselves.
    await expect(page.getByRole('button', { name: /^Launch sites\. Best/ })).toBeVisible();
  });
});

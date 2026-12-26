/// <reference lib="dom" />
import { test, expect, type Page } from '@playwright/test';
import { mockNetwork } from './helpers';

// This spec needs the service worker; network mocks go on the context so they also see the
// worker's requests.
test.use({ serviceWorkers: 'allow' });

async function waitForController(page: Page) {
  await page.waitForFunction(
    () =>
      (globalThis as { __thermalpathSwRegistered?: boolean }).__thermalpathSwRegistered === true,
  );
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // clientsClaim: the active worker takes over this page without a reload.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** Age every saved forecast by `hours` (as if fetched earlier). */
async function ageForecastCache(page: Page, hours: number) {
  await page.evaluate(async (ms) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('thermalpath-forecast', 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const store = db.transaction('grids', 'readwrite').objectStore('grids');
    await new Promise<void>((resolve, reject) => {
      const cur = store.openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return resolve();
        const v = c.value as { storedAt: number; data: unknown };
        c.update({ ...v, storedAt: v.storedAt - ms });
        c.continue();
      };
      cur.onerror = () => reject(cur.error);
    });
    db.close();
  }, hours * 3_600_000);
}

test('service worker registers and the manifest is valid', async ({ page, context }) => {
  await mockNetwork(context, [], { ok: true });
  await page.goto('./');
  await waitForController(page);

  const reg = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return { scope: r?.scope ?? '', script: r?.active?.scriptURL ?? '' };
  });
  expect(new URL(reg.scope).pathname).toBe('/thermalpath/');
  expect(new URL(reg.script).pathname).toBe('/thermalpath/sw.js');

  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const res = await page.request.get(new URL(href!, page.url()).toString());
  expect(res.ok()).toBe(true);
  const m = (await res.json()) as {
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };
  expect(m.name).toBe('ThermalPath');
  expect(m.short_name).toBeTruthy();
  expect(m.start_url).toBe('/thermalpath/');
  expect(m.scope).toBe('/thermalpath/');
  expect(m.display).toBe('standalone');
  const manifestUrl = new URL(href!, page.url());
  for (const size of ['192x192', '512x512']) {
    expect(m.icons.some((i) => i.sizes === size && i.type === 'image/png')).toBe(true);
  }
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of m.icons) {
    const r = await page.request.get(new URL(icon.src, manifestUrl).toString());
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()['content-type']).toContain(icon.type);
  }
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await page.request.get(new URL(apple!, page.url()).toString())).ok()).toBe(true);
});

test('app shell and the last forecast load offline', async ({ page, context }) => {
  await mockNetwork(context, [], { ok: true });
  await page.goto('./');
  await waitForController(page);
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);

  // Offline, within the cache TTL: the app shell comes from the precache, the forecast from
  // IndexedDB, and the banner says it is offline and when the forecast was fetched.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Map' })).toBeVisible();
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible({ timeout: 20_000 });
  const banner = page.getByTestId('offline-banner');
  await expect(banner).toContainText('Offline: forecast from');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });

  // Older than the TTL: still shown offline, but clearly not current.
  await ageForecastCache(page, 3);
  await page.reload();
  await expect(banner).toContainText('NOT current', { timeout: 20_000 });
  await expect(banner).toContainText('3 hours');
  await expect(page.getByTestId('forecast-status')).toContainText('saved copy');

  // Lazily loaded chunks are precached too.
  await page.getByRole('navigation').getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByTestId('plan-panel')).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toBeVisible();

  // Back online: the stale forecast is replaced by a fresh one.
  await context.setOffline(false);
  await page.getByRole('navigation').getByRole('button', { name: 'Map' }).click();
  await expect(page.getByTestId('offline-banner')).toHaveCount(0, { timeout: 20_000 });
});

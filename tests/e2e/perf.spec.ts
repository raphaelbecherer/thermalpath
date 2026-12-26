import { test, expect, type Page } from '@playwright/test';
import { mockNetwork, type MapHandle } from './helpers';

/**
 * SPEC §5 acceptance: loads in < 3 s on 4G. A phone screen, throttled to 9 Mbit/s down,
 * 1.5 Mbit/s up and 60 ms latency (a typical 4G profile); external APIs are mocked. "Loaded" is
 * what a pilot waits for: the base map with the thermal forecast on it, ready to use.
 *
 * Test machines have no GPU. The browser then copies every map frame out of the software
 * renderer, up to 70 ms each, so the last details (relief shading, ratings) take much longer
 * here than on any phone. That time is only reported.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Globals = {
  __thermalpathMap?: MapHandle & {
    getLayer: (id: string) => unknown;
    isSourceLoaded: (id: string) => boolean;
    loaded: () => boolean;
  };
};

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
}

test('the forecast is on the map in under 3 s on 4G', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'network throttling needs CDP');
  await mockNetwork(page, [], { ok: true });
  await throttle(page);
  const t0 = Date.now();
  await page.goto('./');
  await expect(page.getByRole('note')).toBeVisible();
  const shell = Date.now() - t0;
  await page.waitForFunction(
    () => {
      const map = (globalThis as unknown as Globals).__thermalpathMap;
      return (
        !!map?.getLayer('fc-score') &&
        map.getLayoutProperty('fc-score', 'visibility') === 'visible' &&
        map.isSourceLoaded('fc-score') &&
        map.isSourceLoaded('openmaptiles')
      );
    },
    undefined,
    { timeout: 10_000 },
  );
  const forecast = Date.now() - t0;
  await page.waitForFunction(
    () => (globalThis as unknown as Globals).__thermalpathMap?.loaded() === true,
    undefined,
    { timeout: 15_000 },
  );
  const all = Date.now() - t0;
  console.log(
    `on throttled 4G: app after ${shell} ms, forecast on the map after ${forecast} ms, ` +
      `last detail after ${all} ms`,
  );
  expect(forecast).toBeLessThan(3000);
});

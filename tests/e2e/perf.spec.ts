import { test, expect } from '@playwright/test';
import { mockNetwork } from './helpers';

/**
 * SPEC §5 acceptance: loads in < 3 s on 4G. Throttled to 9 Mbit/s down, 1.5 Mbit/s up, 60 ms
 * latency (a typical 4G profile). External APIs are mocked; `vite preview` serves the bundle
 * uncompressed, so this is stricter than GitHub Pages (gzip).
 */
test('app shell and map load in under 3 s on 4G', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'network throttling needs CDP');
  await mockNetwork(page, [], { ok: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  const t0 = Date.now();
  await page.goto('./');
  await expect(page.getByRole('note')).toBeVisible();
  await page.waitForFunction(
    () =>
      (
        globalThis as unknown as { __thermalpathMap?: { loaded: () => boolean } }
      ).__thermalpathMap?.loaded() === true,
    undefined,
    { timeout: 10_000 },
  );
  const ms = Date.now() - t0;
  console.log(`map ready after ${ms} ms on throttled 4G`);
  expect(ms).toBeLessThan(3000);
});

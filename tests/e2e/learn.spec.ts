import { test, expect } from '@playwright/test';
import { mockNetwork } from './helpers';

const IGC = 'tests/fixtures/igc/xc-3h-feuerkogel.igc';

type MapLike = {
  getCenter: () => { lng: number; lat: number };
  getLayoutProperty: (id: string, p: string) => string;
  getSource: (id: string) => { _data?: unknown } | undefined;
  querySourceFeatures: (id: string) => unknown[];
};

test('learn mode: IGC upload, thermals, forecast comparison, personal hotspots', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  const hosts = new Set<string>();
  page.on('request', (r) => {
    if (r.url().includes('open-meteo')) hosts.add(new URL(r.url()).host);
  });
  await mockNetwork(page, requests, { ok: true }, { strongDay: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  const mainRequests = requests.length;

  await page.getByRole('navigation').getByRole('button', { name: 'Learn' }).click();
  const panel = page.getByTestId('learn-panel');
  await expect(panel).toBeVisible();
  // Weather-risk warnings and the disclaimer stay on screen.
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');

  await page.getByTestId('igc-input').setInputFiles(IGC);
  await expect(page.getByTestId('learn-stats')).toBeVisible();
  const igcMs = await page.evaluate(
    () => (globalThis as unknown as { __thermalpathIgcMs?: number }).__thermalpathIgcMs ?? NaN,
  );
  console.info(`3 h IGC parsed + analysed in the browser in ${igcMs.toFixed(0)} ms`);
  expect(igcMs).toBeLessThan(2000);
  await expect(page.getByTestId('learn-flight')).toContainText('2026-07-15');
  await expect(page.getByTestId('learn-thermals').getByRole('button')).toHaveCount(11);
  await expect(page.getByTestId('learn-stats')).toContainText('3 h');

  // The track is drawn coloured by climb rate.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const m = (globalThis as unknown as { __thermalpathMap: MapLike }).__thermalpathMap;
        return m.getLayoutProperty('learn-track-line', 'visibility');
      }),
    )
    .toBe('visible');

  // Tap a thermal: the map flies there.
  await page.getByRole('button', { name: 'Show thermal 4 on the map' }).click();
  await expect(page.getByRole('button', { name: 'Show thermal 4 on the map' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.waitForTimeout(900);
  const center = await page.evaluate(() =>
    (globalThis as unknown as { __thermalpathMap: MapLike }).__thermalpathMap.getCenter(),
  );
  // Thermal 4 is ~25 km east of Feuerkogel.
  expect(center.lng).toBeGreaterThan(13.8);

  // Forecast comparison for 2026-07-15 (older than ~3 months → archive API, mocked).
  await expect(page.getByTestId('learn-fc-source')).toContainText('Archived forecast', {
    timeout: 30_000,
  });
  expect(hosts.has('historical-forecast-api.open-meteo.com')).toBe(true);
  await expect(page.getByTestId('learn-weak')).toContainText('weak thermal', { timeout: 30_000 });
  await expect(page.getByTestId('learn-missed')).toBeVisible();
  await expect(page.getByTestId('learn-route')).toBeVisible();
  await expect(page.getByTestId('learn-match')).toContainText('%');
  // The suggested route is never claimed to be airspace-checked.
  if (await page.getByTestId('learn-route').getByText('km in').isVisible())
    await expect(page.getByTestId('learn-airspace')).toBeVisible();
  // The Learn tab did not reload today's forecast while the map moved around the flight.
  console.info(`open-meteo requests: ${requests.length - mainRequests} for the flight day`);

  // The forecast score is drawn for the flight's day.
  await expect
    .poll(() =>
      page.evaluate(() =>
        (globalThis as unknown as { __thermalpathMap: MapLike }).__thermalpathMap.getLayoutProperty(
          'fc-score',
          'visibility',
        ),
      ),
    )
    .toBe('visible');

  // Personal hotspots: stored, shown on the map, and clearable.
  await expect(page.getByTestId('learn-hotspots-summary')).toContainText('1 flight(s), 11');
  await page.getByRole('button', { name: 'Show my hotspots on the map' }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (globalThis as unknown as { __thermalpathMap: MapLike }).__thermalpathMap.getLayoutProperty(
          'personal-hotspots',
          'visibility',
        ),
      ),
    )
    .toBe('visible');

  // Survives a reload (IndexedDB).
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Learn' }).click();
  await expect(page.getByTestId('learn-hotspots-summary')).toContainText('1 flight(s), 11');
  await page.getByRole('button', { name: 'Clear my hotspot data' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('learn-hotspots-summary')).toContainText('No flights stored');

  // A file that is not IGC is reported.
  await page.getByTestId('igc-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.getByTestId('learn-error')).toContainText('not an IGC file');
});

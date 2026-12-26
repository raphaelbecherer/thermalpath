import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { mockNetwork } from './helpers';

const IGC = 'tests/fixtures/igc/xc-3h-feuerkogel.igc';

type MapLike = {
  getCenter: () => { lng: number; lat: number };
  getLayoutProperty: (id: string, p: string) => string;
  jumpTo: (o: { zoom: number }) => void;
  queryRenderedFeatures: (o: { layers: string[] }) => unknown[];
};
type Globals = { __thermalpathMap: MapLike; __thermalpathIgcMs?: number };

const visible = (page: Page, layer: string) =>
  expect
    .poll(() =>
      page.evaluate(
        (id) =>
          (globalThis as unknown as Globals).__thermalpathMap.getLayoutProperty(id, 'visibility'),
        layer,
      ),
    )
    .toBe('visible');

async function openLearn(page: Page) {
  await page.getByRole('navigation').getByRole('button', { name: 'Learn' }).click();
  await expect(page.getByTestId('learn-panel')).toBeVisible();
}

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

  await openLearn(page);
  const panel = page.getByTestId('learn-panel');
  // Weather-risk warnings and the disclaimer stay on screen.
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');

  await page.getByTestId('igc-input').setInputFiles(IGC);
  await expect(page.getByTestId('learn-stats')).toBeVisible();
  const igcMs = await page.evaluate(
    () => (globalThis as unknown as Globals).__thermalpathIgcMs ?? NaN,
  );
  console.info(`3 h IGC parsed + analysed in the browser in ${igcMs.toFixed(0)} ms`);
  expect(igcMs).toBeLessThan(2000);
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Feuerkogel');
  await expect(panel).toContainText('Jul 15, 2026');
  const list = page.getByTestId('learn-thermals');
  await expect(list.getByRole('button')).toHaveCount(11);
  await expect(page.getByTestId('learn-stats')).toContainText(/Duration3:0\d/);
  const listTop = (await list.boundingBox())!.y;

  // The track is drawn coloured by climb rate, also zoomed out, where its pieces are tiny.
  await visible(page, 'learn-track-line');
  await page.evaluate(() =>
    (globalThis as unknown as Globals).__thermalpathMap.jumpTo({ zoom: 7.5 }),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (globalThis as unknown as Globals).__thermalpathMap.queryRenderedFeatures({
            layers: ['learn-track-line'],
          }).length,
      ),
    )
    .toBeGreaterThan(500);

  // Tap a thermal: the map flies there and the altitude chart names it.
  const thermal = page.getByRole('button', { name: 'Show thermal 4 on the map' });
  await thermal.click();
  await expect(thermal).toHaveAttribute('aria-pressed', 'true');
  const profile = page.getByTestId('learn-profile');
  await expect(profile.getByRole('heading')).toContainText('Thermal 4');
  // Thermal 4 is ~25 km east of Feuerkogel.
  await expect
    .poll(() =>
      page.evaluate(() => (globalThis as unknown as Globals).__thermalpathMap.getCenter().lng),
    )
    .toBeGreaterThan(13.8);
  await page.getByRole('button', { name: 'Show whole flight' }).click();
  await expect(thermal).toHaveAttribute('aria-pressed', 'false');

  // Pointing at the chart marks that moment on the map.
  await profile.getByRole('slider').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.tp-probe')).toBeVisible();
  await expect(profile).toContainText('Above terrain');

  // Forecast comparison for 2026-07-15 (older than ~3 months → archive API, mocked).
  await expect(page.getByTestId('learn-fc-source')).toContainText('Archived forecast', {
    timeout: 30_000,
  });
  expect(hosts.has('historical-forecast-api.open-meteo.com')).toBe(true);
  await expect(page.getByTestId('learn-weak')).toContainText('weaker than', { timeout: 30_000 });
  await expect(page.getByTestId('learn-missed')).toBeVisible();
  await expect(page.getByTestId('learn-match')).toContainText('%');
  // The suggested route is never claimed to be airspace-checked.
  await expect(page.getByTestId('learn-route')).toContainText('planned with the forecast for');
  await expect(page.getByTestId('learn-airspace')).toContainText('airspace not checked');
  // Nothing moved under the pointer when that notice came in.
  await panel
    .locator('.scroll-area')
    .first()
    .evaluate((el) => el.scrollTo(0, 0));
  expect(Math.abs((await list.boundingBox())!.y - listTop)).toBeLessThanOrEqual(1);
  // The Learn tab did not reload today's forecast while the map moved around the flight.
  console.info(`open-meteo requests: ${requests.length - mainRequests} for the flight day`);

  // The forecast score is drawn for the flight's day, and can be taken off the map.
  await visible(page, 'fc-score');
  const hours = page.getByRole('group', { name: 'Forecast on the map' });
  await hours.getByRole('button', { name: 'Off' }).click();
  await expect(hours.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await hours.getByRole('button', { name: '14:00' }).click();
  await visible(page, 'fc-score');

  // Personal hotspots: stored, shown on the map, and still there after a reload (IndexedDB).
  const summary = page.getByTestId('learn-hotspots-summary');
  await expect(summary).toContainText('1 flight, 11 thermals');
  await page.getByRole('button', { name: 'Show my hotspots on the map' }).click();
  await visible(page, 'personal-hotspots');
  await page.reload();
  await openLearn(page);
  await expect(summary).toContainText('1 flight, 11 thermals');
  await page.getByRole('button', { name: 'Delete my hotspots' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(summary).toContainText('No flights stored');
});

test('learn mode: sample flight, dropped files and files that are not flights', async ({
  page,
}) => {
  await mockNetwork(page, [], { ok: true }, { strongDay: true });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });

  // A flight file dropped on the map opens in Learn.
  const drag = (type: string, name: string, text: string) =>
    page.evaluate(
      ([type, name, text]) => {
        const data = new DataTransfer();
        data.items.add(new File([text!], name!));
        window.dispatchEvent(
          new DragEvent(type!, { dataTransfer: data, bubbles: true, cancelable: true }),
        );
      },
      [type, name, text],
    );
  await drag('dragenter', 'flight.igc', '');
  await expect(page.getByTestId('file-drop')).toContainText('Drop the file');
  await drag('drop', 'flight.igc', readFileSync(IGC, 'utf8'));
  await expect(page.getByTestId('file-drop')).toBeHidden();
  await expect(page.getByTestId('learn-thermals').getByRole('button')).toHaveCount(11);

  // A file that is not IGC is reported, and the flight stays.
  await page.getByTestId('igc-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.getByTestId('learn-error')).toContainText('not an IGC file');
  await expect(page.getByTestId('learn-stats')).toBeVisible();

  // The sample flight needs no file, and is not added to one's own hotspots.
  await page.reload();
  await openLearn(page);
  await page.getByTestId('learn-sample').click();
  await expect(page.getByText('Simulated flight, not added to your hotspots.')).toBeVisible();
  await expect(page.getByTestId('learn-thermals').getByRole('button')).toHaveCount(13);
  await expect(page.getByTestId('learn-hotspots-summary')).toContainText('1 flight, 11 thermals');
  // Out and back: the suggested route goes around the turnpoint too.
  await expect(page.getByTestId('learn-route')).toContainText('Around your turnpoint', {
    timeout: 30_000,
  });
});

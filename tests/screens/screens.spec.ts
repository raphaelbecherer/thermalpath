import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { mockNetwork, type MapHandle } from '../e2e/helpers';
import { SCENARIO_DATE, type Scenario } from '../preview/weather';

/**
 * Renders every screen on a phone (390 × 844) and a desktop (1440 × 900) for visual QA.
 * SCREEN_DIR (default docs/screenshots/qa) is where they go; the README picks a few
 * (README_SHOTS=1 writes those to docs/screenshots/).
 */
const OUT = process.env.SCREEN_DIR ?? 'docs/screenshots/qa';
const README = process.env.README_SHOTS === '1';
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  small: { width: 360, height: 740 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
} as const;
type Vp = keyof typeof VIEWPORTS;
const LANGS = (process.env.SCREEN_LANGS ?? 'en').split(',');
const VPS = (process.env.SCREEN_VIEWPORTS ?? 'phone,desktop').split(',') as Vp[];

async function open(
  page: Page,
  opts: { welcome?: boolean; terrain?: boolean; scenario?: Scenario } = {},
) {
  const scenario = opts.scenario ?? 'summer';
  const offset = scenario === 'winter' ? '+01:00' : '+02:00';
  await page.clock.install({ time: new Date(`${SCENARIO_DATE[scenario]}T10:00:00${offset}`) });
  await mockNetwork(
    page,
    [],
    { ok: opts.terrain ?? true },
    { preview: scenario, welcome: opts.welcome },
  );
  await page.goto('./');
  if (!opts.welcome)
    await expect(page.getByTestId('forecast-status')).toContainText(/ICON-D2|Modell/, {
      timeout: 30_000,
    });
}

async function settle(page: Page, ms = 1500) {
  // Wait until MapLibre has loaded and drawn every visible tile.
  await page
    .evaluate(
      () =>
        new Promise<void>((resolve) => {
          type M = {
            loaded: () => boolean;
            areTilesLoaded: () => boolean;
            once: (e: string, f: () => void) => void;
            triggerRepaint: () => void;
          };
          const m = (globalThis as unknown as { __thermalpathMap?: M }).__thermalpathMap;
          if (!m) return resolve();
          const done = () => (m.loaded() && m.areTilesLoaded() ? resolve() : m.once('idle', done));
          setTimeout(resolve, 15_000);
          m.once('idle', done);
          m.triggerRepaint();
        }),
    )
    .catch(() => undefined);
  await page.waitForTimeout(ms);
}

async function shot(page: Page, name: string, readmeName?: string) {
  // No focus ring from the last scripted interaction.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.screenshot({ path: `${OUT}/${name}.png` });
  // README images: JPEG keeps the 2× renders small in the repository.
  if (README && readmeName)
    await page.screenshot({
      path: `docs/screenshots/${readmeName}.jpg`,
      type: 'jpeg',
      quality: 82,
    });
}

async function tapMap(page: Page, lon: number, lat: number) {
  const pt = await page.evaluate(
    (ll) => (globalThis as unknown as { __thermalpathMap: MapHandle }).__thermalpathMap.project(ll),
    [lon, lat] as [number, number],
  );
  const box = (await page.getByTestId('map').boundingBox())!;
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
}

const nav = (page: Page, i: number) => page.getByRole('navigation').getByRole('button').nth(i);

for (const lang of LANGS) {
  for (const vp of VPS) {
    test.describe(`${lang} ${vp}`, () => {
      test.use({
        viewport: VIEWPORTS[vp],
        deviceScaleFactor: README ? 2 : 1,
        locale: lang === 'de' ? 'de-DE' : 'en-GB',
        timezoneId: 'Europe/Vienna',
        hasTouch: vp !== 'desktop',
      });
      const n = (s: string) => `${lang}-${vp}-${s}`;

      test('welcome', async ({ page }) => {
        await open(page, { welcome: true });
        await expect(page.getByTestId('welcome')).toBeVisible();
        await page.waitForTimeout(800);
        await shot(page, n('01-welcome'));
      });

      test('map, layers, info card, light theme, about', async ({ page }) => {
        await open(page);
        await page.getByRole('slider').fill('14');
        await settle(page, 2500);
        await shot(
          page,
          n('02-map'),
          lang === 'en' && vp === 'desktop' ? 'map-desktop' : undefined,
        );

        await page.getByRole('toolbar').getByRole('button').first().click();
        await page.waitForTimeout(500);
        await shot(page, n('03-layers'));
        await page.keyboard.press('Escape');

        await tapMap(page, 13.62, vp === 'phone' || vp === 'small' ? 47.98 : 47.8);
        await expect(page.getByTestId('info-card')).toBeVisible();
        await page.waitForTimeout(500);
        await shot(page, n('04-info'));
        await page.getByTestId('info-card').getByRole('button').first().click();

        await page.getByRole('toolbar').getByRole('button').nth(2).click();
        await settle(page, 800);
        await shot(page, n('05-map-light'));
        await page.getByRole('toolbar').getByRole('button').nth(2).click();

        await page.getByRole('toolbar').getByRole('button').nth(3).click();
        await page.waitForTimeout(600);
        await shot(page, n('06-about'));
      });

      test('sites and best window', async ({ page }) => {
        await open(page);
        await page.getByRole('button', { name: /Launch sites|Startplätze/ }).click();
        await expect(page.getByTestId('site-list').getByRole('button').first()).toBeVisible();
        await expect(page.getByTestId('sites-panel')).toContainText(/\d\d:00/, {
          timeout: 20_000,
        });
        await page.waitForTimeout(500);
        await shot(page, n('07-sites'));
        await page.getByTestId('site-list').getByRole('button').first().click();
        await expect(page.getByTestId('site-detail')).toBeVisible();
        await page.waitForTimeout(600);
        await shot(
          page,
          n('08-site-detail'),
          lang === 'en' && vp === 'phone' ? 'sites-phone' : undefined,
        );
      });

      test('plan', async ({ page }) => {
        test.setTimeout(120_000);
        await open(page);
        await nav(page, 1).click();
        await page.waitForTimeout(500);
        await shot(page, n('09-plan-empty'));
        await page.locator('#plan-site').selectOption('gruenberg');
        // On phones the sheet covers the goal: fold it, tap, unfold.
        const fold = page.getByTestId('plan-panel').locator('header button[aria-expanded]');
        if (vp === 'phone' || vp === 'small') await fold.click();
        await tapMap(page, 13.97, 47.86);
        if (vp === 'phone' || vp === 'small') await fold.click();
        await page.getByLabel(/^(Time|Uhrzeit)$/).selectOption('14');
        await page
          .getByTestId('plan-panel')
          .getByRole('button', { name: /route|Route/ })
          .last()
          .click();
        await expect(page.getByTestId('plan-routes')).toBeVisible({ timeout: 30_000 });
        // Frame the task next to the panel and show the route cards.
        await page.evaluate(
          (wide) => {
            const m = (
              globalThis as unknown as {
                __thermalpathMap: {
                  fitBounds: (b: [[number, number], [number, number]], o: object) => void;
                };
              }
            ).__thermalpathMap;
            m.fitBounds(
              [
                [13.78, 47.8],
                [14.03, 47.93],
              ],
              {
                padding: wide
                  ? { top: 80, bottom: 80, left: 520, right: 120 }
                  : { top: 40, bottom: 480, left: 40, right: 40 },
                duration: 0,
              },
            );
          },
          vp !== 'phone' && vp !== 'small',
        );
        await page.getByTestId('plan-routes').scrollIntoViewIfNeeded();
        await settle(page, 1500);
        await shot(
          page,
          n('10-plan-route'),
          lang === 'en' && vp === 'desktop' ? 'plan-desktop' : undefined,
        );
        await page.getByTestId('plan-waypoints').scrollIntoViewIfNeeded();
        await shot(page, n('11-plan-table'));
      });

      test('learn', async ({ page }) => {
        test.setTimeout(120_000);
        await open(page);
        await nav(page, 2).click();
        await page.waitForTimeout(800);
        await shot(page, n('12-learn-empty'));
        await page
          .getByTestId('igc-input')
          .setInputFiles('tests/fixtures/igc/xc-3h-feuerkogel.igc');
        await expect(page.getByTestId('learn-stats')).toBeVisible();
        await expect(page.getByTestId('learn-match')).toBeVisible({ timeout: 30_000 });
        await settle(page, 1500);
        await shot(page, n('13-learn-flight'));
      });

      test('fly', async ({ page }) => {
        await open(page);
        await nav(page, 3).click();
        await expect(page.getByTestId('fly-disclaimer')).toBeVisible();
        await page.waitForTimeout(600);
        await shot(page, n('14-fly-disclaimer'));
        await page.getByTestId('fly-disclaimer').getByRole('button').click();
        await expect(page.getByTestId('fly-start')).toBeVisible();
        await shot(page, n('15-fly-start'));
        await page.getByTestId('fly-start').getByRole('button', { name: /Demo/ }).click();
        await expect(page.getByTestId('fly-hud')).toBeVisible();
        await expect(page.getByTestId('fly-distance')).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(1500);
        await shot(
          page,
          n('16-fly-hud'),
          lang === 'en' && vp === 'phone' ? 'fly-phone' : undefined,
        );
      });
    });
  }
}

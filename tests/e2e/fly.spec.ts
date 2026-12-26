import { test, expect, type Page } from '@playwright/test';
import { mockNetwork } from './helpers';

type FlyHandle = {
  getState: () => {
    decision: { mode: string; target: { kind: string } | null; reason: string | null } | null;
    fixes: unknown[];
    lastCue: string | null;
  };
};

const flyState = (page: Page) =>
  page.evaluate(() => {
    const s = (
      globalThis as unknown as { __thermalpathFly: FlyHandle }
    ).__thermalpathFly.getState();
    return {
      mode: s.decision?.mode ?? null,
      kind: s.decision?.target?.kind ?? null,
      reason: s.decision?.reason ?? null,
      fixes: s.fixes.length,
      cue: s.lastCue,
    };
  });

async function openFly(page: Page) {
  // Fly mode uses today's forecast at the current hour: fly at 13:00 (the clock keeps ticking).
  const noon = new Date();
  noon.setHours(13, 0, 0, 0);
  await page.clock.install({ time: noon });
  await page.goto('./');
  await expect(page.getByTestId('forecast-status')).toContainText('ICON-D2', { timeout: 20_000 });
  await page.getByRole('navigation').getByRole('button', { name: 'Fly' }).click();
}

/**
 * Replaces navigator.geolocation with a scripted GPS: a straight glide east from near
 * Feuerkogel with altitude (Playwright's own geolocation mock has no altitude), or a
 * permission error.
 */
async function fakeGps(page: Page, mode: 'glide' | 'denied') {
  await page.addInitScript((m) => {
    const watchers = new Map<number, number>();
    let next = 1;
    // Captured on the first fix: the page clock is replaced after this script is added.
    let t0 = 0;
    const fix = () => {
      t0 ||= Date.now();
      const s = (Date.now() - t0) / 1000;
      return {
        timestamp: Date.now(),
        coords: {
          latitude: 47.818,
          longitude: 13.73 + (s * 10) / (111_320 * Math.cos((47.818 * Math.PI) / 180)),
          altitude: 1800 - s * 1.2,
          accuracy: 5,
          altitudeAccuracy: 8,
          heading: null,
          speed: null,
        },
      };
    };
    const geo = {
      watchPosition(ok: (p: unknown) => void, err?: (e: unknown) => void) {
        const id = next++;
        if (m === 'denied') {
          setTimeout(() => err?.({ code: 1, message: 'denied' }), 50);
          return id;
        }
        ok(fix());
        watchers.set(
          id,
          window.setInterval(() => ok(fix()), 500),
        );
        return id;
      },
      clearWatch(id: number) {
        clearInterval(watchers.get(id));
        watchers.delete(id);
      },
      getCurrentPosition(ok: (p: unknown) => void, err?: (e: unknown) => void) {
        if (m === 'denied') err?.({ code: 1, message: 'denied' });
        else ok(fix());
      },
    };
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  }, mode);
}

test('fly mode demo: disclaimer once per session, replayed flight, guidance HUD', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await mockNetwork(page, [], { ok: false }, { strongDay: true });
  await openFly(page);

  // Big disclaimer first; the app-wide one stays visible.
  const dlg = page.getByTestId('fly-disclaimer');
  await expect(dlg).toContainText('NOT a certified flight instrument');
  await expect(dlg).toContainText('does not replace a variometer, an airspace device');
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');
  await page.getByRole('button', { name: /I understand/ }).click();

  await page.getByRole('button', { name: /Demo/ }).click();
  const hud = page.getByTestId('fly-hud');
  await expect(page.getByTestId('fly-demo-banner')).toContainText('DEMO');
  await expect(page.getByTestId('fly-altitude')).toContainText(/1\d{3}/);
  await expect(page.getByTestId('fly-vario')).toContainText('GPS vario, delayed');
  await expect(page.getByTestId('fly-live')).toHaveText('Live pilot data not configured');
  // Without an OpenAIP key the HUD says so (never hidden); with one, airspace was loaded.
  await expect(hud).toBeVisible();

  // The area around the replayed position loads, then a target is chosen.
  await expect.poll(async () => (await flyState(page)).mode, { timeout: 30_000 }).not.toBeNull();
  const st = await flyState(page);
  console.info(`fly demo decision: ${JSON.stringify(st)}`);
  expect(st.mode).toBe('best');
  expect(st.kind).toMatch(/thermal|live/);
  await expect(page.getByTestId('fly-arrow')).toHaveAttribute('data-rotation', /^-?\d+$/);
  await expect(page.getByTestId('fly-distance')).toContainText(/\d+(\.\d)? (m|km)/);
  await expect(page.getByTestId('fly-bearing')).toContainText(/\d+° (N|NE|E|SE|S|SW|W|NW)$/);
  await expect(page.getByTestId('fly-climb')).toContainText(/\+\d\.\d/);
  await expect(page.getByTestId('fly-margin')).toHaveAttribute('data-margin', /green|amber|red/);
  await expect(page.getByTestId('fly-mode')).toHaveText('Best reachable thermal, no plan');
  // The spoken cue is also shown as text.
  await expect(page.getByTestId('fly-cue')).toContainText(
    /Next thermal [\d.]+ (kilo)?metres, bearing \d+, expected [\d.]+ metres\./,
  );

  // Faster replay: the vario shows a value from GPS altitude deltas.
  await page.getByRole('button', { name: /Replay ×1/ }).click();
  await expect(page.getByTestId('fly-vario')).toContainText(/[+−]\d\.\d/, { timeout: 10_000 });

  // Battery saver: no radar, no animations.
  await expect(page.getByTestId('fly-radar')).toBeVisible();
  await page.getByTestId('fly-battery').click();
  await expect(page.getByTestId('fly-radar')).toHaveCount(0);
  await expect(hud).toHaveAttribute('data-battery', 'on');
  await page.getByTestId('fly-battery').click();

  // Mute toggle.
  await page.getByTestId('fly-sound').click();
  await expect(page.getByTestId('fly-sound')).toHaveText('Muted');
  await page.getByTestId('fly-sound').click();

  // Leaving and coming back in the same session: no disclaimer again.
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Map' }).click();
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Fly' }).click();
  await expect(page.getByRole('button', { name: 'Start with GPS' })).toBeVisible();
  await expect(page.getByTestId('fly-disclaimer')).toHaveCount(0);
});

test('fly mode with mocked GPS: altitude, vario, plan re-routing', async ({ page }) => {
  test.setTimeout(90_000);
  await fakeGps(page, 'glide');
  await mockNetwork(page, [], { ok: false }, { strongDay: true });
  await openFly(page);
  await page.getByRole('button', { name: /I understand/ }).click();
  await page.getByRole('button', { name: 'Start with GPS' }).click();
  await expect(page.getByTestId('fly-demo-banner')).toHaveCount(0);
  await expect(page.getByTestId('fly-altitude')).toContainText(/17\d\d|18\d\d/);
  // 1.2 m/s sink from the scripted GPS.
  await expect(page.getByTestId('fly-vario')).toContainText(/−1\.\d/, { timeout: 15_000 });
  await expect(page.getByTestId('fly-info')).toContainText('Relative to your GPS course');
  await expect.poll(async () => (await flyState(page)).mode, { timeout: 30_000 }).toBe('best');

  // Follow a task: a goal 6 km east, set in the Plan store (as from the Plan tab).
  await page.evaluate(() => {
    const plan = (
      globalThis as unknown as {
        __thermalpathPlan: {
          getState: () => { setLaunch: (p: object) => void; tap: (p: object) => void };
        };
      }
    ).__thermalpathPlan.getState();
    plan.setLaunch({ lat: 47.818, lon: 13.73, name: 'Start' });
    plan.tap({ lat: 47.818, lon: 13.81, name: 'Goal' });
  });
  await page.getByTestId('fly-hud').getByLabel('Plan').selectOption('current');
  await expect.poll(async () => (await flyState(page)).mode, { timeout: 15_000 }).not.toBe(null);
  const st = await flyState(page);
  console.info(`fly gps decision with plan: ${JSON.stringify(st)}`);
  // From 1800 m the goal 6 km east is a straight final glide on the re-planned route.
  expect(st.mode).toBe('route');
  expect(st.kind).toBe('goal');
  await expect(page.getByTestId('fly-mode')).toContainText('Following plan: Start');
  await expect(page.getByTestId('fly-target')).toContainText('Goal: Goal');
  await expect(page.getByTestId('fly-cue')).toContainText(
    /^Goal [\d.]+ kilometres, bearing \d+\.$/,
    {
      timeout: 20_000,
    },
  );
});

test('fly mode GPS: permission denied, and Playwright geolocation without altitude', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  // 1. Denied: a clear message in place of the arrow, with the demo right there.
  const denied = await browser.newContext();
  const p1 = await denied.newPage();
  await fakeGps(p1, 'denied');
  await mockNetwork(p1, [], { ok: false });
  await openFly(p1);
  await p1.getByRole('button', { name: /I understand/ }).click();
  await p1.getByRole('button', { name: 'Start with GPS' }).click();
  await expect(p1.getByTestId('fly-no-target')).toContainText('Location permission denied');
  await p1.getByRole('button', { name: /Demo/ }).click();
  await expect(p1.getByTestId('fly-demo-banner')).toContainText('DEMO');
  await p1.getByRole('button', { name: 'Stop' }).click();
  await expect(p1.getByRole('button', { name: 'Start with GPS' })).toBeVisible();
  await denied.close();

  // 2. Real geolocation API with a mocked position (no altitude from Playwright).
  const ctx = await browser.newContext({
    geolocation: { latitude: 47.818, longitude: 13.73, accuracy: 10 },
    permissions: ['geolocation'],
  });
  const p2 = await ctx.newPage();
  await mockNetwork(p2, [], { ok: false }, { strongDay: true });
  await openFly(p2);
  // A new session: the disclaimer is shown again.
  await expect(p2.getByTestId('fly-disclaimer')).toBeVisible();
  await p2.getByRole('button', { name: /I understand/ }).click();
  await p2.getByRole('button', { name: 'Start with GPS' }).click();
  await expect(p2.getByTestId('fly-no-target')).toHaveText('Waiting for GPS altitude…', {
    timeout: 30_000,
  });
  await expect(p2.getByTestId('fly-altitude')).toContainText('–');
  await ctx.close();
});

test('fly mode on a phone: the instrument has the screen, nothing important needs scrolling', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await fakeGps(page, 'glide');
  await mockNetwork(page, [], { ok: false }, { strongDay: true });
  await page.setViewportSize({ width: 360, height: 640 });
  await openFly(page);
  const tabs = page.getByRole('navigation');
  await expect(tabs).toBeVisible();
  await page.getByRole('button', { name: /I understand/ }).click();
  await page.getByRole('button', { name: 'Start with GPS' }).click();
  await expect(page.getByTestId('fly-arrow')).toBeVisible({ timeout: 30_000 });
  // The tab bar gives way; the persistent disclaimer does not.
  await expect(tabs).toBeHidden();
  await expect(page.getByRole('note')).toContainText('estimates, not guarantees');

  // On the small phone and held sideways: all figures are above the keys, without scrolling.
  for (const size of [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    const keys = (await page.getByRole('toolbar', { name: 'Fly mode controls' }).boundingBox())!;
    expect(Math.round(keys.y + keys.height)).toBeLessThanOrEqual(size.height);
    for (const id of ['fly-arrow', 'fly-distance', 'fly-climb', 'fly-margin']) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.y, `${id} at ${size.width}×${size.height}`).toBeGreaterThan(0);
      expect(box.y + box.height, `${id} at ${size.width}×${size.height}`).toBeLessThan(keys.y + 1);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    }
    for (const id of ['fly-altitude', 'fly-vario']) {
      const value = page.getByTestId(id).locator('.hud-value');
      const box = (await value.boundingBox())!;
      expect(box.y + box.height, `${id} at ${size.width}×${size.height}`).toBeLessThan(keys.y + 1);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    }
  }

  // The map is one key away, and the flight goes on.
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(tabs).toBeVisible();
  await tabs.getByRole('button', { name: 'Fly' }).click();
  await expect(page.getByTestId('fly-arrow')).toBeVisible();
});

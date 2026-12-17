import { defineConfig } from '@playwright/test';

const port = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: `http://localhost:${port}/thermalpath/`,
    // page.route() does not see requests a service worker makes, so the network mocks need it
    // off; tests/e2e/pwa.spec.ts turns it on and mocks at the context level instead.
    serviceWorkers: 'block',
    // Optional override for environments with a preinstalled Chromium.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: 'e2e', testIgnore: /perf\.spec\.ts/ },
    // The load-time budget is measured alone, after the rest, so other browsers do not share
    // the CPU with it.
    { name: 'perf', testMatch: /perf\.spec\.ts/, dependencies: ['e2e'] },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/thermalpath/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

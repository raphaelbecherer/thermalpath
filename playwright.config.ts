import { defineConfig } from '@playwright/test';

const port = 4173;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: `http://localhost:${port}/thermalpath/`,
    // Optional override for environments with a preinstalled Chromium.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/thermalpath/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

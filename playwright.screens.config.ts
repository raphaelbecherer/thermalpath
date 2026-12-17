import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Screenshot harness for visual QA and the README (`npm run screenshots`). Uses the same mocked
 * forecast fixtures as the E2E tests but the real OpenFreeMap base map.
 */
export default defineConfig({
  ...base,
  testDir: './tests/screens',
  timeout: 120_000,
  workers: 2,
  reporter: 'list',
});

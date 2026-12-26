/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaManifest, runtimeCaching } from './src/pwa/workbox.ts';

// GitHub Pages serves the app from /thermalpath/. Override with VITE_BASE for other hosts.
const base = process.env.VITE_BASE ?? '/thermalpath/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // The app asks before activating a new version ("new version available, reload").
      registerType: 'prompt',
      // Registered from src/pwa/usePwa.ts (virtual:pwa-register).
      injectRegister: null,
      manifest: pwaManifest(base),
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      workbox: {
        // The app shell only: code, styles, icons, sites and the font (UI and map labels). Brand
        // illustrations are cached at runtime on first use (workbox.ts), and the sample flight
        // only makes sense with its forecast, so online.
        globPatterns: [
          '**/*.{js,mjs,css,html,svg,png,ico,json,webmanifest}',
          'assets/inter-thermalpath-*.woff2',
        ],
        globIgnores: ['brand/**', 'assets/sample-flight-*.js'],
        // MapLibre's chunk is ~1.1 MB; keep some head room.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: runtimeCaching(),
      },
      devOptions: { enabled: false },
    }),
  ],
  // MapLibre (~1.1 MB minified) lives in its own lazily loaded chunk; the app shell stays small.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
  },
});

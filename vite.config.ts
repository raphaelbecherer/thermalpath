/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages serves the app from /thermalpath/. Override with VITE_BASE for other hosts.
const base = process.env.VITE_BASE ?? '/thermalpath/';

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  // MapLibre (~1.1 MB minified) lives in its own lazily loaded chunk; the app shell stays small.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
  },
});

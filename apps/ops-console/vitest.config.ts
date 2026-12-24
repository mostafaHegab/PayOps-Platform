import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: tests need neither the two HTML pages nor the API proxy.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom', // a simulated browser page (no layout, no real network)
    include: ['src/**/__tests__/**/*.spec.{ts,tsx}', 'landing/__tests__/**/*.spec.js'],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});

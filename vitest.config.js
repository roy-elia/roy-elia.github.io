import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import mediaVersions from './scripts/media-versions.mjs';

export default defineConfig({
  // Plain addresses, so tests can find each one's file; app/media-url.test.js checks the versions
  plugins: [mediaVersions({ plain: true })],
  // Component tests render JSX without importing React, as the app does
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '~': fileURLToPath(new URL('./app', import.meta.url)) } },
  test: { exclude: ['e2e/**', 'node_modules/**', 'build/**'] },
});

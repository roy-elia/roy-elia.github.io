import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.PORT || '4173';
const PORT2 = process.env.PORT2 || '4174';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  // The 3D scenes render on a software GPU here; on a busy machine a page load or a move
  // can take many seconds. Tests that check speed set their own short timeouts.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE_URL,
    // Keep the live 3D scenes on this software GPU; a visitor without a GPU gets the
    // recordings instead (app/utils/render-tier.js). Tests of the recordings clear it.
    storageState: {
      cookies: [],
      origins: [BASE_URL, `http://localhost:${PORT2}`].map(origin => ({
        origin: new URL(origin).origin,
        localStorage: [{ name: '3d', value: 'live' }],
      })),
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // With BASE_URL set (post-deploy checks) the tests hit that site and start no server
  webServer: process.env.BASE_URL
    ? []
    : [
        {
          // No `-s`: each page is its own prerendered file, and `-s` would answer every
          // path with the home page's HTML (GitHub Pages serves the real file)
          command: `npm run build && npx serve build/client -l ${PORT}`,
          port: Number(PORT),
          reuseExistingServer: false,
          timeout: 300_000,
        },
        {
          // No SPA rewrite: unknown paths fall back to 404.html, as on GitHub Pages
          command: `npx serve build/client -l ${PORT2}`,
          port: Number(PORT2),
          reuseExistingServer: false,
          timeout: 300_000,
        },
      ],
});

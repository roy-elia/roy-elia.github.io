import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.PORT || '4173';
const PORT2 = process.env.PORT2 || '4174';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: process.env.BASE_URL || `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // With BASE_URL set (post-deploy checks) the tests hit that site and start no server
  webServer: process.env.BASE_URL
    ? []
    : [
        {
          command: `npm run build && npx serve build/client -l ${PORT} -s`,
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

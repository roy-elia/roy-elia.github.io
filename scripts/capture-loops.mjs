// Records a scripted interaction of each local demo into media-src/<id>.webm.
// Builds the site and serves build/client on port 4995 (SKIP_BUILD=1 reuses build/client).
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const srcDir = fileURLToPath(new URL('../media-src/', import.meta.url));
const port = process.env.CAPTURE_PORT || '4995';
const origin = `http://localhost:${port}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const laptop = { viewport: { width: 1280, height: 800 }, size: { width: 1280, height: 800 } };
const phone = {
  viewport: { width: 390, height: 844 },
  size: { width: 390, height: 844 }, // recordVideo captures CSS pixels; the encoder upscales 2x
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

// Each script runs ~12 s after the page settles; the encoder keeps 10 s of it.
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const scripts = {
  pipeline: [
    phone,
    async page => {
      await pause(1500);
      await page.getByRole('button', { name: 'Approve' }).click();
      await pause(5000);
      await page.getByRole('button', { name: 'Reset' }).click();
      await pause(1200);
      await page.getByRole('button', { name: 'Reject' }).click();
      await pause(4300);
    },
  ],
  mais: [
    laptop,
    async page => {
      await page.route('**/maisproject.onrender.com/predict', route =>
        setTimeout(() => route.fulfill({ status: 503, body: '{}' }), 1500)
      );
      await pause(2000);
      await page.getByRole('button', { name: 'Guess the year' }).click();
      await pause(10500);
    },
  ],
  iris: [
    laptop,
    async page => {
      await pause(1500);
      await page.getByRole('button', { name: 'beach.heic' }).click();
      await pause(2500);
      await page.getByRole('button', { name: /Convert/ }).click();
      await pause(8500);
    },
  ],
  'roy-flow': [
    laptop,
    async page => {
      await pause(1500);
      await page.getByRole('button', { name: /flow bar/i }).click();
      await pause(11000);
    },
  ],
  clipper: [
    laptop,
    async page => {
      await pause(1500);
      const input = page.getByPlaceholder('Type and press Enter to copy');
      await input.click();
      await input.pressSequentially('hello world', { delay: 90 });
      await input.press('Enter');
      await pause(1500);
      const search = page.getByRole('searchbox');
      await search.click();
      await search.pressSequentially('rebase', { delay: 120 });
      await pause(1800);
      await search.fill('');
      await pause(800);
      await page.getByRole('button', { name: 'Pin hello world' }).click();
      await pause(1500);
      await page.getByRole('tab', { name: 'MCP' }).click();
      await pause(2500);
    },
  ],
  sweep: [
    laptop,
    async page => {
      await pause(800);
      await page.getByRole('button', { name: 'Scan', exact: true }).click();
      await pause(2600);
      await page.getByRole('button', { name: 'Review in Cleanup' }).click();
      await pause(1000);
      await page.getByRole('button', { name: 'Review System Junk' }).click();
      await pause(600);
      await page.getByRole('checkbox', { name: /App caches/ }).check();
      await pause(700);
      await page.getByRole('button', { name: 'Clean', exact: true }).click();
      await pause(1800);
      await page.getByRole('button', { name: 'Disk Map' }).click();
      await pause(2500);
    },
  ],
};

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {}
    await pause(500);
  }
  throw new Error(`Server did not start on ${origin}`);
}

if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
mkdirSync(srcDir, { recursive: true });
const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], { cwd: root, stdio: 'ignore' });

try {
  await waitForServer();
  const browser = await chromium.launch();
  const offsets = (() => { try { return JSON.parse(readFileSync(`${srcDir}loop-offsets.json`, 'utf8')); } catch { return {}; } })();
  for (const [id, [cfg, run]] of Object.entries(scripts)) {
    if (only && !only.includes(id)) continue;
    const { size, ...rest } = cfg;
    const context = await browser.newContext({
      ...rest,
      colorScheme: 'dark',
      recordVideo: { dir: srcDir, size },
    });
    const page = await context.newPage();
    const t0 = Date.now();
    await page.goto(`${origin}/demo/${id}`, { waitUntil: 'networkidle' });
    // The standalone page's home link is not part of the demo
    await page.addStyleTag({ content: '[data-demo-home] { display: none !important; }' });
    offsets[id] = Number(((Date.now() - t0) / 1000).toFixed(2));
    await run(page);
    const video = page.video();
    await context.close();
    renameSync(await video.path(), `${srcDir}${id}.webm`);
    console.log(`recorded ${id}`);
  }
  writeFileSync(`${srcDir}loop-offsets.json`, JSON.stringify(offsets, null, 2) + '\n');
  await browser.close();
} finally {
  server.kill();
}

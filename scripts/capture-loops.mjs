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

// Each script runs ~12 s after the page settles; the encoder keeps 10 s of it.
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const scripts = {
  // The real Chronolex site, not a demo page: scroll to its demo, type the sample, predict.
  // Recorded at 1920 x 1200 (the home loop's size), the page zoomed 1.5x so it lays out
  // as at 1280 px. A 1.5 deviceScaleFactor does not work: the recorder drew the 1280 x 800
  // page into the top-left corner of the frame and filled the rest with grey.
  mais: [
    {
      viewport: { width: 1920, height: 1200 },
      size: { width: 1920, height: 1200 },
      zoom: 1.5,
      url: 'https://mais-frontend-psi.vercel.app/',
      colorScheme: 'light',
    },
    async page => {
      await pause(1200);
      await page.evaluate(() =>
        document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      );
      await pause(1600);
      const box = page.getByPlaceholder('Type a comment, or pick an example below');
      await box.click();
      await box.pressSequentially('Anyone else stuck at home in quarantine? Zoom calls all day', { delay: 35 });
      await pause(400);
      const answer = page.waitForResponse(
        r => /predict/.test(r.url()) && r.request().method() === 'POST',
        { timeout: 90000 }
      );
      await page.getByRole('button', { name: 'Predict Year' }).click();
      await answer;
      await pause(2500);
      // The clip ends here: 2.5 s of the result on screen
      return Date.now();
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
    const { size, url, zoom, ...rest } = cfg;
    const context = await browser.newContext({
      colorScheme: 'dark',
      ...rest,
      recordVideo: { dir: srcDir, size },
    });
    // Wake a sleeping model first, so the recording does not sit on a spinner. Before
    // newPage: the video starts with the page, and t0 must match its first frame.
    if (url) await context.request.post('https://maisproject.onrender.com/predict', { data: { text: 'warm up' }, timeout: 90000 }).catch(() => {});
    const page = await context.newPage();
    const t0 = Date.now();
    await page.goto(url ?? `${origin}/demo/${id}`, { waitUntil: 'networkidle' });
    // The standalone page's home link is not part of the demo
    await page.addStyleTag({ content: '[data-demo-home] { display: none !important; }' });
    if (zoom) await page.addStyleTag({ content: `html { zoom: ${zoom}; }` });
    offsets[id] = Number(((Date.now() - t0) / 1000).toFixed(2));
    // A script may return when its clip should end; the encoder keeps the 10 s before it
    const end = await run(page);
    if (end) offsets[id] = Math.max(offsets[id], Number(((end - t0) / 1000 - 10).toFixed(2)));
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

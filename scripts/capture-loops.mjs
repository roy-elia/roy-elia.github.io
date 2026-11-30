// Records a scripted interaction of each local demo into media-src/<id>.mkv.
// Builds the site and serves build/client on port 4995 (SKIP_BUILD=1 reuses build/client).
// Frames come from the DevTools screencast as PNGs and are stored lossless: Playwright's
// recordVideo is VP8 at ~1 Mb/s, which smeared the text before encode-media ever saw it.
// The screencast is capped at the viewport's CSS size (deviceScaleFactor 2 does not make
// 2x frames, and a 2560 px viewport with CSS zoom changes the page's breakpoints), so loops
// are captured at 1280x800 and the encoder upscales them to 1920x1200.
import { spawn, execSync, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { ffmpeg } from './ffmpeg-bin.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const srcDir = fileURLToPath(new URL('../media-src/', import.meta.url));
const port = process.env.CAPTURE_PORT || '4995';
const origin = `http://localhost:${port}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FPS = 30;
const laptop = { viewport: { width: 1280, height: 800 } };

// Each script runs ~12 s after the page settles; the encoder keeps 10 s of it.
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const scripts = {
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
    // The demo opens on the embedded live site; the loop shows the in-page Quick try form
    async page => {
      await page.getByRole('button', { name: 'Quick try' }).click();
      await pause(500);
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
  for (const [id, [cfg, run, prepare]] of Object.entries(scripts)) {
    if (only && !only.includes(id)) continue;
    const context = await browser.newContext({ ...cfg, colorScheme: 'dark' });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      frames.push({ data, t: metadata.timestamp });
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    const { width, height } = cfg.viewport;
    await cdp.send('Page.startScreencast', {
      format: 'png',
      maxWidth: width,
      maxHeight: height,
      everyNthFrame: 1,
    });
    // The embedded live MAIS site is not part of the loop (Quick try replaces it)
    await page.route('**/mais-frontend-psi.vercel.app/**', route => route.abort());
    await page.goto(`${origin}/demo/${id}`, { waitUntil: 'networkidle' });
    // The standalone page's home link is not part of the demo
    await page.addStyleTag({ content: '[data-demo-home] { display: none !important; }' });
    if (prepare) await prepare(page);
    const settled = Date.now();
    await run(page);
    const stopped = Date.now();
    await cdp.send('Page.stopScreencast');
    await context.close();
    if (!frames.length) throw new Error(`no screencast frames for ${id}`);
    // Frames arrive only when the page changes: hold each until the next one, then resample
    // to a constant FPS, lossless, so the encoder starts from sharp 2x frames.
    const dir = mkdtempSync(join(tmpdir(), `capture-${id}-`));
    // Screencast timestamps are wall-clock seconds, like Date.now() / 1000
    const start = frames[0].t;
    const end = stopped / 1000;
    let list = '';
    frames.forEach((frame, i) => {
      const file = join(dir, `${String(i).padStart(5, '0')}.png`);
      writeFileSync(file, Buffer.from(frame.data, 'base64'));
      const next = frames[i + 1]?.t ?? end;
      list += `file '${file}'\nduration ${Math.max(next - frame.t, 0.001).toFixed(4)}\n`;
    });
    list += `file '${join(dir, `${String(frames.length - 1).padStart(5, '0')}.png`)}'\n`;
    writeFileSync(join(dir, 'list.txt'), list);
    execFileSync(ffmpeg, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'),
      '-vf', `fps=${FPS},format=yuv444p`, '-c:v', 'libx264', '-qp', '0', '-preset', 'veryfast',
      `${srcDir}${id}.mkv`]);
    rmSync(dir, { recursive: true, force: true });
    // Seconds from the first frame to the settled page: where the encoder starts the loop
    offsets[id] = Number(Math.max(0, settled / 1000 - start).toFixed(2));
    console.log(`recorded ${id}: ${frames.length} frames, ${(end - start).toFixed(1)} s, loop from ${offsets[id]} s`);
  }
  writeFileSync(`${srcDir}loop-offsets.json`, JSON.stringify(offsets, null, 2) + '\n');
  await browser.close();
} finally {
  server.kill();
}

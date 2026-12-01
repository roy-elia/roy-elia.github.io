// Screenshots the built site in Chrome with WebGL off, where the recorded 3D stands in:
// the intro and each project after its reveal, at laptop and phone widths, both themes.
// Writes media-src/3d-preview/nowebgl-*.png. Serves build/client on CAPTURE_PORT.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}media-src/3d-preview/`;
const port = process.env.CAPTURE_PORT || '4997';
const origin = `http://localhost:${port}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

mkdirSync(out, { recursive: true });
const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], {
  cwd: root,
  stdio: 'ignore',
});
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await pause(500);
  }
  // As on a machine whose GPU is blocked: no WebGL at all
  const browser = await chromium.launch({
    args: ['--disable-3d-apis', '--disable-webgl'],
  });
  for (const theme of ['light', 'dark']) {
    for (const [label, viewport] of [
      ['laptop', { width: 1440, height: 900 }],
      ['phone', { width: 390, height: 844 }],
    ]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      await context.addInitScript(t => localStorage.setItem('theme-choice', t), theme);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin, { waitUntil: 'load' });
      const webgl = await page.evaluate(
        () => !!document.createElement('canvas').getContext('webgl')
      );
      await pause(4000);
      await page.screenshot({ path: `${out}nowebgl-${theme}-${label}-intro.png` });
      const ids = await page.$$eval('section[id^="project-"]', els =>
        els.map(el => el.id)
      );
      for (const id of ids.slice(0, 2)) {
        await page.evaluate(
          i => document.getElementById(i).scrollIntoView({ block: 'center' }),
          id
        );
        await pause(5000);
        await page.screenshot({ path: `${out}nowebgl-${theme}-${label}-${id}.png` });
      }
      const videos = await page.$$eval('video[src*="/media/3d/"]', vs =>
        vs.map(
          v =>
            `${v.src.split('/').pop()} t=${v.currentTime.toFixed(2)} ended=${v.ended} paused=${v.paused}`
        )
      );
      console.log(theme, label, 'webgl:', webgl, 'videos:', videos, 'errors:', errors);
      await context.close();
    }
  }
  await browser.close();

  // The live 3D on software WebGL, to set beside the recordings
  const live = await chromium.launch({
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  for (const theme of ['light', 'dark']) {
    const context = await live.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(t => localStorage.setItem('theme-choice', t), theme);
    const page = await context.newPage();
    await page.goto(origin, { waitUntil: 'load' });
    await pause(8000);
    await page.screenshot({ path: `${out}webgl-${theme}-laptop-intro.png` });
    await context.close();
  }
  await live.close();
} finally {
  server.kill();
}

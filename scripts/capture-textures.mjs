// Screenshots every live demo into app/assets/demo-<id>[-large|-placeholder].jpg.
// POSTER=1 writes demo-<id>-poster[-large].jpg instead (no placeholder): the zoom-in poster
// of a demo whose home screen still is something else (see app/demos/posters.js).
// Builds the site, serves build/client on CAPTURE_PORT (default 4699), captures, stops.
// SKIP_BUILD=1 reuses an existing build/client.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { projects } from '../app/content.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = fileURLToPath(new URL('../app/assets/', import.meta.url));
const port = process.env.CAPTURE_PORT || '4699';
const origin = `http://localhost:${port}`;
const sizes = { phone: [375, 812], laptop: [1280, 800] };

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Server did not start on ${origin}`);
}

async function jpeg(png, name) {
  await sharp(png).jpeg({ quality: 80 }).toFile(`${outDir}${name}.jpg`);
}

if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
mkdirSync(outDir, { recursive: true });

const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], {
  cwd: root,
  stdio: 'ignore',
});

try {
  await waitForServer();
  const browser = await chromium.launch();
  // ONLY=id,id captures just those projects
  const only = process.env.ONLY?.split(',');
  for (const project of projects) {
    if (only && !only.includes(project.id)) continue;
    const [width, height] = sizes[project.device];
    for (const [scale, suffix] of [[1, ''], [2, '-large']]) {
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: scale,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      await page.goto(`${origin}/demo/${project.id}`, { waitUntil: 'networkidle' });
      // The standalone page's home link is not part of the demo
      await page.addStyleTag({ content: '[data-demo-home] { display: none !important; }' });
      await page.waitForTimeout(1500);
      const png = await page.screenshot();
      const poster = process.env.POSTER ? '-poster' : '';
      await jpeg(png, `demo-${project.id}${poster}${suffix}`);
      if (scale === 1 && !poster) {
        await sharp(png)
          .resize(20)
          .blur(1)
          .jpeg({ quality: 80 })
          .toFile(`${outDir}demo-${project.id}-placeholder.jpg`);
      }
      await context.close();
    }
    console.log(`captured ${project.id}`);
  }
  await browser.close();
} finally {
  server.kill();
}

// app/assets/demo-iris-screen.jpg and -screen-narrow.jpg: the Iris demo's own first screen, which
// its laptop shows while the demo opens (app/demos/posters.js, screenStillFor). Retake them
// whenever that first screen changes, or the opening shows the old one for a moment.
// Run: npm run build && npm run preview, then node scripts/capture-screens.mjs
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const base = process.env.BASE_URL ?? 'http://localhost:4173';
const outDir = fileURLToPath(new URL('../app/assets/', import.meta.url));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
for (const [name, viewport, deviceScaleFactor] of [
  ['demo-iris-screen', { width: 1440, height: 900 }, 2],
  ['demo-iris-screen-narrow', { width: 390, height: 844 }, 3],
]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor, hasTouch: viewport.width < 768 });
  await page.goto(`${base}/?demo=iris`);
  const screen = page.locator('[role="dialog"] [data-frame-screen]').first();
  await screen.locator('[data-file]').first().waitFor();
  // The tip and its ring arrive after the demo has: not part of the first screen
  await page.addStyleTag({ content: '[class*="_coach"] { visibility: hidden }' });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(1500);
  const { width, height } = await sharp(await screen.screenshot())
    .resize({ width: 1920, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(`${outDir}${name}.jpg`);
  console.log(name, `${width}x${height}`);
  await page.close();
}
await browser.close();

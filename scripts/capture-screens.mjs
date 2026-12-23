// The first screens of Iris, Clipper and Chronolex, which their laptop turns into as the demo
// opens (app/demos/posters.js, screenStillFor). Retake them whenever a first screen changes, or
// the opening shows the old one for a moment.
// - app/assets/demo-iris-screen.jpg, -screen-narrow.jpg: Iris in its frame, and on a phone
// - app/assets/demo-{iris,clipper}-screen-full.jpg: filling the window
// - public/media/mais-live-full.jpg: the live Chronolex site at 1280 x 800
// Run: npm run build && npm run preview, then node scripts/capture-screens.mjs
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const base = process.env.BASE_URL ?? 'http://localhost:4173';
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
const save = async (shot, path, width, quality) => {
  const info = await sharp(shot)
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toFile(root + path);
  console.log(path, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);
};

// Filling the window, the screen is all but the 57 px header: here exactly 16:10, the shape of
// the laptop's screen
const FULL = { width: 1440, height: 957 };
for (const [id, name, viewport, deviceScaleFactor] of [
  ['iris', 'screen', { width: 1200, height: 900 }, 2],
  ['iris', 'screen-narrow', { width: 390, height: 844 }, 3],
  ['iris', 'screen-full', FULL, 2],
  ['clipper', 'screen-full', FULL, 2],
]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor, hasTouch: viewport.width < 768 });
  await page.goto(`${base}/?demo=${id}`);
  const screen = page.locator('[role="dialog"] [data-frame-screen]').first();
  await screen.locator('button').first().waitFor();
  // The tip and its ring arrive after the demo has, and so does the Claude window, which the
  // laptop's screen never shows; Clipper's clock tells the visitor's own time
  await page.addStyleTag({
    content: '[class*="_coach"], [class*="_mcp"], [class*="_clock"] { visibility: hidden !important }',
  });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(1500);
  await save(await screen.screenshot(), `app/assets/demo-${id}-${name}.jpg`, name === 'screen-full' ? 2560 : 1920, 82);
  await page.close();
}

const site = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: 'light' });
await site.goto('https://mais-frontend-psi.vercel.app/', { waitUntil: 'networkidle' });
await site.waitForTimeout(1500);
await save(await site.screenshot(), 'public/media/mais-live-full.jpg', 2560, 82);
await browser.close();

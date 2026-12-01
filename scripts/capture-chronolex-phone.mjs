// public/media/mais-live-phone.jpg: the top of https://mais-frontend-psi.vercel.app in its
// phone layout, shown in the live demo's screen on narrow screens until the real site has
// loaded (app/demos/mais/mais-viewer.jsx, LIVE_STILL_PHONE). The desktop still comes from
// scripts/capture-chronolex.mjs.
//
// The frame lays the site out 390 px wide (PHONE_WIDTH) and as tall as the screen's aspect
// allows: 390 x 691 on a 390 x 844 phone (a 282 x 500 screen), up to about 390 x 800 in
// Full screen. The still is a whole 390 x 844 phone viewport at 3x, cropped at the bottom
// to the screen (object-fit: cover, top). The site's top does not depend on the viewport
// height: the first 691 px are the same at 691 and 844 px tall.
//
// Run: node scripts/capture-chronolex-phone.mjs
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const URL_LIVE = 'https://mais-frontend-psi.vercel.app/';
const outDir = fileURLToPath(new URL('../public/media/', import.meta.url));
const LAYOUT = [390, 844];
const SCALE = 3;

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: LAYOUT[0], height: LAYOUT[1] },
  deviceScaleFactor: SCALE,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light',
});
const page = await context.newPage();
await page.goto(URL_LIVE, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
// Entrance animations run as sections scroll in; the top ones play on load. Let them finish.
await page.waitForTimeout(3000);
await page.addStyleTag({
  content:
    '*, *::before, *::after { animation: none !important; transition: none !important; }',
});
await page.waitForTimeout(300);
await sharp(await page.screenshot({ type: 'png' }))
  .resize(LAYOUT[0] * SCALE, LAYOUT[1] * SCALE)
  .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(`${outDir}mais-live-phone.jpg`);
await browser.close();
console.log('done');

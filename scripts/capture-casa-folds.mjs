// The first screen of each live Casa page, sharp enough for the demo's frames: shown while
// the live page loads and faded out once it has drawn. Taken from the saved copies in
// public/casa-live/ as served (https by default, so the store's apps behave as for a visitor),
// at the width the frame runs them and 1.5x / 2x density: the laptop screen is at most
// ~1000 CSS px wide on a 2x display, the phone ~330.
//   node scripts/capture-casa-folds.mjs [base URL, default https://roy-elia.com]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { casaHandles } from '../app/media-pages.js';
import { captureClock, launchOptions } from './casa-tiles.mjs';

const base = (process.argv[2] ?? 'https://roy-elia.com').replace(/\/$/, '');
const outDir = fileURLToPath(new URL('../public/media/casa/', import.meta.url));
mkdirSync(outDir, { recursive: true });

// Taller than any frame shows: the poster is drawn from the top and cropped below
const foldSizes = {
  desktop: { width: 1440, height: 1000, scale: 1.5 },
  mobile: { width: 390, height: 900, scale: 2 },
};

const browser = await chromium.launch(launchOptions());
const clock = captureClock();
try {
  for (const [kind, size] of Object.entries(foldSizes)) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
      isMobile: kind === 'mobile',
      hasTouch: kind === 'mobile',
    });
    await context.clock.setFixedTime(clock);
    for (const [handle, name] of casaHandles) {
      const page = await context.newPage();
      await page.goto(`${base}/casa-live/${handle}.html`, {
        waitUntil: 'domcontentloaded',
      });
      // Every image on the first screen has drawn, and the fonts are in
      await page
        .waitForFunction(
          () =>
            document.fonts.status === 'loaded' &&
            [...document.images]
              .filter(img => {
                const r = img.getBoundingClientRect();
                return (
                  r.width > 40 &&
                  r.bottom > 0 &&
                  r.top < innerHeight &&
                  r.right > 0 &&
                  r.left < innerWidth &&
                  getComputedStyle(img).visibility !== 'hidden'
                );
              })
              .every(img => img.complete && img.naturalWidth > 0),
          null,
          { timeout: 45_000, polling: 250 }
        )
        .catch(() =>
          console.warn(`${name} ${kind}: some first-screen images never drew`)
        );
      // Entrance animations settle
      await page.waitForTimeout(2500);
      const png = await page.screenshot({ type: 'png' });
      const out = `${outDir}${handle}-${kind}-fold.webp`;
      const info = await sharp(png).webp({ quality: 80 }).toFile(out);
      console.log(
        `${name} ${kind}: ${info.width}x${info.height}, ${(info.size / 1024).toFixed(
          0
        )} KB`
      );
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}

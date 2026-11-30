// Records the five Casa Di Lumo product pages (desktop + mobile) and saves full-page captures.
// Raw recordings: media-src/casa/<handle>-<kind>.webm. Captures: public/media/casa/<handle>-<kind>-capture.jpg,
// plus <handle>-desktop-capture-720.jpg (a 720 px copy for phones and narrow frames).
// Writes app/media-casa-heights.json. Sequential and paced on purpose: it is a live store.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import sharp from 'sharp';
import { writeSmallCapture } from './casa-small-capture.mjs';
import { TILE_KINDS, stitchTiles, writeTiles } from './casa-tiles.mjs';
import { casaHandles } from '../app/media-pages.js';

const rootUrl = new URL('..', import.meta.url);
const srcDir = fileURLToPath(new URL('media-src/casa/', rootUrl));
const outDir = fileURLToPath(new URL('public/media/casa/', rootUrl));
const heightsFile = fileURLToPath(new URL('app/media-casa-heights.json', rootUrl));
mkdirSync(srcDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const kinds = {
  desktop: {
    record: { viewport: { width: 1280, height: 800 }, recordVideo: { dir: srcDir, size: { width: 1280, height: 800 } } },
    // 2x: Snapshot mode shows the page ~1000 CSS px wide, ~2000 device px on a 2x screen
    shot: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
    width: 1440,
  },
  mobile: {
    record: {
      ...devices['iPhone 13'],
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      // recordVideo captures CSS pixels, so record at the viewport size; the encoder upscales 2x.
      recordVideo: { dir: srcDir, size: { width: 390, height: 844 } },
    },
    shot: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    width: 390,
  },
};

// Returns true if it closed something. Pop-ups here are Klaviyo forms with a "No thanks" link,
// plus the occasional cookie banner (reject non-essential) or dialog with a close button.
async function dismiss(page) {
  let closed = false;
  const tryClick = async locator => {
    const target = locator.first();
    if (await target.isVisible().catch(() => false)) {
      await target.click({ timeout: 2000 }).then(() => (closed = true)).catch(() => {});
    }
  };
  await tryClick(page.getByRole('button', { name: /^(reject|decline|refuse)/i }));
  await tryClick(page.getByRole('button', { name: /no,? thanks/i }));
  await tryClick(page.locator('button, a, [role="button"]').filter({ hasText: /^\s*no,? thanks\s*$/i }));
  const dialogs = page.locator('[role="dialog"], dialog[open], [aria-modal="true"]');
  for (let i = 0; i < (await dialogs.count().catch(() => 0)); i++) {
    const dialog = dialogs.nth(i);
    if (!(await dialog.isVisible().catch(() => false))) continue;
    await tryClick(dialog.locator('button, a, [role="button"]').filter({ hasText: /no thanks|close|×|✕/i }));
    await tryClick(dialog.locator('[aria-label*="lose" i]'));
  }
  return closed;
}

const hideShopifyCss =
  'shopify-accelerated-checkout, shopify-accelerated-checkout-cart, shop-pay-wallet-button, ' +
  'shopify-payment-terms, shop-follow-button, shop-cart-sync { display: none !important; } ' +
  'html, body { overflow-x: clip !important; }';

// Time-limited promotions that would date the captures: the rotating announcement bar above the
// header (Black Friday / free-gift slides), Klaviyo's floating "25% off · Get code" teaser, and the
// footer newsletter block whose headline switches to "Black Friday: Take 25% Off". Prices and offers
// inside the buy box are the store's real state and stay.
const hidePromoCss =
  '.casa-announcement-section, .casa-announcement, [class*="kl-teaser-"], .casa-footer__newsletter ' +
  '{ display: none !important; }';

// Full-page captures only: un-sticking leaves the mobile "add to cart" bar floating mid-page.
const hideStickyCartCss = 'casa-sticky-cart, .casa-sticky-cart { display: none !important; }';

// Forces scroll-reveal elements to their revealed state, for the full-page screenshot only.
// The theme pauses every section's animations until it scrolls into view (and pauses them again
// when it leaves), freezing entrance animations at opacity 0. Let them all run.
const revealCss =
  '[data-casa-anim], [data-casa-anim] *, [data-casa-anim]::before, [data-casa-anim]::after, ' +
  '[data-casa-anim] ::before, [data-casa-anim] ::after { animation-play-state: running !important; } ' +
  // Sections use content-visibility: auto, which a full-page screenshot leaves unrendered.
  '* { content-visibility: visible !important; }';

async function open(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // The store keeps polling, so networkidle may never arrive; settle for 10 s at most.
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.addStyleTag({ content: hideShopifyCss + ' ' + hidePromoCss });
  await page.keyboard.press('Escape').catch(() => {});
  // The email pop-up arrives about 15 s after load: wait for it, close it, stop.
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (await dismiss(page)) {
      await pause(1000);
      await dismiss(page); // a second one, if it stacks
      break;
    }
    await pause(500);
  }
}

// Scroll-reveal animations and lazy images only fire when scrolled into view, so walk the whole
// page in viewport-height steps, force images eager, then return to the top for the screenshot.
async function revealWholePage(page) {
  await page.addStyleTag({ content: revealCss + ' ' + hideStickyCartCss });
  await page.evaluate(() => {
    for (const img of document.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
    for (const el of document.querySelectorAll('[data-src], [data-srcset]')) {
      if (el.tagName === 'IMG' && el.dataset.src && !el.currentSrc) el.src = el.dataset.src;
    }
  });
  const step = await page.evaluate(() => window.innerHeight);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0, steps = 0; steps < 60; y += step, steps++) {
      await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
      await pause(350);
      await page.evaluate(() =>
        Promise.race([
          Promise.all(
            [...document.images]
              .filter(img => {
                const r = img.getBoundingClientRect();
                return r.bottom > 0 && r.top < window.innerHeight;
              })
              .map(img => img.decode().catch(() => {}))
          ),
          new Promise(resolve => setTimeout(resolve, 2000)), // an image that never loads must not hang us
        ])
      );
      const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      if (y >= max) break;
    }
  }
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.evaluate(() =>
    Promise.race([
      Promise.all([...document.images].map(img => img.decode().catch(() => {}))),
      new Promise(resolve => setTimeout(resolve, 5000)),
    ])
  );
  // Scroll-pinned sections (a sticky stage inside a tall runway) leave screens of empty page in a
  // full-page screenshot, so collapse each runway to the height of its pinned stage.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      if (getComputedStyle(el).position !== 'sticky') continue;
      el.style.setProperty('position', 'relative', 'important');
      el.style.setProperty('top', 'auto', 'important');
      // The runway can be several wrappers up; let each ancestor size to its content.
      for (let up = el.parentElement, depth = 0; up && up !== document.body && depth < 5; up = up.parentElement, depth++) {
        for (const prop of ['height', 'min-height', 'max-height']) up.style.setProperty(prop, 'auto', 'important');
      }
    }
  });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await pause(4000); // let the entrance animations finish
}

async function smoothScroll(page, fraction, ms) {
  await page.evaluate(
    ([f, d]) =>
      new Promise(resolve => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const target = Math.max(0, max * f);
        const start = performance.now();
        const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
        const tick = now => {
          const t = Math.min(1, (now - start) / d);
          window.scrollTo({ top: target * ease(t), behavior: 'instant' });
          if (t < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    [fraction, ms]
  );
}

const browser = await chromium.launch();
// KINDS=mobile / HANDLES=a,b re-record only those; VIDEO_ONLY=1 skips the full-page captures.
const onlyKinds = process.env.KINDS ? process.env.KINDS.split(',') : null;
const onlyHandles = process.env.HANDLES ? process.env.HANDLES.split(',') : null;
const shotsOnly = !!process.env.SHOTS_ONLY; // skip the recordings, redo the full-page captures
const videoOnly = !!process.env.VIDEO_ONLY;
const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
const heights = readJson(heightsFile);
// Seconds into each raw recording where the page has loaded; the encoder trims from here.
const offsets = readJson(`${srcDir}offsets.json`);
try {
  for (const [handle] of casaHandles) {
    if (onlyHandles && !onlyHandles.includes(handle)) continue;
    const page = { handle, url: `https://casadilumo.com/products/${handle}` };
    heights[page.handle] ??= {};
    for (const [kind, cfg] of Object.entries(kinds)) {
      if (onlyKinds && !onlyKinds.includes(kind)) continue;
      if (!shotsOnly) {
        // 1. Recording
        const context = await browser.newContext(cfg.record);
        const tab = await context.newPage();
        const t0 = Date.now();
        await open(tab, page.url);
        offsets[`${page.handle}-${kind}`] = Number(((Date.now() - t0) / 1000).toFixed(2));
        await pause(1200);
        await smoothScroll(tab, 0.6, 8000);
        // Hold the end frame so every clip has a full 10 s after the offset (1.2 + 8 + 2.5 s).
        await pause(2500);
        const video = tab.video();
        await context.close();
        renameSync(await video.path(), `${srcDir}${page.handle}-${kind}.webm`);

      }
      if (videoOnly) {
        console.log(`recorded ${page.handle} ${kind}`);
        continue;
      }
      // 2. Full-page capture
      const shotContext = await browser.newContext(cfg.shot);
      const shotTab = await shotContext.newPage();
      await open(shotTab, page.url);
      await revealWholePage(shotTab);
      await dismiss(shotTab);
      // The page in screen-high bands at 2x (one full-page screenshot that tall is past
      // what Chrome can draw in one pass): scripts/casa-tiles.mjs writes each in 1x and 2x
      const { band } = TILE_KINDS[kind];
      const pageHeight = await shotTab.evaluate(() => document.documentElement.scrollHeight);
      const bands = [];
      for (let y = 0; y < pageHeight; y += band) {
        const height = Math.min(band, pageHeight - y);
        if (height < 2) break;
        bands.push(
          await shotTab.screenshot({
            type: 'png',
            fullPage: true,
            clip: { x: 0, y, width: cfg.width, height },
          })
        );
      }
      await writeTiles(page.handle, kind, bands);
      // The single 1x file (and its 720 px copy) for scripts and older clients
      const jpg = await (await stitchTiles(page.handle, kind, cfg.width))
        .jpeg({ quality: 72 })
        .toBuffer();
      const meta = await sharp(jpg, { limitInputPixels: false }).metadata();
      const captureFile = `${outDir}${page.handle}-${kind}-capture.jpg`;
      writeFileSync(captureFile, jpg);
      if (kind === 'desktop') await writeSmallCapture(captureFile);
      heights[page.handle][kind] = meta.height;
      await shotContext.close();
      console.log(`captured ${page.handle} ${kind} (${meta.width}x${meta.height})`);
      await pause(1500);
    }
  }
  writeFileSync(`${srcDir}offsets.json`, JSON.stringify(offsets, null, 2) + '\n');
  writeFileSync(heightsFile, JSON.stringify(heights, null, 2) + '\n');
} finally {
  await browser.close();
}

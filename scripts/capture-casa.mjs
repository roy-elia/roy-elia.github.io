// Records the five Casa Di Lumo product pages (desktop + mobile) and saves full-page captures.
// Raw recordings: media-src/casa/<handle>-<kind>.webm. Captures: public/media/casa/<handle>-<kind>-capture.jpg.
// Writes app/media-casa-heights.json. Sequential and paced on purpose: it is a live store.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import sharp from 'sharp';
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
    shot: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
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
    shot: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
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

async function open(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // The store keeps polling, so networkidle may never arrive; settle for 10 s at most.
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.addStyleTag({ content: hideShopifyCss });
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
      // 1. Recording
      const context = await browser.newContext(cfg.record);
      const tab = await context.newPage();
      const t0 = Date.now();
      await open(tab, page.url);
      offsets[`${page.handle}-${kind}`] = Number(((Date.now() - t0) / 1000).toFixed(2));
      await pause(1200);
      await smoothScroll(tab, 0.6, 8000);
      await pause(500);
      const video = tab.video();
      await context.close();
      renameSync(await video.path(), `${srcDir}${page.handle}-${kind}.webm`);

      if (videoOnly) {
        console.log(`recorded ${page.handle} ${kind}`);
        continue;
      }
      // 2. Full-page capture
      const shotContext = await browser.newContext(cfg.shot);
      const shotTab = await shotContext.newPage();
      await open(shotTab, page.url);
      await smoothScroll(shotTab, 1, 1500); // triggers lazy images
      await pause(800);
      await shotTab.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await pause(500);
      await dismiss(shotTab);
      const png = await shotTab.screenshot({ fullPage: true, type: 'png' });
      const full = sharp(png);
      const { width, height } = await full.metadata();
      if (width < cfg.width) throw new Error(`${page.handle} ${kind} capture is only ${width}px wide`);
      // A stray overflowing element can widen the page; keep exactly the viewport width.
      const jpg = await (width > cfg.width ? full.extract({ left: 0, top: 0, width: cfg.width, height }) : full)
        .jpeg({ quality: 72 })
        .toBuffer();
      const meta = await sharp(jpg).metadata();
      writeFileSync(`${outDir}${page.handle}-${kind}-capture.jpg`, jpg);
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

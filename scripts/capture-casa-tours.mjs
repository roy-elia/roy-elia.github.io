// Records the Watch tours: each Casa product page used the way a visitor would, at a calm pace.
// The gallery's next photos, the size options (prices change), the first details row, then down
// the story sections with a stop at each and a click on their own controls (Phoenix's arm
// layouts, Apollo's Sync/Zone, the cube's sizes, the mirror's day-to-night slider), ending on
// the questions with one answer open.
//
// Not a screen recording: Playwright's recorder drops frames under load (the old 10 s clips kept
// ~190 of 250 and stuttered) and records CSS pixels (soft text on the phone). Here the tour sets
// every frame itself and takes a 2x screenshot of it, so motion is exactly even and text sharp.
// Smooth scrolls the page asks for (the gallery's slides) are stepped one frame at a time, and
// CSS animations are slowed to the capture's pace (CDP Animation.setPlaybackRate), so they play
// at their real speed in the clip.
//
// It runs the saved USD copies (public/casa-live/, served here) on the stills' clock
// (casa-tiles.mjs captureClock). Their <base> is the live store, so picking a size would ask
// casadilumo.com for the page, which answers in the visitor's currency at today's prices (or
// 429): that request is answered here with the saved page as it is with that size picked.
//
// A page's laptop and phone clips play in step in Watch mode, so they last the same: a dry run
// (no screenshots) times each at its natural pace, then both are recorded to the longer one's
// length (at most MAX_SECONDS), the shorter walking its page more slowly.
//
// Writes near-lossless masters, media-src/casa/<handle>-<kind>-tour.mp4 (30 fps, final size);
// scripts/encode-media.mjs makes public/media/casa/<handle>-<kind>.{webm,mp4} from them.
// HANDLES=a,b limits the pages. PW_CHANNEL=chrome uses the installed Chrome.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { casaHandles } from '../app/media-pages.js';
import { captureClock, launchOptions } from './casa-tiles.mjs';
import { ffmpeg } from './ffmpeg-bin.mjs';

const rootUrl = new URL('..', import.meta.url);
const publicDir = fileURLToPath(new URL('public/', rootUrl));
const srcDir = fileURLToPath(new URL('media-src/casa/', rootUrl));
mkdirSync(srcDir, { recursive: true });

export const TOUR_FPS = 30;
const DT = 1000 / TOUR_FPS;
const MAX_SECONDS = 44;

// Viewport, and the master's size (2x)
const KINDS = {
  desktop: { context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, size: [1920, 1200] },
  mobile: {
    context: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    size: [780, 1688],
  },
};

// ---- a static server for public/ (the saved pages fetch their own .product.json) ----
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(publicDir, path);
  if (!file.startsWith(publicDir)) return res.writeHead(403).end();
  try {
    if (!statSync(file).isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// Seasonal promos that would date the clips (as capture-casa.mjs hides them), the checkout
// wallets a copy cannot run, and scrollbars
const hideCss =
  'shopify-accelerated-checkout, shopify-accelerated-checkout-cart, shop-pay-wallet-button, ' +
  'shopify-payment-terms, shop-follow-button, shop-cart-sync { display: none !important; } ' +
  'html, body { overflow-x: clip !important; } ' +
  '.casa-announcement-section, .casa-announcement, [class*="kl-teaser-"], .casa-footer__newsletter, ' +
  '.klaviyo-form, [data-testid="POPUP"] { display: none !important; } ' +
  '*, html { scroll-behavior: auto !important; } ::-webkit-scrollbar { display: none; }';

// In the page: smooth scrolls run in tour time (window.__tourTick steps them a frame at a
// time), and the pointer the viewer sees (a screenshot carries no system cursor)
function pageScript() {
  const anims = new Map();
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const root = () => document.scrollingElement;
  const scrollerOf = el => (el === window || el === document.documentElement || el === document.body ? root() : el);
  const rawScrollTo = Element.prototype.scrollTo;
  // Instant: the gallery has scroll-behavior: smooth, which a plain scrollLeft write would obey
  const jump = (s, left, top) => rawScrollTo.call(s, { left, top, behavior: 'instant' });
  const queue = (s, fl, ft, tl, tt) => anims.set(s, { s, fl, ft, tl, tt, t: 0 });
  const wrap = (target, name, relative) => {
    const native = target[name];
    target[name] = function (a, b) {
      if (!(a && typeof a === 'object' && a.behavior === 'smooth')) return native.call(this, a, b);
      const s = scrollerOf(this);
      // The tour owns the window's scroll
      if (s === root()) return;
      let { left, top } = a;
      if (relative) {
        left = left != null ? s.scrollLeft + left : undefined;
        top = top != null ? s.scrollTop + top : undefined;
      }
      queue(s, s.scrollLeft, s.scrollTop, left ?? s.scrollLeft, top ?? s.scrollTop);
    };
  };
  for (const name of ['scrollTo', 'scroll']) {
    wrap(Element.prototype, name, false);
    wrap(window, name, false);
  }
  wrap(Element.prototype, 'scrollBy', true);
  wrap(window, 'scrollBy', true);
  const nativeIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (arg) {
    if (!(arg && typeof arg === 'object' && arg.behavior === 'smooth')) return nativeIntoView.call(this, arg);
    // Where an instant scroll would put each scroller, then animate them there
    const chain = [];
    for (let p = this.parentElement; p; p = p.parentElement) chain.push([p, p.scrollLeft, p.scrollTop]);
    const [rl, rt] = [root().scrollLeft, root().scrollTop];
    nativeIntoView.call(this, { ...arg, behavior: 'instant' });
    for (const [p, l, t] of chain) {
      if (p === root() || (p.scrollLeft === l && p.scrollTop === t)) continue;
      const [nl, nt] = [p.scrollLeft, p.scrollTop];
      const snap = p.style.scrollSnapType;
      p.style.scrollSnapType = 'none';
      jump(p, l, t);
      p.style.scrollSnapType = snap;
      queue(p, l, t, nl, nt);
    }
    jump(root(), rl, rt);
  };
  window.__tourTick = dt => {
    for (const [s, a] of anims) {
      // Scroll snap would pull each small step back to the slide it left
      if (a.t === 0) {
        a.snap = s.style.scrollSnapType;
        s.style.scrollSnapType = 'none';
      }
      a.t = Math.min(1, a.t + dt / 650);
      const e = ease(a.t);
      jump(s, a.fl + (a.tl - a.fl) * e, a.ft + (a.tt - a.ft) * e);
      if (a.t >= 1) {
        s.style.scrollSnapType = a.snap || '';
        anims.delete(s);
      }
    }
  };
  window.__cursor = (x, y, opts = {}) => {
    let c = document.getElementById('__tour_cursor');
    if (!c) {
      c = document.createElement('div');
      c.id = '__tour_cursor';
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;';
      c.innerHTML = opts.touch
        ? '<div style="width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(30,30,30,.18);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 10px rgba(0,0,0,.25)"></div>'
        : '<svg width="26" height="26" viewBox="0 0 26 26" style="display:block;filter:drop-shadow(0 1.5px 2px rgba(0,0,0,.35))"><path d="M3 2 L3 21 L8 16.5 L11.5 24 L15 22.5 L11.6 15.2 L18.5 15 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
      document.documentElement.appendChild(c);
    }
    c.style.display = opts.hidden ? 'none' : 'block';
    c.style.transform = `translate(${x}px, ${y}px) scale(${opts.scale ?? 1})`;
    c.style.opacity = String(opts.opacity ?? 1);
  };
}

// The saved page with the asked-for option values picked: the picker, its variant JSON (the
// sticky bar and the form read it) and the buy box's prices, from the saved product JSON
function pageWithOptions(optId) {
  const fmt = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const doc = document.documentElement.cloneNode(true);
  doc.querySelector('#__tour_cursor')?.remove();
  const html = () => '<!DOCTYPE html>' + doc.outerHTML;
  if (!optId || !window.__product) return html();
  const ids = optId.split(',');
  for (const input of doc.querySelectorAll('input[data-option-value-id]')) {
    const group = [...doc.querySelectorAll(`input[name="${CSS.escape(input.name)}"]`)];
    if (!group.some(i => ids.includes(i.dataset.optionValueId))) continue;
    if (ids.includes(input.dataset.optionValueId)) {
      input.setAttribute('checked', '');
      const shown = input.closest('fieldset')?.querySelector('.variant-option__selected-value');
      if (shown) shown.textContent = input.value;
    } else input.removeAttribute('checked');
  }
  const picker = doc.querySelector('variant-picker') || doc;
  const values = [...picker.querySelectorAll('fieldset')].map(f => f.querySelector('input[checked]')?.value).filter(Boolean);
  const variant = window.__product.variants.find(v => values.every((value, i) => v.options[i] === value));
  if (!variant) return html();
  for (const script of doc.querySelectorAll('variant-picker script[type="application/json"]')) {
    if (/^\s*\{"id":\d+/.test(script.textContent)) script.textContent = JSON.stringify(variant);
  }
  doc.querySelectorAll('form input[name="id"]').forEach(i => i.setAttribute('value', String(variant.id)));
  const price = variant.price / 100;
  const compare = (variant.compare_at_price || 0) / 100;
  const set = (sel, text) => doc.querySelectorAll(sel).forEach(el => (el.textContent = text));
  set('.cpm__price-current .money', fmt(price) + ' USD');
  set('.atc-price-num', fmt(price));
  // The sale's code price: 75%, to the half dollar (as the saved pages show it)
  set('.casa-vip-price__amount .money', fmt(Math.round(price * 0.75 * 2) / 2));
  if (compare > price) {
    set('.cpm__price-compare .money', fmt(compare) + ' USD');
    set('.cpm__price-save .money', fmt(compare - price) + ' USD');
  }
  return html();
}

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// Records one tour into frameDir; returns its frame count. target: seconds, or 0 for the natural
// pace. Without frameDir it only counts the frames (every step but the screenshots): fast.
async function tour(browser, handle, kind, frameDir, target, natural = 0) {
  const desktop = kind === 'desktop';
  const VH = KINDS[kind].context.viewport.height;
  const context = await browser.newContext(KINDS[kind].context);
  await context.clock.setFixedTime(captureClock());
  await context.addInitScript(pageScript);
  const page = await context.newPage();
  await context.route(/^https:\/\/casadilumo\.com\/(products|casa-live)\/[^?]+\?/, async route => {
    const opt = new URL(route.request().url()).searchParams.get('option_values');
    const body = await page.evaluate(pageWithOptions, opt);
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await page.goto(`${base}/casa-live/${handle}.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.addStyleTag({ content: hideCss });
  // Every image loaded and decoded first, so no frame shows an empty box
  await page.evaluate(async () => {
    // Absolute: the copy's <base> is the live store, which has no such file
    const json = new URL(location.pathname.replace(/\.html$/, '.product.json'), location.origin);
    window.__product = await fetch(json).then(r => r.json()).catch(() => null);
    for (const img of document.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) {
      scrollTo(0, y);
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    scrollTo(0, 0);
    await Promise.race([
      Promise.all([...document.images].map(img => img.decode().catch(() => {}))),
      new Promise(resolve => setTimeout(resolve, 8000)),
    ]);
  });
  if (!(await page.evaluate(() => window.__product?.variants?.length))) throw new Error(`${handle}: no saved product JSON`);
  await page.waitForTimeout(1500);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Animation.enable');

  let frame = 0;
  let cursor = desktop ? { x: 1440 * 0.72, y: VH * 0.62 } : { x: 300, y: 620 };
  let cursorOpts = desktop ? {} : { touch: true, hidden: true };
  let scrollY = 0;
  const timings = [];
  const shoot = async () => {
    const top = await page.evaluate(([x, y, o, sy, dt]) => {
      if (Math.abs(window.scrollY - sy) > 0.5) window.scrollTo(0, sy);
      window.__tourTick(dt);
      window.__cursor(x, y, o);
      return window.scrollY;
    }, [cursor.x, cursor.y, cursorOpts, scrollY, DT]);
    if (desktop) await page.mouse.move(cursor.x, cursor.y);
    if (!frameDir) {
      frame++;
      return;
    }
    const t0 = Date.now();
    // The fast path draws at 1x whatever the device scale: ask for 2x. The clip is in page
    // coordinates, so it starts at the scroll position.
    const { width, height } = KINDS[kind].context.viewport;
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg', quality: 92, optimizeForSpeed: true, clip: { x: 0, y: top, width, height, scale: 2 },
    });
    timings.push(Date.now() - t0);
    writeFileSync(join(frameDir, `${String(frame++).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64'));
  };
  // CSS animations run on real time: slow them to one tour frame per capture
  const pace = async () => {
    const recent = timings.slice(-20);
    const ms = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length + 25 : 250;
    await cdp.send('Animation.setPlaybackRate', { playbackRate: Math.min(1, DT / ms) });
  };
  const hold = async s => {
    for (let i = 0; i < Math.round(s * TOUR_FPS); i++) await shoot();
  };
  const moveTo = async (x, y, s) => {
    const from = { ...cursor };
    const n = Math.max(1, Math.round(s * TOUR_FPS));
    for (let i = 1; i <= n; i++) {
      const e = ease(i / n);
      cursor = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e - Math.sin(Math.PI * e) * 18 };
      await shoot();
    }
  };
  const maxScroll = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const scrollTo = async (to, pxPerS = desktop ? 420 : 400, min = 0.8) => {
    to = Math.max(0, Math.min(await maxScroll(), to));
    const from = scrollY;
    if (Math.abs(to - from) < 4) return;
    const n = Math.round(Math.max(min, Math.abs(to - from) / pxPerS) * TOUR_FPS);
    for (let i = 1; i <= n; i++) {
      scrollY = from + (to - from) * easeInOut(i / n);
      await shoot();
    }
  };
  // The i-th visible match: its centre in the viewport and its top in the page
  const rect = (sel, i = 0) =>
    page.evaluate(([s, i]) => {
      const e = [...document.querySelectorAll(s)].filter(e => e.getBoundingClientRect().height > 0)[i];
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top + window.scrollY, h: r.height };
    }, [sel, i]);
  const count = sel => page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.getBoundingClientRect().height > 0).length, sel);
  // Moves there (a pointer on the laptop, a touch on the phone), presses, and holds
  const pressAt = async (x, y, { move = 0.7, after = 1.2 } = {}) => {
    if (desktop) {
      await moveTo(x, y, move);
      cursorOpts = { scale: 0.85 };
      await shoot();
      await page.mouse.click(x, y);
      cursorOpts = {};
    } else {
      cursor = { x, y };
      for (let k = 1; k <= 6; k++) {
        cursorOpts = { touch: true, scale: 0.6 + (0.4 * k) / 6, opacity: k / 6 };
        await shoot();
      }
      await page.touchscreen.tap(x, y);
    }
    await pace();
    if (!desktop) {
      for (let k = 1; k <= 8; k++) {
        cursorOpts = { touch: true, scale: 1 + (0.5 * k) / 8, opacity: 1 - k / 8 };
        await shoot();
      }
      cursorOpts = { touch: true, hidden: true };
    }
    await hold(after);
  };
  const click = async (sel, i = 0, opts) => {
    const r = await rect(sel, i);
    if (!r) return false;
    await pressAt(r.x, r.y, opts);
    return true;
  };
  // Drags a range input across (a pointer drag on the laptop; the phone moves its value)
  const sweep = async (index, s = 2.2) => {
    const info = await page.evaluate(i => {
      const el = window.__ranges[i];
      const r = el.getBoundingClientRect();
      return { left: r.left, width: r.width, y: r.top + r.height / 2, min: +el.min || 0, max: +el.max || 100, value: +el.value };
    }, index);
    const at = v => info.left + ((v - info.min) / (info.max - info.min)) * info.width;
    const [from, to] = info.value > (info.min + info.max) / 2 ? [info.value, info.min] : [info.value, info.max];
    if (desktop) await moveTo(at(from), info.y, 0.6);
    else {
      cursor = { x: at(from), y: info.y };
      cursorOpts = { touch: true };
    }
    if (desktop) await page.mouse.down();
    const n = Math.round(s * TOUR_FPS);
    for (let k = 1; k <= n; k++) {
      const v = from + (to - from) * easeInOut(k / n);
      cursor = { x: at(v), y: info.y };
      if (desktop) await page.mouse.move(cursor.x, cursor.y);
      else {
        await page.evaluate(([i, v]) => {
          const el = window.__ranges[i];
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, [index, v]);
      }
      await shoot();
    }
    if (desktop) await page.mouse.up();
    else cursorOpts = { touch: true, hidden: true };
    await hold(0.8);
  };
  // A section's own controls in view: feature tabs, toggles, choices, sliders. Never a link,
  // a cart button, the size picker or a product grid's swatches. Each is used once.
  const featureIn = () =>
    page.evaluate(vh => {
      const ok = e => {
        const r = e.getBoundingClientRect();
        if (!(r.height > 0 && r.top > 70 && r.bottom < vh - 70)) return false;
        if (e.closest('variant-picker, .slideshow-controls, header, casa-sticky-cart, [class*="jdgm"], a, [class*="products-grid"]')) return false;
        if (e.dataset.tourUsed) return false;
        return !/cart|buy|shop|code|pause|play|select /i.test(`${e.innerText} ${e.getAttribute('aria-label') || ''}`);
      };
      window.__ranges = [...document.querySelectorAll('main input[type="range"]')];
      const range = window.__ranges.findIndex(ok);
      if (range >= 0) {
        window.__ranges[range].dataset.tourUsed = '1';
        return { range };
      }
      const choices = [...document.querySelectorAll('main [role="tab"], main button[aria-pressed], main [role="radio"]')].filter(ok);
      const unpicked = choices.filter(e => e.getAttribute('aria-selected') !== 'true' && e.getAttribute('aria-pressed') !== 'true' && e.getAttribute('aria-checked') !== 'true');
      const pick = unpicked.slice(0, 2).map(e => {
        e.dataset.tourUsed = '1';
        const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      choices.forEach(e => (e.dataset.tourUsed = '1'));
      return pick.length ? { pick } : null;
    }, VH);
  const useFeatures = async budget => {
    const found = await featureIn();
    if (!found || budget.left <= 0) return;
    budget.left--;
    if (found.range != null) return sweep(found.range);
    for (const [k, p] of found.pick.entries()) await pressAt(p.x, p.y, { move: k ? 0.45 : 0.6, after: 1.0 });
  };

  await pace();
  await hold(0.3);
  await pace();
  await hold(1.0);

  // 1. The gallery: two more photos
  const thumbs = '.slideshow-controls__thumbnail';
  if ((await count(thumbs)) >= 3) {
    const r = await rect(thumbs, 0);
    if (r && r.y > VH - 80) await scrollTo(r.top - VH + 120);
    await click(thumbs, 1, { after: 0.9 });
    await click(thumbs, 2, { move: 0.45, after: 0.9 });
  } else if (await count('.slideshow-control--next')) {
    await click('.slideshow-control--next', 0, { after: 0.9 });
    await click('.slideshow-control--next', 0, { move: 0.3, after: 0.9 });
  }

  // 2. Options: the second value and the third (or back to the first); the prices follow
  const option = 'variant-picker fieldset:first-of-type label:has(input[data-option-value-id])';
  const options = await count(option);
  if (options >= 2) {
    const r = await rect(option, 0);
    if (r && (r.y < 90 || r.y + r.h / 2 > VH - 140)) await scrollTo(r.top - (desktop ? 300 : 280));
    await click(option, 1, { after: 1.1 });
    await click(option, options >= 3 ? 2 : 0, { move: 0.45, after: 1.1 });
  }

  // 3. The first details row under the buy box
  const summary = 'details.details > summary';
  if (await count(summary)) {
    const r = await rect(summary, 0);
    await scrollTo(r.top - (desktop ? 380 : 320));
    await click(summary, 0, { after: 1.3 });
  }

  // 4. Down the story sections, a stop at each (and a screen at a time through a tall one),
  // to the questions, or to the store's own blocks (more products, reviews, Instagram, footer)
  const plan = await page.evaluate(([vh, desktop]) => {
    const rows = [...document.querySelectorAll('main .shopify-section, main > section')]
      .filter(e => !e.parentElement.closest('.shopify-section'))
      .map(e => {
        const r = e.getBoundingClientRect();
        return { top: r.top + scrollY, h: r.height, cls: String(e.className), text: (e.innerText || '').slice(0, 400) };
      })
      .filter(s => s.h > 120);
    const isFaq = s => /faq/.test(s.cls) || /\b(common|good)\s+questions/i.test(s.text);
    const isEnd = s => /More from the collection|Customer Reviews|More to love|FOLLOW US|@CasaDiLumo|footer|recommend|products-grid/i.test(`${s.text} ${s.cls}`);
    const stops = [];
    for (const s of rows) {
      if (s.top + s.h < scrollY + vh) continue;
      if (isFaq(s)) return { stops, faq: s.top };
      if (isEnd(s)) break;
      if (s.top > scrollY + vh * 0.5) stops.push(s.top - (desktop ? 20 : 8));
      // A reviews list: passed, not read a screen at a time
      if (/jdgm|reviews/i.test(s.cls) || /\d+ reviews|Write a review/i.test(s.text)) continue;
      for (let y = Math.max(s.top, scrollY) + vh * 0.85; y < s.top + s.h - vh * 0.9; y += vh * 0.85) stops.push(y);
    }
    return { stops, faq: null };
  }, [VH, desktop]);
  const HOLD = 0.45;
  const budget = { left: 3 };
  let dist = 0;
  let y0 = scrollY;
  for (const y of [...plan.stops, ...(plan.faq != null ? [plan.faq] : [])]) {
    dist += Math.abs(y - y0);
    y0 = y;
  }
  let speed = desktop ? 520 : 600;
  if (target && natural && target * TOUR_FPS > natural) {
    // Longer than its natural pace (the other device's tour is): the extra time goes to the walk
    const walk = dist / speed;
    speed = (speed * walk) / (walk + (target * TOUR_FPS - natural) / TOUR_FPS);
  } else if (target && natural && target * TOUR_FPS < natural) {
    // Over MAX_SECONDS: the walk goes faster by the difference
    const walk = dist / speed;
    speed = (speed * walk) / Math.max(walk * 0.5, walk - (natural - target * TOUR_FPS) / TOUR_FPS);
  }
  for (const y of plan.stops) {
    await scrollTo(y, speed, 0.5);
    await hold(HOLD);
    await useFeatures(budget);
  }
  if (plan.faq != null) {
    await scrollTo(plan.faq - (desktop ? 40 : 16), speed, 0.5);
    await hold(0.5);
    const q = '.casa-faq2__q, main .shopify-section details > summary, main .shopify-section button[aria-expanded]';
    const index = await page.evaluate(([sel, vh]) => {
      const shown = [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().height > 0);
      return shown.findIndex(e => {
        const r = e.getBoundingClientRect();
        // The first answer still closed (some pages open the first one themselves)
        const open = e.getAttribute('aria-expanded') === 'true' || (e.tagName === 'SUMMARY' && e.parentElement.open);
        return !open && r.top > 80 && r.bottom < vh - 60 && !e.closest('header, casa-sticky-cart');
      });
    }, [q, VH]);
    if (index >= 0) await click(q, index, { after: 1.7 });
  }
  await hold(1.0);
  // Held on the last view to the target length
  while (target && frame < Math.round(target * TOUR_FPS)) await shoot();
  await context.close();
  const avg = Math.round(timings.reduce((a, b) => a + b, 0) / Math.max(1, timings.length));
  console.log(`  ${handle} ${kind}${frameDir ? '' : ' (dry run)'}: ${frame} frames, ${(frame / TOUR_FPS).toFixed(1)} s` +
    (frameDir ? ` (${avg} ms a frame)` : ''));
  return frame;
}

// The frames to the master: Lanczos to the final size, x264 CRF 12 (visually lossless)
// (held on its last frame to `frames`, should a squeezed tour still run a little long)
function master(frameDir, [w, h], frames, out) {
  execFileSync(ffmpeg, ['-y', '-v', 'error', '-framerate', String(TOUR_FPS), '-i', join(frameDir, '%05d.jpg'),
    '-vf', `scale=${w}:${h}:flags=lanczos,tpad=stop_mode=clone:stop=-1,trim=end_frame=${frames},format=yuv420p`, '-c:v', 'libx264', '-crf', '12', '-preset', 'medium',
    '-g', String(TOUR_FPS * 2), '-an', out], { stdio: 'inherit' });
}

const browser = await chromium.launch(launchOptions());
const onlyHandles = process.env.HANDLES ? process.env.HANDLES.split(',') : null;
try {
  for (const [handle] of casaHandles) {
    if (onlyHandles && !onlyHandles.includes(handle)) continue;
    console.log(handle);
    // Each tour's natural length, then both recorded to the longer one (at most MAX_SECONDS)
    const natural = {};
    for (const kind of Object.keys(KINDS)) natural[kind] = await tour(browser, handle, kind, null, 0);
    const target = Math.min(Math.max(...Object.values(natural)), MAX_SECONDS * TOUR_FPS) / TOUR_FPS;
    const dirs = {};
    const frames = {};
    for (const kind of Object.keys(KINDS)) {
      dirs[kind] = mkdtempSync(join(tmpdir(), `casa-tour-${handle}-${kind}-`));
      frames[kind] = await tour(browser, handle, kind, dirs[kind], target, natural[kind]);
    }
    const length = Math.max(...Object.values(frames));
    for (const kind of Object.keys(KINDS)) {
      master(dirs[kind], KINDS[kind].size, length, `${srcDir}${handle}-${kind}-tour.mp4`);
      rmSync(dirs[kind], { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
  server.close();
}

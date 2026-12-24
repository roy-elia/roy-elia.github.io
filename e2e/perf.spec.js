import { test, expect } from '@playwright/test';
import { createFrameMonitor } from '../app/components/dive/frame-monitor.js';

// Measured on main @ 4caaacb (before the device-dive work), at 1440×900 after network
// idle + 3 s, as request.sizes() body + headers. Source and method:
// .superpowers/sdd/2026-11-29-device-dive-demos/baseline-js.md
const BASELINE_JS_BYTES = 283_035;
// +23 KB: the 15 KB device-dive allowance, plus 2 KB (Dec 2026 device QA) for the demo
// shell's Esc handling in same-origin frames, mode-aware captions and the stage-size
// variables every demo sizes its frames by, plus 6 KB (Dec 2026, Roy's call) for React
// Router 7's runtime, ~7 KB gzip larger than Remix 2's, which buys prerendered HTML
// (phone first paint on Slow 4G ~1.6 s → ~0.6 s)
const JS_BUDGET_BYTES = BASELINE_JS_BYTES + 23 * 1024;

test.use({ viewport: { width: 1440, height: 900 } });

const device = (page, id) => page.locator(`[data-device-button="${id}"]`);

// Opens the home page with the dive probe on: each Model puts its dive handle on its
// container, so settle() can ask it whether the reveal has finished
async function openHome(page) {
  await page.addInitScript(() => {
    window.__diveProbe = true;
  });
  await page.goto('/');
}

// Scroll a device into view and let its model load and finish its reveal.
// The scroll runs in the page, not through locator.scrollIntoViewIfNeeded: that action
// first waits for two animation frames with the same box, and on a loaded machine
// software GL draws the device scene so slowly that frames land over a second apart.
// The box never moves; the action's budget just ran out before the second frame.
async function settle(page, id) {
  const button = device(page, id);
  // The first layout pass can remount the section (desktop vs. mobile order): retry
  await expect(async () => {
    await button.evaluate(el => el.scrollIntoView({ block: 'center' }), null, {
      timeout: 5000,
    });
    // Loaded, and every device's spring reveal is done: the handle's own readiness,
    // which is what the takeover checks before it dives
    const ready = await button
      .locator('[data-loaded="true"]')
      .evaluate(el => !!el.__diveHandle?.isReady(), null, { timeout: 5000 });
    expect(ready, 'the model loaded and finished its reveal').toBe(true);
  }).toPass();
  // Then the CSS side of the reveal (the model's fade-in, the category word's rise):
  // every finite animation or transition in the button has finished
  await button.evaluate(el =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map(animation => animation.finished.catch(() => {}))
    )
  );
  return button;
}

// Records every animation frame from the click until the demo is open. A frame counts
// as part of the dive from the first frame the dived canvas is pinned to the window,
// through the first frame the dialog reports 'open' (the handover's last frame).
// `stalls`: busy-loop the main thread for these many ms, one per frame, from the first
// frame after the dive's frame monitor starts, so it sees them as slow frames. The monitor
// starts only once the dive has drawn smooth frames (waitForSmoothFrames, added after this
// test): stalls before that are absorbed by the wait by design, so they must come after.
async function recordDiveFrames(page, stalls = []) {
  await page.evaluate(stalls => {
    window.__diveFrames = null;
    // The takeover reports each frame it feeds the monitor here (test probe)
    if (stalls.length) window.__takeoverProbe = { monitorTicks: [] };
    document.addEventListener(
      'click',
      () => {
        const frames = [];
        const tick = now => {
          const dialog = document.querySelector('[role=dialog]');
          const pinned = [...document.querySelectorAll('canvas')].some(
            canvas => getComputedStyle(canvas.parentElement).position === 'fixed'
          );
          const phase = dialog?.dataset.phase;
          frames.push({ now, pinned, phase, path: dialog?.dataset.path });
          const monitoring = (window.__takeoverProbe?.monitorTicks?.length ?? 0) > 0;
          if (pinned && monitoring && pending.length) {
            const until = performance.now() + pending.shift();
            while (performance.now() < until);
          }
          if (phase === 'open') window.__diveFrames = frames;
          else requestAnimationFrame(tick);
        };
        const pending = [...stalls];
        requestAnimationFrame(tick);
      },
      { capture: true, once: true }
    );
  }, stalls);
}

// Times the click to the dialog being open at full opacity, in the page, and notes
// the fallback attribute at that moment (it is cleared on close)
async function timeOpen(page) {
  await page.evaluate(() => {
    window.__shownAfter = null;
    document.addEventListener(
      'click',
      () => {
        const start = performance.now();
        const check = () => {
          const dialog = document.querySelector('[role=dialog]');
          if (
            dialog?.dataset.phase === 'open' &&
            getComputedStyle(dialog).opacity === '1'
          ) {
            window.__shownAfter = performance.now() - start;
            window.__fallbackAtOpen =
              document.documentElement.dataset.diveFallback ?? null;
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      },
      { capture: true, once: true }
    );
  });
}

async function readOpen(page) {
  await expect
    .poll(() => page.evaluate(() => window.__shownAfter), { timeout: 10_000 })
    .not.toBe(null);
  return page.evaluate(() => ({
    shownAfter: window.__shownAfter,
    fallback: window.__fallbackAtOpen,
    frames: window.__diveFrames,
  }));
}

// Replays the times the dive's frame monitor was fed (window.__takeoverProbe.monitorTicks)
// through the spec's rule: within the first 200 ms, 2 or more frames over 50 ms
function specSaysDrop(ticks) {
  const monitor = createFrameMonitor();
  for (const now of ticks) {
    if (monitor.tick(now) === 'drop') return true;
    if (monitor.done()) return false;
  }
  return false;
}

const gapList = frames =>
  frames
    .slice(1)
    .map(
      (frame, n) => `${(frame.now - frames[n].now).toFixed(0)}${frame.path?.[0] ?? '-'}`
    )
    .join(' ');

function diveGaps(frames) {
  const start = frames.findIndex(frame => frame.pinned);
  const end = frames.findIndex(frame => frame.phase === 'open');
  const gaps = [];
  for (let i = Math.max(start, 0) + 1; i <= end; i++)
    gaps.push(frames[i].now - frames[i - 1].now);
  return { start, gaps };
}

function p95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

// The smoothness threshold is enforced on the GPU. Headless Chromium's default is
// SwiftShader (software GL), which draws a full-window frame in 33-83 ms on this
// M1 whatever the code does; with these flags headless Chromium uses ANGLE on Metal.
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

test('dive is smooth on desktop', async ({ playwright, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  const browser = await playwright.chromium.launch({ args: GPU_ARGS });
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  const gl = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('webgl');
    const info = context?.getExtension('WEBGL_debug_renderer_info');
    return info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none';
  });
  testInfo.annotations.push({ type: 'gl', description: gl });
  console.log('gl', gl);
  test.skip(
    /SwiftShader|none/i.test(gl),
    `no GPU in this browser (${gl}): smoothness is only measured on a GPU`
  );
  await openHome(page);
  const button = await settle(page, 'iris');
  const dialog = page.getByRole('dialog');
  const results = [];
  // The first dive in a page load, then repeats: the first must be as smooth
  for (let run = 0; run < 3; run++) {
    await recordDiveFrames(page);
    await button.click();
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    // The recorder stores its frames on the first frame it sees 'open', which can land
    // just after the attribute does
    await expect
      .poll(() => page.evaluate(() => window.__diveFrames !== null))
      .toBe(true);
    const frames = await page.evaluate(() => window.__diveFrames);
    const fallback = await page.evaluate(
      () => document.documentElement.dataset.diveFallback
    );
    const { start, gaps } = diveGaps(frames);
    results.push({
      run: run === 0 ? 'first' : `repeat ${run}`,
      frames: gaps.length,
      p95: Number(p95(gaps).toFixed(1)),
      max: Number(Math.max(...gaps).toFixed(1)),
      fallback: fallback ?? null,
    });
    // It dived the whole way: no frame drop handed it to the 2D expand
    expect(start, 'the canvas was pinned for a dive').toBeGreaterThanOrEqual(0);
    expect(fallback).toBe(undefined);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(1500);
  }
  testInfo.annotations.push({
    type: 'dive frames',
    description: JSON.stringify(results),
  });
  console.log('dive frames', JSON.stringify(results));
  await browser.close();
  for (const result of results) expect(result.p95, result.run).toBeLessThan(20);
});

// What the spec guarantees at 4x: the open lands within 1200 ms, and the dive either
// fell back to the expand or, by the spec's own rule (applied to the frame times the
// monitor saw), did not stutter in its first 200 ms. At 4x on this M1 (software GL)
// both happen: the dive's first frame takes 83-117 ms, the next ones 33-50 ms.
test('throttled dive falls back or keeps up, and finishes', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await openHome(page);
  const button = await settle(page, 'iris');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await timeOpen(page);
  await recordDiveFrames(page);
  await page.evaluate(() => (window.__takeoverProbe = { monitorTicks: [] }));
  await button.click();
  const { shownAfter, fallback, frames } = await readOpen(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const ticks = await page.evaluate(() => window.__takeoverProbe.monitorTicks);
  expect(ticks.length, 'the frame monitor ran').toBeGreaterThan(1);
  const drop = specSaysDrop(ticks);
  const summary = `${shownAfter.toFixed(0)} ms, fallback ${fallback}, rule says ${
    drop ? 'drop' : 'ok'
  }; gaps ${gapList(frames)}`;
  testInfo.annotations.push({ type: 'throttled open', description: summary });
  console.log('throttled open', summary);
  expect(shownAfter).toBeLessThan(1200);
  // The dive falls back exactly when the spec's rule, replayed on the same ticks, drops
  if (drop) expect(fallback, 'the spec rule says drop, yet no fallback').toBe('fade');
  else expect(fallback, 'fell back, yet the spec rule says ok').not.toBe('fade');
});

test('a stalled dive falls back and finishes', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await openHome(page);
  const button = await settle(page, 'iris');
  await timeOpen(page);
  // Two 60 ms stalls on the dive's first frames: two frames over 50 ms in its first 200 ms
  await recordDiveFrames(page, [60, 60]);
  await button.click();
  const { shownAfter, fallback, frames } = await readOpen(page);
  const summary = `${shownAfter.toFixed(0)} ms, fallback ${fallback}; gaps ${gapList(
    frames
  )}`;
  testInfo.annotations.push({ type: 'stalled open', description: summary });
  console.log('stalled open', summary);
  expect(fallback).toBe('fade');
  expect(shownAfter).toBeLessThan(1200);
});

test('one scene renders while open', async ({ page }) => {
  // A model load on a loaded machine can take most of the default 30 s
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    window.__perfProbe = true;
  });
  await openHome(page);
  const button = await settle(page, 'iris');
  const counts = () => page.evaluate(() => ({ ...window.__renderCounts }));
  const grew = (a, b) => Object.keys(b).filter(id => (b[id] ?? 0) > (a[id] ?? 0));

  // The probe works: at rest on the page, the iris scene draws (its screen video)
  await expect.poll(async () => Object.keys(await counts()).length).toBeGreaterThan(0);

  const dialog = page.getByRole('dialog');
  // During the dive itself, one scene draws: the one diving
  const beforeDive = await counts();
  await button.click();
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  const atOpen = await counts();
  expect(grew(beforeDive, atOpen).length).toBeLessThanOrEqual(1);

  // And over a second with the demo open, at most one scene id increases
  await page.waitForTimeout(300);
  const before = await counts();
  await page.waitForTimeout(1000);
  const after = await counts();
  expect(grew(before, after).length).toBeLessThanOrEqual(1);
  expect(grew(before, after)).not.toContain('intro-sphere');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('render counts stay off in production without the probe', async ({ page }) => {
  // A model load on a loaded machine can take most of the default 30 s
  test.setTimeout(60_000);
  await openHome(page);
  await settle(page, 'iris');
  expect(await page.evaluate(() => window.__renderCounts)).toBe(undefined);
});

test('home first load does not fetch media', async ({ page }, testInfo) => {
  const requests = [];
  page.on('requestfinished', async request => {
    const sizes = await request.sizes().catch(() => null);
    requests.push({
      url: request.url(),
      type: request.resourceType(),
      bytes: sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0,
    });
  });
  // Started requests too, so a failed or unfinished media fetch still counts
  const started = [];
  page.on('request', request => started.push(request.url()));
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);

  // Once the intro has played and the page is idle, the first project's scene warms up
  // (project-summary.jsx sets __sceneWarmAt): only what started before that is first load
  const firstLoad = new Set(
    await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter(entry => entry.startTime < (window.__sceneWarmAt ?? Infinity))
        .map(entry => entry.name)
    )
  );
  const isFirstLoad = url => firstLoad.has(url) || !/^https?:/.test(url);
  started.splice(0, started.length, ...started.filter(isFirstLoad));
  requests.splice(0, requests.length, ...requests.filter(request => isFirstLoad(request.url)));

  const lazy = started.filter(url => /\/media\/|pdp-viewer/.test(url));
  expect(lazy).toEqual([]);
  const scripts = requests.filter(request => request.type === 'script');
  const js = scripts.reduce((sum, request) => sum + request.bytes, 0);
  const total = requests.reduce((sum, request) => sum + request.bytes, 0);
  const summary = `JS ${js} B in ${scripts.length} files (baseline ${BASELINE_JS_BYTES}, budget ${JS_BUDGET_BYTES}); total ${total} B in ${requests.length} requests`;
  testInfo.annotations.push({ type: 'first load', description: summary });
  console.log('first load', summary);
  expect(js).toBeLessThanOrEqual(JS_BUDGET_BYTES);
});

test('the first project warms up while the visitor reads the intro', async ({ page }) => {
  // A visitor who scrolls fast, or takes the Projects link, should find the first
  // project's devices ready instead of waiting on the 3D code, models and stills
  test.setTimeout(90_000);
  await page.goto('/');
  // No scroll at all: the warm-up starts once the intro has played and the page is idle
  await expect(page.locator('#project-1 [data-devices-ready]')).toHaveCount(1, {
    timeout: 30_000,
  });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => typeof window.__sceneWarmAt)).toBe('number');
});

// Home transfer before the visitor does anything (no scroll, key or touch), at 1440x900:
// the page, its code, the intro and the first sections' warmed 3D scenes. Measured on the
// production build at 1.90 MB (2026-12-06, after the screen recordings and posters were
// held back until the visitor engages; they had brought it to ~10 MB). The warmed scenes'
// sharp stills still account for ~1.1 MB of it (routes/home/project-summary.jsx prefetches
// them); this budget leaves ~15% headroom and should be lowered once that goes.
const HOME_IDLE_BUDGET_BYTES = 1_000_000;

// Every request the page makes: started URLs, and finished ones with their transferred size
async function recordRequests(page) {
  const requests = [];
  page.on('requestfinished', async request => {
    const sizes = await request.sizes().catch(() => null);
    requests.push({
      url: request.url(),
      bytes: sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0,
    });
  });
  const started = [];
  page.on('request', request => started.push(request.url()));
  return { requests, started };
}

test('home fetches no screen recordings until the visitor scrolls', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const { requests, started } = await recordRequests(page);
  // settle() below reads the dive handle the probe exposes
  await page.addInitScript(() => {
    window.__diveProbe = true;
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  // Past the first project's warm-up (~3-5 s after load), still without any engagement
  await page.waitForTimeout(8000);
  const media = started.filter(url => /\.(mp4|webm)(\?|$)|\/media\/[^/]+\.jpg/.test(url));
  expect(media, 'screen recordings or their posters before any engagement').toEqual([]);
  const total = requests.reduce((sum, request) => sum + request.bytes, 0);
  const summary = `${total} B in ${requests.length} requests (budget ${HOME_IDLE_BUDGET_BYTES})`;
  testInfo.annotations.push({ type: 'home before interaction', description: summary });
  console.log('home before interaction', summary);
  expect(total).toBeLessThanOrEqual(HOME_IDLE_BUDGET_BYTES);

  // Scrolled to: the first project's recordings do load (the gate opens)
  await settle(page, 'casa');
  await expect
    .poll(() => started.some(url => /\/media\/casa-laptop[^/]*\.mp4/.test(url)), {
      timeout: 20_000,
    })
    .toBe(true);
});

test('a demo page loads none of the home page CSS', async ({ page }) => {
  const started = [];
  page.on('request', request => started.push(new URL(request.url()).pathname));
  // The server without the SPA rewrite: it serves demo/casa/index.html as GitHub Pages
  // does (`serve -s` answers every path with the home page's index.html)
  const base = process.env.BASE_URL || `http://localhost:${process.env.PORT2 || 4174}`;
  await page.goto(`${base}/demo/casa/`, { waitUntil: 'load' });
  const { home, root } = await page.evaluate(() => ({
    home: window.__reactRouterManifest.routes['routes/home'].css,
    root: window.__reactRouterManifest.routes.root.css,
  }));
  // Shared stylesheets (the root's, and ones the demo route lists too) may load
  const demo = await page.evaluate(() => window.__reactRouterManifest.routes['routes/demo.$id'].css);
  const homeOnly = home.filter(href => !root.includes(href) && !demo.includes(href));
  expect(homeOnly.length, 'the home route has CSS of its own').toBeGreaterThan(0);
  expect(started.filter(path => homeOnly.includes(path))).toEqual([]);
});

// Cloudflare and browsers cache /media/ by full address: one without its version
// (app/media-url.js) would keep showing an old clip after a deploy changed it
test('every media request carries its file version', async ({ page }) => {
  test.setTimeout(90_000);
  const urls = [];
  page.on('request', request => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith('/media/')) urls.push(pathname + search);
  });
  await page.goto('/');
  for (const n of [1, 2, 3, 4]) {
    const seen = urls.length;
    await page.locator(`#project-${n}`).scrollIntoViewIfNeeded();
    await expect.poll(() => urls.length, { timeout: 20_000 }).toBeGreaterThan(seen);
  }
  for (const id of ['casa', 'pipeline', 'mais', 'iris', 'clipper']) {
    await page.goto(`/demo/${id}`);
    await page.waitForLoadState('load');
    await page.waitForTimeout(1000);
  }
  expect(urls.filter(url => !/\?v=[0-9a-f]{8}$/.test(url))).toEqual([]);
});

// Its canvas is taller than its picture: below that it drew nothing, 60 times a second
for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['laptop', { width: 1440, height: 900 }]]) {
  test(`the intro sphere stops once it has left the screen (${name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      window.__perfProbe = true;
    });
    await page.goto('/');
    const drawn = async () => {
      const count = () => page.evaluate(() => window.__renderCounts?.['intro-sphere'] ?? 0);
      const before = await count();
      await page.waitForTimeout(500);
      return (await count()) - before;
    };
    await expect.poll(drawn, { timeout: 15000 }).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo({ top: window.innerHeight, behavior: 'instant' }));
    await page.waitForTimeout(400);
    expect(await drawn()).toBe(0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(drawn).toBeGreaterThan(0);
  });
}

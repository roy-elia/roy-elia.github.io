import { expect, test } from '@playwright/test';

// The visitor reaches for the demo: the pointer moves over the laptop once its page is up
// (one left resting where a click opened the demo does not count)
async function reachFor(page, scope = page) {
  const laptop = scope.locator('[data-frame="laptop"]');
  // The store's page loads only when asked for (the demo opens on its stills)
  await scope.getByRole('button', { name: 'Scroll it yourself' }).click();
  await expect(laptop.locator('[data-loaded="true"]')).toBeVisible({ timeout: 30_000 });
  const box = await laptop.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2 + 12, { steps: 3 });
}


const pages = [
  ['Phoenix Floor Lamp', 'https://casadilumo.com/products/phoenix-floor-lamp'],
  ['Apōllō Floor Lamp', 'https://casadilumo.com/products/apollo-floor-lamp'],
  ['Infinity Cube', 'https://casadilumo.com/products/infinity-cube'],
  ['Infinity OctaMirror', 'https://casadilumo.com/products/infinity-octamirror'],
  ['Calini Coffee Table', 'https://casadilumo.com/products/calini-coffee-table'],
];

const LINK = 'Open on casadilumo.com';

// The live pages pull the theme from the store's CDN: keep the tests off the network
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(casadilumo\.com|shopify\.com|vitals\.app|judge\.me)\//, route =>
    route.abort()
  );
});

// Scroll position of a live frame's page as a share of its scrollable range
const ratio = frame =>
  frame.evaluate(iframe => {
    const el = iframe.contentDocument?.scrollingElement;
    if (!el || iframe.closest('[data-loaded]')?.dataset.loaded !== 'true') return -1;
    const max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : -1;
  });

// The store section at a live frame's reading line, and how far through it the line is
const reading = frame =>
  frame.evaluate(iframe => {
    const win = iframe.contentWindow;
    const line = win.document.scrollingElement.clientHeight * 0.4;
    const el = [...win.document.querySelectorAll('[id^="shopify-section"]')].find(item => {
      const box = item.getBoundingClientRect();
      return win.getComputedStyle(item).position !== 'sticky' && box.top <= line && box.bottom > line;
    });
    if (!el) return {};
    const box = el.getBoundingClientRect();
    return { id: el.id, share: (line - box.top) / box.height };
  });

test('five chips with exact names', async ({ page }) => {
  await page.goto('/demo/casa');
  const tabs = page.getByRole('tablist').getByRole('tab');
  await expect(tabs).toHaveText(pages.map(([name]) => name));
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
});

test('links point at the exact URLs', async ({ page }) => {
  await page.goto('/demo/casa');
  for (const [name, url] of pages) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const link = page.getByRole('link', { name: LINK });
    await expect(link).toHaveAttribute('href', url);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  }
});

test('the live pages scroll in sync', async ({ page }) => {
  await page.goto('/demo/casa');
  const laptop = page.locator('[data-frame="laptop"] iframe');
  const phone = page.locator('[data-frame="phone"] iframe');
  // Asking for the live pages starts the laptop's; the pointer over the demo starts the phone's
  await reachFor(page);
  await expect.poll(() => ratio(laptop), { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
  await expect.poll(() => ratio(phone), { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
  // A visitor's own scroll first: it also ends the scroll cue's one-time dip
  const box = await laptop.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 200);
  await expect(page.locator('[data-scroll-cue]')).toHaveCount(0);
  // To the middle of a section (with the store's styles off, the header alone is half the page)
  await laptop.evaluate(iframe => {
    const box = iframe.contentDocument.querySelector('[id*="casa_pdp_arms"]').getBoundingClientRect();
    iframe.contentWindow.scrollBy({ top: box.top + box.height / 2 - 360, behavior: 'instant' });
  });
  // The phone shows the laptop's section, as far through it, also while either page is
  // still growing as its images arrive (0.4: section-sync.js READING_LINE)
  await expect
    .poll(async () => {
      const [l, p] = [await reading(laptop), await reading(phone)];
      return l.id?.includes('casa_pdp_arms') && l.id === p.id ? Math.abs(p.share - l.share) : 1;
    })
    .toBeLessThanOrEqual(0.03);
});

test("the phone's live page waits until the visitor reaches for the demo", async ({ page }) => {
  await page.goto('/demo/casa');
  // The visitor asks for the live pages but never points at the demo: the laptop runs live,
  // the phone shows its still of the same first screen and boots no second store page
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(0);
  await page.getByRole('button', { name: 'Scroll it yourself' }).click();
  await expect(page.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(3000);
  await expect(page.locator('[data-frame="phone"] iframe')).toHaveCount(0);
  await expect(page.locator('[data-frame="phone"] img[aria-hidden="true"]').first()).toBeVisible();
  // A pointer over the demo starts it
  await reachFor(page);
  await expect(page.locator('[data-frame="phone"] iframe')).toHaveCount(1);
  await expect(page.locator('[data-frame="phone"] [data-loaded="true"]')).toBeVisible({
    timeout: 20_000,
  });
});

test('live mode runs the saved store pages in both frames', async ({ page }) => {
  await page.goto('/demo/casa');
  await expect(page.getByRole('button', { name: 'Scroll it yourself' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  // The phone's live page starts once the visitor reaches for the demo
  await reachFor(page);
  const frames = page.locator('[data-frame] iframe');
  await expect(frames).toHaveCount(2);
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveAttribute(
    'src',
    /\/casa-live\/phoenix-floor-lamp\.html$/
  );
  // Each page runs at its real width (desktop 1440, phone 390) and is scaled to fit
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveAttribute('width', '1440');
  await expect(page.locator('[data-frame="phone"] iframe')).toHaveAttribute('width', '390');
  await page.getByRole('tab', { name: 'Apōllō Floor Lamp' }).click();
  await expect(page.locator('[data-frame="phone"] iframe')).toHaveAttribute(
    'src',
    /\/casa-live\/apollo-floor-lamp\.html$/
  );
});

// Started together, the live page's ~100 store images starved its first-screen still and
// the screens stayed empty for seconds (WebKit, on a busy connection)
test('a live page starts loading only once its first-screen still is in', async ({
  page,
}) => {
  let foldServed = 0;
  let liveRequested = 0;
  await page.route(/\/media\/casa\/phoenix-floor-lamp-desktop-fold\.webp\?/, async route => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    foldServed = Date.now();
    await route.continue();
  });
  page.on('request', request => {
    if (!liveRequested && /\/casa-live\/phoenix-floor-lamp\.html$/.test(request.url())) {
      liveRequested = Date.now();
    }
  });
  await page.goto('/demo/casa');
  const poster = page.locator('[data-frame="laptop"] [data-loaded] > img[src*="-fold.webp"]');
  await expect(poster).toHaveCount(1);
  await expect
    .poll(() => poster.evaluate(img => img.complete && img.naturalWidth > 0))
    .toBe(true);
  // Nothing of the store is fetched until the visitor asks for it
  expect(liveRequested).toBe(0);
  await page.getByRole('button', { name: 'Scroll it yourself' }).click();
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(1);
  await expect.poll(() => liveRequested).toBeGreaterThan(0);
  expect(liveRequested).toBeGreaterThanOrEqual(foldServed);
});

test('watch mode plays both', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  await expect(page.getByRole('button', { name: 'Watch a tour' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  const videos = page.locator('[data-frame] video');
  await expect(videos).toHaveCount(2);
  await expect
    .poll(
      () =>
        videos.evaluateAll(
          list => list.filter(v => !v.paused && v.currentTime > 0).length
        ),
      {
        timeout: 10_000,
      }
    )
    .toBe(2);
  for (const video of await videos.all()) {
    expect(await video.evaluate(v => v.muted && v.loop && v.playsInline)).toBe(true);
  }
});

test('arrow keys switch pages', async ({ page }) => {
  await page.goto('/demo/casa');
  const last = page.getByRole('tab', { name: 'Calini Coffee Table' });
  await last.click();
  await page.keyboard.press('ArrowRight');
  const first = page.getByRole('tab', { name: 'Phoenix Floor Lamp' });
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(last).toHaveAttribute('aria-selected', 'true');
});

test('two views, each saying what it is', async ({ page }) => {
  await page.goto('/demo/casa');
  const views = page.getByRole('group', { name: 'View' }).getByRole('button');
  await expect(views).toHaveText(['Scroll it yourself', 'Watch a tour']);
  const hint = page.locator('[data-mode-hint]');
  await expect(views.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(hint).toContainText('store page itself');
  await views.last().click();
  await expect(views.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(hint).toContainText('guided tour');
});

test('a scroll cue sits over the live page until the visitor scrolls it', async ({ page }) => {
  await page.goto('/demo/casa');
  const cues = page.locator('[data-scroll-cue]');
  await expect(cues).toHaveCount(2, { timeout: 20_000 });
  // It lets the pointer through to the page under it
  await expect(cues.first()).toHaveCSS('pointer-events', 'none');
  const laptop = await page.locator('[data-frame="laptop"] [data-frame-screen]').boundingBox();
  await page.mouse.move(laptop.x + laptop.width / 2, laptop.y + laptop.height / 2);
  await page.mouse.wheel(0, 300);
  await expect(cues).toHaveCount(0);
  // Gone for good in this viewer, on the next page too
  await page.getByRole('tab', { name: 'Infinity Cube' }).click();
  await expect(page.locator('[data-frame="laptop"] [data-loaded="true"]')).toHaveCount(1, {
    timeout: 20_000,
  });
  await expect(cues).toHaveCount(0);
});

test('no scroll cue over the recordings', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  await expect(page.locator('[data-frame] video')).toHaveCount(2);
  await page.waitForTimeout(1000);
  await expect(page.locator('[data-scroll-cue]')).toHaveCount(0);
});

test('missing recording', async ({ page }) => {
  await page.route(/infinity-cube-desktop\.(mp4|webm)\?/, route => route.fulfill({ status: 404 }));
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  await page.getByRole('tab', { name: 'Infinity Cube' }).click();
  await expect(
    page.locator('[data-frame="laptop"]').getByText('Preview unavailable')
  ).toBeVisible();
  await expect(
    page.locator('[data-frame="phone"]').getByText('Preview unavailable')
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: LINK })).toHaveAttribute(
    'href',
    'https://casadilumo.com/products/infinity-cube'
  );
});

test('no note text when note is null', async ({ page }) => {
  await page.goto('/demo/casa');
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page.locator('[data-note]')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('one device at a time, with a switch, and Next within reach', async ({ page }) => {
    await page.goto('/demo/casa');
    // The phone is the default; the laptop is one tap away
    await expect(page.locator('[data-frame="phone"]')).toHaveCount(1);
    await expect(page.locator('[data-frame="laptop"]')).toHaveCount(0);
    const phone = await page.locator('[data-frame="phone"]').boundingBox();
    expect(phone.x).toBeGreaterThanOrEqual(0);
    expect(phone.x + phone.width).toBeLessThanOrEqual(375);
    // The way out and the next product are on the first screen
    const link = await page.getByRole('link', { name: LINK }).boundingBox();
    const next = await page.locator('button', { hasText: /^Next:/ }).boundingBox();
    expect(link.y + link.height).toBeLessThanOrEqual(812);
    expect(next.y + next.height).toBeLessThanOrEqual(812);
    await page.getByRole('group', { name: 'Device' }).getByRole('button', { name: 'Laptop' }).click();
    await expect(page.locator('[data-frame="laptop"]')).toHaveCount(1);
    await expect(page.locator('[data-frame="phone"]')).toHaveCount(0);
    const laptop = await page.locator('[data-frame="laptop"]').boundingBox();
    expect(laptop.x + laptop.width).toBeLessThanOrEqual(375);
  });

  test('the controls and the caption stay put when the device changes', async ({ page }) => {
    await page.goto('/demo/casa');
    await expect(page.locator('[data-frame="phone"]')).toHaveCount(1);
    const places = async () => {
      const tops = [];
      for (const item of [
        page.getByRole('tab').first(),
        page.getByRole('group', { name: 'Device' }),
        page.getByRole('link', { name: LINK }),
      ])
        tops.push((await item.boundingBox()).y);
      return tops;
    };
    const before = await places();
    await page.getByRole('group', { name: 'Device' }).getByRole('button', { name: 'Laptop' }).click();
    await expect(page.locator('[data-frame="laptop"]')).toHaveCount(1);
    const after = await places();
    after.forEach((top, i) => expect(Math.abs(top - before[i])).toBeLessThan(1));
  });
});

test('watch mode pulls a drifting phone clip back in line', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  const videos = page.locator('[data-frame] video');
  await expect
    .poll(() => videos.evaluateAll(list => list.filter(v => !v.paused && v.currentTime > 0).length), {
      timeout: 10_000,
    })
    .toBe(2);
  // A phone clip that runs 25% fast drifts ~0.25 s a second, as clips of different lengths
  // do over a loop. No seek: a seek fires `playing`, which re-aligned even before the fix.
  await videos.nth(1).evaluate(v => (v.playbackRate = 1.25));
  await page.waitForTimeout(4000);
  const gap = await videos.evaluateAll(([laptop, phone]) => ({
    gap: Math.abs(phone.currentTime - laptop.currentTime),
    laptop: laptop.duration,
    phone: phone.duration,
  }));
  console.log('clip drift', JSON.stringify(gap));
  expect(gap.gap).toBeLessThan(0.45);
});

test('watch mode shows a placeholder for a missing recording', async ({ page }) => {
  await page.route(/infinity-cube-desktop\.(mp4|webm)\?/, route => route.fulfill({ status: 404 }));
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  await page.getByRole('tab', { name: 'Infinity Cube' }).click();
  await expect(
    page.locator('[data-frame="laptop"]').getByText('Preview unavailable')
  ).toBeVisible();
  await expect(page.locator('[data-frame="phone"] video')).toHaveCount(1);
  await expect(page.getByRole('link', { name: LINK })).toHaveAttribute(
    'href',
    'https://casadilumo.com/products/infinity-cube'
  );
  // The chips keep working
  await page.getByRole('tab', { name: 'Calini Coffee Table' }).click();
  await expect(page.locator('[data-frame="laptop"] video')).toHaveCount(1);
  await expect(page.getByRole('link', { name: LINK })).toHaveAttribute(
    'href',
    'https://casadilumo.com/products/calini-coffee-table'
  );
});

test('the tabpanel is focusable in watch mode, and not in scroll mode', async ({ page }) => {
  await page.goto('/demo/casa');
  const panel = page.getByRole('tabpanel');
  // Scroll mode: the frames themselves are the panel's focusable content
  await expect(panel).not.toHaveAttribute('tabindex', /.*/);
  await page.getByRole('button', { name: 'Watch a tour' }).click();
  await expect(panel).toHaveAttribute('tabindex', '0');
  // The panel comes after the Scroll / Watch toggle in tab order
  await page.getByRole('button', { name: 'Watch a tour' }).focus();
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
});

test('the phone notch sits in a status bar above the page, not over it', async ({ page }) => {
  await page.goto('/demo/casa');
  const screen = page.locator('[data-frame="phone"] [data-frame-screen]');
  const bar = await screen.evaluate(el => parseFloat(getComputedStyle(el).borderTopWidth));
  const notch = await page
    .locator('[data-frame="phone"] [class*="bezel"]')
    .evaluate(el => {
      const style = getComputedStyle(el, '::before');
      return parseFloat(style.top) + parseFloat(style.height) - parseFloat(getComputedStyle(el).paddingTop);
    });
  expect(bar).toBeGreaterThan(0);
  expect(notch).toBeLessThanOrEqual(bar);
});

test('the page ends square above Safari’s bottom bar, clear of the round corners', async ({
  page,
}) => {
  await page.goto('/demo/casa');
  const screen = page.locator('[data-frame="phone"] [data-frame-screen]');
  const { bar, radius } = await screen.evaluate(el => {
    const style = getComputedStyle(el);
    return {
      bar: parseFloat(style.borderBottomWidth),
      radius: parseFloat(style.borderBottomLeftRadius),
    };
  });
  // As tall as the corner's curve, so the page's own corners stay square (the border
  // snaps to whole pixels: up to one less)
  expect(bar).toBeGreaterThanOrEqual(radius - 1);
  await expect(page.locator('[data-frame="phone"]')).toContainText('casadilumo.com');
});

test('the page scrolls at once, before the live page has loaded', async ({ page }) => {
  // Hold the live pages back: the still of each page is all there is
  await page.route(/\/casa-live\/.*\.html$/, () => {});
  await page.goto('/demo/casa');
  const stills = page.locator('[data-page-still]');
  await expect(stills).toHaveCount(2);
  await expect(page.locator('[data-scroll-cue]')).toHaveCount(2);
  const phone = await page.locator('[data-frame="phone"] [data-frame-screen]').boundingBox();
  await page.mouse.move(phone.x + phone.width / 2, phone.y + phone.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => stills.last().evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  // The laptop's follows, and the cue has done its job
  await expect.poll(() => stills.first().evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('[data-scroll-cue]')).toHaveCount(0);
});

test("the laptop's live page waits until asked for, not started by the opening dip", async ({ page }) => {
  const requested = [];
  page.on('request', request => {
    if (/\/casa-live\/.*\.html$/.test(request.url())) requested.push(Date.now());
  });
  await page.goto('/demo/casa');
  const still = page.locator('[data-frame="laptop"] [data-page-still]');
  // The dip moves the laptop's still while its live page has not been asked for
  await expect.poll(() => still.evaluate(el => el.scrollTop), { timeout: 10_000 }).toBeGreaterThan(50);
  expect(requested).toHaveLength(0);
  // Back at the top the page is still a picture: the dip never starts the live page
  await expect.poll(() => still.evaluate(el => el.scrollTop), { timeout: 10_000 }).toBeLessThan(5);
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(0);
  expect(requested).toHaveLength(0);
  // Asking for it starts it
  await page.getByRole('button', { name: 'Scroll it yourself' }).click();
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(1, { timeout: 10_000 });
});

test("a visitor's scroll starts the laptop's live page once it rests", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/demo/casa');
  await expect(page.locator('[data-page-still]')).toHaveCount(2);
  const laptop = await page.locator('[data-frame="laptop"] [data-frame-screen]').boundingBox();
  await page.mouse.move(laptop.x + laptop.width / 2, laptop.y + laptop.height / 2);
  await page.mouse.wheel(0, 300);
  // Not while the wheel is still going, but soon after it stops
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(0);
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCount(1, { timeout: 3_000 });
});

test('near the end of a page the next arrow asks, and nothing covers the page', async ({ page }) => {
  await page.route(/\/casa-live\/.*\.html$/, () => {});
  await page.goto('/demo/casa');
  const still = page.locator('[data-frame="laptop"] [data-page-still]');
  await still.evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
  // The next arrow and the Next button ask, until the visitor moves on
  const next = page.locator('[data-side="next"]');
  await expect(next).toHaveAttribute('data-attention', 'true');
  await expect(page.locator('button', { hasText: /^Next:/ })).toHaveAttribute('data-attention', 'true');
  await expect(page.locator('[data-frame-screen] button')).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('tab', { name: 'Apōllō Floor Lamp' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(page.locator('[data-attention]')).toHaveCount(0);
});

test('a live page fades in over its still, which stays opaque', async ({ page }) => {
  await page.goto('/demo/casa');
  await expect(page.locator('[data-frame="laptop"] [data-page-still]')).toHaveCount(1);
  // Each frame of the change: how much of the dark glass shows through the two pictures
  await page.evaluate(() => {
    window.through = [];
    const box = document.querySelector('[data-frame="laptop"] [data-loaded]');
    const step = () => {
      const live = box.querySelector('iframe');
      const fold = box.querySelector('img[data-fold]');
      if (live && box.dataset.loaded === 'true') {
        const [a, b] = [live, fold].map(el => Number(getComputedStyle(el).opacity));
        window.through.push((1 - a) * (1 - b));
      }
      requestAnimationFrame(step);
    };
    step();
  });
  await page.getByRole('button', { name: 'Scroll it yourself' }).click();
  await expect(page.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-frame="laptop"] iframe')).toHaveCSS('opacity', '1');
  // The still goes once it is covered
  await expect(page.locator('[data-frame="laptop"] [data-page-still]')).toHaveCount(0);
  const through = await page.evaluate(() => window.through);
  expect(through.length).toBeGreaterThan(0);
  expect(Math.max(...through)).toBeLessThan(0.02);
});

test.describe('a product switch', () => {
  const layers = page => page.locator('[data-frame="laptop"] [data-slide]');

  test('the old page stays until the new still is in, then the two slide', async ({ page }) => {
    let release;
    const held = new Promise(resolve => (release = resolve));
    await page.route(/infinity-cube-desktop-fold\.webp/, async route => {
      await held;
      await route.continue();
    });
    await page.goto('/demo/casa');
    await expect(page.locator('[data-page-still]')).toHaveCount(2);
    await page.evaluate(() => {
      window.moved = [];
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('[data-slide][data-moving]'))
          window.moved.push(`${el.closest('[data-frame]').dataset.frame} ${el.dataset.slide}`);
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await page.getByRole('tab', { name: 'Infinity Cube' }).click();
    const screen = await page.locator('[data-frame="laptop"] [data-frame-screen]').boundingBox();
    const [old, fresh] = [layers(page).first(), layers(page).last()];
    await expect(old).toHaveAttribute('data-slide', 'out');
    expect((await old.boundingBox()).x).toBeCloseTo(screen.x, 0);
    expect((await fresh.boundingBox()).x).toBeGreaterThanOrEqual(screen.x + screen.width - 1);
    release();
    await expect(layers(page)).toHaveCount(0);
    expect([...new Set(await page.evaluate(() => window.moved))].sort()).toEqual([
      'laptop in',
      'laptop out',
      'phone in',
      'phone out',
    ]);
    await expect(page.locator('[data-frame="laptop"] img[data-fold]')).toHaveAttribute(
      'src',
      /infinity-cube-desktop-fold/
    );
  });

  test('a still that never comes holds the old page for a moment only', async ({ page }) => {
    await page.route(/infinity-cube-desktop-fold\.webp/, () => {});
    await page.goto('/demo/casa');
    await expect(page.locator('[data-page-still]')).toHaveCount(2);
    await page.getByRole('tab', { name: 'Infinity Cube' }).click();
    await expect(layers(page)).toHaveCount(2);
    await expect(layers(page)).toHaveCount(0, { timeout: 5000 });
  });

  test('quick switches end on the last page picked, with one page in each screen', async ({ page }) => {
    await page.goto('/demo/casa');
    const next = page.locator('[data-side="next"]');
    for (let i = 0; i < 3; i++) await next.click();
    await expect(page.locator('[data-slide]')).toHaveCount(0);
    const folds = page.locator('img[data-fold]');
    await expect(folds).toHaveCount(2);
    await expect(folds.first()).toHaveAttribute('src', /infinity-octamirror/);
  });

  test('reduced motion swaps the pages without moving them', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/casa');
    await expect(page.locator('[data-page-still]')).toHaveCount(2);
    await page.evaluate(() => {
      window.moved = 0;
      new MutationObserver(() => {
        window.moved += document.querySelectorAll('[data-moving]').length;
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await page.getByRole('tab', { name: 'Infinity Cube' }).click();
    await expect(page.locator('[data-frame="laptop"] img[data-fold]')).toHaveCount(1);
    await expect(page.locator('[data-frame="laptop"] img[data-fold]')).toHaveAttribute(
      'src',
      /infinity-cube/
    );
    expect(await page.evaluate(() => window.moved)).toBe(0);
  });
});

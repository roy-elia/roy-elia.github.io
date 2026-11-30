import { expect, test } from '@playwright/test';

const pages = [
  ['Phoenix Floor Lamp', 'https://casadilumo.com/products/phoenix-floor-lamp'],
  ['Apōllō Floor Lamp', 'https://casadilumo.com/products/apollo-floor-lamp'],
  ['Infinity Cube', 'https://casadilumo.com/products/infinity-cube'],
  ['Infinity OctaMirror', 'https://casadilumo.com/products/infinity-octamirror'],
  ['Calini Coffee Table', 'https://casadilumo.com/products/calini-coffee-table'],
];

const LINK = 'Open on casadilumo.com ↗';

// The live pages pull the theme from the store's CDN: keep the tests off the network
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(casadilumo\.com|shopify\.com|vitals\.app|judge\.me)\//, route =>
    route.abort()
  );
});

// The static captures live behind the Snapshot toggle; Live is the default
const openSnapshot = async page => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Snapshot' }).click();
  await expect(page.getByRole('button', { name: 'Snapshot' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
};

// Scroll position of a frame as a share of its scrollable range
const ratio = frame =>
  frame.evaluate(el => {
    const max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : -1;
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

test('scroll stays in sync', async ({ page }) => {
  await openSnapshot(page);
  const laptop = page.locator('[data-frame="laptop"] [data-scroller]');
  const phone = page.locator('[data-frame="phone"] [data-scroller]');
  await expect.poll(() => ratio(laptop)).toBeGreaterThanOrEqual(0);
  await expect.poll(() => ratio(phone)).toBeGreaterThanOrEqual(0);
  await laptop.evaluate(el => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.5;
  });
  await expect
    .poll(async () => Math.abs((await ratio(phone)) - 0.5))
    .toBeLessThanOrEqual(0.03);
  // And back the other way
  await phone.evaluate(el => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.2;
  });
  await expect
    .poll(async () => Math.abs((await ratio(laptop)) - 0.2))
    .toBeLessThanOrEqual(0.03);
});

test('live mode runs the saved store pages in both frames', async ({ page }) => {
  await page.goto('/demo/casa');
  await expect(page.getByRole('button', { name: 'Live' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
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

test('watch mode plays both', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch' }).click();
  await expect(page.getByRole('button', { name: 'Watch' })).toHaveAttribute(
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

test('missing capture', async ({ page }) => {
  await page.route(/infinity-cube-desktop-capture(-720)?\.jpg$/, route =>
    route.fulfill({ status: 404 })
  );
  await openSnapshot(page);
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

test('only the current and next page captures load', async ({ page }) => {
  const requested = new Set();
  page.on('request', req => {
    const match = req.url().match(/\/media\/casa\/([^/?]+-capture(?:-720)?\.jpg)/);
    if (match) requested.add(match[1]);
  });
  await openSnapshot(page);
  const shown = page.locator('[data-frame] img');
  await expect(shown).toHaveCount(2);
  for (const img of await shown.all()) {
    await expect(img).toHaveAttribute('loading', 'eager');
    await expect(img).toHaveAttribute('decoding', 'async');
  }
  // The default 1280 x 720 window shows a laptop screen about 670 px wide: the 720 px variant
  const expected = [
    'apollo-floor-lamp-desktop-capture-720.jpg',
    'apollo-floor-lamp-mobile-capture.jpg',
    'phoenix-floor-lamp-desktop-capture-720.jpg',
    'phoenix-floor-lamp-mobile-capture.jpg',
  ];
  await expect.poll(() => [...requested].sort()).toEqual(expected);
  await page.waitForTimeout(500);
  expect([...requested].sort()).toEqual(expected);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('frames stack', async ({ page }) => {
    await page.goto('/demo/casa');
    const laptop = await page.locator('[data-frame="laptop"]').boundingBox();
    const phone = await page.locator('[data-frame="phone"]').boundingBox();
    expect(phone.y).toBeGreaterThanOrEqual(laptop.y + laptop.height - 1);
    expect(laptop.x + laptop.width).toBeLessThanOrEqual(375);
  });
});

// Collects the capture files the page asks for
const captureRequests = page => {
  const requested = new Set();
  page.on('request', req => {
    const match = req.url().match(/\/media\/casa\/([^/?]+-capture(?:-720)?\.jpg)/);
    if (match) requested.add(match[1]);
  });
  return requested;
};

test.describe('on a 3x phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3 });

  test('the laptop frame decodes the 720 px capture, never the 1440 px one', async ({ page }) => {
    const requested = captureRequests(page);
    await openSnapshot(page);
    const laptop = page.locator('[data-frame="laptop"] img');
    // currentSrc: naturalWidth of a srcset `w` candidate is scaled by its density
    await expect.poll(() => laptop.evaluate(img => img.complete && img.currentSrc)).toMatch(
      /phoenix-floor-lamp-desktop-capture-720\.jpg$/
    );
    await expect
      .poll(() => [...requested].sort())
      .toEqual([
        'apollo-floor-lamp-desktop-capture-720.jpg',
        'apollo-floor-lamp-mobile-capture.jpg',
        'phoenix-floor-lamp-desktop-capture-720.jpg',
        'phoenix-floor-lamp-mobile-capture.jpg',
      ]);
  });
});

test.describe('on a large 2x screen', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });

  test('the laptop frame decodes the full 1440 px capture', async ({ page }) => {
    await openSnapshot(page);
    const laptop = page.locator('[data-frame="laptop"] img');
    await expect.poll(() => laptop.evaluate(img => img.complete && img.currentSrc)).toMatch(
      /phoenix-floor-lamp-desktop-capture\.jpg$/
    );
  });
});

test('watch mode pulls a drifting phone clip back in line', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch' }).click();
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
  await page.route(/infinity-cube-desktop\.(mp4|webm)$/, route => route.fulfill({ status: 404 }));
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Watch' }).click();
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
  await page.getByRole('button', { name: 'Watch' }).click();
  await expect(panel).toHaveAttribute('tabindex', '0');
  // The panel comes after the Scroll / Watch toggle in tab order
  await page.getByRole('button', { name: 'Watch' }).focus();
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
});

test('the capture layout does not depend on :has()', async ({ page }) => {
  await page.goto('/demo/casa');
  await openSnapshot(page);
  const picture = page.locator('[data-frame="laptop"] picture');
  await expect(picture).toHaveCount(1);
  expect(await picture.evaluate(el => getComputedStyle(el).display)).toBe('contents');
  // No rule that styles the <picture> may need :has (Firefox before 121 drops it)
  const hasRules = await page.evaluate(() => {
    const found = [];
    const walk = rules => {
      for (const rule of rules) {
        if (rule.cssRules) walk(rule.cssRules);
        if (rule.selectorText?.includes(':has(') && rule.selectorText.includes('picture')) {
          found.push(rule.selectorText);
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try {
        walk(sheet.cssRules);
      } catch {
        // cross-origin sheet
      }
    }
    return found;
  });
  expect(hasRules).toEqual([]);
});

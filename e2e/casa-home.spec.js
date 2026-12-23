import { test, expect } from '@playwright/test';

// The visitor reaches for the demo: the pointer moves over the laptop once its page is up
// (one left resting where a click opened the demo does not count)
async function reachFor(page, scope = page) {
  const laptop = scope.locator('[data-frame="laptop"]');
  await expect(laptop.locator('[data-loaded="true"]')).toBeVisible({ timeout: 30_000 });
  const box = await laptop.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2 + 24, box.y + box.height / 2 + 12, { steps: 3 });
}


// Casa opened the way a visitor opens it: read down the home page, come back up, click the
// laptop. The live pages load the store's theme from its CDN, so this spec needs the network.

// Makes the next frames late, as a busy page does now and then: every animation frame
// waits `ms` before it runs. A heading that starts decoding just before such a frame gets
// its first update well into its spring.
async function slowFrames(page, ms) {
  await page.evaluate(ms => {
    window.__frameDelay = ms;
  }, ms);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback =>
      raf(time => {
        const ms = window.__frameDelay;
        if (ms) {
          const until = performance.now() + ms;
          while (performance.now() < until) {
            // busy: the frame is late
          }
        }
        callback(time);
      });
  });
});

test('Casa opens from the home page after a slow frame, and its live pages run', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();

  // The About heading decodes while frames are late
  await slowFrames(page, 1030);
  await page.locator('#about').scrollIntoViewIfNeeded();
  await page.waitForTimeout(4000);
  await slowFrames(page, 0);

  // Back up to Casa, and open it with a real click on the device
  const device = page.locator('[data-device-button="casa"]');
  await expect(async () => {
    await device.evaluate(el => el.scrollIntoView({ block: 'center' }));
    // The 3D laptop, or the flat preview the page swaps in after seeing slow frames
    await expect(
      device
        .locator('[data-loaded="true"]')
        .or(device.getByRole('img', { name: /preview/ }))
    ).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.waitForTimeout(2500);
  await device.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Casa Di Lumo');
  await expect(dialog).toHaveAttribute('data-phase', 'open', { timeout: 5000 });

  // The device screenshot shown during the move is gone; the live pages replace their
  // captures once parsed
  const takeoverPoster = dialog.locator('img[class*="poster"]');
  await expect(takeoverPoster).toHaveCount(0);
  // The demo opens on its stills: the store's pages load when asked for
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  const laptop = dialog.locator('[data-frame="laptop"] iframe');
  await expect(laptop).toHaveCount(1);
  await expect(dialog.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 30_000,
  });
  // The phone's live page starts once the visitor reaches for the demo
  await reachFor(page, dialog);
  await expect(dialog.locator('[data-frame="phone"] [data-loaded="true"]')).toBeVisible({
    timeout: 30_000,
  });

  // The page scrolls under the wheel, and the phone follows
  const box = await laptop.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const laptopFrame = page.frameLocator('[data-frame="laptop"] iframe');
  const phoneFrame = page.frameLocator('[data-frame="phone"] iframe');
  await expect(async () => {
    await page.mouse.wheel(0, 600);
    expect(
      await laptopFrame.locator('html').evaluate(() => window.scrollY)
    ).toBeGreaterThan(0);
  }).toPass({ timeout: 15_000 });
  await expect
    .poll(() => phoneFrame.locator('html').evaluate(() => window.scrollY))
    .toBeGreaterThan(0);

  // Apollo: the theme's own script switches the rooms from Sync to Zone
  await dialog.getByRole('tab', { name: 'Apōllō Floor Lamp' }).click();
  await expect(dialog.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 30_000,
  });
  const apollo = page.frameLocator('[data-frame="laptop"] iframe');
  const zone = apollo.locator('[data-mls-mode="zone"]');
  await expect(async () => {
    await zone.evaluate(el => el.scrollIntoView({ block: 'center' }));
    // A real click where the button shows. The frame is scaled with CSS zoom, which
    // Playwright's own click does not map (it aims at the unscaled position)
    const inner = await zone.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const frame = await dialog.locator('[data-frame="laptop"] iframe').evaluate(el => {
      const r = el.getBoundingClientRect();
      const zoom = parseFloat(el.style.zoom) || 1;
      return { x: r.x, y: r.y, zoom };
    });
    await page.mouse.click(frame.x + inner.x * frame.zoom, frame.y + inner.y * frame.zoom);
    await expect(zone).toHaveAttribute('aria-selected', 'true', { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(apollo.locator('[data-mls-mode="sync"]')).toHaveAttribute(
    'aria-selected',
    'false'
  );

  // Nothing on the portfolio's own pages threw (the store pages' own errors stay theirs)
  expect(errors.filter(message => /decoder|reading 'value'/i.test(message))).toEqual([]);
});

// The store's CDN is not needed below: the frames show their captures, and the modes,
// pages and closes are the portfolio's own
const offline = page =>
  page.route(
    /^https:\/\/([a-z0-9-]+\.)*(casadilumo\.com|shopify\.com|shop\.app|vitals\.app|judge\.me|judgeme\.com)\//,
    route => route.abort()
  );

async function openCasaFromHome(page) {
  await page.goto('/');
  const device = page.locator('[data-device-button="casa"]');
  await expect(async () => {
    await device.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await expect(
      device
        .locator('[data-loaded="true"]')
        .or(device.getByRole('img', { name: /preview/ }))
    ).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.waitForTimeout(1500);
  await device.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open', { timeout: 5000 });
  await expect(dialog.locator('img[class*="poster"]')).toHaveCount(0);
  return dialog;
}

test('from the home page: every mode, every page, Esc and the close button', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  let dialog = await openCasaFromHome(page);
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveCount(1);

  for (const name of ['Watch a tour', 'Scroll it yourself']) {
    await dialog.getByRole('button', { name, exact: true }).click();
    await expect(dialog.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  }
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveAttribute(
    'src',
    /phoenix-floor-lamp\.html$/
  );
  await dialog.getByRole('button', { name: 'Watch a tour', exact: true }).click();
  await expect(dialog.locator('[data-frame="laptop"] video')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();

  await dialog.getByRole('tab', { name: 'Calini Coffee Table' }).click();
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveAttribute(
    'src',
    /calini-coffee-table\.html$/
  );

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');

  // Again, closed with the pointer
  dialog = await openCasaFromHome(page);
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
});

test("a click that opens Casa leaves the phone's page off until the pointer moves", async ({
  page,
}) => {
  await offline(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  // The click leaves the pointer resting where the demo opens
  const dialog = await openCasaFromHome(page);
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  await expect(dialog.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(3000);
  await expect(dialog.locator('[data-frame="phone"] iframe')).toHaveCount(0);
  await reachFor(page, dialog);
  await expect(dialog.locator('[data-frame="phone"] iframe')).toHaveCount(1);
});

test('from the home page at phone width, Casa opens with its frames', async ({
  page,
}) => {
  await offline(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const dialog = await openCasaFromHome(page);
  // One device at a time on a phone: the phone, running live once asked for
  await expect(dialog.locator('[data-frame="laptop"]')).toHaveCount(0);
  await expect(dialog.locator('[data-frame="phone"] iframe')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  await expect(dialog.locator('[data-frame="phone"] iframe')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a page switch shows a sharp still of the new page at once, then the live page', async ({
  page,
}) => {
  await offline(page);
  await page.setViewportSize({ width: 1680, height: 1050 });
  await page.goto('/demo/casa');
  await page.getByRole('tab', { name: 'Infinity Cube' }).click();
  for (const [kind, width] of [
    ['laptop', 2160],
    ['phone', 780],
  ]) {
    const still = page.locator(`[data-frame="${kind}"] img[aria-hidden="true"]`).first();
    await expect(still).toHaveAttribute(
      'src',
      /infinity-cube-(desktop|mobile)-fold\.webp\?v=[0-9a-f]{8}$/
    );
    await expect
      .poll(() => still.evaluate(img => img.complete && img.naturalWidth))
      .toBe(width);
  }
  // The store's CDN is off here: the live pages show once parsed, their images failed
  await page.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  await expect(page.locator('[data-frame="laptop"] [data-loaded="true"]')).toBeVisible({
    timeout: 15_000,
  });
  // The phone's live page starts once the visitor reaches for the demo
  await reachFor(page);
  await expect(page.locator('[data-frame="phone"] [data-loaded="true"]')).toBeVisible({
    timeout: 15_000,
  });
});

test('Esc closes Casa while its live pages are still loading', async ({ page }) => {
  await offline(page);
  // The store copies arrive late: the frames sit on about:blank, invisible
  await page.route(/\/casa-live\/[^/]+\.html$/, async route => {
    await new Promise(resolve => setTimeout(resolve, 15_000));
    await route.continue().catch(() => {});
  });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Try it live' }).first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open', { timeout: 5000 });
  await dialog.getByRole('button', { name: 'Scroll it yourself', exact: true }).click();
  await expect(dialog.locator('[data-frame="laptop"] iframe')).toHaveCount(1);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('IFRAME');
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

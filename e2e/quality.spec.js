import { test, expect } from '@playwright/test';

test.use({ colorScheme: 'dark' });

test('mobile no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  // Scroll the whole page so lazy sections mount, then measure
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

// On a phone the chapters sit in a swipeable strip: the video, the strip and the first chapter
// must fit the viewport, and every other chapter must be reachable by scrolling the strip.
async function expectFits(locators, width = 390) {
  for (const locator of locators) {
    await expect(locator).toBeVisible();
    const box = await locator.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  }
}

async function expectChaptersUsable(root) {
  const list = root.getByRole('list', { name: 'Chapters' });
  await expect(list).toBeVisible({ timeout: 10000 });
  const buttons = list.getByRole('button');
  expect(await buttons.count()).toBeGreaterThanOrEqual(3);
  // The player's screen, not the <video>: "Follow action" scales the video up inside the
  // screen, which clips it (overflow: hidden), so the video's own box runs past the edge
  const screen = root.locator('video').locator('..');
  await expectFits([screen, list, buttons.first()]);
  const last = buttons.last();
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await expect(last).toHaveAttribute('aria-current', 'step');
  await expect(buttons.first()).not.toHaveAttribute('aria-current');
}

test('mobile demo usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo/iris');
  // The recreation's laptop fits the phone, then the real footage is one tap away
  await expectFits([page.locator('[data-frame-screen]'), page.getByRole('button', { name: /^aurora\.png/ })]);
  await page.getByRole('button', { name: 'Watch it on a Mac' }).click();
  await expectChaptersUsable(page);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test('mobile demo usable inside the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Try it live' }).nth(2).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Watch it on a Mac' }).click({ timeout: 10000 });
  await expectChaptersUsable(dialog);
  await expectFits([dialog.getByRole('button', { name: 'Close demo' })]);
});

test('reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible({ timeout: 1000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 1000 });
});

test('first paint text', async ({ page }) => {
  await page.route('**/*.glb', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Roy');
  await expect(page.getByRole('heading', { name: 'Casa Di Lumo' }).first()).toBeVisible();
});

// Chronolex's quick try: a year on screen always belongs to the comment above it
test.describe('Chronolex quick try', () => {
  const OWN = 'Watching the moon landing with my grandkids';

  const openQuickTry = async page => {
    await page.route('https://mais-frontend-psi.vercel.app/**', route => route.abort());
    await page.goto('/demo/mais');
    await expect(async () => {
      await page.getByRole('button', { name: 'Quick try', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Predict Year' })).toBeVisible({ timeout: 500 });
    }).toPass();
  };
  const year = page => page.locator('[data-year]');
  const model = (page, handler) => page.route('**/maisproject.onrender.com/predict', handler);
  const answer = (route, value) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ predicted_year: value }),
    });

  test('a typed comment waits for the model, then says it did not answer', async ({ page }) => {
    await page.clock.install();
    await model(page, () => {}); // never answers
    await openQuickTry(page);
    await page.getByRole('textbox').fill(OWN);
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await page.clock.runFor(30_000);
    await expect(page.getByText(/Waking the model…/)).toBeVisible();
    await expect(page.getByText('Asking the model server…')).toBeVisible();
    await expect(year(page)).toHaveCount(0);
    await page.clock.runFor(32_000);
    await expect(page.getByRole('status')).toContainText('no year for this comment');
    await expect(page.getByText('Model server not answering')).toBeVisible();
    await expect(year(page)).toHaveCount(0);
  });

  test('the wait can be cancelled, and a late answer is dropped', async ({ page }) => {
    let release;
    await model(page, async route => {
      await new Promise(resolve => (release = resolve));
      await answer(route, 1999).catch(() => {});
    });
    await openQuickTry(page);
    await page.getByRole('textbox').fill(OWN);
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Predict Year' })).toBeFocused();
    await expect.poll(() => typeof release).toBe('function');
    release();
    await page.waitForTimeout(500);
    await expect(year(page)).toHaveCount(0);
    await expect(page.getByText(/Waking the model…/)).toHaveCount(0);
  });

  test('each sample shows its own saved year, and typing clears it', async ({ page }) => {
    let asked = 0;
    await model(page, route => {
      asked += 1;
      return route.abort();
    });
    await openQuickTry(page);
    for (const [name, saved] of [
      [/^Just upgraded/, '2014'],
      [/^Ron Paul/, '2007'],
      [/^Anyone else stuck/, '2020'],
      [/^This meme/, '2021'],
    ]) {
      await page.getByRole('button', { name }).click();
      await expect(year(page)).toHaveText(saved);
      await expect(page.getByText('Saved example')).toBeVisible();
    }
    expect(asked).toBe(0);
    await page.getByRole('textbox').fill(OWN);
    await expect(year(page)).toHaveCount(0);
  });

  test('a typed comment gets the model’s year, and nothing moves for it', async ({ page }) => {
    await model(page, route => answer(route, 2011));
    await openQuickTry(page);
    await page.getByRole('textbox').fill(OWN);
    const card = page.locator('[data-year], [role="status"]').first().locator('..');
    const before = await card.boundingBox();
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await expect(year(page)).toHaveText('2011');
    await expect(page.getByText('Model server answered')).toBeVisible();
    const after = await card.boundingBox();
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
    // The marker ends where the year is on the 2006 to 2024 scale
    await expect
      .poll(() => page.locator('[data-marker]').evaluate(el => parseFloat(el.style.left)))
      .toBeCloseTo((5 / 18) * 100, 1);
  });

  test('with reduced motion the year is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openQuickTry(page);
    // Every value the digits ever show
    await page.evaluate(() => {
      window.seen = [];
      new MutationObserver(() => {
        const text = document.querySelector('[data-year]')?.textContent;
        if (text) window.seen.push(text);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.getByRole('button', { name: /^This meme/ }).click();
    await expect(year(page)).toHaveText('2021');
    await page.waitForTimeout(300);
    expect([...new Set(await page.evaluate(() => window.seen))]).toEqual(['2021']);
  });

  test('no notch is left over the live site', async ({ page }) => {
    await page.route('https://mais-frontend-psi.vercel.app/**', route => route.abort());
    await page.goto('/demo/mais');
    const bezel = page.locator('[data-frame-screen]').locator('..');
    for (const part of ['::before', '::after']) {
      expect(await bezel.evaluate((el, name) => getComputedStyle(el, name).display, part)).toBe('none');
    }
  });
});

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
  await page.getByRole('button', { name: 'Watch the real app' }).click();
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
  await dialog.getByRole('button', { name: 'Watch the real app' }).click({ timeout: 10000 });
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

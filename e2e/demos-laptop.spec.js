import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('iris', () => {
  test('iris shows the poster at once and chapters switch the video', async ({ page }) => {
    await page.goto('/demo/iris');
    const video = page.locator('video');
    await expect(video).toHaveAttribute('poster', /\/media\/iris-footage\.jpg/);
    await expect(video).toBeVisible();
    const list = page.getByRole('list', { name: 'Chapters' });
    const titles = ['Drop a file', 'Pick a tool on the wheel', 'Done'];
    for (const title of titles) await expect(list.getByRole('button', { name: new RegExp(title) })).toBeVisible();
    await expect(list.getByRole('button', { name: /Drop a file/ })).toHaveAttribute('aria-current', 'step');
    await list.getByRole('button', { name: /Done/ }).click();
    await expect(list.getByRole('button', { name: /Done/ })).toHaveAttribute('aria-current', 'step');
    await expect(list.getByRole('button', { name: /Drop a file/ })).not.toHaveAttribute('aria-current');
    await list.getByRole('button', { name: /Pick a tool/ }).click();
    await expect(list.getByRole('button', { name: /Pick a tool/ })).toHaveAttribute('aria-current', 'step');
    // The footage seeks to the chapter start
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(2.5);
  });

  test('iris play button toggles the footage', async ({ page }) => {
    await page.goto('/demo/iris');
    const video = page.locator('video');
    await page.getByRole('button', { name: 'Pause' }).first().click();
    await expect.poll(() => video.evaluate(v => v.paused)).toBe(true);
    await expect(page.getByRole('button', { name: 'Play' }).first()).toBeVisible();
  });

  test('iris has no simulated wheel or Convert button', async ({ page }) => {
    await page.goto('/demo/iris');
    await expect(page.getByRole('button', { name: 'beach.heic' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Convert/ })).toHaveCount(0);
  });
});

// The demo opens on the live site; the form is under "Quick try"
async function openQuickTry(page) {
  await page.route('https://mais-frontend-psi.vercel.app/**', r => r.abort());
  await page.goto('/demo/mais');
  // The demo is lazy-loaded; retry the click until it has hydrated.
  await expect(async () => {
    await page.getByRole('button', { name: 'Quick try' }).click();
    await expect(page.getByRole('button', { name: 'Guess the year' })).toBeVisible({
      timeout: 500,
    });
  }).toPass();
}

test.describe('mais', () => {
  test('mais opens on the live site in the laptop screen', async ({ page }) => {
    await page.goto('/demo/mais');
    await expect(page.getByRole('button', { name: 'Live' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const frame = page.locator('iframe[src^="https://mais-frontend-psi.vercel.app"]');
    await expect(frame).toHaveAttribute('width', '1280');
    await expect(page.getByRole('link', { name: /Open in new tab/ })).toHaveAttribute(
      'href',
      'https://mais-frontend-psi.vercel.app'
    );
  });

  test('mais offers the quick try when the live site is slow', async ({ page }) => {
    await page.clock.install();
    await page.route('https://mais-frontend-psi.vercel.app/**', () => {}); // never answers
    await page.goto('/demo/mais');
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.clock.fastForward(8500);
    await page.getByRole('button', { name: 'Use the quick try' }).click();
    await expect(page.getByRole('button', { name: 'Quick try' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Guess the year' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
  });

  test('mais fallback', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });

  test('mais keeps focus in the demo while it waits', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toBeFocused();
  });

  test('mais live answer', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ predicted_year: 2013 }),
      })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('2013', { exact: true })).toBeVisible();
    await expect(page.getByText('saved example')).toHaveCount(0);
  });

  test('mais still waking after 8s shows the saved example', async ({ page }) => {
    await page.clock.install();
    await page.route('**/maisproject.onrender.com/predict', () => {}); // never answers
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('Waking the model…')).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });
});

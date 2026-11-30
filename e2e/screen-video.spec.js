import { test, expect } from '@playwright/test';

test.use({ colorScheme: 'dark' });

const iris = 'video[data-screen="iris"]';
const isPaused = page => page.locator(iris).evaluate(video => video.paused);

async function scrollToIris(page) {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  // Iris is the third project
  await page.locator('#project-3').scrollIntoViewIfNeeded();
}

test('plays only while visible', async ({ page }) => {
  await scrollToIris(page);
  await expect.poll(() => isPaused(page), { timeout: 5000 }).toBe(false);
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect.poll(() => isPaused(page)).toBe(true);
});

test('never more than two playing', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  const height = await page.evaluate(() => document.body.scrollHeight);
  let sawPlaying = false;
  for (let y = 0; y < height; y += 400) {
    await page.evaluate(top => window.scrollTo(0, top), y);
    await page.waitForTimeout(400);
    const playing = await page
      .locator('video[data-screen]')
      .evaluateAll(videos => videos.filter(video => !video.paused).length);
    expect(playing).toBeLessThanOrEqual(2);
    if (playing > 0) sawPlaying = true;
  }
  // Guard against a vacuous pass: some screen must have played on the way down
  expect(sawPlaying).toBe(true);
});

test('broken video keeps the still', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.route('**/media/iris.*', route => route.fulfill({ status: 404, body: '' }));
  await scrollToIris(page);
  const canvas = page.locator('#project-3 canvas');
  await expect(canvas).toBeVisible();
  await expect(page.locator('#project-3 [data-loaded="true"]')).toBeVisible();
  // Give the video time to try and fail
  await page.waitForTimeout(1500);
  expect(await isPaused(page)).toBe(true);
  await expect(canvas).toBeVisible();
  expect(errors).toEqual([]);
});

test('a failed still lets the video take over the screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  // Fail the full-resolution stills only; the placeholder still loads
  await page.route(
    url => /demo-iris(-large)?-[^/]*\.jpg$/.test(url.pathname) && !/placeholder/.test(url.pathname),
    route => route.fulfill({ status: 404, body: '' })
  );
  await scrollToIris(page);
  await expect(page.locator(`${iris}[data-shown="true"]`)).toHaveCount(1, { timeout: 8000 });
  expect(errors).toEqual([]);
});

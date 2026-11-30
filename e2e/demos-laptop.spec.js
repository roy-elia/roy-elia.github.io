import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

const LIVE = 'https://mais-frontend-psi.vercel.app';
const MODEL = '**/maisproject.onrender.com/predict';
const LIVE_ROUTE = '**/mais-frontend-psi.vercel.app/**';

// A stand-in for the live site: any request to it answers, so the probe and the frame succeed.
const serveLiveSite = page =>
  page.route(LIVE_ROUTE, r =>
    r.fulfill({
      status: 200,
      contentType: r.request().resourceType() === 'document' ? 'text/html' : 'image/png',
      body: r.request().resourceType() === 'document' ? '<h1>live</h1>' : '',
    })
  );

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

test.describe('mais', () => {
  test('mais shows the live site in a frame', async ({ page }) => {
    await serveLiveSite(page);
    await page.goto('/demo/mais');
    const frame = page.locator('iframe');
    await expect(frame).toHaveAttribute('src', LIVE);
    await expect(frame).toHaveAttribute('title', /live site/);
    await expect(page.getByText('Loading the live site…')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Open in new tab/ })).toHaveAttribute('href', LIVE);
    await expect(page.getByText('The live site didn\'t load')).toHaveCount(0);
  });

  test('mais falls back when the live site is blocked', async ({ page }) => {
    await page.route(LIVE_ROUTE, r => r.abort());
    await page.route(MODEL, r => r.fulfill({ status: 503, body: '{}' }));
    await page.goto('/demo/mais');
    await expect(page.getByText("The live site didn't load")).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });

  test('mais fallback keeps focus in the demo while it waits', async ({ page }) => {
    await page.route(LIVE_ROUTE, r => r.abort());
    await page.route(MODEL, r => r.fulfill({ status: 503, body: '{}' }));
    await page.goto('/demo/mais');
    await page.getByRole('button', { name: 'Guess the year' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: /Waking the model|^$/ }).last()).toBeFocused();
  });

  test('mais fallback live answer', async ({ page }) => {
    await page.route(LIVE_ROUTE, r => r.abort());
    await page.route(MODEL, r =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ predicted_year: 2013 }),
      })
    );
    await page.goto('/demo/mais');
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('2013', { exact: true })).toBeVisible();
    await expect(page.getByText('saved example')).toHaveCount(0);
  });

  test('mais fallback still waking after 8s shows the saved example', async ({ page }) => {
    await page.route(LIVE_ROUTE, r => r.abort());
    await page.clock.install();
    await page.route(MODEL, () => {}); // never answers
    await page.goto('/demo/mais');
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('Waking the model…')).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });

  test('mais slow live site falls back after 8s, and Try again returns to the frame', async ({ page }) => {
    await page.clock.install();
    let slow = true;
    await page.route(LIVE_ROUTE, r => {
      if (slow) return; // never answers
      return r.fulfill({
        status: 200,
        contentType: r.request().resourceType() === 'document' ? 'text/html' : 'image/png',
        body: r.request().resourceType() === 'document' ? '<h1>live</h1>' : '',
      });
    });
    await page.goto('/demo/mais');
    await expect(page.getByText('Loading the live site…')).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByText("The live site didn't load")).toBeVisible();
    slow = false;
    await page.getByRole('button', { name: 'Try the live site again' }).click();
    await expect(page.locator('iframe')).toHaveAttribute('src', LIVE);
    await expect(page.getByText("The live site didn't load")).toHaveCount(0);
  });
});

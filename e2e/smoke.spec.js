import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// The site is light unless the visitor picked dark; a dark device must not change that
test.use({ colorScheme: 'dark' });

test('home renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
});

test('removed routes show the 404 page', async ({ page }) => {
  for (const path of ['/articles', '/uses']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  }
});

test('theme persists', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/light/);
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/light/);
  // Icon animation hangs off [data-theme] on an ancestor: the moon's mask sits off the disc
  // in light (a plain disc) and over it in dark (a crescent)
  const mask = page.getByRole('button', { name: 'Toggle theme' }).first().locator('mask circle').nth(1);
  await expect.poll(() => mask.evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect.poll(() => mask.evaluate(el => getComputedStyle(el).transform)).toBe('none');
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/light/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/light/);
});

test('theme without storage', async ({ page }) => {
  await page.addInitScript(() => {
    const fail = () => {
      throw new Error('storage disabled');
    };
    Storage.prototype.getItem = fail;
    Storage.prototype.setItem = fail;
  });
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Toggle theme' }).first();
  await expect(html).toHaveClass(/light/);
  await toggle.click();
  await expect(html).toHaveClass(/dark/);
  await toggle.click();
  await expect(html).toHaveClass(/light/);
});

test.describe('first paint with JS blocked', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.js', route => route.abort());
  });

  test('follows a stored dark choice', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme-choice', 'dark'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('dark');
  });

  test('is light when nothing is stored, even on a dark device', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('light');
  });

  test('ignores a choice saved under the old key', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('light');
  });

  test('index.html ships the inline theme script', () => {
    test.skip(
      !!process.env.BASE_URL,
      'reads the local build; BASE_URL points at a deployed site'
    );
    const html = readFileSync('build/client/index.html', 'utf8');
    expect(html).toContain("localStorage.getItem('theme-choice')");
  });
});

test('deep link fallback', async ({ page }) => {
  // With BASE_URL, the deployed site itself. Otherwise port 4174 serves build/client
  // with no SPA rewrite, like GitHub Pages (404.html fallback).
  const base = process.env.BASE_URL || `http://localhost:${process.env.PORT2 || 4174}`;
  await page.goto(new URL('demo/iris', base.endsWith('/') ? base : `${base}/`).href);
  await expect(page.getByText('aurora.png').first()).toBeVisible();
});

test('standalone demo is noindex and links home', async ({ page }) => {
  await page.goto('/demo/iris');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.getByRole('link', { name: 'Roy Elia' }).click();
  await expect(page.locator('#intro')).toBeVisible();
});

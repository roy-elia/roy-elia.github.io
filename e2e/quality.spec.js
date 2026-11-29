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

test('mobile demo usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo/iris');
  const convert = page.getByRole('button', { name: /Convert/ });
  await expect(async () => {
    await page.getByRole('button', { name: 'beach.heic' }).click();
    await expect(convert).toBeVisible({ timeout: 500 });
  }).toPass();
  const box = await convert.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test('mobile demo usable inside the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Try it live' }).nth(2).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  const convert = dialog.getByRole('button', { name: /Convert/ });
  await expect(async () => {
    await dialog.getByRole('button', { name: 'beach.heic' }).click();
    await expect(convert).toBeVisible({ timeout: 500 });
  }).toPass();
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

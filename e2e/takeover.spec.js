import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// The ids with Roy's real Mac recordings, as app/media.js builds `real` from them
const realIds = JSON.parse(
  readFileSync(new URL('../app/media-real.json', import.meta.url), 'utf8')
);

const projects = [
  { id: 'casa', title: 'Casa Di Lumo' },
  { id: 'pipeline', title: 'AlcarazAttack AI pipeline' },
  { id: 'iris', title: 'Iris' },
  { id: 'mais', title: 'When was this written?' },
  { id: 'roy-flow', title: 'Roy Flow' },
  { id: 'clipper', title: 'Clipper' },
];

const device = (page, id) => page.locator(`[data-device-button="${id}"]`);

// Counts every [role=dialog] ever mounted, and whether any canvas was ever fixed
async function watchPage(page) {
  await page.addInitScript(() => {
    window.__dialogsMounted = 0;
    window.__fixedCanvas = false;
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches('[role=dialog]')) window.__dialogsMounted++;
          window.__dialogsMounted += node.querySelectorAll('[role=dialog]').length;
        }
      }
    }).observe(document, { childList: true, subtree: true });
    const sample = () => {
      for (const canvas of document.querySelectorAll('canvas')) {
        if (getComputedStyle(canvas.parentElement).position === 'fixed') {
          window.__fixedCanvas = true;
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

// Scroll a device into view and let its model load and finish its intro animation
async function settle(page, id) {
  const button = device(page, id);
  // The first layout pass can remount the section (desktop vs. mobile order): retry
  await expect(async () => {
    await button.scrollIntoViewIfNeeded({ timeout: 1000 });
    await expect(button.locator('[data-loaded="true"]')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.waitForTimeout(2500);
  return button;
}

test('clicking each device opens its demo', async ({ page }) => {
  // Six full open/close cycles on a software-rendered GPU
  test.setTimeout(90_000);
  await page.goto('/');
  for (const { id, title } of projects) {
    const button = device(page, id);
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName(title);
    await expect(page).toHaveURL(`/?demo=${id}`);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
  }
});

test('a settled laptop on a desktop dives', async ({ page }) => {
  await watchPage(page);
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  // A loaded machine may drop frames early and finish in 2D; either way the dive began
  const path = await dialog.getAttribute('data-path');
  const fallback = await page.evaluate(() => document.documentElement.dataset.diveFallback);
  expect(path === 'dive' || fallback === 'expand').toBe(true);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(true);
  // Every page scroll is locked while the demo is open
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe(
    'hidden'
  );
  expect(await page.evaluate(() => document.documentElement.dataset.diveFallback)).toBe(
    undefined
  );
});

for (const how of ['Escape', 'close button', 'Back']) {
  test(`${how} closes and returns focus`, async ({ page }) => {
    await page.goto('/');
    const button = await settle(page, 'pipeline');
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    await expect(dialog.getByRole('button', { name: 'Close demo' })).toBeFocused();
    if (how === 'Escape') await page.keyboard.press('Escape');
    if (how === 'close button') await dialog.getByRole('button', { name: 'Close demo' }).click();
    if (how === 'Back') await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
    await expect(button).toBeFocused();
  });
}

test('reduced motion fades', async ({ page }) => {
  await watchPage(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const button = await settle(page, 'iris');
  // Timed in the page, from the click to the dialog showing at full opacity
  await page.evaluate(() => {
    document.addEventListener(
      'click',
      () => {
        const start = performance.now();
        const check = () => {
          const dialog = document.querySelector('[role=dialog]');
          if (dialog && getComputedStyle(dialog).opacity === '1') {
            window.__shownAfter = performance.now() - start;
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      },
      { capture: true, once: true }
    );
  });
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-path', 'fade');
  await expect.poll(() => page.evaluate(() => window.__shownAfter)).toBeLessThan(400);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

test('phone width expands', async ({ page }) => {
  await watchPage(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-path', 'expand');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

test('double click reverses cleanly', async ({ page }) => {
  await watchPage(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  const start = Date.now();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1200 });
  expect(Date.now() - start).toBeLessThan(1200);
  expect(await page.evaluate(() => window.__dialogsMounted)).toBe(1);
  // The camera is back: no canvas is left fixed over the page
  const fixed = await page.evaluate(() =>
    [...document.querySelectorAll('canvas')].some(
      canvas => getComputedStyle(canvas.parentElement).position === 'fixed'
    )
  );
  expect(fixed).toBe(false);
  await expect(page).toHaveURL('/');
  expect(errors).toEqual([]);
});

test('a second click on the device mid-dive closes it', async ({ page }) => {
  await watchPage(page);
  await page.goto('/');
  const button = await settle(page, 'iris');
  const box = await button.boundingBox();
  await button.click();
  await page.waitForTimeout(300);
  // Mid-dive the canvas fills the window inside the same button
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1500 });
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => window.__dialogsMounted)).toBe(1);
  // History has no stray entry: Back leaves the site's first page untouched
  expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(3);
});

test('resize while open', async ({ page }) => {
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.waitForTimeout(300);
  // Still full-window
  const box = await dialog.boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 1000, height: 700 });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport();
});

test('deep link has no dive', async ({ page }) => {
  await watchPage(page);
  await page.goto('/demo/casa');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-demo-home]')).toBeVisible();
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
  await page.locator('[data-demo-home]').click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('#intro')).toBeVisible();
});

test('a /?demo= link opens with a fade, and closing goes home', async ({ page }) => {
  await watchPage(page);
  await page.goto('/?demo=casa');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-path', 'fade');
  await expect(dialog).toHaveAccessibleName('Casa Di Lumo');
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

test('watch the real app', async ({ page }) => {
  await page.goto('/');
  await device(page, 'iris').scrollIntoViewIfNeeded();
  await device(page, 'iris').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const watch = dialog.getByRole('button', { name: 'Watch the real app' });
  if (!realIds.includes('iris')) {
    await expect(watch).toHaveCount(0);
    return;
  }
  await watch.click();
  await expect(dialog.locator('video[controls]')).toBeVisible();
  await dialog.getByRole('button', { name: 'Back to the demo' }).click();
  await expect(dialog.locator('video[controls]')).toHaveCount(0);
});

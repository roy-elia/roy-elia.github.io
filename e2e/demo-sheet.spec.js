import { test, expect } from '@playwright/test';

const titles = [
  'Casa Di Lumo',
  'AlcarazAttack AI pipeline',
  'Iris',
  'When was this written?',
  'Dictate',
  'Clipper',
  'Sweep',
];

test('seven projects in order', async ({ page }) => {
  await page.goto('/');
  const sections = page.locator('section[id^="project-"]');
  await expect(sections).toHaveCount(7);
  for (let i = 0; i < titles.length; i++) {
    await expect(sections.nth(i).getByRole('heading', { level: 2 })).toHaveText(
      titles[i]
    );
  }
});

test('try it live opens and Esc closes', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Try it live' }).first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog.getByRole('button', { name: 'Close demo' })).toBeFocused();
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('trap and Esc survive a click on non-focusable content', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Try it live' }).first();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('#demo-takeover-title').click();
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(false);
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await dialog.locator('#demo-takeover-title').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('shift+tab wraps inside the dialog', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try it live' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Close demo' })).toBeFocused();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
});

test('demo route', async ({ page }) => {
  const ok = await page.goto('/demo/iris');
  expect(ok.status()).toBe(200);
  await expect(page.getByText('beach.heic').first()).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);

  // The preview server rewrites to index.html, so the 404 shows in the page;
  // the no-fallback server returns the real 404 status for an unknown path.
  await page.goto('/demo/nope');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  const res = await page.request.get(
    `http://localhost:${process.env.PORT2 || 4174}/demo/nope`
  );
  expect(res.status()).toBe(404);
});

test('Esc in the Iris wheel closes the wheel, not the sheet', async ({ page }) => {
  await page.goto('/');
  const trigger = page.locator('#project-3').getByRole('button', { name: 'Try it live' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  // The demo is lazy-loaded; retry the click until it has hydrated.
  const convert = dialog.getByRole('button', { name: /Convert/ });
  await expect(async () => {
    await dialog.getByRole('button', { name: 'beach.heic' }).click();
    await expect(convert).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(convert).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

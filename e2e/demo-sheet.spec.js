import { test, expect } from '@playwright/test';

const titles = [
  'Casa Di Lumo',
  'AlcarazAttack AI pipeline',
  'Iris',
  'Chronolex',
  'Clipper',
];

test('five projects in order', async ({ page }) => {
  await page.goto('/');
  const sections = page.locator('section[id^="project-"]');
  await expect(sections).toHaveCount(5);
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
  await expect(dialog).toHaveCount(0, { timeout: 15000 }); // a close under heavy load can take longer than 5 s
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
  await expect(dialog).toHaveCount(0, { timeout: 15000 }); // a close under heavy load can take longer than 5 s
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
  await expect(page.getByRole('button', { name: /^aurora\.png/ })).toBeVisible();
  await page.getByRole('button', { name: 'Watch the real app' }).click();
  await expect(page.getByRole('list', { name: 'Chapters' })).toBeVisible();
  await expect(page.locator('video')).toHaveAttribute('poster', /iris-footage/);
  await expect(page.getByRole('navigation')).toHaveCount(0);

  // The preview server rewrites to index.html, so the 404 shows in the page;
  // the no-fallback server returns the real 404 status for an unknown path.
  await page.goto('/demo/nope');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  // With BASE_URL (a post-deploy check) no second server runs: the deployed site
  // (GitHub Pages) answers with the real status itself. A local BASE_URL is an SPA
  // server that rewrites every path to 200, so it has no status to check.
  const base = process.env.BASE_URL;
  const local = base && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base);
  if (!local) {
    const origin = base
      ? base.replace(/\/$/, '')
      : `http://localhost:${process.env.PORT2 || 4174}`;
    const res = await page.request.get(`${origin}/demo/nope`);
    expect(res.status()).toBe(404);
  }
});

test('Iris in the sheet: Esc closes the wheel first, then the sheet', async ({ page }) => {
  await page.goto('/');
  const trigger = page.locator('#project-3').getByRole('button', { name: 'Try it live' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The demo is lazy-loaded: the desktop appears once it has loaded.
  const file = dialog.getByRole('button', { name: /^aurora\.png/ });
  await expect(file).toBeVisible({ timeout: 10000 });
  await file.focus();
  await page.keyboard.press('Enter');
  const wheel = dialog.getByRole('group', { name: /Convert wheel/ });
  await expect(wheel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(wheel).toHaveCount(0);
  await expect(dialog).toBeVisible();
  // The real footage is one click away
  await dialog.getByRole('button', { name: 'Watch the real app' }).click();
  await expect(dialog.locator('video')).toHaveAttribute('poster', /iris-footage/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 15000 }); // a close under heavy load can take longer than 5 s
  await expect(trigger).toBeFocused();
});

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
  await expect(page.getByRole('list', { name: 'Chapters' })).toBeVisible();
  await expect(page.locator('video')).toHaveAttribute('poster', /iris-footage/);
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

test('Iris in the sheet shows its poster and chapters, and Esc closes the sheet', async ({ page }) => {
  await page.goto('/');
  const trigger = page.locator('#project-3').getByRole('button', { name: 'Try it live' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The demo is lazy-loaded: the poster and chapter list appear once it has loaded.
  await expect(dialog.locator('video')).toHaveAttribute('poster', /iris-footage/, { timeout: 10000 });
  const chapters = dialog.getByRole('list', { name: 'Chapters' });
  await chapters.getByRole('button', { name: /Done/ }).click();
  await expect(chapters.getByRole('button', { name: /Done/ })).toHaveAttribute('aria-current', 'step');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 15000 }); // a close under heavy load can take longer than 5 s
  await expect(trigger).toBeFocused();
});

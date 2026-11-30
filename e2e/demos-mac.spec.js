import { test, expect } from '@playwright/test';

// Dictate and Sweep show real footage of the apps, cut into chapters.
test.use({ viewport: { width: 1280, height: 800 } });

for (const [id, label, chapters] of [
  ['roy-flow', 'Dictate', ['Dictate anywhere', 'Into a note', 'Speech stats', 'Style and words']],
  ['sweep', 'Sweep', ['Scan', 'Review every item', 'Clean', 'Disk map']],
]) {
  test(`${id} plays real footage with chapters`, async ({ page }) => {
    await page.goto(`/demo/${id}`);
    const video = page.locator('[data-real-player] video');
    await expect(video).toHaveAttribute('poster', new RegExp(`/media/${id}-ch-1-`));
    const list = page.getByRole('list', { name: 'Chapters' });
    for (const title of chapters) await expect(list.getByRole('button', { name: title })).toBeVisible();
    await list.getByRole('button', { name: chapters[2] }).click();
    await expect(list.getByRole('button', { name: chapters[2] })).toHaveAttribute('aria-current', 'step');
    await expect(video).toHaveAttribute('src', new RegExp(`/media/${id}-ch-3-`));
    await expect(video).toHaveAttribute('aria-label', `${label}: ${chapters[2]}`);
  });
}

test('roy-flow stats card jumps to the stats chapter', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  await page.getByRole('button', { name: /The stats screen/ }).click();
  await expect(page.locator('[data-real-player] video')).toHaveAttribute('src', /roy-flow-ch-3-insights/);
});

test('reduced motion shows the poster without playing', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto('/demo/sweep');
  const video = page.locator('[data-real-player] video');
  await expect(video).toHaveAttribute('poster', /sweep-ch-1-scan/);
  await page.waitForTimeout(800);
  expect(await video.evaluate(v => v.paused)).toBe(true);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await context.close();
});

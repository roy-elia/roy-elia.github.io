import { test, expect } from '@playwright/test';

// Dictate and Sweep show real footage of the apps, cut into chapters.
test.use({ viewport: { width: 1280, height: 800 } });

for (const [id, label, chapters] of [
  [
    'roy-flow',
    'Dictate',
    ['Dictate anywhere', 'Into a note', 'Speech stats', 'Style and words'],
  ],
  ['sweep', 'Sweep', ['Scan', 'Review every item', 'Clean', 'Disk map']],
]) {
  test(`${id} plays real footage with chapters`, async ({ page }) => {
    await page.goto(`/demo/${id}`);
    // Sweep opens on its interactive recreation; the footage is one click away
    if (id === 'sweep')
      await page.getByRole('button', { name: 'Watch the real app' }).click();
    const video = page.locator('[data-real-player] video');
    await expect(video).toHaveAttribute('poster', new RegExp(`/media/${id}-ch-1-`));
    const list = page.getByRole('list', { name: 'Chapters' });
    for (const title of chapters)
      await expect(list.getByRole('button', { name: title })).toBeVisible();
    await list.getByRole('button', { name: chapters[2] }).click();
    await expect(list.getByRole('button', { name: chapters[2] })).toHaveAttribute(
      'aria-current',
      'step'
    );
    await expect(video).toHaveAttribute('src', new RegExp(`/media/${id}-ch-3-`));
    await expect(video).toHaveAttribute('aria-label', `${label}: ${chapters[2]}`);
  });
}

test('roy-flow stats card jumps to the stats chapter', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  await page.getByRole('button', { name: /The stats screen/ }).click();
  await expect(page.locator('[data-real-player] video')).toHaveAttribute(
    'src',
    /roy-flow-ch-3-insights/
  );
});

test('reduced motion shows the poster without playing', async ({ browser }) => {
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto('/demo/sweep');
  await page.getByRole('button', { name: 'Watch the real app' }).click();
  const video = page.locator('[data-real-player] video');
  await expect(video).toHaveAttribute('poster', /sweep-ch-1-scan/);
  await page.waitForTimeout(800);
  expect(await video.evaluate(v => v.paused)).toBe(true);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await context.close();
});

// Sweep's recreation: nothing changes until the visitor has seen every item and confirmed
test('sweep scans, reviews every item, then cleans only what is ticked', async ({
  page,
}) => {
  await page.goto('/');
  const button = page.locator('[data-device-button="sweep"]');
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Sweep' });
  await expect(dialog).toBeVisible();
  const window = dialog.locator('[data-sweep-window]');
  await expect(window).toBeVisible({ timeout: 15_000 });

  await window.getByRole('button', { name: 'Scan', exact: true }).click();
  await expect(
    window.getByRole('heading', { name: '15.2 MB of junk found.' })
  ).toBeVisible({ timeout: 10_000 });

  await window.getByRole('button', { name: 'See All Junk' }).click();
  const sheet = page.getByRole('dialog', { name: /Review All Junk/ });
  await expect(sheet).toBeVisible();
  // Every removable item is listed with its size and starts ticked
  await expect(
    sheet.getByRole('checkbox', { name: /com\.spotify\.client/ })
  ).toBeChecked();
  await expect(sheet.getByText('1.9 MB', { exact: true })).toBeVisible();
  const count = sheet.locator('[data-sweep-count]');
  await expect(count).toContainText('17 Items Selected');
  await sheet.getByRole('checkbox', { name: /com\.spotify\.client/ }).uncheck();
  await expect(count).toContainText('16 Items Selected');
  await expect(count).toContainText('13.3 MB');

  await sheet.getByRole('button', { name: 'Clean Up' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Move 16 items to the Trash?' });
  await expect(confirm).toBeVisible();
  // Esc cancels the confirmation without closing the demo
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await sheet.getByRole('button', { name: 'Clean Up' }).click();
  await confirm.getByRole('button', { name: 'Move to Trash' }).click();

  await expect(window.getByRole('heading', { name: 'Cleanup finished' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(window.locator('[data-freed]')).toHaveText('13.3 MB junk removed');
  // Undo puts the sample files back
  await window.getByRole('button', { name: 'Undo' }).click();
  await expect(
    window.getByRole('heading', { name: '15.2 MB of junk found.' })
  ).toBeVisible();
});

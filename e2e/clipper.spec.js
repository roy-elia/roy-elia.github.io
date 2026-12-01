import { test, expect } from '@playwright/test';

// Open the Clipper takeover from its project section
async function openClipper(page) {
  await page.goto('/');
  const section = page
    .locator('section[id^="project-"]')
    .filter({ has: page.getByRole('heading', { level: 2, name: 'Clipper' }) });
  const trigger = section.getByRole('button', { name: 'Try it live' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const desktop = page.getByTestId('clipper-desktop');
  await expect(desktop).toBeVisible({ timeout: 15000 });
  return desktop;
}

test('copy, open Clipper, search and paste into Notes', async ({ page }) => {
  const desktop = await openClipper(page);
  const notes = page.getByTestId('clipper-notes');
  const panel = page.getByTestId('clipper-panel');

  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await desktop.getByRole('button', { name: /^Clipper \(/ }).click();
  await expect(panel).toBeVisible();
  const search = panel.getByRole('searchbox', { name: 'Search clips' });
  await expect(search).toBeFocused();

  // The new clip is first in the history
  await expect(panel.locator('[data-card-index="0"]')).toContainText('Ship the sticky cart today');

  await search.fill('cart');
  await page.keyboard.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect(notes).toContainText('Ship the sticky cart today');
  // Closing the panel hands focus back to the menu bar icon
  await expect(desktop.getByRole('button', { name: /^Clipper \(/ })).toBeFocused();
});

test('the hotkey opens the panel and Esc closes it without closing the demo', async ({ page }) => {
  await openClipper(page);
  const panel = page.getByTestId('clipper-panel');

  await page.keyboard.press('ControlOrMeta+Shift+KeyV');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('clipper-desktop')).toBeVisible();

  // A second Esc reaches the takeover
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('clipper-desktop')).toHaveCount(0, { timeout: 15000 });
});

test('click a line of Paste here.txt and ⌘V pastes there; Claude never reads the secret', async ({ page }) => {
  const desktop = await openClipper(page);
  const notes = page.getByTestId('clipper-notes');

  await desktop.getByRole('button', { name: 'Copy the link' }).click();
  await notes.locator('[data-field="1"]').click();
  await page.keyboard.press('ControlOrMeta+KeyV');
  await expect(notes.locator('[data-field="1"]')).toContainText('developer.apple.com');
  await expect(notes.locator('[data-field="0"]')).toContainText('paste the first line here');

  await desktop.getByRole('button', { name: 'Copy the API key' }).click();
  await page.getByRole('button', { name: 'What’s my API key?' }).click();
  await expect(page.getByText(/can’t see it/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Ask Claude about your clips' })).not.toContainText('sk-demo');
});

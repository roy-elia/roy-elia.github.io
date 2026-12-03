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

test('the shelf trash and ⋯ menu work, and Paste here.txt takes typing', async ({ page }) => {
  const desktop = await openClipper(page);
  const notes = page.getByTestId('clipper-notes');
  const panel = page.getByTestId('clipper-panel');

  // Typing goes on the caret's line
  await notes.locator('[data-field="1"]').click();
  await page.keyboard.type('hi');
  await expect(notes.locator('[data-field="1"]')).toContainText('hi');

  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await page.keyboard.press('ControlOrMeta+Shift+KeyV');
  await expect(panel).toBeVisible();

  // ⋯ opens the shelf's own menu
  await panel.getByRole('button', { name: 'More options' }).click();
  const menu = desktop.getByRole('menu', { name: 'Clipper options' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Clear History…' }).click();

  // Clear asks first, then empties the unpinned history
  const alert = desktop.getByRole('alertdialog', { name: 'Clear history?' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByText('0 clips')).toBeVisible();

  // The trash opens the same alert; Cancel keeps everything
  await panel.getByRole('button', { name: 'Clear history' }).click();
  await alert.getByRole('button', { name: 'Cancel' }).click();
  await expect(alert).toHaveCount(0);
});

test('the coach rings the thing to use next and answers a plain ⌘V', async ({ page }) => {
  const desktop = await openClipper(page);
  const coach = page.getByTestId('clipper-coach');
  const ring = page.getByTestId('clipper-coach-ring');
  const notes = page.getByTestId('clipper-notes');
  const panel = page.getByTestId('clipper-panel');

  await expect(coach).toContainText('1 of 8');
  await expect(coach).toContainText('Copy the first line');
  await expect(ring).toHaveAttribute('data-target', '[data-coach-copy="text"]');
  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await expect(coach).toContainText(/Press (⌃⇧V|Ctrl\+Shift\+V)/);
  await expect(ring).toHaveAttribute('data-target', '[data-coach="icon"]');

  // The popover never blocks a click on what it covers
  await notes.locator('[data-field="0"]').click();
  await page.keyboard.press('ControlOrMeta+KeyV');
  await expect(notes).toContainText('Ship the sticky cart today');
  await expect(coach).toContainText(/Press (⌃⇧V|Ctrl\+Shift\+V) instead/);

  await page.keyboard.press('ControlOrMeta+Shift+KeyV');
  await expect(panel).toBeVisible();
  // Step 4 sends the visitor back for two copies in a row, the case a plain clipboard can't do
  await expect(coach).toContainText('Press Esc');
  await page.keyboard.press('Escape');
  await expect(coach).toContainText('Copy the link');
  await expect(ring).toHaveAttribute('data-target', '[data-coach-copy="link"]');
  await desktop.getByRole('button', { name: 'Copy the link' }).click();
  await desktop.getByRole('button', { name: 'Copy the colour' }).click();
  await page.keyboard.press('ControlOrMeta+Shift+KeyV');
  await expect(coach).toContainText('Click the Link card');
  // The ring and the shelf's own selection are on the same card
  await expect(ring).toHaveAttribute('data-target', '[data-coach-card][data-coach-sample="link"]');
  await expect(panel.locator('[data-coach-sample="link"] [data-card-index]')).toHaveAttribute('tabindex', '0');

  // Hiding the tips brings the sentence under the laptop back, with a way to show them again
  await page.getByRole('button', { name: 'Hide tips' }).click();
  await expect(coach).toHaveCount(0);
  await expect(ring).toHaveCount(0);
  await expect(page.getByText(/Step 4 of 8/)).toBeVisible();
  await page.getByRole('button', { name: 'Show tips' }).click();
  await expect(coach).toBeVisible();
});

// The visitor's keyboard decides which keys the tour shows
for (const [name, platform, panelKeys, stackKeys] of [
  ['a Mac', 'macOS', '⌃⇧V', '⌃⇧C'],
  ['Windows', 'Windows', 'Ctrl+Shift+V', 'Ctrl+Shift+C'],
]) {
  test(`${name} sees its own keys, and an empty Paste Stack stays readable`, async ({ page }) => {
    await page.addInitScript(value => {
      Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: value }) });
    }, platform);
    const desktop = await openClipper(page);
    const coach = page.getByTestId('clipper-coach');
    await desktop.getByRole('button', { name: 'Copy the text' }).click();
    await expect(coach).toContainText(`Press ${panelKeys}`);

    // The stack key with nothing queued opens the empty window: the tip says how to fill it, and sits beside it
    await page.keyboard.press('Control+Shift+KeyC');
    const stack = page.getByTestId('clipper-stack');
    await expect(stack).toBeVisible();
    await expect(coach).toContainText('The stack is empty');
    await expect(coach).not.toContainText('Click Paste Next');
    await expect
      .poll(async () => {
        const a = await coach.boundingBox();
        const b = await stack.boundingBox();
        return a.x + a.width <= b.x || a.y >= b.y + b.height;
      })
      .toBe(true);
    await expect(desktop).not.toContainText(stackKeys === '⌃⇧C' ? 'Ctrl+Shift' : '⇧⌘');
  });
}

import { test, expect } from '@playwright/test';

// Open the Clipper takeover from its project section
async function openClipper(page, platform = 'macOS') {
  // The tour shows the visitor's own keys: pin the platform so a Linux runner reads like the Mac it describes
  await page.addInitScript(value => {
    Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: value }) });
  }, platform);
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

test('⇧⌘V caught by the real Clipper app still opens the demo shelf', async ({ page }) => {
  await openClipper(page);
  const panel = page.getByTestId('clipper-panel');

  // The OS hands V to Clipper: the page sees only ⇧ and ⌘ go down, then loses focus
  await page.keyboard.down('Shift');
  await page.keyboard.down('Meta');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('Meta');
  await page.keyboard.up('Shift');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  // From then on the demo teaches ⌃⇧V, which the real Clipper leaves alone
  await expect(page.getByRole('button', { name: /^Open shelf/ })).toContainText('⌃⇧V');
  await page.keyboard.press('Control+Shift+KeyV');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');

  // ⇧ alone, then leaving the browser, opens nothing
  await page.keyboard.down('Shift');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('Shift');
  await expect(panel).toHaveCount(0);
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
  await expect(coach).toContainText('Press ⇧⌘V');
  await expect(ring).toHaveAttribute('data-target', '[data-coach="icon"]');

  // The popover never blocks a click on what it covers
  await notes.locator('[data-field="0"]').click();
  await page.keyboard.press('ControlOrMeta+KeyV');
  await expect(notes).toContainText('Ship the sticky cart today');
  await expect(coach).toContainText('Press ⇧⌘V instead');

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

test('the coach points into a card menu, stays off the Paste Stack, and moves on once it is empty', async ({ page }) => {
  const desktop = await openClipper(page);
  const coach = page.getByTestId('clipper-coach');
  const ring = page.getByTestId('clipper-coach-ring');
  const notes = page.getByTestId('clipper-notes');
  const panel = page.getByTestId('clipper-panel');
  const card = sample => panel.locator(`[data-coach-sample="${sample}"] [data-card-index]`);
  const shelf = () => page.keyboard.press('ControlOrMeta+Shift+KeyV');
  const box = async locator => locator.boundingBox();
  const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  // Steps 1 to 6, quickly
  await desktop.locator('[data-coach-copy="text"]').click();
  await shelf();
  await card('text').click();
  await desktop.locator('[data-coach-copy="link"]').click();
  await desktop.locator('[data-coach-copy="color"]').click();
  await notes.locator('[data-field="1"]').click();
  await shelf();
  await card('link').click();
  await notes.locator('[data-field="2"]').click();
  await shelf();
  await card('color').click();
  await desktop.locator('[data-coach-copy="secret"]').click();
  await shelf();
  await panel.locator('[data-add-board]').click();
  // The name field takes the focus a frame later
  await expect(panel.getByLabel('New pinboard name')).toBeFocused();
  await page.keyboard.type('Keys');
  await page.keyboard.press('Enter');
  await panel.locator('[data-coach-card="0"] [data-card-index]').click({ button: 'right' });
  await expect(ring).toHaveAttribute('data-target', '[data-menu-key="pin:Keys"]');
  await page.locator('[data-menu-key="pin:Keys"]').click();

  // Step 7: the open menu gets the ring on Add to Paste Stack, which also has the focus
  await panel.locator('[data-coach-card="0"] [data-card-index]').click({ button: 'right' });
  const add = page.locator('[data-menu-key="stack"]');
  await expect(ring).toHaveAttribute('data-target', '[data-menu-key="stack"]');
  await expect(add).toBeFocused();
  await expect(coach).toContainText('Click Add to Paste Stack');
  await expect(coach).not.toHaveAttribute('style', /opacity: 0/);
  await add.click();

  // The Paste Stack window: the popover stays off its list
  await panel.getByRole('button', { name: /options|more/i }).first().click();
  await page.getByRole('menuitem', { name: 'Show Paste Stack' }).click();
  const stack = page.getByTestId('clipper-stack');
  await expect(coach).toContainText('Click Paste Next');
  await page.waitForTimeout(400);
  expect(apart(await box(coach), await box(stack))).toBe(true);
  await page.screenshot({ path: 'test-results/coach-stack.png' });

  // Pasted: the popover leaves Paste Next for the next step
  await stack.getByRole('button', { name: 'Paste Next' }).click();
  await expect(coach).not.toContainText('Paste Next');
  await page.screenshot({ path: 'test-results/coach-stack-empty.png' });
});

test('Windows visitors see Ctrl shortcuts, and a Win+Shift shortcut opens nothing', async ({ page }) => {
  const desktop = await openClipper(page, 'Windows');
  const coach = page.getByTestId('clipper-coach');
  const panel = page.getByTestId('clipper-panel');
  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await expect(coach).toContainText('Press Ctrl+Shift+V');
  await expect(desktop).not.toContainText('⇧⌘');

  await page.keyboard.down('Shift');
  await page.keyboard.down('Meta');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('Meta');
  await page.keyboard.up('Shift');
  await expect(panel).toBeHidden();

  await page.keyboard.press('Control+Shift+KeyV');
  await expect(panel).toBeVisible();
});

test('an empty Paste Stack opened early: the tour says to close it, not to press keys behind it', async ({ page }) => {
  const desktop = await openClipper(page);
  const coach = page.getByTestId('clipper-coach');
  const ring = page.getByTestId('clipper-coach-ring');
  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await page.keyboard.press('ControlOrMeta+Shift+KeyC');

  await expect(coach).toContainText('Close this window');
  await expect(ring).toHaveAttribute('data-target', '[data-coach="stack-close"]');
  // On a laptop screen with room under the window: close to it, and not on top of it
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect
    .poll(async () => {
      const tip = await coach.boundingBox();
      const win = await page.getByTestId('clipper-stack').boundingBox();
      const gap = tip.y - (win.y + win.height);
      return gap >= 0 && gap < 40;
    })
    .toBe(true);
  await page.screenshot({ path: 'test-results/coach-stack-early.png' });
  await page.getByRole('button', { name: 'Hide tips' }).click();
  await expect(page.getByText(/Close the Paste Stack/)).toBeVisible();
  await expect(page.getByText(/Click Paste Next/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Close Paste Stack' }).click();
  await expect(page.getByText(/open Clipper’s shelf/)).toBeVisible();
});

test('the shelf rises its full height from the screen’s edge, tips wait for it, and it closes at once', async ({ page }) => {
  const desktop = await openClipper(page);
  const panel = page.getByTestId('clipper-panel');
  const coach = page.getByTestId('clipper-coach');
  await desktop.getByRole('button', { name: 'Copy the text' }).click();
  await expect(coach).toContainText('Press ⇧⌘V');
  // Notes each frame from the first one with the shelf in it
  await page.evaluate(() => {
    window.rise = [];
    const note = () => {
      const shelf = document.querySelector('[data-testid="clipper-panel"]');
      const tip = document.querySelector('[data-testid="clipper-coach"]');
      const screen = document.querySelector('[data-testid="clipper-desktop"]').getBoundingClientRect();
      if (shelf)
        window.rise.push({
          top: shelf.getBoundingClientRect().top - screen.bottom,
          tip: getComputedStyle(tip).visibility === 'visible' && Number(getComputedStyle(tip).opacity) > 0,
          ring: Boolean(document.querySelector('[data-testid="clipper-coach-ring"]')),
        });
      requestAnimationFrame(note);
    };
    note();
  });
  await page.keyboard.press('ControlOrMeta+Shift+KeyV');
  // Typed while it is still coming up: the words land in the search and the screen does not scroll to them
  await page.waitForFunction(() => document.activeElement?.type === 'search');
  await page.keyboard.type('ship');
  await expect(panel.getByRole('searchbox', { name: 'Search clips' })).toHaveValue('ship');
  await expect(coach).toHaveCSS('opacity', '1');
  await expect(coach).toContainText('Click this card');
  const rise = await page.evaluate(() => window.rise);
  const rest = rise.at(-1).top;
  expect(rise[0].top).toBeGreaterThan(rest * 0.6);
  for (const frame of rise.filter(({ top }) => top > rest + 1)) expect(frame).toMatchObject({ tip: false, ring: false });
  expect(await desktop.evaluate(el => el.scrollTop)).toBe(0);

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0, { timeout: 200 });
});

test('the tour ends with its Paste Stack window open: the last tip is right, and then goes', async ({ page }) => {
  const desktop = await openClipper(page);
  const coach = page.getByTestId('clipper-coach');
  const notes = page.getByTestId('clipper-notes');
  const panel = page.getByTestId('clipper-panel');
  const card = sample => panel.locator(`[data-coach-sample="${sample}"] [data-card-index]`);
  const shelf = () => page.keyboard.press('ControlOrMeta+Shift+KeyV');
  await desktop.locator('[data-coach-copy="text"]').click();
  await shelf();
  await card('text').click();
  await desktop.locator('[data-coach-copy="link"]').click();
  await desktop.locator('[data-coach-copy="color"]').click();
  await notes.locator('[data-field="1"]').click();
  await shelf();
  await card('link').click();
  await notes.locator('[data-field="2"]').click();
  await shelf();
  await card('color').click();
  await desktop.locator('[data-coach-copy="secret"]').click();
  await shelf();
  await panel.locator('[data-add-board]').click();
  await expect(panel.getByLabel('New pinboard name')).toBeFocused();
  await page.keyboard.type('Keys');
  await page.keyboard.press('Enter');
  await panel.locator('[data-coach-card="0"] [data-card-index]').click({ button: 'right' });
  await page.locator('[data-menu-key="pin:Keys"]').click();
  await panel.locator('[data-coach-card="0"] [data-card-index]').click({ button: 'right' });
  await page.locator('[data-menu-key="stack"]').click();
  await panel.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Show Paste Stack' }).click();
  await page.getByTestId('clipper-stack').getByRole('button', { name: 'Paste Next' }).click();
  await page.getByRole('button', { name: 'What’s my API key?' }).click();

  await expect(coach).toContainText('That’s the tour');
  await expect(coach).not.toContainText('Close this window');
  await expect(coach).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByTestId('clipper-coach-ring')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show tips' })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the shelf’s Clipboard tab and + do not overlap', async ({ page }) => {
    await page.goto('/demo/clipper', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Open shelf/ }).click();
    const panel = page.getByTestId('clipper-panel');
    // The first card has the focus, not the search: no keyboard comes up, and the pinboards keep their room
    await expect(panel.locator('[data-card-index="0"]')).toBeFocused();
    await page.waitForTimeout(700);
    const tab = await panel.locator('[data-board-tab="__clipboard"]').boundingBox();
    const plus = await panel.locator('[data-add-board]').boundingBox();
    const count = await panel.getByText(/^\d+ clips?$/).boundingBox();
    expect(plus.x).toBeGreaterThanOrEqual(tab.x + tab.width);
    expect(plus.x + plus.width).toBeLessThanOrEqual(count.x);
  });

  for (const width of [320, 390]) {
    test(`every button under the screen is on the screen at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/demo/clipper', { waitUntil: 'networkidle' });
      for (const name of [/^Open shelf/, 'Hide tips', 'Ask Claude', 'Reset']) {
        const box = await page.getByRole('button', { name }).first().boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });
  }
});

// Between the phone layout and the full window, the desktop shares the row with Claude
for (const [width, height] of [[900, 700], [1024, 768]]) {
  test(`the desktop fits its place at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openClipper(page);
    const cut = await page.getByTestId('clipper-desktop').evaluate(desktop => desktop.scrollWidth - desktop.clientWidth
      + Math.round(desktop.getBoundingClientRect().right - desktop.parentElement.getBoundingClientRect().right));
    expect(cut).toBeLessThanOrEqual(0);
  });
}

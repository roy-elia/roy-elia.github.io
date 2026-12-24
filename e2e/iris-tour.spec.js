import { test, expect } from '@playwright/test';

// The Iris tour: the ring and tip follow a real drag, a key switch mid-drag, a drop on a petal,
// Quick Look and a Zip of several files
const center = async loc => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function startDrag(page, loc) {
  const c = await center(loc);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(c.x + i * 6, c.y + i * 4);
}

// The demo reads the visitor's keys from the platform (Playwright's Desktop Chrome says Windows), so each test pins one
const asComputer = (page, platform, uaPlatform) =>
  page.addInitScript(
    ([p, u]) => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => p });
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => ({ platform: u }) });
    },
    [platform, uaPlatform]
  );

async function dropOn(page, title) {
  const petal = page.locator(`[data-coach-item="${title}"]`).first();
  // The wheel animates in (or swaps when a key changes it): aim once it has settled
  await expect(petal).toBeVisible();
  await page.waitForTimeout(400);
  const c = await center(petal);
  await page.mouse.move(c.x, c.y, { steps: 8 });
  await page.mouse.up();
}

test('the Iris tour visits all three wheels and does one thing on each', async ({ page }) => {
  await asComputer(page, 'MacIntel', 'macOS');
  await page.goto('/demo/iris');
  const aurora = page.locator('[data-file="aurora"]').first();
  await aurora.waitFor();
  const coach = page.getByTestId('iris-coach');
  const ring = page.getByTestId('iris-coach-ring');
  const wheelEl = page.locator('[data-coach="wheel"]');

  await expect(coach).toContainText('1 of 7');
  await expect(ring).toHaveAttribute('data-target', '[data-file="aurora"] [data-coach-icon]');

  // ⇧ opens Convert; the tour asks for the other two keys and says a second press turns the page
  await startDrag(page, aurora);
  await page.keyboard.down('Shift');
  await expect(coach).toContainText('Now press ⌘, then ⌃');
  // No ring round the wheel: the wheel is the focus already
  await expect(ring).toHaveCount(0);
  await page.keyboard.up('Shift');
  await page.keyboard.down('Meta');
  await expect(coach).toContainText('Now press ⌃');
  await page.keyboard.up('Meta');
  await page.keyboard.down('Control');

  // Back on ⇧ Convert, ⇧ again turns its page, and the new petals light in turn
  await expect(coach).toContainText('Press ⇧ for Convert');
  await page.keyboard.up('Control');
  await page.keyboard.down('Shift');
  await expect(coach).toContainText('Press ⇧ again');
  await expect(wheelEl.locator('p')).toHaveText('Press ⇧ again for more');
  await page.keyboard.up('Shift');
  await page.keyboard.down('Shift');
  await expect(wheelEl).toHaveAttribute('aria-label', /Convert wheel, page 2 of/);
  await expect(wheelEl).toHaveAttribute('data-fresh', 'true');

  // Any format counts, right here on the second page: nothing glows, the visitor picks
  await expect(coach).toContainText('Let go over any format');
  await expect(wheelEl.locator('[data-glow]')).toHaveCount(0);
  await dropOn(page, 'BMP');
  await page.keyboard.up('Shift');
  await expect(page.getByText(/saved 1 file/)).toBeVisible();

  // ⌘ Tools: Compress
  await expect(coach).toContainText('Drag aurora.png, hold ⌘');
  await startDrag(page, aurora);
  await page.mouse.move(400, 400, { steps: 4 });
  await expect(page.getByText(/^Hold/)).toHaveCount(0);
  await page.keyboard.down('Meta');
  await expect(coach).toContainText('Let go over Compress');
  // Past the wheel steps the wheel's own "again for more" label stays away, beside the tip
  await expect(wheelEl.locator('p')).toHaveCount(0);
  await dropOn(page, 'Compress');
  await page.keyboard.up('Meta');
  await expect(coach).toContainText('Double-click aurora.png');

  // Quick Look opens once the Compress job has finished, as Finder's would
  await expect(async () => {
    await aurora.dblclick();
    await expect(coach).toHaveCSS('opacity', '0', { timeout: 1000 });
  }).toPass({ timeout: 10000 });
  await page.keyboard.press('Escape');

  // ⌃ Actions on several files: Zip
  await expect(coach).toContainText('Select a few files');
  await page.locator('[data-file="part1"]').first().click();
  await page.keyboard.press('ControlOrMeta+KeyA');
  await expect(coach).toContainText('Drag them, hold ⌃');
  await startDrag(page, page.locator('[data-file="memo"]').first());
  await page.keyboard.down('Control');
  await expect(coach).toContainText('Let go over Zip');
  await expect(page.locator('[data-coach-item="Zip"]')).toHaveAttribute('data-glow', 'true');
  await dropOn(page, 'Zip');
  await page.keyboard.up('Control');
  // The end points at the real app
  await expect(coach).toContainText('That’s the Iris tour');
  await expect(ring).toHaveAttribute('data-target', '[data-coach="watch"]');

  // Hide tips brings the old one-line hint back
  await page.getByRole('button', { name: 'Hide tips' }).click();
  await expect(coach).toHaveCount(0);
  await expect(page.getByText('Drag a file and hold ⇧, ⌘ or ⌃, or select it and pick a wheel above')).toBeVisible();
});

test('on a PC the tour says Shift, Ctrl and Alt, and those keys open the wheels', async ({ page }) => {
  await asComputer(page, 'Win32', 'Windows');
  await page.goto('/demo/iris');
  const aurora = page.locator('[data-file="aurora"]').first();
  await aurora.waitFor();
  const coach = page.getByTestId('iris-coach');
  await expect(coach).toContainText('Drag aurora.png, hold Shift');
  await expect(page.locator('[data-coach-kind="tools"]')).toContainText('Ctrl');

  await startDrag(page, aurora);
  await page.keyboard.down('Shift');
  await expect(coach).toContainText('Now press Ctrl, then Alt');
  const wheel = page.locator('[data-coach="wheel"]');
  await expect(wheel).toHaveAttribute('aria-label', /^Convert wheel/);
  // The wheel itself says its key turns the page
  await expect(wheel.locator('p')).toHaveText('Press Shift again for more');
  await page.keyboard.up('Shift');
  await page.keyboard.down('Control');
  await expect(wheel).toHaveAttribute('aria-label', /^Tools wheel/);
  await page.keyboard.up('Control');
  await page.keyboard.down('Alt');
  await expect(wheel).toHaveAttribute('aria-label', /^Actions wheel/);
  await expect(coach).toContainText('Press Shift for Convert');
  await page.keyboard.up('Alt');
  await page.mouse.up();
});

for (const [key, name] of [['Shift', 'Convert'], ['Meta', 'Tools'], ['Control', 'Actions']]) {
  test(`${key} held before the drag begins opens ${name}`, async ({ page }) => {
    await asComputer(page, 'MacIntel', 'macOS');
    await page.goto('/demo/iris');
    const aurora = page.locator('[data-file="aurora"]').first();
    await aurora.waitFor();
    const from = await center(aurora);
    await page.mouse.move(from.x, from.y);
    await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 60, { steps: 6 });
    await expect(page.locator('[data-coach="wheel"]')).toHaveAttribute('aria-label', new RegExp(name));
    await page.mouse.up();
    await page.keyboard.up(key);
  });
}

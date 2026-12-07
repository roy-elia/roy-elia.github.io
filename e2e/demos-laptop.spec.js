import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('iris', () => {
  // These tests press the Mac keys (⇧ ⌘ ⌃), and Playwright's Desktop Chrome says Windows, which gets Shift, Ctrl and Alt
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => ({ platform: 'macOS' }) });
    });
  });

  // The centre of an element, in page coordinates
  const centre = async locator => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  // Drags `name` a little way and leaves the mouse button held
  const pickUp = async (page, name) => {
    const file = page.getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) });
    await expect(file).toBeVisible();
    const start = await centre(file);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 60, start.y + 40, { steps: 6 });
  };

  // Moves onto a petal until it lights (the wheel grows open under the pointer)
  const aim = async (page, wheel, title) => {
    const petal = wheel.getByRole('button', { name: title, exact: true });
    await expect(async () => {
      const target = await centre(petal);
      await page.mouse.move(target.x, target.y, { steps: 4 });
      await expect(petal).toHaveAttribute('data-hot', 'true', { timeout: 500 });
    }).toPass({ timeout: 15_000 });
  };

  test('iris: drag a file, hold Shift, drop it on WebP, and aurora.webp appears', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto('/demo/iris');
    await pickUp(page, 'aurora.png');
    await page.keyboard.down('Shift');
    const wheel = page.getByRole('group', { name: /Convert wheel, page 1 of 2/ });
    await expect(wheel).toBeVisible();
    for (const title of ['PNG', 'PDF', 'JPEG', 'HEIC', 'AVIF', 'TIFF', 'WebP', 'GIF']) {
      await expect(wheel.getByRole('button', { name: title, exact: true })).toHaveCount(1);
    }
    await aim(page, wheel, 'WebP');
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(wheel).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^aurora\.webp/ })).toBeVisible();
    await expect(page.getByText('Convert to WebP: saved 1 file')).toBeVisible();
    // Undo takes the new file away again
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: /^aurora\.webp/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('iris: switching keys mid-drag switches wheels, and a drop off the petals cancels', async ({ page }) => {
    await page.goto('/demo/iris');
    await pickUp(page, 'lisbon-trip.jpg');
    await page.keyboard.down('Shift');
    await expect(page.getByRole('group', { name: /Convert wheel/ })).toBeVisible();
    await page.keyboard.up('Shift');
    await page.keyboard.down('Meta');
    const tools = page.getByRole('group', { name: /Tools wheel/ });
    for (const title of ['Compress', 'Metadata', 'Annotate', 'Redact', 'Crop', 'Add BG', 'Resize']) {
      await expect(tools.getByRole('button', { name: title, exact: true })).toHaveCount(1);
    }
    await page.keyboard.up('Meta');
    await page.keyboard.down('Control');
    const actions = page.getByRole('group', { name: /Actions wheel/ });
    await expect(actions.getByRole('button', { name: 'Zip', exact: true })).toHaveCount(1);
    // Let go in the centre hole
    const hub = await centre(actions);
    await page.mouse.move(hub.x, hub.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    await expect(actions).toHaveCount(0);
    await expect(page.locator('[data-file]')).toHaveCount(6);
  });

  test('iris: select everything, drag, hold Control and drop on Zip for Archive.zip', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: /^part1\.pdf/ }).focus();
    await page.keyboard.press('ControlOrMeta+a');
    await expect(page.locator('[data-file][data-selected]')).toHaveCount(6);
    await pickUp(page, 'part1.pdf');
    await page.keyboard.down('Control');
    const wheel = page.getByRole('group', { name: /Actions wheel/ });
    await aim(page, wheel, 'Zip');
    await page.mouse.up();
    await page.keyboard.up('Control');
    await expect(page.getByRole('button', { name: /^Archive\.zip/ })).toBeVisible();
    await expect(page.getByText('Zip: saved 1 file')).toBeVisible();
  });

  test('iris works from the keyboard: Tools, Metadata, Strip All Metadata', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: 'Tools' }).click();
    await page.getByRole('button', { name: /^lisbon-trip\.jpg/ }).focus();
    await page.keyboard.press('Enter');
    const wheel = page.getByRole('group', { name: /Tools wheel/ });
    await expect(wheel.getByRole('button', { name: 'Compress', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(wheel.getByRole('button', { name: 'Metadata', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: 'Metadata' });
    await expect(panel.getByRole('textbox', { name: 'Title' })).toBeFocused();
    await panel.getByRole('button', { name: 'Strip All Metadata' }).click();
    await expect(page.getByRole('button', { name: /^lisbon-trip no-metadata\.jpg/ })).toBeVisible({ timeout: 4000 });
  });

  test('iris: a click selects, a wheel button opens that wheel, and the hub turns the page', async ({ page }) => {
    await page.goto('/demo/iris');
    const aurora = page.getByRole('button', { name: /^aurora\.png/ });
    await aurora.click();
    // A click selects, as in Finder: no wheel until a wheel button is pressed
    await expect(aurora).toHaveAttribute('data-selected', 'true');
    await expect(page.getByRole('group', { name: /wheel, page/ })).toHaveCount(0);
    await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Convert/ }).click();
    const wheel = page.getByRole('group', { name: /Convert wheel, page 1 of 2/ });
    await expect(wheel).toBeVisible();
    const hub = await centre(wheel);
    await page.mouse.click(hub.x, hub.y);
    // The new page's first petal takes focus; the arrows move round the wheel
    const second = page.getByRole('group', { name: /page 2 of 2/ });
    await expect(second.getByRole('button', { name: 'BMP', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(second.getByRole('button', { name: 'ICO', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^aurora\.ico/ })).toBeVisible({ timeout: 4000 });
    // Reset puts the folder back
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByRole('button', { name: /^aurora\.ico/ })).toHaveCount(0);
  });

  test('iris: a wheel button with nothing selected opens it on the first file', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Actions/ }).click();
    await expect(page.getByRole('group', { name: /Actions wheel/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^aurora\.png/ })).toHaveAttribute('data-selected', 'true');
  });

  test('iris: double-click opens Quick Look, Space and Esc close it', async ({ page }) => {
    await page.goto('/demo/iris');
    const checks = [
      ['lisbon-trip.jpg', 'Open with Preview'],
      ['sunset.mp4', 'Open with QuickTime Player'],
      ['voice-memo.wav', 'Open with QuickTime Player'],
      ['part1.pdf', 'Open with Preview'],
    ];
    for (const [name, app] of checks) {
      const file = page.getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) });
      await file.dblclick();
      const look = page.getByRole('dialog', { name });
      await expect(look).toBeVisible();
      await expect(look.getByText(app)).toBeVisible();
      await expect(page.getByRole('group', { name: /wheel, page/ })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(look).toHaveCount(0);
      await expect(file).toBeFocused();
    }
    // Space on a focused file opens it, and again closes it
    await page.keyboard.press(' ');
    await expect(page.getByRole('dialog', { name: 'part1.pdf' })).toBeVisible();
    await page.keyboard.press(' ');
    await expect(page.getByRole('dialog', { name: 'part1.pdf' })).toHaveCount(0);
  });

  test('iris: Full screen puts the whole demo on the display, and Esc leaves', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: 'Full screen' }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
    // The wheel buttons still work in full screen
    await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Tools/ }).click();
    await expect(page.getByRole('group', { name: /Tools wheel/ })).toBeVisible();
    await page.getByRole('button', { name: 'Exit full screen' }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
    await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
  });

  test('iris keeps the real footage one click away, with chapters', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: 'Watch the real app' }).click();
    const video = page.locator('video');
    await expect(video).toHaveAttribute('poster', /\/media\/iris-footage\.jpg/);
    const list = page.getByRole('list', { name: 'Chapters' });
    const titles = ['Convert a file', 'Three wheels', 'Strip metadata', 'Compress video', 'Document to PDF', 'Zip everything'];
    for (const title of titles) {
      await expect(list.getByRole('button', { name: new RegExp(title) })).toBeVisible();
    }
    // A later chapter loads its own part of the footage and plays from there
    await list.getByRole('button', { name: /Strip metadata/ }).click();
    await expect(list.getByRole('button', { name: /Strip metadata/ })).toHaveAttribute('aria-current', 'step');
    await expect.poll(() => video.evaluate(v => v.currentSrc)).toMatch(/\/media\/footage\/iris-3\./);
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0.5);
    await page.getByRole('button', { name: 'Try it' }).click();
    await expect(page.getByRole('button', { name: /^aurora\.png/ })).toBeVisible();
  });
});

// The demo opens on the live site; the form is under "Quick try"
async function openQuickTry(page) {
  await page.route('https://mais-frontend-psi.vercel.app/**', r => r.abort());
  await page.goto('/demo/mais');
  // The demo is lazy-loaded; retry the click until it has hydrated.
  await expect(async () => {
    await page.getByRole('button', { name: 'Quick try', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Predict Year' })).toBeVisible({
      timeout: 500,
    });
  }).toPass();
}

test.describe('mais', () => {
  test('mais opens on the live site in the laptop screen', async ({ page }) => {
    await page.goto('/demo/mais');
    await expect(page.getByRole('button', { name: 'Live' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const frame = page.locator('iframe[src^="https://mais-frontend-psi.vercel.app"]');
    await expect(frame).toHaveAttribute('width', '1024');
    await expect(page.getByRole('link', { name: /Open Chronolex/ })).toHaveAttribute(
      'href',
      'https://mais-frontend-psi.vercel.app'
    );
  });

  test('mais offers the quick try when the live site is slow', async ({ page }) => {
    await page.clock.install();
    await page.route('https://mais-frontend-psi.vercel.app/**', () => {}); // never answers
    // The framed site never loads, so neither does the page: wait for the DOM only
    await page.goto('/demo/mais', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.clock.fastForward(8500);
    await page.getByRole('button', { name: 'Use the quick try' }).click();
    await expect(page.getByRole('button', { name: 'Quick try', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Predict Year' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
  });

  test('mais keeps the still and offers the quick try when the live site is unreachable', async ({
    page,
  }) => {
    // An aborted frame still fires load (on the browser's error page)
    await page.route('https://mais-frontend-psi.vercel.app/**', r => r.abort());
    await page.goto('/demo/mais');
    await expect(page.getByRole('alert')).toContainText('didn’t load', { timeout: 15_000 });
    await expect(page.locator('img[src*="mais-live.jpg"]')).toBeVisible();
    await expect
      .poll(() =>
        page.locator('img[src*="mais-live.jpg"]').evaluate(img => {
          const poster = img.parentElement;
          return Number(getComputedStyle(poster).opacity);
        })
      )
      .toBe(1);
  });

  test('mais fallback', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2020', { exact: true })).toBeVisible();
  });

  test('mais keeps focus in the demo while it waits', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Predict Year' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toBeFocused();
  });

  test('mais live answer', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ predicted_year: 2013 }),
      })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await expect(page.getByText('2013', { exact: true })).toBeVisible();
    await expect(page.getByText('saved example')).toHaveCount(0);
  });

  test('mais still waking after 8s shows the saved example', async ({ page }) => {
    await page.clock.install();
    await page.route('**/maisproject.onrender.com/predict', () => {}); // never answers
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Predict Year' }).click();
    await expect(page.getByText(/Waking the model…/)).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2020', { exact: true })).toBeVisible();
  });
});

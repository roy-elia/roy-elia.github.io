import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('iris', () => {
  // The centre of an element, in page coordinates
  const centre = async locator => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test('iris: drag a file, drop it on JPEG, and beach.jpg appears beside it', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto('/demo/iris');
    const file = page.getByRole('button', { name: /^beach\.heic/ });
    await expect(file).toBeVisible();
    const start = await centre(file);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 30, { steps: 5 });
    const wheel = page.getByRole('group', { name: /Convert wheel, page 1 of 2/ });
    await expect(wheel).toBeVisible();
    for (const title of ['PNG', 'PDF', 'JPEG', 'HEIC', 'AVIF', 'TIFF', 'WebP', 'GIF']) {
      await expect(wheel.getByRole('button', { name: title, exact: true })).toHaveCount(1);
    }
    // Hovering a petal lights it and names it in the centre
    const jpeg = wheel.getByRole('button', { name: 'JPEG', exact: true });
    // The wheel grows open under the pointer: aim again until the petal sits where it lands
    await expect(async () => {
      const target = await centre(jpeg);
      await page.mouse.move(target.x, target.y, { steps: 4 });
      await expect(jpeg).toHaveAttribute('data-hot', 'true', { timeout: 500 });
    }).toPass({ timeout: 15_000 });
    await page.mouse.up();
    await expect(wheel).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Convert to JPEG' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^beach\.jpg/ })).toBeVisible();
    await expect(page.getByText('Convert to JPEG: saved 1 file')).toBeVisible();
    // Reset puts the desktop back
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByRole('button', { name: /^beach\.jpg/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('iris: a drop off the petals cancels', async ({ page }) => {
    await page.goto('/demo/iris');
    const file = page.getByRole('button', { name: /^notes\.pdf/ });
    const start = await centre(file);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y, { steps: 5 });
    const wheel = page.getByRole('group', { name: /Convert wheel/ });
    await expect(wheel.getByRole('button', { name: 'DOCX', exact: true })).toHaveCount(1);
    // Let go in the centre hole
    const hub = await centre(wheel);
    await page.mouse.move(hub.x, hub.y, { steps: 4 });
    await page.mouse.up();
    await expect(wheel).toHaveCount(0);
    await expect(page.locator('[data-file]')).toHaveCount(3);
  });

  test('iris works from the keyboard: Enter opens the wheel, arrows move, Enter runs', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: 'Tools' }).click();
    const file = page.getByRole('button', { name: /^beach\.heic/ });
    await file.focus();
    await page.keyboard.press('Enter');
    const wheel = page.getByRole('group', { name: /Tools wheel/ });
    await expect(wheel.getByRole('button', { name: 'Compress', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(wheel.getByRole('button', { name: 'Metadata', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^beach-compressed\.heic/ })).toBeVisible({ timeout: 4000 });
  });

  test('iris tap opens the wheel and the hub turns the page', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: /^beach\.heic/ }).click();
    const wheel = page.getByRole('group', { name: /Convert wheel, page 1 of 2/ });
    await expect(wheel).toBeVisible();
    const hub = await centre(wheel);
    await page.mouse.click(hub.x, hub.y);
    await expect(page.getByRole('group', { name: /Convert wheel, page 2 of 2/ })).toBeVisible();
    // The new page's first petal takes focus; the arrows move round the wheel
    const second = page.getByRole('group', { name: /page 2 of 2/ });
    await expect(second.getByRole('button', { name: 'BMP', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(second.getByRole('button', { name: 'ICO', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^beach\.ico/ })).toBeVisible({ timeout: 4000 });
  });

  test('iris keeps the real footage one click away, with chapters', async ({ page }) => {
    await page.goto('/demo/iris');
    await page.getByRole('button', { name: 'Watch the real app' }).click();
    const video = page.locator('video');
    await expect(video).toHaveAttribute('poster', /\/media\/iris-footage\.jpg/);
    const list = page.getByRole('list', { name: 'Chapters' });
    const titles = ['Six sample files', 'Convert an image', 'Strip metadata', 'Merge PDFs', 'Video to GIF', 'Audio to MP3', 'Zip everything'];
    for (const title of titles) {
      await expect(list.getByRole('button', { name: new RegExp(title) })).toBeVisible();
    }
    // A later chapter loads its own part of the footage and plays from there
    await list.getByRole('button', { name: /Merge PDFs/ }).click();
    await expect(list.getByRole('button', { name: /Merge PDFs/ })).toHaveAttribute('aria-current', 'step');
    await expect.poll(() => video.evaluate(v => v.currentSrc)).toMatch(/\/media\/footage\/iris-5\./);
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0.5);
    await page.getByRole('button', { name: 'Try it' }).click();
    await expect(page.getByRole('button', { name: /^beach\.heic/ })).toBeVisible();
  });
});

// The demo opens on the live site; the form is under "Quick try"
async function openQuickTry(page) {
  await page.route('https://mais-frontend-psi.vercel.app/**', r => r.abort());
  await page.goto('/demo/mais');
  // The demo is lazy-loaded; retry the click until it has hydrated.
  await expect(async () => {
    await page.getByRole('button', { name: 'Quick try' }).click();
    await expect(page.getByRole('button', { name: 'Guess the year' })).toBeVisible({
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
    await expect(frame).toHaveAttribute('width', '1280');
    await expect(page.getByRole('link', { name: /Open in new tab/ })).toHaveAttribute(
      'href',
      'https://mais-frontend-psi.vercel.app'
    );
  });

  test('mais offers the quick try when the live site is slow', async ({ page }) => {
    await page.clock.install();
    await page.route('https://mais-frontend-psi.vercel.app/**', () => {}); // never answers
    await page.goto('/demo/mais');
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.clock.fastForward(8500);
    await page.getByRole('button', { name: 'Use the quick try' }).click();
    await expect(page.getByRole('button', { name: 'Quick try' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.getByRole('button', { name: 'Guess the year' })).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
  });

  test('mais fallback', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });

  test('mais keeps focus in the demo while it waits', async ({ page }) => {
    await page.route('**/maisproject.onrender.com/predict', r =>
      r.fulfill({ status: 503, body: '{}' })
    );
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).focus();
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
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('2013', { exact: true })).toBeVisible();
    await expect(page.getByText('saved example')).toHaveCount(0);
  });

  test('mais still waking after 8s shows the saved example', async ({ page }) => {
    await page.clock.install();
    await page.route('**/maisproject.onrender.com/predict', () => {}); // never answers
    await openQuickTry(page);
    await page.getByRole('button', { name: 'Guess the year' }).click();
    await expect(page.getByText('Waking the model…')).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByText('saved example')).toBeVisible();
    await expect(page.getByText('2010', { exact: true })).toBeVisible();
  });
});

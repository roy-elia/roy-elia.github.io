import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('iris', () => {
  test('iris click sample', async ({ page }) => {
    await page.goto('/demo/iris');
    // The demo is lazy-loaded; retry the click until it has hydrated.
    await expect(async () => {
      await page.getByRole('button', { name: 'beach.heic' }).click();
      await expect(page.getByRole('button', { name: /Convert/ })).toBeVisible({ timeout: 500 });
    }).toPass();
    await expect(page.getByRole('button', { name: /Convert/ })).toBeFocused();
    await page.getByRole('button', { name: /Convert/ }).click();
    await expect(page.getByText('beach.jpg')).toBeVisible({ timeout: 2500 });
  });

  test('iris Esc closes the wheel from the keyboard', async ({ page }) => {
    await page.goto('/demo/iris');
    await expect(async () => {
      await page.getByRole('button', { name: 'beach.heic' }).click();
      await expect(page.getByRole('button', { name: /Convert/ })).toBeFocused({ timeout: 500 });
    }).toPass();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Convert/ })).toHaveCount(0);
  });

  test('iris drop', async ({ page }) => {
    await page.goto('/demo/iris');
    const long = 'a'.repeat(60) + '.png';
    const dataTransfer = await page.evaluateHandle(name => {
      const dt = new DataTransfer();
      dt.items.add(new File(['x'], name));
      return dt;
    }, long);
    await expect(async () => {
      await page.getByText('Tap beach.heic').dispatchEvent('drop', { dataTransfer });
      await expect(page.getByRole('button', { name: /Redact/ })).toBeVisible({ timeout: 500 });
    }).toPass();
    const shown = await page.getByTitle(long).innerText();
    expect(shown.endsWith('…')).toBe(true);
    expect(shown.length).toBe(38);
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

import { test, expect } from '@playwright/test';

test.use({ colorScheme: 'dark' });

test('brand', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Roy Elia/);

  const body = await page.locator('body').innerText();
  expect(body.match(/Hamish/g)).toHaveLength(1);
  await expect(page.locator('footer')).toContainText('Hamish Williams');

  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent')
  );
  expect(accent).toContain('142');

  const href = await page.locator('a[href^="mailto:"]').first().getAttribute('href');
  expect(href).not.toBe('mailto:[EMAIL]');
  expect(href).toContain('@outlook.com');
});

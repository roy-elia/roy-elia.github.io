import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 812 } });

test('pipeline approve', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('SHA-256')).toBeVisible();
});

test('pipeline reject', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('fail-closed')).toBeVisible();
  await expect(page.getByText('Published')).toHaveCount(0);
});

test('pipeline keeps focus when its buttons disable', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await page.getByRole('button', { name: 'Approve' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Reset' })).toBeFocused();
});

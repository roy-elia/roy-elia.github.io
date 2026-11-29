import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 812 } });

test('casa add to cart', async ({ page }) => {
  await page.goto('/demo/casa');
  const buttons = page.getByRole('button', { name: 'Add to cart' });
  await buttons.nth(0).click();
  await buttons.nth(1).click();
  const bar = page.getByTestId('cart-count');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('2');
});

test('casa support chat', async ({ page }) => {
  await page.goto('/demo/casa');
  await page.getByRole('button', { name: 'Support chat' }).click();
  await expect(page.getByText('Do you ship to Toronto?')).toBeVisible();
  await expect(page.getByText('Claude support agent')).toBeVisible();
});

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

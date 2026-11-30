import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 812 } });

const chat = page => page.getByRole('region', { name: 'Telegram review chat' });

test('pipeline approve', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await chat(page).getByRole('button', { name: /Approve & Publish/ }).click({ timeout: 15000 });
  await expect(chat(page).getByText('Published successfully')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('END - published exactly once')).toBeVisible();
  await expect(chat(page).getByRole('button', { name: /Approve & Publish/ })).toHaveCount(0);
  // The Short facade is there, and the landing marks it
  await expect(page.getByRole('button', { name: /Play "/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Watch on YouTube/ })).toBeVisible();
});

test('pipeline reject asks for a reason, then ends fail-closed', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await chat(page).getByRole('button', { name: 'Reject', exact: true }).click({ timeout: 15000 });
  await expect(chat(page).getByRole('button', { name: 'Other' })).toBeVisible();
  await expect(page.getByText('the review stays open')).toBeVisible();
  await chat(page).getByRole('button', { name: 'Other' }).click();
  await expect(chat(page).getByText(/Rejected\. Feedback was saved/)).toBeVisible({ timeout: 5000 });
  await expect(page.getByText(/END - fail-closed/)).toBeVisible();
  await expect(chat(page).getByText('Published successfully')).toHaveCount(0);
  await expect(chat(page).getByRole('button', { name: /Approve & Publish/ })).toHaveCount(0);
});

test('pipeline reject with a fixable reason revises and asks again', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await chat(page).getByRole('button', { name: 'Reject', exact: true }).click({ timeout: 15000 });
  await chat(page).getByRole('button', { name: 'Weak hook' }).click();
  await expect(page.getByText(/revision 1\/2/)).toBeVisible({ timeout: 5000 });
  // A second review message arrives with fresh buttons
  await expect(chat(page).getByRole('button', { name: /Approve & Publish/ })).toBeVisible({ timeout: 8000 });
});

test('pipeline keeps focus when its buttons disappear', async ({ page }) => {
  await page.goto('/demo/pipeline');
  const approve = chat(page).getByRole('button', { name: /Approve & Publish/ });
  await approve.waitFor({ timeout: 15000 });
  await approve.focus();
  await page.keyboard.press('Enter');
  await expect(approve).toHaveCount(0);
  // Focus must not fall to <body>
  const where = await page.evaluate(() => document.activeElement?.tagName);
  expect(where).not.toBe('BODY');
});

test('pipeline Reset restarts the run', async ({ page }) => {
  await page.goto('/demo/pipeline');
  await chat(page).getByRole('button', { name: /Approve & Publish/ }).click({ timeout: 15000 });
  await chat(page).getByRole('button', { name: 'Reset' }).click();
  await expect(chat(page).getByText('Published successfully')).toHaveCount(0);
  await expect(chat(page).getByRole('button', { name: /Approve & Publish/ })).toBeVisible({ timeout: 15000 });
});

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Once Roy's Telegram recording is encoded it replaces the scripted chat
const recorded = JSON.parse(
  readFileSync(new URL('../app/media-real.json', import.meta.url), 'utf8')
).includes('pipeline-telegram');

test.use({ viewport: { width: 375, height: 812 } });

// The scripted chat is the Telegram tab's fallback until Roy's recording is encoded
const telegram = async page => {
  test.skip(recorded, 'the Telegram tab plays the real recording');
  await page.goto('/demo/pipeline');
  await page.getByRole('button', { name: 'Telegram approval' }).click();
};

test('pipeline opens on the top Short and plays it inline', async ({ page }) => {
  // No real YouTube in tests: an empty page stands in for the player
  await page.route('https://www.youtube-nocookie.com/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<title>player</title>' })
  );
  await page.goto('/demo/pipeline');
  await expect(page.getByRole('button', { name: 'Top Short' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByText('Most-viewed Short on @AlcarazAttack', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /^Play/ }).click();
  const player = page.locator('iframe[src*="youtube-nocookie.com/embed/E2w-7TV9j4E"]');
  await expect(player).toBeVisible();
  expect(await player.getAttribute('src')).toContain('playsinline=1');
});

test('pipeline links out to YouTube when it is blocked', async ({ page }) => {
  await page.route(/(ytimg|youtube-nocookie)\.com/, route => route.abort());
  await page.goto('/demo/pipeline');
  const frame = page.locator('figure');
  await expect(frame.getByRole('link', { name: 'Open on YouTube' })).toBeVisible();
  await expect(frame.getByRole('button', { name: /^Play/ })).toHaveCount(0);
});

test('pipeline approve', async ({ page }) => {
  await telegram(page);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Published', { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('SHA-256')).toBeVisible();
});

test('pipeline reject', async ({ page }) => {
  await telegram(page);
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('fail-closed')).toBeVisible();
  await expect(page.getByText('Published')).toHaveCount(0);
});

test('pipeline keeps focus when its buttons disable', async ({ page }) => {
  await telegram(page);
  await page.getByRole('button', { name: 'Approve' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Reset' })).toBeFocused();
});

import { test, expect } from '@playwright/test';

const SENTENCE =
  "Hey team, the new sticky cart is live on every product page. I'll share the numbers Friday.";

test.use({ viewport: { width: 1280, height: 800 } });

test('roy-flow tap plays sentence', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  await page.getByRole('button', { name: /dictation pill/i }).click();
  await expect(page.getByTestId('compose-body')).toContainText('sticky cart', {
    timeout: 6000,
  });
});

test('roy-flow hold space', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  await expect(page.getByTestId('compose-body')).toBeVisible();
  await page.keyboard.down('Space');
  await page.waitForTimeout(600);
  await page.keyboard.up('Space');
  const text = (await page.getByTestId('compose-body').innerText()).trim();
  expect(text.length).toBeGreaterThan(0);
  expect(text.length).toBeLessThan(SENTENCE.length);
});

test('roy-flow space in an input is not hijacked', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  const subject = page.getByRole('textbox', { name: 'Subject' });
  await subject.focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  expect((await page.getByTestId('compose-body').innerText()).trim()).toBe('');
});

test('clipper add, search, pin', async ({ page }) => {
  await page.goto('/demo/clipper');
  const clips = page.getByRole('listitem');
  await expect(clips).toHaveCount(4);
  const input = page.getByPlaceholder('Type and press Enter to copy');
  await input.fill('hello world');
  await input.press('Enter');
  await expect(clips.first()).toContainText('hello world');
  const search = page.getByRole('searchbox');
  await search.fill('rebase');
  await expect(clips).toHaveCount(1);
  await search.fill('');
  await page.getByRole('button', { name: 'Pin hello world' }).click();
  await expect(
    page.getByRole('group', { name: 'Pinned' }).getByText('hello world')
  ).toBeVisible();
});

test('clipper mcp tab shows search_clips exchange', async ({ page }) => {
  await page.goto('/demo/clipper');
  await page.getByRole('tab', { name: 'MCP' }).click();
  await expect(page.getByText('search_clips')).toBeVisible();
});

test('roy-flow space on another button is not hijacked', async ({ page }) => {
  await page.goto('/demo/roy-flow');
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'outside';
    b.textContent = 'Outside';
    document.body.appendChild(b);
    b.focus();
  });
  await page.keyboard.down('Space');
  await page.waitForTimeout(400);
  await page.keyboard.up('Space');
  expect((await page.getByTestId('compose-body').innerText()).trim()).toBe('');
});

test('sweep scans, cleans only picked items, and undoes', async ({ page }) => {
  await page.goto('/demo/sweep');
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('of junk found', { timeout: 6000 });
  await page.getByRole('button', { name: 'Review in Cleanup' }).click();
  await page.getByRole('button', { name: 'Review System Junk' }).click();
  const clean = page.getByRole('button', { name: 'Clean', exact: true });
  await expect(clean).toBeDisabled();
  await page.getByRole('checkbox', { name: /App caches/ }).check();
  await clean.click();
  await expect(page.getByRole('status')).toContainText('moved to the Trash');
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(3);
});

test('sweep disk map walks into a folder', async ({ page }) => {
  await page.goto('/demo/sweep');
  await page.getByRole('button', { name: 'Disk Map' }).click();
  await page.getByRole('button', { name: /Library/ }).click();
  await expect(page.getByText('home / Library')).toBeVisible();
});

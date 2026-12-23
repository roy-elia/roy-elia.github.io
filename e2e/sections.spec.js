import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../app/config.json', import.meta.url)));

test.use({ colorScheme: 'dark' });

test('experience lists the roles', async ({ page }) => {
  await page.goto('/');
  const section = page.locator('#experience');
  await expect(section).toContainText('Intact');
  await expect(section).toContainText('AI Product Manager Intern');
  await expect(section.getByRole('listitem')).not.toHaveCount(0);
});

test('about replaces the profile section', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#about')).toContainText('McGill');
  await expect(page.locator('#details')).toHaveCount(0);
});

test('contact links', async ({ page }) => {
  await page.goto('/');
  const contact = page.locator('#contact');
  await expect(contact.getByRole('heading', { name: 'Get in touch' })).toBeAttached();
  await expect(contact.locator(`a[href="mailto:${config.email}"]`)).toHaveCount(1);
  await expect(contact.locator('a[href="https://www.linkedin.com/in/royelia"]')).toHaveCount(1);
  await expect(contact.locator('a[href="https://github.com/roy-elia"]')).toHaveCount(1);
  await expect(contact.locator('a[href="/roy-elia-resume.pdf"]')).toHaveCount(1);
});

test('résumé PDF is served', async ({ request }) => {
  const res = await request.get('/roy-elia-resume.pdf');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/pdf');
});

test('project summaries list their stack', async ({ page }) => {
  await page.goto('/');
  const stack = page.locator('#project-1').getByRole('list', { name: 'Built with' });
  await expect(stack.getByRole('listitem').first()).toHaveText('Shopify');
});

// Casa is the first project
test('casa shows a laptop and a phone', async ({ page }) => {
  await page.goto('/');
  const casa = page.locator('section#project-1');
  await casa.scrollIntoViewIfNeeded();
  await expect(casa.locator('[data-device="laptop-phone"]').first()).toBeAttached();
  await expect(
    casa.getByRole('button', { name: 'Open the Casa Di Lumo demo, full screen' })
  ).toBeVisible();
  await expect(casa.locator('video[data-screen="casa-laptop"]')).toHaveCount(1);
  await expect(casa.locator('video[data-screen="casa-phone"]')).toHaveCount(1);
});

test('a device opens its demo, like Try it live', async ({ page }) => {
  await page.goto('/');
  const device = page.getByRole('button', { name: 'Open the Iris demo, full screen' });
  await device.scrollIntoViewIfNeeded();
  await device.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(device).toBeFocused();
});

test('hovering a device preloads its demo', async ({ page }) => {
  const requested = [];
  page.on('request', request => requested.push(request.url()));
  await page.goto('/');
  const device = page.getByRole('button', { name: 'Open the Iris demo, full screen' });
  await device.scrollIntoViewIfNeeded();
  expect(requested.some(url => /iris-demo/.test(url))).toBe(false);
  await device.hover();
  await expect.poll(() => requested.some(url => /iris-demo/.test(url))).toBe(true);
});

test('the side nav marks the section in view', async ({ page }) => {
  await page.goto('/');
  const marked = page.locator('header nav').first().locator('a[aria-current="page"]');
  await expect(marked).toHaveCount(0);
  for (const [id, label] of [
    ['project-1', 'Projects'],
    ['project-4', 'Projects'],
    ['experience', 'Experience'],
    ['about', 'About'],
    ['contact', 'Contact'],
    ['project-2', 'Projects'],
  ]) {
    await page.evaluate(target => document.getElementById(target).scrollIntoView(), id);
    await expect(marked).toHaveText([label]);
  }
  // A clicked link is marked at once and stays marked; scrolling away moves on
  await page.locator('header nav a', { hasText: 'About' }).first().click();
  await expect(marked).toHaveText(['About']);
  await expect(page).toHaveURL('/#about');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(marked).toHaveCount(0);
});

test('a tall window still marks Contact at the end of the page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1700 });
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(
    page.locator('header nav').first().locator('a[aria-current="page"]')
  ).toHaveText(['Contact']);
});

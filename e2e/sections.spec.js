import { test, expect } from '@playwright/test';
import config from '../app/config.json' with { type: 'json' };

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
  await expect(contact.getByRole('heading', { name: "Let's build something." })).toBeAttached();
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

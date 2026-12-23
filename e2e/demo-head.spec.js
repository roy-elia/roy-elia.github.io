import { expect, test } from '@playwright/test';

// GitHub Pages serves a demo page at /demo/<id>/ and redirects the address without the
// slash, so the page must name the slashed one as its own.
test('a demo page names the address it is served at', async ({ request }) => {
  const html = await (await request.get('/demo/iris')).text();
  expect(html).toContain('rel="canonical" href="https://roy-elia.com/demo/iris/"');
  expect(html).toContain('property="og:url" content="https://roy-elia.com/demo/iris/"');
});

// The Casa devices are drawn only after hydration, so the HTML asks for the first screen's
// picture up front. Each viewport fetches its own, once.
for (const [name, viewport, wanted] of [
  ['phone', { width: 393, height: 852 }, 'mobile-fold'],
  ['laptop', { width: 1280, height: 800 }, 'desktop-fold'],
]) {
  test(`the Casa demo preloads its first picture on a ${name}`, async ({ page }) => {
    const folds = [];
    page.on('request', r => {
      const { pathname } = new URL(r.url());
      if (pathname.includes('phoenix-floor-lamp') && pathname.endsWith('-fold.webp')) {
        folds.push(pathname.split('/').pop());
      }
    });
    // With the scripts blocked, only the HTML itself can ask for a picture
    await page.setViewportSize(viewport);
    await page.route('**/*.js', route => route.abort());
    await page.goto('/demo/casa', { waitUntil: 'load' });
    await expect.poll(() => folds).toEqual([`phoenix-floor-lamp-${wanted}.webp`]);
  });
}

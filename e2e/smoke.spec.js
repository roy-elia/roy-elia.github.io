import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// The site is light unless the visitor picked dark; a dark device must not change that
test.use({ colorScheme: 'dark' });

test('home renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
});

test('removed routes show the 404 page', async ({ page }) => {
  for (const path of ['/articles', '/uses']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  }
});

test('the 404 page leads on to every demo', async ({ page }) => {
  await page.goto('/uses');
  const demos = page.getByRole('list', { name: 'Demos' }).getByRole('link');
  await expect(demos).toHaveCount(5);
  await demos.filter({ hasText: 'Clipper' }).click();
  await expect(page).toHaveURL(/\/demo\/clipper/);
  await expect(page.getByTestId('clipper-desktop')).toBeVisible({ timeout: 15000 });
});

test('the phone menu marks the section, and Esc closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#project-1').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  const button = page.getByRole('button', { name: 'Menu' });
  await button.click();
  await expect(page.getByRole('link', { name: 'Projects', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('theme persists', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/light/);
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/light/);
  // The half-filled disc turns over with the theme, off [data-theme] on an ancestor
  const icon = page.getByRole('button', { name: 'Toggle theme' }).first().locator('svg');
  await expect.poll(() => icon.evaluate(el => getComputedStyle(el).rotate)).toBe('none');
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect.poll(() => icon.evaluate(el => getComputedStyle(el).rotate)).toBe('180deg');
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/light/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/light/);
});

test('a theme switch keeps the orb and the heading as they are', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#intro canvas')).toBeVisible();
  // The intro's own decode is over
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__kept = [...document.querySelectorAll('#intro canvas, #intro h2')];
    window.__glyphs = 0;
    new MutationObserver(records => (window.__glyphs += records.length)).observe(
      document.querySelector('#intro h2'),
      { subtree: true, childList: true, attributes: true, attributeFilter: ['data-glyph'] }
    );
  });
  await page.getByRole('button', { name: 'Toggle theme' }).first().click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-fade');
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__kept.every(node => node.isConnected))).toBe(true);
  expect(await page.evaluate(() => window.__glyphs)).toBe(0);
});

for (const how of ['a fade', 'no view transitions', 'reduced motion']) {
  test(`quick theme toggles end on the right theme (${how})`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    if (how === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });
    if (how === 'no view transitions') {
      await page.addInitScript(() => delete Document.prototype.startViewTransition);
    }
    await page.goto('/');
    const html = page.locator('html');
    const toggle = page.getByRole('button', { name: 'Toggle theme' }).first();
    const { x, y, width, height } = await toggle.boundingBox();
    let dark = false;
    // By hand, on the spot: a locator's click would wait for the fade to be over
    for (const gaps of [[0], [60], [120], [30, 30], [100, 60, 20]]) {
      for (const gap of [...gaps, 0]) {
        await page.mouse.click(x + width / 2, y + height / 2);
        dark = !dark;
        await page.waitForTimeout(gap);
      }
      await expect(html).not.toHaveAttribute('data-theme-fade');
      await expect(html).toHaveClass(dark ? 'dark' : 'light');
      expect(await page.evaluate(() => localStorage.getItem('theme-choice'))).toBe(
        dark ? 'dark' : 'light'
      );
    }
    expect(errors).toEqual([]);
  });
}

test('the heading keeps its words after the intro', async ({ page }) => {
  await page.goto('/');
  const heading = page.locator('#intro h2');
  const line = heading.locator('[aria-hidden]').getByText('AI agent engineer').first();
  await expect(line).toBeAttached();
  // It used to swap to another title every 4.5 s
  await page.waitForTimeout(6000);
  // Counted once: a retry would wait for the title to come round again
  expect(await line.count()).toBe(1);
  await expect(heading).toHaveAccessibleName(
    'Developer + AI agent engineer, and Shopify developer'
  );
});

const everyPage = ['/', ...['casa', 'pipeline', 'iris', 'mais', 'clipper'].map(id => `/demo/${id}/`)];

for (const reducedMotion of ['reduce', 'no-preference']) {
  test(`every page hydrates without errors (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const errors = [];
    page.on('pageerror', error => {
      if (/Minified React error|[Hh]ydrat/.test(error.message)) errors.push(error.message);
    });
    for (const path of everyPage) {
      await page.goto(path);
      await page.waitForTimeout(1000);
    }
    expect(errors).toEqual([]);
  });
}

// Cloudflare adds its analytics script and a line break before </body>. React's stream then
// wrote its "$" marker into that line break, and it showed at the foot of every page
test('a script added at the end of the body leaves no stray text', async ({
  page,
  baseURL,
}) => {
  await page.route(
    // Our own pages, not the live site inside the Chronolex demo
    url => url.origin === new URL(baseURL).origin && everyPage.includes(url.pathname),
    async route => {
      const response = await route.fetch();
      const html = await response.text();
      const body = html.replace('</body></html>', '<script type="module"></script>\n</body></html>');
      expect(body).not.toBe(html);
      await route.fulfill({ response, body });
    }
  );
  for (const path of everyPage) {
    await page.goto(path);
    await page.waitForTimeout(500);
    const stray = await page.evaluate(() =>
      [...document.body.childNodes]
        .filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.data.trim())
        .join('')
    );
    expect(stray, path).toBe('');
  }
});

test('theme without storage', async ({ page }) => {
  await page.addInitScript(() => {
    const fail = () => {
      throw new Error('storage disabled');
    };
    Storage.prototype.getItem = fail;
    Storage.prototype.setItem = fail;
  });
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Toggle theme' }).first();
  await expect(html).toHaveClass(/light/);
  await toggle.click();
  await expect(html).toHaveClass(/dark/);
  await toggle.click();
  await expect(html).toHaveClass(/light/);
});

test.describe('first paint with JS blocked', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.js', route => route.abort());
  });

  test('follows a stored dark choice', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme-choice', 'dark'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('dark');
  });

  test('is light when nothing is stored, even on a dark device', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('light');
  });

  test('ignores a choice saved under the old key', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass('light');
  });

  test('index.html ships the inline theme script', () => {
    test.skip(
      !!process.env.BASE_URL,
      'reads the local build; BASE_URL points at a deployed site'
    );
    const html = readFileSync('build/client/index.html', 'utf8');
    expect(html).toContain("localStorage.getItem('theme-choice')");
  });
});

test('deep link fallback', async ({ page }) => {
  // With BASE_URL, the deployed site itself. Otherwise port 4174 serves build/client
  // with no SPA rewrite, like GitHub Pages (404.html fallback).
  const base = process.env.BASE_URL || `http://localhost:${process.env.PORT2 || 4174}`;
  await page.goto(new URL('demo/iris', base.endsWith('/') ? base : `${base}/`).href);
  await expect(page.getByText('aurora.png').first()).toBeVisible();
});

test('standalone demo is noindex and links home', async ({ page }) => {
  await page.goto('/demo/iris');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.getByRole('link', { name: 'Roy Elia' }).click();
  await expect(page.locator('#intro')).toBeVisible();
});

test('standalone demos lead on to the next one', async ({ page }) => {
  await page.goto('/demo/iris/');
  await page.getByRole('link', { name: 'Next: Chronolex' }).click();
  await expect(page).toHaveURL(/\/demo\/mais\/$/);
  await page.goto('/demo/clipper/');
  await expect(page.getByRole('link', { name: 'Next: Casa Di Lumo' })).toHaveAttribute(
    'href',
    '/demo/casa/'
  );
});

// What moves in "Try it", and what must keep working while it does
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

const file = (page, id) => page.locator(`[data-file="${id}"]`);
const icon = (page, id) => file(page, id).locator('[data-coach-icon]');
const centre = async locator => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const asMac = page =>
  page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => ({ platform: 'macOS' }) });
  });

// Slows every animation down, so a test can look at the middle of one
const slowly = page =>
  page.evaluate(() => {
    const slow = () => {
      document.getAnimations().forEach(a => a.playbackRate === 1 && a.updatePlaybackRate(0.1));
      requestAnimationFrame(slow);
    };
    slow();
  });

const pickUp = async (page, id) => {
  const from = await centre(icon(page, id));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 180, from.y + 120, { steps: 8 });
};

// Clicks `id`, opens Convert from the buttons and runs `title` from the keyboard
const convert = async (page, id, title) => {
  await file(page, id).click();
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Convert/ }).click();
  const wheel = page.getByRole('group', { name: /Convert wheel/ });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  await wheel.getByRole('button', { name: title, exact: true }).focus();
  await page.keyboard.press('Enter');
};

test('a converted file: its neighbours slide aside, Undo closes the gap, and real sizes show', async ({ page }) => {
  await asMac(page);
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  const lisbon = file(page, 'lisbon');
  const start = await lisbon.boundingBox();
  await page.evaluate(() => {
    window.seen = [];
    const el = document.querySelector('[data-file="lisbon"]');
    const note = () => {
      window.seen.push(el.getBoundingClientRect().left);
      requestAnimationFrame(note);
    };
    note();
  });
  await convert(page, 'aurora', 'WebP');
  const made = page.getByRole('button', { name: /^aurora\.webp/ });
  await expect(made).toBeVisible();
  // It stops where the new file has pushed it, having passed through the space between
  await expect.poll(async () => (await lisbon.boundingBox()).x).toBeGreaterThan(start.x + start.width - 1);
  await page.waitForTimeout(400);
  const end = (await lisbon.boundingBox()).x;
  const between = await page.evaluate(([a, b]) => window.seen.filter(x => x > a + 2 && x < b - 2).length, [start.x, end]);
  expect(between).toBeGreaterThan(0);

  // The size under the name is the file's own
  const label = await made.getAttribute('aria-label');
  await expect(made).toContainText(label.split(', ')[1]);
  await expect(file(page, 'aurora')).toContainText('238 KB');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(made).toHaveCount(0);
  await expect.poll(async () => Math.round((await lisbon.boundingBox()).x)).toBe(Math.round(start.x));
});

test('with reduced motion the files are simply in their new places', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    window.moved = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function count(...args) {
      window.moved += 1;
      return animate.apply(this, args);
    };
  });
  await convert(page, 'aurora', 'WebP');
  await expect(page.getByRole('button', { name: /^aurora\.webp/ })).toBeVisible();
  await file(page, 'aurora').dblclick();
  await expect(page.getByRole('dialog', { name: 'aurora.png' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.moved)).toBe(0);
});

test('a drag let go of outside the petals glides back, and the wheel fades without catching anything', async ({ page }) => {
  await asMac(page);
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await pickUp(page, 'aurora');
  await page.keyboard.down('Shift');
  await expect(page.locator('[data-coach="wheel"]')).toHaveAttribute('data-open', 'true');
  await page.waitForTimeout(400);
  // Let go in the hub: the closed wheel is there for its fade, and nothing on the page can reach it
  await page.evaluate(() => {
    window.left = null;
    new MutationObserver(() => {
      const wheel = document.querySelector('[data-leaving]');
      if (wheel && !window.left)
        window.left = {
          inert: wheel.hasAttribute('inert'),
          hidden: wheel.getAttribute('aria-hidden'),
          petals: wheel.querySelectorAll('[data-petal], [data-coach-item]').length,
          gliding: document.querySelectorAll('[data-gliding]').length,
        };
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(() => page.evaluate(() => window.left)).toEqual({ inert: true, hidden: 'true', petals: 0, gliding: 1 });
  await expect(page.locator('[data-leaving], [data-gliding]')).toHaveCount(0);
  await expect(page.locator('[data-file]')).toHaveCount(7);

  // A new drag straight after a cancelled one opens its wheel as usual
  await pickUp(page, 'aurora');
  await page.mouse.up();
  await pickUp(page, 'aurora');
  await expect(page.locator('[data-gliding]')).toHaveCount(0);
  await page.keyboard.down('Shift');
  await expect(page.getByRole('group', { name: /Convert wheel/ })).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up('Shift');
});

test('another wheel crossfades over the old one, which is only a picture by then', async ({ page }) => {
  await asMac(page);
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await pickUp(page, 'aurora');
  await page.keyboard.down('Shift');
  const wheel = page.locator('[data-coach="wheel"]');
  await expect(wheel).toHaveAttribute('aria-label', /^Convert/);
  await page.waitForTimeout(400);
  await page.keyboard.up('Shift');
  await page.keyboard.down('Meta');
  await expect(wheel).toHaveAttribute('aria-label', /^Tools/);
  // The new petals answer at once; the old ones cannot be found
  await expect(page.locator('[data-coach-item="Compress"]')).toHaveCount(1);
  await expect(page.locator('[data-coach-item="WebP"]')).toHaveCount(0);
  await expect(wheel.getByText('WebP')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Meta');
});

test('Quick Look grows out of the file and goes back into it', async ({ page }) => {
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await slowly(page);
  const from = await icon(page, 'lisbon').boundingBox();
  await file(page, 'lisbon').dblclick();
  const look = page.getByRole('dialog', { name: 'lisbon-trip.jpg' });
  await expect.poll(async () => (await look.boundingBox())?.width ?? 0).toBeGreaterThan(from.width * 3);
  // Closed half-way: the page is free at once, and the picture still goes home
  await page.keyboard.press('Escape');
  await expect(look).toHaveCount(0);
  await expect(file(page, 'lisbon')).toBeFocused();
  const going = page.locator('[data-kind][data-leaving]');
  await expect(going).toHaveCount(1);
  // Opened again on its way home, it takes the keyboard again: Space closes it
  await page.keyboard.press(' ');
  await expect(look.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press(' ');
  await expect(look).toHaveCount(0);
  await expect.poll(async () => (await going.boundingBox())?.width ?? 0).toBeLessThan(from.width * 2.5);
  await expect(going).toHaveCount(0);
});

test('a PDF in Quick Look is its own pages, not the browser’s viewer', async ({ page }) => {
  await page.goto('/demo/iris');
  await file(page, 'part1').dblclick();
  const look = page.getByRole('dialog', { name: 'part1.pdf' });
  await expect(look.getByRole('img', { name: 'Page 1' })).toBeVisible();
  await expect(look.getByRole('img')).toHaveCount(2);
  await expect(look.locator('iframe')).toHaveCount(0);
  // The keyboard reaches the pages, and Tab stays in the window
  const pages = look.getByRole('group', { name: 'Pages of part1.pdf' });
  await page.keyboard.press('Tab');
  await expect(look.getByRole('link', { name: 'Download' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(pages).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(look.getByRole('button', { name: 'Close' })).toBeFocused();
});

test('the last tip of the tour puts itself away', async ({ page }) => {
  await asMac(page);
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  const coach = page.getByTestId('iris-coach');
  const press = async key => {
    await page.keyboard.up(key);
    await page.keyboard.down(key);
  };
  const dropOn = async (key, title) => {
    await page.keyboard.down(key);
    const petal = page.locator(`[data-coach-item="${title}"]`);
    await expect(petal).toBeVisible();
    await page.waitForTimeout(400);
    const to = await centre(petal);
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up(key);
    await expect(page.getByText(/saved 1 file/)).toBeVisible();
    await page.waitForTimeout(500);
  };
  await pickUp(page, 'aurora');
  for (const key of ['Shift', 'Meta', 'Control']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(80);
    await page.keyboard.up(key);
  }
  await page.keyboard.down('Shift');
  await press('Shift');
  await press('Shift');
  await dropOn('Shift', 'WebP');
  await pickUp(page, 'aurora');
  await dropOn('Meta', 'Compress');
  await file(page, 'aurora').dblclick();
  await page.keyboard.press('Escape');
  await file(page, 'part1').click();
  await page.keyboard.press('Meta+a');
  await pickUp(page, 'aurora');
  await dropOn('Control', 'Zip');
  await expect(coach).toContainText('That’s the Iris tour');
  await expect(coach).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByTestId('iris-coach-ring')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show tips' })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('holding a file and letting go picks nothing; moving onto a petal does', async ({ page }) => {
    await page.goto('/demo/iris', { waitUntil: 'networkidle' });
    const client = await page.context().newCDPSession(page);
    const touch = (type, point) => client.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
    // aurora.png is near the edge: the wheel opens beside the finger, with a petal under it
    const from = await centre(icon(page, 'aurora'));
    const wheel = page.getByRole('group', { name: /Convert wheel/ });
    await touch('touchStart', from);
    await expect(wheel).toBeVisible();
    await touch('touchMove', { x: from.x + 4, y: from.y + 3 });
    await page.waitForTimeout(400);
    await expect(wheel.locator('[data-hot]')).toHaveCount(0);
    await touch('touchEnd');
    await expect(wheel).toHaveCount(0);
    await page.waitForTimeout(1300);
    await expect(page.locator('[data-file]')).toHaveCount(7);

    await touch('touchStart', from);
    await expect(wheel).toBeVisible();
    await page.waitForTimeout(400);
    const to = await centre(wheel.getByRole('button', { name: 'JPEG', exact: true }));
    for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
    await touch('touchEnd');
    await expect(page.getByRole('button', { name: /^aurora\.jpg/ })).toBeVisible();
  });

  for (const width of [360, 390, 430]) {
    test(`the toolbar’s buttons hold their words at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/demo/iris', { waitUntil: 'networkidle' });
      const bar = await page.getByRole('region', { name: 'Finder: Demo' }).boundingBox();
      for (const control of [page.locator('label', { hasText: 'Add your files' }), page.getByRole('button', { name: 'More samples' })]) {
        const fit = await control.evaluate(el => {
          const words = document.createRange();
          words.selectNode([...el.childNodes].find(node => node.nodeType === 3));
          const text = words.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return { inside: text.left >= box.left && text.right <= box.right, right: box.right };
        });
        expect(fit.inside).toBe(true);
        expect(fit.right).toBeLessThanOrEqual(bar.x + bar.width);
      }
    });
  }
});

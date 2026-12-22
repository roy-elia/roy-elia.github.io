import { test, expect } from '@playwright/test';

const projects = [
  { id: 'casa', title: 'Casa Di Lumo' },
  { id: 'pipeline', title: 'AlcarazAttack AI pipeline' },
  { id: 'iris', title: 'Iris' },
  { id: 'mais', title: 'Chronolex' },
  { id: 'clipper', title: 'Clipper' },
];

const device = (page, id) => page.locator(`[data-device-button="${id}"]`);

// Counts every [role=dialog] ever mounted, and whether any canvas was ever fixed
async function watchPage(page) {
  await page.addInitScript(() => {
    window.__dialogsMounted = 0;
    window.__fixedCanvas = false;
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches('[role=dialog]')) window.__dialogsMounted++;
          window.__dialogsMounted += node.querySelectorAll('[role=dialog]').length;
        }
      }
    }).observe(document, { childList: true, subtree: true });
    const sample = () => {
      for (const canvas of document.querySelectorAll('canvas')) {
        if (getComputedStyle(canvas.parentElement).position === 'fixed') {
          window.__fixedCanvas = true;
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

// Scroll a device into view and let its model load and finish its intro animation
async function settle(page, id) {
  const button = device(page, id);
  // The first layout pass can remount the section (desktop vs. mobile order): retry
  // A software-rendered GPU on a busy machine can take most of a minute to load the model
  await expect(async () => {
    await button.scrollIntoViewIfNeeded({ timeout: 5000 });
    await expect(button.locator('[data-loaded="true"]')).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await page.waitForTimeout(2500);
  return button;
}

test('clicking each device opens its demo', async ({ page }) => {
  // Seven full open/close cycles on a software-rendered GPU
  test.setTimeout(240_000);
  await page.goto('/');
  for (const { id, title } of projects) {
    const button = device(page, id);
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName(title);
    await expect(page).toHaveURL(`/?demo=${id}`);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
  }
});

test('a settled laptop on a desktop dives', async ({ page }) => {
  await watchPage(page);
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  // A loaded machine may drop frames early and finish in 2D; either way the dive began
  const path = await dialog.getAttribute('data-path');
  const fallback = await page.evaluate(() => document.documentElement.dataset.diveFallback);
  expect(path === 'dive' || fallback === 'fade').toBe(true);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(true);
  // Every page scroll is locked while the demo is open
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe(
    'hidden'
  );
  expect(await page.evaluate(() => document.documentElement.dataset.diveFallback)).toBe(
    undefined
  );
});

// The canvas is redrawn in its slot as a close begins. A resize that followed cleared it
// and the redraw was refused, so the device vanished and popped back when the demo was gone
test('the device stays drawn under a closing demo', async ({ page }) => {
  await page.addInitScript(() => {
    window.__takeoverProbe = { holdClose: true, noDrop: true };
  });
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveAttribute('data-probe-held', 'close');
  // The clearing resize came a frame or two after the close began
  await page.waitForTimeout(500);
  await dialog.evaluate(el => (el.style.visibility = 'hidden'));
  const shot = await button.screenshot({ animations: 'allow' });
  // The laptop's near-black body, as a share of the picture
  const dark = await page.evaluate(async base64 => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 50 && data[i + 1] < 50 && data[i + 2] < 50) count += 1;
    }
    return count / (data.length / 4);
  }, shot.toString('base64'));
  expect(dark).toBeGreaterThan(0.02);
});

for (const how of ['Escape', 'close button', 'Back']) {
  test(`${how} closes and returns focus`, async ({ page }) => {
    await page.goto('/');
    const button = await settle(page, 'pipeline');
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    await expect(dialog.getByRole('button', { name: 'Close demo' })).toBeFocused();
    if (how === 'Escape') await page.keyboard.press('Escape');
    if (how === 'close button') await dialog.getByRole('button', { name: 'Close demo' }).click();
    if (how === 'Back') await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
    await expect(button).toBeFocused();
  });
}

// The ring drawn around the device after a close: none unless the visitor tabs
const ringOf = button =>
  button.evaluate(node => {
    const style = getComputedStyle(node);
    return style.outlineStyle === 'none' ? 'none' : `${style.outlineWidth} ${style.outlineStyle}`;
  });

for (const how of ['close button', 'Escape']) {
  test(`a demo opened with the mouse and closed with ${how} leaves no focus ring`, async ({
    page,
  }) => {
    await page.goto('/');
    const button = await settle(page, 'pipeline');
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    if (how === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Close demo' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    // Sampled for a while: the ring must not come back on its own
    for (let i = 0; i < 4; i++) {
      expect(await ringOf(button)).toBe('none');
      await page.waitForTimeout(250);
    }
    // A modifier key (a screenshot shortcut, say) is not keyboard navigation
    await page.keyboard.press('Shift');
    expect(await ringOf(button)).toBe('none');
  });
}

test('a keyboard navigator gets the focus ring back after Esc', async ({ page }) => {
  await page.goto('/');
  const button = await settle(page, 'pipeline');
  await button.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await ringOf(button)).not.toBe('none');
});

test('reduced motion fades', async ({ page }) => {
  await watchPage(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const button = await settle(page, 'iris');
  // Timed in the page, from the click to the dialog showing at full opacity
  await page.evaluate(() => {
    document.addEventListener(
      'click',
      () => {
        const start = performance.now();
        const check = () => {
          const dialog = document.querySelector('[role=dialog]');
          if (dialog && getComputedStyle(dialog).opacity === '1') {
            window.__shownAfter = performance.now() - start;
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      },
      { capture: true, once: true }
    );
  });
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-path', 'fade');
  await expect.poll(() => page.evaluate(() => window.__shownAfter)).toBeLessThan(400);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

test('phone width expands', async ({ page }) => {
  await watchPage(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-path', 'expand');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

// Iris, Clipper and Chronolex move their own screen frame while the layer stays put. The
// layer-wide expand (one scale plus a clip) is left for a demo with no frame to land on.
for (const id of ['iris', 'mais']) {
  test(`a one-screen demo (${id}) grows from its 3D screen, never squashed`, async ({ page }) => {
    await page.addInitScript(() => {
      window.__takeoverProbe = { hold: true };
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const button = await settle(page, id);
    const device = await button.boundingBox();
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-path', 'expand');
    await page.waitForFunction(() => document.querySelector('[role=dialog]')?.__takeover);
    // It starts on the 3D laptop: the frame's screen sits inside the device, not spilling past
    // it (a frame measured while the layer was still scaled started ~1.7x too large)
    const start = await dialog.evaluate(node => {
      node.__takeover.seek(0);
      const { x, y, width, height } = node
        .querySelector('[data-frame="laptop"] [data-frame-screen]')
        .getBoundingClientRect();
      return { x, y, width, height };
    });
    expect(start.x).toBeGreaterThanOrEqual(device.x);
    expect(start.y).toBeGreaterThanOrEqual(device.y);
    expect(start.x + start.width).toBeLessThanOrEqual(device.x + device.width);
    expect(start.y + start.height).toBeLessThanOrEqual(device.y + device.height);
    for (const p of [0.25, 0.5, 0.75]) {
      const { matrix, layer } = await dialog.evaluate((node, at) => {
        node.__takeover.seek(at);
        const frame = node.querySelector('[data-frame="laptop"]');
        return {
          matrix: new DOMMatrix(getComputedStyle(frame).transform),
          layer: getComputedStyle(node).transform,
        };
      }, p);
      // The layer stays put; the laptop frame grows with one scale on x and y, no skew
      expect(layer).toBe('none');
      expect(matrix.a).toBeLessThan(1);
      expect(Math.abs(matrix.a - matrix.d)).toBeLessThan(1e-3);
      expect(matrix.b).toBe(0);
      expect(matrix.c).toBe(0);
    }
    // ...and ends on the demo's own frame, untransformed
    const end = await dialog.evaluate(node => {
      node.__takeover.seek(1);
      return node.querySelector('[data-frame="laptop"]').style.transform;
    });
    expect(end).toBe('none');
    await dialog.evaluate(node => node.__takeover.finish());
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

test('double click reverses cleanly', async ({ page }) => {
  // Keep the dive on a loaded machine, slow it so the Esc lands mid-move even after a stall,
  // and record each move, so the test checks how long the reverse is, not the clock
  await page.addInitScript(() => {
    window.__takeoverProbe = { noDrop: true, timeScale: 8, tweens: [] };
  });
  await watchPage(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  // The dive is moving
  await expect.poll(() => page.evaluate(() => window.__takeoverProbe.tweens.length)).toBe(1);
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [open, close] = await page.evaluate(() => window.__takeoverProbe.tweens);
  // The close runs back from where the dive was, not a full-length move
  expect(close.target).toBe(0);
  expect(close.from).toBeGreaterThan(0);
  expect(close.from).toBeLessThan(1);
  expect(close.ms).toBeLessThan(open.ms);
  expect(await page.evaluate(() => window.__dialogsMounted)).toBe(1);
  // The camera is back: no canvas is left fixed over the page
  const fixed = await page.evaluate(() =>
    [...document.querySelectorAll('canvas')].some(
      canvas => getComputedStyle(canvas.parentElement).position === 'fixed'
    )
  );
  expect(fixed).toBe(false);
  await expect(page).toHaveURL('/');
  expect(errors).toEqual([]);
});

test('a second click on the device mid-dive closes it', async ({ page }) => {
  // Keep the dive even on a loaded machine (its slow-device fade covers the window with the
  // demo, where a click rightly does not close it), and slow it so the click lands mid-move
  await page.addInitScript(() => {
    window.__takeoverProbe = { noDrop: true, timeScale: 8 };
  });
  await watchPage(page);
  await page.goto('/');
  const button = await settle(page, 'iris');
  const box = await button.boundingBox();
  await button.click();
  const dialog = page.getByRole('dialog');
  // Mid-dive: the camera has started moving and the demo is not open yet
  await expect(dialog).toHaveAttribute('data-path', 'dive');
  await expect(dialog).toHaveAttribute('data-phase', 'opening');
  // The dive has begun once the device's canvas fills the window
  await expect
    .poll(() => button.evaluate(node => node.querySelector('canvas')?.clientWidth >= innerWidth))
    .toBe(true);
  await expect(dialog).toHaveAttribute('data-phase', 'opening');
  expect(await page.evaluate(() => document.documentElement.dataset.diveFallback)).toBeUndefined();
  // Past the browser's double-click window, so this is a second click and not a double
  // click (which deliberately leaves the demo opening); the slowed dive is still moving
  await page.waitForTimeout(700);
  await expect(dialog).toHaveAttribute('data-phase', 'opening');
  // Mid-dive the canvas fills the window inside the same button
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => window.__dialogsMounted)).toBe(1);
  // History has no stray entry: Back leaves the site's first page untouched
  expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(3);
});

test('a close that starts as the opening ends still closes', async ({ page }) => {
  // Hold the opening, and let the test start the close at a chosen moment
  await page.addInitScript(() => {
    window.__takeoverProbe = { hold: true, deferClose: true };
  });
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'opening');
  await page.waitForFunction(() => document.querySelector('[role=dialog]')?.__takeover);
  await dialog.evaluate(node => node.__takeover.seek(0.99));
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
  await page.waitForFunction(() => document.querySelector('[role=dialog]')?.__takeover.pendingClose);
  // Resume the last ~9 ms of the opening; start the close one frame in, so the
  // opening completes on the very next frame, before a deferred close step
  await dialog.evaluate(
    node =>
      new Promise(resolve => {
        node.__takeover.finish();
        requestAnimationFrame(() => {
          node.__takeover.pendingClose();
          resolve();
        });
      })
  );
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  await expect(button).toBeFocused();
});

test('resize while open', async ({ page }) => {
  // Hold the close once it has measured, so the test can check where it lands
  await page.addInitScript(() => {
    window.__takeoverProbe = { holdClose: true, noDrop: true };
    window.__diveProbe = true;
  });
  await page.goto('/');
  const button = await settle(page, 'iris');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  // Short enough that the page reflows and the device leaves the screen, so the
  // close has to scroll it back into view (and Back's scroll restore must not undo that)
  await page.setViewportSize({ width: 1280, height: 360 });
  await page.waitForTimeout(300);
  // Still full-window
  const box = await dialog.boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 1280, height: 360 });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveAttribute('data-probe-held', 'close');

  // The close shrinks to where the device is now (after Back restored the scroll)
  await dialog.evaluate(node => node.__takeover.seek(0));
  // What shows: the expand draws with one scale and a clip, so the visible box is the
  // transformed box minus the clip's insets (in the box's own pixels, times the scale)
  const landed = await dialog.evaluate(node => {
    // Iris lands its own laptop frame on the device: what shows is that frame's screen,
    // below its menu-bar strip (the top border), scaled with the frame. The layer itself
    // stays put: a fall back to the whole-layer path returns null and fails the test
    const screen = node.querySelector('[data-frame="laptop"] [data-frame-screen]');
    if (!screen || getComputedStyle(node).transform !== 'none') return null;
    const b = screen.getBoundingClientRect();
    const sx = b.width / screen.offsetWidth;
    const sy = b.height / screen.offsetHeight;
    return {
      x: b.x + screen.clientLeft * sx,
      y: b.y + screen.clientTop * sy,
      width: screen.clientWidth * sx,
      height: screen.clientHeight * sy,
    };
  });
  expect(landed).not.toBeNull();
  const expected = await button.evaluate(node => {
    const viewport = { width: innerWidth, height: innerHeight };
    const onScreen = r =>
      r && r.width > 0 && r.x < viewport.width && r.x + r.width > 0 &&
      r.y < viewport.height && r.y + r.height > 0;
    const screen = node.querySelector('canvas')?.parentElement.__diveHandle?.getScreenRect(0);
    if (onScreen(screen)) return screen;
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  });
  for (const key of ['x', 'y', 'width', 'height']) {
    expect(Math.abs(landed[key] - expected[key]), key).toBeLessThanOrEqual(3);
  }
  const scrollY = await page.evaluate(() => window.scrollY);
  await dialog.evaluate(node => node.__takeover.close());
  await expect(dialog).toHaveCount(0);
  await page.waitForTimeout(300);
  // Nothing scrolls after the close lands
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport();
});

test('closing, then Forward, then the close button closes again', async ({ page }) => {
  await page.goto('/');
  const button = device(page, 'pipeline');
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expect(page).toHaveURL('/?demo=pipeline');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  // And Esc too
  await page.goForward();
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
});

test('after "go to the demo box" in Mais, Close and Esc still close the demo', async ({ page }) => {
  // A stand-in for the live site, with its demo box further down
  await page.route('https://mais-frontend-psi.vercel.app/**', route =>
    route.fulfill({
      contentType: 'text/html',
      body: '<body style="margin:0"><div style="height:3000px"></div><div id="demo">demo</div></body>',
    })
  );
  for (const close of ['button', 'Escape']) {
    await page.goto('/');
    const button = device(page, 'mais');
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    const before = await page.evaluate(() => history.length);
    await dialog.getByRole('button', { name: /go to the demo box/ }).click();
    const frame = page.frameLocator('iframe[title^="Chronolex"]');
    await expect(frame.locator('#demo')).toBeInViewport();
    // The frame moved without a history entry of its own
    expect(await page.evaluate(() => history.length)).toBe(before);
    if (close === 'button') await dialog.getByRole('button', { name: 'Close demo' }).click();
    else await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
  }
});

test('opening another device while one closes opens it next', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const iris = await settle(page, 'iris');
  await iris.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveAttribute('data-phase', 'closing');
  await expect(page).toHaveURL('/');
  // The demo still covers the page, so click the other device from script
  await page.evaluate(() => document.querySelector('[data-device-button="casa"]').click());
  await expect(page).toHaveURL('/?demo=casa');
  await expect(dialog).toHaveAccessibleName('Casa Di Lumo');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
});

test('deep link has no dive', async ({ page }) => {
  await watchPage(page);
  await page.goto('/demo/casa');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-demo-home]')).toBeVisible();
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
  await page.locator('[data-demo-home]').click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('#intro')).toBeVisible();
});

test('a /?demo= link opens with a fade, and closing goes home', async ({ page }) => {
  await watchPage(page);
  await page.goto('/?demo=casa');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-path', 'fade');
  await expect(dialog).toHaveAccessibleName('Casa Di Lumo');
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => window.__fixedCanvas)).toBe(false);
});

test('no home scene draws while a demo is open, the intro sphere included', async ({ page }) => {
  // Count WebGL draws per canvas
  await page.addInitScript(() => {
    window.__draws = new Map();
    for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
      for (const name of ['drawElements', 'drawArrays']) {
        const original = C.prototype[name];
        C.prototype[name] = function (...args) {
          window.__draws.set(this.canvas, (window.__draws.get(this.canvas) ?? 0) + 1);
          return original.apply(this, args);
        };
      }
    }
  });
  await page.goto('/');
  await expect(page.locator('#intro canvas')).toBeVisible();
  const draws = () =>
    page.evaluate(() => {
      const sphere = document.querySelector('#intro canvas');
      let other = 0;
      for (const [canvas, count] of window.__draws) if (canvas !== sphere) other += count;
      return { sphere: window.__draws.get(sphere) ?? 0, other };
    });
  // The sphere animates at the top of the page
  const a = await draws();
  await expect.poll(async () => (await draws()).sphere).toBeGreaterThan(a.sphere);

  await page.locator('[data-device-button="casa"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.waitForTimeout(300);
  const before = await draws();
  await page.waitForTimeout(1000);
  expect(await draws()).toEqual(before);

  // And it comes back after the close
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const after = await draws();
  await expect.poll(async () => (await draws()).sphere).toBeGreaterThan(after.sphere);
});

test('the Iris recreation has one "watch it on a Mac" toggle, its own', async ({ page }) => {
  await page.goto('/');
  await device(page, 'iris').scrollIntoViewIfNeeded();
  await device(page, 'iris').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /^aurora\.png/ })).toBeVisible({ timeout: 10000 });
  await expect(dialog.getByRole('button', { name: 'Watch it on a Mac' })).toHaveCount(1);
});

async function openPipeline(page) {
  await page.goto('/');
  await device(page, 'pipeline').scrollIntoViewIfNeeded();
  await device(page, 'pipeline').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  return {
    dialog,
    phone: dialog.locator('[data-frame="phone"]'),
    laptop: dialog.locator('[data-frame="laptop"]'),
  };
}

test('the pipeline demo: the bot’s review on the phone, the channel on the laptop', async ({
  page,
}) => {
  await watchPage(page);
  const { dialog, phone, laptop } = await openPipeline(page);
  // The phone is a live chat now, not the old screen recording
  await expect(phone.locator('video')).toHaveCount(0);
  await expect(
    phone.getByRole('log', { name: 'Telegram chat with the pipeline bot' })
  ).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Approve & Publish to YouTube' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: /Watch the real/ })).toHaveCount(0);
  await expect(laptop.getByText('Most viewed on the channel')).toBeVisible();
  // Only a thumbnail until play is pressed; then the most viewed Short loads
  await expect(laptop.locator('iframe')).toHaveCount(0);
  await laptop.getByRole('button', { name: /^Play "Top 10 Federer Shots/ }).click();
  await expect(laptop.locator('iframe')).toHaveAttribute('src', /embed\/E2w-7TV9j4E/);
  // The Shorts tab sorts by views or date; a card opens the player over the page, and Next
  // steps to the following Short in that order
  await laptop.getByRole('tab', { name: 'Shorts' }).click();
  await laptop.getByRole('button', { name: 'Latest' }).click();
  await laptop.locator('li button').first().click();
  const player = laptop.getByRole('dialog', { name: /^Playing / });
  await expect(laptop.locator('iframe')).toHaveCount(1);
  await expect(player.locator('iframe')).not.toHaveAttribute('src', /E2w-7TV9j4E/);
  await player.getByRole('button', { name: 'Next' }).click();
  await expect(player).toContainText('2 of');
  await player.getByRole('button', { name: /Back to channel/ }).click();
  await expect(player).toHaveCount(0);
  // A Short whose owner turned off embedding (#2 by views) is a labelled link to YouTube
  // that opens a new tab, never a dead embed or a dead-end overlay
  await laptop.getByRole('button', { name: 'Popular' }).click();
  const ytOnly = laptop.locator('li a[href*="youtube.com/shorts/_8yxdsOK3uY"]');
  await expect(ytOnly).toHaveAttribute('target', '_blank');
  await expect(ytOnly).toContainText('YouTube');
  await expect(player).toHaveCount(0);
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  // Every tab has its own content
  for (const [name, text] of [
    ['Videos', 'Unbelievable Tennis Shots'],
    ['Playlists', 'GOAT Moments'],
    ['Posts', 'Who’s going to win Wimbledon 2025?'],
  ]) {
    await laptop.getByRole('tab', { name }).click();
    await expect(laptop.getByRole('tabpanel')).toContainText(text);
  }
  await laptop.getByRole('tab', { name: 'Home' }).click();

  // Reject asks why; each reason names the step the run goes back to, and nothing publishes
  await phone.getByRole('button', { name: 'Reject', exact: true }).click();
  const reasons = phone.getByRole('group', { name: 'Why reject?' });
  await expect(reasons.getByRole('button')).toHaveCount(7);
  await reasons.getByRole('button', { name: 'Too long' }).click();
  const behind = phone.getByRole('region', { name: 'Behind the scenes' });
  await expect(behind).toContainText('routes the run back to render');
  await expect(behind).toContainText('Nothing was published');
  await expect(phone.getByText('Rejected (Canceled)')).toBeVisible();
  await expect(laptop.getByText('Just published from Telegram')).toHaveCount(0);
});

test('approving in the pipeline chat publishes the Short on the laptop', async ({ page }) => {
  await watchPage(page);
  const { phone, laptop } = await openPipeline(page);
  await phone.getByRole('button', { name: 'Approve & Publish to YouTube' }).click();
  await expect(phone.getByText('Approved (Publishing Live...)')).toBeVisible();
  // The publish steps run in order, then the run completes
  const steps = phone.getByRole('region', { name: 'Behind the scenes' }).locator('li');
  await expect(steps).toHaveCount(5);
  const replay = phone.getByRole('button', { name: /Replay the review/ });
  await expect(replay).toBeVisible({ timeout: 15_000 });
  for (const item of await steps.all()) {
    await expect(item).toHaveAttribute('data-state', 'done');
  }
  await expect(phone.getByText('Update: Published successfully.')).toBeVisible();
  // The laptop pins the approved Short on Home, and the Shorts grid marks its card
  await expect(laptop.getByText('Just published from Telegram')).toBeVisible();
  await expect(
    laptop.getByRole('button', { name: /^Play "Kyrgios slices past Alcaraz/ })
  ).toBeVisible();
  await laptop.getByRole('button', { name: 'Find in Shorts' }).click();
  await expect(laptop.locator('li button[data-new="true"]')).toBeVisible();
  // Replay resets both devices
  await replay.click();
  await expect(phone.getByRole('button', { name: 'Approve & Publish to YouTube' })).toBeVisible();
  await expect(laptop.getByText('Just published from Telegram')).toHaveCount(0);
});

test('a laptop + phone dive lands its screens on the demo frames', async ({ page }) => {
  await page.addInitScript(() => {
    window.__takeoverProbe = { hold: true };
    window.__diveProbe = true;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const button = await settle(page, 'casa');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-path', 'dive');
  await page.waitForFunction(() => document.querySelector('[role=dialog]')?.__takeover);
  const rects = await page.evaluate(() => {
    const dialogNode = document.querySelector('[role=dialog]');
    dialogNode.__takeover.seek(1);
    const handle = document.querySelector('[data-device-button="casa"] [data-loaded="true"]')
      ?.__diveHandle;
    const edges = r => ({ left: r.x, top: r.y, right: r.x + r.width, bottom: r.y + r.height });
    const frame = dialogNode.querySelector('[data-frame="laptop"] [data-frame-screen]');
    // The screen under the menu-bar strip (a top border), as the 3D screen is
    const box = frame.getBoundingClientRect();
    const content = {
      x: box.x + frame.clientLeft,
      y: box.y + frame.clientTop,
      width: frame.clientWidth,
      height: frame.clientHeight,
    };
    return {
      frame: edges(content),
      screen: handle ? edges(handle.getScreenRect(0)) : null,
    };
  });
  expect(rects.screen).not.toBeNull();
  // The camera ends with the 3D laptop's screen on the demo's laptop screen
  for (const side of ['left', 'top', 'right', 'bottom']) {
    expect(Math.abs(rects.screen[side] - rects.frame[side])).toBeLessThan(4);
  }
  await dialog.evaluate(node => node.__takeover.finish());
  await expect(dialog).toHaveAttribute('data-phase', 'open');
});

test('a double click on a device opens its demo and it stays open', async ({ page }) => {
  await page.goto('/');
  const button = await settle(page, 'iris');
  // The second click of a double-click lands a moment later, once the dive has begun and
  // its canvas fills the window inside the same button
  await button.click();
  await page.waitForTimeout(150);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.waitForTimeout(500);
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await expect(page).toHaveURL('/?demo=iris');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a demo that fails to load shows an error inside the takeover', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  // The chunk of an old deploy is gone
  await page.route(/\/assets\/pipeline-demo-[^/]*\.js$/, route => route.abort());
  await page.goto('/');
  // A recovery was just tried (the demo's own page, see the next test): this one stays
  await page.evaluate(() => sessionStorage.setItem('demo-stale-chunk-retry', String(Date.now())));
  const button = await settle(page, 'pipeline');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText("Couldn't load this demo. Reload the page to try again.")).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Reload' })).toBeVisible();
  // The page around it survives
  await expect(page.locator('#intro')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close demo' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/');
  await expect(button).toBeVisible();
  await expect(button).toBeFocused();
  // Opening it again shows the same message, not a blank page
  await button.click();
  await expect(page.getByRole('dialog').getByText("Couldn't load this demo.", { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a demo whose code went with a deploy opens on its own page', async ({ page }) => {
  // The first request for the chunk fails (the page predates a deploy); the new page's works
  let failed = false;
  await page.route(/\/assets\/pipeline-demo-[^/]*\.js$/, route => {
    if (failed) return route.continue();
    failed = true;
    return route.abort();
  });
  await page.goto('/');
  const button = await settle(page, 'pipeline');
  await button.click();
  // The demo page hands over to the home page with the demo open (?demo=pipeline)
  await expect(page).toHaveURL(/(\/demo\/pipeline\/?|[?&]demo=pipeline)$/);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Couldn't load this demo.", { exact: false })).toHaveCount(0);
});

test('"Try it live" fetches the demo on hover', async ({ page }) => {
  const fetched = [];
  page.on('request', request => {
    if (/\/assets\/mais-demo-[^/]*\.js$/.test(request.url())) fetched.push(request.url());
  });
  await page.goto('/');
  const section = page.locator('section').filter({ has: device(page, 'mais') });
  const tryLive = section.getByRole('button', { name: 'Try it live' });
  await tryLive.scrollIntoViewIfNeeded();
  await expect(tryLive).toBeVisible();
  expect(fetched).toEqual([]);
  await tryLive.hover();
  await expect.poll(() => fetched.length).toBeGreaterThan(0);
});

test('the page behind an open demo is inert', async ({ page }) => {
  await page.goto('/');
  const button = await settle(page, 'pipeline');
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  const inert = () =>
    page.evaluate(() => ({
      intro: !!document.querySelector('#intro')?.closest('[inert]'),
      device: !!document.querySelector('[data-device-button="pipeline"]')?.closest('[inert]'),
      dialog: !!document.querySelector('[role=dialog]')?.closest('[inert]'),
    }));
  expect(await inert()).toEqual({ intro: true, device: true, dialog: false });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelectorAll('[inert]').length)).toBe(0);
  await expect(button).toBeFocused();
});

// The home layout swaps the device and the text (and remounts the scene) at the tablet
// width, and the Casa viewer stacks its frames below 768 px: cross both while open
for (const [from, to] of [
  [1280, 700],
  [700, 1280],
]) {
  test(`resizing the width from ${from} to ${to} while open closes cleanly`, async ({ page }) => {
    await watchPage(page);
    const errors = [];
    // The live Casa pages run the store's own theme, which throws on some resizes
    // (predictive-search.js): only the portfolio's errors count here
    const fromStore = error => /https:\/\/([a-z0-9-]+\.)*(casadilumo\.com|shopify\.com)\//.test(error.stack ?? '');
    page.on('pageerror', error => {
      if (!fromStore(error)) errors.push(error);
    });
    await page.setViewportSize({ width: from, height: 800 });
    await page.goto('/');
    const button = await settle(page, 'casa');
    await button.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    await page.setViewportSize({ width: to, height: 800 });
    await page.waitForTimeout(500);
    expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: to, height: 800 });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
    await page.waitForTimeout(300);
    const fixed = await page.evaluate(() =>
      [...document.querySelectorAll('canvas')].some(
        canvas => getComputedStyle(canvas.parentElement).position === 'fixed'
      )
    );
    expect(fixed).toBe(false);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
    await expect(device(page, 'casa')).toBeFocused();
    expect(errors).toEqual([]);
  });
}

test('an Esc pressed after the click but before the demo renders cancels the open', async ({
  page,
}) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Try it live' }).nth(2);
  await trigger.scrollIntoViewIfNeeded();
  // Same task as the click: React has not rendered the demo (or its focus trap) yet,
  // as on a slow phone where the Esc lands before the dialog exists
  await trigger.evaluate(node => {
    node.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 10000 });
  await expect(page).toHaveURL('/');
});

test('an Esc before the click does not cancel the demo it opens', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Try it live' }).nth(2);
  await trigger.scrollIntoViewIfNeeded();
  await page.keyboard.press('Escape');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  await page.waitForTimeout(500);
  await expect(dialog).toHaveAttribute('data-phase', 'open');
});

// The demo's code is still loading, so the close is instant. The focus trap was still
// on when focus went back to the device: it pulled it into the dialog, which then went away
test('an Esc while the demo is still loading gives focus back to the device', async ({ page }) => {
  await page.route(/iris-demo.*\.js/, async route => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('/');
  const button = device(page, 'iris');
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused({ timeout: 3000 });
});

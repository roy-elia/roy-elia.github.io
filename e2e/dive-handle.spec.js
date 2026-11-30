import { test, expect } from '@playwright/test';

// Drives the Model dive handle directly. window.__diveProbe makes each Model put its
// handle on its container element; nothing sets it outside tests.
test.use({ colorScheme: 'dark' });

async function openProject(page, id) {
  await page.addInitScript(() => {
    window.__diveProbe = true;
  });
  await page.goto('/');
  await expect(page.locator('#intro')).toBeVisible();
  await page.locator(`#${id}`).scrollIntoViewIfNeeded();
  await expect(page.locator(`#${id} [data-loaded="true"]`)).toBeVisible();
  // Tilt the model away from zero, then let the lid and the tilt springs settle
  await page.mouse.move(200, 150);
  await page.waitForTimeout(2500);
}

function box(rect) {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function expectClose(actual, expected, tolerance = 1.5) {
  for (const key of ['x', 'y', 'width', 'height']) {
    expect(Math.abs(actual[key] - expected[key]), key).toBeLessThanOrEqual(tolerance);
  }
}

for (const { id, label } of [
  { id: 'project-3', label: 'laptop' },
  { id: 'project-1', label: 'laptop and phone' },
]) {
  test(`dives into the ${label} and comes back to the same box`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    await openProject(page, id);

    const canvas = page.locator(`#${id} canvas`);
    const before = box(await canvas.boundingBox());

    const read = () =>
      canvas.evaluate(node => {
        const handle = node.parentElement.__diveHandle;
        const rect = node.getBoundingClientRect();
        return {
          screen: handle.getScreenRect(0),
          canvas: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          position: getComputedStyle(node.parentElement).position,
        };
      });
    const call = (method, ...args) =>
      canvas.evaluate(
        (node, [name, params]) => node.parentElement.__diveHandle[name](...params),
        [method, args]
      );

    const rest = await read();
    await call('beginDive');
    const begun = await read();
    const viewport = page.viewportSize();

    // The canvas fills the window, but the scene is drawn exactly where it was
    expect(begun.position).toBe('fixed');
    expectClose(begun.canvas, { x: 0, y: 0, ...viewport });
    expectClose(begun.screen, rest.screen);

    // Mouse tilt is ignored mid-dive
    await page.mouse.move(viewport.width - 10, viewport.height - 10);
    await page.waitForTimeout(400);
    expectClose((await read()).screen, rest.screen);

    await call('setDiveProgress', 0.5);
    const half = await read();
    expect(half.screen.width).toBeGreaterThan(rest.screen.width);

    await call('setDiveProgress', 1);
    const full = await read();
    // The screen (or both screens' union, for casa) covers the window
    if (label === 'laptop') {
      expect(full.screen.x).toBeLessThanOrEqual(1);
      expect(full.screen.y).toBeLessThanOrEqual(1);
      expect(full.screen.x + full.screen.width).toBeGreaterThanOrEqual(viewport.width - 1);
      expect(full.screen.y + full.screen.height).toBeGreaterThanOrEqual(viewport.height - 1);
    }

    await call('endDive');
    const after = await read();
    expect(after.position).not.toBe('fixed');
    expectClose(box(await canvas.boundingBox()), before);
    expect(errors).toEqual([]);
  });
}

test('closing back to t = 0 keeps the tilt it started with', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  await openProject(page, 'project-3');

  const canvas = page.locator('#project-3 canvas');
  const call = (method, ...args) =>
    canvas.evaluate(
      (node, [name, params]) => node.parentElement.__diveHandle[name](...params),
      [method, args]
    );

  const rest = await call('getScreenRect', 0);
  await call('beginDive');
  await call('setDiveProgress', 0.5);
  await call('setDiveProgress', 0);
  await call('endDive');
  // No mouse moves since: the model must still show the tilt it had, not snap to 0
  const ended = await call('getScreenRect', 0);
  expectClose(ended, rest);

  // And the canvas actually draws it: the tilt springs hold that value too
  await page.waitForTimeout(300);
  expectClose(await call('getScreenRect', 0), rest);
  expect(errors).toEqual([]);
});

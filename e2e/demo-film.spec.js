import { test, expect } from '@playwright/test';

// The film a demo opens with, on its own laptop screen (app/demos/film)
const openIris = async page => {
  await page.goto('/');
  const trigger = page.locator('#project-3').getByRole('button', { name: 'Try it live' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-phase', 'open');
  return dialog;
};
const film = dialog => dialog.locator('[data-film] video');

test('Iris opens on its film, with sound, then hands over the demo', async ({ page }) => {
  const dialog = await openIris(page);
  const video = film(dialog);
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.5);
  expect(await video.evaluate(el => ({ muted: el.muted, width: el.videoWidth }))).toEqual({ muted: false, width: 1920 });
  // It covers the whole of the laptop's screen, and nothing under it takes input
  const [box, screen] = await Promise.all([video.boundingBox(), dialog.locator('[data-frame-screen]').boundingBox()]);
  expect(Math.abs(box.width - screen.width)).toBeLessThan(2);
  expect(Math.abs(box.height - screen.height)).toBeLessThan(2);
  await expect(dialog.getByTestId('iris-coach')).toHaveCount(0);
  await expect(dialog.locator('[inert]').locator('[data-file="aurora"]').first()).toBeAttached();

  // The end: the film goes, the demo is live and its tour starts
  await video.evaluate(el => (el.currentTime = el.duration - 0.4));
  await expect(dialog.locator('[data-film]')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Try it', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByTestId('iris-coach')).toBeVisible();
  await expect(dialog.locator('[inert]').locator('[data-file="aurora"]')).toHaveCount(0);

  // Once a visit: opened again, the demo is there at once, and the film is a button away
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.locator('#project-3').getByRole('button', { name: 'Try it live' }).click();
  await expect(dialog.getByTestId('iris-coach')).toBeVisible();
  await expect(dialog.locator('[data-film]')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Film' }).click();
  await expect.poll(() => film(dialog).evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
});

test('the film can be skipped, paused and muted', async ({ page }) => {
  const dialog = await openIris(page);
  const video = film(dialog);
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
  await dialog.getByRole('button', { name: 'Pause' }).click();
  expect(await video.evaluate(el => el.paused)).toBe(true);
  await dialog.getByRole('button', { name: 'Mute' }).click();
  expect(await video.evaluate(el => el.muted)).toBe(true);
  // Its words are on the screen; a screen reader gets the same from its label
  await expect(video).toHaveAccessibleName(/best for fixing files before you send them/);
  await dialog.getByRole('button', { name: 'Skip to the demo' }).click();
  await expect(dialog.locator('[data-film]')).toHaveCount(0);
  await expect(dialog.getByTestId('iris-coach')).toBeVisible();
});

test('no film by itself for reduced motion, or on a shared demo link', async ({ page }) => {
  await page.goto('/demo/iris');
  await expect(page.getByTestId('iris-coach')).toBeVisible();
  await expect(page.locator('[data-film]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const dialog = await openIris(page);
  await expect(dialog.getByTestId('iris-coach')).toBeVisible();
  await expect(dialog.locator('[data-film]')).toHaveCount(0);
});

// Every other demo opens on its film too. `live` is something only the demo itself shows, once the film is over
const FILMS = [
  { id: 'casa', project: 1, live: dialog => dialog.locator('[data-frame="laptop"] iframe'), words: /Best for seeing the glow before you buy the lamp/ },
  { id: 'pipeline', project: 2, live: dialog => dialog.getByRole('button', { name: 'Approve & Publish to YouTube' }), words: /Best for posting often with the final say yours/ },
  { id: 'mais', project: 4, live: dialog => dialog.locator('iframe'), words: /Best for dating a comment by its words alone/ },
  { id: 'clipper', project: 5, live: dialog => dialog.getByTestId('clipper-coach'), words: /Best for anything you copy twice/ },
];
for (const { id, project, live, words } of FILMS) {
  test(`${id}: opens on its film, on the laptop, then hands over the demo`, async ({ page }) => {
    await page.goto('/');
    const trigger = page.locator(`#project-${project}`).getByRole('button', { name: 'Try it live' });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    const video = film(dialog);
    await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.5);
    expect(await video.evaluate(el => ({ muted: el.muted, width: el.videoWidth }))).toEqual({ muted: false, width: 1920 });
    await expect(video).toHaveAccessibleName(words);
    const [box, screen] = await Promise.all([video.boundingBox(), dialog.locator('[data-frame="laptop"] [data-frame-screen]').boundingBox()]);
    expect(Math.abs(box.width - screen.width)).toBeLessThan(2);
    expect(Math.abs(box.height - screen.height)).toBeLessThan(2);

    await video.evaluate(el => (el.currentTime = el.duration - 0.4));
    await expect(dialog.locator('[data-film]')).toHaveCount(0);
    await expect(live(dialog).first()).toBeVisible();

    // Once a visit, and a button away after that
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await expect(dialog).toHaveAttribute('data-phase', 'open');
    await expect(live(dialog).first()).toBeVisible();
    await expect(dialog.locator('[data-film]')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Film', exact: true }).click();
    await expect.poll(() => film(dialog).evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
    await dialog.getByRole('button', { name: 'Skip to the demo' }).click();
    await expect(dialog.locator('[data-film]')).toHaveCount(0);
  });

  test(`${id}: its own page opens on the demo, not the film`, async ({ page }) => {
    await page.goto(`/demo/${id}`);
    await expect(live(page).first()).toBeVisible();
    await expect(page.locator('[data-film]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Film', exact: true }).click();
    await expect.poll(() => film(page).evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
  });
}

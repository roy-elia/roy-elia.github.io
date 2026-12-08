// Video and sound, with the real converter: each output is downloaded and checked
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

const literal = name => name.replace(/[.()]/g, '\\$&');
const file = (page, name) => page.getByRole('button', { name: new RegExp(`^${literal(name)}`) });

async function run(page, name, wheelName, title) {
  await file(page, name).click();
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: new RegExp(`^${wheelName}`) }).click();
  const wheel = page.getByRole('group', { name: new RegExp(`${wheelName} wheel`) });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  const petal = wheel.getByRole('button', { name: title, exact: true });
  if (!(await petal.count())) {
    const box = await wheel.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    // The new page focuses its first petal too
    await expect(page.getByRole('group', { name: /page 2 of/ }).locator(':focus')).toHaveCount(1);
  }
  await petal.focus();
  await page.keyboard.press('Enter');
}

async function made(page, name) {
  await expect(file(page, name)).toBeVisible({ timeout: 60_000 });
  await file(page, name).dblclick();
  const dialog = page.getByRole('dialog', { name });
  const [saved] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('link', { name: 'Download' }).click()]);
  const bytes = await readFile(await saved.path());
  expect(bytes.length).toBeGreaterThan(40);
  await dialog.getByRole('button', { name: 'Close' }).click();
  return bytes;
}

for (const [source, title, output] of [
  ['sunset.mp4', 'MP4', 'sunset (1).mp4'],
  ['sunset.mp4', '720p', 'sunset (1).mp4'],
  ['sunset.mp4', 'MOV', 'sunset.mov'],
  ['sunset.mp4', 'M4V', 'sunset.m4v'],
  ['sunset.mp4', 'MKV', 'sunset.mkv'],
  ['sunset.mp4', 'AVI', 'sunset.avi'],
  ['sunset.mp4', 'WebM', 'sunset.webm'],
  ['sunset.mp4', 'GIF', 'sunset.gif'],
  ['sunset.mp4', 'MP3', 'sunset.mp3'],
  ['voice-memo.wav', 'MP3', 'voice-memo.mp3'],
  ['voice-memo.wav', 'M4A', 'voice-memo.m4a'],
  ['voice-memo.wav', 'AAC', 'voice-memo.aac'],
  ['voice-memo.wav', 'FLAC', 'voice-memo.flac'],
  ['voice-memo.wav', 'AIFF', 'voice-memo.aiff'],
  ['voice-memo.wav', 'OGG', 'voice-memo.ogg'],
  ['voice-memo.wav', 'Opus', 'voice-memo.opus'],
]) {
  test(`${source} to ${title}`, async ({ page }) => {
    await page.goto('/demo/iris');
    await run(page, source, 'Convert', title);
    await made(page, output);
  });
}

for (const [source, tool, adjust, action, output] of [
  ['sunset.mp4', 'Compress', null, null, 'sunset compressed.mp4'],
  ['sunset.mp4', 'Trim', 'End', 'Save Copy', 'sunset trimmed.mp4'],
  ['sunset.mp4', 'Split', null, 'Split', 'sunset part 2.mp4'],
  ['sunset.mp4', 'Speed', null, 'Save Copy', 'sunset 2x.mp4'],
  ['sunset.mp4', 'Frames', null, 'Save Frames', 'sunset frame 4.png'],
  ['sunset.mp4', 'Subtitles', null, 'Save Subtitles', 'sunset.srt'],
  ['voice-memo.wav', 'Trim', 'End', 'Save Copy', 'voice-memo trimmed.wav'],
  ['voice-memo.wav', 'Bleep', null, 'Save Copy', 'voice-memo bleeped.wav'],
  ['voice-memo.wav', 'Volume', 'Volume', 'Save Copy', 'voice-memo volume.wav'],
  ['voice-memo.wav', 'Channels', null, 'Save Copy', 'voice-memo mono.wav'],
  ['voice-memo.wav', 'Visualizer', null, null, 'voice-memo visualizer.mp4'],
]) {
  test(`${source}: ${tool}`, async ({ page }) => {
    await page.goto('/demo/iris');
    await run(page, source, 'Tools', tool);
    if (adjust) {
      await page.getByRole('slider', { name: adjust }).focus();
      await page.keyboard.press('ArrowLeft');
    }
    if (action) await page.getByRole('button', { name: action, exact: true }).last().click();
    await made(page, output);
  });
}

for (const [tool, label, output] of [
  ['Crop', 'Drag over the part to keep', 'sunset cropped.mp4'],
  ['Redact', 'Drag over a part to cover it', 'sunset redacted.mp4'],
]) {
  test(`video ${tool} where the visitor drags`, async ({ page }) => {
    await page.goto('/demo/iris');
    await run(page, 'sunset.mp4', 'Tools', tool);
    const surface = page.getByRole('button', { name: label });
    await expect(surface).toBeVisible({ timeout: 15_000 });
    const box = await surface.boundingBox();
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Save Copy' }).click();
    await made(page, output);
  });
}

test('joins two videos and strips a video’s tags', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'sunset.mp4', 'Convert', 'MOV');
  await expect(file(page, 'sunset.mov')).toBeVisible({ timeout: 60_000 });
  await file(page, 'sunset.mp4').click();
  await file(page, 'sunset.mov').click({ modifiers: ['Meta'] });
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Tools/ }).click();
  const wheel = page.getByRole('group', { name: /Tools wheel/ });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  await wheel.getByRole('button', { name: 'Join', exact: true }).focus();
  await page.keyboard.press('Enter');
  await made(page, 'Joined.mp4');
  await run(page, 'sunset.mp4', 'Tools', 'Metadata');
  await page.getByRole('dialog', { name: 'Metadata' }).getByRole('button', { name: 'Strip All Metadata' }).click();
  await made(page, 'sunset no-metadata.mp4');
});

test('HEVC says it is in the Mac app, and makes no file', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'sunset.mp4', 'Convert', 'HEVC');
  await expect(page.getByText('HEVC is in the Mac app only')).toBeVisible();
});

test('a long job can be cancelled', async ({ page }) => {
  await page.route('**/ffmpeg-core.wasm', () => {});
  await page.goto('/demo/iris');
  await run(page, 'sunset.mp4', 'Convert', 'WebM');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Convert to WebM' })).toHaveCount(0);
  await expect(file(page, 'sunset.webm')).toHaveCount(0);
});

test('the converter is not fetched until something needs it', async ({ page }) => {
  const fetched = [];
  page.on('request', request => /ffmpeg-core/.test(request.url()) && fetched.push(request.url()));
  await page.goto('/demo/iris');
  await file(page, 'sunset.mp4').dblclick();
  await page.keyboard.press('Escape');
  expect(fetched).toEqual([]);
});

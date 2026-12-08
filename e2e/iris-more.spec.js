// The spreadsheet, data, subtitle, link and archive wheels, and making a QR code
import { readFile } from 'node:fs/promises';
import jsQR from 'jsqr';
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

const file = (page, name) => page.getByRole('button', { name: new RegExp(`^${name.replace(/[.()]/g, '\\$&')},`) });

async function run(page, name, wheelName, title) {
  await file(page, name).click();
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: new RegExp(`^${wheelName}`) }).click();
  const wheel = page.getByRole('group', { name: new RegExp(`${wheelName} wheel`) });
  await expect(wheel).toBeVisible();
  const petal = wheel.getByRole('button', { name: title, exact: true });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  if (!(await petal.count())) {
    const box = await wheel.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('group', { name: /page 2 of/ }).locator(':focus')).toHaveCount(1);
  }
  await petal.focus();
  await page.keyboard.press('Enter');
}

async function download(page, name) {
  await expect(file(page, name)).toBeVisible();
  await file(page, name).dblclick();
  const dialog = page.getByRole('dialog', { name });
  const [saved] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('link', { name: 'Download' }).click()]);
  const bytes = await readFile(await saved.path());
  await dialog.getByRole('button', { name: 'Close' }).click();
  return bytes;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'More samples' }).click();
  await expect(file(page, 'bundle.zip')).toBeVisible();
});

for (const [source, wheel, title, output, expected] of [
  ['budget.xlsx', 'Convert', 'CSV', 'budget.csv', 'Flights,640'],
  ['budget.xlsx', 'Convert', 'JSON', 'budget.json', '"Item": "Hotel"'],
  ['budget.xlsx', 'Convert', 'PDF', 'budget.pdf', '%PDF'],
  ['contacts.csv', 'Convert', 'vCard', 'contacts.vcf', 'FN:Ada Park'],
  ['contacts.csv', 'Convert', 'JSON', 'contacts.json', '"company": "Lee, Inc."'],
  ['trip.json', 'Convert', 'XML', 'trip.xml', '<trip>Lisbon</trip>'],
  ['trip.json', 'Convert', 'Plist', 'trip.plist', '<integer>4</integer>'],
  ['captions.srt', 'Convert', 'VTT', 'captions.vtt', 'WEBVTT'],
]) {
  test(`${source} to ${title}`, async ({ page }) => {
    await run(page, source, wheel, title);
    expect((await download(page, output)).toString()).toContain(expected);
  });
}

test('extracts a zip into its files', async ({ page }) => {
  await run(page, 'bundle.zip', 'Convert', 'Extract');
  expect((await download(page, 'hello.txt')).toString()).toContain('inside the zip');
});

test('makes a QR code that scans back to the link', async ({ page }) => {
  await run(page, 'portfolio.url', 'Actions', 'QR Code');
  const png = await download(page, 'portfolio qr.png');
  const image = await page.evaluate(async base64 => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    return { width: bitmap.width, height: bitmap.height, data: Array.from(ctx.getImageData(0, 0, bitmap.width, bitmap.height).data) };
  }, png.toString('base64'));
  expect(jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data).toBe('https://roy-elia.com');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test('the examples take the place of the first files, and the tips stop pointing at them', async ({ page }) => {
    await expect(file(page, 'aurora.png')).toHaveCount(0);
    await expect(page.getByTestId('iris-coach')).toHaveCount(0);
    await expect(file(page, 'trip.json')).toBeInViewport();
  });
});

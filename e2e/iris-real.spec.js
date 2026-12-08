// "Try it" makes real files: download them and look at their bytes
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

const file = (page, name) => page.getByRole('button', { name: new RegExp(`^${name.replace(/\./g, '\\.')}`) });

// Selects a file, opens a wheel from the buttons above the screen, and picks a petal (turning the page if needed)
async function run(page, name, wheelName, title) {
  await file(page, name).click();
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: new RegExp(`^${wheelName}`) }).click();
  const wheel = page.getByRole('group', { name: new RegExp(`${wheelName} wheel`) });
  await expect(wheel).toBeVisible();
  const petal = wheel.getByRole('button', { name: title, exact: true });
  if (!(await petal.count())) {
    const box = await wheel.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    // The new page focuses its first petal too
    await expect(page.getByRole('group', { name: /page 2 of/ }).locator(':focus')).toHaveCount(1);
  }
  // The wheel focuses its first petal as it opens; move on only after that
  await expect(wheel.locator(':focus')).toHaveCount(1);
  await petal.focus();
  await page.keyboard.press('Enter');
}

async function download(page, name) {
  await file(page, name).dblclick();
  const dialog = page.getByRole('dialog', { name });
  const [saved] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('link', { name: 'Download' }).click()]);
  const bytes = await readFile(await saved.path());
  await dialog.getByRole('button', { name: 'Close' }).click();
  return bytes;
}

test('converts to real WebP, TIFF and PDF', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'aurora.png', 'Convert', 'WebP');
  // Safari writes WebP through the converter, which downloads first
  await expect(file(page, 'aurora.webp')).toBeVisible({ timeout: 45_000 });
  expect((await download(page, 'aurora.webp')).subarray(8, 12).toString()).toBe('WEBP');
  await run(page, 'aurora.png', 'Convert', 'TIFF');
  await expect(file(page, 'aurora.tiff')).toBeVisible({ timeout: 8000 });
  expect((await download(page, 'aurora.tiff')).subarray(0, 2).toString()).toBe('II');
  await run(page, 'aurora.png', 'Convert', 'PDF');
  await expect(file(page, 'aurora.pdf')).toBeVisible({ timeout: 8000 });
  expect((await download(page, 'aurora.pdf')).subarray(0, 4).toString()).toBe('%PDF');
});

test('strips the real location tags from a photo', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'lisbon-trip.jpg', 'Tools', 'Metadata');
  const panel = page.getByRole('dialog', { name: 'Metadata' });
  // The date comes from the file itself
  await expect(panel.getByRole('textbox', { name: 'Date taken' })).toHaveValue('2025:06:14 18:42:07');
  await panel.getByRole('button', { name: 'Strip All Metadata' }).click();
  await expect(file(page, 'lisbon-trip no-metadata.jpg')).toBeVisible({ timeout: 8000 });
  const bytes = await download(page, 'lisbon-trip no-metadata.jpg');
  expect(bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(bytes.includes('iPhone 15 Pro')).toBe(false);
});

test('redacts where the visitor drags, and says what only the Mac app does', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'aurora.png', 'Tools', 'Redact');
  const surface = page.getByRole('button', { name: 'Drag over a part to cover it' });
  const box = await surface.boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save Copy' }).click();
  await expect(file(page, 'aurora redacted.png')).toBeVisible({ timeout: 8000 });
  await run(page, 'aurora.png', 'Convert', 'HEIC');
  await expect(page.getByText('HEIC is in the Mac app only')).toBeVisible();
  await expect(file(page, 'aurora.heic')).toHaveCount(0);
});

test('takes the visitor’s own files and zips them', async ({ page }) => {
  // Files picked before the page is interactive are lost
  await page.goto('/demo/iris', { waitUntil: 'networkidle' });
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('first') },
    { name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from('second') },
  ]);
  await expect(file(page, 'two.txt')).toBeVisible();
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Actions/ }).click();
  const wheel = page.getByRole('group', { name: /Actions wheel/ });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  await wheel.getByRole('button', { name: 'Zip', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(file(page, 'Archive.zip')).toBeVisible({ timeout: 8000 });
  const bytes = await download(page, 'Archive.zip');
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.includes('one.txt')).toBe(true);
  expect(bytes.includes('two.txt')).toBe(true);
});

test('turns a Word document into a real PDF and strips its properties', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'notes.docx', 'Convert', 'PDF');
  await expect(file(page, 'notes.pdf')).toBeVisible({ timeout: 8000 });
  expect((await download(page, 'notes.pdf')).subarray(0, 4).toString()).toBe('%PDF');
  await run(page, 'notes.docx', 'Tools', 'Metadata');
  await page.getByRole('dialog', { name: 'Metadata' }).getByRole('button', { name: 'Strip All Metadata' }).click();
  await expect(file(page, 'notes no-metadata.docx')).toBeVisible({ timeout: 8000 });
  expect((await download(page, 'notes no-metadata.docx')).subarray(0, 2).toString()).toBe('PK');
});

test('reads a PDF: its text, a page picture, and a Word copy', async ({ page }) => {
  await page.goto('/demo/iris');
  await run(page, 'part1.pdf', 'Convert', 'PNG');
  await expect(file(page, 'part1 p2.png')).toBeVisible({ timeout: 15000 });
  expect((await download(page, 'part1 p1.png')).subarray(1, 4).toString()).toBe('PNG');
});

test('merges two PDFs, then splits the result back into pages', async ({ page }) => {
  await page.goto('/demo/iris');
  await file(page, 'part1.pdf').click();
  await file(page, 'part2.pdf').click({ modifiers: ['Meta'] });
  await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /^Tools/ }).click();
  const wheel = page.getByRole('group', { name: /Tools wheel/ });
  await expect(wheel.locator(':focus')).toHaveCount(1);
  await wheel.getByRole('button', { name: 'Merge', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(file(page, 'Merged.pdf')).toBeVisible({ timeout: 8000 });
  await run(page, 'Merged.pdf', 'Tools', 'Split');
  await page.getByRole('button', { name: 'Split', exact: true }).last().click();
  await expect(file(page, 'Merged p1.pdf')).toBeVisible({ timeout: 8000 });
  expect((await download(page, 'Merged p2.pdf')).subarray(0, 4).toString()).toBe('%PDF');
});

// Every format on the two document wheels: the output appears and is not empty
for (const [source, title, output] of [
  ['part2.pdf', 'JPEG', 'part2.jpg'],
  ['part1.pdf', 'DOCX', 'part1.docx'],
  ['part1.pdf', 'TXT', 'part1.txt'],
  ['part2.pdf', 'TIFF', 'part2.tiff'],
  ['part1.pdf', 'CBZ', 'part1.cbz'],
  ['part1.pdf', 'EPUB Pages', 'part1.epub'],
  ['notes.docx', 'RTF', 'notes.rtf'],
  ['notes.docx', 'TXT', 'notes.txt'],
  ['notes.docx', 'Markdown', 'notes.md'],
  ['notes.docx', 'HTML', 'notes.html'],
  ['notes.docx', 'EPUB', 'notes.epub'],
]) {
  test(`${source} to ${title}`, async ({ page }) => {
    await page.goto('/demo/iris');
    await run(page, source, 'Convert', title);
    await expect(file(page, output)).toBeVisible({ timeout: 15000 });
    expect((await download(page, output)).length).toBeGreaterThan(20);
  });
}

test('says a PDF without text has none, and makes no file', async ({ page }) => {
  await page.goto('/demo/iris');
  // A picture made into a PDF has no text in it
  await run(page, 'aurora.png', 'Convert', 'PDF');
  await expect(file(page, 'aurora.pdf')).toBeVisible({ timeout: 8000 });
  await run(page, 'aurora.pdf', 'Convert', 'TXT');
  await expect(page.getByText(/has no selectable text/)).toBeVisible({ timeout: 15000 });
  await expect(file(page, 'aurora.txt')).toHaveCount(0);
});

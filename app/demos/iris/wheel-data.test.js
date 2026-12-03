import { describe, expect, it } from 'vitest';
import {
  copyName,
  fileKind,
  itemsFor,
  outputName,
  outputNames,
  pages,
  petalPath,
  segmentAt,
  selectionKind,
  strippedName,
} from './wheel-data';

const titles = items => items.map(item => item.title);

describe('wheel data', () => {
  it('pages the image Convert wheel like the app: the common formats first', () => {
    const [first, second] = pages(itemsFor('convert', 'image'));
    expect(titles(first)).toEqual([
      'PNG',
      'PDF',
      'JPEG',
      'HEIC',
      'AVIF',
      'TIFF',
      'WebP',
      'GIF',
    ]);
    expect(titles(second)).toEqual(['BMP', 'ICO', 'ICNS', 'JP2', 'TGA', 'EXR', 'Text']);
  });

  it('keeps a wheel of eight or fewer on one page', () => {
    expect(pages(itemsFor('tools', 'pdf'))).toHaveLength(1);
  });

  it('hit-tests clockwise from the top, with a centre hole', () => {
    expect(segmentAt(0, -90, 8)).toBe(0);
    expect(segmentAt(90, 0, 8)).toBe(2);
    expect(segmentAt(0, 90, 8)).toBe(4);
    expect(segmentAt(-90, 0, 8)).toBe(6);
    expect(segmentAt(0, 0, 8)).toBeNull();
    expect(segmentAt(0, -200, 8)).toBeNull();
  });

  it('names outputs beside the original without overwriting', () => {
    const jpeg = itemsFor('convert', 'image').find(item => item.title === 'JPEG');
    expect(outputName(jpeg, 'beach.heic')).toBe('beach.jpg');
    expect(outputName(jpeg, 'beach.heic', ['beach.jpg'])).toBe('beach (1).jpg');
    const compress = itemsFor('tools', 'image').find(item => item.title === 'Compress');
    expect(outputName(compress, 'beach.heic')).toBe('beach compressed.heic');
    const annotate = itemsFor('tools', 'image').find(item => item.title === 'Annotate');
    expect(outputName(annotate, 'beach.heic')).toBeNull();
  });

  it('matches the recorded Tools and Actions wheels', () => {
    expect(titles(pages(itemsFor('tools', 'image'))[0])).toEqual([
      'Compress',
      'Metadata',
      'Annotate',
      'Redact',
      'Crop',
      'Add BG',
      'Resize',
    ]);
    // Zip ranks first among actions, so the tour's Zip is on the first page
    expect(titles(pages(itemsFor('actions', 'image'))[0])).toEqual(['AirDrop', 'Share', 'Float', 'Copy', 'Zip']);
  });

  it('splits a wheel evenly, so no page is a lone petal', () => {
    for (const wheel of ['convert', 'tools', 'actions']) {
      for (const kind of ['image', 'video', 'pdf', 'other']) {
        const sizes = pages(itemsFor(wheel, kind)).map(page => page.length);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
        expect(Math.max(...sizes)).toBeLessThanOrEqual(8);
      }
    }
  });

  it('zips a selection into one Archive.zip, and greys out one-file tools', () => {
    const zip = itemsFor('actions', 'image').find(item => item.title === 'Zip');
    expect(outputNames(zip, ['a.png', 'b.pdf'])).toEqual(['Archive.zip']);
    expect(outputNames(zip, ['a.png'])).toEqual(['a.zip']);
    const webp = itemsFor('convert', 'image').find(item => item.title === 'WebP');
    expect(outputNames(webp, ['a.png', 'b.jpg'])).toEqual(['a.webp', 'b.webp']);
    const tools = itemsFor('tools', 'image', 2);
    expect(tools.find(item => item.title === 'Annotate').disabled).toBeTruthy();
    expect(tools.find(item => item.title === 'Collage').disabled).toBeFalsy();
    expect(selectionKind(['a.png', 'b.jpg'])).toBe('image');
    expect(selectionKind(['a.png', 'b.pdf'])).toBe('other');
    expect(strippedName('lisbon-trip.jpg')).toBe('lisbon-trip no-metadata.jpg');
  });

  it('tells kinds apart by extension', () => {
    expect(fileKind('beach.heic')).toBe('image');
    expect(fileKind('surf.MOV')).toBe('video');
    expect(fileKind('notes.pdf')).toBe('pdf');
    expect(fileKind('README')).toBe('other');
    expect(titles(itemsFor('convert', 'other'))).toContain('AirDrop');
  });

  it('gives every enabled petal something to do', () => {
    for (const wheel of ['convert', 'tools', 'actions']) {
      for (const kind of ['image', 'video', 'pdf', 'other']) {
        for (const count of [1, 2]) {
          for (const item of itemsFor(wheel, kind, count)) {
            if (item.disabled) continue;
            const does =
              item.opens || item.window || outputNames(item, ['a.x', 'b.x']).length;
            expect(does, `${wheel}/${kind}/${item.title}`).toBeTruthy();
          }
        }
      }
    }
  });

  it('names a pasted duplicate like Finder', () => {
    expect(copyName('aurora.png')).toBe('aurora copy.png');
    expect(copyName('aurora.png', ['aurora copy.png'])).toBe('aurora copy 2.png');
    expect(copyName('README')).toBe('README copy');
  });

  it('draws every petal as a closed path', () => {
    for (const count of [3, 7, 8]) {
      for (let i = 0; i < count; i++) {
        const d = petalPath(i, count, { widen: i === 0 ? 2 : 0 });
        expect(d).toMatch(/^M .* Z$/);
        expect(d).not.toMatch(/NaN/);
      }
    }
  });
});

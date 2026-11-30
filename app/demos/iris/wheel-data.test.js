import { describe, expect, it } from 'vitest';
import { fileKind, itemsFor, outputName, pages, petalPath, segmentAt } from './wheel-data';

const titles = items => items.map(item => item.title);

describe('wheel data', () => {
  it('pages the image Convert wheel like the app: the common formats first', () => {
    const [first, second] = pages(itemsFor('convert', 'image'));
    expect(titles(first)).toEqual(['PNG', 'PDF', 'JPEG', 'HEIC', 'AVIF', 'TIFF', 'WebP', 'GIF']);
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
    expect(outputName(compress, 'beach.heic')).toBe('beach-compressed.heic');
    const annotate = itemsFor('tools', 'image').find(item => item.title === 'Annotate');
    expect(outputName(annotate, 'beach.heic')).toBeNull();
  });

  it('tells kinds apart by extension', () => {
    expect(fileKind('beach.heic')).toBe('image');
    expect(fileKind('surf.MOV')).toBe('video');
    expect(fileKind('notes.pdf')).toBe('pdf');
    expect(fileKind('README')).toBe('other');
    expect(titles(itemsFor('convert', 'other'))).toContain('AirDrop');
  });

  it('draws every petal as a closed path', () => {
    for (const count of [3, 7, 8]) {
      for (let i = 0; i < count; i++) {
        const d = petalPath(i, count);
        expect(d).toMatch(/^M .* Z$/);
        expect(d).not.toMatch(/NaN/);
      }
    }
  });
});

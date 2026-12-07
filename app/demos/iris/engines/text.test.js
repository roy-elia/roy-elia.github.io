import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import * as text from './text';

const blocks = [
  { type: 'h1', text: 'Notes & plans' },
  { type: 'li', text: 'first {item}' },
  { type: 'p', text: 'Café 5 < 6' },
];

describe('document text', () => {
  it('round-trips through DOCX', () => {
    expect(text.readDocx(text.toDocx(blocks))).toEqual([blocks[0], { type: 'p', text: '• first {item}' }, blocks[2]]);
  });

  it('round-trips through Markdown and HTML', () => {
    expect(text.readMarkdown(text.toMarkdown(blocks))).toEqual(blocks);
    expect(text.readHtml(text.toHtml(blocks, 't'))).toEqual(blocks);
  });

  it('escapes RTF braces and accents', () => {
    const rtf = text.toRtf(blocks);
    expect(rtf).toContain('\\{item\\}');
    expect(rtf).toContain('Caf\\u233?');
  });

  it('writes an EPUB with its mimetype first and uncompressed', () => {
    const data = text.toEpub(blocks, 'Notes');
    expect(strFromU8(data.slice(30, 38))).toBe('mimetype');
    expect(strFromU8(unzipSync(data)['chapter.xhtml'])).toContain('Notes &amp; plans');
  });

  it('strips and sets Word properties', () => {
    const made = text.writeDocxProps(text.toDocx(blocks), { Artist: 'A. Person' });
    expect(text.readDocxProps(made)).toContainEqual(['creator', 'A. Person']);
    expect(text.readDocxProps(text.writeDocxProps(made, null))).toEqual([]);
  });

  it('refuses a file that is not a Word document', () => {
    expect(() => text.readDocx(new Uint8Array([1, 2, 3]))).toThrow('Word document');
  });
});

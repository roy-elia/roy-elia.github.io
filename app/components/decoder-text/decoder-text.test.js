import { describe, expect, it } from 'vitest';
import { shuffle } from './decoder-text';

describe('shuffle', () => {
  const content = 'Hi there'.split('');

  // A late first frame: the spring is already 2.7 characters in while the output still
  // holds the single blank glyph it starts with. This threw inside framer-motion's frame
  // loop, which then stopped every animation on the page.
  it('copes with a first update past the middle of a character', () => {
    const start = [{ type: 'glyph', value: '' }];
    const result = shuffle(content, start, 2.7);
    expect(result).toHaveLength(content.length);
    expect(result.slice(0, 3).map(item => item.value)).toEqual(['H', 'i', ' ']);
    for (const item of result.slice(3)) {
      expect(item.type).toBe('glyph');
      expect(typeof item.value).toBe('string');
    }
  });

  it('keeps the glyphs it already shows on the second half of a step', () => {
    const shown = content.map(() => ({ type: 'glyph', value: '#' }));
    const result = shuffle(content, shown, 4.6);
    expect(result.slice(5).map(item => item.value)).toEqual(['#', '#', '#']);
  });
});

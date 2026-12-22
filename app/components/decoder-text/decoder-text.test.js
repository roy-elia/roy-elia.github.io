import { describe, expect, it } from 'vitest';
import { glyphFor, lineMarkup, makeSchedule, showAt } from './decoder-text';

describe('decoder text', () => {
  it('gives every character a window that ends within the run', () => {
    for (const length of [1, 2, 9, 40]) {
      const schedule = makeSchedule(length);
      expect(schedule).toHaveLength(length);
      for (const { start, end } of schedule) {
        expect(start).toBeGreaterThanOrEqual(0);
        expect(end).toBeGreaterThan(start);
        expect(end).toBeLessThanOrEqual(1);
      }
    }
  });

  it('shows the resting state, then a glyph, then the letter for good', () => {
    const slot = { start: 0.2, end: 0.6 };
    expect(showAt(slot, 0.1, 'hidden')).toBe('hidden');
    expect(showAt(slot, 0.1, 'value')).toBe('value');
    expect(showAt(slot, 0.4, 'hidden')).toBe('glyph');
    expect(showAt(slot, 0.6, 'hidden')).toBe('settled');
    expect(showAt(slot, 1, 'hidden')).toBe('settled');
  });

  it('keeps the real text in the page, escaped, one span a character', () => {
    expect(lineMarkup('a<&').match(/<span/g)).toHaveLength(3);
    expect(lineMarkup('a<&')).toContain('&lt;');
    expect(lineMarkup('a<&')).toContain('&amp;');
  });

  it('keeps wide glyphs off narrow letters, where they would run into each other', () => {
    for (let i = 0; i < 200; i += 1) expect('#%&@$0').not.toContain(glyphFor('i'));
  });
});

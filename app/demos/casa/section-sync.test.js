import { describe, expect, it } from 'vitest';
import { READING_LINE, matchPoints, matchTop } from './section-sync';

const at = (viewport, height, tops) => ({
  viewport,
  height,
  sections: Object.entries(tops).map(([id, top]) => ({ id, top })),
});

// The Infinity Cube's saved page, as measured at 1440 and 390 px
const laptop = at(900, 11001, { main: 72, upclose: 2755, turn: 3728, size: 4717, reviews: 5798, faq: 8156 });
const phone = at(724, 10533, { main: 54, upclose: 1867, turn: 2619, size: 3211, reviews: 4293, faq: 7388 });

const line = (page, top) => top + READING_LINE * page.viewport;

describe('matchPoints and matchTop', () => {
  it('puts the same section at the reading line of both screens', () => {
    const points = matchPoints(laptop, phone);
    for (const { id, top } of laptop.sections.slice(1)) {
      const matched = matchTop(points, top - READING_LINE * laptop.viewport);
      expect(line(phone, matched)).toBeCloseTo(phone.sections.find(s => s.id === id).top);
    }
  });

  it('halfway through a section is halfway through it on the other page', () => {
    const matched = matchTop(
      matchPoints(laptop, phone),
      (4717 + 5798) / 2 - READING_LINE * laptop.viewport
    );
    expect(line(phone, matched)).toBeCloseTo((3211 + 4293) / 2);
  });

  it('the top matches the top and the end the end', () => {
    const points = matchPoints(laptop, phone);
    expect(matchTop(points, 0)).toBe(0);
    expect(matchTop(points, -40)).toBe(0);
    expect(matchTop(points, 11001 - 900)).toBe(10533 - 724);
    expect(matchTop(points, 99999)).toBe(10533 - 724);
  });

  it('comes back to where it started', () => {
    const there = matchTop(matchPoints(laptop, phone), 5000);
    expect(matchTop(matchPoints(phone, laptop), there)).toBeCloseTo(5000);
  });

  it('leaves out a section only one page has, or that sits in another order', () => {
    const other = at(724, 10533, { upclose: 4000, extra: 4500, turn: 2619, size: 5211 });
    expect(matchPoints(laptop, other)).toHaveLength(4);
  });

  it('gives no match without shared sections, or for a page that cannot scroll', () => {
    expect(matchPoints(laptop, at(724, 10533, {}))).toBeNull();
    expect(matchPoints(laptop, at(724, 700, { turn: 300 }))).toBeNull();
  });
});

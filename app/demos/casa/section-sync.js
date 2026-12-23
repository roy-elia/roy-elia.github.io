// Which place on one copy of a store page shows the same part as a place on the other. The
// laptop's and the phone's copies hold the same sections at different heights, so an equal
// share of the length can be a whole section apart.

// The line across a screen, as a share of its height, that the two copies are matched on:
// where the visitor is reading, a little above the middle
export const READING_LINE = 0.4;

const SECTION = '[id^="shopify-section"]';

// A live page's sections, top to bottom. The header follows the scroll, so it marks no place.
export function readSections(win) {
  const doc = win.document;
  const page = doc.scrollingElement;
  const sections = [];
  for (const el of doc.querySelectorAll(SECTION)) {
    if (el.parentElement?.closest(SECTION)) continue;
    const box = el.getBoundingClientRect();
    if (!box.height || /sticky|fixed/.test(win.getComputedStyle(el).position)) continue;
    sections.push({ id: el.id, top: box.top + page.scrollTop });
  }
  return { sections, height: page.scrollHeight, viewport: page.clientHeight };
}

// Pairs of scroll positions that show the same section at the reading line, from the top of
// both pages to the end of both. Null when they share no section to match on.
export function matchPoints(from, to) {
  const endFrom = from.height - from.viewport;
  const endTo = to.height - to.viewport;
  if (!(endFrom > 0 && endTo > 0)) return null;
  const tops = new Map(to.sections.map(({ id, top }) => [id, top]));
  const points = [[0, 0]];
  for (const { id, top } of from.sections) {
    if (!tops.has(id)) continue;
    const a = top - READING_LINE * from.viewport;
    const b = tops.get(id) - READING_LINE * to.viewport;
    const [lastA, lastB] = points[points.length - 1];
    // Out of reach on either page, or in another order there
    if (a <= lastA || b <= lastB || a >= endFrom || b >= endTo) continue;
    points.push([a, b]);
  }
  if (points.length === 1) return null;
  points.push([endFrom, endTo]);
  return points;
}

// The matching position: the same way through the same section
export function matchTop(points, top) {
  const end = points[points.length - 1];
  if (top >= end[0]) return end[1];
  const next = points.findIndex(([a]) => a > top);
  if (next < 1) return 0;
  const [a0, b0] = points[next - 1];
  const [a1, b1] = points[next];
  return b0 + ((top - a0) / (a1 - a0)) * (b1 - b0);
}

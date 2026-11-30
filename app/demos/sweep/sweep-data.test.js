import { describe, expect, it } from 'vitest';
import {
  fitCircles,
  formatBytes,
  formatCount,
  home,
  nodeSize,
  packCircles,
  sumSize,
  toolItems,
  tools,
} from './sweep-data';

describe('sweep sample data', () => {
  it('formats sizes the way macOS does', () => {
    expect(formatBytes(401_000)).toBe('401 KB');
    expect(formatBytes(11_100_000)).toBe('11.1 MB');
    expect(formatBytes(3_000_000)).toBe('3 MB');
    expect(formatBytes(242_000_000_000)).toBe('242 GB');
    expect(formatCount(18_642)).toBe('18.6K');
    expect(formatCount(950)).toBe('950');
  });

  it('adds up to the totals the app shows', () => {
    const removable = tools.filter(t => t.action === 'trash').flatMap(toolItems);
    expect(formatBytes(sumSize(removable))).toBe('15.2 MB');
    expect(formatBytes(sumSize(toolItems(tools[0])))).toBe('11.1 MB');
    expect(formatBytes(nodeSize(home.children[0]))).toBe('18.5 MB');
    const ids = tools.flatMap(toolItems).map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('packs bubbles without overlaps and fits them in the box', () => {
    const areas = home.children.map(nodeSize);
    const gap = 50;
    const packed = packCircles(areas, gap);
    for (let i = 0; i < packed.length; i++) {
      for (let j = i + 1; j < packed.length; j++) {
        const [a, b] = [packed[i], packed[j]];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(
          a.r + b.r + gap - 1e-6
        );
      }
    }
    for (const c of fitCircles(packed, 420, 360, 6)) {
      expect(c.x - c.r).toBeGreaterThanOrEqual(5.99);
      expect(c.x + c.r).toBeLessThanOrEqual(414.01);
      expect(c.y - c.r).toBeGreaterThanOrEqual(5.99);
      expect(c.y + c.r).toBeLessThanOrEqual(354.01);
    }
  });
});

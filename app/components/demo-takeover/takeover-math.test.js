import { describe, expect, it } from 'vitest';
import {
  DIVE_MS,
  HANDOVER_START,
  clipInset,
  coverRect,
  handoverProgress,
  lerpRect,
  rectTransform,
  unionRect,
  visibleRect,
} from './takeover-math';

const full = { x: 0, y: 0, width: 1000, height: 800 };

describe('takeover math', () => {
  it('hands over in the last 150 ms of the 900 ms dive', () => {
    expect(DIVE_MS).toBe(900);
    expect(HANDOVER_START).toBeCloseTo(750 / 900);
    expect(handoverProgress(0.5)).toBe(0);
    expect(handoverProgress(HANDOVER_START)).toBe(0);
    expect(handoverProgress(1)).toBe(1);
    expect(handoverProgress((750 + 75) / 900)).toBeCloseTo(0.5);
  });

  it('lerps rects', () => {
    const a = { x: 100, y: 100, width: 200, height: 100 };
    expect(lerpRect(a, full, 0)).toEqual(a);
    expect(lerpRect(a, full, 1)).toEqual(full);
    expect(lerpRect(a, full, 0.5)).toEqual({ x: 50, y: 50, width: 600, height: 450 });
  });

  it('unions rects and skips missing ones', () => {
    const a = { x: 10, y: 20, width: 100, height: 50 };
    const b = { x: 200, y: 0, width: 10, height: 100 };
    expect(unionRect([a, b])).toEqual({ x: 10, y: 0, width: 200, height: 100 });
    expect(unionRect([a, null])).toEqual(a);
    expect(unionRect([null])).toBe(null);
  });

  it('clips to a rect inside the viewport, never negative', () => {
    expect(clipInset({ x: 100, y: 50, width: 500, height: 300 }, full)).toBe(
      'inset(50px 400px 450px 100px)'
    );
    expect(clipInset({ x: -50, y: -50, width: 2000, height: 2000 }, full)).toBe(
      'inset(0px 0px 0px 0px)'
    );
  });

  it('maps a full-window box onto a rect with a transform', () => {
    expect(rectTransform({ x: 100, y: 200, width: 500, height: 200 }, full)).toBe(
      'translate3d(100px, 200px, 0) scale(0.5, 0.25)'
    );
    expect(rectTransform(full, full)).toBe('none');
  });

  it('knows a rect that is off screen', () => {
    expect(visibleRect({ x: 10, y: 10, width: 100, height: 100 }, full)).toBe(true);
    expect(visibleRect({ x: 10, y: -500, width: 100, height: 100 }, full)).toBe(false);
    expect(visibleRect({ x: 10, y: 10, width: 0, height: 100 }, full)).toBe(false);
    expect(visibleRect(null, full)).toBe(false);
  });
});

describe('coverRect', () => {
  const viewport = { x: 0, y: 0, width: 1000, height: 500 };
  const parse = transform => {
    const m = transform.match(
      /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\) scale\(([-\d.]+)\)/
    );
    return m && { dx: +m[1], dy: +m[2], s: +m[3] };
  };
  const insets = clip => clip.match(/[-\d.]+/g).map(Number);

  it('uses one scale on both axes, covering the rect, and clips to it', () => {
    // A tall rect: 100 x 200 in a 2:1 window
    const rect = { x: 300, y: 100, width: 100, height: 200 };
    const { transform, clipPath } = coverRect(rect, viewport);
    const { dx, dy, s } = parse(transform);
    expect(s).toBeCloseTo(0.4); // max(100 / 1000, 200 / 500)
    // The clip, mapped through the transform, is exactly the rect
    const [top, right, bottom, left] = insets(clipPath);
    expect(dx + left * s).toBeCloseTo(rect.x, 1);
    expect(dy + top * s).toBeCloseTo(rect.y, 1);
    expect(dx + (viewport.width - right) * s).toBeCloseTo(rect.x + rect.width, 1);
    expect(dy + (viewport.height - bottom) * s).toBeCloseTo(rect.y + rect.height, 1);
  });

  it('is the identity at the viewport', () => {
    expect(coverRect(viewport, viewport)).toEqual({ transform: 'none', clipPath: '' });
  });
});

import { describe, expect, it } from 'vitest';
import {
  DIVE_MS,
  HANDOVER_START,
  clipInset,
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

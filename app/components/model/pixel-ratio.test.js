import { describe, expect, it } from 'vitest';
import { getPixelRatio } from './pixel-ratio';

describe('getPixelRatio', () => {
  it('keeps a retina laptop window at full density for the dive', () => {
    expect(getPixelRatio(1440, 900, 2)).toBe(2);
  });

  it('keeps a tablet at 2x', () => {
    expect(getPixelRatio(768, 1024, 2)).toBe(2);
  });

  it('lets a phone-sized canvas use 3x', () => {
    expect(getPixelRatio(390, 844, 3)).toBe(3);
  });

  it('caps a large canvas at 2x even on a 3x screen', () => {
    expect(getPixelRatio(1024, 1366, 3)).toBeLessThanOrEqual(2);
  });

  it('lowers the ratio only as far as the pixel budget needs', () => {
    const ratio = getPixelRatio(2560, 1440, 2);
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(2);
    expect(2560 * 1440 * ratio * ratio).toBeLessThanOrEqual(6_000_000 + 1);
  });

  it('never drops a 1x screen below its own density', () => {
    expect(getPixelRatio(3840, 2160, 1)).toBe(1);
  });

  it('supersamples a 1x screen at 2x when the budget allows', () => {
    expect(getPixelRatio(800, 600, 1)).toBe(2);
    expect(getPixelRatio(1440, 900, 1)).toBe(2);
  });
});

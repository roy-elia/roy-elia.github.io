import { describe, expect, it } from 'vitest';
import { DEVICE_INSET, NAV_GAP, fitToNav } from './nav-clearance';

describe('fitToNav', () => {
  it('leaves a device that already clears the nav alone', () => {
    expect(fitToNav({ box: { left: 105, width: 1129 }, navRight: 120, device: 'laptop' })).toBe(
      null
    );
  });

  it('narrows a laptop under the nav and keeps its right edge', () => {
    // 1280 x 800: the Chronolex laptop reached x = 44, under a nav ending at 104
    const box = { left: -95, width: 956 };
    const fit = fitToNav({ box, navRight: 104, device: 'laptop' });
    const left = box.left + fit.shift;
    expect(left + fit.width).toBeCloseTo(box.left + box.width);
    expect(left + DEVICE_INSET.laptop * fit.width).toBeCloseTo(104 + NAV_GAP);
    expect(fit.width).toBeLessThan(box.width);
  });

  it('pulls a laptop + phone back from the window edge', () => {
    const fit = fitToNav({ box: { left: -74, width: 956 }, navRight: 104, device: 'laptop-phone' });
    expect(-74 + fit.shift + DEVICE_INSET['laptop-phone'] * fit.width).toBeCloseTo(128);
  });

  it('without a side nav, still keeps the device off the window edge', () => {
    const fit = fitToNav({ box: { left: -160, width: 956 }, navRight: 0, device: 'laptop' });
    expect(-160 + fit.shift + DEVICE_INSET.laptop * fit.width).toBeCloseTo(NAV_GAP);
    expect(fitToNav({ box: { left: 0, width: 956 }, navRight: 0, device: 'laptop' })).toBe(null);
  });

  it('does nothing for a phone', () => {
    expect(fitToNav({ box: { left: -95, width: 956 }, navRight: 104, device: 'phone' })).toBe(null);
  });

  it('stops at half size', () => {
    const fit = fitToNav({ box: { left: -600, width: 800 }, navRight: 104, device: 'laptop' });
    expect(fit).toEqual({ width: 400, shift: 400 });
  });
});

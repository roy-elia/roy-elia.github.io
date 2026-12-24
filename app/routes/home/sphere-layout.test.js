import { describe, expect, it } from 'vitest';
import { sphereBottom, sphereLayout } from './sphere-layout';

const base = { fov: 54, z: 52, desktop: { x: 22, y: 16 } };
// The sphere's visible width in window widths, and how far its left edge sits from the
// window's left edge (as a share of the window width)
function framing(width, height) {
  const layout = sphereLayout({ width, height, ...base });
  const halfWidth = 52 * Math.tan((27 * Math.PI) / 180) * (width / (height * 1.3));
  const radius = 32 * layout.scale;
  return {
    ...layout,
    widthShare: (2 * radius) / (2 * halfWidth),
    leftEdge: (layout.x - radius + halfWidth) / (2 * halfWidth),
  };
}

describe('sphereLayout', () => {
  it('keeps the laptop framing as it was', () => {
    const { scale, x, y } = sphereLayout({ width: 1440, height: 900, ...base });
    expect(scale).toBe(1);
    expect(x).toBeCloseTo(22, 0);
    expect(y).toBe(16);
  });

  it('shrinks the sphere on a portrait phone so its edge is on screen', () => {
    for (const [w, h] of [
      [390, 844],
      [375, 667],
      [430, 932],
    ]) {
      const f = framing(w, h);
      expect(f.scale).toBeLessThan(0.45);
      expect(f.widthShare).toBeCloseTo(1.1, 1);
      // The left silhouette crosses the screen, as it does on a laptop
      expect(f.leftEdge).toBeGreaterThan(0.1);
      expect(f.leftEdge).toBeLessThan(0.5);
    }
  });

  it('never grows past full size or shrinks to a dot', () => {
    expect(sphereLayout({ width: 3840, height: 1000, ...base }).scale).toBe(1);
    expect(sphereLayout({ width: 200, height: 2000, ...base }).scale).toBe(0.3);
  });
});

describe('sphereBottom', () => {
  // [window, lowest drawn row in window heights, measured in Chrome]
  it.each([
    [[320, 568], 0.617],
    [[390, 844], 0.57],
    [[820, 1180], 0.678],
    [[1024, 768], 0.997],
    [[1440, 900], 1.04],
  ])('%j: below the drawn sphere, and not far below', ([width, height], drawn) => {
    const bottom = sphereBottom({ width, height, ...base });
    expect(bottom).toBeGreaterThan(drawn + 0.08);
    expect(bottom).toBeLessThan(drawn + 0.16);
  });
});

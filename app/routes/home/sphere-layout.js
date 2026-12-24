// Where the intro sphere sits and how big it is, for a window of this size.
//
// The sphere is 64 units across. A wide window sees about 65 units of width at the
// sphere's depth, so on a laptop the sphere is about one window wide, its centre two
// thirds of the way to the right edge and its left edge crossing the middle: you see the
// whole fiery silhouette. A portrait phone sees only ~19 units of width, so at full size
// the window sat inside the sphere and showed a zoomed-in, washed-out patch of its
// surface. Narrow windows scale the sphere down until it is a little wider than the
// window and keep the laptop's framing: same share of the width to the right of centre,
// same height on the page.

const RADIUS = 32;
// The canvas is this much taller than the window (displacement-sphere.jsx)
export const CANVAS_HEIGHT_FACTOR = 1.3;
// Sphere width as a share of the visible width, once it has to shrink to fit
const FIT_WIDTH = 1.1;
// Centre's distance right of the middle, as a share of the half-width (22 / 32.6 on a laptop)
const RIGHT_SHARE = 0.675;
const MIN_SCALE = 0.3;

export function sphereLayout({ width, height, fov, z, desktop }) {
  const aspect = width / Math.max(1, height * CANVAS_HEIGHT_FACTOR);
  const halfHeight = z * Math.tan((fov * Math.PI) / 360);
  const halfWidth = halfHeight * aspect;
  const scale = Math.min(1, Math.max(MIN_SCALE, (FIT_WIDTH * halfWidth) / RADIUS));
  return {
    scale,
    x: Math.min(desktop.x, RIGHT_SHARE * halfWidth),
    // A smaller sphere sits a little lower, so its top stays on screen under the nav bar
    y: desktop.y * (0.8 + 0.2 * scale),
  };
}

// How far down the page the sphere's picture reaches, in window heights. On a phone it ends
// about halfway down the window while its canvas runs on to 1.3: past this there is nothing
// to draw. The margin covers its flames, which move and grow a little.
const FLAME_MARGIN = 0.12;

export function sphereBottom({ width, height, fov, z, desktop }) {
  const { scale, y } = sphereLayout({ width, height, fov, z, desktop });
  const fullHeight = 2 * z * Math.tan((fov * Math.PI) / 360);
  const bottom = (0.5 + (RADIUS * scale - y) / fullHeight) * CANVAS_HEIGHT_FACTOR;
  return Math.min(CANVAS_HEIGHT_FACTOR, bottom + FLAME_MARGIN);
}

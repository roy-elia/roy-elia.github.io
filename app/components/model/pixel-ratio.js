// Device pixels: the screen's own density, up to 2 (3 on a phone-sized canvas, where
// even 3x is few pixels), then lowered only as far as keeps the canvas under a pixel
// budget. A flat 1.5 cap for the dive left the zoomed-in screen visibly soft on every
// retina display; the budget keeps a 4K window from drawing 33M pixels a frame.
const maxPixelRatio = 2;
const maxSmallPixelRatio = 3;
// CSS px below which a canvas counts as phone-sized (390 x 844 = 329k)
const smallCanvasArea = 500_000;
// 1440 x 900 at 2x is 5.2M: a MacBook dives at full density, a 4K window drops a bit
const maxCanvasPixels = 6_000_000;
// The least a 1x screen draws at, budget permitting
const minSupersample = 2;
export function getPixelRatio(
  width,
  height,
  dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
) {
  const area = Math.max(1, width * height);
  const cap = area <= smallCanvasArea ? maxSmallPixelRatio : maxPixelRatio;
  const budget = Math.sqrt(maxCanvasPixels / area);
  // A 1x screen draws at 2x where the budget allows: supersampling smooths the thin
  // bezels, island and keys that MSAA alone left stepped. Never below 1x for the
  // budget's sake: a 1x screen keeps at least its own density.
  return Math.min(Math.max(dpr, minSupersample), cap, Math.max(1, budget));
}

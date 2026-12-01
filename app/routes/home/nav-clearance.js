// A device left of its text bleeds past its column and, on a window under ~1600 px,
// ran under the fixed side nav (and off the window's left edge) as it turned on scroll.
// fitToNav keeps it clear: it narrows the scene box, holding its right edge where it is,
// until the device's leftmost point clears the nav.

// How far in from the scene box's left edge the device ever reaches, as a share of the
// box's width, over the whole scroll turn (measured at 1280-1920 px windows)
export const DEVICE_INSET = {
  laptop: 0.14,
  'laptop-phone': 0.02,
};

// Room between the nav and the device
export const NAV_GAP = 24;

// box: the scene box's { left, width } as laid out (no fit applied); navRight: the nav's
// right edge, 0 when there is no side nav (a short window hides it): then the device
// still keeps clear of the window's own left edge. Returns null when it already clears, else the
// narrower width and how far right its box moves (both px).
export function fitToNav({ box, navRight, device }) {
  const inset = DEVICE_INSET[device];
  if (inset == null || !box?.width) return null;
  const clear = (navRight || 0) + NAV_GAP;
  if (box.left + inset * box.width >= clear) return null;
  const right = box.left + box.width;
  const width = (right - clear) / (1 - inset);
  // Never below half size: a window that narrow gets the stacked tablet layout anyway.
  // The right edge stays put either way.
  const fitted = Math.max(width, box.width / 2);
  return { width: fitted, shift: box.width - fitted };
}

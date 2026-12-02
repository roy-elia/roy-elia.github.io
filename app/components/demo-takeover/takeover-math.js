// Timing and rect geometry for the demo takeover. Rects are {x, y, width, height} in CSS px.
// The zoom into a device: long enough to read as one move, short enough to feel like a
// page, not a cutscene (was 720)
export const DIVE_MS = 600;
export const HANDOVER_MS = 150;
export const EXPAND_MS = 360;
export const FADE_MS = 200;
// A close from a full-window demo: quick, so the page is back before it is missed
export const CLOSE_MS = 320;
export const DIVE_EASE = [0.7, 0, 0.2, 1];
// Share of the dive's time at which the demo starts to take over from the canvas
export const HANDOVER_START = (DIVE_MS - HANDOVER_MS) / DIVE_MS;

const clamp01 = value => Math.min(1, Math.max(0, value));
const round = value => Math.round(value * 100) / 100;

// 0 until the handover starts, then 0 → 1 over the dive's last 150 ms (p is linear time)
export function handoverProgress(p) {
  return clamp01((p - HANDOVER_START) / (1 - HANDOVER_START));
}

export function lerpRect(from, to, t) {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}

export function unionRect(rects) {
  const list = rects.filter(Boolean);
  if (!list.length) return null;
  const left = Math.min(...list.map(r => r.x));
  const top = Math.min(...list.map(r => r.y));
  const right = Math.max(...list.map(r => r.x + r.width));
  const bottom = Math.max(...list.map(r => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// clip-path that shows only `rect` of a box filling `viewport`
export function clipInset(rect, viewport) {
  const top = Math.max(0, rect.y - viewport.y);
  const left = Math.max(0, rect.x - viewport.x);
  const right = Math.max(0, viewport.x + viewport.width - (rect.x + rect.width));
  const bottom = Math.max(0, viewport.y + viewport.height - (rect.y + rect.height));
  return `inset(${round(top)}px ${round(right)}px ${round(bottom)}px ${round(left)}px)`;
}

// Transform (origin top left) that draws a box laid out at `box` inside `rect`
export function rectTransform(rect, box) {
  const sx = rect.width / box.width;
  const sy = rect.height / box.height;
  const dx = rect.x - box.x;
  const dy = rect.y - box.y;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4) {
    return 'none';
  }
  return `translate3d(${round(dx)}px, ${round(dy)}px, 0) scale(${round(sx * 1e4) / 1e4}, ${round(sy * 1e4) / 1e4})`;
}

// Transform (origin top left) and clip-path that draw a box laid out at `box` inside
// `rect` without distorting it: one scale on both axes, the larger of the two, so the
// box covers `rect`, centred on it, then clipped to it. The clip is in the box's own
// (untransformed) coordinates, as clip-path applies before the transform.
export function coverRect(rect, box) {
  const scale = Math.max(rect.width / box.width, rect.height / box.height);
  const dx = rect.x + rect.width / 2 - (box.x + (box.width * scale) / 2);
  const dy = rect.y + rect.height / 2 - (box.y + (box.height * scale) / 2);
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(scale - 1) < 1e-4) {
    return { transform: 'none', clipPath: '' };
  }
  const left = (rect.x - box.x - dx) / scale;
  const top = (rect.y - box.y - dy) / scale;
  const right = box.width - left - rect.width / scale;
  const bottom = box.height - top - rect.height / scale;
  const s = round(scale * 1e4) / 1e4;
  return {
    transform: `translate3d(${round(dx)}px, ${round(dy)}px, 0) scale(${s})`,
    clipPath: `inset(${[top, right, bottom, left].map(v => `${round(Math.max(0, v))}px`).join(' ')})`,
  };
}

// A rect with some area inside the viewport
export function visibleRect(rect, viewport) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  return (
    rect.x < viewport.x + viewport.width &&
    rect.x + rect.width > viewport.x &&
    rect.y < viewport.y + viewport.height &&
    rect.y + rect.height > viewport.y
  );
}

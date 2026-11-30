// Timing and rect geometry for the demo takeover. Rects are {x, y, width, height} in CSS px.
export const DIVE_MS = 900;
export const HANDOVER_MS = 150;
export const EXPAND_MS = 500;
export const FADE_MS = 200;
export const DIVE_EASE = [0.65, 0, 0.35, 1];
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

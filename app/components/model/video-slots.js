// Caps how many device-screen videos decode at once, page-wide.
const MAX_SLOTS = 2;
const held = new Set();
const listeners = new Set();

export function acquireSlot(id) {
  if (held.has(id)) return true;
  if (held.size >= MAX_SLOTS) return false;
  held.add(id);
  return true;
}

export function releaseSlot(id) {
  if (!held.delete(id)) return;
  listeners.forEach(cb => cb());
}

export function onSlotFreed(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

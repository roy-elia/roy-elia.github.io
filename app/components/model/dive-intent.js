// A press or keyboard focus on a device (or its "Try it live"): ready its scene's dive
// (model.jsx prepareDive). Not on hover: a readied scene draws at the window's size, and
// a pointer resting on a device while the visitor reads would keep it so. A mouse press
// lands ~100 ms before its click. A touch may be a scroll setting off (it cancels the
// pointer): only a press that stays put 60 ms readies it, so a scroll never stalls.
// Lives in the 3D module, loaded by the time a device shows, not in the home page's
// first-load code.
const timers = new WeakMap();

export function diveIntent(handle, event) {
  if (!handle) return;
  clearTimeout(timers.get(handle));
  const ends =
    event?.type === 'pointerleave' ||
    event?.type === 'pointercancel' ||
    event?.type === 'blur';
  if (ends) {
    handle.releaseDive?.();
    return;
  }
  timers.set(
    handle,
    setTimeout(() => handle.prepareDive?.(), event?.pointerType === 'touch' ? 60 : 0)
  );
}

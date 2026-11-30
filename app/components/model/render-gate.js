// While one scene is active (for example mid-dive), every other Model stops rendering.
let active = null;
const listeners = new Set();

export function setActiveScene(id) {
  const next = id ?? null;
  if (next === active) return;
  active = next;
  listeners.forEach(cb => cb());
}

export function canRender(id) {
  return active === null || active === id;
}

export function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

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

// Test probe only: per-scene draw counts on window.__renderCounts. Off in a production
// build unless a test sets window.__perfProbe before the page loads.
export function countRender(id) {
  if (typeof window === 'undefined') return;
  if (import.meta.env.MODE === 'production' && !window.__perfProbe) return;
  const counts = (window.__renderCounts ??= {});
  counts[id] = (counts[id] ?? 0) + 1;
}

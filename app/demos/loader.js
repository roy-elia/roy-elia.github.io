import { lazy } from 'react';

// Lazy demo components that survive a failed chunk (offline, or an old tab after a new
// deploy): each load retries once, and a component whose load failed is replaced, since
// React.lazy keeps a rejection forever. preloadDemo and the components share one import.
export function createDemos(loaders, fallback, ids = Object.keys(loaders)) {
  const pending = new Map();

  function load(id) {
    if (!pending.has(id)) {
      const promise = (loaders[id] ?? fallback)();
      // A failed chunk may be fetched again on the next attempt
      promise.catch(() => {
        if (pending.get(id) === promise) pending.delete(id);
      });
      pending.set(id, promise);
    }
    return pending.get(id);
  }

  const demos = {};
  const component = id => lazy(() => loadDemo(id));

  function loadDemo(id) {
    return load(id)
      .catch(() => load(id))
      .catch(error => {
        demos[id] = component(id);
        throw error;
      });
  }

  function preloadDemo(id) {
    return load(id).then(
      () => undefined,
      () => undefined
    );
  }

  for (const id of new Set([...ids, ...Object.keys(loaders)])) demos[id] = component(id);

  return { demos, loadDemo, preloadDemo };
}

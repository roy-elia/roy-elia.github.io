import { lazy } from 'react';
import { projects } from '~/content';

// One loader per demo. preloadDemo and the lazy components share the same import promise.
const loaders = {
  casa: () => import('./casa/casa-demo'),
  pipeline: () => import('./pipeline/pipeline-demo'),
  iris: () => import('./iris/iris-demo'),
  mais: () => import('./mais/mais-demo'),
  'roy-flow': () => import('./roy-flow/roy-flow-demo'),
  clipper: () => import('./clipper/clipper-demo'),
};

// Projects without a demo yet show the "coming soon" poster
const comingSoon = () => import('./coming-soon');

const pending = new Map();

function load(id) {
  if (!pending.has(id)) {
    const promise = (loaders[id] ?? comingSoon)();
    // A failed chunk (offline, new deploy) may be retried on the next attempt
    promise.catch(() => pending.delete(id));
    pending.set(id, promise);
  }
  return pending.get(id);
}

export function preloadDemo(id) {
  return load(id).then(
    () => undefined,
    () => undefined
  );
}

export const demos = Object.fromEntries(
  [...new Set([...projects.map(({ id }) => id), ...Object.keys(loaders)])].map(id => [
    id,
    lazy(() => load(id)),
  ])
);

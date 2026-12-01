import { projects } from '~/content';
import { createDemos } from './loader';
import { decodePoster } from './posters';

// One loader per demo
const loaders = {
  casa: () => import('./casa/casa-demo'),
  pipeline: () => import('./pipeline/pipeline-demo'),
  iris: () => import('./iris/iris-demo'),
  mais: () => import('./mais/mais-demo'),
  clipper: () => import('./clipper/clipper-demo'),
};

// Projects without a demo yet show the "coming soon" poster
const comingSoon = () => import('./coming-soon');

const created = createDemos(
  loaders,
  comingSoon,
  projects.map(({ id }) => id)
);

export const { demos } = created;
export { decodePoster, posterFor } from './posters';

// Hover or focus on a demo's trigger fetches its code and warms its poster at once
export function preloadDemo(id) {
  decodePoster(id);
  return created.preloadDemo(id);
}

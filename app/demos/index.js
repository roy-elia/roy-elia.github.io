import { projects } from '~/content';
import { createDemos } from './loader';

// One loader per demo
const loaders = {
  casa: () => import('./casa/casa-demo'),
  pipeline: () => import('./pipeline/pipeline-demo'),
  iris: () => import('./iris/iris-demo'),
  mais: () => import('./mais/mais-demo'),
  'roy-flow': () => import('./roy-flow/roy-flow-demo'),
  clipper: () => import('./clipper/clipper-demo'),
  sweep: () => import('./sweep/sweep-demo'),
};

// Projects without a demo yet show the "coming soon" poster
const comingSoon = () => import('./coming-soon');

export const { demos, preloadDemo } = createDemos(
  loaders,
  comingSoon,
  projects.map(({ id }) => id)
);

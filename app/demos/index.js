import { lazy } from 'react';
import { projects } from '~/content';

// Every demo starts as the "coming soon" poster; later tasks swap in real ones.
const ComingSoon = lazy(() => import('./coming-soon'));

export const demos = {
  ...Object.fromEntries(projects.map(({ id }) => [id, ComingSoon])),
  casa: lazy(() => import('./casa/casa-demo')),
  pipeline: lazy(() => import('./pipeline/pipeline-demo')),
  iris: lazy(() => import('./iris/iris-demo')),
  mais: lazy(() => import('./mais/mais-demo')),
  'roy-flow': lazy(() => import('./roy-flow/roy-flow-demo')),
  clipper: lazy(() => import('./clipper/clipper-demo')),
};

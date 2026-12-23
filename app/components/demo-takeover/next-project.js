import { projects } from '~/content';

/** The project after `id` in home-page order; the last leads back to the first */
export function nextProject(id) {
  const index = projects.findIndex(project => project.id === id);
  return projects[(index + 1) % projects.length];
}

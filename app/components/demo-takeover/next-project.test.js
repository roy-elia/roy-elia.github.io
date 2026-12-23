import { describe, expect, it } from 'vitest';
import { projects } from '~/content';
import { nextProject } from './next-project';

describe('nextProject', () => {
  it('goes through every project in home-page order, then back to the first', () => {
    const ids = projects.map(({ id }) => id);
    expect(ids.map(id => nextProject(id).id)).toEqual([...ids.slice(1), ids[0]]);
  });
});

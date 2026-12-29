import { test as base, expect } from '@playwright/test';

// A visitor who has seen the demos' films this visit: each demo opens on itself, as these tests of the demos expect.
// The films, and a first visit's hand-over from film to demo, have their own tests (demo-film.spec.js); the speed tests
// (perf.spec.js) open demos as a first visit does
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      try {
        for (const id of ['casa', 'pipeline', 'iris', 'mais', 'clipper']) sessionStorage.setItem(`film-seen:${id}`, '1');
      } catch {
        // A frame without storage of its own
      }
    });
    await use(context);
  },
});
export { expect };

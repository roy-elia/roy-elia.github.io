import { describe, expect, it, vi } from 'vitest';
import { recoverFromStaleChunk } from './demo-error-boundary';

const env = (stored = null, now = 100_000) => {
  const data = new Map(stored == null ? [] : [['demo-stale-chunk-retry', String(stored)]]);
  return {
    storage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
    location: { assign: vi.fn() },
    now,
  };
};

describe('recoverFromStaleChunk', () => {
  it("opens the demo's own page when its code is gone after a deploy", () => {
    const e = env();
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/clipper-demo-x.js');
    expect(recoverFromStaleChunk(error, 'clipper', e)).toBe(true);
    expect(e.location.assign).toHaveBeenCalledWith('/demo/clipper/');
  });

  it("recognises Safari's and the CSS preload's wording", () => {
    for (const message of ['Importing a module script failed.', 'Unable to preload CSS for /assets/x.css']) {
      const e = env();
      expect(recoverFromStaleChunk(new Error(message), 'iris', e)).toBe(true);
    }
  });

  it('tries once: a second failure within 30 s stays on the error', () => {
    const e = env(90_000, 100_000);
    expect(recoverFromStaleChunk(new Error('Importing a module script failed.'), 'mais', e)).toBe(false);
    expect(e.location.assign).not.toHaveBeenCalled();
  });

  it('leaves any other error to the Reload button', () => {
    const e = env();
    expect(recoverFromStaleChunk(new Error('x is not a function'), 'casa', e)).toBe(false);
    expect(recoverFromStaleChunk(new Error('Failed to fetch dynamically imported module'), undefined, e)).toBe(false);
    expect(e.location.assign).not.toHaveBeenCalled();
  });
});

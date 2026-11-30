import { describe, expect, it, vi } from 'vitest';
import { createDemos } from './loader';

const ok = { default: () => null };

describe('demo loader', () => {
  it('retries a failed chunk once before giving up', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('404')).mockResolvedValueOnce(ok);
    const { loadDemo } = createDemos({ casa: loader }, vi.fn());
    await expect(loadDemo('casa')).resolves.toBe(ok);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('a chunk that fails twice rejects, and the next attempt loads afresh', async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error('404'))
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValueOnce(ok);
    const { demos, loadDemo } = createDemos({ casa: loader }, vi.fn());
    const first = demos.casa;
    await expect(loadDemo('casa')).rejects.toThrow('404');
    // React.lazy keeps a rejection forever: the failed component is replaced
    expect(demos.casa).not.toBe(first);
    await expect(loadDemo('casa')).resolves.toBe(ok);
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it('preloading shares the import with the lazy component', async () => {
    const loader = vi.fn().mockResolvedValue(ok);
    const { loadDemo, preloadDemo } = createDemos({ casa: loader }, vi.fn());
    await preloadDemo('casa');
    await loadDemo('casa');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('a failed preload never throws', async () => {
    const loader = vi.fn().mockRejectedValue(new Error('offline'));
    const { preloadDemo } = createDemos({ casa: loader }, vi.fn());
    await expect(preloadDemo('casa')).resolves.toBeUndefined();
  });

  it('unknown ids use the fallback', async () => {
    const fallback = vi.fn().mockResolvedValue(ok);
    const { loadDemo } = createDemos({}, fallback);
    await expect(loadDemo('other')).resolves.toBe(ok);
  });
});

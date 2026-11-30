import { afterEach, describe, expect, it, vi } from 'vitest';
import { canRender, setActiveScene, subscribe } from './render-gate';

describe('render gate', () => {
  afterEach(() => setActiveScene(null));

  it('lets every scene render when no scene is active', () => {
    expect(canRender('a')).toBe(true);
    expect(canRender('b')).toBe(true);
  });

  it('lets only the active scene render when one is set', () => {
    setActiveScene('a');
    expect(canRender('a')).toBe(true);
    expect(canRender('b')).toBe(false);
  });

  it('notifies subscribers on change', () => {
    const cb = vi.fn();
    const off = subscribe(cb);
    setActiveScene('a');
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    setActiveScene(null);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

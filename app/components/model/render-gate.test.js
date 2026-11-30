import { afterEach, describe, expect, it, vi } from 'vitest';
import { canRender, countRender, setActiveScene, subscribe } from './render-gate';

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

  it('counts draws per scene on window.__renderCounts outside production', () => {
    vi.stubGlobal('window', {});
    countRender('a');
    countRender('a');
    countRender('b');
    expect(window.__renderCounts).toEqual({ a: 2, b: 1 });
    vi.unstubAllGlobals();
  });
});

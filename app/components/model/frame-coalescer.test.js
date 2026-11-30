import { describe, expect, it, vi } from 'vitest';
import { createFrameCoalescer } from './frame-coalescer';

function fakeFrames() {
  let next = 1;
  const queue = new Map();
  return {
    request: vi.fn(cb => {
      const id = next++;
      queue.set(id, cb);
      return id;
    }),
    cancel: vi.fn(id => queue.delete(id)),
    flush() {
      const callbacks = [...queue.values()];
      queue.clear();
      callbacks.forEach(cb => cb());
    },
  };
}

describe('frame coalescer', () => {
  it('renders once per frame however many devices ask', () => {
    const frames = fakeFrames();
    const render = vi.fn();
    const screen = createFrameCoalescer(render, frames);
    screen.request();
    screen.request();
    screen.request();
    expect(frames.request).toHaveBeenCalledTimes(1);
    frames.flush();
    expect(render).toHaveBeenCalledTimes(1);
    screen.request();
    frames.flush();
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('drops a pending render when cancelled', () => {
    const frames = fakeFrames();
    const render = vi.fn();
    const screen = createFrameCoalescer(render, frames);
    screen.request();
    screen.cancel();
    frames.flush();
    expect(render).not.toHaveBeenCalled();
    screen.request();
    frames.flush();
    expect(render).toHaveBeenCalledTimes(1);
  });
});

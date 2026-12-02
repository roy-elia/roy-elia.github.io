import { describe, expect, it, vi } from 'vitest';
import { createFrameWatchdog } from './render-tier';

function run(watchdog, frames, ms, start = 0) {
  let now = start;
  for (let i = 0; i < frames; i++) {
    now += ms;
    watchdog.tick(now);
  }
  return now;
}

describe('createFrameWatchdog', () => {
  it('leaves a 60 fps scene live', () => {
    const onSlow = vi.fn();
    run(createFrameWatchdog(onSlow), 200, 16.7);
    expect(onSlow).not.toHaveBeenCalled();
  });

  it('flags a scene stuck around 10 fps', () => {
    const onSlow = vi.fn();
    run(createFrameWatchdog(onSlow), 200, 100);
    expect(onSlow).toHaveBeenCalledTimes(1);
  });

  it('ignores slow warm-up frames (shader compile)', () => {
    const onSlow = vi.fn();
    const watchdog = createFrameWatchdog(onSlow);
    const now = run(watchdog, 15, 200);
    run(watchdog, 200, 16.7, now);
    expect(onSlow).not.toHaveBeenCalled();
  });

  it('does not count a pause as a slow frame', () => {
    const onSlow = vi.fn();
    const watchdog = createFrameWatchdog(onSlow);
    let now = 0;
    for (let i = 0; i < 200; i++) {
      // a hidden tab or open demo between every few frames
      now += i % 5 === 0 ? 5000 : 16.7;
      watchdog.tick(now);
    }
    expect(onSlow).not.toHaveBeenCalled();
  });

  it('tolerates a few dropped frames on a fast machine', () => {
    const onSlow = vi.fn();
    const watchdog = createFrameWatchdog(onSlow);
    let now = 0;
    for (let i = 0; i < 200; i++) {
      now += i % 4 === 0 ? 80 : 16.7;
      watchdog.tick(now);
    }
    expect(onSlow).not.toHaveBeenCalled();
  });
});

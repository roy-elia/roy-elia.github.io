import { describe, expect, it } from 'vitest';
import { createFrameMonitor } from './frame-monitor';

function run(monitor, times) {
  return times.map(time => monitor.tick(time));
}

describe('createFrameMonitor', () => {
  it('reports ok for steady 16 ms frames', () => {
    const monitor = createFrameMonitor();
    const times = Array.from({ length: 20 }, (_, i) => 1000 + i * 16);
    expect(run(monitor, times).every(result => result === 'ok')).toBe(true);
    expect(monitor.done()).toBe(true);
  });

  it('drops after two 60 ms gaps inside the first 200 ms', () => {
    const monitor = createFrameMonitor();
    expect(run(monitor, [0, 16, 76])).toEqual(['ok', 'ok', 'ok']);
    expect(monitor.tick(136)).toBe('drop');
    // A drop is final for this transition
    expect(monitor.tick(152)).toBe('drop');
  });

  it('ignores a slow frame that lands after the window', () => {
    const monitor = createFrameMonitor();
    const steady = Array.from({ length: 12 }, (_, i) => i * 16); // 0 … 176
    run(monitor, steady);
    expect(monitor.done()).toBe(false);
    expect(monitor.tick(190)).toBe('ok');
    expect(monitor.tick(250)).toBe('ok');
    expect(monitor.done()).toBe(true);
  });

  it('honours custom thresholds', () => {
    const monitor = createFrameMonitor({ windowMs: 100, slowMs: 30, maxSlow: 1 });
    expect(monitor.tick(0)).toBe('ok');
    expect(monitor.tick(40)).toBe('drop');
  });
});

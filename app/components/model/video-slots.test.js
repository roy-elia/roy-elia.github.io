import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireSlot, onSlotFreed, releaseSlot } from './video-slots';

describe('video slots', () => {
  afterEach(() => ['a', 'b', 'c'].forEach(releaseSlot));

  it('refuses a third slot', () => {
    expect(acquireSlot('a')).toBe(true);
    expect(acquireSlot('b')).toBe(true);
    expect(acquireSlot('c')).toBe(false);
  });

  it('lets the next acquire succeed after a release', () => {
    acquireSlot('a');
    acquireSlot('b');
    releaseSlot('a');
    expect(acquireSlot('c')).toBe(true);
  });

  it('acquiring a held slot again does not use a second one', () => {
    acquireSlot('a');
    expect(acquireSlot('a')).toBe(true);
    expect(acquireSlot('b')).toBe(true);
  });

  it('onSlotFreed fires on release and can unsubscribe', () => {
    const cb = vi.fn();
    const off = onSlotFreed(cb);
    acquireSlot('a');
    releaseSlot('a');
    expect(cb).toHaveBeenCalledTimes(1);
    releaseSlot('a'); // not held: no event
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    acquireSlot('a');
    releaseSlot('a');
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

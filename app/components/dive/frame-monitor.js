// Times the first frames of a dive. Too many slow frames early on means this
// device cannot keep up, so the caller hands the rest of the move to the 2D expand.
// A drop is final; a slow frame that lands after the window does not count.
export function createFrameMonitor({ windowMs = 200, slowMs = 50, maxSlow = 2 } = {}) {
  let start = null;
  let last = null;
  let slow = 0;
  let dropped = false;

  return {
    tick(now) {
      if (dropped) return 'drop';
      if (start === null) start = now;
      else {
        if (now - start <= windowMs && now - last > slowMs) slow += 1;
        if (slow >= maxSlow) dropped = true;
      }
      last = now;
      return dropped ? 'drop' : 'ok';
    },
    done() {
      return dropped || (last !== null && last - start >= windowMs);
    },
  };
}

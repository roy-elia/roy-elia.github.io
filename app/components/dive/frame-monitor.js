// Times the first frames of a dive. Too many slow frames early on means this
// device cannot keep up, so the caller hands the rest of the move to the 2D expand.
// A drop is final. A slow gap counts when it starts inside the window, even if it
// ends after it, and a long stall counts once for every `slowMs` it lasted
// (a 250 ms stall is five slow frames, not one).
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
        const gap = now - last;
        if (last - start < windowMs && gap > slowMs) slow += Math.max(1, Math.floor(gap / slowMs));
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

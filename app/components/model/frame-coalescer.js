// Collapses any number of render requests into at most one render per animation frame.
// Each video in a scene asks for a redraw on its own new frames; the scene draws once.
export function createFrameCoalescer(
  render,
  {
    request = cb => requestAnimationFrame(cb),
    cancel = id => cancelAnimationFrame(id),
  } = {}
) {
  let handle = null;

  const flush = () => {
    handle = null;
    render();
  };

  return {
    request() {
      if (handle === null) handle = request(flush);
    },
    cancel() {
      if (handle === null) return;
      cancel(handle);
      handle = null;
    },
  };
}

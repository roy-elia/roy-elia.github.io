// Which transition opens a demo. The 3D dive needs motion, room and WebGL;
// otherwise the demo grows out of the device in 2D, or simply fades in.
export const DIVE_MIN_VIEWPORT = 768;

export function chooseTransition({ reducedMotion, viewportWidth, webgl }) {
  if (reducedMotion) return 'fade';
  if (viewportWidth < DIVE_MIN_VIEWPORT || !webgl) return 'expand';
  return 'dive';
}

import { useEffect, useLayoutEffect, useState } from 'react';

// The width a window-filling demo's screen is laid out for (fills.module.css), or 0 for the framed
// layout: the pictures the dive lands on are taken at the same width, so the two line up
export const screenPoints = element =>
  parseFloat(getComputedStyle(element).getPropertyValue('--screen-pt')) || 0;

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Whether the demo fills the window: known before its first paint, and kept through resizes
export function useFillsWindow(ref) {
  const [fills, setFills] = useState(false);
  useClientLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setFills(screenPoints(element) > 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return fills;
}

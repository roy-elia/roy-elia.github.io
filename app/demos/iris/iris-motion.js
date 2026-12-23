// Movement in the Iris desktop that needs measuring: files making room, and Quick Look growing out of a file
import { useEffect, useLayoutEffect, useRef } from 'react';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
const SLIDE_MS = 260;
// By when a new file has arrived too (.file[data-fresh]: 220 ms, 120 ms after the others set off)
const SETTLED_MS = 360;
const LOOK_IN_MS = 240;
const LOOK_OUT_MS = 180;

/**
 * Slides the [data-file] elements in `ref` from where they were to where the new `order` puts them. A change in
 * `resized` (the screen's size) only takes note of the new places. `onMove` says when files start and stop moving.
 */
export function useSlide(ref, order, { reduced, resized, onMove }) {
  const places = useRef({ at: new Map(), resized: null });
  const running = useRef(new Map());
  const timer = useRef(null);
  const report = useRef(onMove);
  report.current = onMove;

  useClientLayoutEffect(() => {
    const before = places.current;
    const at = new Map();
    const slides = [];
    ref.current?.querySelectorAll('[data-file]').forEach(el => {
      const id = el.dataset.file;
      const now = { x: el.offsetLeft, y: el.offsetTop };
      at.set(id, now);
      const was = before.at.get(id);
      if (!was || before.resized !== resized || reduced) return;
      // Still on its way from the last change: set off from where it is now
      const under = running.current.has(id) ? new DOMMatrix(getComputedStyle(el).transform) : { e: 0, f: 0 };
      const dx = was.x + under.e - now.x;
      const dy = was.y + under.f - now.y;
      if (dx || dy) slides.push({ id, el, dx, dy });
    });
    places.current = { at, resized };
    if (before.resized !== resized) running.current.forEach(slide => slide.cancel());
    if (!slides.length) return;
    slides.forEach(({ id, el, dx, dy }) => {
      running.current.get(id)?.cancel();
      const slide = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: SLIDE_MS,
        easing: EASE,
      });
      running.current.set(id, slide);
      const clear = () => running.current.get(id) === slide && running.current.delete(id);
      slide.onfinish = clear;
      slide.oncancel = clear;
    });
    report.current?.(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => report.current?.(false), SETTLED_MS);
    // `order` holds everything that moves a file
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  useEffect(() => () => clearTimeout(timer.current), []);
}

// The window's transform when it sits exactly on the icon, at the icon's size
function onIcon(el, icon) {
  const a = el.getBoundingClientRect();
  const b = icon.getBoundingClientRect();
  // The screen may be drawn scaled (the demo sheet's opening move)
  const k = a.width / el.offsetWidth || 1;
  const dx = (b.left + b.width / 2 - a.left - a.width / 2) / k;
  const dy = (b.top + b.height / 2 - a.top - a.height / 2) / k;
  return `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(${b.width / a.width})`;
}
const AT_REST = 'translate(-50%, -50%)';

// A picture or clip has no height until the browser has read it, and the window is only as tall as that: wait for it,
// but not for long
const READ_MS = 250;
const read = el => {
  const media = el.querySelector('img, video');
  if (!media || media.complete || media.readyState > 0) return null;
  const known = new Promise(resolve => {
    ['load', 'loadedmetadata', 'error'].forEach(type => media.addEventListener(type, resolve, { once: true }));
  });
  return Promise.race([known, new Promise(resolve => setTimeout(resolve, READ_MS))]);
};

// Returns the cleanup: closed before the picture was read, it never opens
export function zoomFrom(el, icon) {
  if (!icon) return undefined;
  let stopped = false;
  const open = () => {
    if (stopped) return;
    el.style.opacity = '';
    el.animate(
      [
        { transform: onIcon(el, icon), opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: AT_REST, opacity: 1 },
      ],
      { duration: LOOK_IN_MS, easing: EASE }
    );
  };
  const wait = read(el);
  if (wait) {
    el.style.opacity = '0';
    wait.then(open);
  } else open();
  return () => {
    stopped = true;
  };
}

// Back into the icon, from wherever the opening had got to; `done` once it is there. Returns the cleanup
export function zoomTo(el, icon, done) {
  const { transform, opacity } = getComputedStyle(el);
  el.getAnimations().forEach(animation => animation.cancel());
  el.style.opacity = '';
  if (!icon) {
    done();
    return undefined;
  }
  const back = el.animate(
    [
      { transform, opacity },
      { opacity, offset: 0.6 },
      { transform: onIcon(el, icon), opacity: 0 },
    ],
    { duration: LOOK_OUT_MS, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
  );
  back.onfinish = done;
  return () => back.cancel();
}

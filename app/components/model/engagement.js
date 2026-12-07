import { useEffect, useState } from 'react';

// The visitor has engaged with the page: scrolled (or landed scrolled, from a hash link or
// a restored position), pressed a key, or touched or clicked. Until then the home page
// holds back the device screens' heavy media (sharp stills, screen recordings): a visitor
// reading the intro should not download several MB of demo footage they may never see.
const EVENTS = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'];

let engaged = false;
let pending;

export function hasEngaged() {
  if (engaged) return true;
  if (typeof window !== 'undefined' && window.scrollY > 0) engaged = true;
  return engaged;
}

/** Resolves on the visitor's first engagement (at once if they already have). */
export function whenEngaged() {
  if (typeof window === 'undefined') return new Promise(() => {});
  if (hasEngaged()) return Promise.resolve();
  pending ??= new Promise(resolve => {
    const options = { capture: true, passive: true };
    const done = () => {
      engaged = true;
      EVENTS.forEach(type => window.removeEventListener(type, done, options));
      resolve();
    };
    EVENTS.forEach(type => window.addEventListener(type, done, options));
  });
  return pending;
}

/** True once the visitor has engaged with the page. */
export function useEngaged() {
  const [value, setValue] = useState(hasEngaged);
  useEffect(() => {
    if (value) return;
    let live = true;
    whenEngaged().then(() => live && setValue(true));
    return () => {
      live = false;
    };
  }, [value]);
  return value;
}

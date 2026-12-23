import { projects } from '~/content';
import { mediaUrl } from '~/media-url';

// Each device's screenshot (scripts/capture-textures.mjs): the poster a demo shows while it
// opens, so the move draws an image and the demo itself mounts once it has finished.
// The poster fills the window, up to 2880 device px wide on a 2x laptop: the 1280 px still
// alone drew it soft before the sharp demo swapped in. srcset adds the 2560 px capture
// (demo-{id}-large.jpg) where one exists, so a 2x or 3x screen gets it.
const posters = import.meta.glob('../assets/demo-*.jpg', { eager: true, import: 'default' });

export const POSTER_SIZES = '100vw';

// A demo whose device screen on the home page differs from the demo itself (Clipper: the
// home laptop shows the real app, the demo is a guided recreation around a laptop) has a
// poster of its own, demo-{id}-poster.jpg (+ -poster-large.jpg): the move would otherwise
// show the home screen's still and then cut to a demo that looks nothing like it.
export function posterFor({ id, device }) {
  const twoScreens = device === 'laptop-phone';
  const own = !twoScreens && posters[`../assets/demo-${id}-poster.jpg`];
  const src = own || posters[`../assets/demo-${id}${twoScreens ? '-laptop' : ''}.jpg`];
  if (!src) return null;
  const large = twoScreens
    ? null
    : posters[`../assets/demo-${id}${own ? '-poster' : ''}-large.jpg`];
  return { src, srcSet: large ? `${src} 1280w, ${large} 2560w` : undefined, sizes: POSTER_SIZES };
}

// The device's home texture (demo-{id}.jpg), what the 3D laptop shows: a dive's camera flies
// into it, so the demo's screen takes over from the very same picture
export function homeStillFor({ id }) {
  return posters[`../assets/demo-${id}.jpg`] ?? null;
}

// Chronolex's demo-mais.jpg is its whole demo window: its screen shows the live site, whose
// first view is this still (mais-viewer.jsx LIVE_STILL)
const SCREEN_STILLS = { mais: mediaUrl('/media/mais-live.jpg') };

// What a laptop demo's screen shows while it moves: the demo's own first screen
// (demo-{id}-screen.jpg, captured from the live demo), so the live demo takes over from the
// same picture at full size; the device's home texture only where there is none.
// A phone lays the demo out for its own width: there, its own capture (-screen-narrow.jpg)
export function screenStillFor({ id }) {
  if (SCREEN_STILLS[id]) return SCREEN_STILLS[id];
  const narrow =
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;
  return (
    (narrow && posters[`../assets/demo-${id}-screen-narrow.jpg`]) ||
    posters[`../assets/demo-${id}-screen.jpg`] ||
    posters[`../assets/demo-${id}.jpg`] ||
    null
  );
}

const decoded = new Map();

// Downloads and decodes the candidate the poster's <img> will pick (sizes before srcset,
// then src), once per demo: on hover or focus of its trigger, and again (a no-op) as it
// opens, so the poster is ready, sharp and decoded before the move shows it
export function decodePoster(id) {
  if (typeof window === 'undefined') return Promise.resolve();
  if (decoded.has(id)) return decoded.get(id);
  const project = projects.find(item => item.id === id);
  const poster = project ? posterFor(project) : null;
  if (!poster) return Promise.resolve();
  const image = new Image();
  image.decoding = 'async';
  image.sizes = poster.sizes;
  if (poster.srcSet) image.srcset = poster.srcSet;
  image.src = poster.src;
  const promise = image.decode().catch(() => decoded.delete(id));
  decoded.set(id, promise);
  return promise;
}

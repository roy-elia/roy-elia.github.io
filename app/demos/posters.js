import { projects } from '~/content';

// Each device's screenshot (scripts/capture-textures.mjs): the poster a demo shows while it
// opens, so the move draws an image and the demo itself mounts once it has finished.
// The poster fills the window, up to 2880 device px wide on a 2x laptop: the 1280 px still
// alone drew it soft before the sharp demo swapped in. srcset adds the 2560 px capture
// (demo-{id}-large.jpg) where one exists, so a 2x or 3x screen gets it.
const posters = import.meta.glob('../assets/demo-*.jpg', { eager: true, import: 'default' });

export const POSTER_SIZES = '100vw';

export function posterFor({ id, device }) {
  const twoScreens = device === 'laptop-phone';
  const src = posters[`../assets/demo-${id}${twoScreens ? '-laptop' : ''}.jpg`];
  if (!src) return null;
  const large = twoScreens ? null : posters[`../assets/demo-${id}-large.jpg`];
  return { src, srcSet: large ? `${src} 1280w, ${large} 2560w` : undefined, sizes: POSTER_SIZES };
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

// Manifest of encoded screen recordings and captures under public/media/.
// Written by scripts/capture-*.mjs and scripts/encode-media.mjs; checked by scripts/check-media.mjs.
import tiles from './media-casa-tiles.json';
import realIds from './media-real.json';
import { casaHandles, smallLoopPath } from './media-pages.js';

const clip = key => ({
  webm: `/media/${key}.webm`,
  mp4: `/media/${key}.mp4`,
  poster: `/media/${key}.jpg`,
});

// A phone draws the 3D laptop's screen ~680 device px wide: a 1920 px loop reached it
// through the GPU's box-filtered mipmaps, and its thin text went soft. Each laptop loop has
// a copy pre-scaled with Lanczos to about that size (scripts/encode-media.mjs, step 4),
// which a phone-sized viewport plays instead (components/model/screen-video.js, screenClip).
// Its size and list: app/media-pages.js
const small = path => ({ webm: `${smallLoopPath(path)}.webm`, mp4: `${smallLoopPath(path)}.mp4` });
const laptopClip = key => ({ ...clip(key), small: small(`/media/${key}`) });

// Casa's home devices scroll down each product page in turn and start over after the
// last (scripts/encode-media.mjs, step 2): the first page is casa-laptop / casa-phone
// (the laptop's pages each with their phone-sized copy)
// Every page of both playlists has its phone-sized copy (app/media-pages.js)
const casaHome = device => {
  const first = { ...clip(`casa-${device}`), small: small(`/media/casa-${device}`) };
  const rest = casaHandles.slice(1).map(([handle]) => {
    const path = `/media/casa-home/${handle}-${device}`;
    return { webm: `${path}.webm`, mp4: `${path}.mp4`, small: small(path) };
  });
  return { ...first, playlist: [first, ...rest] };
};

export const loops = {
  'casa-laptop': casaHome('laptop'),
  'casa-phone': casaHome('phone'),
  // The laptop scrolls the channel page and plays its most viewed Short
  // (scripts/capture-pipeline-laptop.mjs); the phone plays the real Telegram review recording
  'pipeline-laptop': laptopClip('pipeline-laptop'),
  'pipeline-phone': {
    webm: '/media/pipeline-telegram-real.webm',
    mp4: '/media/pipeline-telegram-real.mp4',
    poster: '/media/pipeline-telegram-real.jpg',
  },
  mais: laptopClip('mais'),
  // Real Mac recordings: their own menu bar (with the app's icon) replaces the model's
  iris: { ...laptopClip('iris'), ownMenuBar: true },
  clipper: { ...laptopClip('clipper'), ownMenuBar: true },
};

// Roy's own Mac recordings. An entry exists only once its clip is encoded.
export const real = Object.fromEntries(
  realIds.map(id => [id, { webm: `/media/${id}-real.webm`, mp4: `/media/${id}-real.mp4` }])
);


const side = (handle, kind) => ({
  webm: `/media/casa/${handle}-${kind}.webm`,
  mp4: `/media/casa/${handle}-${kind}.mp4`,
  // The whole page at 2x in screen-high bands, each in 1x and 2x widths (scripts/casa-tiles.mjs).
  // The site never loads them: scripts/encode-media.mjs pans across them to make the Watch
  // and home recordings, and scripts/check-media.mjs checks them. Each band: its height in
  // CSS px and its files by pixel width.
  tiles: (tiles[handle]?.[kind] ?? []).map((height, index) => ({
    height,
    srcs: (kind === 'desktop' ? [720, 1440, 2880] : [390, 780]).map(width => ({
      width,
      src: `/media/casa/tiles/${handle}-${kind}-${index}-${width}.webp`,
    })),
  })),
  // The live page's first screen at 1.5x (desktop) or 2x (phone), shown while it loads
  // (scripts/capture-casa-folds.mjs)
  fold: `/media/casa/${handle}-${kind}-fold.webp`,
});

export const casaPages = casaHandles.map(([handle, name]) => ({
  handle,
  name,
  url: `https://casadilumo.com/products/${handle}`,
  note: null,
  desktop: side(handle, 'desktop'),
  mobile: side(handle, 'mobile'),
}));

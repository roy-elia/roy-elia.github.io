// Manifest of encoded screen recordings and captures under public/media/.
// Written by scripts/capture-*.mjs and scripts/encode-media.mjs; checked by scripts/check-media.mjs.
import heights from './media-casa-heights.json';
import realIds from './media-real.json';
import { casaHandles } from './media-pages.js';

const clip = key => ({
  webm: `/media/${key}.webm`,
  mp4: `/media/${key}.mp4`,
  poster: `/media/${key}.jpg`,
});

export const loops = {
  'casa-laptop': clip('casa-laptop'),
  'casa-phone': clip('casa-phone'),
  pipeline: clip('pipeline'),
  mais: clip('mais'),
  iris: clip('iris'),
  'roy-flow': clip('roy-flow'),
  clipper: clip('clipper'),
};

// Roy's own Mac recordings. An entry exists only once its clip is encoded.
export const real = Object.fromEntries(
  realIds.map(id => [id, { webm: `/media/${id}-real.webm`, mp4: `/media/${id}-real.mp4` }])
);


const side = (handle, kind) => ({
  webm: `/media/casa/${handle}-${kind}.webm`,
  mp4: `/media/casa/${handle}-${kind}.mp4`,
  capture: `/media/casa/${handle}-${kind}-capture.jpg`,
  captureHeight: heights[handle]?.[kind] ?? 0,
});

export const casaPages = casaHandles.map(([handle, name]) => ({
  handle,
  name,
  url: `https://casadilumo.com/products/${handle}`,
  note: null,
  desktop: side(handle, 'desktop'),
  mobile: side(handle, 'mobile'),
}));

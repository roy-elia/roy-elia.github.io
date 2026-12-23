// The demo-player clips: screen recordings of the real apps on a clean Mac desktop, driven live with
// sample files and text (Iris's take cropped to the top-left of the screen), encoded 1920 px wide (Clipper 2880).
// Each is played as short parts back to back (scripts/encode-footage.mjs writes them and footage-parts.json),
// so every file stays under 3 MB and only the part on screen downloads.
// width and height are video pixels: the footage plays at half that in CSS px.
import { mediaUrl } from '~/media-url';
import parts from './footage-parts.json';

const clip = (id, width, height) => {
  const list = parts[id].map(part => ({ ...part, webm: mediaUrl(part.webm), mp4: mediaUrl(part.mp4) }));
  const last = list[list.length - 1];
  return {
    parts: list,
    webm: list[0].webm,
    mp4: list[0].mp4,
    poster: mediaUrl(`/media/${id}-footage.jpg`),
    width,
    height,
    duration: Math.round((last.start + last.duration) * 10) / 10,
  };
};

export const irisClip = clip('iris', 1920, 1200);
// Clipper at the recording's own 2880 px: its menus and card text are small, and 1920 px smeared them
export const clipperClip = clip('clipper', 2880, 1800);

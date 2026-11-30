// The demo-player clips: full walkthroughs captured window-only from each app's own views by its
// `--demo-record` mode (sample data only), at 2x and encoded 1920 px wide.
// Each is played as short parts back to back (scripts/encode-footage.mjs writes them and footage-parts.json),
// so every file stays under 1.5 MB and only the part on screen downloads.
// width and height are video pixels: the footage plays at half that in CSS px.
import parts from './footage-parts.json';

const clip = (id, width, height) => {
  const list = parts[id];
  const last = list[list.length - 1];
  return {
    parts: list,
    webm: list[0].webm,
    mp4: list[0].mp4,
    poster: `/media/${id}-footage.jpg`,
    width,
    height,
    duration: Math.round((last.start + last.duration) * 10) / 10,
  };
};

export const irisClip = clip('iris', 1920, 1200);
export const clipperClip = clip('clipper', 1920, 1200);

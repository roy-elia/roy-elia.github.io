import { mediaUrl } from '~/media-url';

// Each demo's film (scripts/films), with a copy for phones. It speaks in words on the screen: `words` is the same, for
// a screen reader; `accent` colours the player
const film = (id, accent, words) => ({
  accent,
  mp4: mediaUrl(`/media/films/${id}.mp4`),
  webm: mediaUrl(`/media/films/${id}.webm`),
  small: {
    mp4: mediaUrl(`/media/films/${id}-small.mp4`),
    webm: mediaUrl(`/media/films/${id}-small.webm`),
  },
  words,
});

export const films = {
  iris: film(
    'iris',
    '#7559e3',
    'Wrong format? Hold Shift while you drag a file, and drop it on a format: photos, videos, audio or documents. Too big? Hold Command: a 70.6 MB video becomes 4.2 MB. Too personal? Take the location out of a photo. Too many? Hold Control and make one zip. Iris is best for fixing files before you send them, right on your Mac.'
  ),
  casa: film('casa', '#e0592a', ''),
  pipeline: film('pipeline', '#e2451b', ''),
  mais: film('mais', '#d90d14', ''),
  clipper: film('clipper', '#3d7bff', ''),
};

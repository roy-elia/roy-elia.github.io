// The demo-player clips: frames captured from each app's own window (a scratch demo-reel mode that
// drives the real views with sample data), encoded at full 2x size.
// width and height are video pixels: the footage was captured at 2x, so it plays at half that in CSS px.
const clip = (id, width, height, duration) => ({
  webm: `/media/${id}-footage.webm`,
  mp4: `/media/${id}-footage.mp4`,
  poster: `/media/${id}-footage.jpg`,
  width,
  height,
  duration,
});

export const irisClip = clip('iris', 1920, 1200, 10.2);
export const clipperClip = clip('clipper', 2432, 1520, 10.4);

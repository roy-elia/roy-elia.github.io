import { LinearMipmapLinearFilter, SRGBColorSpace, VideoTexture } from 'three';

// The loops are 10 s screen recordings of a whole flow, captured at the app's real speed:
// at 1x a viewer scrolling past saw them race. Played slower, each one still runs to its end.
export const SCREEN_PLAYBACK_RATE = 0.7;

// A muted looping <video> and the texture that maps it onto a device screen.
// Nothing downloads until preload is raised or play() is called.
export function createScreenVideo({ webm, mp4, poster, playbackRate = SCREEN_PLAYBACK_RATE }) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = true;
  video.preload = 'none';
  // load() resets playbackRate to the default rate: set both
  video.defaultPlaybackRate = playbackRate;
  video.playbackRate = playbackRate;
  // Attributes too: iOS Safari reads them when deciding on inline autoplay
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  if (poster) video.poster = poster;

  let failed = false;
  let lastSource;

  // H.264 first: Safari and iPhone take the first playable source and decode it in hardware
  for (const [src, type] of [
    [mp4, 'video/mp4'],
    [webm, 'video/webm'],
  ]) {
    if (!src) continue;
    const source = document.createElement('source');
    source.src = src;
    source.type = type;
    video.appendChild(source);
    lastSource = source;
  }

  // When every <source> fails the element waits for another one forever and a
  // pending play() never settles. Treat the last source's error as final:
  // pause() rejects the pending play, so play() resolves false.
  const onSourcesFailed = () => {
    failed = true;
    video.pause();
  };
  lastSource?.addEventListener('error', onSourcesFailed);

  const texture = new VideoTexture(video);
  texture.colorSpace = SRGBColorSpace;
  // Match the still textures: the device GLTF UVs expect unflipped images
  texture.flipY = false;
  // The screen is drawn smaller than the clip on most displays (a 1920 px loop on a
  // ~820 px screen at 1x). Without mipmaps a linear filter skips texels and the text
  // aliases into a pixelated smear; with them every frame is sampled at its drawn size.
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;

  const play = async () => {
    if (failed) return false;
    if (video.playbackRate !== playbackRate) video.playbackRate = playbackRate;
    try {
      await video.play();
      return true;
    } catch {
      return false;
    }
  };

  const pause = () => video.pause();

  const dispose = () => {
    lastSource?.removeEventListener('error', onSourcesFailed);
    video.pause();
    // Drop the sources and reload so the browser frees the decoder and buffers
    [...video.children].forEach(child => child.remove());
    video.removeAttribute('src');
    video.load();
    video.remove();
    texture.dispose();
  };

  return { video, texture, play, pause, dispose };
}

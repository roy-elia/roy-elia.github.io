import { SRGBColorSpace, VideoTexture } from 'three';

// A muted looping <video> and the texture that maps it onto a device screen.
// Nothing downloads until preload is raised or play() is called.
export function createScreenVideo({ webm, mp4, poster }) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = true;
  video.preload = 'none';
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
  texture.generateMipmaps = false;

  const play = async () => {
    if (failed) return false;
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

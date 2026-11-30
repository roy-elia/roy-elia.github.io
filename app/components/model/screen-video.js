import { LinearMipmapLinearFilter, SRGBColorSpace, VideoTexture } from 'three';

// The loops are 10 s screen recordings of a whole flow, captured at the app's real speed:
// at 1x a viewer scrolling past saw them race. Played slower, each one still runs to its end.
export const SCREEN_PLAYBACK_RATE = 0.7;

// A muted looping <video> and the texture that maps it onto a device screen.
// Nothing downloads until preload is raised or play() is called.
// With a playlist ([{ webm, mp4 }, ...], the first entry being this clip) the clips play
// one after another and start over after the last, so the screen never rests on an end.
export function createScreenVideo({
  webm,
  mp4,
  poster,
  playlist,
  playbackRate = SCREEN_PLAYBACK_RATE,
}) {
  const clips = playlist?.length > 1 ? playlist : null;
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = !clips;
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
  const sourceList = clip => [
    [clip.mp4, 'video/mp4'],
    [clip.webm, 'video/webm'],
  ];
  const sourceElements = [];
  for (const [src, type] of sourceList({ webm, mp4 })) {
    if (!src) continue;
    const source = document.createElement('source');
    source.src = src;
    source.type = type;
    video.appendChild(source);
    sourceElements.push(source);
    lastSource = source;
  }

  // Playlist: on each clip's end, load the next into the same element and keep playing.
  // The texture keeps showing the last frame until the next clip has one, so there is no
  // blank frame between clips. The next clip is fetched ahead into the HTTP cache.
  let clipIndex = 0;
  const prefetched = new Set();
  const prefetchNext = () => {
    if (!clips || typeof fetch === 'undefined') return;
    const next = clips[(clipIndex + 1) % clips.length];
    const url = next.mp4 ?? next.webm;
    if (!url || prefetched.has(url)) return;
    prefetched.add(url);
    fetch(url, { priority: 'low' }).catch(() => prefetched.delete(url));
  };
  const onEnded = () => {
    if (!clips || failed) return;
    clipIndex = (clipIndex + 1) % clips.length;
    const next = clips[clipIndex];
    sourceElements.forEach((source, i) => {
      const src = sourceList(next).filter(([url]) => url)[i]?.[0];
      if (src) source.src = src;
    });
    video.load();
    // load() resets the rate to the default rate, which is already playbackRate
    video.play().catch(() => {});
  };
  if (clips) {
    video.addEventListener('ended', onEnded);
    video.addEventListener('playing', prefetchNext);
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
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('playing', prefetchNext);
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

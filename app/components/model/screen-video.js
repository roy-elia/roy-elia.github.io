import { LinearMipmapLinearFilter, SRGBColorSpace, VideoTexture } from 'three';

// The loops are 10 s screen recordings of a whole flow, captured at the app's real speed:
// at 1x a viewer scrolling past saw them race. Played slower, each one still runs to its end.
export const SCREEN_PLAYBACK_RATE = 0.7;
// A playlist starts buffering its next clip this many seconds (of the clip) before the end:
// late enough that it does not take the connection from the devices further down the page
// (two 4 MB Casa pages at once held the next sections' recordings back for seconds on a
// phone), early enough to be ready (~14 s of real time at 0.7x)
export const STANDBY_LEAD = 10;

// H.264 first: Safari and iPhone take the first playable source and decode it in hardware
const sourceList = clip =>
  [
    [clip.mp4, 'video/mp4'],
    [clip.webm, 'video/webm'],
  ].filter(([src]) => src);

function createVideoElement({ poster, playbackRate, loop }) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = loop;
  video.preload = 'none';
  // load() resets playbackRate to the default rate: set both
  video.defaultPlaybackRate = playbackRate;
  video.playbackRate = playbackRate;
  // Attributes too: iOS Safari reads them when deciding on inline autoplay
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  if (poster) video.poster = poster;
  return video;
}

function setSources(video, clip) {
  [...video.children].forEach(child => child.remove());
  let last;
  for (const [src, type] of sourceList(clip)) {
    const source = document.createElement('source');
    source.src = src;
    source.type = type;
    video.appendChild(source);
    last = source;
  }
  return last;
}

// A muted looping <video> and the texture that maps it onto a device screen.
// Nothing downloads until preload is raised or play() is called.
//
// With a playlist ([{ webm, mp4 }, ...], the first entry being this clip) the clips play one
// after another and start over after the last, so the screen never rests on an end. A second,
// hidden element (standby) loads the next clip near the end of the current one; at the end the
// texture switches to it, already buffered, so the next page starts at once. (Loading the
// next clip into the same element at the end held the last frame for ~4 s in Safari, which
// does not reuse a fetched copy for media.) `video` is always the element on screen;
// onSwap(cb) reports each switch so a caller can follow the new element.
export function createScreenVideo({
  webm,
  mp4,
  poster,
  playlist,
  playbackRate = SCREEN_PLAYBACK_RATE,
}) {
  const clips = playlist?.length > 1 ? playlist : null;
  let active = createVideoElement({ poster, playbackRate, loop: !clips });
  let standby = clips ? createVideoElement({ playbackRate, loop: false }) : null;
  const elements = standby ? [active, standby] : [active];

  let failed = false;
  // When every <source> fails the element waits for another one forever and a
  // pending play() never settles. Treat the last source's error as final:
  // pause() rejects the pending play, so play() resolves false.
  const onSourcesFailed = () => {
    failed = true;
    active.pause();
  };
  const lastSource = setSources(active, { webm, mp4 });
  lastSource?.addEventListener('error', onSourcesFailed);

  const texture = new VideoTexture(active);
  texture.colorSpace = SRGBColorSpace;
  // Match the still textures: the device GLTF UVs expect unflipped images
  texture.flipY = false;
  // The screen is drawn smaller than the clip on most displays (a 1920 px loop on a
  // ~820 px screen at 1x). Without mipmaps a linear filter skips texels and the text
  // aliases into a pixelated smear; with them every frame is sampled at its drawn size.
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;

  // VideoTexture marks itself for upload on every frame of the element it was built with
  // only. The standby element, once on screen, needs the same: a frame of whichever
  // element is on screen marks the texture.
  if (standby && 'requestVideoFrameCallback' in standby) {
    const element = standby;
    const onFrame = () => {
      if (element === active) texture.needsUpdate = true;
      element.requestVideoFrameCallback(onFrame);
    };
    element.requestVideoFrameCallback(onFrame);
  }

  const swapListeners = new Set();
  let clipIndex = 0;
  // The clip index loaded into standby, or null
  let standbyIndex = null;

  const loadStandby = () => {
    if (!standby) return;
    const next = (clipIndex + 1) % clips.length;
    if (standbyIndex === next) return;
    standbyIndex = next;
    setSources(standby, clips[next]);
    standby.preload = 'auto';
    standby.load();
  };

  const onEnded = event => {
    if (!clips || failed || event?.target !== active) return;
    const nextIndex = (clipIndex + 1) % clips.length;
    clipIndex = nextIndex;
    if (standbyIndex === nextIndex && standby.readyState >= 2) {
      // Swap: the buffered standby goes on screen, the finished element becomes standby
      const finished = active;
      active = standby;
      standby = finished;
      standbyIndex = null;
      active.currentTime = 0;
      texture.image = active;
      texture.needsUpdate = true;
      active.play().catch(() => {});
      swapListeners.forEach(cb => cb(active, finished));
      return;
    }
    // Standby not ready (slow network): load the next clip into the element on screen.
    // The texture keeps the last frame until the new clip has one.
    setSources(active, clips[nextIndex]);
    active.load();
    active.play().catch(() => {});
    standbyIndex = null;
  };
  const onTimeUpdate = event => {
    if (event?.target !== active || failed) return;
    const left = active.duration - active.currentTime;
    if (Number.isFinite(left) && left <= STANDBY_LEAD) loadStandby();
  };
  // Stop a standby that has not finished buffering: the screen has gone out of view, and its
  // download would compete with whatever the visitor is looking at now
  const cancelStandby = () => {
    if (!standby || standbyIndex === null || standby.readyState >= 3) return;
    standbyIndex = null;
    [...standby.children].forEach(child => child.remove());
    standby.removeAttribute('src');
    standby.preload = 'none';
    standby.load();
  };
  if (clips) {
    for (const element of elements) {
      element.addEventListener('ended', onEnded);
      element.addEventListener('timeupdate', onTimeUpdate);
    }
  }

  const play = async () => {
    if (failed) return false;
    if (active.playbackRate !== playbackRate) active.playbackRate = playbackRate;
    try {
      await active.play();
      return true;
    } catch {
      return false;
    }
  };

  const pause = () => {
    active.pause();
    cancelStandby();
  };

  const onSwap = cb => {
    swapListeners.add(cb);
    return () => swapListeners.delete(cb);
  };

  const dispose = () => {
    lastSource?.removeEventListener('error', onSourcesFailed);
    swapListeners.clear();
    for (const element of elements) {
      element.removeEventListener('ended', onEnded);
      element.removeEventListener('timeupdate', onTimeUpdate);
      element.pause();
      // Drop the sources and reload so the browser frees the decoder and buffers
      [...element.children].forEach(child => child.remove());
      element.removeAttribute('src');
      element.load();
      element.remove();
    }
    texture.dispose();
  };

  return {
    get video() {
      return active;
    },
    elements,
    texture,
    play,
    pause,
    onSwap,
    dispose,
  };
}

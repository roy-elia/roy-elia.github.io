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
  // play() was asked for and pause() has not been since: a clip that ends while the screen
  // is out of view must not start the next one off screen
  let wanted = false;
  const swapListeners = new Set();
  let clipIndex = 0;
  // The clip index loaded into standby, or null
  let standbyIndex = null;
  // The clip on screen ended before the standby had a frame: swap as soon as it has one
  let pendingSwap = false;
  // Playlist clips that failed in a row: once every clip has, give up like a single clip
  let failedInRow = 0;

  // When every <source> fails the element waits for another one forever and a pending
  // play() never settles. The last source's error is final: a single clip gives up (pause()
  // rejects the pending play, so play() resolves false); a playlist skips to its next clip.
  const sourcesFailed = element => {
    if (element === standby) {
      standbyIndex = null;
      if (pendingSwap) {
        pendingSwap = false;
        advance();
      }
      return;
    }
    if (element !== active) return;
    if (!clips || ++failedInRow >= clips.length) {
      failed = true;
      active.pause();
      return;
    }
    advance();
  };
  const load = (element, clip) => {
    const last = setSources(element, clip);
    last?.addEventListener('error', () => sourcesFailed(element));
  };
  load(active, { webm, mp4 });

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

  const loadStandby = () => {
    if (!standby) return;
    const next = (clipIndex + 1) % clips.length;
    if (standbyIndex === next) return;
    standbyIndex = next;
    load(standby, clips[next]);
    standby.preload = 'auto';
    standby.load();
  };

  // The buffered standby goes on screen, the finished element becomes standby
  const swap = () => {
    pendingSwap = false;
    const finished = active;
    active = standby;
    standby = finished;
    standbyIndex = null;
    active.currentTime = 0;
    texture.image = active;
    texture.needsUpdate = true;
    if (wanted) active.play().catch(() => {});
    swapListeners.forEach(cb => cb(active, finished));
  };

  // Move to the next clip: swap to the standby if it holds it (now, or once it has a frame),
  // else load it into the element on screen, whose last frame stays up until then
  function advance() {
    const nextIndex = (clipIndex + 1) % clips.length;
    clipIndex = nextIndex;
    if (standbyIndex === nextIndex) {
      if (standby.readyState >= 2) swap();
      // Still buffering the same file: wait for it rather than download it twice
      else pendingSwap = true;
      return;
    }
    load(active, clips[nextIndex]);
    active.load();
    if (wanted) active.play().catch(() => {});
  }

  const onEnded = event => {
    if (!clips || failed || event?.target !== active) return;
    advance();
  };
  const onStandbyData = event => {
    if (pendingSwap && event?.target === standby) swap();
  };
  const onPlaying = event => {
    if (event?.target === active) failedInRow = 0;
  };
  const onTimeUpdate = event => {
    if (event?.target !== active || failed) return;
    const left = active.duration - active.currentTime;
    if (Number.isFinite(left) && left <= STANDBY_LEAD) loadStandby();
  };
  // Stop a standby that has not finished buffering: the screen has gone out of view, and its
  // download would compete with whatever the visitor is looking at now. (Not one the screen
  // is waiting on: that one is the next clip either way.)
  const cancelStandby = () => {
    if (!standby || standbyIndex === null || pendingSwap || standby.readyState >= 3) return;
    standbyIndex = null;
    [...standby.children].forEach(child => child.remove());
    standby.removeAttribute('src');
    standby.preload = 'none';
    standby.load();
  };
  const listeners = [
    ['ended', onEnded],
    ['timeupdate', onTimeUpdate],
    ['loadeddata', onStandbyData],
    ['playing', onPlaying],
  ];
  if (clips) {
    for (const element of elements) {
      for (const [type, cb] of listeners) element.addEventListener(type, cb);
    }
  }

  const play = async () => {
    if (failed) return false;
    wanted = true;
    if (active.playbackRate !== playbackRate) active.playbackRate = playbackRate;
    try {
      await active.play();
      return true;
    } catch {
      return false;
    }
  };

  const pause = () => {
    wanted = false;
    active.pause();
    cancelStandby();
  };

  const onSwap = cb => {
    swapListeners.add(cb);
    return () => swapListeners.delete(cb);
  };

  const dispose = () => {
    swapListeners.clear();
    for (const element of elements) {
      for (const [type, cb] of listeners) element.removeEventListener(type, cb);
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

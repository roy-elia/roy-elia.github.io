import { LinearMipmapLinearFilter, SRGBColorSpace, VideoTexture } from 'three';
import { media } from '~/utils/style';

// The loops are 10 s screen recordings of a whole flow, captured at the app's real speed:
// at 1x a viewer scrolling past saw them race. Played slower, each one still runs to its end.
export const SCREEN_PLAYBACK_RATE = 0.7;
// A playlist starts buffering its next clip this many seconds (of the clip) before the end:
// late enough that it does not take the connection from the devices further down the page
// (two 4 MB Casa pages at once held the next sections' recordings back for seconds on a
// phone), early enough to be ready (~14 s of real time at 0.7x)
export const STANDBY_LEAD = 10;
// The longest a clip's end waits for a standby still buffering the next clip, before it
// loads that clip on screen instead
export const PENDING_SWAP_MS = 4000;
// A refused play() of the clip on screen is tried again this often, this many times
export const PLAY_RETRY_MS = 1000;
export const PLAY_RETRIES = 5;

// A phone-sized viewport draws the 3D laptop's screen ~680 device px wide (226 CSS px at
// 3x). Its 1920 px loop reached that size through the GPU's box-filtered mipmaps, which
// left thin text soft; the clip's `small` copy (app/media.js) is pre-scaled with Lanczos to
// about the drawn size, so the GPU samples it nearly 1:1. Wider viewports, tablets
// included, keep the full loop: their screen spans up to ~1640 device px.
//
// A slow connection takes the small copies at any width. The full loops run 0.9-3.2 Mbps
// and several screens load at once: on a 1.4 Mbps link they stopped to buffer every few
// seconds (Mais moved 0.6 s in 8 s), where a softer picture that plays is the better
// trade. Read from the Network Information API (Chrome, Edge, Android): Data Saver, or
// a connection Chrome rates 3G or slower. Not its downlink figure: on a fast desktop line
// it read 1.45 Mbps with a 4G rating. A browser without the API (Safari) counts as fast.
export const isSlowConnection = (
  connection = typeof navigator !== 'undefined' ? navigator.connection : undefined
) => !!connection && (!!connection.saveData || /^(slow-2g|2g|3g)$/.test(connection.effectiveType));

export const usesSmallScreenClips = (
  viewportWidth = typeof window !== 'undefined' ? window.innerWidth : Infinity,
  connection = typeof navigator !== 'undefined' ? navigator.connection : undefined
) => viewportWidth <= media.mobile || isSlowConnection(connection);

// The clip to play: its small copy (and each playlist entry's, so a Casa playlist keeps
// all its pages at one size) when the viewport calls for it and the clip has one
export function screenClip(clip, small = usesSmallScreenClips()) {
  if (!small || !clip?.small) return clip;
  const pick = item => (item.small ? { ...item, ...item.small } : item);
  const chosen = pick(clip);
  if (clip.playlist) chosen.playlist = clip.playlist.map(pick);
  return chosen;
}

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
  let pendingTimer;
  // A clip whose sources failed in the standby: not fetched again until the next advance
  let standbyFailedIndex = null;
  // Playlist clips that failed in a row: once every clip has, give up like a single clip
  let failedInRow = 0;

  // When every <source> fails the element waits for another one forever and a pending
  // play() never settles. The last source's error is final: a single clip gives up (pause()
  // rejects the pending play, so play() resolves false); a playlist skips to its next clip.
  const sourcesFailed = element => {
    if (element === standby) {
      standbyFailedIndex = standbyIndex;
      standbyIndex = null;
      if (pendingSwap) {
        clearPending();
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
    if (standbyIndex === next || standbyFailedIndex === next) return;
    standbyIndex = next;
    load(standby, clips[next]);
    standby.preload = 'auto';
    standby.load();
  };

  // The buffered standby goes on screen, the finished element becomes standby
  const clearPending = () => {
    pendingSwap = false;
    clearTimeout(pendingTimer);
  };

  // Plays the clip on screen after a swap or a load. A refused play() (Safari deciding late,
  // a moment in the background) left the screen paused for good: the caller believes it is
  // playing and never asks again. Try again while it is still wanted and still on screen.
  const playActive = (attempt = 0) => {
    const element = active;
    element.play().catch(() => {
      if (!wanted || failed || element !== active || attempt >= PLAY_RETRIES) return;
      setTimeout(() => {
        if (wanted && element === active && element.paused) playActive(attempt + 1);
      }, PLAY_RETRY_MS);
    });
  };

  const swap = () => {
    clearPending();
    const finished = active;
    active = standby;
    standby = finished;
    standbyIndex = null;
    active.currentTime = 0;
    texture.image = active;
    texture.needsUpdate = true;
    if (wanted) playActive();
    swapListeners.forEach(cb => cb(active, finished));
  };

  // Move to the next clip: swap to the standby if it holds it (now, or once it has a frame),
  // else load it into the element on screen, whose last frame stays up until then
  function advance() {
    const nextIndex = (clipIndex + 1) % clips.length;
    clipIndex = nextIndex;
    standbyFailedIndex = null;
    if (standbyIndex === nextIndex) {
      if (standby.readyState >= 2) {
        swap();
        return;
      }
      // Still buffering the same file: wait for it rather than download it twice, but not
      // forever (a browser may never buffer a hidden element): then load it on screen
      pendingSwap = true;
      pendingTimer = setTimeout(() => {
        if (!pendingSwap) return;
        clearPending();
        standbyIndex = null;
        loadOnScreen(nextIndex);
      }, PENDING_SWAP_MS);
      return;
    }
    loadOnScreen(nextIndex);
  }

  function loadOnScreen(index) {
    load(active, clips[index]);
    active.load();
    if (wanted) playActive();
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
    // The clip on screen has ended and the next is about to swap in: the swap plays it
    if (pendingSwap) return true;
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

  // Back to the start of the clip on screen (a screen scrolled back into view replays its
  // flow from the beginning). Not while a swap is pending: the next clip starts at 0 anyway,
  // and rewinding the ended one would flash its first frame first.
  const restart = () => {
    if (!pendingSwap && active.currentTime > 0) active.currentTime = 0;
  };

  const onSwap = cb => {
    swapListeners.add(cb);
    return () => swapListeners.delete(cb);
  };

  const dispose = () => {
    swapListeners.clear();
    clearPending();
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
    restart,
    onSwap,
    dispose,
  };
}

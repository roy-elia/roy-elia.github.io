import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinearMipmapLinearFilter } from 'three';
import {
  PENDING_SWAP_MS,
  PLAY_RETRY_MS,
  SCREEN_PLAYBACK_RATE,
  createScreenVideo,
  screenClip,
  usesSmallScreenClips,
  isSlowConnection,
} from './screen-video';
import { loops } from '~/media';

// Vitest runs in node here: a minimal DOM with just what createScreenVideo touches
class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
  }
  addEventListener(type, cb) {
    (this.listeners[type] ??= []).push(cb);
  }
  removeEventListener(type, cb) {
    this.listeners[type] = (this.listeners[type] ?? []).filter(l => l !== cb);
  }
  dispatch(type) {
    (this.listeners[type] ?? []).forEach(cb => cb({ type, target: this }));
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  appendChild(child) {
    this.children.push(child);
    child.parent = this;
    return child;
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
}

class FakeMediaElement extends FakeElement {
  constructor(tagName) {
    super(tagName);
    this.paused = true;
  }
  play() {
    this.paused = false;
    // Like a browser: pending until data arrives, rejected by pause()
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }
  pause() {
    this.paused = true;
    this.pending?.reject(new DOMException('paused', 'AbortError'));
    this.pending = null;
  }
  load() {}
}

const sources = {
  webm: '/media/iris.webm',
  mp4: '/media/iris.mp4',
  poster: '/media/iris.jpg',
};

describe('createScreenVideo', () => {
  let originalPlay;

  beforeEach(() => {
    vi.stubGlobal('HTMLMediaElement', FakeMediaElement);
    vi.stubGlobal('document', {
      createElement: tag =>
        tag === 'video' ? new FakeMediaElement(tag) : new FakeElement(tag),
    });
    originalPlay = FakeMediaElement.prototype.play;
  });

  afterEach(() => {
    FakeMediaElement.prototype.play = originalPlay;
    vi.unstubAllGlobals();
  });

  it('builds a muted, inline, looping video that does not preload', () => {
    const { video } = createScreenVideo(sources);
    expect(video.muted).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.preload).toBe('none');
    expect(video.poster).toBe(sources.poster);
  });

  // Safari and iPhone take the first playable source: H.264 decodes in hardware there
  it('lists the mp4 (H.264) source before the webm', () => {
    const { video } = createScreenVideo(sources);
    expect(video.children.map(s => [s.src, s.type])).toEqual([
      ['/media/iris.mp4', 'video/mp4'],
      ['/media/iris.webm', 'video/webm'],
    ]);
  });

  it('play resolves true when playback starts', async () => {
    const screen = createScreenVideo(sources);
    const playing = screen.play();
    screen.video.pending.resolve();
    await expect(playing).resolves.toBe(true);
  });

  it('play resolves false once every source has failed, and stays false', async () => {
    const screen = createScreenVideo(sources);
    const playing = screen.play();
    screen.video.children[0].dispatch('error');
    screen.video.children[1].dispatch('error');
    await expect(playing).resolves.toBe(false);
    expect(screen.video.paused).toBe(true);
    await expect(screen.play()).resolves.toBe(false);
  });

  it('play resolves false when autoplay is rejected', async () => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    const screen = createScreenVideo(sources);
    await expect(screen.play()).resolves.toBe(false);
  });

  it('play resolves false when play throws synchronously', async () => {
    HTMLMediaElement.prototype.play = () => {
      throw new Error('no');
    };
    const screen = createScreenVideo(sources);
    await expect(screen.play()).resolves.toBe(false);
  });

  it('gives a VideoTexture of the element', () => {
    const { video, texture } = createScreenVideo(sources);
    expect(texture.isVideoTexture).toBe(true);
    expect(texture.image).toBe(video);
  });

  it('mipmaps the texture so a clip drawn smaller than its pixels stays crisp', () => {
    const { texture } = createScreenVideo(sources);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
  });

  it('plays at a calmer rate by default, and the rate survives a reload', () => {
    const { video } = createScreenVideo(sources);
    expect(video.playbackRate).toBe(SCREEN_PLAYBACK_RATE);
    expect(video.defaultPlaybackRate).toBe(SCREEN_PLAYBACK_RATE);
    expect(SCREEN_PLAYBACK_RATE).toBeLessThan(1);
    expect(createScreenVideo({ ...sources, playbackRate: 1 }).video.playbackRate).toBe(1);
  });

  describe('with a playlist', () => {
    const pages = [
      { webm: '/media/a.webm', mp4: '/media/a.mp4' },
      { webm: '/media/b.webm', mp4: '/media/b.mp4' },
      { webm: '/media/c.webm', mp4: '/media/c.mp4' },
    ];
    const srcs = video => video.children.map(s => s.src);

    // Near the end of a clip: duration and position as a browser reports them
    const nearEnd = video => {
      video.duration = 27;
      video.currentTime = 20;
      video.dispatch('timeupdate');
    };

    it('buffers the next clip in a hidden standby only near the current one\'s end', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      expect(screen.elements).toHaveLength(2);
      const [first, standby] = screen.elements;
      expect(first.loop).toBe(false);
      expect(srcs(first)).toEqual(['/media/a.mp4', '/media/a.webm']);
      first.duration = 27;
      first.currentTime = 2;
      first.dispatch('timeupdate');
      expect(srcs(standby)).toEqual([]);
      nearEnd(first);
      expect(srcs(standby)).toEqual(['/media/b.mp4', '/media/b.webm']);
      expect(standby.preload).toBe('auto');
    });

    it('drops a standby still buffering when the screen is paused (scrolled away)', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first, standby] = screen.elements;
      nearEnd(first);
      standby.readyState = 1;
      screen.pause();
      expect(srcs(standby)).toEqual([]);
      expect(standby.preload).toBe('none');
      // Buffers again next time it nears the end
      nearEnd(first);
      expect(srcs(standby)).toEqual(['/media/b.mp4', '/media/b.webm']);
    });

    it('swaps to the buffered standby at the end, retargets the texture and wraps around', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const swaps = [];
      screen.onSwap(next => swaps.push(next));
      const [first, second] = screen.elements;
      screen.play();
      nearEnd(first);
      second.readyState = 4;
      first.dispatch('ended');
      expect(screen.video).toBe(second);
      expect(screen.texture.image).toBe(second);
      expect(second.paused).toBe(false);
      expect(swaps).toEqual([second]);
      // The finished element buffers the clip after next once the new one nears its end
      nearEnd(second);
      expect(srcs(first)).toEqual(['/media/c.mp4', '/media/c.webm']);
      first.readyState = 4;
      second.dispatch('ended');
      expect(screen.video).toBe(first);
      nearEnd(first);
      expect(srcs(second)).toEqual(['/media/a.mp4', '/media/a.webm']);
      second.readyState = 4;
      first.dispatch('ended');
      expect(screen.video).toBe(second);
      expect(srcs(second)).toEqual(['/media/a.mp4', '/media/a.webm']);
    });

    it('tries the next clip again when the browser refuses to play it after a swap', async () => {
      vi.useFakeTimers();
      try {
        const screen = createScreenVideo({ ...pages[0], playlist: pages });
        const [first, second] = screen.elements;
        screen.play();
        nearEnd(first);
        second.readyState = 4;
        // The browser says no twice (a moment in the background), then plays
        let refusals = 2;
        const realPlay = second.play.bind(second);
        second.play = vi.fn(() => {
          if (refusals > 0) {
            refusals -= 1;
            second.paused = true;
            return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
          }
          return realPlay();
        });
        first.dispatch('ended');
        expect(screen.video).toBe(second);
        await vi.advanceTimersByTimeAsync(PLAY_RETRY_MS * 3);
        expect(second.play).toHaveBeenCalledTimes(3);
        expect(second.paused).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops trying once the screen is paused (scrolled away)', async () => {
      vi.useFakeTimers();
      try {
        const screen = createScreenVideo({ ...pages[0], playlist: pages });
        const [first, second] = screen.elements;
        screen.play();
        nearEnd(first);
        second.readyState = 4;
        second.play = vi.fn(() => {
          second.paused = true;
          return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
        });
        first.dispatch('ended');
        screen.pause();
        await vi.advanceTimersByTimeAsync(PLAY_RETRY_MS * 10);
        expect(second.play).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('without a ready standby, loads the next clip into the element on screen', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first] = screen.elements;
      screen.play();
      first.dispatch('ended');
      expect(screen.video).toBe(first);
      expect(srcs(first)).toEqual(['/media/b.mp4', '/media/b.webm']);
      expect(first.paused).toBe(false);
    });

    it('waits for a standby still buffering the next clip instead of loading it twice', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first, second] = screen.elements;
      screen.play();
      nearEnd(first);
      second.readyState = 1;
      first.dispatch('ended');
      expect(screen.video).toBe(first);
      expect(srcs(first)).toEqual(['/media/a.mp4', '/media/a.webm']);
      second.readyState = 2;
      second.dispatch('loadeddata');
      expect(screen.video).toBe(second);
      expect(second.paused).toBe(false);
    });

    it('does not start the next clip when the screen was paused (out of view)', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first, second] = screen.elements;
      screen.play();
      nearEnd(first);
      second.readyState = 4;
      screen.pause();
      first.dispatch('ended');
      expect(screen.video).toBe(second);
      expect(second.paused).toBe(true);
    });

    it('skips a clip whose sources all fail, and gives up only when every clip has', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first] = screen.elements;
      screen.play();
      first.dispatch('ended');
      expect(srcs(first)).toEqual(['/media/b.mp4', '/media/b.webm']);
      first.children[1].dispatch('error');
      expect(srcs(first)).toEqual(['/media/c.mp4', '/media/c.webm']);
      first.children[1].dispatch('error');
      first.children[1].dispatch('error');
      expect(first.paused).toBe(true);
      return expect(screen.play()).resolves.toBe(false);
    });

    it('does not fetch a standby clip again after its sources failed, until the next clip', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first, standby] = screen.elements;
      screen.play();
      nearEnd(first);
      const failedSource = standby.children[1];
      failedSource.dispatch('error');
      const children = standby.children;
      nearEnd(first);
      nearEnd(first);
      expect(standby.children).toBe(children);
      // At the end the failed clip is tried on screen (and skipped if it fails there too)
      first.dispatch('ended');
      expect(srcs(first)).toEqual(['/media/b.mp4', '/media/b.webm']);
    });

    it('play() during a pending swap waits for the swap, which plays the next clip', async () => {
      const screen = createScreenVideo({ ...pages[0], playlist: pages });
      const [first, second] = screen.elements;
      screen.play();
      nearEnd(first);
      second.readyState = 1;
      first.dispatch('ended');
      // Scrolled away and back while the swap waits
      screen.pause();
      first.currentTime = 27;
      screen.restart();
      expect(first.currentTime).toBe(27);
      await expect(screen.play()).resolves.toBe(true);
      expect(first.paused).toBe(true);
      second.readyState = 2;
      second.dispatch('loadeddata');
      expect(screen.video).toBe(second);
      expect(second.paused).toBe(false);
    });

    it('gives up waiting on a standby that never buffers and loads the clip on screen', () => {
      vi.useFakeTimers();
      try {
        const screen = createScreenVideo({ ...pages[0], playlist: pages });
        const [first, second] = screen.elements;
        screen.play();
        nearEnd(first);
        second.readyState = 1;
        first.dispatch('ended');
        expect(srcs(first)).toEqual(['/media/a.mp4', '/media/a.webm']);
        vi.advanceTimersByTime(PENDING_SWAP_MS);
        expect(screen.video).toBe(first);
        expect(srcs(first)).toEqual(['/media/b.mp4', '/media/b.webm']);
        expect(first.paused).toBe(false);
        // The standby's late frame no longer swaps
        second.readyState = 2;
        second.dispatch('loadeddata');
        expect(screen.video).toBe(first);
      } finally {
        vi.useRealTimers();
      }
    });

    it('a one-entry playlist is an ordinary loop with one element', () => {
      const screen = createScreenVideo({ ...pages[0], playlist: [pages[0]] });
      expect(screen.video.loop).toBe(true);
      expect(screen.elements).toHaveLength(1);
    });
  });
});

describe('screenClip', () => {
  it('picks the small copies at phone widths only', () => {
    expect(usesSmallScreenClips(390)).toBe(true);
    expect(usesSmallScreenClips(430)).toBe(true);
    // Tablets and desktops keep the 1920 px loops
    expect(usesSmallScreenClips(768)).toBe(false);
    expect(usesSmallScreenClips(1440)).toBe(false);
  });

  it('picks the small copies at any width on a slow connection', () => {
    const fast = { effectiveType: '4g', downlink: 10 };
    expect(usesSmallScreenClips(1440, fast)).toBe(false);
    expect(usesSmallScreenClips(1440, undefined)).toBe(false);
    expect(usesSmallScreenClips(1440, { effectiveType: '3g', downlink: 1.4 })).toBe(true);
    // Chrome's downlink estimate reads low on fast lines: only its rating counts
    expect(usesSmallScreenClips(1440, { effectiveType: '4g', downlink: 1.45 })).toBe(false);
    expect(usesSmallScreenClips(1440, { ...fast, saveData: true })).toBe(true);
    expect(isSlowConnection({})).toBe(false);
  });

  it('swaps a laptop loop for its small copy, keeping its poster and flags', () => {
    const clip = screenClip(loops.iris, true);
    expect(clip.mp4).toBe('/media/iris-small.mp4');
    expect(clip.webm).toBe('/media/iris-small.webm');
    expect(clip.poster).toBe(loops.iris.poster);
    expect(clip.ownMenuBar).toBe(true);
    expect(screenClip(loops.iris, false)).toBe(loops.iris);
  });

  it('swaps every page of both Casa playlists, and leaves the Telegram phone alone', () => {
    const clip = screenClip(loops['casa-laptop'], true);
    expect(clip.mp4).toBe('/media/casa-laptop-small.mp4');
    expect(clip.playlist).toHaveLength(loops['casa-laptop'].playlist.length);
    for (const item of clip.playlist) expect(item.mp4).toMatch(/-laptop-small\.mp4$/);
    expect(clip.playlist[0].mp4).toBe(clip.mp4);
    const phone = screenClip(loops['casa-phone'], true);
    expect(phone.mp4).toBe('/media/casa-phone-small.mp4');
    for (const item of phone.playlist) expect(item.mp4).toMatch(/-phone-small\.mp4$/);
    // Wider viewports keep the full phone loops
    expect(screenClip(loops['casa-phone'], false)).toBe(loops['casa-phone']);
    // The Telegram recording is short and has no copy
    expect(screenClip(loops['pipeline-phone'], true)).toBe(loops['pipeline-phone']);
  });

  it('plays the small copy through createScreenVideo', () => {
    vi.stubGlobal('document', { createElement: tag => new FakeMediaElement(tag) });
    const screen = createScreenVideo(screenClip(loops['casa-laptop'], true));
    expect(screen.video.children.map(c => c.src)).toEqual([
      '/media/casa-laptop-small.mp4',
      '/media/casa-laptop-small.webm',
    ]);
    screen.dispose();
    vi.unstubAllGlobals();
  });
});

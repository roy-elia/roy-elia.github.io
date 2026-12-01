import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinearMipmapLinearFilter } from 'three';
import { SCREEN_PLAYBACK_RATE, createScreenVideo } from './screen-video';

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
    (this.listeners[type] ?? []).forEach(cb => cb({ type }));
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  remove() {}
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

    beforeEach(() => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve())));

    it('does not loop one clip, but moves to the next at its end and wraps to the first', () => {
      const { video } = createScreenVideo({ ...pages[0], playlist: pages });
      expect(video.loop).toBe(false);
      expect(srcs(video)).toEqual(['/media/a.mp4', '/media/a.webm']);
      video.dispatch('ended');
      expect(srcs(video)).toEqual(['/media/b.mp4', '/media/b.webm']);
      expect(video.paused).toBe(false);
      video.dispatch('ended');
      video.dispatch('ended');
      expect(srcs(video)).toEqual(['/media/a.mp4', '/media/a.webm']);
    });

    it('fetches the next clip ahead once a clip plays, once per clip', () => {
      const { video } = createScreenVideo({ ...pages[0], playlist: pages });
      video.dispatch('playing');
      video.dispatch('playing');
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch.mock.calls[0][0]).toBe('/media/b.mp4');
    });

    it('a one-entry playlist is an ordinary loop', () => {
      const { video } = createScreenVideo({ ...pages[0], playlist: [pages[0]] });
      expect(video.loop).toBe(true);
    });
  });
});

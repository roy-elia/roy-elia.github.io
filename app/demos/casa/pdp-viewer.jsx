import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { casaPages, loops } from '~/media';
import styles from './pdp-viewer.module.css';
import { frameWidthWrong, frameZoomSupported } from '../frame-zoom';
import { DeviceStatus } from '../device-status';
import { useVideoInView } from '~/hooks/useVideoInView';

const LAPTOP_WIDTH = 1440;
const PHONE_WIDTH = 390;
// The most the phone recording may run apart from the laptop's before it is pulled back
const MAX_DRIFT_S = 0.3;

const ratioOf = el => {
  const max = el.scrollHeight - el.clientHeight;
  return max > 0 ? el.scrollTop / max : 0;
};

// The two ways to see a page. The label says what you do; the line under the switch
// says what you are looking at.
const MODES = [
  [
    'live',
    'Scroll it yourself',
    'Live: the real store page, running. Scroll it, tap the gallery, open the cart.',
  ],
  ['watch', 'Watch a tour', 'Recorded: each page scrolls itself, top to bottom.'],
];

// The scroll cue's nudge: how far the live page dips, and when
const PEEK_PX = 260;
const PEEK_DELAY_MS = 900;
const PEEK_HOLD_MS = 900;

// Shown in a frame whose recording failed to load
const Unavailable = () => <p className={styles.unavailable}>Preview unavailable</p>;

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The page's own HTML, saved by scripts/snapshot-casa.mjs: the store refuses to be framed
const liveSrc = handle => `${import.meta.env.BASE_URL ?? '/'}casa-live/${handle}.html`;

// The longest a parsed page stays behind its poster while its first screen draws
const REVEAL_CAP_MS = 6000;
// The longest a live page waits for its poster to arrive before it starts loading. The
// page's ~100 store images and the home page's recordings share the connection with the
// poster: started together, the poster took 5-7 s in WebKit and the screens stayed blank.
const POSTER_WAIT_MS = 4000;
// React 18 knows no fetchPriority prop, and passes the lowercase attribute through as is
const HIGH_PRIORITY = { fetchpriority: 'high' };

// Whether this document has already downloaded a file (so showing it costs no request)
function alreadyFetched(src) {
  if (!src || typeof performance === 'undefined' || !performance.getEntriesByName) {
    return false;
  }
  try {
    const url = new URL(src, window.location.href).href;
    return performance.getEntriesByName(url).some(entry => entry.responseEnd > 0);
  } catch {
    return false;
  }
}

// Every large image on the page's first screen (the gallery, the hero) has finished, drawn
// or failed: shown any earlier, the page flashes a white box where its gallery will be.
// Thumbnails and fonts may still arrive, as they do on the store itself.
const LARGE_SHARE = 0.08;
function firstScreenDrawn(doc) {
  const win = doc.defaultView;
  if (!win) return false;
  const area = win.innerWidth * win.innerHeight;
  return [...doc.images].every(img => {
    if (img.complete) return true;
    const r = img.getBoundingClientRect();
    const w = Math.min(r.right, win.innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, win.innerHeight) - Math.max(r.top, 0);
    const large = w > 0 && h > 0 && w * h >= area * LARGE_SHARE;
    return !large || win.getComputedStyle(img).visibility === 'hidden';
  });
}

// The same answer without forcing a layout. firstScreenDrawn reads every waiting image's
// box, and asked every 150 ms of a store page still loading (scripts changing it between
// asks) that laid the whole page out each time, ~35 ms of this page's thread. An
// IntersectionObserver on the frame's own viewport learns which images fill the first
// screen as the browser renders; the poll then only reads .complete.
function watchFirstScreen(doc) {
  const win = doc.defaultView;
  const Observer = win?.IntersectionObserver;
  if (!Observer) return { drawn: () => firstScreenDrawn(doc), stop: () => {} };
  const waiting = [...doc.images].filter(img => !img.complete);
  const large = new Set();
  let seen = waiting.length === 0;
  let observer = null;
  if (!seen) {
    try {
      observer = new Observer(
        entries => {
          const area = win.innerWidth * win.innerHeight;
          for (const entry of entries) {
            const { width, height } = entry.intersectionRect;
            // Visibility is read here, as the browser renders: style is already up to date,
            // where a read in the poll laid out the loading page every 150 ms (~18 ms)
            if (
              entry.isIntersecting &&
              width * height >= area * LARGE_SHARE &&
              win.getComputedStyle(entry.target).visibility !== 'hidden'
            ) {
              large.add(entry.target);
            } else {
              large.delete(entry.target);
            }
          }
          seen = true;
        },
        { root: doc }
      );
      waiting.forEach(img => observer.observe(img));
    } catch {
      // A browser without a document root: ask the old way
      return { drawn: () => firstScreenDrawn(doc), stop: () => {} };
    }
  }
  return {
    drawn: () => seen && [...large].every(img => img.complete),
    stop: () => observer?.disconnect(),
  };
}

// CSS zoom on the <iframe> scales the page inside it as the browser draws it: the page
// keeps its 1440 / 390 px viewport, sees a matching devicePixelRatio (so it picks images
// for the pixels it fills) and paints at the final size. A transform: scale() made the
// compositor redraw the whole page at a fractional scale as it scrolled: about one frame
// in four ran late at 1440 x 900, against about one in ten with zoom. A browser whose
// zoom does not reach into the frame (the page's width comes out wrong) gets the transform,
// as does WebKit, which lays the framed page out at the zoomed size (see frame-zoom.js).
const zoomSupported = frameZoomSupported;

// The real product page, running at its own width (1440 or 390 CSS px) and scaled to fit
// the screen, so the theme's animations, galleries and scroll effects all work. A sharp
// still of its first screen stays on top until the page has drawn that screen itself.
// underlay: a still of the same page the home page has already downloaded, shown under
// the poster until the poster arrives, so the screen is never empty
function LiveFrame({
  side,
  handle,
  width,
  title,
  frameRef,
  onReady,
  start = true,
  underlay,
}) {
  const boxRef = useRef(null);
  const posterRef = useRef(null);
  const [fit, setFit] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [useZoom, setUseZoom] = useState(zoomSupported);
  // The poster is on screen or failed, or waiting longer for it would only hold the page back
  const [posterSettled, setPosterSettled] = useState(false);
  const [showUnderlay, setShowUnderlay] = useState(false);
  const iframeRef = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  // The live page starts once its poster is on screen: started together, the two compete
  // for the connection and the poster loses
  const hasFrame = fit != null && start && posterSettled;

  // The framed page shares this page's main thread: parsing it and running its scripts
  // held WebKit off the screen for seconds, so the poster is decoded and painted first
  const settlePoster = useCallback(() => {
    const img = posterRef.current;
    const decoded = img?.decode ? img.decode().catch(() => {}) : Promise.resolve();
    decoded.then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => setPosterSettled(true)))
    );
  }, []);

  useEffect(() => {
    const img = posterRef.current;
    // Already in (from the cache, or before this effect ran)
    if (img?.complete) {
      settlePoster();
      return;
    }
    if (alreadyFetched(underlay)) setShowUnderlay(true);
    const timer = setTimeout(() => setPosterSettled(true), POSTER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [settlePoster, underlay]);

  // Shown once the page is parsed and its first screen has drawn, not at its load event,
  // which the store's apps and videos can hold back for many seconds. A visitor who
  // scrolls, taps or types into it first, or a first screen that takes over
  // REVEAL_CAP_MS, shows it at once.
  useEffect(() => {
    const el = iframeRef.current;
    if (!el || loaded) return;
    let parsedAt = 0;
    let watch = null;
    let attached = null;
    const reveal = () => {
      setLoaded(true);
      readyRef.current?.(el);
    };
    const check = () => {
      let doc = null;
      try {
        doc = el.contentDocument;
      } catch {
        return;
      }
      if (!doc || doc.readyState === 'loading' || doc.URL === 'about:blank') return;
      if (!parsedAt && useZoom && frameWidthWrong(doc, width)) {
        setUseZoom(false);
      }
      if (!parsedAt) {
        parsedAt = performance.now();
        attached = doc.defaultView;
        watch = watchFirstScreen(doc);
        for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
          attached?.addEventListener(type, reveal, { capture: true, passive: true });
        }
      }
      if (watch?.drawn() || performance.now() - parsedAt > REVEAL_CAP_MS) reveal();
    };
    el.addEventListener('load', check);
    const timer = setInterval(check, 150);
    check();
    return () => {
      el.removeEventListener('load', check);
      clearInterval(timer);
      watch?.stop();
      for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
        try {
          attached?.removeEventListener(type, reveal, { capture: true });
        } catch {
          // The frame's window is gone
        }
      }
    };
  }, [hasFrame, loaded, useZoom, width]);

  useClientLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      const scale = box.clientWidth / width;
      if (scale > 0) setFit({ scale, height: Math.round(box.clientHeight / scale) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [width]);

  return (
    <div ref={boxRef} className={styles.live} data-loaded={loaded}>
      {showUnderlay && (
        <img
          className={styles.liveUnderlay}
          src={underlay}
          alt=""
          aria-hidden
          draggable={false}
        />
      )}
      <img
        ref={posterRef}
        className={styles.livePoster}
        src={side.fold}
        alt=""
        aria-hidden
        draggable={false}
        {...HIGH_PRIORITY}
        onLoad={settlePoster}
        onError={() => setPosterSettled(true)}
      />
      {hasFrame && (
        <iframe
          ref={el => {
            iframeRef.current = el;
            if (typeof frameRef === 'function') frameRef(el);
            else if (frameRef) frameRef.current = el;
          }}
          className={styles.liveFrame}
          src={liveSrc(handle)}
          // The takeover stops this page as soon as a close is asked for (and restores it
          // from here if the close is reversed): see stopEmbeddedPages
          data-stop-on-close={liveSrc(handle)}
          title={title}
          data-handle={handle}
          // Out of the Tab order until it shows: an invisible frame still on about:blank
          // (the store page not in yet) took focus and swallowed Esc, as it has no guard
          // to forward it to the demo
          tabIndex={loaded ? undefined : -1}
          width={width}
          height={fit.height}
          style={useZoom ? { zoom: fit.scale } : { transform: `scale(${fit.scale})` }}
        />
      )}
    </div>
  );
}

// One side's recording, or a placeholder when neither file loads. A failed <source> fires
// `error` on itself, not on the <video>: the last one failing means none could play.
function Recording({ clip, videoRef, failed, onError, onPlaying, onTimeUpdate }) {
  // Plays only while on screen, resuming where it paused
  useVideoInView(videoRef, { enabled: !failed });
  if (failed) return <Unavailable />;
  return (
    <video
      ref={videoRef}
      className={styles.video}
      muted
      playsInline
      loop
      preload="auto"
      onPlaying={onPlaying}
      onTimeUpdate={onTimeUpdate}
      onError={onError}
      aria-hidden
    >
      <source src={clip.mp4} type="video/mp4" />
      <source src={clip.webm} type="video/webm" onError={onError} />
    </video>
  );
}

// Over a live screen until the visitor scrolls: a mouse wheel on the laptop, a swipe on
// the phone. It lets every pointer through to the page under it.
function ScrollCue({ kind }) {
  return (
    <div className={styles.cue} data-scroll-cue={kind} aria-hidden>
      <span className={styles.cueIcon} data-kind={kind} />
      {kind === 'laptop' ? 'Scroll the page, it’s live' : 'Swipe to scroll'}
    </div>
  );
}

// active: false while the demo is still opening: the frames show each page's still first
// screen and no live page starts until the move has ended
export function PdpViewer({ active = true }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState('live');
  const [failed, setFailed] = useState({});
  // Unique per viewer: two can be mounted at once (mid-transition)
  const uid = useId();
  const stageId = `${uid}-stage`;
  const tabId = handle => `${uid}-tab-${handle}`;

  const tabRefs = useRef([]);
  const laptopLive = useRef(null);
  const phoneLive = useRef(null);
  const laptopVideo = useRef(null);
  const phoneVideo = useRef(null);
  // The laptop recording's last time, to tell when it loops
  const laptopTime = useRef(0);

  const page = casaPages[index];
  const next = casaPages[(index + 1) % casaPages.length];
  const prev = casaPages[(index - 1 + casaPages.length) % casaPages.length];
  const hintId = `${uid}-hint`;

  const select = useCallback((target, focus = false) => {
    const count = casaPages.length;
    const wrapped = (target + count) % count;
    setIndex(wrapped);
    if (focus) tabRefs.current[wrapped]?.focus();
  }, []);

  const handleKeyDown = event => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      select(index + 1, true);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      select(index - 1, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      select(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      select(casaPages.length - 1, true);
    }
  };

  // Once the first live page shows, fetch the other pages' first-screen stills and HTML
  // at low priority: switching then shows a sharp still at once and the page swaps in
  // from the HTTP cache (the theme's files are shared and cached by the first page)
  const warmed = useRef(null);
  useEffect(
    () => () => {
      warmed.current?.forEach(imgs => imgs.forEach(img => img.removeAttribute('src')));
    },
    []
  );
  // Warm one page (its two stills and its live HTML) when its tab is pointed at or
  // focused, not all of them at open: that queued ~1 MB of store pages behind the one
  // being looked at
  const warmUp = useCallback(
    item => {
      if (!warmed.current) warmed.current = new Map();
      if (warmed.current.has(item.handle)) return;
      const imgs = [item.desktop, item.mobile].map(side => {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'low';
        img.src = side.fold;
        return img;
      });
      warmed.current.set(item.handle, imgs);
      if (mode === 'live')
        fetch(liveSrc(item.handle), { priority: 'low' }).catch(() => {});
    },
    [mode]
  );

  // The phone's copy of a page starts once the laptop's first screen is up and the visitor reaches
  // for the demo (a pointer over it, a touch, a scroll, a key or focus in it). Both copies
  // run on this page's main thread, and booting the phone's while a visitor only watched
  // held it for 100-200 ms at a time for seconds. Until then the phone shows its still of
  // the same first screen. Once reached for, every page's phone starts with its laptop.
  // A pointer counts once it moves: one left resting where the demo opened does not.
  const [laptopLoaded, setLaptopLoaded] = useState(null);
  const [reached, setReached] = useState(false);
  const reach = useCallback(() => setReached(true), []);
  // A pointer that only rests where the demo opened (after the click that opened it) gets
  // boundary events and synthetic moves with no movement: those are not a reach
  const reachOnMove = useCallback(event => {
    if (event.movementX || event.movementY) setReached(true);
  }, []);
  const phoneStart = reached ? laptopLoaded : null;

  // The scroll cue: shown over the live screens once the laptop's page is up, until the
  // visitor scrolls, swipes or keys through either page. The devices alone read as a
  // picture; the cue (and one short dip of the page) says the page inside is real.
  const [readyHandle, setReadyHandle] = useState(null);
  const [explored, setExplored] = useState(false);
  const exploredRef = useRef(false);
  const peek = useRef({ done: false, timers: [] });
  const markExplored = useCallback(() => {
    if (exploredRef.current) return;
    exploredRef.current = true;
    setExplored(true);
    peek.current.timers.forEach(clearTimeout);
  }, []);
  useEffect(() => () => peek.current.timers.forEach(clearTimeout), []);

  // Once per viewer: the laptop page dips a little and comes back, and the phone follows
  // through the scroll sync. Skipped for reduced motion and once the visitor has scrolled.
  const peekAt = useCallback(win => {
    const state = peek.current;
    if (state.done || exploredRef.current) return;
    state.done = true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const go = top => {
      if (exploredRef.current) return;
      try {
        win.scrollTo({ top, behavior: 'smooth' });
      } catch {
        // The frame's window is gone
      }
    };
    state.timers.push(
      setTimeout(() => go(PEEK_PX), PEEK_DELAY_MS),
      setTimeout(() => go(0), PEEK_DELAY_MS + PEEK_HOLD_MS)
    );
  }, []);

  // Live mode: keep the two running pages at the same share of their length
  const liveSync = useRef({ busy: null, frame: 0 });
  const attachLive = useCallback(iframe => {
    if (iframe === laptopLive.current) {
      const handle = iframe.getAttribute('data-handle');
      // The peek waits for the load too: during it the theme's scripts hold the thread
      const startPhone = () => {
        if (iframe.contentWindow) peekAt(iframe.contentWindow);
      };
      let complete = false;
      try {
        complete = iframe.contentDocument?.readyState === 'complete';
      } catch {
        complete = true;
      }
      if (complete) startPhone();
      else iframe.addEventListener('load', startPhone, { once: true });
      setReadyHandle(handle);
      // Its first screen is up: a phone already reached for may start now
      setLaptopLoaded(handle);
    }
    const win = iframe?.contentWindow;
    if (!win || win.__casaSync) return;
    win.__casaSync = true;
    // The visitor's own input, not the sync's or the peek's scrolling
    for (const type of ['wheel', 'touchmove', 'keydown']) {
      win.addEventListener(type, markExplored, { passive: true });
    }
    win.addEventListener('pointermove', reachOnMove, { passive: true });
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
      win.addEventListener(type, reach, { passive: true, once: true });
    }
    const doc = () => win.document.scrollingElement;
    win.addEventListener(
      'scroll',
      () => {
        const state = liveSync.current;
        // The echo of our own write
        if (state.busy === win) {
          state.busy = null;
          return;
        }
        cancelAnimationFrame(state.frame);
        state.frame = requestAnimationFrame(() => {
          const other = [laptopLive.current, phoneLive.current].find(
            el => el && el.contentWindow !== win
          )?.contentWindow;
          const from = doc();
          const to = other?.document?.scrollingElement;
          if (!from || !to) return;
          const top = Math.round(ratioOf(from) * (to.scrollHeight - to.clientHeight));
          if (Math.abs(to.scrollTop - top) < 2) return;
          state.busy = other;
          other.scrollTo({ top, behavior: 'instant' });
        });
      },
      { passive: true }
    );
    // A page still loading grows under the sync (the phone's starts after the laptop's has
    // loaded): its offset then stands for a smaller share of its length, and the two drift.
    // When its height changes it takes the other page's share again.
    let height = 0;
    let follow = 0;
    try {
      new win.ResizeObserver(() => {
        const from = doc();
        if (!from || from.scrollHeight === height) return;
        height = from.scrollHeight;
        cancelAnimationFrame(follow);
        follow = requestAnimationFrame(() => {
          const other = [laptopLive.current, phoneLive.current].find(
            el => el && el.contentWindow !== win
          )?.contentWindow;
          const to = other?.document?.scrollingElement;
          if (!to || !(to.scrollHeight > to.clientHeight)) return;
          const top = Math.round(ratioOf(to) * (from.scrollHeight - from.clientHeight));
          if (Math.abs(from.scrollTop - top) < 2) return;
          liveSync.current.busy = win;
          win.scrollTo({ top, behavior: 'instant' });
        });
      }).observe(win.document.body);
    } catch {
      // The frame's window is gone, or has no ResizeObserver
    }
  }, [markExplored, peekAt, reach, reachOnMove]);

  useEffect(() => () => cancelAnimationFrame(liveSync.current.frame), []);

  // Line the second recording up with whichever one starts first
  const syncVideo = other => event => {
    const peer = other.current;
    if (peer && Math.abs(peer.currentTime - event.currentTarget.currentTime) > 0.1) {
      peer.currentTime = event.currentTarget.currentTime;
    }
  };

  // Clips of slightly different lengths drift apart as they loop: on each of the laptop
  // clip's time updates (~4 a second), pull the phone back when it strays, and on each loop
  const alignPhone = event => {
    const now = event.currentTarget.currentTime;
    const looped = now < laptopTime.current;
    laptopTime.current = now;
    const phone = phoneVideo.current;
    if (!phone || phone.seeking || phone.readyState < 2) return;
    // A shorter phone clip waits at its start for the laptop's loop
    if (!looped && Number.isFinite(phone.duration) && now >= phone.duration) return;
    if (looped || Math.abs(phone.currentTime - now) > MAX_DRIFT_S)
      phone.currentTime = now;
  };

  const fail = key => () => setFailed(prev => ({ ...prev, [key]: true }));

  const frames = [
    {
      kind: 'laptop',
      side: page.desktop,
      width: LAPTOP_WIDTH,
      liveRef: laptopLive,
      videoRef: laptopVideo,
      peerVideo: phoneVideo,
      label: `${page.name}, desktop`,
      failKey: `${page.handle}-desktop`,
      onTimeUpdate: alignPhone,
    },
    {
      kind: 'phone',
      side: page.mobile,
      width: PHONE_WIDTH,
      liveRef: phoneLive,
      videoRef: phoneVideo,
      peerVideo: laptopVideo,
      label: `${page.name}, mobile`,
      failKey: `${page.handle}-mobile`,
    },
  ];

  return (
    <div className={styles.viewer}>
      <div className={styles.controls}>
        <div className={styles.chips} role="tablist" aria-label="Product pages">
          {casaPages.map((item, i) => (
            <button
              key={item.handle}
              ref={el => (tabRefs.current[i] = el)}
              id={tabId(item.handle)}
              className={styles.chip}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-controls={stageId}
              tabIndex={i === index ? 0 : -1}
              onClick={() => select(i)}
              onPointerEnter={() => warmUp(item)}
              onFocus={() => warmUp(item)}
              onKeyDown={handleKeyDown}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className={styles.modes} role="group" aria-label="View">
          {MODES.map(([value, label, hint]) => (
            <button
              key={value}
              className={styles.mode}
              type="button"
              aria-pressed={mode === value}
              aria-describedby={mode === value ? hintId : undefined}
              title={hint}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className={styles.hint} id={hintId} aria-live="polite" data-mode-hint>
          {MODES.find(([value]) => value === mode)[2]}
        </p>
      </div>

      <div
        className={styles.stage}
        id={stageId}
        onPointerMove={reached ? undefined : reachOnMove}
        onPointerDown={reached ? undefined : reach}
        onWheel={reached ? undefined : reach}
        onFocus={reached ? undefined : reach}
        role="tabpanel"
        aria-labelledby={tabId(page.handle)}
        // The live frames are the panel's focusable content; videos have none
        tabIndex={mode === 'watch' ? 0 : undefined}
      >
        {frames.map(item => (
          <figure key={item.kind} className={styles.device} data-frame={item.kind}>
            <div className={styles.bezel}>
              <DeviceStatus kind={item.kind} />
              <div
                className={styles.screen}
                data-frame-screen
                data-mode={mode}
              >
                {mode === 'live' ? (
                  <LiveFrame
                    key={`${page.handle}-${item.kind}`}
                    side={item.side}
                    handle={page.handle}
                    width={item.width}
                    title={item.label}
                    frameRef={item.liveRef}
                    onReady={attachLive}
                    start={active && (item.kind === 'laptop' || phoneStart === page.handle)}
                    // The home page's devices open on the first page: their still is cached
                    underlay={index === 0 ? loops[`casa-${item.kind}`]?.poster : undefined}
                  />
                ) : (
                  <Recording
                    key={item.side.webm}
                    clip={item.side}
                    videoRef={item.videoRef}
                    failed={failed[`${item.failKey}-video`]}
                    onError={fail(`${item.failKey}-video`)}
                    onPlaying={syncVideo(item.peerVideo)}
                    onTimeUpdate={item.onTimeUpdate}
                  />
                )}
                {mode === 'live' && readyHandle === page.handle && !explored && (
                  <ScrollCue kind={item.kind} />
                )}
              </div>
            </div>
            {item.kind === 'laptop' && <div className={styles.base} aria-hidden />}
          </figure>
        ))}
      </div>

      {/* After the stage: Tab goes switch, then panel, then these */}
      {casaPages.length > 1 && (
        <>
          <button
            className={styles.arrow}
            data-side="prev"
            type="button"
            aria-label={`Previous product: ${prev.name}`}
            title={`Previous: ${prev.name}`}
            onClick={() => select(index - 1)}
            onPointerEnter={() => warmUp(prev)}
          >
            ‹
          </button>
          <button
            className={styles.arrow}
            data-side="next"
            type="button"
            aria-label={`Next product: ${next.name}`}
            title={`Next: ${next.name}`}
            onClick={() => select(index + 1)}
            onPointerEnter={() => warmUp(next)}
          >
            ›
          </button>
        </>
      )}

      <div className={styles.caption}>
        <h3 className={styles.name}>{page.name}</h3>
        <span className={styles.count} data-page-count>
          {index + 1} of {casaPages.length}
        </span>
        <a
          className={styles.link}
          href={page.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open on casadilumo.com ↗
        </a>
        {casaPages.length > 1 && (
          <button
            className={styles.nextPage}
            type="button"
            onClick={() => select(index + 1)}
            onPointerEnter={() => warmUp(next)}
          >
            Next: {next.name} →
          </button>
        )}
        {page.note != null && (
          <p className={styles.note} data-note>
            {page.note}
          </p>
        )}
      </div>
    </div>
  );
}

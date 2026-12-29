import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { casaPages, loops } from '~/media';
import { CASA_PRODUCT_PAGES } from '~/media-pages';
import styles from './pdp-viewer.module.css';
import { frameWidthWrong, frameZoomSupported } from '../frame-zoom';
import { DeviceStatus, SafariBar } from '../device-status';
import { DemoFilm } from '../film/demo-film';
import { films } from '../film/films';
import { matchPoints, matchTop, readSections } from './section-sync';
import { useVideoInView } from '~/hooks/useVideoInView';
import { useHydrated } from '~/hooks/useHydrated';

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
    'Live: the store page itself, running. Scroll it, tap the gallery, open the cart.',
  ],
  ['watch', 'Watch a tour', 'Recorded: a guided tour of each page, its photos, options, features and questions.'],
];

// The scroll cue's nudge: how far the page dips (a share of the screen's height), and when
const PEEK_SHARE = 0.3;
const PEEK_DELAY_MS = 700;
const PEEK_HOLD_MS = 900;
// The dip's return is a smooth scroll: it is over by this long after it starts
const PEEK_RETURN_MS = 1200;
// The live page starts once the visitor's own scrolling of its still has rested this long.
// It does not start by itself: the store's page is ~290 requests and 4 MB, so the demo
// opens on its stills and loads it only when the visitor reaches for it
const QUIET_MS = 500;
// Phones show one device at a time (see the device switch)
const PHONE_QUERY = '(max-width: 600px)';
// How long the scroll cue stays if the visitor does nothing
const CUE_MS = 9000;
// Scrolled this far down a page, the visitor is pointed to the next product
const END_SHARE = 0.8;
// The live page fades in over its still (liveFrame in the CSS); the still goes after that
const REVEAL_FADE_MS = 400;
// A product switch: the new page pushes the old one out of each screen, the phone a moment
// behind the laptop (the same times are in the CSS)
const SLIDE_MS = 320;
const SLIDE_LAG_MS = 40;
// The old page stays until the new one's still is decoded, but no longer than this
const SLIDE_WAIT_MS = 1500;

// The screen's placeholder while its first picture is on the way (a cold open can take
// several seconds): a pale skeleton and a label, so it never reads as a blank device
const Loading = () => (
  <div className={styles.loading} role="status" data-loading>
    <span className={styles.loadingLabel}>Loading store…</span>
  </div>
);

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
const LOW_PRIORITY = { fetchpriority: 'low' };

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

// The whole page as a picture: its screen-high bands (scripts/casa-tiles.mjs, the same the
// Watch tours are made from) stacked in a scroller. It is on top while the live page loads,
// so the page scrolls the moment the demo opens; the live page, kept at the same place
// underneath, takes over once it has drawn. Bands load as the scroll nears them; the first
// screen's still (already on screen as the poster) stands in for the first band.
function PageStill({ tiles, fold, width, scale, onElement, onScroll, onInput, onReady }) {
  const [reach, setReach] = useState(0);
  const elRef = useRef(null);
  // Load every band that starts within two screens below the one in view
  const want = top => {
    const viewport = (elRef.current?.clientHeight ?? 0) / scale || tiles[0]?.height || width;
    let start = 0;
    let count = 0;
    for (const tile of tiles) {
      if (start > top + 2 * viewport) break;
      start += tile.height;
      count += 1;
    }
    return count;
  };
  const loadUpTo = Math.max(reach, want(0));
  const sizes = `${Math.round(width * scale)}px`;
  const handleScroll = event => {
    const el = event.currentTarget;
    const count = want(el.scrollTop / scale);
    if (count > reach) setReach(count);
    onScroll?.(el);
  };
  return (
    <div
      ref={el => {
        elRef.current = el;
        onElement?.(el);
      }}
      className={styles.still}
      data-page-still
      onScroll={handleScroll}
      onWheel={onInput}
      onTouchMove={onInput}
      onPointerDown={onInput}
    >
      {tiles.map((tile, index) => (
        <div
          key={index}
          className={styles.band}
          style={{ aspectRatio: `${width} / ${tile.height}` }}
        >
          {index === 0 && <img className={styles.bandFold} src={fold} alt="" draggable={false} />}
          {index < loadUpTo && (
            <img
              className={styles.bandImage}
              srcSet={tile.srcs.map(item => `${item.src} ${item.width}w`).join(', ')}
              sizes={sizes}
              alt=""
              draggable={false}
              // Only the first band is on screen: the rest wait until the scroll nears them
              loading={index > 0 ? 'lazy' : undefined}
              decoding="async"
              {...(index > 0 ? LOW_PRIORITY : null)}
              onLoad={index === 1 ? onReady : undefined}
            />
          )}
        </div>
      ))}
    </div>
  );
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
  leaving = false,
  underlay,
  stillRef,
  onStillScroll,
  onInput,
  onStillReady,
}) {
  const boxRef = useRef(null);
  const ownStill = useRef(null);
  // Set once the live page is parsed: a tap on the still then shows it at once
  const revealRef = useRef(null);
  const posterRef = useRef(null);
  const [fit, setFit] = useState(null);
  const [loaded, setLoaded] = useState(false);
  // The live page has faded in: its still, opaque under it until then, can go
  const [faded, setFaded] = useState(false);
  const [useZoom, setUseZoom] = useState(zoomSupported);
  // The poster is on screen or failed, or waiting longer for it would only hold the page back
  const [posterSettled, setPosterSettled] = useState(false);
  const [showUnderlay, setShowUnderlay] = useState(false);
  // The poster has arrived (or failed): until then the screen says it is loading
  const [posterIn, setPosterIn] = useState(false);
  const iframeRef = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  // The live page starts once its poster is on screen: started together, the two compete
  // for the connection and the poster loses
  // A page on its way out keeps what it had, and starts nothing
  const startedRef = useRef(false);
  const hasFrame =
    fit != null && (leaving ? startedRef.current : start && posterSettled);
  startedRef.current = hasFrame;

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
      setPosterIn(true);
      settlePoster();
      return;
    }
    if (alreadyFetched(underlay)) setShowUnderlay(true);
    const timer = setTimeout(() => setPosterSettled(true), POSTER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [settlePoster, underlay]);

  // The live page, still hidden, follows the still the visitor is scrolling, so it shows
  // at the same place. Both are the page at its own width: one scale converts them.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const followStill = useCallback(() => {
    const still = ownStill.current;
    const win = iframeRef.current?.contentWindow;
    const scale = fitRef.current?.scale;
    if (!still || !win || !scale) return;
    try {
      const top = Math.round(still.scrollTop / scale);
      if (Math.abs(win.scrollY - top) >= 2) win.scrollTo({ top, behavior: 'instant' });
    } catch {
      // The frame's window is gone
    }
  }, []);

  // A visitor who scrolls during the fade moves both pictures of the page, not one over
  // the other
  const fadingStill = useRef(null);
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => setFaded(true), REVEAL_FADE_MS);
    const win = iframeRef.current?.contentWindow;
    const follow = () => {
      if (fadingStill.current && fitRef.current)
        fadingStill.current.scrollTop = win.scrollY * fitRef.current.scale;
    };
    win?.addEventListener('scroll', follow, { passive: true });
    return () => {
      clearTimeout(timer);
      win?.removeEventListener('scroll', follow);
    };
  }, [loaded]);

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
      followStill();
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
      revealRef.current = reveal;
      followStill();
      if (watch?.drawn() || performance.now() - parsedAt > REVEAL_CAP_MS) reveal();
    };
    el.addEventListener('load', check);
    const timer = setInterval(check, 150);
    check();
    return () => {
      revealRef.current = null;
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
  }, [hasFrame, loaded, useZoom, width, followStill]);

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
        data-fold
        src={side.fold}
        alt=""
        aria-hidden
        draggable={false}
        {...HIGH_PRIORITY}
        onLoad={() => {
          setPosterIn(true);
          settlePoster();
        }}
        onError={() => {
          setPosterIn(true);
          setPosterSettled(true);
        }}
      />
      {!posterIn && !showUnderlay && <Loading />}
      {!faded && fit != null && side.tiles?.length > 0 && (
        <PageStill
          tiles={side.tiles}
          fold={side.fold}
          width={width}
          scale={fit.scale}
          onElement={el => {
            fadingStill.current = el;
            // Once the live page shows, it is the one that scrolls
            ownStill.current = loaded ? null : el;
            if (stillRef) stillRef.current = ownStill.current;
          }}
          onScroll={el => {
            if (loaded) return;
            followStill();
            onStillScroll?.(el);
          }}
          onInput={event => {
            onInput?.();
            // A tap means the page itself (its gallery, its cart): show it if it can
            if (event.type === 'pointerdown') revealRef.current?.();
          }}
          onReady={onStillReady}
        />
      )}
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
  const own = useRef(null);
  // Plays only while on screen, resuming where it paused
  useVideoInView(own, { enabled: !failed });
  // Its poster or its first frame is in
  const [ready, setReady] = useState(false);
  if (failed) return <Unavailable />;
  return (
    <>
      {/* The poster's own load has no event on the video: this copy of it reports it */}
      <img
        className={styles.livePoster}
        data-fold
        src={clip.fold}
        alt=""
        aria-hidden
        draggable={false}
        onLoad={() => setReady(true)}
      />
      <video
        ref={el => {
          own.current = el;
          if (videoRef) videoRef.current = el;
        }}
        className={styles.video}
        muted
        playsInline
        loop
        preload="auto"
        // The page's first screen stands in until the first frame is decoded (a recording
        // caught mid-decode showed half a screen of white)
        poster={clip.fold}
        onLoadedData={() => setReady(true)}
        onPlaying={onPlaying}
        onTimeUpdate={onTimeUpdate}
        onError={onError}
        aria-hidden
      >
        <source src={clip.mp4} type="video/mp4" />
        <source src={clip.webm} type="video/webm" onError={onError} />
      </video>
      {!ready && <Loading />}
    </>
  );
}

// Over a live screen until the visitor scrolls: a mouse wheel on the laptop, a swipe on
// the phone. It lets every pointer through to the page under it.
function ScrollCue({ kind, single, onDone }) {
  // Gone after a while even if nobody scrolls: it must never sit over the page for good
  useEffect(() => {
    const timer = setTimeout(onDone, CUE_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  let text = 'Scroll the page, it’s live';
  if (kind === 'phone') text = 'Swipe the phone page';
  else if (!single) text = 'Scroll the laptop page';
  return (
    <div className={styles.cue} data-scroll-cue={kind} aria-hidden>
      <span className={styles.cueIcon} data-kind={kind} />
      {text}
    </div>
  );
}

// active: false while the demo is still opening: the frames show each page's still first
// screen and no live page starts until the move has ended
// film: useFilm's, for the film that plays on the laptop before the pages; none in a viewer without one
export function PdpViewer({ active = true, film = null }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState('live');
  const [failed, setFailed] = useState({});
  // Unique per viewer: two can be mounted at once (mid-transition)
  const uid = useId();
  const stageId = `${uid}-stage`;
  const tabId = handle => `${uid}-tab-${handle}`;

  // Phones show one device at a time: the phone, with a switch to the laptop. The laptop's
  // 1440 px page drawn ~285 px wide is unreadable, and two devices stacked ran below the fold
  // Read at once, not in an effect: a first render with both devices fetched the laptop's
  // images on a phone
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches
  );
  const [device, setDevice] = useState('phone');
  // The visitor has used the device switch: the device fades in (not when the demo opens)
  const [turned, setTurned] = useState(false);
  useClientLayoutEffect(() => {
    const query = window.matchMedia?.(PHONE_QUERY);
    if (!query) return;
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener?.('change', sync);
    return () => query.removeEventListener?.('change', sync);
  }, []);
  // The prerendered page can't know the screen, so it and the hydrating render draw no
  // devices; the render right after hydration draws the right ones (no laptop images on phones)
  const hydrated = useHydrated();
  const single = hydrated && narrow;
  const lead = single && device === 'phone' ? 'phone' : 'laptop';
  // A film plays on the laptop, also where one device shows at a time
  const filmOpen = Boolean(film?.open);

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

  // Whether the visitor has moved to another product yet: until then the next arrow asks
  const [switched, setSwitched] = useState(false);
  // The page on its way out of the screens: { index, dir, moving }. It holds still until the
  // new page's still is decoded, then the two slide by one screen (dir: 1 = to the left).
  const [leaving, setLeaving] = useState(null);
  const select = useCallback(
    (target, focus = false) => {
      const count = casaPages.length;
      const wrapped = (target + count) % count;
      if (wrapped !== index) {
        const dir = Math.sign(target - index);
        setLeaving(last => {
          // Picked again while the old page still holds: that is the page on the screens
          const from = last && !last.moving ? last.index : index;
          return from === wrapped ? null : { index: from, dir, moving: false };
        });
      }
      setIndex(wrapped);
      setSwitched(true);
      if (focus) tabRefs.current[wrapped]?.focus();
    },
    [index]
  );
  const stageRef = useRef(null);
  useEffect(() => {
    if (!leaving) return;
    if (leaving.moving) {
      const timer = setTimeout(() => setLeaving(null), SLIDE_MS + SLIDE_LAG_MS);
      return () => clearTimeout(timer);
    }
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setLeaving(still ? null : { ...leaving, moving: true });
    };
    const folds = [...stageRef.current.querySelectorAll('[data-slide="in"] img[data-fold]')];
    // A still that fails has nothing to wait for
    Promise.all(folds.map(img => img.decode?.().catch(() => {}))).then(go);
    const timer = setTimeout(go, SLIDE_WAIT_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [leaving, index]);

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
      // Only the screens shown: a phone never draws the laptop's still
      const sides = single
        ? [device === 'phone' ? item.mobile : item.desktop]
        : [item.desktop, item.mobile];
      const imgs = sides.map(side => {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'low';
        img.src = side.fold;
        return img;
      });
      warmed.current.set(item.handle, imgs);
      // The store's page is fetched only once the visitor has asked for live pages
      if (mode === 'live' && laptopGoRef.current)
        fetch(liveSrc(item.handle), { priority: 'low' }).catch(() => {});
    },
    [mode, single, device]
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

  // The scroll cue: shown over the live screens from the moment the demo opens (the page's
  // still scrolls at once) until the visitor scrolls, swipes or taps either page. The
  // devices alone read as a picture; the cue and one short dip of the page say it scrolls.
  const [explored, setExplored] = useState(false);
  const exploredRef = useRef(false);
  const peek = useRef({ done: false, timers: [] });
  // The laptop's live page waits until the opening motion is over. Parsing the store page
  // (1.1 MB, about 5,700 elements, 140 scripts) runs on this page's main thread: in WebKit
  // it held the thread for 230-360 ms, which stopped the peek's dip mid-scroll. Its still
  // scrolls in the meantime, so the visitor loses nothing.
  const [laptopGo, setLaptopGo] = useState(false);
  const quietTimer = useRef(0);
  const goLaptop = useCallback(() => {
    clearTimeout(quietTimer.current);
    setLaptopGo(true);
  }, []);
  // The visitor is scrolling the still: start once that rests
  const startWhenQuiet = useCallback(() => {
    clearTimeout(quietTimer.current);
    quietTimer.current = setTimeout(goLaptop, QUIET_MS);
  }, [goLaptop]);
  useEffect(() => () => clearTimeout(quietTimer.current), []);
  const laptopGoRef = useRef(false);
  laptopGoRef.current = laptopGo;
  const [cueDone, setCueDone] = useState(false);
  const hideCue = useCallback(() => setCueDone(true), []);

  const markExplored = useCallback(() => {
    if (!laptopGoRef.current) startWhenQuiet();
    if (exploredRef.current) return;
    exploredRef.current = true;
    setExplored(true);
    peek.current.timers.forEach(clearTimeout);
    // The dip is cancelled: pages that grow may re-align at once
    liveSync.current.holdUntil = 0;
  }, [startWhenQuiet]);
  useEffect(() => () => peek.current.timers.forEach(clearTimeout), []);

  // Each frame's page scrolls in one of two places: its still while that shows, then the
  // live page. These give whichever is in front.
  const laptopStill = useRef(null);
  const phoneStill = useRef(null);
  const scrollerOf = useCallback(kind => {
    const still = (kind === 'laptop' ? laptopStill : phoneStill).current;
    if (still) return { el: still, target: still };
    try {
      const win = (kind === 'laptop' ? laptopLive : phoneLive).current?.contentWindow;
      const el = win?.document?.scrollingElement;
      return el ? { el, target: win } : null;
    } catch {
      return null;
    }
  }, []);

  // Once per viewer, as soon as the laptop's page can scroll: it dips a little and comes
  // back, and the phone follows through the scroll sync. Skipped for reduced motion and
  // once the visitor has scrolled.
  const [peekReady, setPeekReady] = useState(false);
  const requestPeek = useCallback(() => setPeekReady(true), []);
  useEffect(() => {
    const state = peek.current;
    if (!active || mode !== 'live' || !peekReady || state.done || exploredRef.current) return;
    state.done = true;
    // No dip for reduced motion, nor on a touch screen: it loaded the laptop already scrolled
    // part way down
    if (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      window.matchMedia?.('(pointer: coarse)').matches
    ) {
      return;
    }
    // The dip and its return move the laptop's page, and the phone follows through the
    // sync: animated on its own, the phone's return pulled back a visitor's scroll made
    // during it. The settle puts both at the top, as either may have swapped from its still
    // to its live page in between.
    const go = (share, kinds, behavior = 'smooth') => {
      if (exploredRef.current) return;
      for (const kind of kinds) {
        const scroller = scrollerOf(kind);
        if (!scroller) continue;
        const top = Math.round(scroller.el.clientHeight * share);
        if (behavior === 'instant' && Math.abs(scroller.el.scrollTop - top) < 2) continue;
        try {
          scroller.target.scrollTo({ top, behavior });
        } catch {
          // The frame's window is gone
        }
      }
    };
    // A page still loading re-aligns itself to the other one as it grows (attachLive):
    // mid-dip that pulled it back down, so it waits until the dip is over
    liveSync.current.holdUntil =
      performance.now() + PEEK_DELAY_MS + PEEK_HOLD_MS + PEEK_RETURN_MS;
    state.timers.push(
      setTimeout(() => go(PEEK_SHARE, [lead]), PEEK_DELAY_MS),
      setTimeout(() => go(0, [lead]), PEEK_DELAY_MS + PEEK_HOLD_MS),
      setTimeout(
        () => go(0, ['laptop', 'phone'], 'instant'),
        PEEK_DELAY_MS + PEEK_HOLD_MS + PEEK_RETURN_MS
      )
    );
  }, [active, mode, peekReady, scrollerOf, lead]);

  // Near the end of a page, the next arrow and the Next button ask, even if the visitor's
  // own input was never seen
  const [endHandle, setEndHandle] = useState(null);
  const pageHandle = useRef(page.handle);
  pageHandle.current = page.handle;

  // Keep the two pages at the same part of the same section, or, while either is still a
  // picture, at the same share of their length
  const liveSync = useRef({ busy: null, frame: 0 });
  // The sections' places on the two pages, read again only when either page's size changes
  const matched = useRef({ key: '', points: null });
  const matchedTop = useCallback((kind, from, to) => {
    // A still is a picture: it has no sections
    if (from.target === from.el || to.target === to.el) return null;
    const key = [pageHandle.current, kind, from.el, to.el]
      .map(item => (typeof item === 'string' ? item : `${item.scrollHeight}/${item.clientHeight}`))
      .join(' ');
    if (matched.current.key !== key) {
      let points = null;
      try {
        points = matchPoints(readSections(from.target), readSections(to.target));
      } catch {
        // A frame's window is gone
      }
      matched.current = { key, points };
    }
    return matched.current.points && matchTop(matched.current.points, from.el.scrollTop);
  }, []);
  const syncFrom = useCallback(
    kind => {
      const from = scrollerOf(kind);
      if (!from) return;
      const ratio = ratioOf(from.el);
      if (ratio >= END_SHARE) setEndHandle(pageHandle.current);
      const other = scrollerOf(kind === 'laptop' ? 'phone' : 'laptop');
      if (!other) return;
      const top = Math.round(
        matchedTop(kind, from, other) ??
          ratio * (other.el.scrollHeight - other.el.clientHeight)
      );
      if (Math.abs(other.el.scrollTop - top) < 2) return;
      liveSync.current.busy = { target: other.target, top };
      other.target.scrollTo({ top, behavior: 'instant' });
    },
    [matchedTop, scrollerOf]
  );
  // A scroll of `source` (a still or a live page's window) whose page is `el`
  const onScrolled = useCallback(
    (kind, source, el) => {
      const state = liveSync.current;
      // A page on its way out leads nothing
      if (scrollerOf(kind)?.target !== source) return;
      // The echo of our own write. Matched by place too: a write the page clamped fires no
      // scroll, and a stale mark swallowed the visitor's next real one.
      if (state.busy?.target === source) {
        const { top } = state.busy;
        state.busy = null;
        const at = el()?.scrollTop;
        if (at == null || Math.abs(at - top) < 2) return;
      }
      // A real scroll, not our echo: this page leads, and the other follows it
      state.leader = kind;
      cancelAnimationFrame(state.frame);
      state.frame = requestAnimationFrame(() => {
        syncFrom(kind);
      });
    },
    [scrollerOf, syncFrom]
  );

  const attachLive = useCallback(iframe => {
    const kind = iframe === laptopLive.current ? 'laptop' : 'phone';
    if (kind === 'laptop') {
      const handle = iframe.getAttribute('data-handle');
      // The phone's page waits for the load: during it the theme's scripts hold the thread
      const startPhone = () => {
        requestPeek();
      };
      let complete = false;
      try {
        complete = iframe.contentDocument?.readyState === 'complete';
      } catch {
        complete = true;
      }
      if (complete) startPhone();
      else iframe.addEventListener('load', startPhone, { once: true });
      // Its first screen is up: a phone already reached for may start now
      setLaptopLoaded(handle);
    }
    const win = iframe?.contentWindow;
    if (!win || win.__casaSync) return;
    win.__casaSync = true;
    // The visitor's own input, not the sync's or the peek's scrolling
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) {
      win.addEventListener(type, markExplored, { passive: true });
    }
    win.addEventListener('pointermove', reachOnMove, { passive: true });
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
      win.addEventListener(type, reach, { passive: true, once: true });
    }
    const doc = () => win.document.scrollingElement;
    win.addEventListener('scroll', () => onScrolled(kind, win, doc), { passive: true });
    // A page still loading grows under the sync (the phone's starts after the laptop's has
    // loaded): its offset then stands for a smaller share of its length, and the two drift.
    // When its height changes it takes the other page's share again.
    let height = 0;
    let follow = 0;
    let held = 0;
    const realign = () => {
      const from = doc();
      if (!from || from.scrollHeight === height) return;
      if (scrollerOf(kind)?.target !== win) return;
      // Mid-dip: try again once it is over. Dropped instead, growth that stopped during the
      // dip was never matched, and the two pages stayed apart.
      const wait = (liveSync.current.holdUntil ?? 0) - performance.now();
      if (wait > 0) {
        clearTimeout(held);
        held = setTimeout(realign, wait);
        return;
      }
      height = from.scrollHeight;
      cancelAnimationFrame(follow);
      follow = requestAnimationFrame(() => {
        // The page the visitor scrolled stays where they put it: the other one follows its
        // new share. Taking the other's share instead pulled it back while the other one
        // had not caught up yet.
        const other = kind === 'laptop' ? 'phone' : 'laptop';
        syncFrom(liveSync.current.leader === kind ? kind : other);
      });
    };
    // It takes over from its still at the same place, which the sync put at a share of the
    // length: once it is the page that scrolls, it moves to the other page's section
    requestAnimationFrame(() => {
      const { leader } = liveSync.current;
      if (leader && leader !== kind && scrollerOf(kind)?.target === win) syncFrom(leader);
    });
    try {
      new win.ResizeObserver(realign).observe(win.document.body);
    } catch {
      // The frame's window is gone, or has no ResizeObserver
    }
  }, [markExplored, onScrolled, reach, reachOnMove, requestPeek, scrollerOf, syncFrom]);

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

  // The next arrow (and the caption's Next button) pulse once the visitor has explored
  // this page, until they move to another one
  const nudgeNext =
    !switched && casaPages.length > 1 && (explored || endHandle === page.handle);

  const frames = [
    {
      kind: 'laptop',
      side: 'desktop',
      width: LAPTOP_WIDTH,
      liveRef: laptopLive,
      stillRef: laptopStill,
      videoRef: laptopVideo,
      peerVideo: phoneVideo,
      onTimeUpdate: alignPhone,
    },
    {
      kind: 'phone',
      side: 'mobile',
      width: PHONE_WIDTH,
      liveRef: phoneLive,
      stillRef: phoneStill,
      videoRef: phoneVideo,
      peerVideo: laptopVideo,
    },
  ];

  const showing = filmOpen ? 'laptop' : device;
  const shown = !hydrated ? [] : single ? frames.filter(item => item.kind === showing) : frames;

  // One page in one device's screen. On its way out it is only looked at: nothing follows
  // it, and it no longer stands for the device
  const pageScreen = (item, shownPage, out = false) => {
    const side = shownPage[item.side];
    const label = `${shownPage.name}, ${item.side}`;
    const failKey = `${shownPage.handle}-${item.side}-video`;
    if (mode !== 'live') {
      return (
        <Recording
          clip={side}
          videoRef={out ? undefined : item.videoRef}
          failed={failed[failKey]}
          onError={fail(failKey)}
          onPlaying={out ? undefined : syncVideo(item.peerVideo)}
          onTimeUpdate={out ? undefined : item.onTimeUpdate}
        />
      );
    }
    return (
      <LiveFrame
        side={side}
        handle={shownPage.handle}
        width={item.width}
        title={label}
        leaving={out}
        frameRef={out ? undefined : item.liveRef}
        onReady={out ? undefined : attachLive}
        stillRef={out ? undefined : item.stillRef}
        onStillScroll={el => {
          // A visitor's fling keeps scrolling after the finger lifts
          if (exploredRef.current && !laptopGo) startWhenQuiet();
          onScrolled(item.kind, el, () => el);
        }}
        onInput={markExplored}
        onStillReady={item.kind === lead ? requestPeek : undefined}
        start={
          active &&
          // One store page at a time: the new one starts when the old one is gone
          !leaving &&
          (item.kind === 'laptop' || single ? laptopGo : phoneStart === shownPage.handle)
        }
        // The home page's devices open on the first page: their still is cached
        underlay={
          shownPage === casaPages[0] ? loops[`casa-${item.kind}`]?.poster : undefined
        }
      />
    );
  };

  return (
    <div className={styles.viewer} data-single={single || undefined}>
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
        {CASA_PRODUCT_PAGES > casaPages.length && (
          // Beside the tabs, not one of them: the rest of the store's product pages
          <a
            className={styles.more}
            href="https://casadilumo.com/collections/all"
            target="_blank"
            rel="noopener noreferrer"
          >
            +{CASA_PRODUCT_PAGES - casaPages.length} more product pages on the store
          </a>
        )}
        <div className={styles.modes} role="group" aria-label="View">
          {MODES.map(([value, label, hint]) => (
            <button
              key={value}
              className={styles.mode}
              type="button"
              aria-pressed={mode === value && !filmOpen}
              aria-describedby={mode === value ? hintId : undefined}
              title={hint}
              onClick={() => {
                film?.end();
                setMode(value);
                setLeaving(null);
                // Picking the live view (also when it is already the one shown) is
                // asking for the real page: it starts loading now
                if (value === 'live') goLaptop();
              }}
            >
              {label}
            </button>
          ))}
          {film && (
            <button className={styles.mode} type="button" aria-pressed={filmOpen} onClick={film.start}>
              Film
            </button>
          )}
        </div>
        {single && !filmOpen && (
          <div className={styles.modes} role="group" aria-label="Device" data-device-switch>
            {['phone', 'laptop'].map(value => (
              <button
                key={value}
                className={styles.mode}
                type="button"
                aria-pressed={device === value}
                onClick={() => {
                  if (value === device) return;
                  setDevice(value);
                  setLeaving(null);
                  setTurned(true);
                }}
              >
                {value === 'phone' ? 'Phone' : 'Laptop'}
              </button>
            ))}
          </div>
        )}
        <p className={styles.hint} id={hintId} aria-live="polite" data-mode-hint>
          {MODES.find(([value]) => value === mode)[2]}
        </p>
      </div>

      <div
        className={styles.stage}
        id={stageId}
        ref={stageRef}
        data-turned={turned || undefined}
        onPointerMove={reached ? undefined : reachOnMove}
        onPointerDown={reached ? undefined : reach}
        onWheel={reached ? undefined : reach}
        onFocus={reached ? undefined : reach}
        role="tabpanel"
        aria-labelledby={tabId(page.handle)}
        // The live frames are the panel's focusable content; videos have none
        tabIndex={mode === 'watch' ? 0 : undefined}
      >
        {shown.map(item => (
          <figure key={item.kind} className={styles.device} data-frame={item.kind}>
            <div className={styles.bezel}>
              <DeviceStatus kind={item.kind} />
              <div
                className={styles.screen}
                data-frame-screen
                data-mode={mode}
              >
                {leaving && (
                  <div
                    key={casaPages[leaving.index].handle}
                    className={styles.layer}
                    data-slide="out"
                    data-moving={leaving.moving || undefined}
                    style={{ '--dir': leaving.dir }}
                    aria-hidden
                  >
                    {pageScreen(item, casaPages[leaving.index], true)}
                  </div>
                )}
                <div
                  key={page.handle}
                  className={styles.layer}
                  data-slide={leaving ? 'in' : undefined}
                  data-moving={leaving?.moving || undefined}
                  style={leaving ? { '--dir': leaving.dir } : undefined}
                >
                  {/* A phone never fetches the laptop's page only to lay the film over it */}
                  {!(single && filmOpen) && pageScreen(item, page)}
                </div>
                {mode === 'live' && active && !explored && !cueDone && (
                  <ScrollCue kind={item.kind} single={single} onDone={hideCue} />
                )}
                {film && item.kind === 'laptop' && (
                  <DemoFilm film={films.casa} title="Casa Di Lumo" open={filmOpen} onDone={film.end} />
                )}
              </div>
              {item.kind === 'phone' && <SafariBar host="casadilumo.com" />}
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
            data-attention={nudgeNext || undefined}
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
          className={styles.cta}
          href={page.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open on casadilumo.com
        </a>
        {casaPages.length > 1 && (
          <button
            className={styles.nextPage}
            data-attention={nudgeNext || undefined}
            type="button"
            onClick={() => select(index + 1)}
            onPointerEnter={() => warmUp(next)}
          >
            Next: {next.name}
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

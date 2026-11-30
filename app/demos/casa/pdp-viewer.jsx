import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { casaPages } from '~/media';
import styles from './pdp-viewer.module.css';

const LAPTOP_WIDTH = 1440;
const PHONE_WIDTH = 390;

const ratioOf = el => {
  const max = el.scrollHeight - el.clientHeight;
  return max > 0 ? el.scrollTop / max : 0;
};

// The desktop captures come in 1440 and 720 px. Below 768 px (the stacked layout) the
// laptop screen is ~350 px wide, so a phone always gets the 720 px copy, whatever its
// pixel ratio: a ~16 MP capture decodes to ~64 MB. Wider, the screen is
// min(58vh, (100vw - 140px) / 2.15, 620px) x 1.6 wide (the stage's --h), and srcset picks.
const NARROW = '(max-width: 767px)';
const LAPTOP_SIZES = 'min(92.8vh, calc((100vw - 140px) * 0.744), 992px)';

const captureSources = side =>
  side.captureSmall
    ? { srcSet: `${side.captureSmall} 720w, ${side.capture} ${LAPTOP_WIDTH}w`, sizes: LAPTOP_SIZES }
    : null;

// Full-page capture of one side of a page, or a placeholder when it fails to load
function Capture({ side, width, alt, failed, onError }) {
  if (failed) {
    return <p className={styles.unavailable}>Preview unavailable</p>;
  }
  const sources = captureSources(side);
  const img = (
    <img
      className={styles.capture}
      src={side.capture}
      srcSet={sources?.srcSet}
      sizes={sources?.sizes}
      width={width}
      height={side.captureHeight || undefined}
      alt={alt}
      loading="eager"
      decoding="async"
      draggable={false}
      onError={onError}
    />
  );
  if (!sources) return img;
  return (
    <picture>
      <source media={NARROW} srcSet={side.captureSmall} />
      {img}
    </picture>
  );
}

// Downloads a capture into the HTTP cache, choosing the file the <picture> above would
function prefetchCapture(side) {
  const img = new Image();
  img.decoding = 'async';
  const sources = captureSources(side);
  if (sources && window.matchMedia(NARROW).matches) {
    img.src = side.captureSmall;
  } else if (sources) {
    img.sizes = sources.sizes;
    img.srcset = sources.srcSet;
  } else {
    img.src = side.capture;
  }
  return img;
}

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The page's own HTML, saved by scripts/snapshot-casa.mjs: the store refuses to be framed
const liveSrc = handle => `${import.meta.env.BASE_URL ?? '/'}casa-live/${handle}.html`;

// The real product page, running at its own width (1440 or 390 CSS px) and scaled to fit
// the screen, so the theme's animations, galleries and scroll effects all work. The
// capture stays underneath until the page has painted.
function LiveFrame({ side, handle, width, title, frameRef, onReady }) {
  const boxRef = useRef(null);
  const [fit, setFit] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const iframeRef = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  // Ready once the frame's document is parsed, not fully loaded: opened over the home page,
  // the page's videos hold the connections and the load event can take many seconds
  useEffect(() => {
    const el = iframeRef.current;
    if (!el || loaded) return;
    const check = () => {
      let doc = null;
      try {
        doc = el.contentDocument;
      } catch {
        return;
      }
      if (!doc || doc.readyState === 'loading' || doc.URL === 'about:blank') return;
      setLoaded(true);
      readyRef.current?.(el);
    };
    el.addEventListener('load', check);
    const timer = setInterval(check, 250);
    check();
    return () => {
      el.removeEventListener('load', check);
      clearInterval(timer);
    };
  }, [fit != null, loaded]);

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
      <img
        className={styles.livePoster}
        src={side.captureSmall ?? side.capture}
        alt=""
        aria-hidden
        draggable={false}
      />
      {fit && (
        <iframe
          ref={el => {
            iframeRef.current = el;
            if (typeof frameRef === 'function') frameRef(el);
            else if (frameRef) frameRef.current = el;
          }}
          className={styles.liveFrame}
          src={liveSrc(handle)}
          title={title}
          width={width}
          height={fit.height}
          style={{ transform: `scale(${fit.scale})` }}
        />
      )}
    </div>
  );
}

function Recording({ clip, videoRef, onPlaying }) {
  return (
    <video
      ref={videoRef}
      className={styles.video}
      muted
      playsInline
      loop
      autoPlay
      preload="auto"
      onPlaying={onPlaying}
      aria-hidden
    >
      <source src={clip.mp4} type="video/mp4" />
      <source src={clip.webm} type="video/webm" />
    </video>
  );
}

export function PdpViewer() {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState('live');
  const [failed, setFailed] = useState({});

  const tabRefs = useRef([]);
  const laptopRef = useRef(null);
  const phoneRef = useRef(null);
  const laptopLive = useRef(null);
  const phoneLive = useRef(null);
  const laptopVideo = useRef(null);
  const phoneVideo = useRef(null);
  // Scroll sync: the frame the user moved, the pending frame, and the write we expect back
  const source = useRef(null);
  const frame = useRef(0);
  const syncing = useRef(null);

  const page = casaPages[index];
  const next = casaPages[(index + 1) % casaPages.length];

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

  // A new page starts at the top of both frames
  useEffect(() => {
    syncing.current = null;
    for (const el of [laptopRef.current, phoneRef.current]) {
      if (el) el.scrollTop = 0;
    }
  }, [index, mode]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Live mode: keep the two running pages at the same share of their length
  const liveSync = useRef({ busy: null, frame: 0 });
  const attachLive = useCallback(iframe => {
    const win = iframe?.contentWindow;
    if (!win || win.__casaSync) return;
    win.__casaSync = true;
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
  }, []);

  useEffect(() => () => cancelAnimationFrame(liveSync.current.frame), []);

  // Fetch the next page's captures so switching feels instant. A detached Image downloads
  // into the HTTP cache without being decoded; hidden <img> tags kept two more ~16 MP
  // bitmaps alive and cost a long task on every frame of the home scene behind the sheet.
  useEffect(() => {
    if (mode !== 'scroll' || next === page) return;
    const images = [next.desktop, next.mobile].map(prefetchCapture);
    return () =>
      images.forEach(img => {
        img.removeAttribute('srcset');
        img.removeAttribute('src');
      });
  }, [mode, next, page]);

  const handleScroll = event => {
    const el = event.currentTarget;
    // This event is the echo of our own write to this frame: drop it
    if (syncing.current?.el === el && Math.abs(el.scrollTop - syncing.current.top) < 2) {
      syncing.current = null;
      return;
    }
    source.current = el;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const from = source.current;
      const to = from === laptopRef.current ? phoneRef.current : laptopRef.current;
      if (!from || !to) return;
      const top = Math.round(ratioOf(from) * (to.scrollHeight - to.clientHeight));
      if (Math.abs(to.scrollTop - top) < 1) return;
      syncing.current = { el: to, top };
      to.scrollTop = top;
    });
  };

  // Line the second recording up with whichever one starts first
  const syncVideo = other => event => {
    const peer = other.current;
    if (peer && Math.abs(peer.currentTime - event.currentTarget.currentTime) > 0.1) {
      peer.currentTime = event.currentTarget.currentTime;
    }
  };

  const fail = key => () => setFailed(prev => ({ ...prev, [key]: true }));

  const frames = [
    {
      kind: 'laptop',
      side: page.desktop,
      width: LAPTOP_WIDTH,
      scrollRef: laptopRef,
      liveRef: laptopLive,
      videoRef: laptopVideo,
      peerVideo: phoneVideo,
      label: `${page.name}, desktop`,
      failKey: `${page.handle}-desktop`,
    },
    {
      kind: 'phone',
      side: page.mobile,
      width: PHONE_WIDTH,
      scrollRef: phoneRef,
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
              id={`casa-tab-${item.handle}`}
              className={styles.chip}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-controls="casa-stage"
              tabIndex={i === index ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={handleKeyDown}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className={styles.modes} role="group" aria-label="View">
          {[
            ['live', 'Live'],
            ['scroll', 'Snapshot'],
            ['watch', 'Watch'],
          ].map(([value, label]) => (
            <button
              key={value}
              className={styles.mode}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={styles.stage}
        id="casa-stage"
        role="tabpanel"
        aria-labelledby={`casa-tab-${page.handle}`}
      >
        {frames.map(item => (
          <figure key={item.kind} className={styles.device} data-frame={item.kind}>
            <div className={styles.bezel}>
              <div
                className={styles.screen}
                data-mode={mode}
                ref={mode === 'scroll' ? item.scrollRef : undefined}
                data-scroller={mode === 'scroll' ? '' : undefined}
                onScroll={mode === 'scroll' ? handleScroll : undefined}
                tabIndex={mode === 'scroll' ? 0 : undefined}
                aria-label={mode === 'scroll' ? item.label : undefined}
                role={mode === 'scroll' ? 'region' : undefined}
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
                  />
                ) : mode === 'scroll' ? (
                  <Capture
                    key={item.side.capture}
                    side={item.side}
                    width={item.width}
                    alt={item.label}
                    failed={failed[item.failKey]}
                    onError={fail(item.failKey)}
                  />
                ) : (
                  <Recording
                    key={item.side.webm}
                    clip={item.side}
                    videoRef={item.videoRef}
                    onPlaying={syncVideo(item.peerVideo)}
                  />
                )}
              </div>
            </div>
            {item.kind === 'laptop' && <div className={styles.base} aria-hidden />}
          </figure>
        ))}
      </div>

      <div className={styles.caption}>
        <h3 className={styles.name}>{page.name}</h3>
        <a
          className={styles.link}
          href={page.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open on casadilumo.com ↗
        </a>
        {page.note != null && (
          <p className={styles.note} data-note>
            {page.note}
          </p>
        )}
      </div>
    </div>
  );
}

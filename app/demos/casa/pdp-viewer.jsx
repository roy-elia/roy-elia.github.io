import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { casaPages } from '~/media';
import styles from './pdp-viewer.module.css';

const LAPTOP_WIDTH = 1440;
const PHONE_WIDTH = 390;
// The most the phone recording may run apart from the laptop's before it is pulled back
const MAX_DRIFT_S = 0.3;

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

// Shown in a frame whose capture or recording failed to load
const Unavailable = () => <p className={styles.unavailable}>Preview unavailable</p>;

// Full-page capture of one side of a page, or a placeholder when it fails to load
function Capture({ side, width, alt, failed, onError }) {
  if (failed) return <Unavailable />;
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
    <picture className={styles.picture}>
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

// One side's recording, or a placeholder when neither file loads. A failed <source> fires
// `error` on itself, not on the <video>: the last one failing means none could play.
function Recording({ clip, videoRef, failed, onError, onPlaying, onTimeUpdate }) {
  if (failed) return <Unavailable />;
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
      onTimeUpdate={onTimeUpdate}
      onError={onError}
      aria-hidden
    >
      <source src={clip.mp4} type="video/mp4" />
      <source src={clip.webm} type="video/webm" onError={onError} />
    </video>
  );
}

export function PdpViewer() {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState('scroll');
  const [failed, setFailed] = useState({});
  // Unique per viewer: two can be mounted at once (mid-transition)
  const uid = useId();
  const stageId = `${uid}-stage`;
  const tabId = handle => `${uid}-tab-${handle}`;

  const tabRefs = useRef([]);
  const laptopRef = useRef(null);
  const phoneRef = useRef(null);
  const laptopVideo = useRef(null);
  const phoneVideo = useRef(null);
  // Scroll sync: the frame the user moved, the pending frame, and the write we expect back
  const source = useRef(null);
  const frame = useRef(0);
  const syncing = useRef(null);
  // The laptop recording's last time, to tell when it loops
  const laptopTime = useRef(0);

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
    if (looped || Math.abs(phone.currentTime - now) > MAX_DRIFT_S) phone.currentTime = now;
  };

  const fail = key => () => setFailed(prev => ({ ...prev, [key]: true }));

  const frames = [
    {
      kind: 'laptop',
      side: page.desktop,
      width: LAPTOP_WIDTH,
      scrollRef: laptopRef,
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
      scrollRef: phoneRef,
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
              onKeyDown={handleKeyDown}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className={styles.modes} role="group" aria-label="View">
          {[
            ['scroll', 'Scroll'],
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
        id={stageId}
        role="tabpanel"
        aria-labelledby={tabId(page.handle)}
        // The frames are the panel's focusable content in scroll mode; videos have none
        tabIndex={mode === 'watch' ? 0 : undefined}
      >
        {frames.map(item => (
          <figure key={item.kind} className={styles.device} data-frame={item.kind}>
            <div className={styles.bezel}>
              <div
                className={styles.screen}
                ref={mode === 'scroll' ? item.scrollRef : undefined}
                data-scroller={mode === 'scroll' ? '' : undefined}
                onScroll={mode === 'scroll' ? handleScroll : undefined}
                tabIndex={mode === 'scroll' ? 0 : undefined}
                aria-label={mode === 'scroll' ? item.label : undefined}
                role={mode === 'scroll' ? 'region' : undefined}
              >
                {mode === 'scroll' ? (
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
                    failed={failed[`${item.failKey}-video`]}
                    onError={fail(`${item.failKey}-video`)}
                    onPlaying={syncVideo(item.peerVideo)}
                    onTimeUpdate={item.onTimeUpdate}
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

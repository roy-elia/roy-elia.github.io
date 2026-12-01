import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './mais-viewer.module.css';
import { DeviceStatus } from '../device-status';
import { frameZoomSupported } from '../frame-zoom';

export const LIVE_URL = 'https://mais-frontend-psi.vercel.app';
// No load event by then: say so and offer the quick try
export const SLOW_MS = 8000;
// The site's own desktop layout, scaled to fit the screen; narrow screens get its phone layout.
// 1024, not 1280: the site keeps its full desktop layout there, and its text comes out 25%
// larger in the screen, which is what made it read as blurry.
const DESKTOP_WIDTH = 1024;
// The top of the site at 1024 x 640 (2x), shown until the frame loads (scripts/capture-chronolex.mjs)
export const LIVE_STILL = '/media/mais-live.jpg';
export const DEMO_URL = `${LIVE_URL}/#demo`;
const PHONE_WIDTH = 390;
const NARROW_SCREEN = 560;

export const SAMPLE_COMMENT =
  'Anyone else stuck at home in quarantine? Zoom calls all day';

export const MODES = [
  ['live', 'Live'],
  ['quick', 'Quick try'],
];

// loading → ready on the load event; loading → slow when none comes in SLOW_MS (a late
// load still wins); loading or slow → failed on an error
export function liveStatus(state, event) {
  if (event === 'load') return state === 'failed' ? state : 'ready';
  if (event === 'timeout') return state === 'loading' ? 'slow' : state;
  if (event === 'error') return state === 'ready' ? state : 'failed';
  return state;
}

// CSS zoom scales the page inside the frame as the browser draws it, so its text is
// painted at the final size. transform: scale() painted the 1280 px page and then
// shrank the pixels, which left the live site blurry (the Casa viewer does the same).
// WebKit lays a zoomed frame out at the wrong width, so it gets the transform (frame-zoom.js).
const zoomSupported = frameZoomSupported;

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The real site, running at its own width and scaled to fill the screen. The iframe exists
// only in the browser, once the screen is measured; a placeholder sits under it until load.
function LiveSite({ status, onStatus, src }) {
  const boxRef = useRef(null);
  const [fit, setFit] = useState(null);
  const report = useRef(onStatus);
  report.current = onStatus;

  useClientLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      const width = box.clientWidth < NARROW_SCREEN ? PHONE_WIDTH : DESKTOP_WIDTH;
      const scale = box.clientWidth / width;
      if (scale > 0)
        setFit({ width, scale, height: Math.round(box.clientHeight / scale) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const hasFrame = fit != null;
  useEffect(() => {
    if (!hasFrame) return;
    const timer = setTimeout(() => report.current('timeout'), SLOW_MS);
    return () => clearTimeout(timer);
  }, [hasFrame]);

  return (
    <div ref={boxRef} className={styles.live} data-status={status}>
      <div className={styles.poster} aria-hidden>
        {fit?.width === DESKTOP_WIDTH && (
          <img className={styles.still} src={LIVE_STILL} alt="" decoding="async" />
        )}
        <span className={styles.loading}>
          <span className={styles.spinner} />
          Loading the live site…
        </span>
      </div>
      {fit && (
        <iframe
          className={styles.frame}
          src={src}
          title="Chronolex (live site)"
          width={fit.width}
          height={fit.height}
          style={zoomSupported() ? { zoom: fit.scale } : { transform: `scale(${fit.scale})` }}
          onLoad={() => report.current('load')}
          onError={() => report.current('error')}
        />
      )}
    </div>
  );
}

// The sample, and where it goes: copying it also scrolls the laptop to the site's demo box.
// Changing only the frame's #fragment scrolls the page in place, without reloading it.
function CopySample({ onGo }) {
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(SAMPLE_COMMENT);
      ok = true;
    } catch {
      // No clipboard access (insecure context or denied)
    }
    setCopied(ok);
    onGo();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };

  return (
    <button className={styles.sample} type="button" onClick={copy} data-copied={copied}>
      <span className={styles.sampleLabel}>Try</span>
      <span className={styles.sampleText}>“{SAMPLE_COMMENT}”</span>
      <span className={styles.sampleAction} aria-live="polite">
        {copied === true
          ? 'Copied · paste it in the demo box ↑'
          : copied === false
            ? 'Type it in the demo box ↑'
            : 'Copy & go to the demo box ↑'}
      </span>
    </button>
  );
}

export function MaisViewer({ initialMode = 'live', QuickTry }) {
  const [mode, setMode] = useState(initialMode);
  const [status, setStatus] = useState('loading');
  const [src, setSrc] = useState(LIVE_URL);
  const onStatus = event => setStatus(state => liveStatus(state, event));

  const choose = value => {
    // Back to Live starts a fresh load
    if (value === 'live' && mode !== 'live') {
      setStatus('loading');
      setSrc(LIVE_URL);
    }
    setMode(value);
  };

  const trouble = mode === 'live' && (status === 'slow' || status === 'failed');

  return (
    <div className={styles.viewer}>
      <div className={styles.modes} role="group" aria-label="View">
        {MODES.map(([value, label]) => (
          <button
            key={value}
            className={styles.mode}
            type="button"
            aria-pressed={mode === value}
            onClick={() => choose(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'live' ? (
        <figure className={styles.device}>
          <div className={styles.bezel}>
            <DeviceStatus kind="laptop" />
            <div className={styles.screen}>
              <LiveSite status={status} onStatus={onStatus} src={src} />
            </div>
          </div>
          <div className={styles.base} aria-hidden />
        </figure>
      ) : (
        <div className={styles.quick}>{QuickTry ? <QuickTry /> : null}</div>
      )}

      <div className={styles.caption}>
        {trouble && (
          <p className={styles.trouble} role="alert">
            {status === 'failed'
              ? 'The live site didn’t load here.'
              : 'The live site is taking a while to load.'}{' '}
            <button
              className={styles.inline}
              type="button"
              onClick={() => choose('quick')}
            >
              Use the quick try
            </button>{' '}
            or open it in a new tab.
          </p>
        )}
        {mode === 'live' && <CopySample onGo={() => setSrc(DEMO_URL)} />}
        <p className={styles.hint}>
          <a
            className={styles.link}
            href={LIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in new tab ↗
          </a>
          <span aria-hidden> · </span>
          {mode === 'quick' && 'A simpler form that calls the same model. '}
          The model sleeps on a free host: the first guess can take a minute.
        </p>
      </div>
    </div>
  );
}

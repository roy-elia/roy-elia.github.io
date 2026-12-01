import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './mais-viewer.module.css';
import { DeviceStatus } from '../device-status';
import { frameZoomSupported } from '../frame-zoom';

export const LIVE_URL = 'https://mais-frontend-psi.vercel.app';
// No load event by then: say so and offer the quick try
export const SLOW_MS = 8000;
// The site's own desktop layout, scaled to fit the screen; narrow screens get its phone layout
const DESKTOP_WIDTH = 1280;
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
function LiveSite({ status, onStatus }) {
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
        <span className={styles.spinner} />
        Loading the live site…
      </div>
      {fit && (
        <iframe
          className={styles.frame}
          src={LIVE_URL}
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

function CopySample() {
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
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };

  return (
    <button className={styles.sample} type="button" onClick={copy} data-copied={copied}>
      <span className={styles.sampleLabel}>Sample</span>
      <span className={styles.sampleText}>“{SAMPLE_COMMENT}”</span>
      <span className={styles.sampleAction} aria-live="polite">
        {copied === true ? 'Copied' : copied === false ? 'Couldn’t copy' : 'Copy'}
      </span>
    </button>
  );
}

export function MaisViewer({ initialMode = 'live', QuickTry }) {
  const [mode, setMode] = useState(initialMode);
  const [status, setStatus] = useState('loading');
  const onStatus = event => setStatus(state => liveStatus(state, event));

  const choose = value => {
    // Back to Live starts a fresh load
    if (value === 'live' && mode !== 'live') setStatus('loading');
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
              <LiveSite status={status} onStatus={onStatus} />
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
          The model sleeps on a free host, so the first guess can take up to a minute.
        </p>
        {mode === 'live' && <CopySample />}
      </div>
    </div>
  );
}

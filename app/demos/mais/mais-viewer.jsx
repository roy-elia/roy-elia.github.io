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
// The same in the site's phone layout, 390 x 844 at 3x, cropped at the bottom to the screen:
// narrow screens frame the site at PHONE_WIDTH (scripts/capture-chronolex-phone.mjs)
export const LIVE_STILL_PHONE = '/media/mais-live-phone.jpg';
export const DEMO_URL = `${LIVE_URL}/#demo`;

// The takeover imports this module before its zoom starts (preloadDemo), so the still is
// decoded by the time the demo mounts: the laptop lands showing the same site the zoom's
// poster showed, not an empty "Loading" screen. Phones (the narrow layout below 768 px)
// frame the site's phone layout, so they get its still; the middle band may use either.
if (typeof window !== 'undefined') {
  // Short windows too: there the screen is sized by height and can fall under NARROW_SCREEN
  // (a phone in landscape frames the phone layout at 844 x 390)
  const narrow =
    (window.matchMedia?.('(max-width: 767px)').matches ?? false) || window.innerHeight < 600;
  const wide = window.innerWidth >= 640;
  for (const src of [narrow && LIVE_STILL_PHONE, wide && LIVE_STILL].filter(Boolean)) {
    const still = new Image();
    still.decoding = 'async';
    still.src = src;
    still.decode?.().catch(() => {});
  }
}
const PHONE_WIDTH = 390;
const NARROW_SCREEN = 560;

export const SAMPLE_COMMENT =
  'Anyone else stuck at home in quarantine? Zoom calls all day';

export const MODES = [
  ['live', 'Live'],
  ['quick', 'Quick try'],
];

// loading → ready on the load event; loading → slow when none comes in SLOW_MS (a late
// load still wins); loading or slow → failed on an error. 'unreachable' (the site's
// server could not be reached at all) fails even a loaded frame: a cross-origin frame
// fires load on the browser's own error page too, so load alone proves nothing then.
export function liveStatus(state, event) {
  if (event === 'unreachable') return 'failed';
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

// A key pressed inside the live site goes to that page, never to this one: once a visitor
// had clicked into the site, Esc could not close the demo. The site posts this message on
// Esc when it runs inside another page; only our own frame's message counts.
export function isFrameEscape(event, frameWindow) {
  return (
    !!frameWindow &&
    event.source === frameWindow &&
    event.origin === new URL(LIVE_URL).origin &&
    event.data?.type === 'chronolex:escape'
  );
}

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The real site, running at its own width and scaled to fill the screen. The iframe exists
// only in the browser, once the screen is measured; a placeholder sits under it until load.
function LiveSite({ status, onStatus, src, full, jump }) {
  const boxRef = useRef(null);
  const frameRef = useRef(null);

  // To the site's demo box. Replacing the frame's location moves it to #demo without a
  // new history entry: setting its src added one, which the demo's Close (history.back)
  // then spent on the frame, leaving the demo open with Close and Esc both dead.
  useEffect(() => {
    if (!jump) return;
    const frame = frameRef.current;
    if (!frame) return;
    try {
      frame.contentWindow.location.replace(DEMO_URL);
    } catch {
      frame.src = DEMO_URL;
    }
  }, [jump]);
  const [fit, setFit] = useState(null);
  const report = useRef(onStatus);
  report.current = onStatus;

  useClientLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      // Full screen lays the site out at the window's own width (scale 1, native text),
      // never narrower than its desktop layout
      const width =
        box.clientWidth < NARROW_SCREEN
          ? PHONE_WIDTH
          : full
          ? Math.max(DESKTOP_WIDTH, box.clientWidth)
          : DESKTOP_WIDTH;
      const scale = box.clientWidth / width;
      if (scale > 0)
        setFit({ width, scale, height: Math.round(box.clientHeight / scale) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [full]);

  const hasFrame = fit != null;

  // Esc inside the site: replay it here, where full screen and the demo's close listen
  // (the device's full-screen handler on window, the takeover's focus trap on document)
  useEffect(() => {
    const onMessage = event => {
      if (!isFrameEscape(event, frameRef.current?.contentWindow)) return;
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!hasFrame) return;
    const timer = setTimeout(() => report.current('timeout'), SLOW_MS);
    return () => clearTimeout(timer);
  }, [hasFrame]);

  // The frame's load event cannot tell the site from the browser's error page, so ask
  // the server directly. An opaque (no-cors) response is enough: only a network failure
  // rejects. A slow answer changes nothing.
  useEffect(() => {
    if (!hasFrame || typeof fetch !== 'function') return;
    const controller = new AbortController();
    fetch(LIVE_URL, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    }).then(
      () => {},
      error => {
        if (error?.name !== 'AbortError') report.current('unreachable');
      }
    );
    return () => controller.abort();
  }, [hasFrame]);

  return (
    <div ref={boxRef} className={styles.live} data-status={status}>
      <div className={styles.poster} aria-hidden>
        {fit && (
          <img
            key={fit.width === PHONE_WIDTH ? 'phone' : 'desktop'}
            className={styles.still}
            src={fit.width === PHONE_WIDTH ? LIVE_STILL_PHONE : LIVE_STILL}
            alt=""
            decoding="async"
          />
        )}
        <span className={styles.loading}>
          <span className={styles.spinner} />
          Loading the live site…
        </span>
      </div>
      {fit && (
        <iframe
          ref={frameRef}
          className={styles.frame}
          src={src}
          title="Chronolex (live site)"
          width={fit.width}
          height={fit.height}
          style={
            zoomSupported() ? { zoom: fit.scale } : { transform: `scale(${fit.scale})` }
          }
          onLoad={() => report.current('load')}
          onError={() => report.current('error')}
        />
      )}
    </div>
  );
}

// The sample, and where it goes: copying it also scrolls the laptop to the site's demo box.
// Changing only the frame's #fragment scrolls the page in place, without reloading it.
function CopySample({ onGo, compact = false }) {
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
    <button
      className={styles.sample}
      type="button"
      onClick={copy}
      data-copied={copied}
      data-compact={compact}
    >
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
  // Counts the visitor's "go to the demo box" asks; each one moves the frame there
  const [jump, setJump] = useState(0);
  const goToDemo = () => setJump(count => count + 1);
  const onStatus = event => setStatus(state => liveStatus(state, event));
  const fullButtonRef = useRef(null);
  const exitButtonRef = useRef(null);
  const {
    full,
    enter: enterFull,
    exit: exitFull,
    ref: deviceRef,
  } = useFullScreen({
    onEnter: () => exitButtonRef.current?.focus({ preventScroll: true }),
    onExit: () => fullButtonRef.current?.focus({ preventScroll: true }),
  });

  const choose = value => {
    // Back to Live starts a fresh load
    if (value !== 'live') exitFull();
    if (value === 'live' && mode !== 'live') {
      setStatus('loading');
      setSrc(LIVE_URL);
    }
    setMode(value);
  };

  const trouble = mode === 'live' && (status === 'slow' || status === 'failed');

  return (
    <div className={styles.viewer}>
      <div className={styles.toolbar}>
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
        {mode === 'live' && (
          <button
            ref={fullButtonRef}
            className={styles.fullButton}
            type="button"
            onClick={enterFull}
          >
            <span aria-hidden>⤢</span> Full screen
          </button>
        )}
      </div>

      {mode === 'live' ? (
        <figure
          className={styles.device}
          ref={deviceRef}
          data-full={full}
          // The dive lands on this screen, which fills the window (pdp-viewer.module.css)
          data-frame="laptop"
          data-fill={full ? undefined : ''}
        >
          {full && (
            <div className={styles.fullBar}>
              <span className={styles.fullTitle}>Chronolex · live site</span>
              <CopySample compact onGo={goToDemo} />
              <button
                ref={exitButtonRef}
                className={styles.fullExit}
                type="button"
                onClick={exitFull}
                aria-label="Exit full screen"
              >
                <span className={styles.fullExitLabel}>Exit full screen</span>
                <span aria-hidden>✕</span>
              </button>
            </div>
          )}
          <div className={styles.bezel}>
            <DeviceStatus kind="laptop" />
            <div className={styles.screen} data-frame-screen>
              <LiveSite status={status} onStatus={onStatus} src={src} full={full} jump={jump} />
            </div>
          </div>
          <div className={styles.base} aria-hidden />
          {full && (
            // Tab out of the live site's frame lands here, not on the page behind (the
            // frame's own keys never reach this page): back to the bar's first control.
            // A focus guard, not content: focusable by design.
            /* eslint-disable jsx-a11y/no-noninteractive-tabindex */
            <span
              tabIndex={0}
              className={styles.focusGuard}
              data-focus-guard
              aria-hidden
              onFocus={() => deviceRef.current?.querySelector('button')?.focus()}
            />
            /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
          )}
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
        {mode === 'live' && <CopySample onGo={goToDemo} />}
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

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

// Full screen for the live site: the browser's own full screen where it has one (Esc
// leaves it), else the device fills the window (iPhone Safari has no element full screen).
// Either way the iframe stays where it is in the page, so the site does not reload.
function useFullScreen({ onEnter, onExit } = {}) {
  const ref = useRef(null);
  const [full, setFull] = useState(false);
  const native = useRef(false);
  // Focus follows the mode: into the bar on entering, back to the Full screen button on
  // leaving (it was behind the overlay, or outside the full-screen element)
  const handlers = useRef({ onEnter, onExit });
  handlers.current = { onEnter, onExit };
  const wasFull = useRef(false);
  useEffect(() => {
    if (full === wasFull.current) return;
    wasFull.current = full;
    if (full) handlers.current.onEnter?.();
    else handlers.current.onExit?.();
  }, [full]);

  useEffect(() => {
    const sync = () => {
      const on =
        !!document.fullscreenElement && document.fullscreenElement === ref.current;
      if (native.current && !on) {
        native.current = false;
        setFull(false);
      } else if (on) {
        native.current = true;
        setFull(true);
      }
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // Esc leaves full screen, not the whole demo (the takeover's focus trap closes the demo
  // on Esc), and Tab stays inside the full-screen device, not on the takeover's controls
  // hidden under it. Both run first, in the capture phase.
  useEffect(() => {
    if (!full) return;
    const onKey = event => {
      const el = ref.current;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (native.current && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else setFull(false);
        return;
      }
      if (event.key !== 'Tab' || !el) return;
      event.stopImmediatePropagation();
      const items = [...el.querySelectorAll(FOCUSABLE)].filter(
        item => !item.hasAttribute('data-focus-guard') && item.getClientRects().length > 0
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const focused = document.activeElement;
      const inside = el.contains(focused);
      if (event.shiftKey && (focused === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full]);

  // What the window-filling device covers is out of reach for screen readers and the
  // pointer too: every sibling on the way up to the takeover goes inert
  useEffect(() => {
    const el = ref.current;
    if (!full || !el) return;
    const stop = el.closest('[role="dialog"]') ?? document.body;
    const made = [];
    for (let node = el; node && node !== stop; node = node.parentElement) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling === node || sibling.inert) continue;
        sibling.inert = true;
        made.push(sibling);
      }
    }
    return () => made.forEach(node => (node.inert = false));
  }, [full]);

  const enter = () => {
    const el = ref.current;
    if (!el) return;
    if (document.fullscreenEnabled && el.requestFullscreen) {
      el.requestFullscreen().catch(() => setFull(true));
    } else {
      setFull(true);
    }
  };

  const exit = () => {
    if (native.current && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    setFull(false);
  };

  return { full, enter, exit, ref };
}

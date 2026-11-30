import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE_URL, probeLiveSite, warmMais } from './mais-api';
import { MaisFallback } from './mais-fallback';
import styles from './mais-live.module.css';

// Give the live site this long to answer and load before showing the local version
export const LIVE_TIMEOUT_MS = 8000;
const HOST = LIVE_URL.replace(/^https:\/\//, '');

// The chunk loads when a visitor points at or focuses "Try it live": wake the model then
if (typeof window !== 'undefined') warmMais();

// The real site (mais-frontend-psi.vercel.app) in a browser window, at 1:1 CSS pixels: the
// window takes the size of the screen, never a scaled-down copy. It is cross-origin, so the
// page cannot read it or catch keys pressed inside it.
export default function MaisDemo() {
  // loading | live | fallback
  const [state, setState] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [interacted, setInteracted] = useState(false);
  const [frameFocused, setFrameFocused] = useState(false);
  const iframeRef = useRef(null);
  const loaded = useRef(false);
  const reachable = useRef(null);
  const iframeCheck = useRef(() => {});

  // Live once the frame has loaded AND the site answered a probe: a dead host still fires
  // `load` with the browser's error page. Either missing after 8 s means the local version.
  useEffect(() => {
    loaded.current = false;
    reachable.current = null;
    const controller = new AbortController();
    let done = false;
    const settle = next => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      setState(next);
    };
    const timer = setTimeout(() => settle('fallback'), LIVE_TIMEOUT_MS);
    const check = () => {
      if (reachable.current === false) settle('fallback');
      else if (reachable.current && loaded.current) settle('live');
    };
    iframeCheck.current = check;
    probeLiveSite({ timeoutMs: LIVE_TIMEOUT_MS, signal: controller.signal }).then(ok => {
      if (controller.signal.aborted) return;
      reachable.current = ok;
      check();
    });
    return () => {
      done = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const onLoad = () => {
    loaded.current = true;
    iframeCheck.current();
  };

  // A click or tap inside the cross-origin frame never reaches this page, but focus leaving
  // the window for the iframe does: that is the first interaction (and Esc stops working)
  useEffect(() => {
    if (state !== 'live') return;
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement === iframeRef.current) {
          setInteracted(true);
          setFrameFocused(true);
          clearTimeout(noteTimer);
          noteTimer = setTimeout(() => setFrameFocused(false), 4000);
        }
      });
    let noteTimer;
    const onFocus = () => setFrameFocused(false);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      clearTimeout(noteTimer);
    };
  }, [state]);

  const retry = useCallback(() => {
    setState('loading');
    setFrameFocused(false);
    setAttempt(value => value + 1);
  }, []);

  if (state === 'fallback') return <MaisFallback onRetry={retry} />;

  return (
    <div className={styles.stage}>
      <div className={styles.window} data-state={state}>
        <div className={styles.chrome}>
          <span className={styles.lights} aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className={styles.address}>
            <svg className={styles.lock} viewBox="0 0 16 16" aria-hidden>
              <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2h.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.5Zm1.5 0h4V5a2 2 0 0 0-4 0v2Z" />
            </svg>
            <span className={styles.host}>{HOST}</span>
          </span>
          <a
            className={styles.newTab}
            href={LIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in new tab
            <span className={styles.visuallyHidden}> (opens a new tab)</span>
          </a>
        </div>
        <div className={styles.viewport}>
          <iframe
            key={attempt}
            ref={iframeRef}
            className={styles.frame}
            src={LIVE_URL}
            title="When was this written? (live site)"
            loading="eager"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            onLoad={onLoad}
            onError={() => setState('fallback')}
          />
          {state === 'loading' && (
            <div className={styles.skeleton} role="status">
              <span className={styles.skelBar} data-size="s" />
              <span className={styles.skelBar} data-size="l" />
              <span className={styles.skelBar} data-size="m" />
              <span className={styles.loadingText}>Loading the live site…</span>
            </div>
          )}
          {state === 'live' && !interacted && (
            <p className={styles.hint} aria-hidden>
              This is the real site. Try the Demo → pick an example → Predict Year
            </p>
          )}
          {frameFocused && (
            <p className={styles.escNote} role="status">
              Esc can&apos;t reach inside the site. Click outside it first, or use Close.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

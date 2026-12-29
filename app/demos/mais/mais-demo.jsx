import { useEffect, useRef, useState } from 'react';
import { useFilm } from '../film/demo-film';
import { predictYear, waitForYear } from './mais-api';
import { MaisViewer, SAMPLE_COMMENT } from './mais-viewer';
import styles from './mais-demo.module.css';

// The same examples as the real site's demo box, each with the year the model itself gave
// for it (asked on 23 Dec 2026; the quarantine one earlier). A saved year belongs to its own
// comment and is never shown for another.
const EXAMPLES = [
  ['Just upgraded to Windows Vista, loving the new Aero look', 2014],
  ['Ron Paul 2008! The digg front page is all about it', 2007],
  [SAMPLE_COMMENT, 2020],
  ['This meme is fire fr fr no cap', 2021],
];
const savedYear = text => EXAMPLES.find(([example]) => example === text.trim())?.[1];
// An example's saved year stands in after this long; any other comment waits for the model
const WAIT_MS = 8000;

// The model's range, and the scale's ends
const FIRST_YEAR = 2006;
const LAST_YEAR = 2024;
const COUNT_MS = 700;

// What the server is known to be doing
const SERVER = {
  idle: 'Model server sleeps when idle',
  saved: 'Model server sleeps when idle',
  loading: 'Asking the model server…',
  done: 'Model server answered',
  fallback: 'Model server not answering yet',
  failed: 'Model server not answering',
  'too-long': 'Model server sleeps when idle',
};

const reducedMotion = () =>
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The year on its way from the start of the scale to the answer: the digits and the marker
// read the same value, so they travel together
function useCountTo(year) {
  const [at, setAt] = useState(() => (reducedMotion() ? year : FIRST_YEAR));
  useEffect(() => {
    if (reducedMotion()) return;
    let frame = 0;
    let start = 0;
    const step = now => {
      start ||= now;
      const t = Math.min(1, (now - start) / COUNT_MS);
      setAt(FIRST_YEAR + (year - FIRST_YEAR) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [year]);
  return at;
}

function Guess({ year, note }) {
  const at = useCountTo(year);
  const share = (Math.min(LAST_YEAR, Math.max(FIRST_YEAR, at)) - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR);
  return (
    <>
      <span className={styles.resultLabel}>Predicted year</span>
      <span className={styles.year} data-year aria-hidden>
        {Math.round(at)}
      </span>
      <span className={styles.scale} aria-hidden>
        <span className={styles.marker} data-marker style={{ left: `${share * 100}%` }} />
      </span>
      <span className={styles.ends} aria-hidden>
        <span>{FIRST_YEAR}</span>
        <span>{(FIRST_YEAR + LAST_YEAR) / 2}</span>
        <span>{LAST_YEAR}</span>
      </span>
      <p className={styles.note}>{note}</p>
    </>
  );
}

// The in-page form, drawn like the real site's demo box: the fallback when the live site
// won't load in the frame. It calls the same model.
export function QuickTry() {
  const [text, setText] = useState(SAMPLE_COMMENT);
  // idle | saved | loading | done | fallback | failed | too-long
  const [state, setState] = useState('idle');
  const [year, setYear] = useState(null);
  // One per answer, so the same year twice in a row still travels
  const [answer, setAnswer] = useState(0);
  const abort = useRef(null);
  const timer = useRef(null);
  const status = useRef(null);
  const resultRef = useRef(null);
  const predictRef = useRef(null);
  const cancelled = useRef(false);
  // Seconds since Predict, while the model server wakes (the free host can take a minute)
  const [elapsed, setElapsed] = useState(0);

  const stop = () => {
    abort.current?.abort();
    abort.current = null;
    clearTimeout(timer.current);
  };
  useEffect(() => stop, []);

  const show = (next, value) => {
    setState(next);
    setYear(value);
    setAnswer(count => count + 1);
  };

  // Another comment: an answer to the last one, shown or on its way, is not this one's
  const change = value => {
    stop();
    setText(value);
    setYear(null);
    setState('idle');
  };

  const pick = example => {
    change(example);
    show('saved', savedYear(example));
  };

  const cancel = () => {
    stop();
    cancelled.current = true;
    setState('idle');
  };

  const guess = async () => {
    stop();
    const controller = new AbortController();
    abort.current = controller;
    const saved = savedYear(text);
    setState('loading');
    setYear(null);
    // The button disables itself while loading; keep focus in the demo, on the
    // status line that reports progress, instead of letting it drop to <body>.
    status.current?.focus({ preventScroll: true });
    if (saved != null) {
      timer.current = setTimeout(() => {
        stop();
        show('fallback', saved);
      }, WAIT_MS);
    }

    try {
      const ask = saved != null ? predictYear : waitForYear;
      const result = await ask(text, { signal: controller.signal });
      if (abort.current !== controller) return;
      stop();
      show('done', result.year);
    } catch (error) {
      if (abort.current !== controller) return;
      stop();
      if (error.message === 'too-long') setState('too-long');
      else if (saved != null) show('fallback', saved);
      else setState('failed');
    }
  };

  const loading = state === 'loading';

  // Cancel goes with the wait: its focus returns to Predict, once that is enabled again
  useEffect(() => {
    if (loading || !cancelled.current) return;
    cancelled.current = false;
    predictRef.current?.focus({ preventScroll: true });
  }, [loading]);

  // The site scrolls inside its window on short screens: bring the wait, then the answer,
  // into view
  useEffect(() => {
    if (!loading && year == null) return;
    resultRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  }, [loading, year]);

  useEffect(() => {
    if (!loading) return;
    setElapsed(0);
    const started = Date.now();
    const tick = setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000
    );
    return () => clearInterval(tick);
  }, [loading]);

  const note = {
    saved: 'Saved example: the model’s own answer for this comment.',
    fallback: 'The model is still waking up. This is its saved example for this comment.',
    done: 'Live answer from the model.',
  }[state];

  return (
    <div className={styles.page}>
      <div className={styles.browser}>
        <div className={styles.chrome}>
          <span className={styles.dots} aria-hidden>
            <i /> <i /> <i />
          </span>
          <span className={styles.url}>mais-frontend-psi.vercel.app/#demo</span>
        </div>
        <div className={styles.site}>
          <h2 className={styles.title}>
            Interactive Demo
          </h2>
          <div className={styles.card}>
            <p className={styles.server}>
              <span className={styles.dot} data-state={state} aria-hidden />
              {SERVER[state]}
            </p>
            <label className={styles.label} htmlFor="mais-text">
              Enter a Reddit-style comment:
            </label>
            <textarea
              id="mais-text"
              className={styles.textarea}
              value={text}
              rows={2}
              placeholder="Type a comment, or pick an example below"
              onChange={event => change(event.target.value)}
            />
            <div className={styles.examples}>
              {EXAMPLES.map(([example]) => (
                <button
                  key={example}
                  type="button"
                  className={styles.example}
                  aria-pressed={text === example}
                  onClick={() => pick(example)}
                >
                  {example}
                </button>
              ))}
            </div>
            <button
              ref={predictRef}
              type="button"
              className={styles.predict}
              onClick={guess}
              disabled={loading || !text.trim()}
            >
              Predict Year
            </button>
            {/* Always here at its full height, so an answer moves nothing */}
            <div ref={resultRef} className={styles.result} data-state={state}>
              <span
                ref={status}
                className={styles.status}
                data-spoken={year != null || undefined}
                role="status"
                tabIndex={-1}
              >
                {state === 'idle' ? 'The year appears here.' : null}
                {loading ? (
                  <>
                    Waking the model… the first guess can take up to a minute.{' '}
                    <span className={styles.elapsed} aria-hidden>
                      {elapsed}s
                    </span>
                  </>
                ) : null}
                {state === 'too-long' ? 'Keep it under 2,000 characters.' : null}
                {state === 'failed'
                  ? 'The model didn’t answer, so there is no year for this comment. Try again in a moment.'
                  : null}
                {year != null
                  ? `Predicted year: ${year}${state === 'done' ? '' : ', saved earlier'}.`
                  : null}
              </span>
              {loading ? (
                <>
                  <span className={styles.wait} aria-hidden />
                  <button type="button" className={styles.cancel} onClick={cancel}>
                    Cancel
                  </button>
                </>
              ) : null}
              {year != null ? <Guess key={answer} year={year} note={note} /> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// The real site running in the laptop screen, with the form as a quick fallback
export default function MaisDemo({ active }) {
  const film = useFilm('mais', active);
  return <MaisViewer QuickTry={QuickTry} film={film} />;
}

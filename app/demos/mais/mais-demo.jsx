import { useEffect, useRef, useState } from 'react';
import { predictYear } from './mais-api';
import { MaisViewer, SAMPLE_COMMENT } from './mais-viewer';
import styles from './mais-demo.module.css';

// The same examples as the real site's demo box
const EXAMPLES = [
  'Just upgraded to Windows Vista, loving the new Aero look',
  'Ron Paul 2008! The digg front page is all about it',
  SAMPLE_COMMENT,
  'This meme is fire fr fr no cap',
];
const SAMPLE_TEXT = SAMPLE_COMMENT;
// What the model said for the sample (2020); shown when it is still asleep
const SAVED_EXAMPLE = { text: SAMPLE_COMMENT, year: 2020 };
const WAIT_MS = 8000;

// The in-page form, drawn like the real site's demo box: the fallback when the live site
// won't load in the frame. It calls the same model.
export function QuickTry() {
  const [text, setText] = useState(SAMPLE_TEXT);
  // idle | loading | done | fallback | too-long
  const [state, setState] = useState('idle');
  const [year, setYear] = useState(null);
  const abort = useRef(null);
  const timer = useRef(null);
  const status = useRef(null);
  const resultRef = useRef(null);
  // Seconds since Predict, while the model server wakes (the free host can take a minute)
  const [elapsed, setElapsed] = useState(0);

  useEffect(
    () => () => {
      abort.current?.abort();
      clearTimeout(timer.current);
    },
    []
  );

  const guess = async () => {
    abort.current?.abort();
    clearTimeout(timer.current);
    const controller = new AbortController();
    abort.current = controller;
    setState('loading');
    setYear(null);
    // The button disables itself while loading; keep focus in the demo, on the
    // status line that reports progress, instead of letting it drop to <body>.
    status.current?.focus();
    // The model sleeps on a free host; give up politely after 8 seconds.
    timer.current = setTimeout(() => {
      controller.abort();
      setState('fallback');
      setYear(SAVED_EXAMPLE.year);
    }, WAIT_MS);

    try {
      const result = await predictYear(text, { signal: controller.signal });
      clearTimeout(timer.current);
      setYear(result.year);
      setState('done');
    } catch (error) {
      if (controller.signal.aborted && abort.current !== controller) return;
      clearTimeout(timer.current);
      if (error.message === 'too-long') {
        setState('too-long');
      } else {
        setYear(SAVED_EXAMPLE.year);
        setState('fallback');
      }
    }
  };

  const loading = state === 'loading';

  // The site scrolls inside its window on short screens: bring a new answer into view
  useEffect(() => {
    if (year != null) resultRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [year]);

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
            <span className={styles.badge} aria-hidden>
              ✦
            </span>
            Interactive Demo
          </h2>
          <div className={styles.card}>
            <p className={styles.server}>
              <span className={styles.dot} data-state={state} aria-hidden />
              {loading ? 'Waking the model server…' : 'Model server ready'}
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
              onChange={event => setText(event.target.value)}
            />
            <div className={styles.examples}>
              {EXAMPLES.map(example => (
                <button
                  key={example}
                  type="button"
                  className={styles.example}
                  aria-pressed={text === example}
                  onClick={() => setText(example)}
                >
                  {example}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={styles.predict}
              onClick={guess}
              disabled={loading || !text.trim()}
            >
              Predict Year
            </button>
            <span ref={status} className={styles.status} role="status" tabIndex={-1}>
              {loading ? (
                <>
                  Waking the model… the first guess can take up to a minute.{' '}
                  <span className={styles.elapsed} aria-hidden>
                    {elapsed}s
                  </span>
                </>
              ) : null}
              {state === 'too-long' ? 'Keep it under 2,000 characters.' : null}
            </span>
            {loading ? (
              <span className={styles.wait} aria-hidden />
            ) : null}

            {year != null ? (
              <div ref={resultRef} className={styles.result} data-state={state}>
                <span className={styles.resultLabel}>Predicted year</span>
                <span className={styles.year} aria-live="polite">
                  {year}
                </span>
                <span className={styles.scale} aria-hidden>
                  <span
                    className={styles.marker}
                    style={{ left: `${Math.min(100, Math.max(0, ((year - 2006) / 18) * 100))}%` }}
                  />
                </span>
                <span className={styles.ends} aria-hidden>
                  <span>2006</span>
                  <span>2015</span>
                  <span>2024</span>
                </span>
                {state === 'fallback' ? (
                  <p className={styles.note}>
                    The model is waking up — here&apos;s a saved example
                    <span className={styles.exampleText}>“{SAVED_EXAMPLE.text}”</span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

// The real site running in the laptop screen, with the form as a quick fallback
export default function MaisDemo() {
  return <MaisViewer QuickTry={QuickTry} />;
}

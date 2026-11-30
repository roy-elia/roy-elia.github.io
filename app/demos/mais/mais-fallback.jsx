import { useEffect, useRef, useState } from 'react';
import { Button } from '~/components/button';
import { predictYear } from './mais-api';
import styles from './mais-demo.module.css';

const SAMPLE_TEXT =
  'Honestly the new iPhone is a total game changer, and the Obama administration just announced a plan for healthcare. Cannot wait to watch the World Cup this summer!';
const SAVED_EXAMPLE = { text: SAMPLE_TEXT, year: 2010 };
const WAIT_MS = 8000;

// The same model behind the live site, called from here: shown when the live site cannot
// load in the frame (Vercel down, blocked, or too slow).
export function MaisFallback({ onRetry }) {
  const [text, setText] = useState(SAMPLE_TEXT);
  // idle | loading | done | fallback | too-long
  const [state, setState] = useState('idle');
  const [year, setYear] = useState(null);
  const abort = useRef(null);
  const timer = useRef(null);
  const status = useRef(null);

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

  return (
    <div className={styles.page}>
      <p className={styles.banner} role="status">
        The live site didn&apos;t load, so here is a local version calling the same model.
        {onRetry ? (
          <button type="button" className={styles.retry} onClick={onRetry}>
            Try the live site again
          </button>
        ) : null}
      </p>
      <div className={styles.browser}>
        <div className={styles.chrome}>
          <span className={styles.dots} aria-hidden>
            <i /> <i /> <i />
          </span>
          <span className={styles.url}>mais-frontend-psi.vercel.app</span>
        </div>
        <div className={styles.body}>
          <h2 className={styles.title}>When was this written?</h2>
          <label className={styles.label} htmlFor="mais-text">
            Paste a comment
          </label>
          <textarea
            id="mais-text"
            className={styles.textarea}
            value={text}
            rows={5}
            onChange={event => setText(event.target.value)}
          />
          <div className={styles.row}>
            <Button onClick={guess} disabled={loading || !text.trim()}>
              Guess the year
            </Button>
            <span ref={status} className={styles.status} role="status" tabIndex={-1}>
              {loading ? (
                <>
                  <span className={styles.ball} aria-hidden />
                  Waking the model…
                </>
              ) : null}
              {state === 'too-long' ? 'Keep it under 2,000 characters.' : null}
            </span>
          </div>

          <div className={styles.result} data-state={state}>
            <span className={styles.year} aria-live="polite">
              {year ?? '----'}
            </span>
            {state === 'fallback' ? (
              <p className={styles.note}>
                The model is waking up — here&apos;s a saved example
                <span className={styles.exampleText}>“{SAVED_EXAMPLE.text}”</span>
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

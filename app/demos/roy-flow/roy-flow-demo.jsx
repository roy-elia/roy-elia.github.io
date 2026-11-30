import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './roy-flow-demo.module.css';

const SENTENCE =
  "Hey team, the new sticky cart is live on every product page. I'll share the numbers Friday.";
const CHARS_PER_TICK = 2;
const TICK_MS = 45;
const TAP_MAX_MS = 250;
const BARS = Array.from({ length: 20 }, (_, i) => i);

// Global Space only counts when focus is on the page body or the dictation pill itself.
// Any other control (buttons, links, tabs, text fields) keeps its own Space behaviour.
const isFlowTarget = el =>
  !el || el === document.body || el === document.documentElement || !!el.closest?.('[data-dictation-pill]');

export default function DictateDemo() {
  const [text, setText] = useState('');
  const [active, setActive] = useState(false);
  const timer = useRef(null);
  const count = useRef(0);
  const holding = useRef(false);
  const downAt = useRef(0);

  const stop = useCallback(() => {
    clearInterval(timer.current);
    timer.current = null;
    holding.current = false;
    setActive(false);
  }, []);

  const start = useCallback(() => {
    if (timer.current) return;
    count.current = 0;
    setText('');
    setActive(true);
    timer.current = setInterval(() => {
      count.current = Math.min(count.current + CHARS_PER_TICK, SENTENCE.length);
      setText(SENTENCE.slice(0, count.current));
      if (count.current >= SENTENCE.length) stop();
    }, TICK_MS);
  }, [stop]);

  // Space handling lives only while the demo is mounted and never steals Space from fields
  useEffect(() => {
    const onKeyDown = event => {
      if (event.code !== 'Space' || !isFlowTarget(event.target)) return;
      event.preventDefault();
      if (event.repeat || holding.current) return;
      holding.current = true;
      start();
    };
    const onKeyUp = event => {
      if (event.code !== 'Space' || !isFlowTarget(event.target)) return;
      event.preventDefault();
      if (holding.current) stop();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      clearInterval(timer.current);
    };
  }, [start, stop]);

  const onPointerDown = () => {
    downAt.current = performance.now();
    holding.current = true;
    start();
  };

  // A short press is a tap: let the whole sentence play. A long press stops on release.
  const onPointerUp = () => {
    if (!holding.current) return;
    holding.current = false;
    if (performance.now() - downAt.current > TAP_MAX_MS) stop();
  };

  // Keyboard activation (Enter on the focused bar) also plays the whole sentence
  const onClick = event => {
    if (event.detail === 0) start();
  };

  return (
    <div className={styles.desktop}>
      <div className={styles.window}>
        <div className={styles.titlebar}>
          <span className={styles.lights} aria-hidden>
            <i className={styles.close} />
            <i className={styles.min} />
            <i className={styles.zoom} />
          </span>
          <span className={styles.title}>New Message</span>
        </div>
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>To:</span>
            <input aria-label="To" defaultValue="team@example.com" />
          </label>
          <label className={styles.field}>
            <span>Subject:</span>
            <input aria-label="Subject" defaultValue="Sticky cart update" />
          </label>
        </div>
        <div className={styles.body} data-testid="compose-body" aria-live="polite">
          {text}
          {active && <span className={styles.caret} aria-hidden />}
        </div>
        <button
          type="button"
          aria-label="Dictation pill"
          data-dictation-pill
          className={styles.bar}
          data-active={active}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={onClick}
          onKeyDown={event => {
            if (event.code === 'Space') event.preventDefault();
          }}
        >
          {active ? (
            <span className={styles.wave} aria-hidden>
              {BARS.map(i => (
                <i key={i} style={{ '--i': i }} />
              ))}
            </span>
          ) : (
            <span className={styles.hint}>Hold Space, or tap, to dictate</span>
          )}
        </button>
      </div>
      <p className={styles.note}>
        Runs on-device in the real app (Parakeet on the Neural Engine)
      </p>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import styles from './telegram-chat.module.css';

const AGENTS = ['Scout', 'Strategy', 'Render', 'Optimize', 'Publish'];
const STEP_MS = 600;

// The scripted approval chat: the fallback until Roy's Telegram recording is encoded
export function TelegramChat() {
  // idle | running | published | rejected
  const [status, setStatus] = useState('idle');
  const [step, setStep] = useState(0);
  const resetButton = useRef();

  useEffect(() => {
    if (status !== 'running') return;
    if (step >= AGENTS.length) {
      setStatus('published');
      return;
    }
    const timer = setTimeout(() => setStep(current => current + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [status, step]);

  // Approve and Reject disable themselves once clicked, so move focus to Reset
  // rather than let it drop to <body>.
  const approve = () => {
    setStep(0);
    setStatus('running');
    resetButton.current?.focus();
  };
  const reject = () => {
    setStatus('rejected');
    resetButton.current?.focus();
  };
  const reset = () => {
    setStep(0);
    setStatus('idle');
  };

  const decided = status !== 'idle';

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <span className={styles.avatar} aria-hidden>
          ▶
        </span>
        <div>
          <p className={styles.botName}>Shorts Pipeline Bot</p>
          <p className={styles.botMeta}>bot</p>
        </div>
        <button ref={resetButton} className={styles.reset} type="button" onClick={reset}>
          Reset
        </button>
      </header>

      <div className={styles.thread}>
        <div className={styles.bubble}>
          <div className={styles.poster} role="img" aria-label="Short video poster">
            <span className={styles.play}>▶</span>
            <span className={styles.duration}>0:28</span>
          </div>
          <p className={styles.caption}>Impossible passing shot 🎾</p>
          <div className={styles.buttons}>
            <button
              type="button"
              className={styles.approve}
              disabled={decided}
              onClick={approve}
            >
              Approve
            </button>
            <button
              type="button"
              className={styles.reject}
              disabled={decided}
              onClick={reject}
            >
              Reject
            </button>
          </div>
        </div>

        <div className={styles.live} aria-live="polite">
          {(status === 'running' || status === 'published') && (
            <>
              <div className={`${styles.bubble} ${styles.reply}`}>
                <ol className={styles.chips}>
                  {AGENTS.map((agent, index) => (
                    <li
                      key={agent}
                      className={styles.chip}
                      data-state={
                        index < step ? 'done' : index === step ? 'active' : 'waiting'
                      }
                    >
                      {index < step ? '✓ ' : ''}
                      {agent}
                    </li>
                  ))}
                </ol>
              </div>
              {status === 'published' && (
                <div className={`${styles.bubble} ${styles.reply}`}>
                  <p className={styles.line}>SHA-256 ✓ matches approved file</p>
                  <p className={styles.published}>Published</p>
                </div>
              )}
            </>
          )}

          {status === 'rejected' && (
            <div className={`${styles.bubble} ${styles.reply} ${styles.blocked}`}>
              <p className={styles.line}>Blocked: publishing is fail-closed</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

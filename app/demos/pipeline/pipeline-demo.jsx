import { useEffect, useState } from 'react';
// The device frames are Casa's, so the two laptop + phone demos match each other and the
// 3D devices they grow out of
import frames from '../casa/pdp-viewer.module.css';
import { ChannelPage } from './channel-page';
import { CHANNEL } from './channel-data';
import { APPROVAL_INDEX, PipelineStages } from './pipeline-stages';
import { TelegramChat } from './telegram-chat';
import styles from './pipeline-demo.module.css';

const RUN_STEP_MS = 1150;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The phone holds the pipeline's Telegram review; approving it publishes the Short, and
// the laptop's channel page shows it arrive.
// active: false while the demo is still opening (nothing plays or loads until it lands)
export default function PipelineDemo({ active = true }) {
  // { id, key }: the Short the phone just published; key restarts the laptop's pop-up
  const [published, setPublished] = useState(null);
  // The phone reviews Shorts by itself until the visitor touches either device; from then
  // on every tap is theirs
  const [autoplay, setAutoplay] = useState(true);
  // Any touch on the devices hands the demo to the visitor; the Pause / Play pill is the
  // explicit control for the same thing (and the only way to start autoplay again)
  const takeOver = event => {
    if (event.target.closest?.('[data-autoplay-toggle]')) return;
    setAutoplay(false);
  };
  // Where the phone's review stands, for the stage row
  const [progress, setProgress] = useState({ phase: 'review', step: -1, reason: null });
  // Before the review: the stages up to Approval run one by one, then the approval reaches
  // the phone. Only autoplay runs them; a visitor who takes over gets the approval at once.
  const [arrived, setArrived] = useState(false);
  const [runStep, setRunStep] = useState(0);

  useEffect(() => {
    if (!active || arrived) return undefined;
    if (!autoplay || reducedMotion()) {
      setArrived(true);
      return undefined;
    }
    const timer = setTimeout(() => {
      if (runStep >= APPROVAL_INDEX) setArrived(true);
      else setRunStep(runStep + 1);
    }, RUN_STEP_MS);
    return () => clearTimeout(timer);
  }, [active, arrived, autoplay, runStep]);

  const reset = () => {
    setPublished(null);
    // Autoplay's next run starts from Scout again; a visitor's replay goes straight back
    // to the review
    if (autoplay && !reducedMotion()) {
      setArrived(false);
      setRunStep(0);
    }
  };

  return (
    <div
      className={frames.viewer}
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
      onWheelCapture={takeOver}
    >
      <PipelineStages progress={{ ...progress, running: !arrived, runStep }} />
      <div className={frames.stage}>
        <figure className={frames.device} data-frame="laptop">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.laptopScreen}`} data-frame-screen>
              <ChannelPage active={active} published={published} />
            </div>
          </div>
          <div className={frames.base} aria-hidden />
        </figure>
        <figure className={frames.device} data-frame="phone">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.phoneScreen}`} data-frame-screen>
              <TelegramChat
                active={active}
                autoplay={autoplay}
                arrived={arrived}
                onPublished={id => setPublished({ id, key: Date.now() })}
                onReset={reset}
                onProgress={setProgress}
              />
            </div>
          </div>
        </figure>
      </div>
      <div className={frames.caption}>
        <h3 className={frames.name}>Approve in Telegram, publish to YouTube</h3>
        <button
          type="button"
          className={frames.reset}
          onClick={() => setAutoplay(on => !on)}
          aria-pressed={!autoplay}
          data-autoplay-toggle
        >
          {autoplay ? (
            <svg viewBox="0 0 16 16" aria-hidden>
              <path
                d="M5.5 3.5v9M10.5 3.5v9"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden>
              <path
                d="M5 3.2v9.6l7.6-4.8z"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {autoplay ? 'Pause' : 'Play'}
        </button>
        <a className={frames.cta} href={CHANNEL.url} target="_blank" rel="noreferrer">
          Open {CHANNEL.handle} ↗
        </a>
      </div>
    </div>
  );
}

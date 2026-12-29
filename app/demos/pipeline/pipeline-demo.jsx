import { useEffect, useRef, useState } from 'react';
// The device frames are Casa's, so the two laptop + phone demos match each other and the
// 3D devices they grow out of
import frames from '../casa/pdp-viewer.module.css';
import { DemoFilm, useFilm } from '../film/demo-film';
import { films } from '../film/films';
import { ChannelPage } from './channel-page';
import { CHANNEL } from './channel-data';
import { APPROVAL_INDEX, LANDING_MS, PipelineStages } from './pipeline-stages';
import { useFlight } from './short-flight';
import { TelegramChat } from './telegram-chat';
import styles from './pipeline-demo.module.css';

const RUN_STEP_MS = 1150;
// A visitor who picked a stage is reading it
const READ_STEP_MS = 3400;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The phone holds the pipeline's Telegram review; approving it publishes the Short, which
// travels from the chat to its slot on the laptop's channel page.
// opened: false while the demo is still opening (nothing plays or loads until it lands). Its film plays on the laptop
// first; until that ends, both devices wait
export default function PipelineDemo({ active: opened }) {
  const film = useFilm('pipeline', opened);
  const active = film.live;
  // { id, key, arriving }: the Short the phone just published; arriving while its picture is
  // on the way from the phone to the laptop
  const [published, setPublished] = useState(null);
  // The phone reviews Shorts by itself until the visitor touches either device; from then
  // on every tap is theirs
  const [autoplay, setAutoplay] = useState(true);
  // Any touch on the devices hands the demo to the visitor; the Pause / Play pill is the
  // explicit control for the same thing (and the only way to start autoplay again)
  const takeOver = event => {
    // A scroll or a tap would leave the picture landing beside its slot: land it now
    flight.land();
    if (event.target.closest?.('[data-autoplay-toggle], [data-film], [data-film-button]')) return;
    setAutoplay(false);
  };
  // Where the phone's review stands, for the stage row
  const [progress, setProgress] = useState({ phase: 'review', step: -1, reason: null });
  // The demo opens with the approval on the phone. Autoplay's later runs, and a visitor who
  // picks an earlier stage, first run the stages up to Approval one by one.
  const [arrived, setArrived] = useState(true);
  const [runStep, setRunStep] = useState(0);
  // As the demo opens the rail fills once, up to Approval: 'before' -> 'filling' -> null
  const [landing, setLanding] = useState('before');
  // A visitor who jumped to an earlier stage watches the run walk on from there to Approval
  const [stepping, setStepping] = useState(false);
  // Remounts the phone when a jump leaves a finished review behind
  const [chatKey, setChatKey] = useState(0);
  // Counts taps on the Publish stage before anything is approved: the phone answers
  const [nudge, setNudge] = useState(0);

  const viewerRef = useRef(null);
  const flight = useFlight(viewerRef);

  useEffect(() => {
    if (!active) return undefined;
    // A frame with the rail empty first, or there is nothing to fill from
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setLanding('filling'));
    });
    const timer = setTimeout(() => setLanding(null), LANDING_MS + 300);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [active]);

  const publish = id => {
    const key = Date.now();
    const flying = flight.start(id, () =>
      setPublished(now => (now?.key === key ? { ...now, arriving: false } : now))
    );
    setPublished({ id, key, arriving: flying, landed: flying });
  };

  useEffect(() => {
    if (!active || arrived) return undefined;
    if ((!autoplay && !stepping) || reducedMotion()) {
      setArrived(true);
      return undefined;
    }
    const timer = setTimeout(() => {
      if (runStep >= APPROVAL_INDEX) {
        setArrived(true);
        setStepping(false);
      } else setRunStep(runStep + 1);
    }, stepping ? READ_STEP_MS : RUN_STEP_MS);
    return () => clearTimeout(timer);
  }, [active, arrived, autoplay, stepping, runStep]);

  // A stage label was picked. The stages before Approval replay from there; Approval is the
  // phone's review; Publish only follows an approval, so before one the phone says so.
  const jump = index => {
    setAutoplay(false);
    const decided = progress.phase !== 'review' && progress.phase !== 'why';
    if (index > APPROVAL_INDEX) {
      if (arrived && !decided) setNudge(count => count + 1);
      return;
    }
    // Leaving a finished or half-finished review behind: start the phone's review again
    if (decided || progress.phase === 'why') {
      setPublished(null);
      setChatKey(key => key + 1);
    }
    if (index === APPROVAL_INDEX) {
      setStepping(false);
      setArrived(true);
      setRunStep(APPROVAL_INDEX);
      return;
    }
    setRunStep(index);
    setArrived(false);
    setStepping(true);
  };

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
      ref={viewerRef}
      className={frames.viewer}
      data-pipeline-viewer
      onPointerDownCapture={takeOver}
      onKeyDownCapture={takeOver}
      onWheelCapture={takeOver}
    >
      <PipelineStages
        progress={{ ...progress, running: !arrived, runStep, landing }}
        onJump={jump}
      />
      <div className={`${frames.stage} ${styles.devices}`}>
        <figure className={frames.device} data-frame="laptop">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.laptopScreen}`} data-frame-screen>
              {/* Under the film, the page takes no focus or input (React 18: `inert` as a string) */}
              <div className={styles.under} inert={film.open ? '' : undefined}>
                <ChannelPage
                  active={active}
                  phase={progress.phase}
                  step={progress.step}
                  published={published}
                />
              </div>
              <DemoFilm film={films.pipeline} title="AlcarazAttack AI pipeline" open={film.open} onDone={film.end} />
            </div>
          </div>
          <div className={frames.base} aria-hidden />
        </figure>
        <figure className={frames.device} data-frame="phone">
          <div className={frames.bezel}>
            <div className={`${frames.screen} ${styles.phoneScreen}`} data-frame-screen>
              <TelegramChat
                key={chatKey}
                nudge={nudge}
                active={active}
                autoplay={autoplay}
                arrived={arrived}
                onPublished={publish}
                onReset={reset}
                onProgress={setProgress}
              />
            </div>
          </div>
        </figure>
      </div>
      {flight.picture}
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
        <button type="button" className={frames.reset} onClick={film.start} disabled={film.open} data-film-button>
          Film
        </button>
        <a className={frames.cta} href={CHANNEL.url} target="_blank" rel="noreferrer">
          Open {CHANNEL.handle}
        </a>
      </div>
    </div>
  );
}

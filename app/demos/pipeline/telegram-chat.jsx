import { useCallback, useEffect, useRef, useState } from 'react';
import { CHANNEL } from './channel-data';
import {
  APPROVAL_NEXT,
  APPROVAL_PREVIEW,
  APPROVAL_TITLE,
  APPROVE_LABEL,
  DETAILS_ACTION,
  DETAILS_LINES,
  DETAILS_TITLE,
  HASH_MISMATCH,
  HASH_STEP,
  PUBLISH_STEPS,
  REJECT_LABEL,
  REJECT_REASONS,
  REVIEW,
  STATUS,
  TOAST,
} from './pipeline-data';
import styles from './telegram-chat.module.css';

const STEP_MS = 750;
const TOAST_MS = 1400;
// Autoplay: until the visitor touches the demo it reviews the Short by itself, in turn
// approving it, rejecting it, and approving it when the file changed after approval, so each
// outcome shows without a tap
// The review waits for the visitor: the keys show at once and nothing is tapped for them.
// Only a visitor who has not touched the demo at all gets the run played for them, after a
// long idle (the demo's caption says it plays on its own); any touch cancels that for good.
const AUTO_SHOW_KEYS_MS = 2600;
const AUTO_START_MS = 30000;
const AUTO_PRESS_MS = 450;
const AUTO_REASON_MS = 1500;
const AUTO_REPLAY_MS = 6500;
// The run's own caption names Djokovic on a Kyrgios clip: the reason a reviewer would pick
const AUTO_REASON = 'bad_metadata';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// A Telegram chat with the pipeline's bot, drawn in HTML so it stays sharp at any size.
// It posts the real approval request for a Short; Approve walks the publish steps the
// pipeline runs and then calls onPublished, Reject asks why, as the bot does.
// phase: review -> publishing -> published | failed  ·  review -> why -> rejected
// autoplay: true until the visitor interacts; the chat then taps its own keys in a loop
export function TelegramChat({
  active = true,
  autoplay = false,
  arrived = true,
  onPublished,
  onReset,
  onProgress,
  nudge = 0,
}) {
  const [phase, setPhase] = useState('review');
  const ended = phase === 'published' || phase === 'rejected' || phase === 'failed';
  const [step, setStep] = useState(-1);
  const [reason, setReason] = useState(null);
  const [toast, setToast] = useState(null);
  // The key autoplay is about to tap, drawn pressed so the tap reads as a tap
  const [pressing, setPressing] = useState(null);
  // The banner Telegram shows when the approval arrives, and the Short playing in it
  const [banner, setBanner] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const runs = useRef(0);
  // Autoplay never moves focus: only a visitor's own tap does
  const autoRef = useRef(autoplay);
  autoRef.current = autoplay;
  const timers = useRef([]);
  const chatRef = useRef(null);
  const approveRef = useRef(null);
  const keyboardRef = useRef(null);
  const videoRef = useRef(null);
  const requestRef = useRef(null);
  const reasonRef = useRef(null);
  const endRef = useRef(null);
  const statusRef = useRef(null);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const later = (ms, fn) => timers.current.push(setTimeout(fn, ms));

  const showToast = useCallback(text => {
    setToast({ text, key: Date.now() });
    timers.current.push(setTimeout(() => setToast(null), TOAST_MS));
  }, []);

  // Scroll the chat only, never the page. Layout offsets, not on-screen boxes: the bubbles
  // may still be rising into place.
  const scrollChat = top =>
    chatRef.current?.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
  const keysInView = () => {
    const chat = chatRef.current;
    const keys = keyboardRef.current;
    if (chat && keys)
      scrollChat(keys.offsetTop + keys.offsetHeight + 12 - chat.clientHeight);
  };

  // On a phone the devices stack and the page scrolls: bring the review keys into view of the
  // page too, clear of the stage row pinned above them (the chat itself scrolls separately)
  const revealKeys = useCallback(() => {
    const keys = keyboardRef.current;
    const frame = keys?.closest('[data-frame]');
    if (!keys || !frame) return;
    let scroller = frame.parentElement;
    while (scroller && scroller !== document.body) {
      const { overflowY } = getComputedStyle(scroller);
      if (
        /(auto|scroll)/.test(overflowY) &&
        scroller.scrollHeight > scroller.clientHeight + 1
      )
        break;
      scroller = scroller.parentElement;
    }
    const root =
      !scroller || scroller === document.body ? document.scrollingElement : scroller;
    const view =
      root === document.scrollingElement
        ? { top: 0, bottom: window.innerHeight }
        : root.getBoundingClientRect();
    const pinned = frame
      .closest('[data-pipeline-viewer]')
      ?.querySelector('[data-pipeline-run]');
    const top = view.top + (pinned ? pinned.offsetHeight : 0) + 8;
    const bottom = Math.min(view.bottom, window.innerHeight) - 24;
    const box = keys.getBoundingClientRect();
    let delta = 0;
    if (box.bottom > bottom) delta = box.bottom - bottom;
    else if (box.top < top) delta = box.top - top;
    // Never push the top of the keys (the Approve key) above the pinned row
    if (box.top - delta < top) delta = box.top - top;
    if (Math.abs(delta) > 2)
      root.scrollBy({ top: delta, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, []);

  // Keep the newest message in view. In review the request and its keys don't fit on screen
  // together: autoplay opens on the Short playing and scrolls to the keys before it taps;
  // a visitor gets the keys straight away.
  useEffect(() => {
    const chat = chatRef.current;
    if (!chat) return undefined;
    if (phase === 'review' && keyboardRef.current) {
      if (autoRef.current && requestRef.current) {
        scrollChat(requestRef.current.offsetTop - 8);
        return undefined;
      }
      keysInView();
      // Once the chat has settled (and the keys have risen into place)
      const timer = setTimeout(revealKeys, 700);
      return () => clearTimeout(timer);
    }
    scrollChat(chat.scrollHeight);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step, arrived]);

  // tampered: the file changed after approval, so the SHA-256 check stops the run there
  const approve = ({ tampered = false } = {}) => {
    clear();
    showToast(TOAST.approved);
    setPhase('publishing');
    setStep(0);
    if (!autoRef.current) statusRef.current?.focus({ preventScroll: true });
    const ms = reducedMotion() ? 150 : STEP_MS;
    const stopAt = tampered
      ? PUBLISH_STEPS.findIndex(item => item.id === HASH_STEP)
      : PUBLISH_STEPS.length;
    PUBLISH_STEPS.forEach((_, index) => {
      if (index === 0 || index > stopAt) return;
      later(ms * index, () => setStep(index));
    });
    if (tampered) {
      later(ms * (stopAt + 1), () => setPhase('failed'));
      return;
    }
    later(ms * PUBLISH_STEPS.length, () => {
      setPhase('published');
      onPublished?.(REVIEW.id);
    });
  };

  const reject = () => {
    clear();
    showToast(TOAST.why);
    setPhase('why');
  };

  const pickReason = picked => {
    showToast(TOAST.rejected);
    setReason(picked);
    setPhase('rejected');
  };

  const reset = () => {
    clear();
    setPhase('review');
    setStep(-1);
    setReason(null);
    setToast(null);
    onReset?.();
    chatRef.current?.scrollTo({ top: 0 });
    if (!autoRef.current)
      requestAnimationFrame(() => approveRef.current?.focus({ preventScroll: true }));
  };

  const other = () => showToast('In this demo: Approve or Reject');

  // The stage row's Publish was tapped before anything was approved: say why it waits, and
  // point at the key that starts it
  useEffect(() => {
    if (!nudge || phase !== 'review' || !arrived) return;
    showToast('Nothing publishes until you tap Approve');
    keysInView();
    const timer = setTimeout(revealKeys, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudge]);

  // Tell the stage row above the devices where the run stands
  useEffect(() => {
    onProgress?.({ phase, step, reason });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step, reason]);

  // The approval lands: a notification while autoplay runs. The Short itself is a still with a
  // play key until the visitor presses it: YouTube's player (and its scripts) load then, once,
  // and it keeps playing, muted, through later runs.
  useEffect(() => {
    if (!arrived || !active) return undefined;
    if (!autoRef.current || reducedMotion()) return undefined;
    setBanner(true);
    const timer = setTimeout(() => setBanner(false), 2600);
    return () => {
      clearTimeout(timer);
      setBanner(false);
    };
  }, [arrived, active]);

  // Show the Short only once YouTube says it is playing, and a beat later, when the player's
  // start-up overlay (title, play state) has cleared; the still stays up until then. The
  // embed's postMessage API reports the state without loading YouTube's script here.
  useEffect(() => {
    if (!videoOn) return undefined;
    let shown;
    const reveal = delay => {
      clearTimeout(shown);
      shown = setTimeout(() => setVideoReady(true), delay);
    };
    const onMessage = event => {
      if (event.source !== videoRef.current?.contentWindow) return;
      let data;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      const state =
        data?.info?.playerState ?? (data?.event === 'onStateChange' ? data.info : null);
      if (state === 1) reveal(1600);
    };
    window.addEventListener('message', onMessage);
    // If the player never reports (blocked autoplay, an extension), the still stays
    const fallback = setTimeout(() => reveal(0), 9000);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(fallback);
      clearTimeout(shown);
    };
  }, [videoOn]);

  const listen = () =>
    videoRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: 'review', channel: 'widget' }),
      '*'
    );

  // Autoplay: tap through one review, wait on the outcome, start the next run
  useEffect(() => {
    if (!active || !autoplay || !arrived || reducedMotion()) return undefined;
    const pending = [];
    const at = (ms, fn) => pending.push(setTimeout(fn, ms));
    const tap = (ms, key, fn) => {
      at(ms, () => setPressing(key));
      at(ms + AUTO_PRESS_MS, () => {
        setPressing(null);
        fn();
      });
    };
    if (phase === 'review') {
      const turn = runs.current % 3;
      at(AUTO_SHOW_KEYS_MS, () => {
        keysInView();
        at(700, revealKeys);
      });
      if (turn === 1) tap(AUTO_START_MS, 'reject', reject);
      else tap(AUTO_START_MS, 'approve', () => approve({ tampered: turn === 2 }));
    } else if (phase === 'why') {
      const picked = REJECT_REASONS.find(item => item.id === AUTO_REASON);
      tap(AUTO_REASON_MS, picked.id, () => pickReason(picked));
    } else if (ended) {
      at(AUTO_REPLAY_MS, () => {
        runs.current += 1;
        reset();
      });
    }
    return () => {
      pending.forEach(clearTimeout);
      setPressing(null);
    };
    // The handlers are rebuilt each render but read only refs and setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, autoplay, arrived, phase]);

  // Move focus to what replaced the control that was just pressed
  useEffect(() => {
    if (autoRef.current) return;
    if (phase === 'why') reasonRef.current?.focus({ preventScroll: true });
    if (ended) endRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const approved = phase === 'publishing' || phase === 'published' || phase === 'failed';
  const decided = approved || phase === 'rejected';
  const statusLines =
    phase === 'publishing'
      ? STATUS.publishing
      : phase === 'published'
      ? STATUS.published
      : phase === 'failed'
      ? STATUS.stopped
      : phase === 'rejected'
      ? reason?.route
        ? STATUS.revising
        : STATUS.rejected
      : null;

  return (
    <div className={styles.tg} data-phase={phase}>
      <div className={styles.statusBar} aria-hidden>
        <span>9:41</span>
        <span className={styles.statusIcons}>
          <i className={styles.signal} />
          <i className={styles.battery} />
        </span>
      </div>

      <header className={styles.header}>
        <span className={styles.back} aria-hidden>
          ‹ Chats
        </span>
        <span className={styles.peer}>
          <span className={styles.peerName}>AlcarazAttack</span>
          <span className={styles.peerMeta}>bot</span>
        </span>
        <img className={styles.peerAvatar} src={CHANNEL.avatar} alt="" />
      </header>

      <div
        ref={chatRef}
        className={styles.chat}
        role="log"
        aria-label="Telegram chat with the pipeline bot"
      >
        <p className={styles.day}>Today</p>
        {!arrived && <p className={styles.day}>The pipeline is preparing a Short…</p>}

        {/* The review: the render as a video, the approval caption, its keyboard */}
        <article
          ref={requestRef}
          className={styles.bubble}
          aria-label="Approval request"
          hidden={!arrived}
        >
          <div className={styles.video}>
            <img
              className={styles.videoBlur}
              src={`https://i.ytimg.com/vi/${REVIEW.id}/mqdefault.jpg`}
              width="320"
              height="180"
              alt=""
              aria-hidden
              decoding="async"
            />
            <img
              className={styles.videoFrame}
              src={`https://i.ytimg.com/vi/${REVIEW.id}/sddefault.jpg`}
              width="640"
              height="480"
              alt={`The render under review: ${REVIEW.title}`}
              decoding="async"
            />
            {/* The Short itself, muted and looping, in YouTube's own player */}
            {videoOn && (
              <iframe
                ref={videoRef}
                className={styles.videoLive}
                data-ready={videoReady || undefined}
                src={`https://www.youtube-nocookie.com/embed/${
                  REVIEW.id
                }?autoplay=1&mute=1&loop=1&playlist=${
                  REVIEW.id
                }&controls=0&playsinline=1&rel=0&modestbranding=1&disablekb=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(
                  origin
                )}`}
                title={`${REVIEW.title}, playing muted`}
                allow="autoplay; encrypted-media"
                tabIndex={-1}
                onLoad={listen}
              />
            )}
            <span className={styles.videoMeta} aria-hidden>
              {REVIEW.duration}
            </span>
            {!videoOn && (
              <button
                type="button"
                className={styles.videoPlay}
                aria-label={`Play the render: ${REVIEW.title}, muted`}
                onClick={() => setVideoOn(true)}
              />
            )}
            {videoOn && !videoReady && <span className={styles.videoPlay} aria-hidden />}
          </div>
          <div className={styles.text}>
            <p>{APPROVAL_TITLE}</p>
            <p>
              {APPROVAL_PREVIEW.replace('(@alcarazattack)', '')}(
              <span className={styles.mention}>@alcarazattack</span>)
            </p>
            {decided ? (
              <p className={styles.stamp} data-tone={approved ? 'ok' : 'no'}>
                <b>Status:</b>{' '}
                {approved ? '✅ Approved (Publishing Live...)' : '❌ Rejected (Canceled)'}
              </p>
            ) : (
              <p>{APPROVAL_NEXT}</p>
            )}
            <span className={styles.time}>09:45</span>
          </div>
        </article>

        {phase === 'review' && arrived && (
          <div
            ref={keyboardRef}
            className={styles.keyboard}
            data-hinted
            role="group"
            aria-label="Review"
          >
            <div className={styles.row}>
              <button
                ref={approveRef}
                type="button"
                className={`${styles.key} ${styles.approve}`}
                data-pressed={pressing === 'approve' || undefined}
                onClick={() => approve()}
                disabled={!active}
              >
                {APPROVE_LABEL}
                <span className={styles.hint} aria-hidden>
                  Tap Approve
                </span>
              </button>
              <button
                type="button"
                className={styles.key}
                data-pressed={pressing === 'reject' || undefined}
                onClick={reject}
                disabled={!active}
              >
                {REJECT_LABEL}
              </button>
            </div>
            <div className={styles.row}>
              <button type="button" className={styles.key} data-muted onClick={other}>
                Revise metadata
              </button>
            </div>
            <div className={styles.row}>
              <button type="button" className={styles.key} data-muted onClick={other}>
                Add feedback
              </button>
              <button type="button" className={styles.key} data-muted onClick={other}>
                Name players
              </button>
            </div>
          </div>
        )}

        {phase === 'why' && (
          <div className={styles.keyboard} role="group" aria-label="Why reject?">
            {REJECT_REASONS.map((item, index) => (
              <div className={styles.row} key={item.id}>
                <button
                  ref={index === 0 ? reasonRef : undefined}
                  type="button"
                  className={styles.key}
                  data-pressed={pressing === item.id || undefined}
                  onClick={() => pickReason(item)}
                >
                  {item.label}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* The details reply; once decided, the bot edits it into the run's status */}
        <article
          ref={statusRef}
          tabIndex={-1}
          className={styles.bubble}
          hidden={!arrived}
          aria-live="polite"
          aria-label={statusLines ? 'Pipeline update' : 'Exact post details'}
        >
          <div className={styles.text}>
            <blockquote className={styles.quote}>
              <img src={`https://i.ytimg.com/vi/${REVIEW.id}/default.jpg`} alt="" />
              <span>
                <b>AlcarazAttack</b>
                <span>{APPROVAL_TITLE}</span>
              </span>
            </blockquote>
            {statusLines ? (
              <>
                <p>
                  <b>{statusLines[0]}</b>
                </p>
                <p>{statusLines[1]}</p>
              </>
            ) : (
              <>
                <p>{DETAILS_TITLE}</p>
                <p>{DETAILS_ACTION}</p>
                <dl className={styles.details}>
                  {DETAILS_LINES.map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}:</dt> <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            <span className={styles.time}>09:45</span>
          </div>
        </article>

        {/* Behind the scenes: what the pipeline does between the tap and the post */}
        {approved && (
          <section className={styles.steps} aria-label="Behind the scenes">
            <p className={styles.stepsTitle}>Behind the scenes</p>
            <ol>
              {PUBLISH_STEPS.map((item, index) => (
                <li
                  key={item.id}
                  data-state={
                    index < step || phase === 'published'
                      ? 'done'
                      : index === step
                      ? phase === 'failed'
                        ? 'failed'
                        : 'active'
                      : 'todo'
                  }
                >
                  <span className={styles.dot} aria-hidden />
                  <span className={styles.stepText}>
                    <b>
                      {phase === 'failed' && index === step
                        ? 'SHA-256 mismatch: stopped on purpose'
                        : item.label}
                    </b>
                    <span>
                      {phase === 'failed' && index === step ? (
                        <code>ValueError: {HASH_MISMATCH}</code>
                      ) : (
                        item.detail
                      )}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <p className={styles.stepsNote}>
              {phase === 'failed'
                ? 'The safety check working as designed: this run shows a file changed after approval, so it stops before the upload and nothing is published.'
                : 'Any failed check stops the run before the upload: publishing fails closed.'}
            </p>
          </section>
        )}

        {phase === 'rejected' && (
          <section className={styles.steps} aria-label="Behind the scenes">
            <p className={styles.stepsTitle}>Behind the scenes</p>
            {reason?.route ? (
              <p className={styles.stepsBody}>
                “{reason.label}” routes the run back to <code>{reason.route}</code>:{' '}
                {reason.fix.toLowerCase()}. A new render comes back here for review.
                Nothing was published.
              </p>
            ) : (
              <p className={styles.stepsBody}>
                “Other” names nothing the pipeline can repair, so the run ends. The
                feedback is saved; nothing was published.
              </p>
            )}
          </section>
        )}
      </div>

      <footer className={styles.composer}>
        {ended ? (
          <button ref={endRef} type="button" className={styles.replay} onClick={reset}>
            ↺ Replay the review
          </button>
        ) : (
          <span className={styles.input} aria-hidden>
            Message
          </span>
        )}
      </footer>

      {banner && (
        <div className={styles.banner} aria-hidden>
          <img src={CHANNEL.avatar} alt="" />
          <span>
            <b>AlcarazAttack</b>
            <span>{APPROVAL_TITLE}</span>
          </span>
        </div>
      )}

      <p className={styles.toastRegion} role="status">
        {toast && (
          <span key={toast.key} className={styles.toast}>
            {toast.text}
          </span>
        )}
      </p>
    </div>
  );
}

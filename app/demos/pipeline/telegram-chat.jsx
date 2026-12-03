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
// Autoplay: until the visitor touches the demo it reviews the Short by itself, approving on
// even runs and rejecting on odd ones, so both outcomes show without a tap
const AUTO_START_MS = 3400;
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
// phase: review -> publishing -> published | review -> why -> rejected
// autoplay: true until the visitor interacts; the chat then taps its own keys in a loop
export function TelegramChat({
  active = true,
  autoplay = false,
  arrived = true,
  onPublished,
  onReset,
  onProgress,
}) {
  const [phase, setPhase] = useState('review');
  const [step, setStep] = useState(-1);
  const [reason, setReason] = useState(null);
  const [toast, setToast] = useState(null);
  // The key autoplay is about to tap, drawn pressed so the tap reads as a tap
  const [pressing, setPressing] = useState(null);
  // The banner Telegram shows when the approval arrives, and the Short playing in it
  const [banner, setBanner] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const runs = useRef(0);
  // Autoplay never moves focus: only a visitor's own tap does
  const autoRef = useRef(autoplay);
  autoRef.current = autoplay;
  const timers = useRef([]);
  const chatRef = useRef(null);
  const approveRef = useRef(null);
  const keyboardRef = useRef(null);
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
    if (chat && keys) scrollChat(keys.offsetTop + keys.offsetHeight + 12 - chat.clientHeight);
  };

  // Keep the newest message in view. In review the request and its keys don't fit on screen
  // together: autoplay opens on the Short playing and scrolls to the keys before it taps;
  // a visitor gets the keys straight away.
  useEffect(() => {
    const chat = chatRef.current;
    if (!chat) return;
    if (phase === 'review' && keyboardRef.current) {
      if (autoRef.current && requestRef.current) scrollChat(requestRef.current.offsetTop - 8);
      else keysInView();
      return;
    }
    scrollChat(chat.scrollHeight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step, arrived]);

  const approve = () => {
    clear();
    showToast(TOAST.approved);
    setPhase('publishing');
    setStep(0);
    if (!autoRef.current) statusRef.current?.focus({ preventScroll: true });
    const ms = reducedMotion() ? 150 : STEP_MS;
    PUBLISH_STEPS.forEach((_, index) => {
      if (index === 0) return;
      later(ms * index, () => setStep(index));
    });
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

  // Tell the stage row above the devices where the run stands
  useEffect(() => {
    onProgress?.({ phase, step, reason });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, step, reason]);

  // The approval lands: a notification while autoplay runs, and the Short starts playing
  // (once: it keeps playing, muted, through later runs)
  useEffect(() => {
    if (!arrived || !active) return undefined;
    if (!reducedMotion()) setVideoOn(true);
    if (!autoRef.current || reducedMotion()) return undefined;
    setBanner(true);
    const timer = setTimeout(() => setBanner(false), 2600);
    return () => {
      clearTimeout(timer);
      setBanner(false);
    };
  }, [arrived, active]);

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
      const rejectRun = runs.current % 2 === 1;
      at(AUTO_START_MS - 900, keysInView);
      tap(AUTO_START_MS, rejectRun ? 'reject' : 'approve', rejectRun ? reject : approve);
    } else if (phase === 'why') {
      const picked = REJECT_REASONS.find(item => item.id === AUTO_REASON);
      tap(AUTO_REASON_MS, picked.id, () => pickReason(picked));
    } else if (phase === 'published' || phase === 'rejected') {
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
    if (phase === 'published' || phase === 'rejected')
      endRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const decided = phase === 'publishing' || phase === 'published' || phase === 'rejected';
  const approved = phase === 'publishing' || phase === 'published';
  const statusLines =
    phase === 'publishing'
      ? STATUS.publishing
      : phase === 'published'
      ? STATUS.published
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
              src={`https://i.ytimg.com/vi/${REVIEW.id}/hqdefault.jpg`}
              alt=""
              aria-hidden
            />
            <img
              className={styles.videoFrame}
              src={`https://i.ytimg.com/vi/${REVIEW.id}/oar2.jpg`}
              alt={`The render under review: ${REVIEW.title}`}
              decoding="async"
            />
            {/* The Short itself, muted and looping, in YouTube's own player */}
            {videoOn && (
              <iframe
                className={styles.videoLive}
                data-ready={videoReady || undefined}
                src={`https://www.youtube-nocookie.com/embed/${REVIEW.id}?autoplay=1&mute=1&loop=1&playlist=${REVIEW.id}&controls=0&playsinline=1&rel=0&modestbranding=1&disablekb=1`}
                title={`${REVIEW.title}, playing muted`}
                allow="autoplay; encrypted-media"
                tabIndex={-1}
                onLoad={() => setVideoReady(true)}
              />
            )}
            <span className={styles.videoMeta} aria-hidden>
              {REVIEW.duration}
            </span>
            {!videoReady && <span className={styles.videoPlay} aria-hidden />}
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
                onClick={approve}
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
                      ? 'active'
                      : 'todo'
                  }
                >
                  <span className={styles.dot} aria-hidden />
                  <span className={styles.stepText}>
                    <b>{item.label}</b>
                    <span>{item.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className={styles.stepsNote}>
              Any failed check stops the run before the upload: publishing fails closed.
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
        {phase === 'published' || phase === 'rejected' ? (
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

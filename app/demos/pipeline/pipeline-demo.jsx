import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APPROVE_LABEL,
  MAX_ROUNDS,
  NODES,
  REJECT_REASONS,
  REVIEW_DURATION,
  REVIEW_HOOK,
  STATUS,
  approvalCaption,
  detailsText,
} from './pipeline-data';
import { TopShort } from './top-short';
import styles from './pipeline-demo.module.css';

const STEP_MS = 420;
const nodeIndex = id => NODES.findIndex(node => node.id === id);

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function clock() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function sha256(text) {
  try {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

const short = hash => (hash ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : '…');

export default function PipelineDemo() {
  // nodes: index -> 'done' | 'active' | 'skipped'
  const [nodes, setNodes] = useState({});
  const [messages, setMessages] = useState([]);
  const [log, setLog] = useState([]);
  const [typing, setTyping] = useState(false);
  const [landed, setLanded] = useState(false);
  const timers = useRef([]);
  const threadRef = useRef();
  const logRef = useRef();
  const digest = useRef(null);
  const round = useRef(0);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  // Runs [delay, fn] steps one after another; reduced motion makes them near-instant.
  const play = useCallback(steps => {
    const scale = prefersReducedMotion() ? 0.1 : 1;
    let at = 0;
    for (const [delay, fn] of steps) {
      at += delay * scale;
      timers.current.push(setTimeout(fn, at));
    }
  }, []);

  const note = useCallback(text => {
    setLog(current => [...current, { id: current.length, text }]);
  }, []);

  const markNode = useCallback((index, state) => {
    setNodes(current => ({ ...current, [index]: state }));
  }, []);

  const editVideo = useCallback((id, patch) => {
    setMessages(current => current.map(m => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  // Walk the graph from `fromId` to the approval interrupt, then post the review.
  const runTo = useCallback(
    fromId => {
      const start = nodeIndex(fromId);
      const approval = nodeIndex('approval');
      const roundsRemaining = MAX_ROUNDS - round.current;
      const steps = [];
      for (let i = start; i < approval; i++) {
        steps.push([STEP_MS, () => {
          markNode(i, 'active');
          if (i > start) markNode(i - 1, 'done');
        }]);
      }
      steps.push([STEP_MS, () => {
        markNode(approval - 1, 'done');
        markNode(approval, 'active');
        note('approval: interrupt() - state checkpointed to SQLite, run paused');
        setTyping(true);
      }]);
      steps.push([700, () => {
        note(`telegram: re-hash render, require_matching_sha256 ✓, sendVideo`);
        setTyping(false);
        const id = `video-${round.current}`;
        setMessages(current => [
          ...current,
          {
            id,
            kind: 'video',
            time: clock(),
            caption: approvalCaption(roundsRemaining),
            keyboard: 'review',
            roundsRemaining,
          },
        ]);
      }]);
      steps.push([600, () => {
        setMessages(current => [
          ...current,
          {
            id: `details-${round.current}`,
            kind: 'text',
            time: clock(),
            text: detailsText(roundsRemaining),
          },
        ]);
      }]);
      play(steps);
    },
    [markNode, note, play]
  );

  const start = useCallback(() => {
    clear();
    round.current = 0;
    setNodes({});
    setMessages([]);
    setLog([]);
    setTyping(false);
    setLanded(false);
    note(
      `approval_sha256 over the post details: ${short(digest.current)} (computed in your browser)`
    );
    runTo('preflight');
  }, [note, runTo]);

  useEffect(() => {
    let live = true;
    sha256(detailsText(MAX_ROUNDS)).then(hash => {
      if (!live) return;
      digest.current = hash;
      start();
    });
    return () => {
      live = false;
      clear();
    };
  }, [start]);

  useEffect(() => {
    // Instant, so a new button is in view the moment it appears (bubbles animate in anyway)
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages, typing]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  // A pressed button leaves the page (or its keyboard changes): keep focus in the chat
  // instead of letting it drop to <body>.
  const keepFocus = () => threadRef.current?.focus({ preventScroll: true });

  // Decisions never cancel pending steps: the details reply may still be on its way.
  const approve = message => {
    keepFocus();
    editVideo(message.id, { caption: STATUS.publishing, keyboard: null });
    note(`resume: Command(approved, approval_sha256=${short(digest.current)})`);
    play([
      [500, () => note('graph: render and post-detail digests match → publish')],
      [400, () => {
        markNode(nodeIndex('approval'), 'done');
        markNode(nodeIndex('publish'), 'active');
        note('publish: PublishLedger.claim(source, destination, digest) - one SQLite transaction');
      }],
      [900, () => note('publish: upload to YouTube Shorts → provider accepted')],
      [500, () => {
        markNode(nodeIndex('publish'), 'done');
        editVideo(message.id, { caption: STATUS.published });
        note('END - published exactly once');
        setLanded(true);
      }],
    ]);
  };

  const reject = message => {
    keepFocus();
    if (message.roundsRemaining > 0) {
      editVideo(message.id, { keyboard: 'reasons' });
      note('telegram: Reject asks for a reason; the review stays open');
      return;
    }
    finishRejected(message);
  };

  const finishRejected = message => {
    editVideo(message.id, { caption: STATUS.rejected, keyboard: null });
    markNode(nodeIndex('approval'), 'done');
    note('END - fail-closed: feedback saved, nothing published');
  };

  const chooseReason = (message, reason) => {
    keepFocus();
    editVideo(message.id, { caption: STATUS.revising, keyboard: null });
    note(`resume: Command(rejected, reason=${reason.id})`);
    play([
      [600, () => {
        markNode(nodeIndex('approval'), 'done');
        if (reason.route === 'end') {
          note(`revision: ${reason.summary} → END`);
          finishRejected(message);
          return;
        }
        round.current += 1;
        note(
          `revision ${round.current}/${MAX_ROUNDS}: ${reason.summary} → ${reason.route}` +
            ' (this demo reuses the same post details)'
        );
        setNodes(current => {
          const next = { ...current };
          for (let i = nodeIndex(reason.route); i <= nodeIndex('approval'); i++) delete next[i];
          return next;
        });
        runTo(reason.route);
      }],
    ]);
  };

  const hint = text => note(`${text} (not part of this demo)`);

  return (
    <div className={styles.app}>
      <section className={styles.rail} aria-label="LangGraph run">
        <p className={styles.kicker}>LangGraph run</p>
        <ol className={styles.nodes}>
          {NODES.map((node, index) => (
            <li key={node.id} className={styles.node} data-state={nodes[index] || 'waiting'}>
              <span className={styles.dot} aria-hidden />
              <span className={styles.nodeText}>
                <code className={styles.nodeName}>{node.id}</code>
                <span className={styles.nodeNote}>{node.note}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className={styles.kicker}>Under the hood</p>
        <ol className={styles.log} ref={logRef}>
          {log.map(entry => (
            <li key={entry.id}>{entry.text}</li>
          ))}
        </ol>
      </section>

      <section className={styles.chat} aria-label="Telegram review chat">
        <header className={styles.header}>
          <span className={styles.avatar} aria-hidden>
            AA
          </span>
          <div className={styles.who}>
            <p className={styles.botName}>AlcarazAttack pipeline</p>
            <p className={styles.botMeta}>{typing ? 'sending a video…' : 'bot'}</p>
          </div>
          <button className={styles.reset} type="button" onClick={start}>
            Reset
          </button>
        </header>

        <div className={styles.thread} ref={threadRef} tabIndex={-1}>
          <p className={styles.dayChip}>Recreated from the real bot&apos;s messages</p>
          {messages.map(message =>
            message.kind === 'video' ? (
              <VideoMessage
                key={message.id}
                message={message}
                onApprove={() => approve(message)}
                onReject={() => reject(message)}
                onReason={reason => chooseReason(message, reason)}
                onHint={hint}
              />
            ) : (
              <TextMessage key={message.id} message={message} />
            )
          )}
          {typing && (
            <div className={`${styles.bubble} ${styles.typing}`} aria-hidden>
              <span />
              <span />
              <span />
            </div>
          )}
        </div>
        <p className={styles.srOnly} aria-live="polite">
          {messages.filter(m => m.kind === 'video').at(-1)?.caption.split('\n')[0] || ''}
        </p>
      </section>

      <TopShort landed={landed} />
    </div>
  );
}

function VideoMessage({ message, onApprove, onReject, onReason, onHint }) {
  const { caption, keyboard, roundsRemaining, time } = message;
  return (
    <div className={styles.group}>
      <div className={`${styles.bubble} ${styles.media}`}>
        {/* No match footage is hosted or captured here: the render is drawn as a card */}
        <div className={styles.preview} role="img" aria-label="The rendered Short under review">
          <span className={styles.renderTag}>render · 1080x1920</span>
          <span className={styles.renderHook}>{REVIEW_HOOK}</span>
          <span className={styles.playBadge} aria-hidden>
            ▶
          </span>
          <span className={styles.duration}>{REVIEW_DURATION}</span>
        </div>
        <p className={styles.caption}>
          {caption}
          <span className={styles.time}>{time}</span>
        </p>
      </div>

      {keyboard === 'review' && (
        <div className={styles.keyboard}>
          <div className={styles.row}>
            <button type="button" className={styles.key} data-tone="go" onClick={onApprove}>
              {APPROVE_LABEL}
            </button>
            <button type="button" className={styles.key} onClick={onReject}>
              Reject
            </button>
          </div>
          {roundsRemaining > 0 && (
            <div className={styles.row}>
              <button
                type="button"
                className={styles.key}
                onClick={() => onReason(REJECT_REASONS[0])}
              >
                Revise metadata
              </button>
            </div>
          )}
          <div className={styles.row}>
            <button
              type="button"
              className={styles.key}
              onClick={() => onHint('Add feedback: the bot waits for a typed reply')}
            >
              Add feedback
            </button>
            {roundsRemaining > 0 && (
              <button
                type="button"
                className={styles.key}
                onClick={() => onHint('Name players: a fixed roster keyboard, never free text')}
              >
                Name players
              </button>
            )}
          </div>
        </div>
      )}

      {keyboard === 'reasons' && (
        <div className={styles.keyboard}>
          {REJECT_REASONS.map(reason => (
            <div className={styles.row} key={reason.id}>
              <button type="button" className={styles.key} onClick={() => onReason(reason)}>
                {reason.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TextMessage({ message }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.bubble}>
      <p className={styles.text} data-open={open}>
        {message.text}
      </p>
      <button
        type="button"
        className={styles.more}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        {open ? 'Show less' : 'Show all details'}
      </button>
      <span className={styles.time}>{message.time}</span>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import styles from './iris-demo.module.css';

const SAMPLE = 'beach.heic';
const RADIUS = 104;
const PAD = RADIUS + 52;

const ACTIONS = [
  { id: 'convert', label: 'Convert', hint: '.jpg', icon: '⇄' },
  { id: 'compress', label: 'Compress', hint: 'smaller', icon: '⤓' },
  { id: 'pdf', label: 'Make PDF', hint: '.pdf', icon: '❡' },
  { id: 'trim', label: 'Trim', hint: 'crop', icon: '✂' },
  { id: 'redact', label: 'Redact', hint: 'hide', icon: '▮' },
  { id: 'share', label: 'Share', hint: 'link', icon: '↗' },
];

// Names are the only thing a file contributes here; contents are never read.
export function shortName(name) {
  return name.length > 40 ? `${name.slice(0, 37)}…` : name;
}

function splitName(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

export function outputName(actionId, name) {
  const [base, ext] = splitName(name);
  switch (actionId) {
    case 'convert':
      return `${base}.jpg`;
    case 'pdf':
      return `${base}.pdf`;
    case 'compress':
      return `${base}-compressed${ext}`;
    case 'trim':
      return `${base}-trimmed${ext}`;
    case 'redact':
      return `${base}-redacted${ext}`;
    default:
      return `${name} (link ready)`;
  }
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return (
    <span suppressHydrationWarning>
      {now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
    </span>
  );
}

export default function IrisDemo() {
  const desktop = useRef(null);
  const timer = useRef(null);
  const [wheel, setWheel] = useState(null); // {x, y, name}
  const [job, setJob] = useState(null); // {name, out, done}
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Move focus into the wheel so Esc and arrow/Tab work from the keyboard.
  const wheelOpen = Boolean(wheel) && !job;
  useEffect(() => {
    if (wheelOpen) desktop.current?.querySelector(`.${styles.slice}`)?.focus();
  }, [wheelOpen]);

  const open = (name, point) => {
    clearTimeout(timer.current);
    const rect = desktop.current.getBoundingClientRect();
    const clamp = (v, max) => Math.min(Math.max(v, PAD), Math.max(PAD, max - PAD));
    const x = point ? point.x - rect.left : rect.width / 2;
    const y = point ? point.y - rect.top : rect.height / 2;
    setJob(null);
    setWheel({ name, x: clamp(x, rect.width), y: clamp(y, rect.height) });
  };

  const close = () => {
    clearTimeout(timer.current);
    setWheel(null);
    setJob(null);
  };

  const run = action => {
    const out = outputName(action.id, wheel.name);
    setJob({ name: wheel.name, out, done: false, label: action.label });
    timer.current = setTimeout(() => setJob(j => j && { ...j, done: true }), 1000);
  };

  const onDrop = event => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    open(file.name, { x: event.clientX, y: event.clientY });
  };

  return (
    <div
      ref={desktop}
      className={styles.desktop}
      data-dragging={dragging || undefined}
      onDragOver={event => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !wheel) return;
        // Handled here: the demo sheet skips an Esc that is already prevented,
        // so closing the wheel leaves the sheet open.
        event.preventDefault();
        close();
        desktop.current?.querySelector(`.${styles.file}`)?.focus();
      }}
    >
      <div className={styles.menubar}>
        <span className={styles.apple} aria-hidden>
          ✦
        </span>
        <strong>Iris</strong>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span>Window</span>
        <span className={styles.clock}>
          <Clock />
        </span>
      </div>

      <button
        type="button"
        className={styles.file}
        // A click or tap opens the wheel at the centre of the desktop.
        onClick={() => open(SAMPLE, null)}
        aria-label={SAMPLE}
      >
        <span className={styles.thumb} aria-hidden />
        <span className={styles.fileName}>{SAMPLE}</span>
      </button>

      {!wheel ? (
        <p className={styles.hint}>
          Tap <b>beach.heic</b> or drop any file here
        </p>
      ) : null}

      {wheel ? (
        <>
          <div className={styles.scrim} onClick={close} aria-hidden />
          <div
            className={styles.wheel}
            style={{ left: wheel.x, top: wheel.y }}
            role="group"
            aria-label="Iris actions"
          >
            {job ? (
              <div className={styles.job} role="status">
                {job.done ? (
                  <span className={styles.result}>✓ {shortName(job.out)}</span>
                ) : (
                  <>
                    <span className={styles.working}>{job.label}…</span>
                    <span className={styles.track}>
                      <span className={styles.bar} />
                    </span>
                  </>
                )}
                <button type="button" className={styles.again} onClick={close}>
                  {job.done ? 'Done' : 'Cancel'}
                </button>
              </div>
            ) : (
              <>
                <div className={styles.center} title={wheel.name}>
                  <span className={styles.centerName}>{shortName(wheel.name)}</span>
                </div>
                {ACTIONS.map((action, i) => {
                  const angle = (i / ACTIONS.length) * Math.PI * 2 - Math.PI / 2;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={styles.slice}
                      style={{
                        '--x': `${Math.cos(angle) * RADIUS}px`,
                        '--y': `${Math.sin(angle) * RADIUS}px`,
                        '--i': i,
                      }}
                      onClick={() => run(action)}
                    >
                      <span className={styles.icon} aria-hidden>
                        {action.icon}
                      </span>
                      <span className={styles.label}>{action.label}</span>
                      <span className={styles.sub}>{action.hint}</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

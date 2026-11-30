import { useEffect, useRef, useState } from 'react';
import styles from './sweep-demo.module.css';

// Sample figures from the app's snapshot mode, which scans a generated test home folder
const GROUPS = [
  {
    id: 'junk',
    title: 'System Junk',
    note: 'Caches, logs and developer leftovers.',
    items: [
      { id: 'caches', name: 'App caches', kb: 6963 },
      { id: 'logs', name: 'Old logs', kb: 1843 },
      { id: 'dev', name: 'Developer leftovers', kb: 2560 },
    ],
  },
  {
    id: 'ai',
    title: 'AI App Leftovers',
    note: 'Cache, log and temporary files left by AI tools.',
    items: [{ id: 'aitmp', name: 'Temporary model files', kb: 1536 }],
  },
  {
    id: 'mail',
    title: 'Mail Attachments',
    note: 'Copies of attachments Mail keeps on this Mac.',
    items: [{ id: 'attach', name: 'Opened attachments', kb: 401 }],
  },
];

const FOLDERS = {
  name: 'home',
  children: [
    {
      name: 'Library',
      mb: 18.5,
      children: [
        { name: 'Caches', mb: 11.1 },
        { name: 'Application Support', mb: 5.2 },
        { name: 'Logs', mb: 2.2 },
      ],
    },
    { name: 'Movies', mb: 12 },
    { name: 'Downloads', mb: 5.7 },
    { name: '.ollama', mb: 4 },
    { name: 'Documents', mb: 2.6 },
    { name: '.Trash', mb: 2.2 },
  ],
};

// Original line icons; the demo ships none of the app's artwork
const PAGES = [
  ['check', 'Quick Check', 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z'],
  ['cleanup', 'Cleanup', 'M5 8h14l-1.2 12H6.2zM9 8V4h6v4M3 8h18'],
  ['map', 'Disk Map', 'M8 14a5 5 0 1 0 0-.1M17 8a3 3 0 1 0 0-.1M17 19a2.5 2.5 0 1 0 0-.1'],
];

function Icon({ d, className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

const CHECKS = [
  ['Cleanup'],
  ['Protection', '', 'No threats'],
  ['Performance', '', '2 tasks to run'],
  ['Applications', '', 'No vital updates'],
  ['Duplicates & Clutter', '', '1 duplicate download'],
];

const size = kb => (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);
const total = items => items.reduce((sum, item) => sum + item.kb, 0);
const ALL_ITEMS = GROUPS.flatMap(group => group.items);

export default function SweepDemo() {
  const [page, setPage] = useState('check');
  const [scan, setScan] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [review, setReview] = useState(null);
  const [picked, setPicked] = useState([]);
  const [trashed, setTrashed] = useState([]);
  const [lastClean, setLastClean] = useState([]);
  const [folder, setFolder] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);

  const startScan = () => {
    clearInterval(timer.current);
    setScan('running');
    setProgress(0);
    let value = 0;
    timer.current = setInterval(() => {
      value += 5;
      setProgress(value);
      if (value >= 100) {
        clearInterval(timer.current);
        setScan('done');
      }
    }, 80);
  };

  const left = ALL_ITEMS.filter(item => !trashed.includes(item.id));
  const group = GROUPS.find(entry => entry.id === review);
  const reviewItems = group?.items.filter(item => !trashed.includes(item.id)) ?? [];

  const openReview = id => {
    setReview(id);
    setPicked([]);
  };

  const clean = () => {
    setTrashed(list => [...list, ...picked]);
    setLastClean(picked);
    setPicked([]);
  };

  const undo = () => {
    setTrashed(list => list.filter(id => !lastClean.includes(id)));
    setLastClean([]);
  };

  const toggle = id =>
    setPicked(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));

  const bubbles = (folder ?? FOLDERS).children;
  const largest = Math.max(...bubbles.map(entry => entry.mb));

  return (
    <div className={styles.desktop}>
      <div className={styles.window} data-page={page}>
        <nav className={styles.sidebar} aria-label="Sweep sections">
          {PAGES.map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              className={styles.nav}
              aria-label={label}
              title={label}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => {
                setPage(id);
                setReview(null);
                setFolder(null);
              }}
            >
              <Icon d={icon} className={styles.navIcon} />
            </button>
          ))}
        </nav>

        <div className={styles.main}>
          {page === 'check' && scan !== 'done' && (
            <div className={styles.hero}>
              <Icon d={PAGES[0][2]} className={styles.emblem} />
              <div>
                <h3 className={styles.heroTitle}>Quick Check</h3>
                <p className={styles.sub}>A fast check across the main cleanup areas.</p>
                <ul className={styles.features}>
                  {CHECKS.map(([name]) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {page === 'check' && scan === 'done' && (
            <>
              <h3 className={styles.headline}>Here is what the scan found.</h3>
              <ul className={styles.cards}>
                <li className={styles.card}>
                  <span className={styles.label}>Cleanup</span>
                  <b>{left.length ? `${size(total(left))} of junk` : 'No junk left'}</b>
                  <button type="button" className={styles.secondary} onClick={() => setPage('cleanup')}>
                    Review in Cleanup
                  </button>
                </li>
                {CHECKS.slice(1).map(([name, , found]) => (
                  <li key={name} className={styles.card}>
                    <span className={styles.label}>{name}</span>
                    <b>{found}</b>
                  </li>
                ))}
              </ul>
            </>
          )}

          {page === 'check' && (
            <div className={styles.dock}>
              <p role="status" className={styles.status}>
                {scan === 'running' && `Scanning, ${progress}%. Nothing is changed.`}
                {scan === 'done' &&
                  (left.length ? `${size(total(left))} of junk found.` : 'No junk left.')}
              </p>
              <button
                type="button"
                className={styles.round}
                disabled={scan === 'running'}
                onClick={startScan}
                style={{ '--progress': `${scan === 'running' ? progress : 0}%` }}
              >
                {scan === 'done' ? 'Scan again' : 'Scan'}
              </button>
            </div>
          )}

          {page === 'cleanup' && !group && (
            <>
              <h3 className={styles.headline}>
                {left.length
                  ? `There are ${size(total(left))} of junk files.`
                  : 'Nothing left to clean.'}
              </h3>
              <ul className={styles.cards}>
                {GROUPS.map(entry => {
                  const kb = total(entry.items.filter(item => !trashed.includes(item.id)));
                  return (
                    <li key={entry.id} className={styles.card}>
                      <b>
                        {kb ? `${size(kb)} of ` : 'No '}
                        {entry.title}
                      </b>
                      <span>{entry.note}</span>
                      <button
                        type="button"
                        className={styles.secondary}
                        aria-label={`Review ${entry.title}`}
                        disabled={!kb}
                        onClick={() => openReview(entry.id)}
                      >
                        Review
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {page === 'cleanup' && group && (
            <div className={styles.panel}>
              <button type="button" className={styles.secondary} onClick={() => setReview(null)}>
                Back
              </button>
              <h3 className={styles.title}>{group.title}</h3>
              <ul className={styles.rows}>
                {reviewItems.map(item => (
                  <li key={item.id}>
                    <label className={styles.row}>
                      <input
                        type="checkbox"
                        checked={picked.includes(item.id)}
                        onChange={() => toggle(item.id)}
                      />
                      <span>{item.name}</span>
                      <span className={styles.size}>{size(item.kb)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {reviewItems.length === 0 && <p className={styles.sub}>Nothing left here.</p>}
              <button type="button" className={styles.primary} disabled={!picked.length} onClick={clean}>
                Clean
              </button>
              <p role="status" className={styles.result}>
                {lastClean.length > 0 &&
                  `${size(total(ALL_ITEMS.filter(i => lastClean.includes(i.id))))} moved to the Trash.`}
              </p>
              {lastClean.length > 0 && (
                <button type="button" className={styles.secondary} onClick={undo}>
                  Undo
                </button>
              )}
            </div>
          )}

          {page === 'map' && (
            <>
              <h3 className={styles.title}>Disk Map</h3>
              <p className={styles.sub}>
                {folder ? `home / ${folder.name}` : 'home. Click Library to look inside.'}
              </p>
              {folder && (
                <button type="button" className={styles.secondary} onClick={() => setFolder(null)}>
                  Back to home
                </button>
              )}
              <ul className={styles.bubbles}>
                {bubbles.map(entry => {
                  const px = Math.round(76 + 84 * Math.sqrt(entry.mb / largest));
                  const Tag = entry.children ? 'button' : 'div';
                  return (
                    <li key={entry.name}>
                      <Tag
                        {...(entry.children && { type: 'button', onClick: () => setFolder(entry) })}
                        className={styles.bubble}
                        style={{ width: px, height: px }}
                      >
                        <span>{entry.name}</span>
                        <b>{entry.mb} MB</b>
                      </Tag>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

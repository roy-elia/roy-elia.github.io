import { useMemo, useState } from 'react';
import styles from './clipper-demo.module.css';

const SAMPLES = [
  { id: 1, text: 'https://github.com/roy-elia', source: 'Safari', pinned: false },
  { id: 2, text: 'git rebase -i HEAD~3', source: 'Terminal', pinned: false },
  { id: 3, text: 'Sticky cart ships Friday', source: 'Notes', pinned: false },
  { id: 4, text: '#3dd68c', source: 'Figma', pinned: false },
];

const MCP_RESULT = JSON.stringify(
  { clips: [{ text: 'git rebase -i HEAD~3', source: 'Terminal', pinned: false }] },
  null,
  2
);

function ClipRow({ clip, onPin }) {
  return (
    <li className={styles.row}>
      <span className={styles.clipText}>{clip.text}</span>
      <span className={styles.source}>{clip.source}</span>
      <button
        type="button"
        className={styles.pin}
        aria-pressed={clip.pinned}
        aria-label={`${clip.pinned ? 'Unpin' : 'Pin'} ${clip.text}`}
        onClick={() => onPin(clip.id)}
      >
        {clip.pinned ? '★' : '☆'}
      </button>
    </li>
  );
}

export default function ClipperDemo() {
  const [clips, setClips] = useState(SAMPLES);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('clips');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clips.filter(clip => !q || clip.text.toLowerCase().includes(q));
  }, [clips, query]);
  const pinned = visible.filter(clip => clip.pinned);
  const recent = visible.filter(clip => !clip.pinned);

  const add = event => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setClips(list => [{ id: Date.now(), text, source: 'Clipper', pinned: false }, ...list]);
    setDraft('');
  };

  const togglePin = id =>
    setClips(list => list.map(clip => (clip.id === id ? { ...clip, pinned: !clip.pinned } : clip)));

  return (
    <div className={styles.desktop}>
      <div className={styles.menubar} aria-hidden>
        <svg className={styles.apple} viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
          <path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7c1.300 0 2.100-1.100 2.800-2.200.9-1.300 1.300-2.500 1.300-2.600-.1 0-2.500-1-2.500-3.900zM14.100 5.700c.6-.8 1.100-1.900.9-3-.9 0-2.100.6-2.700 1.400-.6.700-1.100 1.800-1 2.900 1.100.1 2.200-.6 2.800-1.300z" />
        </svg>
        <b>Finder</b>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span className={styles.spacer} />
        <svg className={styles.trayIcon} viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="3" y="3" width="10" height="11" rx="2" />
          <path d="M6 3V2h4v1" />
        </svg>
        <span>Sat 9:41</span>
      </div>

      <div className={styles.shelf}>
        <div role="tablist" className={styles.tabs}>
          {[
            ['clips', 'Clips'],
            ['mcp', 'MCP'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={styles.tab}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'clips' ? (
          <div role="tabpanel">
            <form onSubmit={add} className={styles.form}>
              <input
                className={styles.input}
                placeholder="Type and press Enter to copy"
                aria-label="New clip"
                value={draft}
                onChange={event => setDraft(event.target.value)}
              />
            </form>
            <input
              type="search"
              className={styles.search}
              placeholder="Search clips"
              aria-label="Search clips"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
            {pinned.length > 0 && (
              <ul role="group" aria-label="Pinned" className={styles.list}>
                {pinned.map(clip => (
                  <ClipRow key={clip.id} clip={clip} onPin={togglePin} />
                ))}
              </ul>
            )}
            <ul aria-label="Recent" className={styles.list}>
              {recent.map(clip => (
                <ClipRow key={clip.id} clip={clip} onPin={togglePin} />
              ))}
            </ul>
            {visible.length === 0 && <p className={styles.empty}>No clips match.</p>}
          </div>
        ) : (
          <div role="tabpanel" className={styles.mcp}>
            <p className={styles.mcpLabel}>Claude</p>
            <pre className={styles.code}>
              <code>search_clips({'{'}query:"rebase"{'}'})</code>
            </pre>
            <p className={styles.mcpLabel}>Clipper returns</p>
            <pre className={styles.code}>
              <code>{MCP_RESULT}</code>
            </pre>
            <p className={styles.mcpNote}>
              Clipper exposes your clipboard history to Claude over MCP.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

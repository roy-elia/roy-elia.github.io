import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  APPS,
  BOARD_COLORS,
  MCP_PROMPTS,
  MCP_TOOLS,
  MCP_URL,
  PANEL_HOTKEY,
  SAMPLES,
  STACK_HOTKEY,
  detailFor,
  initialState,
  reducer,
  relative,
  visibleItems,
} from './clipper-model';
import { ClipperGlyph, Icon } from './icons';
import styles from './clipper-desktop.module.css';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

const KIND_GLYPH = { text: 'text', link: 'link', image: 'image', file: 'file', color: 'color' };

// The sample image: a gradient like the one in Clipper's own snapshot screens
function SampleImage({ className }) {
  return (
    <svg className={className} viewBox="0 0 120 80" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="clipper-sample-image" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0A84FF" />
          <stop offset="0.55" stopColor="#9B5FA8" />
          <stop offset="1" stopColor="#FF375F" />
        </linearGradient>
      </defs>
      <rect width="120" height="80" fill="url(#clipper-sample-image)" />
    </svg>
  );
}

function AppIcon({ source }) {
  const app = APPS[source];
  if (!app) return null;
  return <span className={styles.appIcon} style={{ '--app': app.color }} title={app.name} aria-hidden="true" />;
}

function CardContent({ item }) {
  if (item.secret) {
    return (
      <span className={styles.cardText}>
        <Icon name="lock" filled className={styles.cardLock} />
        <span className={styles.dots}>••••••••••</span>
      </span>
    );
  }
  if (item.kind === 'color') {
    return (
      <span className={styles.cardColor} style={{ background: item.text }}>
        <span className={styles.hexPill}>{item.text}</span>
      </span>
    );
  }
  if (item.kind === 'image') {
    return (
      <span className={styles.checker}>
        <SampleImage className={styles.cardImage} />
      </span>
    );
  }
  if (item.kind === 'file') {
    return (
      <span className={styles.cardText}>
        <Icon name="file" filled className={styles.cardDoc} />
        <span className={styles.fileNames}>{item.text}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.cardText} ${item.kind === 'link' ? styles.cardLink : ''}`}>
      <span className={styles.fade}>{item.text}</span>
    </span>
  );
}

function ClipCard({ item, now, focused, onFocusIndex, index, menuOpen, onMenu, onPaste }) {
  const color = item.pinboard ? BOARD_COLORS[item.pinboard] : null;
  const label = `${item.secret ? 'Secret' : item.kind[0].toUpperCase() + item.kind.slice(1)}, ${
    item.secret ? 'hidden secret' : item.title
  }, ${detailFor(item)}${item.pinboard ? `, pinned to ${item.pinboard}` : ''}`;
  return (
    <li className={styles.cardCell}>
      <div
        className={styles.card}
        data-menu={menuOpen || undefined}
        onContextMenu={event => {
          event.preventDefault();
          onMenu(item.id);
        }}
      >
        <button
          type="button"
          className={styles.cardMain}
          data-card-index={index}
          tabIndex={focused ? 0 : -1}
          aria-label={`${label}. Paste to Notes`}
          onFocus={() => onFocusIndex(index)}
          onClick={() => onPaste(item.id)}
        >
          <span className={styles.cardBody}>
            <CardContent item={item} />
          </span>
          <span className={styles.cardFooter}>
            <Icon name={item.secret ? 'lock' : KIND_GLYPH[item.kind]} filled={item.secret} />
            <span className={styles.age}>{relative(item.created, now)}</span>
            <AppIcon source={item.source} />
            {color && (
              <span style={{ color }} className={styles.pinGlyph}>
                <Icon name="pin" filled />
              </span>
            )}
            <span className={styles.detail}>{detailFor(item)}</span>
          </span>
        </button>
        <button
          type="button"
          className={styles.cardMore}
          tabIndex={focused ? 0 : -1}
          aria-label={`Actions for ${item.secret ? 'secret' : item.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-more-for={item.id}
          onClick={() => onMenu(menuOpen ? null : item.id)}
        >
          <Icon name="more" />
        </button>
      </div>
    </li>
  );
}

function ClipMenu({ item, boards, onAction, onClose }) {
  const ref = useRef();
  useEffect(() => {
    ref.current?.querySelector('[role=menuitem]')?.focus();
  }, []);
  const entries = [
    { key: 'paste', label: 'Paste to Notes', hint: '↩' },
    { key: 'stack', label: 'Add to Paste Stack', hint: '⌘K' },
    'sep',
    ...boards.map((b, i) => ({ key: `pin:${b}`, label: `Pin to ${b}`, hint: `⌃${i + 1}`, dot: BOARD_COLORS[b] })),
    ...(item.pinboard ? [{ key: 'unpin', label: 'Unpin' }] : []),
  ];
  const onKeyDown = event => {
    const items = [...ref.current.querySelectorAll('[role=menuitem]')];
    const at = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Tab') {
      onClose(false);
    }
  };
  return (
    <div ref={ref} className={styles.menu} role="menu" aria-label="Clip actions" onKeyDown={onKeyDown}>
      {entries.map((entry, i) =>
        entry === 'sep' ? (
          <div key={`sep-${i}`} role="separator" className={styles.menuSep} />
        ) : (
          <button
            key={entry.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={styles.menuItem}
            onClick={() => onAction(entry.key)}
          >
            {entry.dot && <span className={styles.menuDot} style={{ background: entry.dot }} aria-hidden="true" />}
            <span>{entry.label}</span>
            {entry.hint && <kbd className={styles.menuHint}>{entry.hint}</kbd>}
          </button>
        )
      )}
    </div>
  );
}

function NotesEntry({ item }) {
  if (item.kind === 'color') {
    return (
      <p className={styles.noteLine}>
        <span className={styles.noteSwatch} style={{ background: item.text }} aria-hidden="true" />
        {item.text}
      </p>
    );
  }
  if (item.kind === 'image') {
    return (
      <p className={styles.noteLine}>
        <SampleImage className={styles.noteImage} />
        <span className={styles.visuallyHidden}>Image, 120 × 80</span>
      </p>
    );
  }
  if (item.secret) return <p className={styles.noteLine}>••••••••••</p>;
  return <p className={`${styles.noteLine} ${item.kind === 'link' ? styles.noteLink : ''}`}>{item.text}</p>;
}

function Json({ value }) {
  return <pre className={styles.json}>{JSON.stringify(value, null, 2)}</pre>;
}

function McpPanel({ state, dispatch, reduced }) {
  const [pending, setPending] = useState(null);
  const logRef = useRef();
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [state.mcp.length, pending, reduced]);

  const ask = key => {
    if (pending) return;
    if (reduced) {
      dispatch({ type: 'mcp', key });
      return;
    }
    setPending(key);
    timer.current = setTimeout(() => {
      dispatch({ type: 'mcp', key });
      setPending(null);
    }, 650);
  };
  const pendingPrompt = MCP_PROMPTS.find(p => p.key === pending);

  return (
    <section className={styles.mcp} aria-label="Claude using Clipper's MCP server">
      <header className={styles.mcpHeader}>
        <h3 className={styles.mcpTitle}>Claude, through Clipper's MCP server</h3>
        <p className={styles.mcpMeta}>
          <span className={styles.liveDot} aria-hidden="true" />
          <code>POST {MCP_URL}</code>
        </p>
        <details className={styles.tools}>
          <summary>{MCP_TOOLS.length} tools</summary>
          <ul>
            {MCP_TOOLS.map(tool => (
              <li key={tool}>
                <code>{tool}</code>
              </li>
            ))}
          </ul>
        </details>
      </header>

      <div className={styles.mcpLog} ref={logRef} aria-live="polite">
        {state.mcp.length === 0 && !pending && (
          <p className={styles.mcpEmpty}>Pick a question. Claude calls a Clipper tool, and the answer comes from the clips on this screen.</p>
        )}
        {state.mcp.map(entry => (
          <div key={entry.id} className={styles.exchange}>
            <p className={styles.ask}>{entry.prompt.ask}</p>
            <div className={styles.call}>
              <p className={styles.callHead}>
                <span className={styles.callTag}>tools/call</span> <code>{entry.prompt.tool}</code>
              </p>
              <Json value={entry.prompt.args} />
            </div>
            <div className={styles.result} data-error={entry.isError || undefined}>
              <p className={styles.callHead}>Result</p>
              <Json value={entry.result} />
            </div>
          </div>
        ))}
        {pendingPrompt && (
          <div className={styles.exchange}>
            <p className={styles.ask}>{pendingPrompt.ask}</p>
            <p className={styles.calling}>
              Calling <code>{pendingPrompt.tool}</code>…
            </p>
          </div>
        )}
      </div>

      <div className={styles.prompts}>
        {MCP_PROMPTS.map(prompt => (
          <button
            key={prompt.key}
            type="button"
            className={styles.prompt}
            disabled={Boolean(pending)}
            onClick={() => ask(prompt.key)}
          >
            {prompt.ask}
          </button>
        ))}
      </div>
      <p className={styles.mcpNote}>
        Claude's side is scripted. Each result is built from this screen's clips the way Clipper's handler builds
        it, secrets withheld. Shown formatted.
      </p>
    </section>
  );
}

function hintFor(state, seen) {
  if (!state.copied.length && !seen.opened) return `Copy a sample, then press ${PANEL_HOTKEY} or click the clip icon in the menu bar.`;
  if (!seen.opened) return `Now open Clipper: press ${PANEL_HOTKEY} or click the clip icon in the menu bar.`;
  if (state.panel && !state.notes.length) return 'Click a clip to paste it into Notes. Use ⋯ to pin it or add it to the Paste Stack.';
  if (state.stackWindow) return `Paste Next pastes the stack into Notes in order (or press ${STACK_HOTKEY}).`;
  if (state.stack.length) return `${state.stack.length} in the Paste Stack: open it from the panel's footer, or press ${STACK_HOTKEY}.`;
  if (!seen.stacked) return 'Open Clipper again and add a few clips to the Paste Stack with ⋯ or ⌘K.';
  return 'Ask Claude on the right: it reads these clips through Clipper\'s MCP server.';
}

export function ClipperDesktop({ active = true }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState());
  const [now, setNow] = useState(() => Date.now());
  const [focusIndex, setFocusIndex] = useState(0);
  const [menuFor, setMenuFor] = useState(null);
  const [seen, setSeen] = useState({ opened: false, stacked: false });
  const reduced = useReducedMotion();
  const root = useRef();
  const iconRef = useRef();
  const searchRef = useRef();
  const stackRef = useRef();
  const panelWasOpen = useRef(false);

  const items = visibleItems(state);
  const safeIndex = Math.min(focusIndex, Math.max(items.length - 1, 0));

  // Ages ("now", "1 minute ago") keep up
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => setNow(Date.now()), [state.items]);

  useEffect(() => {
    if (!state.toast) return undefined;
    const at = state.toast.at;
    const id = setTimeout(() => dispatch({ type: 'toast-clear', at }), 1400);
    return () => clearTimeout(id);
  }, [state.toast]);

  useEffect(() => {
    if (state.panel) setSeen(s => (s.opened ? s : { ...s, opened: true }));
    if (state.stack.length) setSeen(s => (s.stacked ? s : { ...s, stacked: true }));
  }, [state.panel, state.stack.length]);

  // Opening the panel puts the cursor in its search field; closing it hands focus back to the icon
  useEffect(() => {
    if (state.panel) {
      setFocusIndex(0);
      const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
      panelWasOpen.current = true;
      return () => cancelAnimationFrame(id);
    }
    if (panelWasOpen.current) {
      panelWasOpen.current = false;
      setMenuFor(null);
      const focused = document.activeElement;
      if (!focused || focused === document.body || !root.current?.contains(focused) || focused.closest('[data-panel]')) {
        iconRef.current?.focus({ preventScroll: true });
      }
    }
    return undefined;
  }, [state.panel]);

  useEffect(() => {
    if (state.stackWindow) stackRef.current?.focus({ preventScroll: true });
  }, [state.stackWindow]);

  const closeMenu = useCallback((refocus = true) => {
    setMenuFor(current => {
      if (current && refocus) {
        requestAnimationFrame(() =>
          root.current?.querySelector(`[data-more-for="${current}"]`)?.focus({ preventScroll: true })
        );
      }
      return null;
    });
  }, []);

  // ⇧⌘V and ⇧⌘C work anywhere in the demo, as Clipper's global hotkeys do; Esc closes the top layer first.
  // Capture phase, so an Esc handled here never reaches the takeover's own Esc-to-close.
  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = event => {
      const mod = (event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey;
      if (mod && event.code === 'KeyV') {
        event.preventDefault();
        dispatch({ type: 'panel' });
      } else if (mod && event.code === 'KeyC') {
        event.preventDefault();
        dispatch({ type: 'stack-next' });
      } else if (event.key === 'Escape') {
        if (menuFor) closeMenu();
        else if (state.panel) dispatch({ type: 'panel', open: false });
        else if (state.stackWindow) {
          dispatch({ type: 'stack-window', open: false });
          iconRef.current?.focus({ preventScroll: true });
        } else return;
        event.preventDefault();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [active, menuFor, state.panel, state.stackWindow, closeMenu]);

  // A click outside the open menu closes it
  useEffect(() => {
    if (!menuFor) return undefined;
    const onDown = event => {
      if (!event.target.closest?.('[role=menu]') && !event.target.closest?.(`[data-more-for="${menuFor}"]`)) {
        closeMenu(false);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [menuFor, closeMenu]);

  const focusCard = index => {
    const next = Math.max(0, Math.min(index, items.length - 1));
    setFocusIndex(next);
    root.current?.querySelector(`[data-card-index="${next}"]`)?.focus({ preventScroll: false });
  };

  const onGridKeyDown = event => {
    if (event.target.closest('[role=menu]')) return;
    const cols = 2;
    const id = items[safeIndex]?.id;
    if (event.key === 'ArrowRight') focusCard(safeIndex + 1);
    else if (event.key === 'ArrowLeft') focusCard(safeIndex - 1);
    else if (event.key === 'ArrowDown') focusCard(safeIndex + cols);
    else if (event.key === 'ArrowUp') {
      if (safeIndex < cols) searchRef.current?.focus();
      else focusCard(safeIndex - cols);
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && id) {
      dispatch({ type: 'stack-add', id });
    } else if (event.ctrlKey && /^[1-9]$/.test(event.key) && id) {
      const board = state.boards[Number(event.key) - 1];
      if (board) dispatch({ type: 'pin', id, board });
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      if (id) setMenuFor(id);
    } else return;
    event.preventDefault();
  };

  const onMenuAction = (item, key) => {
    if (key === 'paste') dispatch({ type: 'paste', id: item.id });
    else if (key === 'stack') dispatch({ type: 'stack-add', id: item.id });
    else if (key === 'unpin') dispatch({ type: 'pin', id: item.id, board: null });
    else if (key.startsWith('pin:')) dispatch({ type: 'pin', id: item.id, board: key.slice(4) });
    if (key === 'paste') setMenuFor(null);
    else closeMenu();
  };

  const reset = () => {
    setMenuFor(null);
    setFocusIndex(0);
    setSeen({ opened: false, stacked: false });
    dispatch({ type: 'reset' });
  };

  const clock = new Date(now).toLocaleTimeString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const stackItems = state.stack.map(id => state.items.find(i => i.id === id)).filter(Boolean);

  return (
    <div className={styles.wrap} ref={root} data-reduced={reduced || undefined}>
      <div className={styles.main}>
        <figure className={styles.figure}>
          <div className={styles.screen}>
            <div className={styles.desktop} data-testid="clipper-desktop">
              {/* Menu bar */}
              <div className={styles.menubar}>
                <span className={styles.menuLeft} aria-hidden="true">
                  <svg viewBox="0 0 14 17" className={styles.apple} focusable="false">
                    <path
                      fill="currentColor"
                      d="M11.6 9c0-2 1.6-2.9 1.7-3-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7C3.400 4.400 2.200 5.200 1.500 6.400c-1.400 2.400-.4 6 1 8 .7 1 1.500 2.100 2.500 2 1-.0 1.400-.6 2.600-.6s1.500.6 2.600.6c1.100 0 1.800-1 2.400-2 .8-1.100 1.100-2.200 1.100-2.300 0 0-2.100-.8-2.100-3.100ZM9.700 3c.5-.7.9-1.600.8-2.500-.8 0-1.700.5-2.300 1.200-.5.6-.9 1.500-.8 2.400.9.1 1.700-.4 2.300-1.100Z"
                    />
                  </svg>
                  <b>Notes</b>
                  <span className={styles.menuWords}>File Edit Format View Window</span>
                </span>
                <span className={styles.menuRight}>
                  <button
                    ref={iconRef}
                    type="button"
                    className={styles.statusIcon}
                    aria-label={`Clipper (${PANEL_HOTKEY})`}
                    aria-expanded={state.panel}
                    data-attention={(state.copied.length > 0 && !seen.opened) || undefined}
                    onClick={() => dispatch({ type: 'panel' })}
                  >
                    <ClipperGlyph />
                  </button>
                  <span className={styles.clock} aria-hidden="true">
                    {clock}
                  </span>
                </span>
              </div>

              <div className={styles.windows}>
                {/* Samples to copy */}
                <section className={`${styles.window} ${styles.samples}`} aria-label="Samples to copy">
                  <div className={styles.titlebar} aria-hidden="true">
                    <span className={styles.lights}>
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>Copy from here</span>
                  </div>
                  <ul className={styles.sampleList}>
                    {SAMPLES.map(sample => {
                      const copied = state.copied.includes(sample.key);
                      return (
                        <li key={sample.key} className={styles.sample}>
                          <span className={styles.samplePreview}>
                            {sample.kind === 'color' && (
                              <span className={styles.sampleSwatch} style={{ background: sample.text }} aria-hidden="true" />
                            )}
                            {sample.kind === 'image' ? (
                              <SampleImage className={styles.sampleImage} />
                            ) : (
                              <span className={sample.kind === 'link' ? styles.sampleLink : undefined}>{sample.text}</span>
                            )}
                          </span>
                          <button
                            type="button"
                            className={styles.copyButton}
                            data-copied={copied || undefined}
                            aria-label={`Copy the ${sample.label.toLowerCase()}`}
                            onClick={() => dispatch({ type: 'copy', key: sample.key })}
                          >
                            <Icon name="copy" />
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                            <kbd className={styles.copyKbd}>⌘C</kbd>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {/* Where pastes land */}
                <section className={`${styles.window} ${styles.notes}`} aria-label="Notes">
                  <div className={styles.titlebar} aria-hidden="true">
                    <span className={styles.lights}>
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>Notes</span>
                  </div>
                  <div className={styles.notesBody} data-testid="clipper-notes" aria-live="polite">
                    {state.notes.length === 0 ? (
                      <p className={styles.notesEmpty}>
                        <span className={styles.caret} aria-hidden="true" />
                        Pasted clips land here.
                      </p>
                    ) : (
                      state.notes.map(item => <NotesEntry key={item.pasteId} item={item} />)
                    )}
                  </div>
                </section>
              </div>

              {/* Clipper's panel */}
              {state.panel && (
                <div
                  className={styles.panel}
                  role="dialog"
                  aria-label="Clipper"
                  data-panel
                  data-testid="clipper-panel"
                >
                  <div className={styles.panelTop}>
                    <label className={styles.searchField}>
                      <Icon name="search" />
                      <input
                        ref={searchRef}
                        type="search"
                        placeholder="Search clips"
                        aria-label="Search clips"
                        value={state.query}
                        onChange={event => {
                          setFocusIndex(0);
                          dispatch({ type: 'query', query: event.target.value });
                        }}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && items[0]) {
                            event.preventDefault();
                            dispatch({ type: 'paste', id: items[0].id });
                          } else if (event.key === 'ArrowDown' && items.length) {
                            event.preventDefault();
                            focusCard(0);
                          }
                        }}
                      />
                    </label>
                    <span className={styles.idleIcon} aria-hidden="true">
                      <Icon name="sparkles" />
                    </span>
                    <span className={styles.idleIcon} aria-hidden="true">
                      <Icon name="filter" />
                    </span>
                  </div>

                  <div className={styles.tabsRow}>
                    <div className={styles.tabs} role="group" aria-label="Pinboards">
                      {[null, ...state.boards].map(board => (
                        <button
                          key={board ?? 'clipboard'}
                          type="button"
                          className={styles.tab}
                          aria-pressed={state.board === board}
                          onClick={() => {
                            setFocusIndex(0);
                            dispatch({ type: 'board', board });
                          }}
                        >
                          {board ? (
                            <span style={{ color: BOARD_COLORS[board] }} className={styles.tabGlyph}>
                              <Icon name="folder" />
                            </span>
                          ) : (
                            <Icon name="history" />
                          )}
                          {board ?? 'Clipboard'}
                        </button>
                      ))}
                    </div>
                    <span className={styles.idleIcon} aria-hidden="true">
                      <Icon name="plus" />
                    </span>
                  </div>

                  {items.length ? (
                    <ul className={styles.grid} aria-label="Clips" onKeyDown={onGridKeyDown}>
                      {items.map((item, index) => (
                        <ClipCard
                          key={item.id}
                          item={item}
                          index={index}
                          now={now}
                          focused={index === safeIndex}
                          onFocusIndex={setFocusIndex}
                          menuOpen={menuFor === item.id}
                          onMenu={id => {
                            setFocusIndex(index);
                            setMenuFor(id);
                          }}
                          onPaste={id => dispatch({ type: 'paste', id })}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.emptyGrid}>
                      {state.query ? `No clips match “${state.query}”.` : `Nothing pinned to ${state.board} yet.`}
                    </p>
                  )}
                  {menuFor && items.some(i => i.id === menuFor) && (
                    <ClipMenu
                      item={items.find(i => i.id === menuFor)}
                      boards={state.boards}
                      onAction={key => onMenuAction(items.find(i => i.id === menuFor), key)}
                      onClose={closeMenu}
                    />
                  )}

                  <div className={styles.panelFooter}>
                    {state.stack.length > 0 ? (
                      <button
                        type="button"
                        className={styles.stackPill}
                        onClick={() => dispatch({ type: 'stack-window', open: true })}
                      >
                        <Icon name="stack" />
                        {state.stack.length} in stack
                      </button>
                    ) : (
                      <span />
                    )}
                    <span className={styles.footerRight}>
                      <span className={styles.count}>
                        {state.items.length} clips
                      </span>
                      <span className={styles.idleIcon} aria-hidden="true">
                        <Icon name="trash" />
                      </span>
                      <span className={styles.idleIcon} aria-hidden="true">
                        <Icon name="more" />
                      </span>
                    </span>
                  </div>
                </div>
              )}

              {/* Paste Stack window */}
              {state.stackWindow && (
                <section
                  className={`${styles.window} ${styles.stackWindow}`}
                  aria-label="Paste Stack"
                  ref={stackRef}
                  tabIndex={-1}
                  data-testid="clipper-stack"
                >
                  <div className={styles.stackHead}>
                    <h3>Paste Stack</h3>
                    <button type="button" className={styles.macButton} onClick={() => dispatch({ type: 'stack-clear' })}>
                      Clear
                    </button>
                    <button
                      type="button"
                      className={styles.macButton}
                      disabled={!state.stack.length}
                      onClick={() => dispatch({ type: 'stack-next' })}
                    >
                      Paste Next
                    </button>
                    <button
                      type="button"
                      className={styles.windowClose}
                      aria-label="Close Paste Stack"
                      onClick={() => {
                        dispatch({ type: 'stack-window', open: false });
                        iconRef.current?.focus({ preventScroll: true });
                      }}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                  {stackItems.length ? (
                    <ol className={styles.stackList}>
                      {stackItems.map((item, i) => (
                        <li key={`${item.id}-${i}`}>
                          <span className={styles.stackNum}>{i + 1}</span>
                          <span className={styles.stackTitle}>{item.secret ? 'Secret (hidden)' : item.title}</span>
                          <button
                            type="button"
                            className={styles.stackRemove}
                            aria-label={`Remove ${item.secret ? 'secret' : item.title} from the stack`}
                            onClick={() => dispatch({ type: 'stack-remove', index: i })}
                          >
                            <Icon name="close" />
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className={styles.stackEmpty}>
                      The stack is empty. In Clipper, use ⋯ ▸ Add to Paste Stack (⌘K) on a few clips.
                    </p>
                  )}
                </section>
              )}

              {state.toast && (
                <div key={state.toast.at} className={styles.toast} aria-hidden="true">
                  {state.toast.text}
                </div>
              )}
            </div>
          </div>
          <figcaption className={styles.caption}>
            <span className={styles.hint} aria-live="polite">
              {hintFor(state, seen)}
            </span>
            <button type="button" className={styles.reset} onClick={reset}>
              Reset
            </button>
          </figcaption>
          <p className={styles.visuallyHidden} aria-live="polite">
            {state.toast?.text ?? ''}
          </p>
        </figure>

        <McpPanel state={state} dispatch={dispatch} reduced={reduced} />
      </div>
    </div>
  );
}

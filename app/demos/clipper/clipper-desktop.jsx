import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  APPS,
  DOC_TITLE,
  FIELD_WANTS,
  MCP_PROMPTS,
  MCP_TOOLS,
  MCP_URL,
  SAMPLES,
  STEPS,
  clipperKeys,
  currentStep,
  detailFor,
  docLines,
  headerColors,
  initialState,
  kindTitle,
  nextBoardColor,
  promptFor,
  reducer,
  relative,
  sampleToCopy,
  visibleItems,
} from './clipper-model';
import { ClipperGlyph, Icon } from './icons';
import { useKeymap } from '../iris/keymap';
import { Coach, CoachDock, CoachPopover, CoachRing, useCoachLayout, useLastTip, useNarrow } from '../coach';
import fills from '../fills.module.css';
import { useFillsWindow } from '../screen-points';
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

// The source app's icon, tucked into the header's top-right corner as on the real cards
function AppMark({ source }) {
  const app = APPS[source];
  if (!app) return null;
  const glyph = source === 'com.apple.Preview' ? 'image' : source === 'com.apple.finder' ? 'folder' : null;
  return (
    <span className={styles.appMark} data-app={app.name} title={app.name} aria-hidden="true">
      {glyph && <Icon name={glyph} />}
    </span>
  );
}

function CardBody({ item }) {
  if (item.secret) {
    return (
      <span className={styles.bodyPad}>
        <Icon name="lock" filled className={styles.bodyGlyph} />
        <span className={styles.dots}>••••••••••</span>
      </span>
    );
  }
  if (item.kind === 'color') {
    return (
      <span className={styles.bodyColor} style={{ background: item.text }}>
        <span className={styles.hexPill}>{item.text}</span>
      </span>
    );
  }
  if (item.kind === 'image') {
    return (
      <span className={styles.checker}>
        <SampleImage className={styles.bodyImage} />
      </span>
    );
  }
  if (item.kind === 'file') {
    return (
      <span className={styles.bodyPad}>
        <Icon name="file" filled className={`${styles.bodyGlyph} ${styles.muted}`} />
        <span className={styles.fileNames}>{item.text}</span>
      </span>
    );
  }
  if (item.kind === 'link') {
    return (
      <span className={styles.bodyPad}>
        <Icon name="link" className={`${styles.bodyGlyph} ${styles.linkGlyph}`} />
        <span className={styles.bodyText}>{item.text}</span>
      </span>
    );
  }
  return (
    <span className={styles.bodyPad}>
      <span className={`${styles.bodyText} ${styles.fade}`}>{item.text}</span>
    </span>
  );
}

// One shelf card: a header strip coloured by the source app (or pinboard), the content, a centred detail
function CardFace({ item, now, boardColors }) {
  const { fill, ink } = headerColors(item, boardColors);
  const fullBleed = !item.secret && (item.kind === 'color' || item.kind === 'image');
  return (
    <span className={styles.face} data-kind={item.secret ? 'secret' : item.kind}>
      <span className={styles.cardHead} style={{ background: fill, color: ink }}>
        <AppMark source={item.source} />
        <span className={styles.headTitle}>
          {kindTitle(item)}
          {item.pinboard && <Icon name="pin" filled className={styles.headPin} />}
        </span>
        <span className={styles.headAge}>{relative(item.created, now)}</span>
      </span>
      <span className={styles.body}>
        <CardBody item={item} />
      </span>
      <span className={styles.detail} data-bleed={fullBleed || undefined}>
        {detailFor(item)}
      </span>
    </span>
  );
}

function cardLabel(item) {
  return `${kindTitle(item)}, ${item.secret ? 'hidden secret' : item.title}, ${detailFor(item)}${
    item.pinboard ? `, pinned to ${item.pinboard}` : ''
  }`;
}

function ClipCard({ item, now, boardColors, index, selected, dragging, menuOpen, attention, onFocusIndex, onMenu, onPaste, onDelete, onDragStart }) {
  return (
    <li className={styles.cardCell} data-dragging={dragging || undefined}>
      <div
        className={styles.card}
        data-coach-card={index}
        data-coach-sample={item.sampleKey || undefined}
        data-selected={selected || undefined}
        data-menu={menuOpen || undefined}
        data-attention={attention || undefined}
        onContextMenu={event => {
          event.preventDefault();
          onMenu(item.id, { x: event.clientX, y: event.clientY });
        }}
      >
        <button
          type="button"
          className={styles.cardMain}
          data-card-index={index}
          data-card-id={item.id}
          tabIndex={selected ? 0 : -1}
          aria-label={`${cardLabel(item)}. Paste to TextEdit`}
          onFocus={() => onFocusIndex(index)}
          onClick={event => onPaste(item.id, event)}
          onPointerDown={event => onDragStart(item.id, event)}
        >
          <CardFace item={item} now={now} boardColors={boardColors} />
        </button>
        <button
          type="button"
          className={styles.cardDelete}
          tabIndex={-1}
          aria-label={`Delete ${item.secret ? 'secret' : item.title}`}
          onClick={() => onDelete(item.id)}
        >
          <Icon name="close" />
        </button>
        <button
          type="button"
          className={styles.cardMore}
          tabIndex={selected ? 0 : -1}
          aria-label={`Actions for ${item.secret ? 'secret' : item.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-more-for={item.id}
          onClick={event => {
            const r = event.currentTarget.getBoundingClientRect();
            onMenu(menuOpen ? null : item.id, { x: r.left, y: r.top });
          }}
        >
          <Icon name="more" />
        </button>
      </div>
    </li>
  );
}

// A touch screen has no shortcuts to show beside the menu's items
const noHints = (entries, keys) => (keys.touch ? entries.map(e => (typeof e === 'object' ? { ...e, hint: undefined } : e)) : entries);

// A right-click menu in the macOS style: the real card menu, trimmed to what the recreation can do
const SHELF_MENU = '__shelf';

function ClipMenu({ item, boards, boardColors, position, focusKey, keys, onAction, onClose }) {
  const entries = [
    { key: 'paste', label: 'Paste to TextEdit', hint: keys.enter },
    { key: 'paste', label: 'Paste as Plain Text', hint: keys.plain, id: 'plain' },
    { key: 'copy', label: 'Copy', hint: keys.copy },
    'sep',
    ...(boards.length
      ? boards.map((b, i) => ({ key: `pin:${b}`, label: `Pin to ${b}`, hint: `${keys.pin}${i + 1}`, dot: boardColors[b], checked: item.pinboard === b }))
      : [{ key: 'new-board', label: 'New Pinboard…' }]),
    ...(item.pinboard ? [{ key: 'unpin', label: 'Unpin' }] : []),
    'sep',
    { key: 'stack', label: 'Add to Paste Stack', hint: keys.add },
    'sep',
    { key: 'delete', label: 'Delete' },
  ];
  return <MenuList entries={noHints(entries, keys)} label="Clip actions" position={position} focusKey={focusKey} onAction={onAction} onClose={onClose} />;
}

// The shelf's own ⋯ menu, top right: what the real app's menu offers that the recreation can run
function ShelfMenu({ keys, hasStack, position, onAction, onClose }) {
  const entries = [
    { key: 'new-board', label: 'New Pinboard…' },
    { key: 'stack-window', label: hasStack ? 'Show Paste Stack' : 'Open Paste Stack', hint: keys.stack },
    'sep',
    { key: 'clear-history', label: 'Clear History…' },
    'sep',
    { key: 'reset', label: 'Start the Demo Over' },
  ];
  return <MenuList entries={noHints(entries, keys)} label="Clipper options" position={position} onAction={onAction} onClose={onClose} />;
}

function MenuList({ entries, label, position, focusKey, onAction, onClose }) {
  const ref = useRef();
  useEffect(() => {
    // The item the coach points at gets the focus (macOS's blue highlight), else the first
    const coached = focusKey && ref.current?.querySelector(`[data-menu-key="${CSS.escape(focusKey)}"]`);
    (coached || ref.current?.querySelector('[role=menuitem]'))?.focus({ preventScroll: true });
  }, [focusKey]);
  const onKeyDown = event => {
    const items = [...ref.current.querySelectorAll('[role=menuitem]')];
    const at = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      onClose(false);
    }
  };
  return (
    <div
      ref={ref}
      className={styles.menu}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      data-coach-keep
      onKeyDown={onKeyDown}
      style={{ left: position.left, bottom: position.bottom }}
    >
      {entries.map((entry, i) =>
        entry === 'sep' ? (
          <div key={`sep-${i}`} role="separator" className={styles.menuSep} />
        ) : (
          <button
            key={entry.id ?? entry.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-menu-key={entry.id ?? entry.key}
            className={styles.menuItem}
            onClick={() => onAction(entry.key)}
          >
            <span className={styles.menuCheck} aria-hidden="true">
              {entry.checked ? '✓' : ''}
            </span>
            {entry.dot && <span className={styles.menuDot} style={{ background: entry.dot }} aria-hidden="true" />}
            <span className={styles.menuLabel}>{entry.label}</span>
            {entry.hint && <kbd className={styles.menuHint}>{entry.hint}</kbd>}
          </button>
        )
      )}
    </div>
  );
}

function pastedText(item) {
  if (item.kind === 'image') return null;
  if (item.kind === 'file') return item.text.replace(/\n/g, ', ');
  return item.text;
}

function DocValue({ item }) {
  if (!item) return null;
  if (item.kind === 'image') {
    return (
      <>
        <SampleImage className={styles.docImage} />
        <span className={styles.visuallyHidden}>Image, 120 × 80</span>
      </>
    );
  }
  return <span className={styles.docPaste}>{pastedText(item)}</span>;
}

function Json({ value }) {
  return <pre className={styles.json}>{JSON.stringify(value, null, 2)}</pre>;
}

// Clipper's eleven MCP tools, in the two things they work on, with the words a person would use
const TOOL_GROUPS = [
  {
    title: 'Clips',
    tools: [
      ['search', 'Search clips'],
      ['read_item', 'Read a clip'],
      ['create_item', 'Save a clip'],
      ['update_item', 'Edit a clip'],
      ['delete_item', 'Delete a clip'],
    ],
  },
  {
    title: 'Pinboards',
    tools: [
      ['list_pinboards', 'List pinboards'],
      ['create_pinboard', 'New pinboard'],
      ['rename_pinboard', 'Rename a pinboard'],
      ['delete_pinboard', 'Delete a pinboard'],
      ['add_item_to_pinboard', 'Pin a clip'],
      ['remove_item_from_pinboard', 'Unpin a clip'],
    ],
  },
];
const TOOL_LABEL = Object.fromEntries(TOOL_GROUPS.flatMap(group => group.tools));
const toolIcon = tool => (tool.includes('pinboard') ? 'stack' : tool.startsWith('create') ? 'plus' : 'search');

// True on a touch-only screen (the main pointer is a finger): no keyboard shortcuts to teach, taps need 44 px
function useCoarsePointer() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const list = window.matchMedia('(pointer: coarse)');
    const update = () => setCoarse(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, []);
  return coarse;
}

// A plain eight-ray asterisk for the chat's mark: drawn here, in the chat's clay
function Spark({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {[0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5].map((deg, i) => (
        <line
          key={deg}
          x1="12"
          y1={i % 2 ? 4.2 : 2}
          x2="12"
          y2={i % 2 ? 19.8 : 22}
          transform={`rotate(${deg} 12 12)`}
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

// Claude on the MCP side, drawn as a small Claude chat: the conversation, suggestions, and the composer. A suggestion
// types itself into the box and sends; a visitor can type their own question too. Follows the site's light or dark.
function McpPanel({ state, dispatch, reduced }) {
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(null);
  const [typing, setTyping] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const logRef = useRef();
  const timers = useRef([]);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [state.mcp.length, pending, reduced]);
  const busy = Boolean(pending) || typing;

  // The tools menu closes on Esc (before the demo sheet's own Esc sees it) or a click anywhere else
  const composerRef = useRef();
  useEffect(() => {
    if (!toolsOpen) return undefined;
    const away = event => {
      if (!composerRef.current?.contains(event.target)) setToolsOpen(false);
    };
    const esc = event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setToolsOpen(false);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [toolsOpen]);

  const send = prompt => {
    if (!prompt || pending) return;
    setDraft('');
    if (reduced) {
      dispatch({ type: 'mcp', prompt });
      return;
    }
    setPending(prompt);
    later(() => {
      dispatch({ type: 'mcp', prompt });
      setPending(null);
    }, prompt.tool ? 800 : 450);
  };

  // A suggestion types itself into the box, then sends
  const suggest = prompt => {
    if (busy) return;
    setToolsOpen(false);
    if (reduced) {
      send(prompt);
      return;
    }
    setTyping(true);
    const text = prompt.ask;
    const step = Math.max(12, Math.min(28, 700 / text.length));
    for (let i = 1; i <= text.length; i++) later(() => setDraft(text.slice(0, i)), i * step);
    later(() => {
      setTyping(false);
      send(prompt);
    }, text.length * step + 260);
  };

  const submit = event => {
    event.preventDefault();
    if (busy) return;
    send(promptFor(draft));
  };

  const empty = state.mcp.length === 0 && !pending;

  return (
    <section className={styles.mcp} aria-label="Ask Claude about your clips" data-mcp>
      <header className={styles.chatBar}>
        <span className={styles.chatName}>
          <Spark className={styles.spark} />
          Claude
        </span>
        <span className={styles.chatConn} title={`Clipper's MCP server, POST ${MCP_URL}`}>
          <span className={styles.chatConnDot} aria-hidden="true" />
          Clipper connected
        </span>
      </header>

      <div className={styles.mcpLog} ref={logRef} aria-live="polite" data-coach-keep>
        {empty && (
          <div className={styles.greeting}>
            <Spark className={styles.greetingSpark} />
            <p>What did you copy?</p>
          </div>
        )}
        {state.mcp.map(entry => (
          <div key={entry.id} className={styles.exchange}>
            <p className={styles.ask}>{entry.prompt.ask}</p>
            {entry.prompt.tool && (
              <details className={styles.toolUse}>
                <summary>
                  <Icon name={toolIcon(entry.prompt.tool)} className={styles.toolUseIcon} />
                  <span>{TOOL_LABEL[entry.prompt.tool] ?? entry.prompt.tool}</span>
                  <code>{entry.prompt.tool}</code>
                </summary>
                <div className={styles.call}>
                  <p className={styles.callHead}>Request</p>
                  <Json value={entry.prompt.args} />
                </div>
                <div className={styles.result} data-error={entry.isError || undefined}>
                  <p className={styles.callHead}>Response</p>
                  <Json value={entry.result} />
                </div>
              </details>
            )}
            <p className={styles.replyText}>{entry.answer}</p>
          </div>
        ))}
        {pending && (
          <div className={styles.exchange}>
            <p className={styles.ask}>{pending.ask}</p>
            <p className={styles.calling}>
              {pending.tool ? <>Using {TOOL_LABEL[pending.tool]}…</> : 'Thinking…'}
            </p>
          </div>
        )}
      </div>

      <div className={styles.prompts} role="group" aria-label="Questions" data-coach="prompts">
        {MCP_PROMPTS.map(prompt => (
          <button key={prompt.key} type="button" className={styles.prompt} disabled={busy} onClick={() => suggest(prompt)}>
            {prompt.label}
          </button>
        ))}
      </div>

      <form ref={composerRef} className={styles.composer} onSubmit={submit}>
        <label className={styles.visuallyHidden} htmlFor="clipper-chat-box">
          Message Claude
        </label>
        <textarea
          id="clipper-chat-box"
          className={styles.composerBox}
          rows={2}
          value={draft}
          placeholder="Ask about your clips (scripted)"
          readOnly={typing}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey) submit(event);
          }}
        />
        <div className={styles.composerRow}>
          <button
            type="button"
            className={styles.composerTool}
            aria-expanded={toolsOpen}
            aria-controls="clipper-tools"
            onClick={() => setToolsOpen(open => !open)}
          >
            <Icon name="sliders" className={styles.composerToolIcon} />
            <span>{MCP_TOOLS.length} tools</span>
          </button>
          <button type="submit" className={styles.send} disabled={busy || !draft.trim()} aria-label="Send">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 13V3.5M3.8 7.4 8 3.2l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        {toolsOpen && (
          <div id="clipper-tools" className={styles.toolMenu} role="region" aria-label="Clipper's tools">
            {TOOL_GROUPS.map(group => (
              <div key={group.title} className={styles.toolGroup}>
                <p className={styles.toolGroupTitle}>{group.title}</p>
                <ul>
                  {group.tools.map(([name, label]) => (
                    <li key={name} title={name}>
                      <span>{label}</span>
                      <code>{name}</code>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </form>
      <p className={styles.mcpNote}>Scripted demo: replies come from the clips on screen</p>
    </section>
  );
}

// An empty Paste Stack window covers the desktop the next step needs; the last steps are in Claude's panel, clear of it
// No key: the tour is over, and an empty stack is simply what the visitor left
const emptyStackInTheWay = (state, key) => state.stackWindow && !state.stack.length && Boolean(key) && key !== 'claude';

// The sentence under the laptop: what to do next, for the step the visitor is on
function instruction(state, seen, keys) {
  const { key } = currentStep(state, seen);
  const shelf = state.panel;
  const t = keys.touch;
  const tap = t ? 'Tap' : 'Click';
  const openFirst = t ? 'tap the Clipper icon in the menu bar (top right)' : `open the shelf (${keys.panel}, or the clip icon at the top right)`;
  const queued = state.stack.length;
  if (state.stackWindow && queued) return `${tap} Paste Next: the stack pastes into Paste here.txt in order${t ? '.' : ` (or press ${keys.stack}).`}`;
  if (emptyStackInTheWay(state, key)) return 'The Paste Stack is empty. Close the Paste Stack window, then carry on.';
  switch (key) {
    case 'copy':
      return t
        ? 'Tap Copy next to “Ship the sticky cart today”. In the app itself you copy as usual: Clipper keeps everything you copy.'
        : `Click Copy next to “Ship the sticky cart today”. In the app itself this is just ${keys.copy}: Clipper keeps everything you copy.`;
    case 'open': {
      // If Clipper itself runs on the visitor's Mac, it takes ⇧⌘V before the browser sees it: ⌃⇧V always reaches the demo
      const spare = keys.os === 'mac' && !keys.own ? ' (or ⌃⇧V)' : '';
      if (t) return 'Now tap the Clipper icon in the menu bar (top right): its shelf holds everything you copied.';
      return `Now open Clipper’s shelf: press ${keys.panel}${spare}, or click the clip icon in the menu bar (top right).`;
    }
    case 'paste': {
      // Clear History can take the clip away again: copy it back first
      if (!state.items.some(i => i.sampleKey === FIELD_WANTS[0].key)) {
        return 'Copy “Ship the sticky cart today” again (Clear History removed it), then paste it after Title:.';
      }
      if (state.slots[0]) return `Title: has a different clip. ${tap} “Title:” in Paste here.txt, then paste the first line again.`;
      if (shelf) return `${tap} the “Ship the sticky cart today” card (or drag it onto Title:). It pastes after Title:.`;
      return t
        ? `Tap “Title:” in Paste here.txt, then ${openFirst} and tap the card.`
        : 'Click “Title:” in Paste here.txt and press ' + keys.paste + ', or ' + openFirst + ' and click the card.';
    }
    case 'more': {
      const missing = FIELD_WANTS.slice(1).find((want, i) => state.slots[i + 1]?.sampleKey !== want.key);
      const name = missing.key === 'link' ? 'link' : 'colour';
      if (!state.copied.includes(missing.key) || !state.items.some(i => i.sampleKey === missing.key)) return `Copy the ${name} in Copy from here.txt, then paste it after ${missing.label}:.`;
      if (shelf) return `${tap} the ${name === 'link' ? 'Link' : 'Color'} card, or drag it onto ${missing.label}: in Paste here.txt.`;
      return t
        ? `Tap “${missing.label}:” in Paste here.txt, then ${openFirst} and tap its card.`
        : `Click “${missing.label}:” in Paste here.txt and press ${keys.paste} (or ${openFirst} and click its card).`;
    }
    case 'secret':
      if (!state.copied.includes('secret')) return 'Copy the last line, the API key. Clipper spots secrets as you copy them.';
      return `Now ${openFirst}: the key is a locked Secret card, masked ••••, and Claude can’t read it.`;
    case 'board':
      return shelf
        ? `${tap} + next to Clipboard, type a name like “Launch” and press Return. Then drag a card onto the new tab, or ${t ? 'tap its ⋯ button' : 'right-click it'} › Pin to Launch.`
        : `Pinboards keep the clips you reuse: ${openFirst} and click +.`;
    case 'stack':
      if (!state.stack.length) {
        return shelf
          ? `${t ? 'Tap a card’s ⋯ button' : 'Right-click a card'} › Add to Paste Stack. Queue two or three, in the order you want them.`
          : `${openFirst[0].toUpperCase()}${openFirst.slice(1)}, then ${t ? 'tap a card’s ⋯ button' : 'right-click a card'} › Add to Paste Stack.`;
      }
      if (t) return `${queued} queued. Tap “${queued} in stack” on the shelf, then Paste Next: each tap pastes the next one.`;
      return shelf
        ? `${queued} queued. Close the shelf, then press ${keys.stack}: each press pastes the next one.`
        : `${queued} queued: press ${keys.stack} to paste the next one into Paste here.txt.`;
    case 'claude':
      return 'Last one: ask Claude a question in its panel. It reads these clips through Clipper’s MCP server, never the secret.';
    default:
      return 'That’s the tour. Keep playing, or switch to “Watch it on a Mac” to see the recording.';
  }
}

// The coach: for the step the visitor is on, the one thing to use next (a CSS selector inside the demo), a short title
// and a line. A ring goes round that thing and the popover attaches to it, so the words always sit beside what they
// are about. `prefer` is the order of sides to try for the popover.
const CARD = sel => `[data-coach-card]${sel}`;
const REAL_CLIPPER_KEY = 'clipper-demo-real-clipper';
// What the popover must not sit on inside a window: its controls and lines of text
const COACH_BUSY = 'button, li, p, h3, input, [data-field], [data-coach-card]';

function coachFor(state, seen, { adding, menu, keys }) {
  const { key, index } = currentStep(state, seen);
  const shelf = state.panel;
  const icon = { target: '[data-coach="icon"]', prefer: ['below'] };
  const copyOf = k => ({ target: `[data-coach-copy="${k}"]`, prefer: ['right', 'below', 'above'] });
  const on = k => state.copied.includes(k) && state.items.some(i => i.sampleKey === k);
  const base = { index };
  const t = keys.touch;
  const tap = t ? 'Tap' : 'Click';
  const openTitle = t ? 'Tap the Clipper icon' : `Press ${keys.panel}`;

  // A card's menu is open: point at the item this step needs in it, rather than step back
  if (menu === 'clip' && key === 'stack' && !state.stack.length) {
    return { ...base, target: '[data-menu-key="stack"]', prefer: ['right', 'left'], focus: 'stack', title: `${tap} Add to Paste Stack` };
  }
  if (menu === 'clip' && key === 'board' && state.boards.length) {
    const pin = `pin:${state.boards[0]}`;
    return { ...base, target: `[data-menu-key="${pin}"]`, prefer: ['right', 'left'], focus: pin, title: `${tap} Pin to ${state.boards[0]}` };
  }
  if (state.stackWindow && state.stack.length) {
    return { ...base, title: `${tap} Paste Next`, body: t ? 'It pastes the next clip.' : `Or press ${keys.stack}.`, target: '[data-coach="paste-next"]', prefer: ['below', 'left'] };
  }
  // Nothing to paste: the way out is to close the window
  if (emptyStackInTheWay(state, key)) {
    const body = key === 'stack' ? (t ? 'Then tap the Clipper icon.' : `Then ${keys.panel}, right-click a card.`) : 'Nothing is queued yet.';
    return { ...base, title: 'Close this window', body, target: '[data-coach="stack-close"]', prefer: ['below', 'left'], overBlank: true };
  }
  switch (key) {
    case 'copy':
      return { ...base, ...copyOf('text'), title: 'Copy the first line', body: 'Clipper keeps every copy.' };
    case 'open':
      if (t) return { ...base, ...icon, title: openTitle, body: 'Opens the shelf: all your copies.' };
      return seen.plainPaste
        ? { ...base, ...icon, title: `Press ${keys.panel} instead`, body: `${keys.paste} only has your last copy.` }
        : { ...base, ...icon, title: `Press ${keys.panel}`, body: keys.own ? 'Your own Clipper takes ⇧⌘V here.' : 'Opens the shelf: all your copies.' };
    case 'paste': {
      if (!on('text')) return { ...base, ...copyOf('text'), title: 'Copy the first line again' };
      if (shelf) {
        return { ...base, target: CARD('[data-coach-sample="text"]'), prefer: ['above'], title: `${tap} this card`, body: 'It pastes after Title:.' };
      }
      if (state.slots[0]) {
        return { ...base, target: '[data-field="0"]', prefer: ['left', 'below'], title: `${tap} Title:`, body: t ? 'Then open the shelf.' : 'Then paste the first line.' };
      }
      return { ...base, ...icon, title: openTitle, body: `Then ${t ? 'tap' : 'click'} the first line.` };
    }
    case 'more': {
      const want = FIELD_WANTS.find((w, i) => i > 0 && state.slots[i]?.sampleKey !== w.key);
      const field = FIELD_WANTS.indexOf(want);
      const cardName = want.key === 'link' ? 'Link' : 'Colour';
      if (!shelf && !on('link')) {
        return { ...base, ...copyOf('link'), title: 'Copy the link', body: 'Then the colour.' };
      }
      if (!shelf && !on('color')) {
        return { ...base, ...copyOf('color'), title: 'Copy the colour', body: 'Both stay on the shelf.' };
      }
      if (shelf && !on(want.key)) {
        return { ...base, target: '[data-coach="icon"]', prefer: ['below'], title: t ? 'Tap the icon again' : 'Press Esc', body: 'Then copy the link and the colour.' };
      }
      if (shelf) {
        return { ...base, target: CARD(`[data-coach-sample="${want.key}"]`), prefer: ['above'], title: `${tap} the ${cardName} card` };
      }
      if (state.cursor !== field) {
        return { ...base, target: `[data-field="${field}"]`, prefer: ['left', 'below'], title: `${tap} “${want.label}:”` };
      }
      return { ...base, ...icon, title: openTitle, body: `Then ${t ? 'tap' : 'click'} ${cardName}.` };
    }
    case 'secret':
      if (!state.copied.includes('secret')) {
        return { ...base, ...copyOf('secret'), title: 'Copy the API key', body: 'Clipper hides secrets.' };
      }
      return { ...base, ...icon, title: openTitle, body: 'The key is masked.' };
    case 'board':
      if (!shelf) return { ...base, ...icon, title: openTitle, body: 'Next: a pinboard.' };
      if (adding) return { ...base, target: '[data-coach="board-name"]', prefer: ['above'], title: 'Type a name, press Return' };
      if (!state.boards.length) return { ...base, target: '[data-add-board]', prefer: ['above'], title: `${tap} + for a pinboard` };
      if (state.board !== null) return { ...base, target: '[data-board-tab="__clipboard"]', prefer: ['above'], title: 'Back to Clipboard' };
      return {
        ...base,
        target: CARD('[data-coach-card="0"]'),
        prefer: ['above'],
        title: `Drag this onto ${state.boards[0]}`,
        body: t ? 'Or tap ⋯ › Pin.' : 'Or right-click › Pin.',
      };
    case 'stack':
      if (!state.stack.length) {
        return shelf
          ? { ...base, target: CARD('[data-coach-card="0"]'), prefer: ['above'], title: t ? 'Tap ⋯ on a card' : 'Right-click a card', body: 'Add to Paste Stack.' }
          : { ...base, ...icon, title: openTitle, body: 'Next: Paste Stack.' };
      }
      if (t) {
        return shelf
          ? { ...base, target: '[data-coach="stack-pill"]', prefer: ['above', 'left'], title: `Tap “${state.stack.length} in stack”`, body: 'Then Paste Next.' }
          : { ...base, ...icon, title: openTitle, body: 'Then “in stack”, Paste Next.' };
      }
      return shelf
        ? { ...base, target: '[data-coach="stack-pill"]', prefer: ['above', 'left'], title: `Press Esc, then ${keys.stack}`, body: 'Pastes them in order.' }
        : { ...base, target: '[data-testid="clipper-notes"]', prefer: ['left', 'below'], title: `Press ${keys.stack}`, body: 'Pastes the next one.' };
    case 'claude':
      return { ...base, target: '[data-coach="prompts"]', prefer: ['left'], title: 'Ask Claude a question', body: 'It never sees the secret.' };
    default:
      return { ...base, target: null, title: 'That’s the tour' };
  }
}

function Steps({ state, seen }) {
  const { index, done } = currentStep(state, seen);
  return (
    <ol className={styles.steps} aria-label="Steps">
      {STEPS.map((step, i) => (
        <li
          key={step.key}
          className={styles.step}
          data-done={done[step.key] || undefined}
          aria-current={i === index ? 'step' : undefined}
        >
          <span className={styles.stepNum} aria-hidden="true">
            {done[step.key] ? '✓' : i + 1}
          </span>
          <span className={styles.stepLabel}>{step.label}</span>
          {done[step.key] && <span className={styles.visuallyHidden}>, done</span>}
        </li>
      ))}
    </ol>
  );
}

const DRAG_THRESHOLD = 5;
// The real shelf's rise from the bottom of the screen (Clipper's main.swift; the same time is in .shelf)
const SHELF_MS = 320;

// The desktop's box on screen, and how far it is scaled down (a short landscape phone scales it to fit):
// pointer offsets divide by scale to land in the desktop's own pixels
function deskBox(el) {
  const rect = el.getBoundingClientRect();
  const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
  return { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, scale: scale || 1 };
}

// film: what plays over the desktop before it is the visitor's; covered: while it does
export function ClipperDesktop({ active = true, footer = null, film = null, covered = false }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState());
  const [now, setNow] = useState(() => Date.now());
  const [focusIndex, setFocusIndex] = useState(0);
  const [menu, setMenu] = useState(null); // { id, left, bottom }
  const [adding, setAdding] = useState(false);
  const [newBoard, setNewBoard] = useState('');
  const [drag, setDrag] = useState(null); // { id, x, y, dx, dy, w, target }
  const [seen, setSeen] = useState({ opened: false, stacked: false, secret: false, stackPasted: false, plainPaste: false });
  // The real Clipper on this Mac takes ⇧⌘V before the page sees it: once that is seen, the demo teaches ⌃⇧V
  const [realClipper, setRealClipper] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(REAL_CLIPPER_KEY) === '1') setRealClipper(true);
    } catch {
      // storage unavailable
    }
  }, []);
  const { os } = useKeymap();
  // A phone or tablet: no shortcuts to press, so the tips say tap and name the menu bar icon
  const touch = useCoarsePointer();
  const keys = clipperKeys(os, { own: realClipper, touch });
  // The coach card can be put away; the sentence under the laptop then shows instead
  const [coachOff, setCoachOff] = useState(false);
  // The tour's last tip has been read and is gone; unlike "Hide tips", nothing takes its place under the screen
  const [tourOver, setTourOver] = useState(false);
  // The shelf has risen all the way: tips about its cards wait for that
  const [shelfUp, setShelfUp] = useState(false);
  // Phones: the windows fill the desktop, so the popover docks under the screen (the ring still shows the target)
  const narrow = useNarrow();
  const coachRef = useRef();
  const [docFocused, setDocFocused] = useState(false);
  // The shelf's trash (Clear History) asks first, as the real app does; pinned clips stay
  const [confirmClear, setConfirmClear] = useState(false);
  const notesRef = useRef();
  const reduced = useReducedMotion();
  const root = useRef();
  const desktopRef = useRef();
  // Filling the window, Claude is a window on the desktop, under the shelf and its menus
  const fillsWindow = useFillsWindow(desktopRef);
  const iconRef = useRef();
  const searchRef = useRef();
  const stackRef = useRef();
  const newBoardRef = useRef();
  const panelWasOpen = useRef(false);
  const dragStart = useRef(null);
  const suppressClick = useRef(false);

  const items = visibleItems(state);
  const safeIndex = Math.min(focusIndex, Math.max(items.length - 1, 0));
  const menuFor = menu?.id ?? null;

  // Ages ("now", "24 seconds ago") keep up
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000);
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
    if (!state.hud) return undefined;
    const at = state.hud.at;
    const id = setTimeout(() => dispatch({ type: 'hud-clear', at }), 1800);
    return () => clearTimeout(id);
  }, [state.hud]);

  useEffect(() => {
    if (state.panel) setSeen(s => (s.opened ? s : { ...s, opened: true }));
    if (state.stack.length) setSeen(s => (s.stacked ? s : { ...s, stacked: true }));
    // The secret step is done once the shelf has shown the masked key
    if (state.panel && state.items.some(i => i.secret)) setSeen(s => (s.secret ? s : { ...s, secret: true }));
    if (state.hud) setSeen(s => (s.stackPasted ? s : { ...s, stackPasted: true }));
  }, [state.panel, state.stack.length, state.items, state.hud]);

  // Opening the shelf puts the cursor in its search field; closing it hands focus back to the menu bar icon.
  // On a touch screen the first card takes it: a search field would call up the keyboard, and its open width
  // pushed the pinboards and the + out of sight
  useEffect(() => {
    if (state.panel) {
      setFocusIndex(0);
      const id = requestAnimationFrame(() => {
        const card = touch && root.current?.querySelector('[data-card-index="0"]');
        (card || searchRef.current)?.focus({ preventScroll: true });
      });
      panelWasOpen.current = true;
      return () => cancelAnimationFrame(id);
    }
    if (panelWasOpen.current) {
      panelWasOpen.current = false;
      setMenu(null);
      setAdding(false);
      setNewBoard('');
      const focused = document.activeElement;
      if (!focused || focused === document.body || !root.current?.contains(focused) || focused.closest('[data-panel]')) {
        iconRef.current?.focus({ preventScroll: true });
      }
    }
    return undefined;
    // A pointer that changes kind while the shelf is up is no reason to move the focus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.panel]);

  useEffect(() => {
    if (state.stackWindow) stackRef.current?.focus({ preventScroll: true });
  }, [state.stackWindow]);

  useEffect(() => {
    if (!adding) return undefined;
    const id = requestAnimationFrame(() => newBoardRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [adding]);

  const closeMenu = useCallback((refocus = true) => {
    setMenu(current => {
      if (current && refocus) {
        requestAnimationFrame(() =>
          (
            root.current?.querySelector(`[data-card-id="${current.id}"]`) ??
            root.current?.querySelector(`[data-more-for="${current.id}"]`)
          )?.focus({ preventScroll: true })
        );
      }
      return null;
    });
  }, []);

  const cancelNewBoard = useCallback(() => {
    setAdding(false);
    setNewBoard('');
    requestAnimationFrame(() => root.current?.querySelector('[data-add-board]')?.focus({ preventScroll: true }));
  }, []);

  // ⇧⌘V and ⇧⌘C (or ⌥⌘V) work anywhere in the demo, as Clipper's global hotkeys do; Esc closes the top layer first.
  // Capture phase, so an Esc handled here never reaches the takeover's own Esc-to-close.
  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = event => {
      const cmd = event.metaKey || event.ctrlKey;
      // event.code can be empty (synthetic or remapped keys), so the letter itself counts too
      const is = letter => event.code === `Key${letter}` || event.key?.toLowerCase() === letter.toLowerCase();
      const shift = cmd && event.shiftKey && !event.altKey;
      if (shift && is('V')) {
        event.preventDefault();
        dispatch({ type: 'panel' });
      } else if (cmd && !event.shiftKey && !event.altKey && is('V') && docFocused) {
        // ⌘V with the caret in Paste here.txt pastes the newest clip, like any Mac app. Before the shelf has been
        // seen, the coach answers it: that was the ordinary paste, ⇧⌘V is the one to learn.
        event.preventDefault();
        dispatch({ type: 'paste-latest' });
        setSeen(s => (s.opened || s.plainPaste ? s : { ...s, plainPaste: true }));
      } else if ((shift && is('C')) || (cmd && event.altKey && !event.shiftKey && is('V'))) {
        event.preventDefault();
        dispatch({ type: 'stack-next' });
      } else if (event.key === 'Escape') {
        if (drag) setDrag(null);
        else if (menuFor) closeMenu();
        else if (confirmClear) setConfirmClear(false);
        else if (adding) cancelNewBoard();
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
  }, [active, drag, menuFor, confirmClear, adding, docFocused, state.panel, state.stackWindow, closeMenu, cancelNewBoard]);

  // If the real Clipper runs on the visitor's Mac, its global ⇧⌘V never reaches the page: the browser sees ⇧ and ⌘
  // go down, then loses focus to Clipper's own shelf. Read that as ⇧⌘V and open the demo's shelf too, so it is
  // there when the visitor comes back. Another ⇧⌘ shortcut that leaves the browser can open it by mistake (harmless).
  useEffect(() => {
    // Only a Mac can be running it; on Windows the same events are a Win+Shift system shortcut
    if (!active || state.panel || os !== 'mac') return undefined;
    let armed = 0;
    const onKeyDown = event => {
      const modifierOnly = event.key === 'Meta' || event.key === 'Shift';
      armed = modifierOnly && event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey ? Date.now() : 0;
    };
    const onKeyUp = () => {
      armed = 0;
    };
    const onBlur = () => {
      if (armed && Date.now() - armed < 1500) {
        dispatch({ type: 'panel', open: true });
        setRealClipper(true);
        try {
          localStorage.setItem(REAL_CLIPPER_KEY, '1');
        } catch {
          // storage unavailable
        }
      }
      armed = 0;
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [active, state.panel, os]);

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

  // Dragging a card: past a few pixels it lifts, follows the pointer, and a pinboard tab under it lights up
  useEffect(() => {
    const boardAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-board-tab]')?.dataset.boardTab ?? null;
    // Over Paste here.txt: the field under the pointer (0-2), or 'doc' for the rest of the page
    const dropAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const field = el?.closest?.('[data-field]');
      if (field) return Number(field.dataset.field);
      return el?.closest?.('[data-paste-target]') ? 'doc' : null;
    };
    const onMove = event => {
      const start = dragStart.current;
      if (!start || event.pointerId !== start.pointerId) return;
      if (!start.lifted && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      if (!desktopRef.current) return;
      start.lifted = true;
      const desk = deskBox(desktopRef.current);
      setDrag({
        id: start.id,
        x: (event.clientX - desk.left - start.dx) / desk.scale,
        y: (event.clientY - desk.top - start.dy) / desk.scale,
        w: start.w / desk.scale,
        target: boardAt(event.clientX, event.clientY),
        drop: dropAt(event.clientX, event.clientY),
      });
    };
    const onUp = event => {
      const start = dragStart.current;
      if (!start || event.pointerId !== start.pointerId) return;
      dragStart.current = null;
      if (!start.lifted) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      const board = boardAt(event.clientX, event.clientY);
      const drop = dropAt(event.clientX, event.clientY);
      if (board && board !== '__clipboard') dispatch({ type: 'pin', id: start.id, board });
      else if (drop !== null) dispatch({ type: 'paste', id: start.id, field: drop === 'doc' ? undefined : drop });
      setDrag(null);
    };
    const onCancel = () => {
      dragStart.current = null;
      setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const onDragStart = (id, event) => {
    // Mouse and pen drag; touch keeps the row's horizontal scroll
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const r = event.currentTarget.getBoundingClientRect();
    dragStart.current = {
      id,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: event.clientX - r.left,
      dy: event.clientY - r.top,
      w: r.width,
      lifted: false,
    };
  };

  const openMenu = (id, point, index) => {
    if (!id) {
      setMenu(null);
      return;
    }
    if (index !== undefined) setFocusIndex(index);
    if (!desktopRef.current) return;
    const desk = deskBox(desktopRef.current);
    const width = 236;
    const left = Math.max(6, Math.min((point.x - desk.left) / desk.scale, desk.width / desk.scale - width - 6));
    const bottom = Math.max(6, (desk.bottom - point.y) / desk.scale + 4);
    setMenu({ id, left, bottom });
  };

  const focusCard = index => {
    const next = Math.max(0, Math.min(index, items.length - 1));
    setFocusIndex(next);
    const el = root.current?.querySelector(`[data-card-index="${next}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  const onRowKeyDown = event => {
    if (event.target.closest('[role=menu]')) return;
    const id = items[safeIndex]?.id;
    if (event.key === 'ArrowRight') focusCard(safeIndex + 1);
    else if (event.key === 'ArrowLeft') focusCard(safeIndex - 1);
    else if (event.key === 'Home') focusCard(0);
    else if (event.key === 'End') focusCard(items.length - 1);
    else if (event.key === 'ArrowUp') searchRef.current?.focus();
    else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && id) {
      dispatch({ type: 'stack-add', id });
    } else if (event.ctrlKey && /^[1-9]$/.test(event.key) && id) {
      const board = state.boards[Number(event.key) - 1];
      if (board) dispatch({ type: 'pin', id, board });
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      const el = root.current?.querySelector(`[data-card-index="${safeIndex}"]`);
      if (id && el) {
        const r = el.getBoundingClientRect();
        openMenu(id, { x: r.left + 16, y: r.top + 24 });
      }
    } else return;
    event.preventDefault();
  };

  const onMenuAction = (item, key) => {
    if (key === 'paste') dispatch({ type: 'paste', id: item.id });
    else if (key === 'copy') dispatch({ type: 'recopy', id: item.id });
    else if (key === 'stack') dispatch({ type: 'stack-add', id: item.id });
    else if (key === 'unpin') dispatch({ type: 'pin', id: item.id, board: null });
    else if (key === 'delete') dispatch({ type: 'delete', id: item.id });
    else if (key.startsWith('pin:')) dispatch({ type: 'pin', id: item.id, board: key.slice(4) });
    if (key === 'new-board') {
      setMenu(null);
      setAdding(true);
    } else if (key === 'paste' || key === 'delete') setMenu(null);
    else closeMenu();
  };

  const onShelfAction = key => {
    setMenu(null);
    if (key === 'new-board') setAdding(true);
    else if (key === 'stack-window') dispatch({ type: 'stack-window', open: true });
    else if (key === 'clear-history') setConfirmClear(true);
    else if (key === 'reset') reset();
  };

  const submitBoard = () => {
    dispatch({ type: 'add-board', name: newBoard });
    cancelNewBoard();
  };

  const reset = () => {
    setMenu(null);
    setConfirmClear(false);
    setAdding(false);
    setNewBoard('');
    setDrag(null);
    setFocusIndex(0);
    setSeen({ opened: false, stacked: false, secret: false, stackPasted: false, plainPaste: false });
    setCoachOff(false);
    setTourOver(false);
    dispatch({ type: 'reset' });
  };

  // Safari writes "Dec 23 at 6:29 PM"; the Mac's menu bar has no "at"
  const clock = new Date(now).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/,| at\b/g, '');
  const stackItems = state.stack.map(id => state.items.find(i => i.id === id)).filter(Boolean);
  const doc = docLines(state);
  const wantCopy = sampleToCopy(state, seen);
  const step = currentStep(state, seen).key;
  const focusDoc = index => {
    if (index !== undefined) dispatch({ type: 'cursor', index });
    notesRef.current?.focus({ preventScroll: true });
  };
  const lastCopied = state.copied.length ? state.items.find(i => i.sampleKey)?.sampleKey : null;
  const dragItem = drag && state.items.find(i => i.id === drag.id);
  const menuItem = menuFor && items.find(i => i.id === menuFor);
  const coach = coachOff || tourOver || covered ? null : coachFor(state, seen, { adding, menu: menuItem ? 'clip' : menuFor ? 'shelf' : null, keys });
  // Nothing is measured, and no tip or ring shows, while the shelf is on its way up
  const shelfRising = state.panel && !shelfUp && !reduced;
  useEffect(() => {
    if (!state.panel) return undefined;
    // The shelf says when it is up (onAnimationEnd); this is for a browser that never does
    const id = setTimeout(() => setShelfUp(true), SHELF_MS * 3);
    return () => {
      clearTimeout(id);
      setShelfUp(false);
    };
  }, [state.panel]);
  // A phone's last tip sits under the screen, over nothing, and taking it out would move the page
  useLastTip({ on: active && coach?.index === -1 && !narrow, area: desktopRef, onGone: () => setTourOver(true) });
  const measured = useCoachLayout({ on: active && !shelfRising, coach, root, desktop: desktopRef, card: coachRef, keep: '[data-coach-keep]', busy: COACH_BUSY, idleMs: 200 });
  // From the shelf's very first frame: the last measure is still there then
  const layout = shelfRising ? null : measured;
  // When the coach points at a card, the shelf selects that card too, so one card stands out, not two
  const coachTarget = coach?.target;
  useEffect(() => {
    if (!state.panel || !coachTarget?.startsWith('[data-coach-card]')) return undefined;
    const id = requestAnimationFrame(() => {
      const at = root.current?.querySelector(coachTarget)?.getAttribute('data-coach-card');
      if (at !== null && at !== undefined) setFocusIndex(Number(at));
    });
    return () => cancelAnimationFrame(id);
  }, [coachTarget, state.panel]);
  // Phones: Claude's chat sits below the screen, so it scrolls into view when its step starts
  const goToChat = useCallback(() => {
    root.current?.querySelector('[data-mcp]')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [reduced]);
  useEffect(() => {
    if (narrow && active && step === 'claude') goToChat();
  }, [narrow, active, step, goToChat]);
  // A context menu or a drag is the visitor busy with the step: the coach steps back until it closes
  // (unless the coach is pointing into that menu)
  const coachBusy = Boolean((menuFor && !coach?.focus) || drag);

  const claude = <McpPanel state={state} dispatch={dispatch} reduced={reduced} />;

  return (
    <div className={styles.wrap} ref={root} data-reduced={reduced || undefined}>
      <div className={styles.main}>
        <figure className={`${styles.figure} ${fills.frame}`} data-frame="laptop" data-fill>
          {/* The laptop is the other demos' (casa/pdp-viewer.module.css): bezel, camera and base */}
          <div className={styles.bezel}>
          <div className={styles.screen} data-frame-screen>
            <div className={styles.desktop} ref={desktopRef} data-testid="clipper-desktop" data-dragging={drag ? '' : undefined} inert={covered ? '' : undefined}>
              {/* Menu bar */}
              <div className={styles.menubar}>
                <span className={styles.menuLeft} aria-hidden="true">
                  <svg viewBox="0 0 14 17" className={styles.apple} focusable="false">
                    <path
                      fill="currentColor"
                      d="M11.6 9c0-2 1.6-2.9 1.7-3-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7C3.400 4.400 2.200 5.200 1.500 6.400c-1.400 2.400-.4 6 1 8 .7 1 1.500 2.100 2.500 2 1-.0 1.400-.6 2.600-.6s1.500.6 2.600.6c1.100 0 1.800-1 2.400-2 .8-1.100 1.100-2.200 1.100-2.300 0 0-2.100-.8-2.100-3.100ZM9.700 3c.5-.7.9-1.600.8-2.500-.8 0-1.700.5-2.300 1.200-.5.6-.9 1.500-.8 2.400.9.1 1.700-.4 2.300-1.100Z"
                    />
                  </svg>
                  <b>TextEdit</b>
                  <span className={styles.menuWords}>File Edit Format View Window Help</span>
                </span>
                <span className={styles.menuRight}>
                  <button
                    ref={iconRef}
                    type="button"
                    className={styles.statusIcon}
                    aria-label={keys.touch ? 'Clipper' : `Clipper (${keys.panel})`}
                    data-coach="icon"
                    aria-expanded={state.panel}
                    data-attention={(coachOff && state.copied.length > 0 && !seen.opened) || undefined}
                    onClick={() => dispatch({ type: 'panel' })}
                  >
                    <ClipperGlyph />
                  </button>
                  {coachOff && !state.panel && (step === 'open' || (step === 'secret' && state.copied.includes('secret'))) && (
                    <span className={styles.iconTip} aria-hidden="true">
                      {keys.touch ? 'tap' : `${keys.panel} or click`}
                    </span>
                  )}
                  {/* The prerendered page carries the build's time; the mount effect
                      that sets `now` redraws it at once with the visitor's */}
                  <span className={styles.clock} aria-hidden="true" suppressHydrationWarning>
                    {clock}
                  </span>
                </span>
              </div>

              {fillsWindow && claude}

              <div className={styles.windows}>
                {/* Lines to copy */}
                <section className={styles.window} aria-label="Copy from here.txt" data-coach-keep>
                  <div className={styles.titlebar} aria-hidden="true">
                    <span className={styles.lights} data-inactive="">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className={styles.docName}>
                      <Icon name="file" />
                      Copy from here.txt
                    </span>
                  </div>
                  <ul className={styles.sampleList}>
                    {SAMPLES.map(sample => {
                      const copied = state.copied.includes(sample.key);
                      return (
                        <li key={sample.key} className={styles.sample} data-selected={lastCopied === sample.key || undefined}>
                          <span className={styles.sampleText}>{sample.text}</span>
                          <button
                            type="button"
                            className={styles.copyButton}
                            data-copied={copied || undefined}
                            data-coach-copy={sample.key}
                            data-attention={(coachOff && wantCopy === sample.key) || undefined}
                            aria-label={`Copy the ${sample.label}`}
                            onClick={() => dispatch({ type: 'copy', key: sample.key })}
                          >
                            <Icon name="copy" />
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {/* Where pastes land */}
                <section className={`${styles.window} ${styles.notes}`} aria-label="Paste here.txt" data-coach-keep>
                  <div className={styles.titlebar} aria-hidden="true">
                    <span className={styles.lights}>
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className={styles.docName}>
                      <Icon name="file" />
                      Paste here.txt
                      {state.pasted.length > 0 && <span className={styles.edited}> — Edited</span>}
                    </span>
                  </div>
                  {/* A text view: click a line to put the caret there, ⌘V pastes the newest clip; cards drop onto it too */}
                  <div
                    ref={notesRef}
                    className={styles.notesBody}
                    data-testid="clipper-notes"
                    data-paste-target=""
                    data-focused={docFocused || undefined}
                    data-drop={drag?.drop === 'doc' || undefined}
                    role="textbox"
                    aria-multiline="true"
                    aria-label={keys.touch ? 'Paste here.txt. Tap a line, then type.' : 'Paste here.txt. Click a line, then type, or press Command V to paste.'}
                    tabIndex={0}
                    onFocus={() => setDocFocused(true)}
                    onBlur={() => setDocFocused(false)}
                    onMouseDown={event => {
                      if (event.target.closest('[data-field]')) return;
                      event.preventDefault();
                      focusDoc();
                    }}
                    onKeyDown={event => {
                      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
                      if (event.key === 'ArrowDown' || (plain && event.key === 'Enter')) {
                        dispatch({ type: 'cursor', index: state.cursor + 1 });
                      } else if (event.key === 'ArrowUp') dispatch({ type: 'cursor', index: state.cursor - 1 });
                      else if (plain && event.key === 'Backspace') dispatch({ type: 'type', back: true });
                      // Any printable character is typed on the caret's line, like TextEdit
                      else if (plain && event.key.length === 1) dispatch({ type: 'type', text: event.key });
                      else return;
                      event.preventDefault();
                    }}
                  >
                    <p className={styles.docLine}>{DOC_TITLE}</p>
                    <p className={styles.docLine}>&nbsp;</p>
                    {doc.fields.map((field, i) => {
                      const want = FIELD_WANTS[i];
                      const wrong = field.item && field.item.sampleKey !== want.key;
                      return (
                        // A line of the text view: the click only moves the caret (the view itself takes the keys)
                        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                        <p
                          key={field.label}
                          className={styles.docLine}
                          data-field={i}
                          data-active={state.cursor === i || undefined}
                          data-drop={drag?.drop === i || undefined}
                          data-wrong={wrong || undefined}
                          onMouseDown={event => {
                            event.preventDefault();
                            focusDoc(i);
                          }}
                        >
                          {field.label}: <DocValue item={field.item} />
                          {state.typed[i] && <span className={styles.typed}>{state.typed[i]}</span>}
                          {state.cursor === i && <span className={styles.caret} aria-hidden="true" />}
                          {!field.item && !state.typed[i] && (
                            <span className={styles.placeholder} aria-hidden="true">
                              {want.hint}
                              {state.cursor === i && docFocused && !keys.touch && (
                                <kbd className={styles.placeKbd}>{seen.opened ? keys.paste : keys.panel}</kbd>
                              )}
                            </span>
                          )}
                        </p>
                      );
                    })}
                    {doc.extra.map((item, i) => (
                      <p key={item.pasteId} className={styles.docLine}>
                        <DocValue item={item} />
                        {i === doc.extra.length - 1 && state.typed[doc.fields.length] && (
                          <span className={styles.typed}>{state.typed[doc.fields.length]}</span>
                        )}
                        {i === doc.extra.length - 1 && state.cursor >= doc.fields.length && (
                          <span className={styles.caret} aria-hidden="true" />
                        )}
                      </p>
                    ))}
                    {!doc.extra.length && (state.cursor >= doc.fields.length || state.typed[doc.fields.length]) && (
                      // The line past the fields: click under them to put the caret here
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                      <p
                        className={styles.docLine}
                        onMouseDown={event => {
                          event.preventDefault();
                          focusDoc(doc.fields.length);
                        }}
                      >
                        {state.typed[doc.fields.length] && (
                          <span className={styles.typed}>{state.typed[doc.fields.length]}</span>
                        )}
                        {state.cursor >= doc.fields.length && <span className={styles.caret} aria-hidden="true" />}
                      </p>
                    )}
                  </div>
                </section>
              </div>

              {/* Clipper's shelf */}
              {state.panel && (
                <div
                  className={styles.shelf}
                  role="dialog"
                  aria-label="Clipper"
                  data-panel
                  data-testid="clipper-panel"
                  data-coach-keep
                  onAnimationEnd={event => event.target === event.currentTarget && setShelfUp(true)}
                >
                  <div className={styles.topbar}>
                    <span className={`${styles.iconButton} ${styles.idle}`} aria-hidden="true" title="Suggestions">
                      <Icon name="bulb" />
                    </span>

                    <div className={styles.topCenter}>
                      <label className={styles.searchField} data-open={state.query ? '' : undefined}>
                        <Icon name="search" />
                        <input
                          ref={searchRef}
                          type="search"
                          placeholder="Search"
                          aria-label="Search clips"
                          value={state.query}
                          onChange={event => {
                            setFocusIndex(0);
                            dispatch({ type: 'query', query: event.target.value });
                          }}
                          onKeyDown={event => {
                            if (event.key === 'Enter' && items[safeIndex]) {
                              event.preventDefault();
                              dispatch({ type: 'paste', id: items[safeIndex].id });
                            } else if ((event.key === 'ArrowDown' || (event.key === 'ArrowRight' && !state.query)) && items.length) {
                              event.preventDefault();
                              focusCard(safeIndex);
                            }
                          }}
                        />
                      </label>
                      <span className={`${styles.iconButton} ${styles.idle} ${styles.wideOnly}`} aria-hidden="true" title="Filter">
                        <Icon name="filter" />
                      </span>

                      <div className={styles.tabs} role="group" aria-label="Pinboards">
                        {[null, ...state.boards].map(board => (
                          <button
                            key={board ?? 'clipboard'}
                            type="button"
                            className={styles.tab}
                            aria-pressed={state.board === board}
                            data-board-tab={board ?? '__clipboard'}
                            data-target={(drag && drag.target === board && board !== null) || undefined}
                            onClick={() => {
                              setFocusIndex(0);
                              dispatch({ type: 'board', board });
                            }}
                          >
                            {board ? (
                              <span className={styles.tabDot} style={{ background: state.boardColors[board] }} aria-hidden="true" />
                            ) : (
                              <Icon name="history" />
                            )}
                            {board ?? 'Clipboard'}
                          </button>
                        ))}
                        {adding && (
                          <span className={styles.newBoard}>
                            <span className={styles.tabDot} style={{ background: nextBoardColor(state.boards) }} aria-hidden="true" />
                            <input
                              ref={newBoardRef}
                              type="text"
                              placeholder="Pinboard name"
                              aria-label="New pinboard name"
                              data-coach="board-name"
                              value={newBoard}
                              maxLength={24}
                              onChange={event => setNewBoard(event.target.value)}
                              onKeyDown={event => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  submitBoard();
                                }
                              }}
                              onBlur={() => {
                                if (newBoard.trim()) submitBoard();
                                else {
                                  setAdding(false);
                                  setNewBoard('');
                                }
                              }}
                            />
                          </span>
                        )}
                      </div>
                      {!adding && (
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label="New pinboard"
                          title="New pinboard"
                          data-add-board
                          onClick={() => setAdding(true)}
                        >
                          <Icon name="plus" />
                        </button>
                      )}
                    </div>

                    <div className={styles.topRight}>
                      {state.stack.length > 0 && (
                        <button
                          type="button"
                          className={styles.stackPill}
                          data-coach="stack-pill"
                          onClick={() => dispatch({ type: 'stack-window', open: true })}
                        >
                          <Icon name="stack" />
                          {state.stack.length} in stack
                        </button>
                      )}
                      <span className={styles.count}>{items.length === 1 ? '1 clip' : `${items.length} clips`}</span>
                      <button
                        type="button"
                        className={styles.iconButton}
                        aria-label="Clear history"
                        title="Clear history (pinned clips stay)"
                        onClick={() => {
                          setMenu(null);
                          setConfirmClear(true);
                        }}
                      >
                        <Icon name="trash" />
                      </button>
                      <button
                        type="button"
                        className={styles.iconButton}
                        aria-label="More options"
                        title="More options"
                        aria-haspopup="menu"
                        aria-expanded={menuFor === SHELF_MENU}
                        data-more-for={SHELF_MENU}
                        onClick={event => {
                          if (menuFor === SHELF_MENU) return setMenu(null);
                          const r = event.currentTarget.getBoundingClientRect();
                          openMenu(SHELF_MENU, { x: r.right - 236, y: r.top });
                        }}
                      >
                        <Icon name="more" />
                      </button>
                    </div>
                  </div>

                  {items.length ? (
                    // Arrow keys move between the cards inside; each card is its own button
                    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                    <ul className={styles.row} aria-label="Clips" onKeyDown={onRowKeyDown}>
                      {items.map((item, index) => (
                        <ClipCard
                          key={item.id}
                          item={item}
                          index={index}
                          now={now}
                          boardColors={state.boardColors}
                          selected={index === safeIndex}
                          dragging={drag?.id === item.id}
                          attention={
                            coachOff &&
                            ((step === 'secret' && item.secret) ||
                            (step === 'paste' && item.sampleKey === 'text') ||
                            (step === 'more' && (item.sampleKey === 'link' || item.sampleKey === 'color') && !state.slots.some(s => s?.id === item.id)))
                          }
                          menuOpen={menuFor === item.id}
                          onFocusIndex={setFocusIndex}
                          onMenu={(id, point) => openMenu(id, point, index)}
                          onPaste={id => {
                            if (suppressClick.current) return;
                            dispatch({ type: 'paste', id });
                          }}
                          onDelete={id => dispatch({ type: 'delete', id })}
                          onDragStart={onDragStart}
                        />
                      ))}
                    </ul>
                  ) : (
                    <div className={styles.empty}>
                      <Icon name={state.query ? 'search' : 'tray'} className={styles.emptyGlyph} />
                      <p className={styles.emptyTitle}>
                        {state.query ? `No clips match “${state.query}”` : state.board ? 'Pinboard is empty' : 'Nothing copied yet'}
                      </p>
                      <p className={styles.emptyBody}>
                        {state.query
                          ? 'Try fewer words.'
                          : state.board
                            ? `Drag a card onto this pinboard's tab, or ${keys.touch ? 'tap a card’s ⋯ button' : 'right-click a card'} and choose Pin.`
                            : 'Copy anything and it lands here.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {menuFor === SHELF_MENU && (
                <ShelfMenu
                  keys={keys}
                  hasStack={state.stack.length > 0}
                  position={menu}
                  onAction={onShelfAction}
                  onClose={closeMenu}
                />
              )}

              {confirmClear && (
                <div className={styles.confirm} role="alertdialog" aria-label="Clear history?" aria-describedby="clipper-clear-note">
                  <p className={styles.confirmTitle}>Clear history?</p>
                  <p id="clipper-clear-note" className={styles.confirmNote}>
                    {items.some(i => i.pinboard)
                      ? 'Every clip not on a pinboard is removed. Pinned clips stay.'
                      : 'Every clip is removed. Pin a clip to a pinboard first to keep it.'}
                  </p>
                  <div className={styles.confirmButtons}>
                    <button type="button" className={styles.confirmCancel} onClick={() => setConfirmClear(false)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={styles.confirmClear}
                      // eslint-disable-next-line jsx-a11y/no-autofocus
                      autoFocus
                      onClick={() => {
                        setConfirmClear(false);
                        setFocusIndex(0);
                        dispatch({ type: 'clear-history' });
                      }}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {menuItem && (
                <ClipMenu
                    keys={keys}
                  item={menuItem}
                  boards={state.boards}
                  boardColors={state.boardColors}
                  position={menu}
                  focusKey={coach?.focus}
                  onAction={key => onMenuAction(menuItem, key)}
                  onClose={closeMenu}
                />
              )}

              {dragItem && (
                <div className={styles.ghost} style={{ left: drag.x, top: drag.y, width: drag.w }} aria-hidden="true">
                  <CardFace item={dragItem} now={now} boardColors={state.boardColors} />
                  {drag.target && drag.target !== '__clipboard' && (
                    <span className={styles.ghostBadge}>
                      <Icon name="plus" />
                    </span>
                  )}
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
                  data-coach-keep
                >
                  <div className={styles.stackHead}>
                    <h3>Paste Stack</h3>
                    <button
                      type="button"
                      className={styles.macButton}
                      disabled={!state.stack.length}
                      onClick={() => dispatch({ type: 'stack-clear' })}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className={styles.macButton}
                      disabled={!state.stack.length}
                      data-coach="paste-next"
                      onClick={() => dispatch({ type: 'stack-next' })}
                    >
                      Paste Next
                    </button>
                    <button
                      type="button"
                      className={styles.windowClose}
                      data-coach="stack-close"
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
                      {keys.touch ? 'Tap a clip’s ⋯ button and choose' : 'Right-click a clip and choose'} Add to Paste Stack. Each paste sends the next one in order.
                    </p>
                  )}
                </section>
              )}

              {state.hud && (
                <div key={state.hud.at} className={styles.hud} role="status">
                  <Icon name="stack" />
                  <span className={styles.hudText}>Pasting {state.hud.text}</span>
                  <span className={styles.hudLeft}>· {state.hud.left ? `${state.hud.left} left` : 'last one'}</span>
                </div>
              )}

              {state.toast && (
                <div key={state.toast.at} className={styles.toast} aria-hidden="true">
                  {state.toast.text}
                </div>
              )}
            </div>
            {film}
          </div>
          </div>
          <div className={styles.base} aria-hidden="true" />
          <figcaption className={styles.caption}>
            {/* Phones: the desktop has no room beside its windows, so the coach sits here, right under the screen */}
            {coach && narrow && (
              <CoachDock>
                <Coach coach={coach} total={STEPS.length} docked reduced={reduced} testId="clipper-coach" />
              </CoachDock>
            )}
            {!covered && <Steps state={state} seen={seen} />}
            <span className={styles.hint} hidden={covered} aria-live="polite" data-coached={coach || tourOver ? '' : undefined}>
              <b className={styles.hintStep}>
                {currentStep(state, seen).index === -1 ? 'Done' : `Step ${currentStep(state, seen).index + 1} of ${STEPS.length}`}
              </b>
              {instruction(state, seen, keys)}
            </span>
            <span className={styles.captionActions} hidden={covered}>
              <button type="button" className={styles.reset} aria-pressed={state.panel} onClick={() => dispatch({ type: 'panel' })}>
                {state.panel ? 'Close shelf' : 'Open shelf'} {!keys.touch && <kbd className={styles.captionKbd}>{keys.panel}</kbd>}
              </button>
              {/* The coach takes no clicks itself (it never covers a control), so it is put away from here */}
              <button
                type="button"
                className={styles.reset}
                onClick={() => {
                  setCoachOff(!coachOff && !tourOver);
                  setTourOver(false);
                }}
              >
                {coachOff || tourOver ? 'Show tips' : 'Hide tips'}
              </button>
              {narrow && (
                <button type="button" className={styles.reset} onClick={goToChat}>
                  Ask Claude
                </button>
              )}
              <button type="button" className={styles.reset} onClick={reset}>
                Reset
              </button>
            </span>
          </figcaption>
          <p className={styles.visuallyHidden} aria-live="polite">
            {state.toast?.text ?? ''}
          </p>
          {footer}
        </figure>

        {!fillsWindow && claude}
      </div>

      {/* The ring round the thing to use next, and the popover attached to it */}
      {coach && (
        <CoachRing ring={layout?.ring} target={coach.target} busy={coachBusy} reduced={reduced} testId="clipper-coach-ring" />
      )}
      {coach && !narrow && (
        <CoachPopover
          coach={coach}
          total={STEPS.length}
          layout={layout}
          busy={coachBusy}
          cardRef={coachRef}
          reduced={reduced}
          testId="clipper-coach"
        />
      )}
    </div>
  );
}

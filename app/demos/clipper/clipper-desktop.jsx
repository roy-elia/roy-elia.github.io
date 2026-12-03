import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  APPS,
  DOC_TITLE,
  FIELD_WANTS,
  MCP_PROMPTS,
  MCP_TOOLS,
  MCP_URL,
  PANEL_HOTKEY,
  SAMPLES,
  STACK_HOTKEY,
  STEPS,
  currentStep,
  detailFor,
  docLines,
  headerColors,
  initialState,
  kindTitle,
  nextBoardColor,
  reducer,
  relative,
  sampleToCopy,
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

// A right-click menu in the macOS style: the real card menu, trimmed to what the recreation can do
const SHELF_MENU = '__shelf';

function ClipMenu({ item, boards, boardColors, position, onAction, onClose }) {
  const entries = [
    { key: 'paste', label: 'Paste to TextEdit', hint: '↩' },
    { key: 'paste', label: 'Paste as Plain Text', hint: '⌥↩', id: 'plain' },
    { key: 'copy', label: 'Copy', hint: '⌘C' },
    'sep',
    ...(boards.length
      ? boards.map((b, i) => ({ key: `pin:${b}`, label: `Pin to ${b}`, hint: `⌃${i + 1}`, dot: boardColors[b], checked: item.pinboard === b }))
      : [{ key: 'new-board', label: 'New Pinboard…' }]),
    ...(item.pinboard ? [{ key: 'unpin', label: 'Unpin' }] : []),
    'sep',
    { key: 'stack', label: 'Add to Paste Stack', hint: '⌘K' },
    'sep',
    { key: 'delete', label: 'Delete' },
  ];
  return <MenuList entries={entries} label="Clip actions" position={position} onAction={onAction} onClose={onClose} />;
}

// The shelf's own ⋯ menu, top right: what the real app's menu offers that the recreation can run
function ShelfMenu({ hasStack, position, onAction, onClose }) {
  const entries = [
    { key: 'new-board', label: 'New Pinboard…' },
    { key: 'stack-window', label: hasStack ? 'Show Paste Stack' : 'Open Paste Stack', hint: '⇧⌘C' },
    'sep',
    { key: 'clear-history', label: 'Clear History…' },
    'sep',
    { key: 'reset', label: 'Start the Demo Over' },
  ];
  return <MenuList entries={entries} label="Clipper options" position={position} onAction={onAction} onClose={onClose} />;
}

function MenuList({ entries, label, position, onAction, onClose }) {
  const ref = useRef();
  useEffect(() => {
    ref.current?.querySelector('[role=menuitem]')?.focus({ preventScroll: true });
  }, []);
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
    <section className={styles.mcp} aria-label="Ask Claude about your clips">
      <header className={styles.mcpHeader}>
        <h3 className={styles.mcpTitle}>Ask Claude about your clips</h3>
        <p className={styles.mcpLead}>
          Clipper runs a local MCP server, so Claude can search your clipboard history and save clips. Secrets stay
          hidden.
        </p>
        <p className={styles.mcpFlow} aria-label="Claude calls Clipper's MCP server, which reads the clips on this screen">
          <span>Claude</span>
          <span aria-hidden="true">→</span>
          <code title={`POST ${MCP_URL}`}>MCP · 127.0.0.1</code>
          <span aria-hidden="true">→</span>
          <span>Clipper</span>
        </p>
      </header>

      <div className={styles.prompts} role="group" aria-label="Questions" data-coach="prompts">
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

      <div className={styles.mcpLog} ref={logRef} aria-live="polite">
        {state.mcp.length === 0 && !pending && (
          <p className={styles.mcpEmpty}>
            Pick a question above. The answer comes from the clips on this screen, so copy a few lines first and try
            “What’s my API key?” after copying the key.
          </p>
        )}
        {state.mcp.map(entry => (
          <div key={entry.id} className={styles.exchange}>
            <p className={styles.ask}>{entry.prompt.ask}</p>
            <div className={styles.reply}>
              <p className={styles.replyWho}>Claude</p>
              <p className={styles.replyText}>{entry.answer}</p>
              <details className={styles.callDetails}>
                <summary>
                  Used <code>{entry.prompt.tool}</code>
                </summary>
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
              </details>
            </div>
          </div>
        ))}
        {pendingPrompt && (
          <div className={styles.exchange}>
            <p className={styles.ask}>{pendingPrompt.ask}</p>
            <p className={styles.calling}>
              Claude is calling <code>{pendingPrompt.tool}</code>…
            </p>
          </div>
        )}
      </div>

      <details className={styles.tools}>
        <summary>All {MCP_TOOLS.length} tools Clipper offers</summary>
        <ul>
          {MCP_TOOLS.map(tool => (
            <li key={tool}>
              <code>{tool}</code>
            </li>
          ))}
        </ul>
      </details>
      <p className={styles.mcpNote}>Claude’s side is scripted; each result is built from these clips the way Clipper’s handler builds it.</p>
    </section>
  );
}

// The sentence under the laptop: what to do next, for the step the visitor is on
function instruction(state, seen) {
  const { key } = currentStep(state, seen);
  const shelf = state.panel;
  const openFirst = `open the shelf (${PANEL_HOTKEY}, or the clip icon at the top right)`;
  if (state.stackWindow) return `Click Paste Next: the stack pastes into Paste here.txt in order (or press ${STACK_HOTKEY}).`;
  switch (key) {
    case 'copy':
      return 'Click Copy next to “Ship the sticky cart today”. On a real Mac this is just ⌘C: Clipper keeps everything you copy.';
    case 'open':
      // If Clipper itself runs on the visitor's Mac, it takes ⇧⌘V before the browser sees it: ⌃⇧V always reaches the demo
      return `Now open Clipper’s shelf: press ${PANEL_HOTKEY} (or ⌃⇧V), or click the clip icon in the menu bar (top right).`;
    case 'paste': {
      // Clear History can take the clip away again: copy it back first
      if (!state.items.some(i => i.sampleKey === FIELD_WANTS[0].key)) {
        return 'Copy “Ship the sticky cart today” again (Clear History removed it), then paste it after Title:.';
      }
      if (state.slots[0]) return 'Title: has a different clip. Click “Title:” in Paste here.txt, then paste the first line again.';
      return shelf
        ? 'Click the “Ship the sticky cart today” card (or drag it onto Title:). It pastes after Title:.'
        : 'Click “Title:” in Paste here.txt and press ⌘V, or ' + openFirst + ' and click the card.';
    }
    case 'more': {
      const missing = FIELD_WANTS.slice(1).find((want, i) => state.slots[i + 1]?.sampleKey !== want.key);
      const name = missing.key === 'link' ? 'link' : 'colour';
      if (!state.copied.includes(missing.key) || !state.items.some(i => i.sampleKey === missing.key)) return `Copy the ${name} on the left, then paste it after ${missing.label}:.`;
      return shelf
        ? `Click the ${name === 'link' ? 'Link' : 'Color'} card, or drag it onto ${missing.label}: in Paste here.txt.`
        : `Click “${missing.label}:” in Paste here.txt and press ⌘V (or ${openFirst} and click its card).`;
    }
    case 'secret':
      if (!state.copied.includes('secret')) return 'Copy the last line, the API key. Clipper spots secrets as you copy them.';
      return `Now ${openFirst}: the key is a locked Secret card, masked ••••, and Claude can’t read it.`;
    case 'board':
      return shelf
        ? 'Click + next to Clipboard, type a name like “Launch” and press Return. Then drag a card onto the new tab, or right-click it › Pin to Launch.'
        : `Pinboards keep the clips you reuse: ${openFirst} and click +.`;
    case 'stack':
      if (!state.stack.length) {
        return shelf
          ? 'Right-click a card › Add to Paste Stack. Queue two or three, in the order you want them.'
          : `${openFirst[0].toUpperCase()}${openFirst.slice(1)}, then right-click a card › Add to Paste Stack.`;
      }
      return shelf
        ? `${state.stack.length} queued. Close the shelf, then press ${STACK_HOTKEY}: each press pastes the next one.`
        : `${state.stack.length} queued: press ${STACK_HOTKEY} to paste the next one into Paste here.txt.`;
    case 'claude':
      return 'Last one: ask Claude a question on the right. It reads these clips through Clipper’s MCP server, never the secret.';
    default:
      return 'That’s the tour. Keep playing, or switch to “Watch the real app” to see the real thing.';
  }
}

// The coach: for the step the visitor is on, the one thing to use next (a CSS selector inside the demo), a short title
// and a line. A ring goes round that thing and the popover attaches to it, so the words always sit beside what they
// are about. `prefer` is the order of sides to try for the popover.
const CARD = sel => `[data-coach-card]${sel}`;

function coachFor(state, seen, { adding }) {
  const { key, index } = currentStep(state, seen);
  const shelf = state.panel;
  const icon = { target: '[data-coach="icon"]', prefer: ['below'] };
  const copyOf = k => ({ target: `[data-coach-copy="${k}"]`, prefer: ['right', 'below', 'above'] });
  const on = k => state.copied.includes(k) && state.items.some(i => i.sampleKey === k);
  const base = { index };

  if (state.stackWindow) {
    return { ...base, title: 'Paste Next', body: `Click it, or press ${STACK_HOTKEY}. Each paste sends the next clip, in order.`, target: '[data-coach="paste-next"]', prefer: ['left', 'below'] };
  }
  switch (key) {
    case 'copy':
      return { ...base, ...copyOf('text'), title: 'Copy a line', body: 'Click Copy, or press ⌘C on a real Mac. Clipper keeps every copy.' };
    case 'open':
      return seen.plainPaste
        ? { ...base, ...icon, title: 'That was a plain paste', body: `⌘V only knows your last copy. Press ${PANEL_HOTKEY} or click here to see everything you copied.` }
        : { ...base, ...icon, title: 'Open the shelf', body: `Press ${PANEL_HOTKEY} or click here. ⌘V pastes only your last copy; the shelf holds them all.` };
    case 'paste': {
      if (!on('text')) return { ...base, ...copyOf('text'), title: 'Copy it again', body: 'Clear History took it away. Copy the first line, then paste it from the shelf.' };
      if (shelf) {
        return { ...base, target: CARD('[data-coach-sample="text"]'), prefer: ['above'], title: 'Click the card', body: 'It pastes after Title: in Paste here.txt. Dragging it there works too.' };
      }
      if (state.slots[0]) {
        return { ...base, target: '[data-field="0"]', prefer: ['left', 'below'], title: 'Title: has another clip', body: 'Click Title:, then open the shelf and pick the first line.' };
      }
      return { ...base, ...icon, title: 'Open the shelf again', body: `Press ${PANEL_HOTKEY}, then click “Ship the sticky cart today”.` };
    }
    case 'more': {
      const want = FIELD_WANTS.find((w, i) => i > 0 && state.slots[i]?.sampleKey !== w.key);
      const field = FIELD_WANTS.indexOf(want);
      const cardName = want.key === 'link' ? 'Link' : 'Colour';
      if (!shelf && !on('link')) {
        return { ...base, ...copyOf('link'), title: 'Copy the link', body: 'Then copy the colour. A plain clipboard would forget the link; Clipper won’t.' };
      }
      if (!shelf && !on('color')) {
        return { ...base, ...copyOf('color'), title: 'Now copy the colour', body: 'Two copies in a row. ⌘V would only have this one.' };
      }
      if (shelf && !on(want.key)) {
        return { ...base, target: '[data-coach="icon"]', prefer: ['below'], title: `Copy the ${want.key === 'link' ? 'link' : 'colour'} first`, body: 'Close the shelf (Esc or click here), then copy the link and the colour, one after the other.' };
      }
      if (shelf) {
        return { ...base, target: CARD(`[data-coach-sample="${want.key}"]`), prefer: ['above'], title: `Click the ${cardName} card`, body: `It pastes after ${want.label}:. Both clips were still here.` };
      }
      if (state.cursor !== field) {
        return { ...base, target: `[data-field="${field}"]`, prefer: ['left', 'below'], title: `Click “${want.label}:”`, body: 'That’s where the next paste goes.' };
      }
      return { ...base, ...icon, title: `Press ${PANEL_HOTKEY}`, body: `Both clips are on the shelf. Pick the ${cardName} card.` };
    }
    case 'secret':
      if (!state.copied.includes('secret')) {
        return { ...base, ...copyOf('secret'), title: 'Copy the API key', body: 'Clipper spots secrets as you copy them.' };
      }
      return { ...base, ...icon, title: 'Open the shelf', body: 'The key shows as a locked card, masked, and Claude can’t read it.' };
    case 'board':
      if (!shelf) return { ...base, ...icon, title: 'Make a pinboard', body: `Pinboards keep the clips you reuse. Open the shelf: ${PANEL_HOTKEY}.` };
      if (adding) return { ...base, target: '[data-coach="board-name"]', prefer: ['above'], title: 'Name the board', body: 'Type a name like “Launch” and press Return.' };
      if (!state.boards.length) return { ...base, target: '[data-add-board]', prefer: ['above'], title: 'Make a pinboard', body: 'Click + to add a board for the clips you reuse.' };
      if (state.board !== null) return { ...base, target: '[data-board-tab="__clipboard"]', prefer: ['above'], title: 'Back to Clipboard', body: 'Pick a clip there to pin to your board.' };
      return {
        ...base,
        target: CARD('[data-coach-card="0"]'),
        prefer: ['above'],
        title: 'Pin a clip',
        body: `Drag this card onto the ${state.boards[0]} tab, or right-click it › Pin to ${state.boards[0]}.`,
      };
    case 'stack':
      if (!state.stack.length) {
        return shelf
          ? { ...base, target: CARD('[data-coach-card="0"]'), prefer: ['above'], title: 'Right-click a card', body: 'Choose Add to Paste Stack. Queue two or three, in the order you want them.' }
          : { ...base, ...icon, title: 'Queue a Paste Stack', body: `Open the shelf (${PANEL_HOTKEY}), then right-click a card.` };
      }
      return shelf
        ? { ...base, target: '[data-coach="stack-pill"]', prefer: ['above', 'left'], title: `${state.stack.length} queued`, body: `Close the shelf (Esc), then press ${STACK_HOTKEY}. Each press pastes the next one.` }
        : { ...base, target: '[data-testid="clipper-notes"]', prefer: ['left', 'below'], title: 'Paste them in order', body: `Each ${STACK_HOTKEY} pastes the next clip into Paste here.txt.` };
    case 'claude':
      return { ...base, target: '[data-coach="prompts"]', prefer: ['left'], title: 'Ask Claude', body: 'Pick a question. Claude reads these clips through Clipper’s MCP server, never the secret.' };
    default:
      return { ...base, target: null, title: 'That’s the tour', body: 'Keep playing, or switch to Watch the real app.' };
  }
}

// Shortcuts in the coach's words show as keycaps
const KEY_RUN = /(⌃⇧V|⇧⌘V|⇧⌘C|⌥⌘V|⌘V|⌘C)/;
function withKeys(text) {
  return text.split(KEY_RUN).map((part, i) =>
    KEY_RUN.test(part) ? (
      <kbd key={i} className={styles.coachKey}>
        {part}
      </kbd>
    ) : (
      part
    )
  );
}

function Coach({ coach, total, onHide, docked = false, style, side, arrow, peek, cardRef }) {
  const done = coach.index === -1;
  return (
    <aside
      ref={cardRef}
      className={styles.coach}
      style={style}
      data-docked={docked || undefined}
      data-side={side}
      data-peek={peek || undefined}
      aria-label="What to try next"
      data-testid={docked ? 'clipper-coach-docked' : 'clipper-coach'}
    >
      {!docked && arrow !== undefined && <span className={styles.coachArrow} style={{ '--arrow': `${arrow}px` }} aria-hidden="true" />}
      <p className={styles.coachTitle}>{withKeys(coach.title)}</p>
      <p className={styles.coachBody}>{withKeys(coach.body)}</p>
      <p className={styles.coachFoot}>
        <span>{done ? 'Tour done' : `Step ${coach.index + 1} of ${total}`}</span>
        <button type="button" className={styles.coachHide} onClick={onHide}>
          Hide tips
        </button>
      </p>
    </aside>
  );
}

// Where the ring and the popover go: measured each frame while the coach is up (the shelf slides in, cards scroll,
// windows reflow), in the demo root's own coordinates. Sides are tried in the step's order; the first that fits wins.
const GAP = 12;
function place(t, cw, ch, bounds, prefer) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const at = {
    below: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y + t.h + GAP, fits: t.y + t.h + GAP + ch <= bounds.b },
    above: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y - GAP - ch, fits: t.y - GAP - ch >= bounds.y },
    left: { x: t.x - GAP - cw, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x - GAP - cw >= bounds.x },
    right: { x: t.x + t.w + GAP, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x + t.w + GAP + cw <= bounds.r },
  };
  const side = prefer.find(s => at[s].fits) ?? prefer[0];
  const { x, y } = at[side];
  const vertical = side === 'below' || side === 'above';
  const arrow = vertical ? clamp(cx - x, 18, cw - 18) : clamp(cy - y, 16, ch - 16);
  return { x: Math.round(x), y: Math.round(y), side, arrow: Math.round(arrow) };
}

function useCoachLayout({ on, coach, root, desktop, card }) {
  const [layout, setLayout] = useState(null);
  const target = coach?.target ?? null;
  const prefer = coach?.prefer?.join() ?? '';
  useEffect(() => {
    if (!on || !coach) {
      setLayout(null);
      return undefined;
    }
    let frame;
    let last = '';
    // The pointer, so the popover can fade when the visitor reaches for something under it
    const pointer = { x: -1, y: -1 };
    const onMove = event => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const rootEl = root.current;
      const deskEl = desktop.current;
      if (!rootEl || !deskEl) return;
      const rb = rootEl.getBoundingClientRect();
      const db = deskEl.getBoundingClientRect();
      const desk = { x: db.left - rb.left, y: db.top - rb.top, r: db.right - rb.left, b: db.bottom - rb.top };
      const el = target && rootEl.querySelector(target);
      let ring = null;
      let t = null;
      if (el) {
        const b = el.getBoundingClientRect();
        t = { x: b.left - rb.left, y: b.top - rb.top, w: b.width, h: b.height };
        const inDesk = deskEl.contains(el);
        // A target scrolled out of the desktop (a card off the shelf's edge) gets no ring
        const visible = !inDesk || (t.x + t.w > desk.x && t.x < desk.r && t.y + t.h > desk.y && t.y < desk.b);
        if (b.width && visible) {
          const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 6;
          ring = { x: t.x - 4, y: t.y - 4, w: t.w + 8, h: t.h + 8, r: Math.min(radius + 4, 22) };
        }
      }
      const c = card.current;
      let pop = null;
      if (c) {
        const cw = c.offsetWidth;
        const ch = c.offsetHeight;
        if (t && ring) {
          const inDesk = deskEl.contains(el);
          const pad = 10;
          const bounds = inDesk
            ? { x: desk.x + pad, y: desk.y + 30, r: desk.r - pad, b: desk.b - pad }
            : { x: pad, y: pad, r: rb.width - pad, b: rb.height - pad };
          pop = place(t, cw, ch, bounds, coach.prefer ?? ['below']);
        } else {
          pop = { x: Math.round(desk.x + (desk.r - desk.x - cw) / 2), y: Math.round(desk.b - ch - 28) };
        }
      }
      if (pop && c) {
        const px = pointer.x - rb.left;
        const py = pointer.y - rb.top;
        const hide = c.querySelector('button')?.getBoundingClientRect();
        const onHide = hide && pointer.x >= hide.left && pointer.x <= hide.right && pointer.y >= hide.top && pointer.y <= hide.bottom;
        pop.peek = !onHide && px >= pop.x && px <= pop.x + c.offsetWidth && py >= pop.y && py <= pop.y + c.offsetHeight;
      }
      const next = JSON.stringify({ ring, pop });
      if (next !== last) {
        last = next;
        setLayout({ ring, pop });
      }
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', onMove);
    };
    // coach is a fresh object every render; its target and sides are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, target, prefer, coach?.title]);
  return layout;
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

// The desktop's box on screen, and how far it is scaled down (a short landscape phone scales it to fit):
// pointer offsets divide by scale to land in the desktop's own pixels
function deskBox(el) {
  const rect = el.getBoundingClientRect();
  const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
  return { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, scale: scale || 1 };
}

export function ClipperDesktop({ active = true, footer = null }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState());
  const [now, setNow] = useState(() => Date.now());
  const [focusIndex, setFocusIndex] = useState(0);
  const [menu, setMenu] = useState(null); // { id, left, bottom }
  const [adding, setAdding] = useState(false);
  const [newBoard, setNewBoard] = useState('');
  const [drag, setDrag] = useState(null); // { id, x, y, dx, dy, w, target }
  const [seen, setSeen] = useState({ opened: false, stacked: false, secret: false, stackPasted: false, plainPaste: false });
  // The coach card can be put away; the sentence under the laptop then shows instead
  const [coachOff, setCoachOff] = useState(false);
  // Phones: the windows fill the desktop, so the popover docks under the screen (the ring still shows the target)
  const [narrow, setNarrow] = useState(false);
  const coachRef = useRef();
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const [docFocused, setDocFocused] = useState(false);
  // The shelf's trash (Clear History) asks first, as the real app does; pinned clips stay
  const [confirmClear, setConfirmClear] = useState(false);
  const notesRef = useRef();
  const reduced = useReducedMotion();
  const root = useRef();
  const desktopRef = useRef();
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

  // Opening the shelf puts the cursor in its search field; closing it hands focus back to the menu bar icon
  useEffect(() => {
    if (state.panel) {
      setFocusIndex(0);
      const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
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
    dispatch({ type: 'reset' });
  };

  const clock = new Date(now).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/,/g, '');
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
  const coach = coachOff ? null : coachFor(state, seen, { adding });
  const layout = useCoachLayout({ on: active, coach, root, desktop: desktopRef, card: coachRef });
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
  // A context menu or a drag is the visitor busy with the step: the coach steps back until it closes
  const coachBusy = Boolean(menuFor || drag);
  const hideCoach = () => {
    setCoachOff(true);
    requestAnimationFrame(() => root.current?.querySelector('[data-show-tips]')?.focus({ preventScroll: true }));
  };

  return (
    <div className={styles.wrap} ref={root} data-reduced={reduced || undefined}>
      <div className={styles.main}>
        <figure className={styles.figure} data-frame="laptop" data-fill>
          {/* The laptop is the other demos' (casa/pdp-viewer.module.css): bezel, camera and base */}
          <div className={styles.bezel}>
          <div className={styles.screen} data-frame-screen>
            <div className={styles.desktop} ref={desktopRef} data-testid="clipper-desktop" data-dragging={drag ? '' : undefined}>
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
                    aria-label={`Clipper (${PANEL_HOTKEY})`}
                    data-coach="icon"
                    aria-expanded={state.panel}
                    data-attention={(coachOff && state.copied.length > 0 && !seen.opened) || undefined}
                    onClick={() => dispatch({ type: 'panel' })}
                  >
                    <ClipperGlyph />
                  </button>
                  {coachOff && !state.panel && (step === 'open' || (step === 'secret' && state.copied.includes('secret'))) && (
                    <span className={styles.iconTip} aria-hidden="true">
                      {PANEL_HOTKEY} or click
                    </span>
                  )}
                  <span className={styles.clock} aria-hidden="true">
                    {clock}
                  </span>
                </span>
              </div>

              <div className={styles.windows}>
                {/* Lines to copy */}
                <section className={styles.window} aria-label="Copy from here.txt">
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
                <section className={`${styles.window} ${styles.notes}`} aria-label="Paste here.txt">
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
                    aria-label="Paste here.txt. Click a line, then type, or press Command V to paste."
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
                              {state.cursor === i && docFocused && (
                                <kbd className={styles.placeKbd}>{seen.opened ? '⌘V' : PANEL_HOTKEY}</kbd>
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
                <div className={styles.shelf} role="dialog" aria-label="Clipper" data-panel data-testid="clipper-panel">
                  <div className={styles.topbar}>
                    <span className={`${styles.iconButton} ${styles.idle}`} aria-hidden="true" title="Suggestions">
                      <Icon name="sparkles" />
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
                            ? "Drag a card onto this pinboard's tab, or right-click a card and choose Pin."
                            : 'Copy anything and it lands here.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {menuFor === SHELF_MENU && (
                <ShelfMenu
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
                  item={menuItem}
                  boards={state.boards}
                  boardColors={state.boardColors}
                  position={menu}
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
                      Right-click a clip and choose Add to Paste Stack. Each paste sends the next one in order.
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
          </div>
          </div>
          <div className={styles.base} aria-hidden="true" />
          <figcaption className={styles.caption}>
            {/* Phones: the desktop has no room beside its windows, so the coach sits here, right under the screen */}
            {coach && narrow && (
              <div className={styles.coachDock}>
                <Coach coach={coach} total={STEPS.length} onHide={hideCoach} docked />
              </div>
            )}
            <Steps state={state} seen={seen} />
            <span className={styles.hint} aria-live="polite" data-coached={coach ? '' : undefined}>
              <b className={styles.hintStep}>
                {currentStep(state, seen).index === -1 ? 'Done' : `Step ${currentStep(state, seen).index + 1} of ${STEPS.length}`}
              </b>
              {instruction(state, seen)}
            </span>
            <span className={styles.captionActions}>
              <button type="button" className={styles.reset} aria-pressed={state.panel} onClick={() => dispatch({ type: 'panel' })}>
                {state.panel ? 'Close shelf' : 'Open shelf'} <kbd className={styles.captionKbd}>{PANEL_HOTKEY}</kbd>
              </button>
              {coachOff && (
                <button type="button" className={styles.reset} data-show-tips onClick={() => setCoachOff(false)}>
                  Show tips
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

        <McpPanel state={state} dispatch={dispatch} reduced={reduced} />
      </div>

      {/* The ring round the thing to use next, and the popover attached to it */}
      {coach && layout?.ring && (
        <div
          className={styles.coachRing}
          data-testid="clipper-coach-ring"
          data-target={coach.target}
          data-busy={coachBusy || undefined}
          aria-hidden="true"
          style={{
            transform: `translate(${layout.ring.x}px, ${layout.ring.y}px)`,
            width: layout.ring.w,
            height: layout.ring.h,
            borderRadius: layout.ring.r,
          }}
        />
      )}
      {coach && !narrow && (
        <Coach
          coach={coach}
          total={STEPS.length}
          onHide={hideCoach}
          cardRef={coachRef}
          side={layout?.pop?.side}
          arrow={layout?.ring ? layout?.pop?.arrow : undefined}
          peek={layout?.pop?.peek}
          style={{
            transform: layout?.pop ? `translate(${layout.pop.x}px, ${layout.pop.y}px)` : undefined,
            visibility: layout?.pop ? undefined : 'hidden',
            opacity: coachBusy ? 0 : undefined,
          }}
        />
      )}
    </div>
  );
}

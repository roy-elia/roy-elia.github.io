// State and logic for the interactive Clipper recreation. Names, wording and behaviour follow the real app's
// bottom-shelf design (github.com/roy-elia/clipper, branch feat/demo-record): ShelfView.swift, DesignTokens.swift,
// PasteStack.swift, HistoryStore.swift and MCPHandler.swift.

// The keys the demo shows, for the visitor's own keyboard: Clipper's own on a Mac, Ctrl on a PC, which has no ⌘.
// `own` is a Mac running the real Clipper, which takes ⇧⌘V and ⇧⌘C before the page sees them: ⌃⇧ reaches the demo.
const MAC_KEYS = { panel: '⇧⌘V', stack: '⇧⌘C', copy: '⌘C', paste: '⌘V', add: '⌘K', pin: '⌃', enter: '↩', plain: '⌥↩' };
const PC_KEYS = { panel: 'Ctrl+Shift+V', stack: 'Ctrl+Shift+C', copy: 'Ctrl+C', paste: 'Ctrl+V', add: 'Ctrl+K', pin: 'Ctrl+', enter: 'Enter', plain: 'Alt+Enter' };
// `touch` is a phone or tablet with no keyboard in play: the tips then say tap, and name the menu bar icon.
export function clipperKeys(os, { own = false, touch = false } = {}) {
  if (os === 'pc') return { ...PC_KEYS, os, own: false, touch };
  return { ...MAC_KEYS, ...(own ? { panel: '⌃⇧V', stack: '⌃⇧C' } : null), os: 'mac', own, touch };
}
export const MCP_URL = 'http://127.0.0.1:47821/mcp';

// HistoryStore.boardPalette, in the order new pinboards take them
export const BOARD_PALETTE = ['#FF5F57', '#FFB340', '#FFD84D', '#34C759', '#30B0C7', '#3D7BFF', '#AF52DE', '#FF6FAF'];

// The 11 tools MCPHandler.tools lists
export const MCP_TOOLS = [
  'search',
  'read_item',
  'create_item',
  'update_item',
  'delete_item',
  'list_pinboards',
  'create_pinboard',
  'rename_pinboard',
  'delete_pinboard',
  'add_item_to_pinboard',
  'remove_item_from_pinboard',
];

// A card header takes the source app's icon colour (AppInfo.color), or its pinboard's colour
export const APPS = {
  'com.apple.TextEdit': { name: 'TextEdit', color: '#33282A' },
  'com.apple.Preview': { name: 'Preview', color: '#2F4A5C' },
  'com.apple.finder': { name: 'Finder', color: '#1F6FB2' },
};

// What the visitor can copy: the lines of the "Copy from here.txt" window, as in the recording
export const SAMPLES = [
  { key: 'text', label: 'text', kind: 'text', text: 'Ship the sticky cart today', source: 'com.apple.TextEdit' },
  {
    key: 'link',
    label: 'link',
    kind: 'link',
    text: 'https://developer.apple.com/design/human-interface-guidelines',
    source: 'com.apple.TextEdit',
  },
  { key: 'color', label: 'colour', kind: 'color', text: '#5E5CE6', source: 'com.apple.TextEdit' },
  {
    key: 'code',
    label: 'code',
    kind: 'text',
    text: 'func greet(_ name: String) -> String { "Hi, \\(name)" }',
    source: 'com.apple.TextEdit',
  },
  // SecretDetector catches the token shape: the clip is kept, masked and marked Hidden
  { key: 'secret', label: 'API key', kind: 'text', text: 'sk-demo-4f9a1c2e7b3d8a6f0e5c9b2a', secret: true, source: 'com.apple.TextEdit' },
];

// "Paste here.txt": the fields the recording fills, in order
export const DOC_TITLE = 'Release notes';
export const DOC_FIELDS = ['Title', 'Link', 'Colour'];

// A UUID-shaped id, stable per number, so the MCP results read like the real ones
export function makeId(n) {
  let h = (n + 1) * 2654435761;
  let out = '';
  for (let i = 0; i < 32; i++) {
    h = (Math.imul(h ^ (h >>> 15), 2246822519) + i * 374761393) >>> 0;
    out += '0123456789ABCDEF'[h & 15];
  }
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-4${out.slice(13, 16)}-A${out.slice(17, 20)}-${out.slice(20)}`;
}

function titleFor(kind, text) {
  if (kind === 'image') return 'Image';
  if (kind === 'file') return text.split('\n')[0];
  return text.split('\n')[0].slice(0, 80);
}

export function makeItem({ id, kind, text = null, source = null, pinboard = null, secret = false, created, width, height }) {
  return {
    id,
    kind,
    text,
    title: titleFor(kind, text ?? ''),
    source,
    pinboard,
    secret,
    created,
    ...(width ? { width, height } : {}),
  };
}

export function initialState(now = Date.now()) {
  const min = 60_000;
  return {
    seq: 10,
    items: [
      makeItem({ id: makeId(1), kind: 'image', source: 'com.apple.Preview', created: now - 6 * min, width: 120, height: 80 }),
      makeItem({ id: makeId(2), kind: 'file', text: 'Report Q3.pdf\nnotes.txt', source: 'com.apple.finder', created: now - 9 * min }),
    ],
    boards: [],
    boardColors: {},
    stack: [],
    pasted: [],
    // Paste here.txt: one slot per field (Title, Link, Colour), what went past them, and the caret's field
    slots: DOC_FIELDS.map(() => null),
    extra: [],
    cursor: 0,
    // Text typed by hand, per line: 0-2 after each field, DOC_FIELDS.length on the line past them
    typed: {},
    copied: [],
    panel: false,
    stackWindow: false,
    board: null,
    query: '',
    toast: null,
    hud: null,
    mcp: [],
  };
}

// HistoryStore.search: case-insensitive match on title or text, then kind and pinboard filters
export function search(items, { query = '', kind = null, pinboard = null } = {}) {
  const q = query.trim().toLowerCase();
  return items.filter(
    i =>
      (!kind || i.kind === kind) &&
      (!pinboard || i.pinboard === pinboard) &&
      (!q || (i.secret ? 'secret'.includes(q) : i.title.toLowerCase().includes(q) || (i.text ?? '').toLowerCase().includes(q)))
  );
}

export function visibleItems(state) {
  return search(state.items, { query: state.query, pinboard: state.board });
}

// The card header's label: ClipCard.title
export function kindTitle(item) {
  return item.secret ? 'Secret' : item.kind[0].toUpperCase() + item.kind.slice(1);
}

// The centred detail at the foot of a card
export function detailFor(item) {
  if (item.secret) return 'Hidden';
  switch (item.kind) {
    case 'link':
      return new URL(item.text).hostname;
    case 'color': {
      const [r, g, b] = rgb(item.text);
      return `sRGB ${r} · ${g} · ${b}`;
    }
    case 'image':
      return `${item.width} × ${item.height}`;
    case 'file': {
      const count = item.text.split('\n').length;
      return count === 1 ? '1 file' : `${count} files`;
    }
    default:
      return `${item.text.length} characters`;
  }
}

// Relative.string: "now" under 15 s, then the full relative style
export function relative(created, now = Date.now()) {
  const s = Math.max(0, (now - created) / 1000);
  if (s < 15) return 'now';
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'always', style: 'long' });
  if (s < 60) return rtf.format(-Math.floor(s), 'second');
  if (s < 3600) return rtf.format(-Math.floor(s / 60), 'minute');
  return rtf.format(-Math.floor(s / 3600), 'hour');
}

export function rgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]) {
  const lin = v => {
    const d = v / 255;
    return d <= 0.03928 ? d / 12.92 : ((d + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

// Contrast.bestLabelRatio: the better of white and the card's near-black ink (#121212)
function bestLabelRatio(c) {
  const L = luminance(c);
  return Math.max(1.05 / (L + 0.05), (L + 0.05) / 0.0575);
}

// Palette.headerFill: darken in 4% steps (at most 24%) until white or near-black text reaches 4.5:1
export function headerFill(hex) {
  const c = rgb(hex);
  let k = 0;
  const at = t => c.map(v => Math.round(v * (1 - t)));
  while (k < 0.24 - 1e-9 && bestLabelRatio(at(k)) < 4.5) k += 0.04;
  return `#${at(k)
    .map(v => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

// AppInfo.ink: white or near-black, whichever reads better on the header
export function headerInk(hex) {
  const L = luminance(rgb(hex));
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0575 ? '#FFFFFF' : '#121212';
}

export function headerColors(item, boardColors = {}) {
  const base = (item.pinboard && boardColors[item.pinboard]) || APPS[item.source]?.color || '#737373';
  const fill = headerFill(base);
  return { fill, ink: headerInk(fill) };
}

// What lands in "Paste here.txt": the first pastes fill Title, Link and Colour; later ones go on new lines
// What each line of Paste here.txt is for: the sample that belongs there, and the hint shown while it is empty
export const FIELD_WANTS = [
  { label: 'Title', key: 'text', hint: 'paste the first line here' },
  { label: 'Link', key: 'link', hint: 'paste the link here' },
  { label: 'Colour', key: 'color', hint: 'paste the colour here' },
];

// The document: one slot per field, then anything pasted past the last field
export function docLines(state) {
  const fields = DOC_FIELDS.map((label, i) => ({ label, item: state.slots[i] ?? null }));
  return { fields, extra: state.extra };
}

// The field the caret moves to next: the first empty one, or past the fields (DOC_FIELDS.length)
function nextEmpty(slots, from = 0) {
  for (let i = from; i < DOC_FIELDS.length; i++) if (!slots[i]) return i;
  for (let i = 0; i < from; i++) if (!slots[i]) return i;
  return DOC_FIELDS.length;
}

// Puts a clip where the caret is (a filled field is replaced), then moves the caret to the next empty field
function pasteInto(state, item) {
  const entry = pasteEntry(state, item);
  const pasted = [...state.pasted, entry];
  if (state.cursor < DOC_FIELDS.length) {
    const slots = state.slots.map((s, i) => (i === state.cursor ? entry : s));
    return { pasted, slots, cursor: nextEmpty(slots, state.cursor + 1) };
  }
  return { pasted, extra: [...state.extra, entry] };
}

// The guided tour under the laptop. Each step is done when its check passes; the first open one is current.
export const STEPS = [
  { key: 'copy', label: 'Copy' },
  { key: 'open', label: 'Open the shelf' },
  { key: 'paste', label: 'Paste' },
  { key: 'more', label: 'Link & colour' },
  { key: 'secret', label: 'A secret' },
  { key: 'board', label: 'Pinboard' },
  { key: 'stack', label: 'Paste Stack' },
  { key: 'claude', label: 'Ask Claude' },
];

const slotHas = (state, i) => state.slots[i]?.sampleKey === FIELD_WANTS[i].key;

export function stepsDone(state, seen = {}) {
  return {
    copy: state.copied.includes('text'),
    open: Boolean(seen.opened),
    paste: slotHas(state, 0),
    more: slotHas(state, 1) && slotHas(state, 2),
    secret: Boolean(seen.secret),
    board: state.items.some(i => i.pinboard),
    stack: Boolean(seen.stackPasted),
    claude: state.mcp.length > 0,
  };
}

export function currentStep(state, seen = {}) {
  const done = stepsDone(state, seen);
  const index = STEPS.findIndex(step => !done[step.key]);
  return { index, done, key: index === -1 ? null : STEPS[index].key };
}

// Which line of Copy from here.txt the current step asks for (it gets a pulsing Copy button)
export function sampleToCopy(state, seen = {}) {
  const { key } = currentStep(state, seen);
  if (key === 'copy') return 'text';
  // A clip not on the shelf (never copied, or removed by Clear History) is the one to copy
  const gone = k => !state.copied.includes(k) || !state.items.some(i => i.sampleKey === k);
  if (key === 'paste' && !slotHas(state, 0) && gone('text')) return 'text';
  if (key === 'more') {
    if (!slotHas(state, 1) && gone('link')) return 'link';
    if (!slotHas(state, 2) && gone('color')) return 'color';
  }
  if (key === 'secret' && !state.copied.includes('secret')) return 'secret';
  return null;
}

// HistoryStore.addBoard: an empty name makes "Untitled" (or "Untitled 2", …)
export function boardName(name, boards) {
  const base = name.trim() || 'Untitled';
  if (!boards.includes(base) || name.trim()) return base;
  let n = 2;
  while (boards.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function nextBoardColor(boards) {
  return BOARD_PALETTE[boards.length % BOARD_PALETTE.length];
}

// MCPHandler.call's summary(): the same keys, sorted as JSONSerialization's .sortedKeys
function summary(item) {
  const d = {
    created_at: new Date(item.created).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    id: item.id,
    kind: item.kind,
  };
  if (item.pinboard) d.pinboard = item.pinboard;
  if (item.source) d.source_app = item.source;
  d.title = item.secret ? '[secret withheld]' : item.title;
  return d;
}

// Runs one MCP tools/call against the demo's history. Returns { state, result }.
export function callTool(state, name, args, now = Date.now()) {
  switch (name) {
    case 'search': {
      const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
      // Secrets never leave the app through MCP, not even as search hits
      const hits = search(state.items, args).filter(i => !i.secret);
      return { state, result: { count: hits.length, items: hits.slice(0, limit).map(summary) } };
    }
    case 'list_pinboards':
      return {
        state,
        result: {
          pinboards: state.boards.map(b => ({ count: state.items.filter(i => i.pinboard === b).length, name: b })),
        },
      };
    case 'create_item': {
      const seq = state.seq + 1;
      const item = makeItem({ id: makeId(seq), kind: 'text', text: args.text, pinboard: args.pinboard ?? null, created: now });
      return { state: { ...state, seq, items: [item, ...state.items] }, result: summary(item) };
    }
    default:
      return { state, result: { error: `Unknown tool: ${name}` }, isError: true };
  }
}

// The prompts the visitor can send "Claude"
// `label` is the suggestion chip under the chat; `ask` is what it types into the box
export const MCP_PROMPTS = [
  { key: 'latest', label: 'What did I copy last?', ask: 'What did I copy last?', tool: 'search', args: { limit: 1 } },
  { key: 'find', label: 'Find the Apple link', ask: 'Find the Apple design link I copied', tool: 'search', args: { query: 'apple', limit: 5 } },
  { key: 'secret', label: 'What’s my API key?', ask: 'What’s my API key?', tool: 'search', args: { query: 'API key', limit: 5 } },
  { key: 'boards', label: 'My pinboards', ask: 'Which pinboards do I have?', tool: 'list_pinboards', args: {} },
  {
    key: 'save',
    label: 'Save a clip',
    ask: 'Save “Try Paste Stack for release notes” as a clip',
    tool: 'create_item',
    args: { text: 'Try Paste Stack for release notes' },
  },
];

const ago = (iso, now) => relative(Date.parse(iso), now);

// What a visitor types: matched to the prompt it means, by its words. "Save … as a clip" keeps their own text.
// Anything else gets no tool call and a plain reply (Claude's side is scripted)
export function promptFor(text) {
  const ask = text.trim();
  const t = ask.toLowerCase();
  if (!t) return null;
  const like = key => ({ ...MCP_PROMPTS.find(p => p.key === key), ask });
  if (/^(save|remember|keep)\b/.test(t)) {
    const quoted = ask.match(/[“"']([^”"']+)[”"']/)?.[1];
    const body = quoted ?? ask.replace(/^(save|remember|keep)\s+/i, '').replace(/\s+as an? (clip|note)\.?$/i, '');
    return body.trim() ? { ...like('save'), args: { text: body.trim() } } : like('save');
  }
  if (/api|key|secret|password|token/.test(t)) return like('secret');
  if (/pinboard|board/.test(t)) return like('boards');
  if (/apple|link|url|design/.test(t)) return like('find');
  if (/last|latest|recent|copied|copy/.test(t)) return like('latest');
  return { key: 'other', ask, tool: null, args: null };
}

// What is on the shelf from the sample lines ("the text and the colour"), for answers that mention it
function copiedNames(state) {
  const names = SAMPLES.filter(s => state.items.some(i => i.sampleKey === s.key)).map(s => s.label);
  if (!names.length) return '';
  return names.length === 1 ? `the ${names[0]}` : `the ${names.slice(0, -1).join(', ')} and the ${names.at(-1)}`;
}

// Claude's reply in plain words, written from the tool's result (what a real model would say with it)
export function answerFor(entry, before, now = Date.now()) {
  const { prompt, result } = entry;
  if (entry.isError) return 'That tool call failed.';
  if (prompt.key === 'latest') {
    const hit = result.items[0];
    if (!hit) return 'Your history is empty: copy a line in Copy from here.txt first.';
    const hidden = before.items[0]?.secret ? ' Your newest clip is a secret, so Clipper left it out.' : '';
    return `Your latest clip is ${hit.kind === 'image' ? 'an image' : `a ${hit.kind}`}: “${hit.title}”, copied ${ago(hit.created_at, now)}.${hidden}`;
  }
  if (prompt.key === 'find') {
    const hit = result.items.find(i => i.kind === 'link');
    if (hit) return `Here it is: ${hit.title} (copied ${ago(hit.created_at, now)}).`;
    // Say what is true of this visit: nothing copied yet, other lines copied, or the link copied and then cleared
    if (before.copied.includes('link')) return 'The Apple link is gone from your history (Clear History removed it). Copy it again in Copy from here.txt, then ask again.';
    const names = copiedNames(before);
    if (names) return `So far you’ve copied ${names}, but not the link. Copy the Apple link in Copy from here.txt, then ask again.`;
    return 'You haven’t copied anything yet. Copy the Apple link in Copy from here.txt, then ask again.';
  }
  if (prompt.key === 'secret') {
    const copied = before.items.some(i => i.secret);
    return copied
      ? 'I can’t see it. Clipper keeps your API key as a secret: masked on the shelf, and never sent through MCP.'
      : 'Nothing came back. Copy the API key in Copy from here.txt and ask again: Clipper will still keep it from me.';
  }
  if (prompt.key === 'boards') {
    const boards = result.pinboards;
    if (!boards.length) return 'You have no pinboards yet. Open the shelf and click + to make one.';
    return `You have ${boards.length === 1 ? 'one' : boards.length}: ${boards.map(b => `${b.name} (${b.count} ${b.count === 1 ? 'clip' : 'clips'})`).join(', ')}.`;
  }
  if (prompt.key === 'save') return `Saved. “${result.title}” is now the newest card on your shelf.`;
  return '';
}

function moveToTop(items, item) {
  return [item, ...items.filter(i => i.id !== item.id)];
}

function pasteEntry(state, item) {
  return { ...item, pasteId: `${item.id}-${state.pasted.length}` };
}

export function reducer(state, action) {
  const now = action.now ?? Date.now();
  switch (action.type) {
    case 'copy': {
      const sample = SAMPLES.find(s => s.key === action.key);
      const existing = state.items.find(i => i.sampleKey === sample.key);
      // Copying the same thing again moves its clip to the top
      if (existing) {
        return { ...state, items: moveToTop(state.items, { ...existing, created: now }), toast: { text: 'Copied', at: now } };
      }
      const seq = state.seq + 1;
      const item = { ...makeItem({ id: makeId(seq), ...sample, created: now }), sampleKey: sample.key };
      return {
        ...state,
        seq,
        items: [item, ...state.items],
        copied: [...state.copied, sample.key],
        toast: { text: sample.secret ? 'Copied, kept as a secret' : 'Copied', at: now },
      };
    }
    case 'panel': {
      const open = action.open ?? !state.panel;
      return { ...state, panel: open, stackWindow: false, query: open ? '' : state.query };
    }
    case 'board':
      return { ...state, board: action.board };
    case 'query':
      return { ...state, query: action.query };
    case 'paste': {
      const item = state.items.find(i => i.id === action.id);
      if (!item) return state;
      const target = action.field ?? state.cursor;
      return { ...state, panel: false, ...pasteInto({ ...state, cursor: target }, item), toast: null };
    }
    // ⌘V in Paste here.txt: the newest clip, as a normal paste would
    case 'paste-latest': {
      const item = state.items[0];
      if (!item) return state;
      return { ...state, panel: false, ...pasteInto(state, item), toast: null };
    }
    // Typing in Paste here.txt: a character goes on the caret's line, Backspace takes the last one off
    case 'type': {
      const line = state.cursor;
      const current = state.typed?.[line] ?? '';
      const text = action.back ? current.slice(0, -1) : (current + action.text).slice(0, 80);
      return { ...state, typed: { ...state.typed, [line]: text } };
    }
    // Clicking a line of Paste here.txt puts the caret on it
    case 'cursor':
      return { ...state, cursor: Math.max(0, Math.min(action.index, DOC_FIELDS.length)) };
    case 'add-board': {
      const name = boardName(action.name ?? '', state.boards);
      if (state.boards.includes(name)) return state;
      return {
        ...state,
        boards: [...state.boards, name],
        boardColors: { ...state.boardColors, [name]: nextBoardColor(state.boards) },
      };
    }
    case 'pin': {
      if (action.board && !state.boards.includes(action.board)) return state;
      const items = state.items.map(i => (i.id === action.id ? { ...i, pinboard: action.board } : i));
      return { ...state, items, toast: { text: action.board ? `Pinned to ${action.board}` : 'Unpinned', at: now } };
    }
    case 'recopy': {
      const item = state.items.find(i => i.id === action.id);
      if (!item) return state;
      return { ...state, items: moveToTop(state.items, { ...item, created: now }), toast: { text: 'Copied', at: now } };
    }
    case 'delete':
      return {
        ...state,
        items: state.items.filter(i => i.id !== action.id),
        stack: state.stack.filter(id => id !== action.id),
        toast: { text: 'Deleted', at: now },
      };
    // The shelf's Clear History: clips on a pinboard stay, the rest go
    case 'clear-history': {
      const items = state.items.filter(i => i.pinboard);
      const kept = new Set(items.map(i => i.id));
      const removed = state.items.length - items.length;
      return {
        ...state,
        items,
        stack: state.stack.filter(id => kept.has(id)),
        toast: { text: removed ? `Cleared ${removed} ${removed === 1 ? 'clip' : 'clips'}` : 'Nothing to clear', at: now },
      };
    }
    case 'stack-add': {
      const item = state.items.find(i => i.id === action.id);
      if (!item) return state;
      return { ...state, stack: [...state.stack, item.id], toast: { text: 'Added to Paste Stack', at: now } };
    }
    case 'stack-remove':
      return { ...state, stack: state.stack.filter((_, i) => i !== action.index) };
    case 'stack-clear':
      return { ...state, stack: [] };
    case 'stack-window':
      return { ...state, stackWindow: action.open ?? !state.stackWindow, panel: false };
    case 'stack-next': {
      // An empty stack opens the Paste Stack window so it can be filled; otherwise paste the next item
      if (!state.stack.length) return { ...state, stackWindow: true, panel: false };
      const [first, ...rest] = state.stack;
      const item = state.items.find(i => i.id === first);
      if (!item) return { ...state, stack: rest };
      return {
        ...state,
        panel: false,
        stack: rest,
        ...pasteInto(state, item),
        hud: { text: item.secret ? 'Secret' : item.title, left: rest.length, at: now },
      };
    }
    case 'mcp': {
      const prompt = action.prompt ?? MCP_PROMPTS.find(p => p.key === action.key);
      if (!prompt.tool) {
        const entry = {
          id: `other-${state.asked ?? 0}`,
          prompt,
          result: null,
          isError: false,
          answer: 'This Claude is scripted: it can look through your clips, find a link, list your pinboards or save a clip. Pick one of the suggestions above the box.',
        };
        return { ...state, asked: (state.asked ?? 0) + 1, mcp: [...state.mcp, entry].slice(-3) };
      }
      const { state: next, result, isError } = callTool(state, prompt.tool, prompt.args, now);
      const entry = { id: `${prompt.key}-${state.asked ?? 0}`, prompt, result, isError: Boolean(isError) };
      entry.answer = answerFor(entry, state, now);
      return { ...next, asked: (state.asked ?? 0) + 1, mcp: [...state.mcp, entry].slice(-3) };
    }
    case 'toast-clear':
      return state.toast?.at === action.at ? { ...state, toast: null } : state;
    case 'hud-clear':
      return state.hud?.at === action.at ? { ...state, hud: null } : state;
    case 'reset':
      return initialState(now);
    default:
      return state;
  }
}

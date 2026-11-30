// State and logic for the interactive Clipper recreation. Names, wording and MCP behaviour follow
// the real app (github.com/roy-elia/clipper): ShelfView.swift, PasteStack.swift, MCPHandler.swift.

export const PANEL_HOTKEY = '⇧⌘V';
export const STACK_HOTKEY = '⇧⌘C';
export const MCP_URL = 'http://127.0.0.1:47821/mcp';

// HistoryStore.boardPalette, in the order new pinboards take them
export const BOARD_COLORS = { Work: '#FF5F57', Ideas: '#FFB340' };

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

export const APPS = {
  'com.apple.Notes': { name: 'Notes', color: '#FFD84D' },
  'com.apple.Safari': { name: 'Safari', color: '#3D7BFF' },
  'com.apple.Preview': { name: 'Preview', color: '#8E8E93' },
  'com.apple.DigitalColorMeter': { name: 'Digital Color Meter', color: '#AF52DE' },
  'com.apple.Terminal': { name: 'Terminal', color: '#2C2C2E' },
  'com.apple.dt.Xcode': { name: 'Xcode', color: '#30B0C7' },
  'com.apple.finder': { name: 'Finder', color: '#3D9BFF' },
};

// What the visitor can copy, from the "Copy from here" window
export const SAMPLES = [
  {
    key: 'text',
    label: 'Text',
    kind: 'text',
    text: 'Ship the sticky cart today',
    source: 'com.apple.Notes',
  },
  {
    key: 'link',
    label: 'Link',
    kind: 'link',
    text: 'https://developer.apple.com/documentation/swiftui',
    source: 'com.apple.Safari',
  },
  { key: 'color', label: 'Colour', kind: 'color', text: '#3478F6', source: 'com.apple.DigitalColorMeter' },
  { key: 'image', label: 'Image', kind: 'image', width: 120, height: 80, source: 'com.apple.Preview' },
];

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
      makeItem({ id: makeId(1), kind: 'text', text: 'sk-proj-demo', secret: true, source: 'com.apple.Terminal', created: now - 4 * min }),
      makeItem({ id: makeId(2), kind: 'text', text: 'func hello() { print("hi") }', source: 'com.apple.dt.Xcode', pinboard: 'Work', created: now - 6 * min }),
      makeItem({ id: makeId(3), kind: 'file', text: 'Report Q3.pdf\nnotes.txt', source: 'com.apple.finder', created: now - 9 * min }),
      makeItem({ id: makeId(4), kind: 'text', text: 'The quick brown fox jumps over the lazy dog', source: 'com.apple.Notes', pinboard: 'Ideas', created: now - 12 * min }),
    ],
    boards: ['Work', 'Ideas'],
    stack: [],
    notes: [],
    copied: [],
    panel: false,
    stackWindow: false,
    board: null,
    query: '',
    toast: null,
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
      (!q || i.title.toLowerCase().includes(q) || (i.text ?? '').toLowerCase().includes(q))
  );
}

export function visibleItems(state) {
  return search(state.items, { query: state.query, pinboard: state.board });
}

// The muted detail on the right of a card's footer
export function detailFor(item) {
  if (item.secret) return 'Hidden';
  switch (item.kind) {
    case 'link':
      return new URL(item.text).hostname;
    case 'color': {
      const n = parseInt(item.text.slice(1), 16);
      return `sRGB ${(n >> 16) & 255} · ${(n >> 8) & 255} · ${n & 255}`;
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
export const MCP_PROMPTS = [
  { key: 'find', ask: 'Find the SwiftUI link I copied', tool: 'search', args: { query: 'swiftui', limit: 5 } },
  { key: 'latest', ask: 'What did I copy last?', tool: 'search', args: { limit: 1 } },
  { key: 'boards', ask: 'Which pinboards do I have?', tool: 'list_pinboards', args: {} },
  {
    key: 'save',
    ask: 'Save "Try Paste Stack for release notes" to Ideas',
    tool: 'create_item',
    args: { text: 'Try Paste Stack for release notes', pinboard: 'Ideas' },
  },
];

function moveToTop(items, item) {
  return [item, ...items.filter(i => i.id !== item.id)];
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
      const item = {
        ...makeItem({ id: makeId(seq), ...sample, created: now }),
        sampleKey: sample.key,
      };
      return {
        ...state,
        seq,
        items: [item, ...state.items],
        copied: [...state.copied, sample.key],
        toast: { text: 'Copied', at: now },
      };
    }
    case 'panel':
      return {
        ...state,
        panel: action.open ?? !state.panel,
        stackWindow: false,
        query: action.open === false ? state.query : '',
      };
    case 'board':
      return { ...state, board: action.board };
    case 'query':
      return { ...state, query: action.query };
    case 'paste': {
      const item = state.items.find(i => i.id === action.id);
      if (!item) return state;
      return {
        ...state,
        panel: false,
        notes: [...state.notes, { ...item, pasteId: `${item.id}-${state.notes.length}` }],
        toast: null,
      };
    }
    case 'pin': {
      const items = state.items.map(i => (i.id === action.id ? { ...i, pinboard: action.board } : i));
      return { ...state, items, toast: { text: action.board ? `Pinned to ${action.board}` : 'Unpinned', at: now } };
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
      const notes = item ? [...state.notes, { ...item, pasteId: `${item.id}-${state.notes.length}` }] : state.notes;
      return { ...state, stack: rest, notes };
    }
    case 'mcp': {
      const prompt = MCP_PROMPTS.find(p => p.key === action.key);
      const { state: next, result, isError } = callTool(state, prompt.tool, prompt.args, now);
      const entry = { id: `${prompt.key}-${state.mcp.length}`, prompt, result, isError: Boolean(isError) };
      return { ...next, mcp: [...state.mcp, entry].slice(-3) };
    }
    case 'toast-clear':
      return state.toast?.at === action.at ? { ...state, toast: null } : state;
    case 'reset':
      return initialState(now);
    default:
      return state;
  }
}

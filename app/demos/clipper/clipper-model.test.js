import { describe, expect, it } from 'vitest';
import {
  BOARD_PALETTE,
  MCP_PROMPTS,
  boardName,
  clipperKeys,
  currentStep,
  detailFor,
  docLines,
  headerColors,
  headerFill,
  headerInk,
  initialState,
  reducer,
  relative,
  sampleToCopy,
  visibleItems,
  promptFor,
} from './clipper-model';

const at = 1_700_000_000_000;
const run = (state, ...actions) => actions.reduce((s, a) => reducer(s, { now: at, ...a }), state);

describe('clipper model', () => {
  it('copies samples newest first, and a repeat copy moves the clip to the top', () => {
    let s = run(initialState(at), { type: 'copy', key: 'text' }, { type: 'copy', key: 'link' });
    expect(s.items[0].kind).toBe('link');
    s = run(s, { type: 'copy', key: 'text' });
    expect(s.items[0].title).toBe('Ship the sticky cart today');
    expect(s.items.filter(i => i.sampleKey === 'text')).toHaveLength(1);
  });

  it('keeps the API key as a masked secret that search cannot read', () => {
    const s = run(initialState(at), { type: 'copy', key: 'secret' }, { type: 'query', query: '4f9a' });
    expect(s.items[0].secret).toBe(true);
    expect(detailFor(s.items[0])).toBe('Hidden');
    expect(visibleItems(s)).toHaveLength(0);
  });

  it('describes each kind the way the shelf cards do', () => {
    const s = run(initialState(at), { type: 'copy', key: 'color' }, { type: 'copy', key: 'link' });
    expect(detailFor(s.items[1])).toBe('sRGB 94 · 92 · 230');
    expect(detailFor(s.items[0])).toBe('developer.apple.com');
    expect(relative(at - 5_000, at)).toBe('now');
    expect(relative(at - 24_000, at)).toBe('24 seconds ago');
  });

  it('creates pinboards in palette order and pins a clip to one', () => {
    let s = run(initialState(at), { type: 'copy', key: 'color' }, { type: 'add-board', name: 'Launch' }, { type: 'add-board', name: '' });
    expect(s.boards).toEqual(['Launch', 'Untitled']);
    expect(s.boardColors).toEqual({ Launch: BOARD_PALETTE[0], Untitled: BOARD_PALETTE[1] });
    s = run(s, { type: 'pin', id: s.items[0].id, board: 'Launch' }, { type: 'board', board: 'Launch' });
    expect(visibleItems(s).map(i => i.kind)).toEqual(['color']);
    expect(headerColors(s.items[0], s.boardColors).fill).toBe('#FF5F57');
    expect(boardName('', ['Untitled'])).toBe('Untitled 2');
  });

  it('pastes the stack in order into Title, Link and Colour', () => {
    let s = run(initialState(at), { type: 'copy', key: 'text' }, { type: 'copy', key: 'link' }, { type: 'copy', key: 'color' });
    const [color, link, text] = s.items;
    s = run(s, { type: 'paste', id: text.id }, { type: 'stack-add', id: link.id }, { type: 'stack-add', id: color.id });
    s = run(s, { type: 'stack-next' });
    expect(s.hud).toMatchObject({ left: 1 });
    s = run(s, { type: 'stack-next' });
    const { fields } = docLines(s);
    expect(fields.map(f => f.item?.text)).toEqual([text.text, link.text, color.text]);
    expect(s.stack).toEqual([]);
  });

  it('pastes where the caret is, and ⌘V pastes the newest clip', () => {
    let s = run(initialState(at), { type: 'copy', key: 'link' }, { type: 'cursor', index: 1 }, { type: 'paste-latest' });
    expect(docLines(s).fields.map(f => f.item?.sampleKey ?? null)).toEqual([null, 'link', null]);
    // The caret moves on to the next empty field, wrapping round to Title
    expect(s.cursor).toBe(2);
    s = run(s, { type: 'copy', key: 'text' });
    s = run(s, { type: 'paste', id: s.items[0].id, field: 0 });
    expect(docLines(s).fields[0].item.sampleKey).toBe('text');
    expect(s.cursor).toBe(2);
  });

  it('walks the guided steps in order', () => {
    let s = initialState(at);
    expect(currentStep(s).key).toBe('copy');
    expect(sampleToCopy(s)).toBe('text');
    s = run(s, { type: 'copy', key: 'text' });
    expect(currentStep(s).key).toBe('open');
    s = run(s, { type: 'paste', id: s.items[0].id });
    expect(currentStep(s, { opened: true }).key).toBe('more');
    expect(sampleToCopy(s, { opened: true })).toBe('link');
  });

  it('answers in plain words and never reveals the secret', () => {
    let s = run(initialState(at), { type: 'copy', key: 'secret' }, { type: 'mcp', key: 'secret' });
    expect(s.mcp[0].result.count).toBe(0);
    expect(s.mcp[0].answer).toMatch(/can’t see it/);
    s = run(s, { type: 'mcp', key: 'latest' });
    expect(s.mcp[1].answer).toMatch(/secret, so Clipper left it out/);
    expect(JSON.stringify(s.mcp)).not.toContain('sk-demo');
  });

  it('keeps header text at 4.5:1', () => {
    for (const hex of [...BOARD_PALETTE, '#33282A', '#1F6FB2']) {
      const fill = headerFill(hex);
      expect(['#FFFFFF', '#121212']).toContain(headerInk(fill));
    }
    expect(headerInk(headerFill('#FF5F57'))).toBe('#121212');
  });
});

describe('shelf controls and typing', () => {
  it('Clear History keeps pinned clips and drops the rest from the stack too', () => {
    let s = initialState(0);
    s = reducer(s, { type: 'add-board', name: 'Launch' });
    const [first, second] = s.items;
    s = reducer(s, { type: 'pin', id: first.id, board: 'Launch' });
    s = reducer(s, { type: 'stack-add', id: first.id });
    s = reducer(s, { type: 'stack-add', id: second.id });
    s = reducer(s, { type: 'clear-history' });
    expect(s.items.map(i => i.id)).toEqual([first.id]);
    expect(s.stack).toEqual([first.id]);
    expect(s.toast.text).toBe('Cleared 1 clip');
  });

  it('types on the caret line and backspaces', () => {
    let s = initialState(0);
    s = reducer(s, { type: 'cursor', index: 1 });
    s = reducer(s, { type: 'type', text: 'h' });
    s = reducer(s, { type: 'type', text: 'i' });
    s = reducer(s, { type: 'type', back: true });
    expect(s.typed).toEqual({ 1: 'h' });
  });

  it('answers a typed question with the prompt it means, and anything else without a tool call', () => {
    expect(promptFor('whats my api key').key).toBe('secret');
    expect(promptFor('show my pinboards').tool).toBe('list_pinboards');
    expect(promptFor('save “ship friday” as a clip').args).toEqual({ text: 'ship friday' });
    expect(promptFor('   ')).toBeNull();
    const other = promptFor('hello there');
    expect(other.tool).toBeNull();
    const s = run(initialState(at), { type: 'mcp', prompt: other }, { type: 'mcp', prompt: other });
    expect(s.mcp[1].answer).toMatch(/scripted.*suggestions/);
    expect(new Set(s.mcp.map(e => e.id)).size).toBe(2);
  });
});

describe('Claude answers from this visit', () => {
  const find = MCP_PROMPTS.find(p => p.key === 'find');
  const ask = (...actions) => run(initialState(at), ...actions, { type: 'mcp', prompt: find }).mcp.at(-1).answer;
  it('finds the link once copied', () => {
    expect(ask({ type: 'copy', key: 'link' })).toMatch(/Here it is: https:\/\/developer\.apple\.com/);
  });
  it('says what was copied when the link was not', () => {
    expect(ask({ type: 'copy', key: 'text' }, { type: 'copy', key: 'color' })).toMatch(/copied the text and the colour, but not the link/);
    expect(ask()).toMatch(/haven’t copied anything yet/);
  });
  it('says the link was cleared when it was copied and then removed', () => {
    expect(ask({ type: 'copy', key: 'link' }, { type: 'clear-history' })).toMatch(/gone from your history/);
  });
});

describe('clipperKeys', () => {
  it('flags touch visitors', () => {
    expect(clipperKeys('mac', { touch: true }).touch).toBe(true);
    expect(clipperKeys('pc').touch).toBe(false);
  });
  it('shows a Mac Clipper’s own keys, and ⌃⇧ once the installed app is seen taking them', () => {
    expect(clipperKeys('mac')).toMatchObject({ panel: '⇧⌘V', stack: '⇧⌘C', copy: '⌘C', paste: '⌘V' });
    expect(clipperKeys('mac', { own: true })).toMatchObject({ panel: '⌃⇧V', stack: '⌃⇧C' });
  });
  it('shows a PC its own keys', () => {
    const keys = clipperKeys('pc', { own: true });
    expect(keys).toMatchObject({ panel: 'Ctrl+Shift+V', stack: 'Ctrl+Shift+C', copy: 'Ctrl+C', paste: 'Ctrl+V', own: false });
    expect(Object.values(keys).join(' ')).not.toMatch(/[⌘⌃⌥⇧]/);
  });
});

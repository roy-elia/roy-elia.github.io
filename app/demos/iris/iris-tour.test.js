import { describe, expect, it } from 'vitest';
import { TOUR, TOUR_START, irisCoach, tourReduce, tourStep } from './iris-demo';
import { KEYMAPS, detectOs, kindForKey } from './keymap';

const play = (...events) => events.reduce(tourReduce, TOUR_START);
const desk = tour => irisCoach(tour, { touch: false });
const wheel = (kind, extra = {}) => ({ type: 'wheel', open: true, mode: 'drag', count: 1, kind, ...extra });
const allThree = [wheel('convert'), { type: 'switch', kind: 'tools' }, { type: 'switch', kind: 'actions' }];

describe('Iris tour', () => {
  it('starts on the drag step, ringing aurora.png, with the tip docked in Finder', () => {
    expect(tourStep(TOUR_START).key).toBe('drag');
    expect(desk(TOUR_START).target).toBe('[data-file="aurora"] [data-coach-icon]');
    expect(desk(TOUR_START).dock).toBe('[data-coach="files"]');
    expect(desk(TOUR_START).title).toContain('⇧');
  });

  it('asks for the wheels not seen yet, with no ring round the wheel', () => {
    let tour = play(wheel('convert'));
    expect(tourStep(tour).key).toBe('wheels');
    expect(desk(tour).title).toBe('Now press ⌘, then ⌃');
    expect(desk(tour).ring).toBe(false);
    tour = tourReduce(tour, { type: 'switch', kind: 'tools' });
    expect(desk(tour).title).toBe('Now press ⌃');
  });

  it('then turns the Convert page with ⇧ again, and any format on either page will do', () => {
    let tour = play(...allThree);
    expect(tourStep(tour).key).toBe('page');
    expect(desk(tour).title).toBe('Press ⇧ for Convert');
    tour = tourReduce(tour, { type: 'switch', kind: 'convert' });
    expect(desk(tour).title).toBe('Press ⇧ again');
    expect(desk(tour).body).toContain('shows more');
    tour = tourReduce(tour, { type: 'page' });
    tour = tourReduce(tour, wheel('convert', { page: 1 }));
    expect(tourStep(tour).key).toBe('convert');
    expect(desk(tour).title).toBe('Let go over any format');
    expect(desk(tour).glow).toBeUndefined();
  });

  it('sends the visitor back to ⇧ Convert, then lets them pick any format', () => {
    let tour = play(...allThree, { type: 'page' });
    expect(desk(tour).title).toBe('Press ⇧ for Convert');
    expect(desk(tour).glow).toBeUndefined();
    tour = tourReduce(tour, { type: 'switch', kind: 'convert' });
    expect(desk(tour).glow).toBeUndefined();
    expect(desk(tour).title).toBe('Let go over any format');
  });

  it('needs a run on each wheel: Convert, then Tools, then Zip on several files', () => {
    let tour = play(...allThree, { type: 'page' });
    // A Tools run first does not count for Convert
    tour = tourReduce(tour, { type: 'run', kind: 'tools', count: 1 });
    expect(tourStep(tour).key).toBe('convert');
    tour = tourReduce(tour, { type: 'run', kind: 'convert', count: 1 });
    tour = tourReduce(tour, { type: 'wheel', open: false });
    // That earlier Tools run already counts for the Tools step
    expect(tourStep(tour).key).toBe('look');
    tour = tourReduce(tour, { type: 'look' });
    expect(tourStep(tour).key).toBe('actions');
    tour = tourReduce(tour, { type: 'run', kind: 'actions', count: 1 });
    expect(tourStep(tour).key).toBe('actions');
    tour = tourReduce(tour, { type: 'select', count: 3 });
    // Every file is selected: no ring round just one of them
    expect(desk(tour).ring).toBe(false);
    expect(desk(tour).title).toBe('Drag them, hold ⌃');
    tour = tourReduce(tour, wheel('convert', { count: 3 }));
    expect(desk(tour).title).toBe('Press ⌃ for Actions');
    tour = tourReduce(tour, { type: 'switch', kind: 'actions' });
    expect(desk(tour).glow).toBe('Zip');
    tour = tourReduce(tour, { type: 'run', kind: 'actions', count: 3 });
    expect(tourStep(tour).index).toBe(-1);
    // The end points at the real app
    expect(desk(tour).target).toBe('[data-coach="watch"]');
    expect(desk(tour).title).toBe('That’s the Iris tour');
  });

  it('the Tools step glows Compress once the Tools wheel is up', () => {
    let tour = play(...allThree, { type: 'page' }, { type: 'run', kind: 'convert', count: 1 }, { type: 'wheel', open: false });
    expect(tourStep(tour).key).toBe('tools');
    tour = tourReduce(tour, wheel('tools'));
    expect(desk(tour).glow).toBe('Compress');
  });

  it('keeps track of a drag, so the ring can step off the empty slot', () => {
    const tour = play({ type: 'dragging', on: true });
    expect(tour.dragging).toBe(true);
    expect(tourReduce(tour, { type: 'dragging', on: false }).dragging).toBe(false);
  });

  it('on touch, wheels are picked with the buttons above the screen', () => {
    const tour = play(wheel('convert'));
    expect(irisCoach(tour, { touch: true }).target).toBe('[data-coach-kind="tools"]');
    expect(irisCoach(play(...allThree), { touch: true }).title).toBe('Tap Convert');
    expect(irisCoach(TOUR_START, { touch: true }).title).not.toContain('⇧');
  });

  it('on a PC, says Shift, Ctrl and Alt, and those keys open the wheels', () => {
    const pc = tour => irisCoach(tour, { touch: false, keymap: KEYMAPS.pc });
    expect(pc(TOUR_START).title).toBe('Drag aurora.png, hold Shift');
    expect(pc(play(wheel('convert'))).title).toBe('Now press Ctrl, then Alt');
    expect(pc(play(...allThree, { type: 'page' }, { type: 'run', kind: 'convert', count: 1 }, { type: 'wheel', open: false })).title).toBe(
      'Drag aurora.png, hold Ctrl'
    );
    expect(kindForKey(KEYMAPS.pc, 'Control')).toBe('tools');
    expect(kindForKey(KEYMAPS.pc, 'Alt')).toBe('actions');
    expect(kindForKey(KEYMAPS.pc, 'Meta')).toBeUndefined();
    expect(kindForKey(KEYMAPS.mac, 'Meta')).toBe('tools');
  });

  it('tells a Mac from a PC', () => {
    expect(detectOs({ userAgentData: { platform: 'Windows' } })).toBe('pc');
    expect(detectOs({ platform: 'Win32' })).toBe('pc');
    expect(detectOs({ platform: 'Linux x86_64' })).toBe('pc');
    expect(detectOs({ userAgentData: { platform: 'macOS' } })).toBe('mac');
    expect(detectOs({ platform: 'MacIntel' })).toBe('mac');
    expect(detectOs({ platform: 'iPhone' })).toBe('mac');
    expect(detectOs(undefined)).toBe('mac');
  });

  it('knows when files are moving, so the ring can wait, and changes nothing else', () => {
    const moving = tourReduce(TOUR_START, { type: 'moving', on: true });
    expect(moving).toEqual({ ...TOUR_START, moving: true });
    expect(tourReduce(moving, { type: 'moving', on: true })).toBe(moving);
    expect(tourReduce(moving, { type: 'moving', on: false })).toEqual(TOUR_START);
  });

  it('has a label for every step', () => {
    expect(TOUR.map(step => step.key)).toEqual(['drag', 'wheels', 'page', 'convert', 'tools', 'look', 'actions']);
  });
});

import { describe, expect, it } from 'vitest';
import { TOUR, TOUR_START, irisCoach, tourReduce, tourStep } from './iris-demo';

const play = (...events) => events.reduce(tourReduce, TOUR_START);
const desk = tour => irisCoach(tour, { touch: false });
const wheel = (kind, extra = {}) => ({ type: 'wheel', open: true, mode: 'drag', count: 1, kind, ...extra });
const allThree = [wheel('convert'), { type: 'switch', kind: 'tools' }, { type: 'switch', kind: 'actions' }];

describe('Iris tour', () => {
  it('starts on the drag step, ringing aurora.png, with the tip docked in Finder', () => {
    expect(tourStep(TOUR_START).key).toBe('drag');
    expect(desk(TOUR_START).target).toBe('[data-file="aurora"]');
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

  it('then turns the Convert page with ⇧ again, and comes back round for JPEG', () => {
    let tour = play(...allThree);
    expect(tourStep(tour).key).toBe('page');
    expect(desk(tour).title).toBe('Press ⇧ for Convert');
    tour = tourReduce(tour, { type: 'switch', kind: 'convert' });
    expect(desk(tour).title).toBe('Press ⇧ again');
    expect(desk(tour).body).toContain('more options');
    tour = tourReduce(tour, { type: 'page' });
    tour = tourReduce(tour, wheel('convert', { page: 1 }));
    expect(tourStep(tour).key).toBe('convert');
    // JPEG is on page 1: the same key again comes back round
    expect(desk(tour).title).toBe('Press ⇧ again');
    expect(desk(tour).glow).toBeUndefined();
    tour = tourReduce(tour, wheel('convert', { page: 0 }));
    expect(desk(tour).glow).toBe('JPEG');
  });

  it('sends the visitor back to ⇧ Convert, then glows JPEG', () => {
    let tour = play(...allThree, { type: 'page' });
    expect(desk(tour).title).toBe('Press ⇧ for Convert');
    expect(desk(tour).glow).toBeUndefined();
    tour = tourReduce(tour, { type: 'switch', kind: 'convert' });
    expect(desk(tour).glow).toBe('JPEG');
    expect(desk(tour).title).toBe('Let go over JPEG');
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
    expect(desk(tour).target).toBe('[data-coach="files"] [data-selected]');
    tour = tourReduce(tour, wheel('convert', { count: 3 }));
    expect(desk(tour).title).toBe('Press ⌃ for Actions');
    tour = tourReduce(tour, { type: 'switch', kind: 'actions' });
    expect(desk(tour).glow).toBe('Zip');
    tour = tourReduce(tour, { type: 'run', kind: 'actions', count: 3 });
    expect(tourStep(tour).index).toBe(-1);
    expect(desk(tour).target).toBeNull();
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

  it('has a label for every step', () => {
    expect(TOUR.map(step => step.key)).toEqual(['drag', 'wheels', 'page', 'convert', 'tools', 'look', 'actions']);
  });
});

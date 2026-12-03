import { describe, expect, it } from 'vitest';
import { TOUR, TOUR_START, irisCoach, tourReduce, tourStep } from './iris-demo';

const play = (...events) => events.reduce(tourReduce, TOUR_START);
const desk = tour => irisCoach(tour, { touch: false });
const wheel = (kind, extra = {}) => ({ type: 'wheel', open: true, mode: 'drag', count: 1, kind, ...extra });

describe('Iris tour', () => {
  it('starts on the drag step, ringing aurora.png', () => {
    expect(tourStep(TOUR_START).key).toBe('drag');
    expect(desk(TOUR_START).target).toBe('[data-file="aurora"]');
    expect(desk(TOUR_START).title).toContain('⇧');
  });

  it('asks for the wheels not seen yet, and says a second press turns the page', () => {
    let tour = play(wheel('convert'));
    expect(tourStep(tour).key).toBe('wheels');
    expect(desk(tour).title).toBe('Now press ⌘, then ⌃');
    expect(desk(tour).body).toContain('same key again');
    tour = tourReduce(tour, { type: 'switch', kind: 'tools' });
    expect(desk(tour).title).toBe('Now press ⌃');
    tour = tourReduce(tour, { type: 'switch', kind: 'actions' });
    expect(tourStep(tour).key).toBe('convert');
  });

  it('sends the visitor back to ⇧ Convert for JPEG, then rings JPEG', () => {
    let tour = play(wheel('convert'), { type: 'switch', kind: 'tools' }, { type: 'switch', kind: 'actions' });
    // Still on Actions: the first thing is to get back to Convert
    expect(desk(tour).title).toBe('Press ⇧ for Convert');
    tour = tourReduce(tour, { type: 'switch', kind: 'convert' });
    expect(desk(tour).target).toEqual(['[data-coach-item="JPEG"]', '[data-coach="wheel"]']);
    expect(desk(tour).anchor).toBe('[data-coach="wheel"]');
  });

  it('needs a run on each wheel: Convert, then Tools, then Zip on several files', () => {
    let tour = play(wheel('convert'), { type: 'switch', kind: 'tools' }, { type: 'switch', kind: 'actions' });
    // A Tools run first does not count for Convert
    tour = tourReduce(tour, { type: 'run', kind: 'tools', count: 1 });
    expect(tourStep(tour).key).toBe('convert');
    tour = tourReduce(tour, { type: 'run', kind: 'convert', count: 1 });
    tour = tourReduce(tour, { type: 'wheel', open: false });
    expect(tourStep(tour).key).toBe('look');
    tour = tourReduce(tour, { type: 'look' });
    expect(tourStep(tour).key).toBe('actions');
    // One file on Actions is not the Zip of several
    tour = tourReduce(tour, { type: 'run', kind: 'actions', count: 1 });
    expect(tourStep(tour).key).toBe('actions');
    tour = tourReduce(tour, { type: 'select', count: 3 });
    expect(desk(tour).target).toBe('[data-coach="files"] [data-selected]');
    tour = tourReduce(tour, wheel('convert', { count: 3 }));
    expect(desk(tour).title).toBe('Press ⌃ for Actions');
    tour = tourReduce(tour, { type: 'switch', kind: 'actions' });
    expect(desk(tour).target[0]).toBe('[data-coach-item="Zip"]');
    tour = tourReduce(tour, { type: 'run', kind: 'actions', count: 3 });
    expect(tourStep(tour).index).toBe(-1);
    expect(desk(tour).target).toBeNull();
  });

  it('the Tools step rings Compress once the Tools wheel is up', () => {
    const tour = play(
      wheel('convert'),
      { type: 'switch', kind: 'tools' },
      { type: 'switch', kind: 'actions' },
      { type: 'run', kind: 'convert', count: 1 },
      { type: 'wheel', open: false },
      wheel('tools')
    );
    expect(tourStep(tour).key).toBe('tools');
    expect(desk(tour).target[0]).toBe('[data-coach-item="Compress"]');
  });

  it('on touch, wheels are picked with the buttons above the screen', () => {
    const tour = play(wheel('convert'));
    expect(irisCoach(tour, { touch: true }).target).toBe('[data-coach-kind="tools"]');
    expect(irisCoach(TOUR_START, { touch: true }).title).not.toContain('⇧');
  });

  it('has a label for every step', () => {
    expect(TOUR.map(step => step.key)).toEqual(['drag', 'wheels', 'convert', 'tools', 'look', 'actions']);
  });
});

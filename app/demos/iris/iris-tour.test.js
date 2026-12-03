import { describe, expect, it } from 'vitest';
import { TOUR, TOUR_START, irisCoach, tourReduce, tourStep } from './iris-demo';

const play = (...events) => events.reduce(tourReduce, TOUR_START);

describe('Iris tour', () => {
  it('starts on the drag step, ringing aurora.png', () => {
    expect(tourStep(TOUR_START).key).toBe('drag');
    const coach = irisCoach(TOUR_START, { touch: false });
    expect(coach.target).toBe('[data-file="aurora"]');
    expect(coach.title).toContain('⇧');
  });

  it('moves on as each thing happens, in order', () => {
    let tour = play({ type: 'wheel', open: true, mode: 'drag', count: 1 });
    expect(tourStep(tour).key).toBe('switch');
    // Mid-drag the ring goes to the wheel and asks for the other keys
    expect(irisCoach(tour, { touch: false }).target).toBe('[data-coach="wheel"]');
    tour = tourReduce(tour, { type: 'switch', kind: 'tools' });
    expect(tourStep(tour).key).toBe('drop');
    expect(irisCoach(tour, { touch: false }).target).toEqual(['[data-coach-item="JPEG"]', '[data-coach="wheel"]']);
    tour = tourReduce(tour, { type: 'run', count: 1 });
    tour = tourReduce(tour, { type: 'wheel', open: false });
    expect(tourStep(tour).key).toBe('look');
    tour = tourReduce(tour, { type: 'look' });
    expect(tourStep(tour).key).toBe('many');
    expect(irisCoach(tour, { touch: false }).target).toBe('[data-coach="files"]');
    tour = tourReduce(tour, { type: 'select', count: 3 });
    expect(irisCoach(tour, { touch: false }).target).toBe('[data-coach="files"] [data-selected]');
    tour = tourReduce(tour, { type: 'wheel', open: true, mode: 'drag', count: 3 });
    expect(irisCoach(tour, { touch: false }).target[0]).toBe('[data-coach-item="Zip"]');
    tour = tourReduce(tour, { type: 'run', count: 3 });
    expect(tourStep(tour).index).toBe(-1);
    expect(irisCoach(tour, { touch: false }).target).toBeNull();
  });

  it('a one-file run does not count for the Zip step', () => {
    const tour = play({ type: 'run', count: 1 }, { type: 'run', count: 1 });
    expect(tour.ranMany).toBe(false);
  });

  it('on touch, switching wheels points at the buttons above the screen', () => {
    const tour = play({ type: 'wheel', open: true, mode: 'drag', count: 1 });
    expect(irisCoach(tour, { touch: true }).target).toBe('[data-coach="kinds"]');
    expect(irisCoach(TOUR_START, { touch: true }).title).not.toContain('⇧');
  });

  it('has a label for every step', () => {
    expect(TOUR.map(step => step.key)).toEqual(['drag', 'switch', 'drop', 'look', 'many']);
  });
});

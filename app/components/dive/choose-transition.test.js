import { describe, expect, it } from 'vitest';
import { chooseTransition } from './choose-transition';

const base = { reducedMotion: false, viewportWidth: 1440, webgl: true };

describe('chooseTransition', () => {
  it('fades when the user prefers reduced motion', () => {
    expect(chooseTransition({ ...base, reducedMotion: true })).toBe('fade');
    // Reduced motion wins over every other condition
    expect(chooseTransition({ reducedMotion: true, viewportWidth: 320, webgl: false })).toBe(
      'fade'
    );
  });

  it('expands in 2D under 768 px', () => {
    expect(chooseTransition({ ...base, viewportWidth: 767 })).toBe('expand');
    expect(chooseTransition({ ...base, viewportWidth: 768 })).toBe('dive');
  });

  it('expands in 2D without WebGL', () => {
    expect(chooseTransition({ ...base, webgl: false })).toBe('expand');
  });

  it('dives otherwise', () => {
    expect(chooseTransition(base)).toBe('dive');
  });
});

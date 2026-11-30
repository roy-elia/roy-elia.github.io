import { afterEach, describe, expect, it } from 'vitest';
import { canRender, setActiveScene } from '~/components/model/render-gate';
import { gateHeldBy, releaseGateIfHeld } from './gate';

describe('takeover gate release', () => {
  afterEach(() => setActiveScene(null));

  it('releases the gate the takeover holds', () => {
    setActiveScene('takeover');
    releaseGateIfHeld(['takeover', 'scene-a']);
    expect(canRender('anything')).toBe(true);
  });

  it('releases the scene the takeover set for a dive', () => {
    setActiveScene('scene-a');
    releaseGateIfHeld(['takeover', 'scene-a']);
    expect(canRender('anything')).toBe(true);
  });

  it("leaves another owner's gate alone", () => {
    setActiveScene('scene-b');
    releaseGateIfHeld(['takeover', 'scene-a']);
    expect(canRender('scene-b')).toBe(true);
    expect(canRender('anything')).toBe(false);
  });

  it('tells which scene holds the gate', () => {
    expect(gateHeldBy('takeover')).toBe(false);
    setActiveScene('takeover');
    expect(gateHeldBy('takeover')).toBe(true);
    expect(gateHeldBy('scene-a')).toBe(false);
  });
});

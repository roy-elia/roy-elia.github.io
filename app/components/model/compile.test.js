import { describe, expect, it, vi } from 'vitest';
import { compileInBackground } from './compile';

// A stand-in for WebGLRenderer: compile() hands back the materials it prepared, and
// properties.get() returns each one's state, as three does
function fakeRenderer(programs) {
  const state = new Map(programs.map(([material, program]) => [material, { currentProgram: program }]));
  return {
    compile: vi.fn(() => new Set(state.keys())),
    properties: { get: material => state.get(material) ?? {} },
  };
}

describe('compileInBackground', () => {
  it('resolves once every program is ready', async () => {
    let ready = false;
    const material = {};
    const renderer = fakeRenderer([[material, { isReady: () => ready }]]);
    const done = compileInBackground(renderer, 'scene', 'camera');
    setTimeout(() => (ready = true), 30);
    await expect(done).resolves.toBeUndefined();
    expect(renderer.compile).toHaveBeenCalledWith('scene', 'camera', null);
  });

  // three r161's compileAsync read currentProgram.isReady() on a material whose state
  // had been reset, threw inside its timer, and never settled: whatever awaited it hung
  it('skips a material that has no program instead of hanging', async () => {
    const renderer = fakeRenderer([
      [{}, undefined],
      [{}, { isReady: () => true }],
    ]);
    await expect(compileInBackground(renderer, 'scene', 'camera')).resolves.toBeUndefined();
  });

  it('resolves even if compile itself throws', async () => {
    const renderer = {
      compile: () => {
        throw new Error('lost context');
      },
      properties: { get: () => ({}) },
    };
    await expect(compileInBackground(renderer, 'scene', 'camera')).resolves.toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, ShaderChunk } from 'three';
import { sharpenScreenMaterial, sharpenedMapChunk } from './screen-material';

describe('sharpenScreenMaterial', () => {
  it("replaces three's map sample with the biased, sharpened one", () => {
    const material = sharpenScreenMaterial(new MeshBasicMaterial());
    const shader = { fragmentShader: ShaderChunk.map_fragment };
    material.onBeforeCompile(shader);
    expect(shader.fragmentShader).toContain(sharpenedMapChunk());
    expect(shader.fragmentShader).not.toBe(ShaderChunk.map_fragment);
    // The video decode that follows the sample is kept
    expect(shader.fragmentShader).toContain('DECODE_VIDEO_TEXTURE');
  });

  it('gives the patched shader its own program', () => {
    const material = sharpenScreenMaterial(new MeshBasicMaterial());
    expect(material.customProgramCacheKey()).toBe('device-screen-sharpened');
  });
});

import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, ShaderChunk, ShaderLib } from 'three';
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

  // What onBeforeCompile really receives: the material's own shader, with its chunks still
  // behind #include lines. Patching only the expanded chunk text found nothing here, so
  // the screens were drawn without the bias or the sharpening.
  it('patches the real MeshBasicMaterial shader, chunks still included', () => {
    const material = sharpenScreenMaterial(new MeshBasicMaterial());
    const shader = { fragmentShader: ShaderLib.basic.fragmentShader };
    expect(shader.fragmentShader).toContain('#include <map_fragment>');
    material.onBeforeCompile(shader);
    expect(shader.fragmentShader).toContain(sharpenedMapChunk());
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
    expect(shader.fragmentShader).toContain('DECODE_VIDEO_TEXTURE');
  });

  it('gives the patched shader its own program', () => {
    const material = sharpenScreenMaterial(new MeshBasicMaterial());
    expect(material.customProgramCacheKey()).toBe('device-screen-sharpened');
  });
});

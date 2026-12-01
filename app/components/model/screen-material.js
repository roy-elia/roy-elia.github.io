import { ShaderChunk } from 'three';

// Crisper sampling for a device screen's texture (a still or a screen recording).
//
// At rest a 1920 px recording is drawn onto ~1000-1600 device px, so trilinear filtering
// blends in the half-size mip level and the text goes soft. In the dive the same clip is
// stretched past its pixels. Two cheap fixes, on the screen material only:
// - a negative LOD bias, so the GPU reads the sharper mip level
// - a light unsharp mask: the colour minus the average of its four neighbours, one screen
//   pixel (or one texel, whichever is larger) away, so edges keep their contrast
// Measured against a Lanczos downscale of each still at the size it is drawn (Casa laptop
// and phone, 1440x900 @2x): -0.4 / 0.35 came closest on structure (SSIM) and reads
// crisper than plain sampling; -0.6 / 0.5 and stronger overshot into halos.
export const SCREEN_LOD_BIAS = -0.4;
export const SCREEN_SHARPEN = 0.35;

const sampleLine = 'vec4 sampledDiffuseColor = texture2D( map, vMapUv );';

export function sharpenedMapChunk(bias = SCREEN_LOD_BIAS, amount = SCREEN_SHARPEN) {
  const b = bias.toFixed(2);
  const k = amount.toFixed(2);
  return `
	#if __VERSION__ >= 300
		vec2 screenStep = max( fwidth( vMapUv ), 1.0 / vec2( textureSize( map, 0 ) ) );
		vec4 screenCentre = texture2D( map, vMapUv, ${b} );
		vec4 screenAround = (
			texture2D( map, vMapUv + vec2( screenStep.x, 0.0 ), ${b} ) +
			texture2D( map, vMapUv - vec2( screenStep.x, 0.0 ), ${b} ) +
			texture2D( map, vMapUv + vec2( 0.0, screenStep.y ), ${b} ) +
			texture2D( map, vMapUv - vec2( 0.0, screenStep.y ), ${b} )
		) * 0.25;
		vec4 sampledDiffuseColor = clamp( screenCentre + ${k} * ( screenCentre - screenAround ), 0.0, 1.0 );
	#else
		${sampleLine}
	#endif`;
}

// Patches a MeshBasicMaterial in place. A clone does not keep onBeforeCompile: call this
// on every copy.
export function sharpenScreenMaterial(material) {
  material.onBeforeCompile = shader => {
    // onBeforeCompile sees the material's shader with its chunks still behind #include
    // lines, so the sample line is not in it yet: swap in a patched copy of the chunk.
    // (Replacing the sample line alone matched nothing, and the screens went unsharpened.)
    const chunk = ShaderChunk.map_fragment.replace(sampleLine, sharpenedMapChunk());
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', chunk)
      .replace(sampleLine, sharpenedMapChunk());
  };
  material.customProgramCacheKey = () => 'device-screen-sharpened';
  material.needsUpdate = true;
  return material;
}

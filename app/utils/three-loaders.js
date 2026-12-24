import { Cache, Texture, TextureLoader } from 'three';
import { DRACOLoader, GLTFLoader } from 'three-stdlib';

// Apart from three.js: the intro sphere is in the first load and needs none of these (~14 KB)

// Enable caching for all loaders
Cache.enabled = true;

const dracoLoader = new DRACOLoader();
const gltfLoader = new GLTFLoader();
dracoLoader.setDecoderPath('/draco/');
gltfLoader.setDRACOLoader(dracoLoader);

/**
 * GLTF model loader configured with draco decoder
 */
export const modelLoader = gltfLoader;
export const textureLoader = new TextureLoader();

/**
 * A device screen's still, decoded off the main thread where the browser can
 * (createImageBitmap), so uploading it to the GPU never holds up a frame on a
 * JPEG decode. The stills are tagged sRGB, so skipping the colour-profile
 * conversion changes nothing. Set flipY: false on the result (an ImageBitmap
 * ignores flipY). A missing file rejects at once, without a second try.
 */
export async function loadScreenTexture(url) {
  if (typeof createImageBitmap === 'undefined') return textureLoader.loadAsync(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const blob = await response.blob();
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob, {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
  } catch {
    // A browser that cannot decode it this way: the image element path
    return textureLoader.loadAsync(url);
  }
  const texture = new Texture(bitmap);
  texture.needsUpdate = true;
  return texture;
}

import { Cache, Texture, TextureLoader, WebGLRenderer } from 'three';
import { DRACOLoader, GLTFLoader } from 'three-stdlib';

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

/**
 * Clean up a scene's materials and geometry
 */
export const cleanScene = scene => {
  scene?.traverse(object => {
    if (!object.isMesh) return;

    object.geometry.dispose();

    if (object.material.isMaterial) {
      cleanMaterial(object.material);
    } else {
      for (const material of object.material) {
        cleanMaterial(material);
      }
    }
  });
};

/**
 * Clean up and dispose of a material
 */
export const cleanMaterial = material => {
  material.dispose();

  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && typeof value === 'object' && 'minFilter' in value) {
      value.dispose();

      // Close GLTF bitmap textures
      value.source?.data?.close?.();
    }
  }
};

/**
 * Clean up and dispose of a renderer
 */
export const cleanRenderer = renderer => {
  renderer.dispose();
  renderer = null;
};

/**
 * Clean up lights by removing them from their parent
 */
export const removeLights = lights => {
  for (const light of lights) {
    light.parent.remove(light);
  }
};

/**
 * Get child by name
 */
export const getChild = (name, object) => {
  let node;

  object.traverse(child => {
    if (child.name === name) {
      node = child;
    }
  });

  return node;
};

/**
 * Creates a WebGLRenderer that prefers the GPU but can fall back to the CPU.
 * The first try keeps failIfMajorPerformanceCaveat, so machines with a GPU behave as
 * before. Where the browser can only render in software (remote browser isolation,
 * VMs, GPU-blocklisted laptops) that try throws "Error creating WebGL context", so
 * retry once without it and let the browser draw on the CPU. If that fails too, the
 * error is thrown and the SceneBoundary around the scene hides it.
 */
export const createRenderer = options => {
  try {
    return new WebGLRenderer({ ...options, failIfMajorPerformanceCaveat: true });
  } catch (error) {
    console.warn('No GPU WebGL context, retrying with software rendering:', error?.message);
    return new WebGLRenderer({ ...options, failIfMajorPerformanceCaveat: false });
  }
};

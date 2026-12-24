import { WebGLRenderer } from 'three';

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

// Compiles a scene's shaders off the critical path, like WebGLRenderer.compileAsync, but
// safely. three r161's compileAsync polls each material's currentProgram.isReady() on a
// timer; a material whose renderer state was reset in the meantime has no program, the
// poll throws inside the timer, and the promise never settles, so whatever awaited it
// (adding a device to the scene, swapping a screen to its video) waited forever. Here a
// material without a program is skipped (it compiles on its first draw instead), and the
// promise always resolves.
export function compileInBackground(renderer, scene, camera, targetScene = null) {
  let materials;
  try {
    materials = renderer.compile(scene, camera, targetScene);
  } catch {
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const check = () => {
      for (const material of materials) {
        const program = renderer.properties.get(material)?.currentProgram;
        let ready = true;
        try {
          ready = !program || program.isReady();
        } catch {
          ready = true;
        }
        if (ready) materials.delete(material);
      }
      if (materials.size === 0) resolve();
      else setTimeout(check, 10);
    };
    check();
  });
}

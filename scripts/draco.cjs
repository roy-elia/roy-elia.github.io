// Node's own fs: fs-extra only came in with Remix's dev tools, and `npm ci` runs this first
const fs = require('node:fs');

const src = 'node_modules/three/examples/jsm/libs/draco/gltf';
const output = 'public/draco';

// Copy draco decoder from three.js into the public directory
fs.mkdirSync(output, { recursive: true });
for (const file of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  fs.copyFileSync(`${src}/${file}`, `${output}/${file}`);
}

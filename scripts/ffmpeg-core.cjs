// Puts the Iris demo's video converter (ffmpeg compiled to WebAssembly, GPL-2.0-or-later) in
// public/, with its licence and where its source is. Served unmodified, loaded only on first use.
const fs = require('node:fs');

const from = 'node_modules/@ffmpeg/core/dist/esm';
const output = 'public/ffmpeg';
const { version } = require('../node_modules/@ffmpeg/core/package.json');

fs.mkdirSync(output, { recursive: true });
for (const file of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) fs.copyFileSync(`${from}/${file}`, `${output}/${file}`);
fs.copyFileSync('licenses/ffmpeg-core-GPL-2.0.txt', `${output}/LICENSE.txt`);
fs.writeFileSync(
  `${output}/SOURCE.txt`,
  `ffmpeg-core ${version} (@ffmpeg/core, GPL-2.0-or-later), unmodified.\n` +
    `Source: https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v${version}\n`
);

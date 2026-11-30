// Fails (exit 1) if any file in app/media.js is missing, over 1.5 MB, or not 8-12 s long.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ffprobe } from './ffmpeg-bin.mjs';
import { createServer } from 'vite';

const LIMIT = 1_572_864;
const publicDir = fileURLToPath(new URL('../public', import.meta.url));

// app/media.js imports JSON, which plain Node ESM cannot do without attributes, so load it through Vite.
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});
let media;
try {
  media = await server.ssrLoadModule('/app/media.js');
} finally {
  await server.close();
}

const files = [];
for (const entry of [...Object.values(media.loops), ...Object.values(media.real)]) files.push(...Object.values(entry));
for (const page of media.casaPages) {
  for (const side of [page.desktop, page.mobile]) files.push(side.webm, side.mp4, side.capture);
}

let failures = 0;
const fail = message => {
  console.error(`FAIL ${message}`);
  failures++;
};

for (const path of new Set(files)) {
  const file = `${publicDir}${path}`;
  if (!existsSync(file)) {
    fail(`${path} is missing`);
    continue;
  }
  if (!/\.(webm|mp4)$/.test(path)) continue;
  const bytes = statSync(file).size;
  if (bytes >= LIMIT) fail(`${path} is ${bytes} bytes (limit ${LIMIT})`);
  const seconds = Number(
    execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    })
  );
  if (!(seconds >= 8 && seconds <= 12)) fail(`${path} is ${seconds.toFixed(1)} s (need 8-12)`);
}

for (const page of media.casaPages) {
  if (!(page.desktop.captureHeight > 0 && page.mobile.captureHeight > 0)) fail(`${page.handle} has no captureHeight`);
}

if (failures) process.exit(1);
console.log('media OK');

// Fails (exit 1) if any file in app/media.js is missing, over 2.5 MB, or not 8-12 s long.
// The home page's whole-page passes (Casa, scripts/encode-media.mjs; Chronolex, scripts/capture-chronolex.mjs;
// the Pipeline channel, scripts/capture-pipeline-laptop.mjs) may run 15-40 s, up to 4 MB.
// Laptop loops must be at least 1920 px wide (the 3D screen spans ~1640 device px on a 2x display).
// Each laptop loop's phone copy (app/media.js, small) must exist at SMALL_LOOP_SIZE, last as
// long as the full loop (Casa's laptop and phone playlists switch pages in step), and weigh
// at most SMALL_LOOP_SHARE of it.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ffmpeg, ffprobe } from './ffmpeg-bin.mjs';
import sharp from 'sharp';
import { createServer } from 'vite';
import { SMALL_LOOP_SHARE, SMALL_LOOP_SIZE } from '../app/media-pages.js';

const LIMIT = 2_621_440;
const CASA_LIMIT = 4_194_304;
const LAPTOP_LOOP_WIDTH = 1920;
const isLaptopLoop = path => /^\/media\/(casa-laptop|mais|iris|clipper|pipeline-laptop|casa-home\/.*-laptop)\./.test(path);
// Whole-page passes: Casa's pages, Chronolex's (scripts/capture-chronolex.mjs) and the
// Pipeline channel's (scripts/capture-pipeline-laptop.mjs)
const isCasa = path => /^\/media\/(casa-(laptop|phone)|casa-home\/.*|mais|pipeline-laptop)(-small)?\./.test(path);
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

let failures = 0;
const fail = message => {
  console.error(`FAIL ${message}`);
  failures++;
};

const files = [];
// [full, small] video pairs: each laptop loop and its phone copy
const smallPairs = [];
const paths = clip => Object.values(clip).filter(value => typeof value === 'string');
const addSmall = clip => {
  if (!clip.small) return;
  files.push(...paths(clip.small));
  smallPairs.push([clip.mp4, clip.small.mp4], [clip.webm, clip.small.webm]);
};
for (const entry of [...Object.values(media.loops), ...Object.values(media.real)]) {
  const { playlist, ...clip } = entry;
  // Paths only: flags such as ownMenuBar ride along in the same object
  files.push(...paths(clip));
  addSmall(clip);
  // Casa's home playlist: every page's laptop and phone pass
  for (const item of playlist ?? []) {
    files.push(...paths(item));
    addSmall(item);
  }
}
const smallFiles = new Set(smallPairs.map(([, small]) => small));
for (const page of media.casaPages) {
  for (const side of [page.desktop, page.mobile]) {
    files.push(side.webm, side.mp4, side.capture, side.fold);
    for (const tile of side.tiles ?? []) files.push(...tile.srcs.map(item => item.src));
    if (side.captureSmall) files.push(side.captureSmall);
  }
  if (!page.desktop.captureSmall) fail(`${page.handle} desktop has no 720 px capture in the manifest`);
}


for (const path of new Set(files)) {
  const file = `${publicDir}${path}`;
  if (!existsSync(file)) {
    fail(`${path} is missing`);
    continue;
  }
  if (!/\.(webm|mp4)$/.test(path)) continue;
  const bytes = statSync(file).size;
  const limit = isCasa(path) ? CASA_LIMIT : LIMIT;
  if (bytes >= limit) fail(`${path} is ${bytes} bytes (limit ${limit})`);
  const seconds = Number(
    execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    })
  );
  // The Telegram review clip is trimmed to its motion (a long still hold at the loop seam
  // read as a stopped screen), so it may run a little under the usual 8 s
  const isTelegram = /pipeline-telegram-real\./.test(path);
  const [low, high] = isCasa(path) ? [15, 40] : isTelegram ? [6, 12] : [8, 12];
  if (!(seconds >= low && seconds <= high)) fail(`${path} is ${seconds.toFixed(1)} s (need ${low}-${high})`);

  // Phone clips (portrait): the page must fill the frame. A recording at the wrong scale leaves
  // the bottom-right quadrant flat grey, so its pixel spread would be near zero.
  const [w, h] = execFileSync(
    ffprobe,
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file],
    { encoding: 'utf8' }
  )
    .trim()
    .split('x')
    .map(Number);
  if (smallFiles.has(path)) {
    const [sw, sh] = SMALL_LOOP_SIZE;
    if (w !== sw || h !== sh) fail(`${path} is ${w}x${h} (need ${sw}x${sh}): run SMALL_ONLY=1 npm run media:encode`);
  } else if (isLaptopLoop(path) && w < LAPTOP_LOOP_WIDTH) fail(`${path} is ${w} px wide (need ${LAPTOP_LOOP_WIDTH})`);
  if (h > w) {
    const gray = execFileSync(
      ffmpeg,
      ['-v', 'error', '-ss', String(seconds / 2), '-i', file, '-frames:v', '1',
       '-vf', 'crop=iw/2:ih/2:iw/2:ih/2,format=gray', '-f', 'rawvideo', '-'],
      { maxBuffer: 64 * 1024 * 1024 }
    );
    const mean = gray.reduce((a, b) => a + b, 0) / gray.length;
    const std = Math.sqrt(gray.reduce((a, b) => a + (b - mean) ** 2, 0) / gray.length);
    if (std < 8) fail(`${path} bottom-right quadrant is near-uniform (std ${std.toFixed(1)}): page not filling the frame`);
  }
}

// The phone copies: the same length as their full loop (to a frame), and lighter
const seconds = file =>
  Number(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
for (const [full, small] of smallPairs) {
  if (!existsSync(`${publicDir}${full}`) || !existsSync(`${publicDir}${small}`)) continue;
  const [a, b] = [full, small].map(path => seconds(`${publicDir}${path}`));
  if (Math.abs(a - b) > 0.05) fail(`${small} is ${b.toFixed(2)} s, ${full} ${a.toFixed(2)} s: run SMALL_ONLY=1 npm run media:encode`);
  const [fullBytes, smallBytes] = [full, small].map(path => statSync(`${publicDir}${path}`).size);
  if (smallBytes > fullBytes * SMALL_LOOP_SHARE) fail(`${small} (${smallBytes} bytes) is over ${SMALL_LOOP_SHARE * 100}% of ${full} (${fullBytes} bytes)`);
}

for (const page of media.casaPages) {
  if (!(page.desktop.captureHeight > 0 && page.mobile.captureHeight > 0)) fail(`${page.handle} has no captureHeight`);
}

// The 720 px desktop captures: right size, same page, and small enough to decode on a phone
const SMALL_PIXELS = 6_000_000;
for (const page of media.casaPages) {
  const { capture, captureSmall } = page.desktop;
  if (!captureSmall || !existsSync(`${publicDir}${captureSmall}`) || !existsSync(`${publicDir}${capture}`)) continue;
  const full = await sharp(`${publicDir}${capture}`).metadata();
  const small = await sharp(`${publicDir}${captureSmall}`).metadata();
  if (small.width !== 720) fail(`${captureSmall} is ${small.width} px wide (need 720)`);
  if (Math.abs(small.height - (full.height * small.width) / full.width) > 2) {
    fail(`${captureSmall} is ${small.width}x${small.height}, not a copy of ${capture} (${full.width}x${full.height}): run npm run media:encode`);
  }
  if (small.width * small.height > SMALL_PIXELS) fail(`${captureSmall} is over ${SMALL_PIXELS / 1e6} MP`);
}

// Full-page captures: slice into viewport-height bands. A near-uniform band (other than the last)
// means scroll-reveal or lazy images never loaded before the screenshot.
const bandStd = async (file, left, top, width, height) => {
  const data = await sharp(file).extract({ left, top, width, height }).greyscale().raw().toBuffer();
  let sum = 0;
  for (const v of data) sum += v;
  const mean = sum / data.length;
  let sq = 0;
  for (const v of data) sq += (v - mean) ** 2;
  return Math.sqrt(sq / data.length);
};
const BAND_STD = Number(process.env.BAND_STD ?? 12);

// First-screen posters of the live pages: sharp at the frame's size, light to fetch
const FOLD = { desktop: [2160, 1500], mobile: [780, 1800] };
const FOLD_BYTES = 300_000;
for (const page of media.casaPages) {
  for (const [kind, side] of [['desktop', page.desktop], ['mobile', page.mobile]]) {
    const file = `${publicDir}${side.fold}`;
    if (!existsSync(file)) continue;
    const { width, height } = await sharp(file).metadata();
    const [w, h] = FOLD[kind];
    if (width !== w || height !== h) fail(`${side.fold} is ${width}x${height} (need ${w}x${h})`);
    if (statSync(file).size > FOLD_BYTES) fail(`${side.fold} is over ${FOLD_BYTES} bytes`);
    if ((await bandStd(file, 0, 0, width, height)) < BAND_STD) fail(`${side.fold} is near-blank`);
  }
}
for (const page of media.casaPages) {
  for (const [kind, side, bandHeight] of [['desktop', page.desktop, 900], ['mobile', page.mobile, 844]]) {
    const file = `${publicDir}${side.capture}`;
    if (!existsSync(file)) continue;
    const { width, height } = await sharp(file).metadata();
    const blank = [];
    for (let top = 0; top + bandHeight < height; top += bandHeight) {
      if ((await bandStd(file, 0, top, width, bandHeight)) < BAND_STD) blank.push(`${top}-${top + bandHeight}`);
    }
    if (blank.length) fail(`${side.capture} has blank bands (${kind}): ${blank.join(', ')}`);
  }
}

if (failures) process.exit(1);
console.log('media OK');

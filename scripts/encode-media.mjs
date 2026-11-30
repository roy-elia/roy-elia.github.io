// Encodes raw recordings in media-src/ to WebM (VP9) + MP4 (H.264) under public/media/.
// Every video must stay under 1.5 MB; if not, CRF goes up by 3 (max 3 retries), then it fails.
// Roy's real Mac clips (media-src/<id>-real.mov) win over the scripted loops when present.
// media-src/pipeline-telegram-real.mov (the Telegram review flow) is encoded on its own.
// It also (re)writes the 720 px copies of the Casa desktop captures.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { casaHandles } from '../app/media-pages.js';
import { writeSmallCapture } from './casa-small-capture.mjs';
import { ffmpeg, ffprobe } from './ffmpeg-bin.mjs';
import { mergeRealIds } from './real-clips.mjs';

const rootUrl = new URL('..', import.meta.url);
const srcDir = fileURLToPath(new URL('media-src/', rootUrl));
const outDir = fileURLToPath(new URL('public/media/', rootUrl));
const realFile = fileURLToPath(new URL('app/media-real.json', rootUrl));
const LIMIT = 1_572_864;
const CLIP = 10; // seconds
const LAPTOP = [1280, 800];
// The home page's laptop loops: the 3D screen spans ~820 CSS px at 1440 wide, ~1640 device
// px on a 2x display, so a 1280 px loop was upscaled (soft text). The demo players keep 1280.
const LAPTOP_LOOP = [1920, 1200];
const PHONE = [780, 1688];
// ONLY=iris,sweep re-encodes just those demo loops (and skips the Casa steps)
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const FPS = 25;

mkdirSync(`${outDir}casa/`, { recursive: true });

const readJson = file => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const casaOffsets = readJson(`${srcDir}casa/offsets.json`);
const loopOffsets = readJson(`${srcDir}loop-offsets.json`);

const duration = file =>
  Number(
    execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    })
  );

// segments: [{ src, start, length }]. One segment = a trim; several = concatenated montage.
function filterFor(segments, [w, h]) {
  const parts = segments.map(
    (s, i) =>
      `[${i}:v]trim=start=${s.start}:duration=${s.length},setpts=PTS-STARTPTS,` +
      `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},fps=${FPS}[v${i}]`
  );
  const joined = segments.map((_, i) => `[v${i}]`).join('');
  return [...parts, `${joined}concat=n=${segments.length}:v=1:a=0[v]`].join(';');
}

function run(segments, size, outFile, codec) {
  const inputs = segments.flatMap(s => ['-i', s.src]);
  const tries = codec === 'vp9' ? [38, 41, 44, 47] : [28, 31, 34, 37];
  for (const crf of tries) {
    const enc =
      codec === 'vp9'
        ? ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-an']
        : ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart'];
    execFileSync(
      ffmpeg,
      ['-y', '-v', 'error', ...inputs, '-filter_complex', filterFor(segments, size), '-map', '[v]', ...enc, outFile],
      { stdio: 'inherit' }
    );
    const bytes = statSync(outFile).size;
    if (bytes <= LIMIT) return { bytes, crf };
    console.warn(`  ${outFile} is ${bytes} bytes at CRF ${crf}; retrying`);
  }
  throw new Error(`${outFile} is still over 1.5 MB after 3 retries`);
}

// ONLY_PHONE=1 re-encodes just the phone-sized clips.
function encode(segments, size, base, poster = false) {
  if (process.env.ONLY_PHONE && size !== PHONE) return;
  const lines = [];
  for (const [codec, ext] of [['vp9', 'webm'], ['h264', 'mp4']]) {
    const { bytes, crf } = run(segments, size, `${base}.${ext}`, codec);
    lines.push(`${ext} ${(bytes / 1024).toFixed(0)} KB (CRF ${crf})`);
  }
  if (poster) {
    execFileSync(ffmpeg, ['-y', '-v', 'error', '-i', `${base}.mp4`, '-frames:v', '1', '-q:v', '4', `${base}.jpg`]);
  }
  console.log(`${base.replace(outDir, '')}: ${lines.join(', ')}, ${duration(`${base}.mp4`).toFixed(1)} s`);
}

const seg = (src, start, length = CLIP) => {
  const available = duration(src) - start;
  return { src, start: Math.max(0, start), length: Math.min(length, available) };
};

const loopIds = {
  mais: LAPTOP_LOOP,
  iris: LAPTOP_LOOP,
  'roy-flow': LAPTOP_LOOP,
  clipper: LAPTOP_LOOP,
  sweep: LAPTOP_LOOP,
};
const realIds = ['iris', 'clipper', 'roy-flow', 'sweep', 'pipeline-telegram'];
// Real clips that are not a demo loop: shown inside a demo, never replacing its loop
const realOnly = { 'pipeline-telegram': PHONE };
const done = [];

// 1. Casa page clips (10 s from the moment the page has settled)
const casaSources = { desktop: [], mobile: [] };
for (const [handle] of only ? [] : casaHandles) {
  for (const [kind, size] of [['desktop', LAPTOP], ['mobile', PHONE]]) {
    const src = `${srcDir}casa/${handle}-${kind}.webm`;
    if (!existsSync(src)) {
      console.warn(`missing ${src}`);
      continue;
    }
    const segment = seg(src, casaOffsets[`${handle}-${kind}`] ?? 1);
    casaSources[kind].push(segment);
    encode([segment], size, `${outDir}casa/${handle}-${kind}`);
  }
}

// 1b. The 720 px desktop captures, from the full-size ones already in public/
for (const [handle] of only ? [] : casaHandles) {
  const capture = `${outDir}casa/${handle}-desktop-capture.jpg`;
  if (!existsSync(capture)) {
    console.warn(`missing ${capture}`);
    continue;
  }
  const small = await writeSmallCapture(capture);
  console.log(`${small.file.replace(outDir, '')}: ${small.width}x${small.height}, ${(statSync(small.file).size / 1024).toFixed(0)} KB`);
}

// 2. Casa montages: first 2 s of each page's clip, five pages = 10 s
for (const [key, kind, size] of [['casa-laptop', 'desktop', LAPTOP], ['casa-phone', 'mobile', PHONE]]) {
  if (only) continue;
  if (casaSources[kind].length !== casaHandles.length) {
    console.warn(`skipping ${key}: not every page was recorded`);
    continue;
  }
  const segments = casaSources[kind].map(s => ({ ...s, length: 2 }));
  encode(segments, size, `${outDir}${key}`, true);
}

// 3. Demo loops, and Roy's real clips where they exist
const real = [];
for (const [id, size] of Object.entries(loopIds)) {
  if (only && !only.includes(id)) continue;
  const mov = `${srcDir}${id}-real.mov`;
  if (realIds.includes(id) && existsSync(mov)) {
    if (!only) encode([seg(mov, 0)], LAPTOP, `${outDir}${id}-real`, true);
    // The whole recording, so the loop plays through to its end (check-media allows 8-12 s)
    encode([seg(mov, 0, 12)], size, `${outDir}${id}`, true);
    real.push(id);
    continue;
  }
  const src = `${srcDir}${id}.webm`;
  if (!existsSync(src)) {
    console.warn(`missing ${src}`);
    continue;
  }
  encode([seg(src, loopOffsets[id] ?? 1)], size, `${outDir}${id}`, true);
}
for (const [id, size] of Object.entries(realOnly)) {
  if (only && !only.includes(id)) continue;
  const mov = `${srcDir}${id}-real.mov`;
  if (!existsSync(mov)) continue;
  encode([seg(mov, 0)], size, `${outDir}${id}-real`, true);
  real.push(id);
}
// Merge with the clips listed before: one encoded elsewhere stays while its mp4 exists
const realList = mergeRealIds(
  realIds,
  existsSync(realFile) ? JSON.parse(readFileSync(realFile, 'utf8')) : [],
  real,
  id => existsSync(`${outDir}${id}-real.mp4`)
);
writeFileSync(realFile, JSON.stringify(realList, null, 2) + '\n');
console.log(`real clips: ${realList.length ? realList.join(', ') : 'none yet'}`);

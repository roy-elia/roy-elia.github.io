// Encodes raw recordings in media-src/ to WebM (VP9) + MP4 (H.264) under public/media/.
// Screen content: text must stay crisp, so quality comes first (x264 CRF 18, VP9 CRF 30) and
// CRF only steps up (by 2, max 3 retries) if a clip is over 2.5 MB. Keyframes every 2 s so a
// loop starts and seeks fast; MP4s carry +faststart. Posters are the first frame, taken from
// the source (not the compressed clip) at full size, JPEG q85 without chroma subsampling.
// The Casa clips are the exception, under 4 MB each: Watch mode's tours (scripts/capture-casa-tours.mjs)
// and the home page's ~27 s passes down a whole page, made from the captures (ONLY_CASA=1 stops
// after them, LOOPS_ONLY=1 makes only the home page's playlist, TOURS_ONLY=1 only the tours).
// Roy's real Mac clips (media-src/<id>-real.mov) win over the scripted loops when present.
// media-src/pipeline-telegram-real.mov (the Telegram review flow) is encoded on its own.
// It also (re)writes the 720 px copies of the Casa desktop captures, and last the 960 px phone
// copies of the laptop loops (step 4; SMALL_ONLY=1 makes only those).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { casaHandles, smallLoopBases, smallLoopPath, smallLoopShare, smallLoopSharpen, smallLoopSize } from '../app/media-pages.js';
import sharp from 'sharp';
import { readTiles, stitchTiles } from './casa-tiles.mjs';
import { ffmpeg, ffprobe } from './ffmpeg-bin.mjs';
import { mergeRealIds } from './real-clips.mjs';

const rootUrl = new URL('..', import.meta.url);
const srcDir = fileURLToPath(new URL('media-src/', rootUrl));
const outDir = fileURLToPath(new URL('public/media/', rootUrl));
const realFile = fileURLToPath(new URL('app/media-real.json', rootUrl));
const LIMIT = 2_621_440; // 2.5 MB
const CLIP = 10; // seconds
const LAPTOP = [1280, 800];
// The home page's laptop loops: the 3D screen spans ~820 CSS px at 1440 wide, ~1640 device
// px on a 2x display, so a 1280 px loop was upscaled (soft text). The demo players keep 1280.
// The home page's Casa laptop pass uses it too.
const LAPTOP_LOOP = [1920, 1200];
const PHONE = [780, 1688];
// ONLY=iris,clipper re-encodes just those demo loops (and skips the Casa steps)
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
// Never above the source's own rate: resampling 30 to 25 fps judders and blurs motion
const MAX_FPS = 30;
const KEY_SECONDS = 2;

mkdirSync(`${outDir}casa/`, { recursive: true });

const readJson = file => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const loopOffsets = readJson(`${srcDir}loop-offsets.json`);

const sourceFps = file => {
  const [n, d] = execFileSync(
    ffprobe,
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file],
    { encoding: 'utf8' }
  )
    .trim()
    .split('/')
    .map(Number);
  return Math.min(MAX_FPS, Math.round(n / (d || 1)) || MAX_FPS);
};

// Codec flags for screen content. yuv420p stays for Safari/iOS hardware decode.
const encoderArgs = (codec, crf, fps, keySeconds = KEY_SECONDS) =>
  codec === 'vp9'
    ? ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-tile-columns', '2',
       '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-g', String(fps * keySeconds), '-an']
    : ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-tune', 'animation',
       '-pix_fmt', 'yuv420p', '-g', String(fps * keySeconds), '-an', '-movflags', '+faststart'];

// The first frame of a filter graph's output, as a sharp full-size JPEG poster
async function writePoster(ffmpegArgs, file) {
  const png = execFileSync(ffmpeg, ['-v', 'error', ...ffmpegArgs, '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-'], {
    maxBuffer: 256 * 1024 * 1024,
  });
  await sharp(png).jpeg({ quality: 85, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(file);
}

const duration = file =>
  Number(
    execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    })
  );

// segments: [{ src, start, length }]. One segment = a trim; several = concatenated montage.
function filterFor(segments, [w, h], fps) {
  const parts = segments.map(
    (s, i) =>
      `[${i}:v]trim=start=${s.start}:duration=${s.length},setpts=PTS-STARTPTS,` +
      `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},fps=${fps},` +
      // Again after fps: a variable-rate source's last frame can be held long, and fps pads it out
      `trim=duration=${s.length}[v${i}]`
  );
  const joined = segments.map((_, i) => `[v${i}]`).join('');
  return [...parts, `${joined}concat=n=${segments.length}:v=1:a=0[v]`].join(';');
}

const CRF_TRIES = { vp9: [30, 32, 34, 36], h264: [18, 20, 22, 24] };

function run(segments, size, outFile, codec, fps) {
  const inputs = segments.flatMap(s => ['-i', s.src]);
  for (const crf of CRF_TRIES[codec]) {
    execFileSync(
      ffmpeg,
      ['-y', '-v', 'error', ...inputs, '-filter_complex', filterFor(segments, size, fps), '-map', '[v]',
       ...encoderArgs(codec, crf, fps), outFile],
      { stdio: 'inherit' }
    );
    const bytes = statSync(outFile).size;
    if (bytes <= LIMIT) return { bytes, crf };
    console.warn(`  ${outFile} is ${bytes} bytes at CRF ${crf}; retrying`);
  }
  throw new Error(`${outFile} is still over ${LIMIT} bytes after 3 retries`);
}

// A loop's phone copy (app/media.js, small): the full loop scaled with Lanczos to `size`,
// same frames and duration, the same codec settings (a light unsharp where
// app/media-pages.js, smallLoopSharpen, asks for one). Made from the encoded 1920 px loop,
// since media-src/ does not keep every raw recording: at half its width the loop's
// compression noise falls below a pixel. A quarter of the pixels should cost well under the
// full loop's bytes (at CRF 18 a copy kept that noise as detail and outweighed its loop), so
// the CRF steps up until each copy is at most smallLoopShare of its full loop's file.
const SMALL_CRF_TRIES = { vp9: [30, 32, 34, 36, 38], h264: [18, 20, 22, 24, 26, 28, 29] };
// The Casa phone pages are already compact whole-page scrolls, so their copies only fit the
// share at higher CRFs. A phone draws that screen ~165 device px wide: at that size H.264
// CRF 30 matched the full loop frame for frame, and CRF 33 began to ghost. VP9 (only for
// browsers without H.264; mp4 is listed first) steps further.
const SMALL_PHONE_CRF_TRIES = { vp9: [40, 42, 44, 46, 48], h264: [26, 28, 30, 31, 32] };
function encodeSmall(input, [w, h], base, sharpen = 0, share = 0.6) {
  const fps = sourceFps(input);
  const keySeconds = /casa/.test(base) ? 4 : KEY_SECONDS;
  const filter =
    `scale=${w}:${h}:flags=lanczos+accurate_rnd+full_chroma_int` +
    (sharpen ? `,unsharp=5:5:${sharpen}:5:5:0` : '');
  const lines = [];
  for (const [codec, ext] of [['vp9', 'webm'], ['h264', 'mp4']]) {
    const out = `${base}.${ext}`;
    const limit = statSync(input.replace(/\.mp4$/, `.${ext}`)).size * share;
    let bytes;
    let used;
    for (const crf of (h > w ? SMALL_PHONE_CRF_TRIES : SMALL_CRF_TRIES)[codec]) {
      execFileSync(
        ffmpeg,
        ['-y', '-v', 'error', '-i', input, '-vf', filter,
         ...encoderArgs(codec, crf, fps, keySeconds), out],
        { stdio: 'inherit' }
      );
      bytes = statSync(out).size;
      used = crf;
      if (bytes <= limit) break;
    }
    if (bytes > limit) throw new Error(`${out} is still over ${limit} bytes (${share} of its full loop)`);
    lines.push(`${ext} ${(bytes / 1024).toFixed(0)} KB (CRF ${used})`);
  }
  console.log(`${base.replace(outDir, '')}: ${lines.join(', ')}, ${duration(`${base}.mp4`).toFixed(1)} s`);
}

// ONLY_PHONE=1 re-encodes just the phone-sized clips.
async function encode(segments, size, base, poster = false) {
  if (process.env.ONLY_PHONE && size !== PHONE) return;
  const fps = Math.min(...segments.map(s => sourceFps(s.src)));
  const lines = [];
  for (const [codec, ext] of [['vp9', 'webm'], ['h264', 'mp4']]) {
    const { bytes, crf } = run(segments, size, `${base}.${ext}`, codec, fps);
    lines.push(`${ext} ${(bytes / 1024).toFixed(0)} KB (CRF ${crf})`);
  }
  if (poster) {
    const inputs = segments.flatMap(s => ['-i', s.src]);
    await writePoster([...inputs, '-filter_complex', filterFor(segments, size, fps), '-map', '[v]'], `${base}.jpg`);
  }
  console.log(`${base.replace(outDir, '')}: ${lines.join(', ')}, ${duration(`${base}.mp4`).toFixed(1)} s`);
}

const seg = (src, start, length = CLIP) => {
  const available = duration(src) - start;
  return { src, start: Math.max(0, start), length: Math.min(length, available) };
};

const loopIds = {
  // mais: a pass down the real site, made by scripts/capture-chronolex.mjs
  iris: LAPTOP_LOOP,
  clipper: LAPTOP_LOOP,
};
const realIds = ['iris', 'clipper', 'pipeline-telegram'];
// Home loops cut from the live walkthrough (media-src/footage/<id>.mov) when it exists:
// seconds into it. Iris: lisbon-trip.jpg dragged, Convert wheel, Tools and Actions wheels,
// Metadata panel opening, so the laptop shows the real app before the demo opens.
// Clipper: the shelf open, Color and Link cards dragged onto the Launch pinboard, then that board.
const footageLoopStart = { iris: 5, clipper: 43 };
// Real clips that are not a demo loop: shown inside a demo, never replacing its loop
const realOnly = { 'pipeline-telegram': PHONE };
const done = [];

// 1. Casa clips. Watch mode plays each page's tour (casaTour, below). The home page's devices
// play one continuous pass down the whole product page, top to bottom, panned across the 2x
// banded capture (scripts/casa-tiles.mjs), not a screen recording: every frame is sharp, the
// motion is exactly even, and the store is not visited again. Each pass holds the top, eases
// down the page at a calm pace, holds the end, and loops.
const CASA_FPS = 30;
const CASA_HOLD = 1.5; // seconds at the top and at the bottom
const CASA_MOVE = 24; // seconds from the top to the bottom, the same for laptop and phone
const CASA_LIMIT = 4_194_304; // 4 MB: 27 s of scrolling text at 1920 px

async function casaPan(handle, kind, [w, h], base, poster = false) {
  if (process.env.ONLY_PHONE && kind !== 'mobile') return;
  const still = `${srcDir}casa/${handle}-${kind}-page.png`;
  mkdirSync(`${srcDir}casa/`, { recursive: true });
  await (await stitchTiles(handle, kind, w)).toFile(still);
  const pageHeight = (await sharp(still, { limitInputPixels: false }).metadata()).height;
  const max = Math.max(0, pageHeight - h);
  const total = CASA_HOLD * 2 + CASA_MOVE;
  // Eased (sine in-out) from 0 to max over CASA_MOVE, after CASA_HOLD
  const p = `min(max((t-${CASA_HOLD})/${CASA_MOVE},0),1)`;
  const y = `${max}*(1-cos(PI*${p}))/2`;
  const filter = `crop=${w}:${h}:0:'${y}',format=yuv420p`;
  const lines = [];
  for (const [codec, ext] of [['vp9', 'webm'], ['h264', 'mp4']]) {
    const out = `${base}.${ext}`;
    const tries = codec === 'vp9' ? [32, 34, 36, 38, 40] : [24, 26, 28, 30, 32];
    let done = null;
    for (const crf of tries) {
      // A 27 s pan only needs a keyframe at its start; 4 s GOPs keep the scrolling text sharper
      const enc = encoderArgs(codec, crf, CASA_FPS, 4);
      execFileSync(
        ffmpeg,
        ['-y', '-v', 'error', '-loop', '1', '-framerate', String(CASA_FPS), '-t', String(total),
         '-i', still, '-vf', filter, '-r', String(CASA_FPS), '-an', ...enc, out],
        { stdio: 'inherit' }
      );
      const bytes = statSync(out).size;
      if (bytes <= CASA_LIMIT) {
        done = { bytes, crf };
        break;
      }
      console.warn(`  ${out} is ${bytes} bytes at CRF ${crf}; retrying`);
    }
    if (!done) throw new Error(`${out} is still over ${CASA_LIMIT} bytes`);
    lines.push(`${ext} ${(done.bytes / 1024).toFixed(0)} KB (CRF ${done.crf})`);
  }
  if (poster) await writePoster(['-loop', '1', '-i', still, '-vf', filter], `${base}.jpg`);
  console.log(`${base.replace(outDir, '')}: ${lines.join(', ')}, ${duration(`${base}.mp4`).toFixed(1)} s, ${pageHeight} px page`);
}

// Watch mode's clip of a page: its tour (scripts/capture-casa-tours.mjs, a near-lossless
// master at the final size), under CASA_LIMIT. Laptop and phone tours of a page last the same.
const TOUR_KINDS = { desktop: LAPTOP_LOOP, mobile: PHONE };
function casaTour(handle, kind, base) {
  const master = `${srcDir}casa/${handle}-${kind}-tour.mp4`;
  if (!existsSync(master)) {
    console.warn(`missing ${master.replace(srcDir, 'media-src/')}: run scripts/capture-casa-tours.mjs`);
    return;
  }
  const [w, h] = TOUR_KINDS[kind];
  const input = ['-y', '-v', 'error', '-i', master, '-vf', `scale=${w}:${h}:flags=lanczos,format=yuv420p`, '-r', String(CASA_FPS)];
  const lines = [];
  for (const [codec, ext] of [['vp9', 'webm'], ['h264', 'mp4']]) {
    const out = `${base}.${ext}`;
    // Quality first (as the passes); a page of detailed photos can still be over the limit at
    // the last step, and is then encoded in two passes to just under it instead
    const tries = codec === 'vp9' ? [32, 34, 36, 38] : [24, 26, 28, 30];
    let done = null;
    for (const crf of tries) {
      execFileSync(ffmpeg, [...input, ...encoderArgs(codec, crf, CASA_FPS, 4), out], { stdio: 'inherit' });
      const bytes = statSync(out).size;
      if (bytes <= CASA_LIMIT) {
        done = { bytes, how: `CRF ${crf}` };
        break;
      }
      console.warn(`  ${out} is ${bytes} bytes at CRF ${crf}; retrying`);
    }
    for (const share of done ? [] : [0.93, 0.85]) {
      const kbps = Math.floor((CASA_LIMIT * share * 8) / duration(master) / 1000);
      const rate = ['-b:v', `${kbps}k`, ...(codec === 'vp9' ? ['-minrate', '0', '-maxrate', `${kbps * 2}k`] : [])];
      // The codec settings without their quality target (-crf, and VP9's -b:v 0)
      const args = [];
      const withQuality = encoderArgs(codec, 0, CASA_FPS, 4);
      for (let i = 0; i < withQuality.length; i++) {
        if (withQuality[i] === '-crf' || withQuality[i] === '-b:v') i++;
        else args.push(withQuality[i]);
      }
      const log = `${srcDir}casa/${handle}-${kind}-${codec}-2pass`;
      execFileSync(ffmpeg, [...input, ...args, ...rate, '-pass', '1', '-passlogfile', log, '-f', 'null', '/dev/null'], { stdio: 'inherit' });
      execFileSync(ffmpeg, [...input, ...args, ...rate, '-pass', '2', '-passlogfile', log, out], { stdio: 'inherit' });
      const bytes = statSync(out).size;
      if (bytes <= CASA_LIMIT) done = { bytes, how: `2-pass ${kbps} kbps` };
      if (done) break;
    }
    if (!done) throw new Error(`${out} is still over ${CASA_LIMIT} bytes`);
    lines.push(`${ext} ${(done.bytes / 1024).toFixed(0)} KB (${done.how})`);
  }
  console.log(`${base.replace(outDir, '')}: ${lines.join(', ')}, ${duration(`${base}.mp4`).toFixed(1)} s`);
}

// The phone copies, step 4: run after every step that may have rewritten a loop
function encodeSmallLoops(filter = () => true) {
  for (const base of smallLoopBases.filter(filter)) {
    const input = `${outDir}${base}.mp4`;
    if (!existsSync(input)) {
      console.warn(`missing ${input}`);
      continue;
    }
    encodeSmall(input, smallLoopSize(base), `${outDir}${smallLoopPath(base)}`, smallLoopSharpen[base], smallLoopShare(base));
  }
}
// SMALL_ONLY=1 makes just the phone copies, from the loops already in public/media/ (run it
// after scripts/capture-chronolex.mjs or capture-pipeline-laptop.mjs rewrites a loop; ONLY=mais
// limits it to those loops)
if (process.env.SMALL_ONLY) {
  encodeSmallLoops(base => !only || only.includes(base));
  process.exit(0);
}

const casaTiles = readTiles();
const onlyHandles = process.env.HANDLES ? process.env.HANDLES.split(',') : null;
for (const [handle] of only ? [] : casaHandles) {
  if (onlyHandles && !onlyHandles.includes(handle)) continue;
  // Watch mode: each page's own tour
  for (const kind of ['desktop', 'mobile']) {
    if (!process.env.LOOPS_ONLY) casaTour(handle, kind, `${outDir}casa/${handle}-${kind}`);
  }
}

// TOURS_ONLY=1 stops after Watch mode's clips
if (process.env.TOURS_ONLY) process.exit(0);

// 2. The home page's laptop and phone: each product page the whole way down, one after
// another (app/media.js plays them as a playlist, back to the first after the last).
// The first page keeps its old names (casa-laptop / casa-phone) and is the poster;
// the others go to casa-home/. HANDLES=... limits which pages are made.
mkdirSync(`${outDir}casa-home/`, { recursive: true });
for (const [[handle], pageIndex] of casaHandles.map((entry, i) => [entry, i])) {
  if (only) break;
  if (onlyHandles && !onlyHandles.includes(handle)) continue;
  for (const [device, kind, size] of [['laptop', 'desktop', LAPTOP_LOOP], ['phone', 'mobile', PHONE]]) {
    if (!casaTiles[handle]?.[kind]?.length) {
      console.warn(`skipping ${handle} ${device}: no tiles`);
      continue;
    }
    const base = pageIndex === 0 ? `${outDir}casa-${device}` : `${outDir}casa-home/${handle}-${device}`;
    await casaPan(handle, kind, size, base, pageIndex === 0);
  }
}

if (process.env.ONLY_CASA) {
  encodeSmallLoops(base => base.startsWith('casa'));
  process.exit(0);
}

// 3. Demo loops, and Roy's real clips where they exist
const real = [];
for (const [id, size] of Object.entries(loopIds)) {
  if (only && !only.includes(id)) continue;
  const footage = `${srcDir}footage/${id}.mov`;
  if (id in footageLoopStart && existsSync(footage)) {
    await encode([seg(footage, footageLoopStart[id], 11.5)], size, `${outDir}${id}`, true);
    continue;
  }
  const mov = `${srcDir}${id}-real.mov`;
  if (realIds.includes(id) && existsSync(mov)) {
    if (!only) await encode([seg(mov, 0)], LAPTOP, `${outDir}${id}-real`, true);
    // The whole recording, so the loop plays through to its end (check-media allows 8-12 s)
    await encode([seg(mov, 0, 12)], size, `${outDir}${id}`, true);
    // The demo player's clip (app/demos/iris/footage.js): the recording at its own 2x size
    const [w, h] = execFileSync(
      ffprobe,
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', mov],
      { encoding: 'utf8' }
    )
      .trim()
      .split('x')
      .map(Number);
    await encode([seg(mov, 0, 12)], [w, h], `${outDir}${id}-footage`, true);
    real.push(id);
    continue;
  }
  // capture-loops.mjs writes a lossless .mkv; older captures are Playwright .webm
  const src = [`${srcDir}${id}.mkv`, `${srcDir}${id}.webm`].find(existsSync);
  if (!src) {
    console.warn(`missing ${srcDir}${id}.mkv`);
    continue;
  }
  await encode([seg(src, loopOffsets[id] ?? 1)], size, `${outDir}${id}`, true);
}
for (const [id, size] of Object.entries(realOnly)) {
  if (only && !only.includes(id)) continue;
  const mov = `${srcDir}${id}-real.mov`;
  if (!existsSync(mov)) continue;
  await encode([seg(mov, 0)], size, `${outDir}${id}-real`, true);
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

// 4. Phone copies of the home page's laptop loops, Casa's playlist pages included
// (app/media.js, small; played at phone widths, app/components/model/screen-video.js).
encodeSmallLoops(base => !only || only.includes(base));

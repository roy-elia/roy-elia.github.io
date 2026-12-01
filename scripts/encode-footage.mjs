// Encodes the Iris and Clipper screen recordings (media-src/footage/<id>.mov: live takes of the real apps on a
// clean desktop, trimmed; Iris's cropped to the top-left 2560×1600) for the demo player. The player streams them as short parts, so each file stays under
// 3 MB at a sharp bitrate and only the part on screen downloads. Parts break at every chapter start, and long
// chapters break again so no part runs over MAX_PART seconds.
// Writes public/media/footage/<id>-<n>.webm (VP9) and .mp4 (H.264), and app/demos/iris/footage-parts.json.
// H.264 comes from libx264 when the ffmpeg has it, else from macOS VideoToolbox. Set FFMPEG_DIR to pick a build.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const srcDir = `${root}media-src/footage/`;
const outDir = `${root}public/media/footage/`;
const partsFile = `${root}app/demos/iris/footage-parts.json`;
// 3 MB: at 1.5 MB the VP9 parts came out near 100 kbps and the small UI text smeared
const LIMIT = 3_145_728;
// Per clip: Clipper plays at the recording's own 2880 px (Retina laptops show it near 1:1); Iris stays 1920
const WIDTHS = { clipper: 2880, iris: 1920 };
const FPS = 30;
const MAX_PART = 10.5;

// Chapter starts, in seconds: the same numbers as the chapters in clipper-demo.jsx and iris-demo.jsx.
const walkthroughs = {
  clipper: { starts: [0, 6.5, 11.5, 25.5, 40.0, 56.0, 66.0], end: 75.0 },
  iris: { starts: [0, 9.5, 17.0, 29.5, 40.0], end: 53.5 },
};

const dir = (process.env.FFMPEG_DIR ?? '').replace(/([^/])$/, '$1/');
const ffmpeg = `${dir}ffmpeg`;
const encoders = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
if (!encoders.includes('libvpx-vp9')) throw new Error(`${ffmpeg} has no libvpx-vp9; set FFMPEG_DIR`);
const x264 = encoders.includes('libx264 ');

export function splitParts(starts, end, max = MAX_PART) {
  const bounds = [...starts, end];
  const parts = [];
  for (let i = 0; i < starts.length; i++) {
    const length = bounds[i + 1] - bounds[i];
    const pieces = Math.ceil(length / max);
    for (let k = 0; k < pieces; k++) {
      parts.push(Math.round((bounds[i] + (length * k) / pieces) * 10) / 10);
    }
  }
  return parts.map((start, i) => ({ start, duration: Math.round(((parts[i + 1] ?? end) - start) * 10) / 10 }));
}

const ffArgs = args => ['-nostdin', '-v', 'error', '-y', ...args];
const size = file => statSync(file).size;

async function fit(file, attempt) {
  for (let step = 0; step < 6; step++) {
    await attempt(step);
    if (size(file) < LIMIT) return;
  }
  throw new Error(`${file} stays over ${LIMIT} bytes`);
}

async function encodePart(mov, part, base, width) {
  const input = ['-ss', String(part.start), '-t', String(part.duration), '-i', mov,
    '-vf', `scale=${width}:-2:flags=lanczos,fps=${FPS}`, '-an'];
  // Aim at 92% of the limit; step down if a part still lands over it.
  const budget = (LIMIT * 8 * 0.92) / part.duration;
  await fit(`${base}.mp4`, step =>
    run(ffmpeg, ffArgs([...input,
      ...(x264
        ? ['-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', String(18 + step * 2), '-maxrate', `${Math.round(budget)}`, '-bufsize', `${Math.round(budget * 2)}`]
        : ['-c:v', 'h264_videotoolbox', '-b:v', `${Math.round(Math.min(budget, 2_400_000) * 0.85 ** step)}`]),
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${base}.mp4`]))
  );
  await fit(`${base}.webm`, step =>
    run(ffmpeg, ffArgs([...input, '-c:v', 'libvpx-vp9', '-crf', String(28 + step * 3), '-b:v', '0',
      '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-tile-columns', '2', `${base}.webm`]))
  );
}

mkdirSync(outDir, { recursive: true });
const manifest = {};
// ONLY=clipper re-encodes just that walkthrough; the others keep their parts
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const previous = existsSync(partsFile) ? JSON.parse(readFileSync(partsFile, 'utf8')) : {};
for (const [id, { starts, end }] of Object.entries(walkthroughs)) {
  if (only && !only.includes(id)) {
    if (previous[id]) manifest[id] = previous[id];
    continue;
  }
  const mov = `${srcDir}${id}.mov`;
  if (!existsSync(mov)) throw new Error(`missing ${mov}`);
  const parts = splitParts(starts, end);
  const queue = parts.map((part, i) => async () => {
    const base = `${outDir}${id}-${i + 1}`;
    await encodePart(mov, part, base, WIDTHS[id]);
    console.log(`${id} ${i + 1}: ${part.start}s +${part.duration}s  mp4 ${(size(`${base}.mp4`) / 1e3).toFixed(0)} KB  webm ${(size(`${base}.webm`) / 1e3).toFixed(0)} KB`);
  });
  // A few parts at a time: VP9 is slow, and one encode leaves most cores idle
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) await queue.shift()();
  });
  await Promise.all(workers);
  manifest[id] = parts.map((part, i) => ({
    ...part,
    webm: `/media/footage/${id}-${i + 1}.webm`,
    mp4: `/media/footage/${id}-${i + 1}.mp4`,
  }));
}
writeFileSync(partsFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${partsFile.replace(root, '')}`);

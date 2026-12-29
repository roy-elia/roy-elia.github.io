// Joins a film's drawn parts (render.mjs) with its sound (sound.py) into the site's files:
// public/media/films/<film>.mp4, .webm, and a phone-sized -small copy of each.
//
//   node scripts/films/encode.mjs iris
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ffmpeg } from '../ffmpeg-bin.mjs';

const run = promisify(execFile);
const film = process.argv[2] ?? 'iris';
const from = fileURLToPath(new URL(`../../media-src/films/${film}/`, import.meta.url));
const to = fileURLToPath(new URL('../../public/media/films/', import.meta.url));
mkdirSync(to, { recursive: true });

const parts = readdirSync(from)
  .filter(name => /^picture-[\d.]+\.mp4$/.test(name))
  .sort((a, b) => parseFloat(a.slice(8)) - parseFloat(b.slice(8)));
writeFileSync(`${from}parts.txt`, parts.map(name => `file '${name}'`).join('\n'));
const input = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${from}parts.txt`, '-i', `${from}sound.wav`, '-map', '0:v', '-map', '1:a'];

// -16 LUFS, the usual level for speech on the web, measured first so it stays one even gain
const measure = await run(ffmpeg, ['-hide_banner', '-i', `${from}sound.wav`, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
const seen = JSON.parse(measure.stderr.slice(measure.stderr.lastIndexOf('{'), measure.stderr.lastIndexOf('}') + 1));
const level = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${seen.input_i}:measured_TP=${seen.input_tp}:measured_LRA=${seen.input_lra}:measured_thresh=${seen.input_thresh}:offset=${seen.target_offset}:linear=true`;

const h264 = (crf, extra = []) => ['-c:v', 'libx264', '-crf', crf, '-preset', 'slow', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-g', '90', ...extra, '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart'];
const vp9 = crf => ['-c:v', 'libvpx-vp9', '-crf', crf, '-b:v', '0', '-row-mt', '1', '-tile-columns', '2', '-cpu-used', '3', '-pix_fmt', 'yuv420p', '-g', '90', '-c:a', 'libopus', '-b:a', '96k', '-ar', '48000'];
const small = ['-vf', 'scale=1120:700:flags=lanczos'];
await Promise.all(
  [
    [`${film}.mp4`, h264('21')],
    [`${film}-small.mp4`, [...small, ...h264('23')]],
    [`${film}.webm`, vp9('33')],
    [`${film}-small.webm`, [...small, ...vp9('35')]],
  ].map(async ([name, options]) => {
    await run(ffmpeg, [...input, '-af', level, ...options, `${to}${name}`]);
    console.log(`${name}: ${(statSync(to + name).size / 1e6).toFixed(1)} MB`);
  })
);

// Draws a demo film (scripts/films/<film>/scene.js) frame by frame in Chrome.
//
//   node scripts/films/render.mjs iris stills 1.4,6.5,12     media-src/films/iris/stills/<time>.jpg
//   node scripts/films/render.mjs iris video [from] [to]     media-src/films/iris/picture.mp4 (or -<from>.mp4)
//
// WIDTH (1920), FPS (30), PASSES (12 per frame: smoother blur, slower). Uses the Mac's Chrome and its GPU.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { ffmpeg } from '../ffmpeg-bin.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const [film = 'iris', mode = 'stills', a, b] = process.argv.slice(2);
const width = Number(process.env.WIDTH || 1920);
const fps = Number(process.env.FPS || 30);
const passes = Number(process.env.PASSES || 12);
const dir = `${root}media-src/films/${film}/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.jsx': 'text/plain', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };

let onFrame;
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (request.method === 'POST' && path.startsWith('/frame/')) {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', async () => {
      await onFrame(path.slice(7), Buffer.concat(chunks));
      response.end();
    });
    return;
  }
  const file = root + normalize(path).replace(/^\/+/, '');
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return (path !== '/favicon.ico' && console.log(`  missing: ${path}`), response.writeHead(404).end());
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', message => ['error', 'warning'].includes(message.type()) && console.log(`  page: ${message.text().slice(0, 400)}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/scripts/films/film.html?film=${film}&width=${width}&passes=${passes}`);
  // Ready, or the first error, whichever comes first
  await Promise.race([
    page.waitForFunction(() => window.demoFilm, null, { timeout: 60000 }),
    page.waitForEvent('pageerror', { timeout: 60000 }).then(error => Promise.reject(error)),
  ]);
  const started = Date.now();
  if (mode === 'stills') {
    mkdirSync(`${dir}stills`, { recursive: true });
    onFrame = (name, data) => writeFileSync(`${dir}stills/${name}.jpg`, data);
    const times = a.split(',').map(Number);
    for (const t of times) await page.evaluate(([t, fps]) => window.demoFilm.frame(t, fps, t.toFixed(2).padStart(5, '0')), [t, fps]);
    console.log(`${times.length} stills, ${Math.round((Date.now() - started) / times.length)} ms each`);
  } else {
    const from = Number(a ?? 0);
    const to = Number(b ?? (await page.evaluate(() => window.demoFilm.duration)));
    const out = `${dir}picture${a == null ? '' : `-${from}`}.mp4`;
    const encoder = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', `${fps}`, '-i', '-', '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    onFrame = (_, data) => new Promise(resolve => (encoder.stdin.write(data) ? resolve() : encoder.stdin.once('drain', resolve)));
    const [first, last] = [Math.round(from * fps), Math.round(to * fps)];
    for (let i = first; i < last; i++) {
      await page.evaluate(([t, fps]) => window.demoFilm.frame(t, fps, 'f'), [i / fps, fps]);
      if ((i - first) % (fps * 5) === 0) console.log(`${(i / fps).toFixed(1)} s drawn, ${Math.round((Date.now() - started) / 1000)} s spent`);
    }
    encoder.stdin.end();
    await new Promise(resolve => encoder.on('close', resolve));
    console.log(`${out}: ${last - first} frames in ${Math.round((Date.now() - started) / 1000)} s`);
  }
} catch (error) {
  console.log(error.message);
  failed = true;
} finally {
  await browser.close();
  server.close();
}
process.exitCode = failed ? 1 : 0;

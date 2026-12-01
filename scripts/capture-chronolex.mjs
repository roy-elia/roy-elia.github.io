// The Chronolex home loop and the live demo's loading still, both from the real site.
//
// 1. A full-page capture of https://mais-frontend-psi.vercel.app laid out at 1024 px (the
//    width the live demo frames it at, app/demos/mais/mais-viewer.jsx) and drawn at 1.875x,
//    so the page is exactly 1920 px wide: the home laptop loop's size, no scaling.
// 2. public/media/mais.{webm,mp4,jpg}: one calm pass down the whole page, top to bottom,
//    panned across that capture like the Casa loops (scripts/encode-media.mjs, casaPan):
//    every frame is sharp and the motion is exactly even.
// 3. public/media/mais-live.jpg: the top of the page at 1024 x 640, 2x, shown in the live
//    demo's screen until the real site has loaded.
//
// Run: node scripts/capture-chronolex.mjs   (SKIP_CAPTURE=1 re-encodes the last capture)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const URL_LIVE = 'https://mais-frontend-psi.vercel.app/';
const srcDir = fileURLToPath(new URL('../media-src/', import.meta.url));
const outDir = fileURLToPath(new URL('../public/media/', import.meta.url));
const still = `${srcDir}mais-page.png`;
const LAYOUT = [1024, 640];
const LOOP = [1920, 1200];
const SCALE = LOOP[0] / LAYOUT[0]; // 1.875
const FPS = 30;
const HOLD = 1.5; // seconds at the top and at the bottom
const MOVE = 21; // seconds from top to bottom
const LIMIT = 4_194_304; // 4 MB, as the Casa passes (scripts/check-media.mjs)

// Homebrew's ffmpeg may be broken; Iris ships one with libvpx and VideoToolbox H.264
function findFfmpeg() {
  for (const dir of [process.env.FFMPEG_DIR, '/opt/homebrew/bin', '/usr/local/bin', '/Applications/Iris.app/Contents/Helpers']) {
    if (!dir) continue;
    try {
      const encoders = execFileSync(`${dir}/ffmpeg`, ['-hide_banner', '-encoders'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      if (!encoders.includes('libvpx-vp9')) continue;
      return { ffmpeg: `${dir}/ffmpeg`, x264: encoders.includes('libx264 ') };
    } catch {
      // Not here or no libvpx: try the next one
    }
  }
  throw new Error('No ffmpeg with libvpx-vp9 found. Set FFMPEG_DIR.');
}

async function capture() {
  mkdirSync(srcDir, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: LAYOUT[0], height: LAYOUT[1] },
    deviceScaleFactor: SCALE,
    colorScheme: 'light',
  });
  const page = await context.newPage();
  await page.goto(URL_LIVE, { waitUntil: 'networkidle' });
  // Entrance animations run as sections scroll in: walk the page once so all have played
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 400) {
    await page.evaluate(top => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1500);
  // The fixed navbar would be stamped once at the top of a full-page shot; keep it there
  // and drop scroll-linked effects so the capture reads as one page.
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  await page.screenshot({ path: still, fullPage: true });
  await sharp(await page.screenshot({ type: 'png' }))
    .resize(LAYOUT[0] * 2, LAYOUT[1] * 2)
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(`${outDir}mais-live.jpg`);
  await browser.close();
}

function encode() {
  const { ffmpeg, x264 } = findFfmpeg();
  return sharp(still, { limitInputPixels: false })
    .metadata()
    .then(({ width, height }) => {
      if (width !== LOOP[0]) throw new Error(`capture is ${width} px wide, expected ${LOOP[0]}`);
      const [w, h] = LOOP;
      const max = Math.max(0, height - h);
      const total = HOLD * 2 + MOVE;
      // Eased (sine in-out) from 0 to max over MOVE, after HOLD
      const p = `min(max((t-${HOLD})/${MOVE},0),1)`;
      const filter = `crop=${w}:${h}:0:'${max}*(1-cos(PI*${p}))/2',format=yuv420p`;
      const input = ['-y', '-v', 'error', '-loop', '1', '-framerate', String(FPS), '-t', String(total), '-i', still, '-vf', filter, '-r', String(FPS), '-an'];
      const gop = ['-g', String(FPS * 4)];
      const vp9 = crf => ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-tile-columns', '2', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', ...gop];
      const h264 = step =>
        x264
          ? ['-c:v', 'libx264', '-crf', String(24 + step * 2), '-preset', 'slow', '-tune', 'animation', '-pix_fmt', 'yuv420p', ...gop, '-movflags', '+faststart']
          : ['-c:v', 'h264_videotoolbox', '-b:v', String(Math.round(1_350_000 * 0.85 ** step)), '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...gop, '-movflags', '+faststart'];
      for (const [ext, args] of [['webm', i => vp9(32 + i * 2)], ['mp4', h264]]) {
        const out = `${outDir}mais.${ext}`;
        let ok = false;
        for (let i = 0; i < 5 && !ok; i++) {
          execFileSync(ffmpeg, [...input, ...args(i), out], { stdio: 'inherit' });
          ok = statSync(out).size <= LIMIT;
        }
        if (!ok) throw new Error(`${out} is over ${LIMIT} bytes`);
        console.log(`mais.${ext}: ${(statSync(out).size / 1024).toFixed(0)} KB, ${total} s, ${height} px page`);
      }
      // Poster: the first frame, full size
      return sharp(still, { limitInputPixels: false })
        .extract({ left: 0, top: 0, width: w, height: h })
        .jpeg({ quality: 85, chromaSubsampling: '4:4:4', mozjpeg: true })
        .toFile(`${outDir}mais.jpg`);
    });
}

if (!process.env.SKIP_CAPTURE || !existsSync(still)) await capture();
await encode();
console.log('done');

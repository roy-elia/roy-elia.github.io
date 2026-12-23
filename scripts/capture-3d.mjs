// Records the real 3D scenes for browsers that can't run WebGL (GPU-blocklisted work
// laptops, remote browser isolation, VMs): the intro sphere as a seamless loop per theme,
// and each project's device reveal. Renders on software WebGL, steps the page's clock one
// frame at a time and reads every frame off the canvas with its transparency, so the
// recordings sit on any background.
//
// Writes public/media/3d/*.webm (VP9 with alpha), *.webp posters (Safari plays no
// transparent WebM) and app/routes/home/recorded-3d.json.
//
//   npm run media:3d            builds the site first
//   SKIP_BUILD=1 ONLY=sphere-light,project-2 npm run media:3d
//
// A take already in public/media/3d is kept; REDO=1 records every take again.
import { spawn, execSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { launchOptions } from './casa-tiles.mjs';
import { ffmpeg } from './ffmpeg-bin.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const framesRoot = fileURLToPath(new URL('../media-src/3d/', import.meta.url));
const outDir = fileURLToPath(new URL('../public/media/3d/', import.meta.url));
const manifestPath = fileURLToPath(
  new URL('../app/routes/home/recorded-3d.json', import.meta.url)
);
const port = process.env.CAPTURE_PORT || '4996';
const origin = `http://localhost:${port}`;
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const wanted = name =>
  (!only || only.includes(name)) &&
  (process.env.REDO || !existsSync(`${outDir}${name}.webm`));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// The sphere, in world units around its centre: what any layout can show of it. Its top
// is the canvas's top edge on a phone (16.5 above the centre there), its bottom the
// canvas's bottom on a wide screen (42.5 below), its left its widest bulge, and its
// right the window's edge on a 21:9 screen (26 right of the centre).
const SPHERE = { camera: { fov: 54, z: 52 }, at: { x: 22, y: 16 } };
const CROP = { left: 46, right: 30, top: 16.5, bottom: 42.5 };
const SPHERE_FPS = 30;
const LOOP_SECONDS = 10;
// The loop's last seconds are blended into its first, so it never jumps
const BLEND_SECONDS = 2;
// Pixels per world unit: the live canvas draws ~22 on a 900 px tall window (it renders
// at 1x), ~24 on a 1080p laptop at 125%. Rendered a quarter larger, then scaled down.
const SPHERE_SCALE = 24;
const SPHERE_SUPERSAMPLE = 1.25;
// Page backgrounds (theme.js), as sRGB 0-1, and the light theme's canvas opacity
// (displacement-sphere.module.css)
const PAGE = { light: 242 / 255, dark: 17 / 255 };
const LIGHT_OPACITY = 0.45;

const DEVICE_FPS = 30;
const DEVICE_SECONDS = 3.6;
// Widest recording of a device scene: the full canvas of the widest at 1440 px, 2x
const DEVICE_MAX_WIDTH = 1900;

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {}
    await pause(500);
  }
  throw new Error(`Server did not start on ${origin}`);
}

// Every WebGL context keeps its last frame, so it can be read back after the frame ends
function preserveFrames() {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (/webgl/.test(type)) options = { ...options, preserveDrawingBuffer: true };
    return getContext.call(this, type, options);
  };
}

async function newPage(browser, { theme, viewport, deviceScaleFactor = 1, sphere }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    reducedMotion: 'no-preference',
  });
  // No screen recordings: the screens keep their stills, the same in every take
  await context.route(/\/media\/.*\.(mp4|webm)(\?|$)/, route => route.abort());
  await context.addInitScript(preserveFrames);
  await context.addInitScript(
    ([theme, sphere]) => {
      localStorage.setItem('theme-choice', theme);
      // This browser renders in software, so the site would show the recordings it's
      // making (utils/render-tier): keep the live scenes, as the e2e tests do
      localStorage.setItem('3d', 'live');
      if (sphere) window.__captureSphere = sphere;
    },
    [theme, sphere ?? null]
  );
  const page = await context.newPage();
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type()))
      console.log(`  page: ${message.text()}`);
  });
  await page.clock.install();
  return page;
}

// Reads a canvas's frame as PNG bytes, cropped in the page so less crosses the wire
async function grab(page, selector, crop) {
  const data = await page.evaluate(
    ([selector, crop]) => {
      const source = document.querySelector(selector);
      const {
        x = 0,
        y = 0,
        width = source.width,
        height = source.height,
        outWidth = width,
        outHeight = height,
      } = crop ?? {};
      const out = document.createElement('canvas');
      out.width = outWidth;
      out.height = outHeight;
      const context = out.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, x, y, width, height, 0, 0, outWidth, outHeight);
      return out.toDataURL('image/png').split(',')[1];
    },
    [selector, crop]
  );
  return Buffer.from(data, 'base64');
}

async function canvasHasPixels(page, selector) {
  return page.evaluate(selector => {
    const source = document.querySelector(selector);
    if (!source || !source.width) return false;
    const probe = document.createElement('canvas');
    probe.width = 64;
    probe.height = 64;
    const context = probe.getContext('2d');
    context.drawImage(source, 0, 0, 64, 64);
    const { data } = context.getImageData(0, 0, 64, 64);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
    return false;
  }, selector);
}

// Freezes the page's time a little ahead of now. A busy page's clock can run past the
// time read a moment earlier ("Cannot fast-forward to the past"): aim further ahead.
async function pauseClock(page) {
  for (let ahead = 500; ; ahead *= 2) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + ahead);
      return;
    } catch (error) {
      if (ahead > 16000 || !/past/.test(error.message)) throw error;
    }
  }
}

// The sphere is opaque: each frame baked onto mid-grey, which the page's hard-light
// blend leaves as the page itself, so it plays as ordinary video. Transparent VP9 decodes
// two streams and composites every frame, which a machine without a GPU (the only one
// that sees this) did slowly; and Safari draws VP9 alpha on black. Hard-light darkens
// below grey and lightens above it, so the sphere's shadows and highlights both survive
// (multiply or screen alone lose one): v solves hardLight(page, v) = the canvas composited
// over the page, per channel in sRGB, as the browser blends.
async function bake(dir, frames, theme) {
  const P = PAGE[theme];
  const opacity = theme === 'light' ? LIGHT_OPACITY : 1;
  for (let i = 0; i < frames; i++) {
    const n = String(i).padStart(4, '0');
    const { data, info } = await sharp(`${dir}f${n}.png`)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const out = Buffer.alloc(info.width * info.height * 3);
    for (let p = 0, o = 0; p < data.length; p += 4, o += 3) {
      const k = (data[p + 3] / 255) * opacity;
      for (let c = 0; c < 3; c++) {
        const target = P + k * (data[p + c] / 255 - P);
        // At or below the page: multiply by 2v. Above it: screen with 2v - 1.
        const v = target <= P ? target / (2 * P) : 0.5 + (0.5 * (target - P)) / (1 - P);
        out[o + c] = Math.round(Math.min(1, Math.max(0, v)) * 255);
      }
    }
    await sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } })
      .png({ compressionLevel: 1 })
      .toFile(`${dir}b${n}.png`);
  }
}

function encodeSphere(name, dir, fps) {
  const input = [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(fps),
    '-i',
    `${dir}b%04d.png`,
  ];
  execFileSync(ffmpeg, [
    ...input,
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-movflags',
    '+faststart',
    '-an',
    `${outDir}${name}.mp4`,
  ]);
  execFileSync(ffmpeg, [
    ...input,
    '-c:v',
    'libvpx-vp9',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    '0',
    '-crf',
    '28',
    '-row-mt',
    '1',
    '-deadline',
    'good',
    '-cpu-used',
    '1',
    '-an',
    `${outDir}${name}.webm`,
  ]);
}

function encode(name, dir, fps, { loop = false } = {}) {
  const webm = `${outDir}${name}.webm`;
  // VP9 keeps the alpha channel; auto-alt-ref must be off for it
  execFileSync(ffmpeg, [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(fps),
    '-i',
    `${dir}f%04d.png`,
    '-c:v',
    'libvpx-vp9',
    '-pix_fmt',
    'yuva420p',
    '-b:v',
    '0',
    '-crf',
    loop ? '30' : '24',
    '-row-mt',
    '1',
    '-deadline',
    'good',
    '-cpu-used',
    '2',
    '-auto-alt-ref',
    '0',
    '-an',
    webm,
  ]);
  return webm;
}

async function poster(name, file) {
  await sharp(file)
    .webp({ quality: 90, alphaQuality: 95 })
    .toFile(`${outDir}${name}.webp`);
}

// Seamless loop: frame i of the first BLEND frames becomes a mix of the take's frame
// LOOP + i (fading out) and frame i (fading in), so the loop's end runs straight into
// its start
async function blendLoop(dir, loopFrames, blendFrames) {
  for (let i = 0; i < blendFrames; i++) {
    const t = (i + 1) / (blendFrames + 1);
    const [a, b] = await Promise.all(
      [loopFrames + i, i].map(n =>
        sharp(`${dir}raw${String(n).padStart(4, '0')}.png`)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true })
      )
    );
    const { width, height } = a.info;
    const out = Buffer.alloc(a.data.length);
    for (let p = 0; p < out.length; p += 4) {
      // Mixed premultiplied, so a pixel opaque in one frame and clear in the other fades
      // without a dark or light fringe
      const aa = (a.data[p + 3] / 255) * (1 - t);
      const ba = (b.data[p + 3] / 255) * t;
      const alpha = aa + ba;
      for (let c = 0; c < 3; c++) {
        out[p + c] = alpha
          ? Math.round((a.data[p + c] * aa + b.data[p + c] * ba) / alpha)
          : 0;
      }
      out[p + 3] = Math.round(alpha * 255);
    }
    await sharp(out, { raw: { width, height, channels: 4 } })
      .png()
      .toFile(`${dir}f${String(i).padStart(4, '0')}.png`);
  }
  for (let i = blendFrames; i < loopFrames; i++) {
    const from = `${dir}raw${String(i).padStart(4, '0')}.png`;
    execSync(`mv "${from}" "${dir}f${String(i).padStart(4, '0')}.png"`);
  }
}

async function captureSphere(browser, theme) {
  const name = `sphere-${theme}`;
  const dir = `${framesRoot}${name}/`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  // A wider view from the same camera: the same picture, with room around the sphere
  const halfHeight = Math.max(SPHERE.at.y + CROP.top, CROP.bottom - SPHERE.at.y);
  const halfWidth = Math.max(SPHERE.at.x + CROP.right, CROP.left - SPHERE.at.x);
  const fov = (2 * Math.atan(halfHeight / SPHERE.camera.z) * 180) / Math.PI;
  // The canvas is 1.3 window heights tall (displacement-sphere.jsx)
  const canvasHeight = Math.round(2 * halfHeight * SPHERE_SCALE * SPHERE_SUPERSAMPLE);
  const unit = canvasHeight / (2 * halfHeight);
  const viewport = {
    width: Math.round(2 * halfWidth * unit),
    height: Math.round(canvasHeight / 1.3),
  };
  const page = await newPage(browser, { theme, viewport, sphere: { fov } });
  await page.goto(origin, { waitUntil: 'load' });
  const selector = '#intro canvas';
  await page.waitForSelector(selector, { timeout: 60_000 });
  await page.waitForFunction(s => document.querySelector(s)?.width > 0, selector, {
    timeout: 60_000,
  });
  for (let i = 0; i < 120 && !(await canvasHasPixels(page, selector)); i++)
    await pause(500);
  await pauseClock(page);

  const size = await page.evaluate(s => {
    const c = document.querySelector(s);
    return { width: c.width, height: c.height };
  }, selector);
  const u = size.height / (2 * halfHeight);
  const centre = {
    x: size.width / 2 + SPHERE.at.x * u,
    y: size.height / 2 - SPHERE.at.y * u,
  };
  const crop = {
    x: Math.round(centre.x - CROP.left * u),
    y: Math.round(centre.y - CROP.top * u),
    width: Math.round((CROP.left + CROP.right) * u),
    height: Math.round((CROP.top + CROP.bottom) * u),
  };
  crop.outWidth = Math.round(((CROP.left + CROP.right) * SPHERE_SCALE) / 2) * 2;
  crop.outHeight = Math.round(((CROP.top + CROP.bottom) * SPHERE_SCALE) / 2) * 2;
  console.log(
    `${name}: canvas ${size.width}x${size.height}, fov ${fov.toFixed(1)}, crop`,
    crop
  );

  const loopFrames = LOOP_SECONDS * SPHERE_FPS;
  const blendFrames = BLEND_SECONDS * SPHERE_FPS;
  for (let i = 0; i < loopFrames + blendFrames; i++) {
    await page.clock.runFor(1000 / SPHERE_FPS);
    writeFileSync(
      `${dir}raw${String(i).padStart(4, '0')}.png`,
      await grab(page, selector, crop)
    );
    if (i % 48 === 0) console.log(`  ${name} ${i}/${loopFrames + blendFrames}`);
  }
  await page.context().close();

  await blendLoop(dir, loopFrames, blendFrames);
  await bake(dir, loopFrames, theme);
  encodeSphere(name, dir, SPHERE_FPS);
  await sharp(`${dir}b0000.png`).webp({ quality: 88 }).toFile(`${outDir}${name}.webp`);
  return { width: crop.outWidth, height: crop.outHeight };
}

async function captureDevice(browser, sectionId) {
  const dir = `${framesRoot}${sectionId}/`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await newPage(browser, {
    theme: 'dark',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  await page.goto(origin, { waitUntil: 'load' });
  const section = `#${sectionId}`;
  const selector = `${section} canvas`;
  await page.waitForSelector(section, { state: 'attached', timeout: 60_000 });

  // Just below the fold: near enough to load the scene, not yet in view to reveal it
  // At least a pixel down: scenes start loading on the page's first scroll
  await page.evaluate(id => {
    const top = document.getElementById(id).getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, Math.max(1, top - window.innerHeight * 1.15));
  }, sectionId);
  try {
    await page.waitForSelector(selector, { state: 'attached', timeout: 120_000 });
  } catch (error) {
    mkdirSync(`${root}media-src/3d-preview/`, { recursive: true });
    await page.screenshot({
      path: `${root}media-src/3d-preview/${sectionId}-failed.png`,
    });
    console.log(
      `${sectionId}: no canvas; scrollY`,
      await page.evaluate(() => window.scrollY)
    );
    throw error;
  }
  await page.waitForFunction(
    s => Number(document.querySelector(s)?.parentElement?.dataset.devicesReady ?? 0) > 0,
    selector,
    { timeout: 180_000, polling: 500 }
  );
  // Both devices of a pair: give the second a moment, then freeze time
  await pause(4000);
  await pauseClock(page);

  // Into view: the reveal starts, and only the frames advance it
  await page.evaluate(
    id => document.getElementById(id).scrollIntoView({ block: 'center' }),
    sectionId
  );
  await pause(1500);

  const size = await page.evaluate(s => {
    const c = document.querySelector(s);
    return { width: c.width, height: c.height };
  }, selector);
  const scale = Math.min(1, DEVICE_MAX_WIDTH / size.width);
  const crop = {
    outWidth: Math.round((size.width * scale) / 2) * 2,
    outHeight: Math.round((size.height * scale) / 2) * 2,
  };
  console.log(
    `${sectionId}: canvas ${size.width}x${size.height} -> ${crop.outWidth}x${crop.outHeight}`
  );

  const frames = Math.round(DEVICE_SECONDS * DEVICE_FPS);
  for (let i = 0; i < frames; i++) {
    await page.clock.runFor(1000 / DEVICE_FPS);
    // Real time for the frame's work that doesn't run on the clock (texture uploads)
    await pause(30);
    writeFileSync(
      `${dir}f${String(i).padStart(4, '0')}.png`,
      await grab(page, selector, crop)
    );
  }
  await page.context().close();

  encode(sectionId, dir, DEVICE_FPS);
  await poster(sectionId, `${dir}f${String(frames - 1).padStart(4, '0')}.png`);
  return { width: crop.outWidth, height: crop.outHeight };
}

if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
mkdirSync(outDir, { recursive: true });
const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], {
  cwd: root,
  stdio: 'ignore',
});

try {
  await waitForServer();
  const browser = await chromium.launch({
    ...launchOptions(),
    // Software WebGL: Chrome no longer falls back to it on its own
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  let previous = {};
  try {
    previous = JSON.parse(execSync(`cat "${manifestPath}"`, { encoding: 'utf8' }));
  } catch {}
  const manifest = {
    sphere: { crop: CROP, ...previous.sphere },
    devices: { ...previous.devices },
  };
  manifest.sphere.crop = CROP;

  for (const theme of ['light', 'dark']) {
    const name = `sphere-${theme}`;
    if (!wanted(name)) continue;
    const size = await captureSphere(browser, theme);
    manifest.sphere.width = size.width;
    manifest.sphere.height = size.height;
  }

  const sections = await (async () => {
    const page = await browser.newPage();
    await page.goto(origin, { waitUntil: 'load' });
    // The sections render on the client
    await page.waitForSelector('section[id^="project-"]', {
      state: 'attached',
      timeout: 60_000,
    });
    const ids = await page.$$eval('section[id^="project-"]', els => els.map(el => el.id));
    await page.close();
    return ids;
  })();
  console.log('project sections:', sections.join(', '));
  for (const id of sections) {
    if (!wanted(id)) continue;
    const size = await captureDevice(browser, id);
    manifest.devices[id] = size;
  }

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log('wrote', readdirSync(outDir).join(', '));
  await browser.close();
} finally {
  server.kill();
}

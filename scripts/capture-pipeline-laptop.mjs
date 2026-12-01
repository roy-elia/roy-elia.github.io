// Records the home page's Pipeline laptop loop: the channel page from the live demo, scrolled
// from the banner down through every shelf and back up to the Shorts, then the channel's most
// viewed Short playing in the Shorts player. Writes public/media/pipeline-laptop.{webm,mp4,jpg}
// at 1920 x 1200, the home laptop loops' size.
//
// The scroll is drawn from one full-page screenshot (sharp text, an even 30 fps), with the
// sticky tab bar kept on top as on the page. The Short playing is Chrome's screencast, one JPEG
// per painted frame, held to a constant 30 fps. Both are kept in media-src/pipeline-laptop/.
//
// Serves build/client on CAPTURE_PORT (default 4996); SKIP_BUILD=1 reuses an existing build.
// Needs Google Chrome (the Short is a YouTube embed, which needs H.264) and network access.
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { ffmpeg } from './ffmpeg-bin.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const workDir = fileURLToPath(new URL('../media-src/pipeline-laptop/', import.meta.url));
const outDir = fileURLToPath(new URL('../public/media/', import.meta.url));
const port = process.env.CAPTURE_PORT || '4996';
const origin = `http://localhost:${port}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SIZE = { width: 1920, height: 1200 };
// The page is laid out at 1280 x 800, like the demo's laptop, and drawn at 1.5x
const ZOOM = 1.5;
const FPS = 30;
// A whole-page pass may be up to 4 MB (scripts/check-media.mjs)
const LIMIT = 4_194_304;
// The scroll, in seconds: rest on the banner, down to the end, rest, back up to the Shorts
const HOLD_TOP = 1.4;
const DOWN = 6.5;
const HOLD_END = 0.5;
const UP = 1.8;
const HOLD_SHELF = 0.6;
// The Short plays this long once its video has started
const PLAY_MS = 6500;

const screen = '[data-frame="laptop"] [data-frame-screen]';
const fill = `
  html { zoom: ${ZOOM}; }
  [data-demo-home] { display: none !important; }
  ${screen} {
    position: fixed !important; inset: 0 !important; z-index: 2147483647 !important;
    width: auto !important; height: auto !important; border: 0 !important;
    border-radius: 0 !important; transform: none !important;
  }
`;
// The same screen grown to the page's full height, for one screenshot of all of it
const unroll = `
  ${screen} { position: absolute !important; bottom: auto !important; overflow: visible !important; }
`;

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {
      // Not up yet
    }
    await pause(500);
  }
  throw new Error(`Server did not start on ${origin}`);
}

if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
rmSync(workDir, { recursive: true, force: true });
mkdirSync(`${workDir}play/`, { recursive: true });
const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], { cwd: root, stdio: 'ignore' });

// [wall time in s, file] for each painted frame of the Short playing
const frames = [];
let geometry;
let playFrom;
let playTo;
try {
  await waitForServer();
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: SIZE, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto(`${origin}/demo/pipeline`, { waitUntil: 'load' });
  await page.locator(`${screen} section[aria-label="Shorts"]`).waitFor();
  await page.addStyleTag({ content: fill });

  // 1. The whole page, unrolled, every thumbnail loaded
  const unrolled = await page.addStyleTag({ content: unroll });
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page
    .waitForFunction(
      sel => [...document.querySelectorAll(`${sel} img`)].every(img => img.complete),
      screen,
      { timeout: 20000 }
    )
    .catch(() => console.warn('some thumbnails had not loaded'));
  await pause(800);
  geometry = await page.evaluate(
    ({ sel, zoom }) => {
      const el = document.querySelector(sel);
      const box = el.getBoundingClientRect();
      const at = node => (node.getBoundingClientRect().top - box.top) * zoom;
      const tabs = el.querySelector('nav[aria-label="Channel"]');
      return {
        height: Math.round(box.height * zoom),
        tabTop: Math.round(at(tabs)),
        tabHeight: Math.round(tabs.getBoundingClientRect().height * zoom),
        shelfTop: Math.round(at(el.querySelector('section[aria-label="Shorts"]')) - 24 * zoom),
      };
    },
    { sel: screen, zoom: ZOOM }
  );
  await page.locator(screen).screenshot({ path: `${workDir}page.png` });
  await unrolled.evaluate(node => node.remove());

  // 2. The Short playing, from the scroll's last position
  await page.evaluate(
    ({ sel, top }) => {
      const el = document.querySelector(sel);
      const all = [el, ...el.querySelectorAll('*')];
      const scroller =
        all.find(
          node =>
            node.scrollHeight > node.clientHeight + 4 &&
            /auto|scroll/.test(getComputedStyle(node).overflowY)
        ) ?? el;
      scroller.scrollTop = top;
    },
    { sel: screen, top: geometry.shelfTop / ZOOM }
  );
  await pause(1000);
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = `${workDir}play/${String(frames.length).padStart(5, '0')}.jpg`;
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push([metadata.timestamp, file]);
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
  await pause(400);
  playFrom = Date.now() / 1000;
  await page.locator(`${screen} section[aria-label="Shorts"] li`).first().getByRole('button').click();
  await page.frameLocator(`${screen} iframe`).first().locator('video').waitFor({ timeout: 20000 });
  await pause(PLAY_MS);
  playTo = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await browser.close();
} finally {
  server.kill();
}

const { height, tabTop, tabHeight, shelfTop } = geometry;
const bottom = height - SIZE.height;
console.log(`page ${height} px, ${frames.length} frames of the Short`);

// The scroll position at time t, as an ffmpeg expression (cubic ease in and out)
const ease = u => `if(lt(${u},0.5),4*pow(${u},3),1-pow(-2*${u}+2,3)/2)`;
const t1 = HOLD_TOP;
const t2 = t1 + DOWN;
const t3 = t2 + HOLD_END;
const t4 = t3 + UP;
const scrollLength = t4 + HOLD_SHELF;
const y =
  `if(lt(t,${t1}),0,if(lt(t,${t2}),${bottom}*${ease(`(t-${t1})/${DOWN}`)},` +
  `if(lt(t,${t3}),${bottom},if(lt(t,${t4}),${bottom}+(${shelfTop - bottom})*${ease(`(t-${t3})/${UP}`)},${shelfTop}))))`;

// The Short: each painted frame held until the next, as a concat list
const list = [];
const used = frames.filter(([time]) => time <= playTo);
const first = Math.max(0, used.findIndex(([time]) => time >= playFrom) - 1);
used.slice(first).forEach(([time, file], index, all) => {
  const from = Math.max(time, playFrom);
  const to = index + 1 < all.length ? all[index + 1][0] : playTo;
  if (to > from) list.push(`file '${file}'`, `duration ${(to - from).toFixed(4)}`);
});
list.push(`file '${used.at(-1)[1]}'`);
writeFileSync(`${workDir}play.txt`, `${list.join('\n')}\n`);

const inputs = [
  '-loop', '1', '-framerate', String(FPS), '-t', scrollLength.toFixed(3), '-i', `${workDir}page.png`,
  '-f', 'concat', '-safe', '0', '-i', `${workDir}play.txt`,
];
const graph = [
  `[0]split[page][bar]`,
  `[page]crop=${SIZE.width}:${SIZE.height}:0:'${y}'[scroll]`,
  `[bar]crop=${SIZE.width}:${tabHeight}:0:${tabTop}[tabs]`,
  // The tab bar sticks to the top once scrolled past, as on the page
  `[scroll][tabs]overlay=0:'max(0,${tabTop}-(${y}))'[a]`,
  `[a]fps=${FPS},format=yuv420p,setsar=1[a1]`,
  `[1]fps=${FPS},scale=${SIZE.width}:${SIZE.height}:flags=lanczos,format=yuv420p,setsar=1[b1]`,
  `[a1][b1]concat=n=2:v=1:a=0[out]`,
].join(';');
const key = ['-g', String(FPS * 2)];

function encode(codec, file) {
  for (let crf = codec === 'vp9' ? 30 : 18; ; crf += 2) {
    const args =
      codec === 'vp9'
        ? ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-tile-columns', '2',
           '-deadline', 'good', '-cpu-used', '4', '-pix_fmt', 'yuv420p', ...key, '-an']
        : ['-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-tune', 'animation',
           '-pix_fmt', 'yuv420p', ...key, '-an', '-movflags', '+faststart'];
    execFileSync(ffmpeg, ['-v', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', '[out]', ...args, file]);
    const { size } = statSync(file);
    if (size <= LIMIT || crf >= (codec === 'vp9' ? 42 : 30)) {
      console.log(`${file.split('/').pop()}: CRF ${crf}, ${(size / 1048576).toFixed(2)} MB`);
      return;
    }
  }
}

encode('vp9', `${outDir}pipeline-laptop.webm`);
encode('h264', `${outDir}pipeline-laptop.mp4`);
// The poster: the clip's first frame, the top of the channel page
await sharp(`${workDir}page.png`)
  .extract({ left: 0, top: 0, ...SIZE })
  .jpeg({ quality: 85, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(`${outDir}pipeline-laptop.jpg`);

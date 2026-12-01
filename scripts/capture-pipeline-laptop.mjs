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
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { ffmpeg, ffprobe } from './ffmpeg-bin.mjs';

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

// Records the page and the Short; writes page.png, play/ and play.txt, returns where the
// tab bar and the Shorts shelf sit on page.png
async function capture() {
  if (!process.env.SKIP_BUILD) execSync('npm run build', { cwd: root, stdio: 'inherit' });
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(`${workDir}play/`, { recursive: true });
  const server = spawn('npx', ['serve', 'build/client', '-s', '-l', port], {
    cwd: root,
    stdio: 'ignore',
  });

  // [wall time in s, file] for each painted frame of the Short playing
  const frames = [];
  let geometry;
  let playFrom;
  let playTo;
  // When the Short's video started moving
  let videoAt;
  try {
    await waitForServer();
    // Headed: headless Chrome paints the Short's video black
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: false,
      args: ['--autoplay-policy=no-user-gesture-required'],
    });
    const context = await browser.newContext({ viewport: SIZE, colorScheme: 'dark' });
    const page = await context.newPage();
    // In an automated Chrome the embed's own navigation is aborted; served through the
    // route (the same response, fetched by Playwright) it loads and plays normally
    await page.route(/youtube-nocookie\.com\/embed\//, async route => {
      try {
        await route.fulfill({ response: await route.fetch() });
      } catch {
        await route.continue().catch(() => {});
      }
    });
    await page.goto(`${origin}/demo/pipeline`, { waitUntil: 'load' });
    await page.locator(`${screen} section[aria-label="Shorts"]`).waitFor();
    await page.addStyleTag({ content: fill });

    // 1. The whole page, stitched from window-high screenshots as the screen scrolls. The tab
    // bar sticks to the top of every one after the first: those tiles start below it (the clip
    // puts it back on top as it scrolls)
    const scroller = await page.evaluateHandle(sel => {
      const el = document.querySelector(sel);
      const all = [el, ...el.querySelectorAll('*')];
      return (
        all.find(
          node =>
            node.scrollHeight > node.clientHeight + 4 &&
            /auto|scroll/.test(getComputedStyle(node).overflowY)
        ) ?? el
      );
    }, screen);
    // Sizes in the scroller's own pixels (boxes are reported zoomed)
    const size = await scroller.evaluate(el => {
      const box = el.getBoundingClientRect();
      const scale = el.clientWidth / box.width;
      const nav = el.querySelector('nav[aria-label="Channel"]').getBoundingClientRect();
      return {
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        clientWidth: el.clientWidth,
        tabTop: (nav.top - box.top) * scale + el.scrollTop,
        tabHeight: nav.height * scale,
      };
    });
    // Screenshot pixels per scroller pixel
    const px = SIZE.width / size.clientWidth;
    const pageHeight = Math.round(size.scrollHeight * px);
    const bar = Math.ceil(size.tabHeight * px);
    const step = size.clientHeight - Math.ceil(size.tabHeight) - 8;
    const tiles = [];
    for (let top = 0; ; top += step) {
      const at = Math.min(top, size.scrollHeight - size.clientHeight);
      await scroller.evaluate((el, y) => (el.scrollTop = y), at);
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page
        .waitForFunction(
          sel => [...document.querySelectorAll(`${sel} img`)].every(img => img.complete),
          screen,
          { timeout: 8000 }
        )
        .catch(() => {});
      await pause(400);
      const shot = await page.screenshot();
      const y = Math.round(at * px);
      // Past the tab bar's own place, the stuck bar covers this tile's top
      const cut = at > size.tabTop ? bar : 0;
      const input = cut
        ? await sharp(shot)
            .extract({ left: 0, top: cut, width: SIZE.width, height: SIZE.height - cut })
            .toBuffer()
        : shot;
      tiles.push({ input, top: y + cut, left: 0 });
      if (at + size.clientHeight >= size.scrollHeight) break;
    }
    await sharp({
      create: {
        width: SIZE.width,
        height: pageHeight,
        channels: 3,
        background: '#0f0f0f',
      },
    })
      .composite(tiles)
      .png()
      .toFile(`${workDir}page.png`);
    geometry = {
      height: pageHeight,
      tabTop: Math.round(size.tabTop * px),
      tabHeight: bar,
    };

    // 2. The Short playing, from the scroll's last position: the Shorts shelf near the top.
    // The scroll's end is taken from where the live page lands, so the cut is seamless.
    const landed = await page.evaluate(sel => {
      const el = document.querySelector(sel);
      const all = [el, ...el.querySelectorAll('*')];
      const scroller =
        all.find(
          node =>
            node.scrollHeight > node.clientHeight + 4 &&
            /auto|scroll/.test(getComputedStyle(node).overflowY)
        ) ?? el;
      scroller
        .querySelector('section[aria-label="Shorts"]')
        .scrollIntoView({ block: 'start' });
      scroller.scrollTop -= 24;
      return scroller.scrollTop / scroller.scrollHeight;
    }, screen);
    geometry.shelfTop = Math.round(landed * geometry.height);
    await pause(1000);
    const cdp = await context.newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = `${workDir}play/${String(frames.length).padStart(5, '0')}.jpg`;
      writeFileSync(file, Buffer.from(data, 'base64'));
      frames.push([metadata.timestamp, file]);
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 90,
      everyNthFrame: 1,
    });
    await pause(400);
    playFrom = Date.now() / 1000;
    await page
      .locator(`${screen} section[aria-label="Shorts"] li`)
      .first()
      .getByRole('button')
      .click();
    // The embed autoplays (muted autoplay is allowed by the launch flag)
    // Playing: the clip ends PLAY_MS after the Short's first moving frame
    const frameEl = await page.locator(`${screen} iframe`).first().elementHandle();
    const yt = await frameEl.contentFrame();
    await yt.waitForFunction(
      () => document.querySelector('video')?.currentTime > 0.2,
      null,
      {
        timeout: 30000,
      }
    );
    videoAt = Date.now() / 1000;
    await pause(PLAY_MS);
    playTo = Date.now() / 1000;
    await cdp.send('Page.stopScreencast');
    await browser.close();
  } finally {
    server.kill();
  }

  // The Short: each painted frame held until the next, as a concat list. The wait while the
  // embed buffers is cut: the player opens, then the Short is already moving.
  const OPEN = 0.8;
  const windows =
    videoAt - playFrom > OPEN + 0.6
      ? [
          [playFrom, playFrom + OPEN],
          [videoAt - 0.3, playTo],
        ]
      : [[playFrom, playTo]];
  const list = [];
  for (const [from, to] of windows) {
    const inside = frames.filter(([time]) => time <= to);
    const first = Math.max(0, inside.findIndex(([time]) => time >= from) - 1);
    const used = inside.slice(Math.max(first, 0));
    used.forEach(([time, file], index) => {
      const start = Math.max(time, from);
      const end = index + 1 < used.length ? used[index + 1][0] : to;
      if (end > start)
        list.push(`file '${file}'`, `duration ${(end - start).toFixed(4)}`);
    });
  }
  list.push(list.at(-2));
  writeFileSync(`${workDir}play.txt`, `${list.join('\n')}\n`);
  console.log(`page ${geometry.height} px, ${frames.length} frames of the Short`);
  writeFileSync(`${workDir}clip.json`, JSON.stringify(geometry));
  return geometry;
}

// ENCODE_ONLY=1 re-encodes the last capture (media-src/pipeline-laptop/)
const geometry = process.env.ENCODE_ONLY
  ? JSON.parse(readFileSync(`${workDir}clip.json`, 'utf8'))
  : await capture();
const { height, tabTop, tabHeight, shelfTop } = geometry;
const bottom = height - SIZE.height;

// The scroll position at time t, as an ffmpeg expression (cubic ease in and out)
const ease = u => `if(lt(${u},0.5),4*pow(${u},3),1-pow(-2*${u}+2,3)/2)`;
const t1 = HOLD_TOP;
const t2 = t1 + DOWN;
const t3 = t2 + HOLD_END;
const t4 = t3 + UP;
const scrollLength = t4 + HOLD_SHELF;
const y =
  `if(lt(t,${t1}),0,if(lt(t,${t2}),${bottom}*${ease(`(t-${t1})/${DOWN}`)},` +
  `if(lt(t,${t3}),${bottom},if(lt(t,${t4}),${bottom}+(${shelfTop - bottom})*${ease(
    `(t-${t3})/${UP}`
  )},${shelfTop}))))`;

const inputs = [
  '-loop',
  '1',
  '-framerate',
  String(FPS),
  '-t',
  scrollLength.toFixed(3),
  '-i',
  `${workDir}page.png`,
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  `${workDir}play.txt`,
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
  for (let crf = codec === 'vp9' ? 32 : 22; ; crf += 2) {
    const args =
      codec === 'vp9'
        ? [
            '-c:v',
            'libvpx-vp9',
            '-crf',
            String(crf),
            '-b:v',
            '0',
            '-row-mt',
            '1',
            '-tile-columns',
            '2',
            '-deadline',
            'good',
            '-cpu-used',
            '4',
            '-pix_fmt',
            'yuv420p',
            ...key,
            '-an',
          ]
        : [
            '-c:v',
            'libx264',
            '-crf',
            String(crf),
            '-preset',
            'slow',
            '-tune',
            'animation',
            '-pix_fmt',
            'yuv420p',
            ...key,
            '-an',
            '-movflags',
            '+faststart',
          ];
    execFileSync(ffmpeg, [
      '-v',
      'error',
      '-y',
      ...inputs,
      '-filter_complex',
      graph,
      '-map',
      '[out]',
      ...args,
      file,
    ]);
    const { size } = statSync(file);
    if (size <= LIMIT) {
      console.log(
        `${file.split('/').pop()}: CRF ${crf}, ${(size / 1048576).toFixed(2)} MB`
      );
      return;
    }
    if (crf >= (codec === 'vp9' ? 42 : 26)) break;
  }
  // Still over: a two-pass encode at the bitrate that fills the limit
  const seconds = Number(
    execFileSync(
      ffprobe,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
      {
        encoding: 'utf8',
      }
    )
  );
  const kbps = Math.floor((LIMIT * 8 * 0.92) / seconds / 1000);
  const rate =
    codec === 'vp9'
      ? [
          '-c:v',
          'libvpx-vp9',
          '-b:v',
          `${kbps}k`,
          '-row-mt',
          '1',
          '-tile-columns',
          '2',
          '-deadline',
          'good',
          '-cpu-used',
          '4',
        ]
      : ['-c:v', 'libx264', '-b:v', `${kbps}k`, '-preset', 'slow', '-tune', 'animation'];
  const common = [
    '-v',
    'error',
    '-y',
    ...inputs,
    '-filter_complex',
    graph,
    '-map',
    '[out]',
    ...rate,
    '-pix_fmt',
    'yuv420p',
    ...key,
    '-an',
  ];
  const log = `${workDir}${codec}-2pass`;
  execFileSync(ffmpeg, [
    ...common,
    '-pass',
    '1',
    '-passlogfile',
    log,
    '-f',
    'null',
    '/dev/null',
  ]);
  execFileSync(ffmpeg, [
    ...common,
    '-pass',
    '2',
    '-passlogfile',
    log,
    ...(codec === 'vp9' ? [] : ['-movflags', '+faststart']),
    file,
  ]);
  console.log(
    `${file.split('/').pop()}: ${kbps} kbps, ${(statSync(file).size / 1048576).toFixed(
      2
    )} MB`
  );
}

encode('vp9', `${outDir}pipeline-laptop.webm`);
encode('h264', `${outDir}pipeline-laptop.mp4`);
// The poster: the clip's first frame, the top of the channel page
await sharp(`${workDir}page.png`)
  .extract({ left: 0, top: 0, ...SIZE })
  .jpeg({ quality: 85, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(`${outDir}pipeline-laptop.jpg`);

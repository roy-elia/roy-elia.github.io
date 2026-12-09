// Full-page Casa captures as horizontal bands ("tiles"), each in several widths.
// One 1440 px capture of a whole page is ~16 MP (~64 MB decoded), and a 2x copy four times
// that: Snapshot mode upscaled the 1x file on 2x screens (soft text) and a 2x file was too big
// to decode. Bands are small enough to decode one at a time, the browser picks a width per
// band from srcset, and bands below the fold load lazily as the frame scrolls.
//   public/media/casa/tiles/<handle>-<kind>-<i>-<width>.webp
//   app/media-casa-tiles.json: { handle: { kind: [band height in CSS px, ...] } }
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const rootUrl = new URL('..', import.meta.url);
export const tilesDir = fileURLToPath(new URL('public/media/casa/tiles/', rootUrl));
export const tilesFile = fileURLToPath(new URL('app/media-casa-tiles.json', rootUrl));

// CSS width each kind is captured at, the band height (one screen), and the widths written:
// 1x, 2x (and a half-width copy of the desktop for the narrow laptop frame on phones)
export const TILE_KINDS = {
  desktop: { css: 1440, band: 900, widths: [720, 1440, 2880] },
  mobile: { css: 390, band: 844, widths: [390, 780] },
};

// One clock for every Casa still: the store's sale countdown and delivery dates are drawn
// from the time, so laptop and phone captures taken minutes apart showed different clocks.
// Pinned to 12:01 local on 6 December 2026, the day the saved copies (public/casa-live/) and
// the stills come from: their Cyber Monday offer ends on the 7th, and a later clock hides it.
// CASA_CLOCK gives another ISO time.
export const captureClock = () => {
  if (process.env.CASA_CLOCK) return new Date(process.env.CASA_CLOCK);
  return new Date(2026, 11, 6, 12, 1, 0, 0);
};

// PW_CHANNEL=chrome uses the installed Chrome when Playwright's own browser isn't installed
export const launchOptions = () => (process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});

export const tilePath = (handle, kind, index, width) =>
  `${tilesDir}${handle}-${kind}-${index}-${width}.webp`;

export const readTiles = () => {
  try {
    return JSON.parse(readFileSync(tilesFile, 'utf8'));
  } catch {
    return {};
  }
};

// bands: PNG buffers at 2x density, top to bottom. Returns each band's height in CSS px.
export async function writeTiles(handle, kind, bands) {
  const { widths, css } = TILE_KINDS[kind];
  mkdirSync(tilesDir, { recursive: true });
  const heights = [];
  for (const [index, png] of bands.entries()) {
    const meta = await sharp(png).metadata();
    const cssHeight = Math.round((meta.height * css) / meta.width);
    heights.push(cssHeight);
    for (const width of widths) {
      await sharp(png)
        .resize({ width, kernel: 'lanczos3' })
        .webp({ quality: width > css ? 80 : 86, effort: 5, smartSubsample: true })
        .toFile(tilePath(handle, kind, index, width));
    }
  }
  const all = readTiles();
  all[handle] = { ...all[handle], [kind]: heights };
  writeFileSync(tilesFile, JSON.stringify(all, null, 2) + '\n');
  return heights;
}

// The whole page as one image `width` px wide, stitched from the widest bands
export async function stitchTiles(handle, kind, width) {
  const { widths } = TILE_KINDS[kind];
  const heights = readTiles()[handle]?.[kind];
  if (!heights?.length) throw new Error(`no tiles for ${handle} ${kind}`);
  const source = widths[widths.length - 1];
  const parts = [];
  let top = 0;
  for (const index of heights.keys()) {
    const { data, info } = await sharp(tilePath(handle, kind, index, source))
      .resize({ width, kernel: 'lanczos3' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    parts.push({ input: data, raw: info, left: 0, top });
    top += info.height;
  }
  return sharp({
    create: { width, height: top, channels: 3, background: '#ffffff' },
    limitInputPixels: false,
  })
    .composite(parts.map(({ input, raw, left, top: y }) => ({ input, raw, left, top: y })))
    .png();
}

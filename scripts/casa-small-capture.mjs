// The 720 px copy of a 1440 px desktop capture, for phones and narrow frames: a full
// ~16 MP capture decodes to ~64 MB, which a phone shows ~350 px wide.
import sharp from 'sharp';

export const SMALL_WIDTH = 720;

export const smallCapturePath = file => file.replace(/-capture\.jpg$/, `-capture-${SMALL_WIDTH}.jpg`);

export async function writeSmallCapture(file) {
  const out = smallCapturePath(file);
  const { width, height } = await sharp(file)
    .resize({ width: SMALL_WIDTH, kernel: 'lanczos3' })
    .jpeg({ quality: 72, mozjpeg: true })
    .toFile(out);
  return { file: out, width, height };
}

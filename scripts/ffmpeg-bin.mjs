// Finds an ffmpeg/ffprobe that has libx264 and libvpx-vp9. Override with FFMPEG_DIR.
import { execFileSync } from 'node:child_process';

const dirs = [process.env.FFMPEG_DIR, '', '/opt/homebrew/opt/ffmpeg-full/bin/', '/opt/homebrew/bin/', '/usr/local/bin/']
  .filter(d => d !== undefined)
  .map(d => (d && !d.endsWith('/') ? `${d}/` : d));

function works(dir) {
  try {
    const out = execFileSync(`${dir}ffmpeg`, ['-hide_banner', '-encoders'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    execFileSync(`${dir}ffprobe`, ['-version'], { stdio: 'ignore' });
    return out.includes('libx264 ') && out.includes('libvpx-vp9');
  } catch {
    return false;
  }
}

const dir = dirs.find(works);
if (dir === undefined) {
  throw new Error('No ffmpeg with libx264 and libvpx-vp9 found. Set FFMPEG_DIR to its bin folder.');
}
export const ffmpeg = `${dir}ffmpeg`;
export const ffprobe = `${dir}ffprobe`;

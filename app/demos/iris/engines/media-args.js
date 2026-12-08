// The converter commands behind each video and audio feature. Pure, so they can be tested.

// Single threaded in the browser, so the fastest presets
const H264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p'];
const AAC = ['-c:a', 'aac', '-b:a', '128k'];
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

export const AUDIO_CODECS = {
  mp3: ['-c:a', 'libmp3lame', '-q:a', '3'],
  wav: ['-c:a', 'pcm_s16le'],
  m4a: AAC,
  aac: AAC,
  flac: ['-c:a', 'flac'],
  aiff: ['-c:a', 'pcm_s16be'],
  ogg: ['-c:a', 'libvorbis'],
  opus: ['-c:a', 'libopus'],
};

// A video convert, by the petal's id
export function videoArgs(id) {
  if (id === 'to-720p') return ['-vf', 'scale=-2:720', ...H264, ...AAC];
  if (id === 'to-webm') return ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '1M', '-c:a', 'libvorbis'];
  if (id === 'to-avi') return ['-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame'];
  if (id === 'to-gif') return ['-vf', "fps=10,scale='min(480,iw)':-2:flags=lanczos", '-an'];
  return ['-vf', EVEN, ...H264, ...AAC];
}

const seconds = n => Number(n).toFixed(2);

// atempo only takes 0.5 to 2 at a time
export function tempo(speed) {
  const steps = [];
  let left = speed;
  while (left > 2) {
    steps.push(2);
    left /= 2;
  }
  steps.push(left);
  return steps.map(n => `atempo=${n}`).join(',');
}

const box = ({ x, y, w, h }) => `x=iw*${x.toFixed(4)}:y=ih*${y.toFixed(4)}:w=iw*${w.toFixed(4)}:h=ih*${h.toFixed(4)}`;

export const trimArgs = (start, end) => ['-ss', seconds(start), '-to', seconds(end)];

export const cropFilter = ({ x, y, w, h }) =>
  `crop=trunc(iw*${w.toFixed(4)}/2)*2:trunc(ih*${h.toFixed(4)}/2)*2:iw*${x.toFixed(4)}:ih*${y.toFixed(4)}`;

export const redactFilter = boxes => [...boxes.map(b => `drawbox=${box(b)}:color=black:t=fill`), EVEN].join(',');

// A tone over [from, to]; the rest of the sound stays
export const bleepFilter = (from, to, duration) => {
  const inside = `between(t,${seconds(from)},${seconds(to)})`;
  return `[0:a]volume=0:enable='${inside}'[v];sine=frequency=1000:duration=${seconds(duration)},volume=0.4,volume=0:enable='not(${inside})'[b];[v][b]amix=inputs=2:duration=first:normalize=0[a]`;
};

export const keepVideo = ext => (ext === 'webm' ? videoArgs('to-webm') : ext === 'avi' ? videoArgs('to-avi') : [...H264, ...AAC]);

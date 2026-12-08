// Video and audio in the browser with ffmpeg. The converter (about 31 MB) is fetched the first
// time it is needed; files never leave the device.
import { EngineError } from './errors';
import * as args from './media-args';

const TYPES = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  gif: 'image/gif', png: 'image/png', webp: 'image/webp', srt: 'text/plain',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', aiff: 'audio/aiff', ogg: 'audio/ogg', opus: 'audio/ogg',
};
const extOf = name => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
const base = name => name.replace(/\.[^.]+$/, '');
const blobOf = (data, ext) => new Blob([data], { type: TYPES[ext] ?? 'application/octet-stream' });

let loading = null;
let engine = null;
let log = [];
let report = () => {};

async function converter() {
  loading ??= (async () => {
    report('Downloading the converter (31 MB), first time only…');
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    engine = new FFmpeg();
    engine.on('log', ({ message }) => log.push(message));
    engine.on('progress', ({ progress }) => progress > 0 && progress <= 1 && report(`Converting… ${Math.round(progress * 100)}%`));
    const url = file => new URL(`/ffmpeg/${file}`, window.location.origin).href;
    await engine.load({ coreURL: url('ffmpeg-core.js'), wasmURL: url('ffmpeg-core.wasm') });
    return engine;
  })().catch(error => {
    loading = null;
    throw new EngineError(`The converter didn’t load: ${error?.message ?? error}`);
  });
  return loading;
}

// Stops whatever is running; the next job starts a fresh converter
export function cancelMedia() {
  engine?.terminate();
  engine = null;
  loading = null;
}

// Runs one command over `inputs` and returns the named outputs' bytes (null for one it didn't make)
async function exec(inputs, command, outputs) {
  const ffmpeg = await converter();
  report('Converting…');
  for (const [name, blob] of inputs) await ffmpeg.writeFile(name, new Uint8Array(await blob.arrayBuffer()));
  log = [];
  const code = await ffmpeg.exec(command);
  const out = [];
  for (const name of outputs) out.push(code === 0 ? await ffmpeg.readFile(name).catch(() => null) : null);
  for (const name of [...inputs.map(([n]) => n), ...outputs]) await ffmpeg.deleteFile(name).catch(() => {});
  return out;
}

async function one(source, command, ext, failure) {
  const input = `in.${extOf(source.name)}`;
  const [data] = await exec([[input, source.blob]], ['-i', input, ...command, `out.${ext}`], [`out.${ext}`]);
  if (!data?.length) {
    const silent = log.some(line => /does not contain any stream|matches no streams/i.test(line));
    throw new EngineError(failure ?? (silent ? `${source.name} has no ${ext === 'srt' ? 'subtitle track' : 'sound'} to take` : `The converter couldn’t do that with ${source.name}`));
  }
  return blobOf(data, ext);
}

// What ffmpeg says about a file: its length and tags
export async function probe(source) {
  const input = `in.${extOf(source.name)}`;
  const ffmpeg = await converter();
  await ffmpeg.writeFile(input, new Uint8Array(await source.blob.arrayBuffer()));
  log = [];
  await ffmpeg.exec(['-hide_banner', '-i', input]);
  await ffmpeg.deleteFile(input).catch(() => {});
  const text = log.join('\n');
  const tags = [...text.matchAll(/^ {4}(\w[\w-]*) *: (.+)$/gm)].map(m => [m[1], m[2]]);
  const length = /Duration: ([\d:.]+)/.exec(text)?.[1];
  const streams = [...text.matchAll(/Stream #[^:]+:\d+[^:]*: (\w+): ([^,\n]+)/g)].map(m => [m[1], m[2]]);
  return [...(length ? [['Duration', length]] : []), ...streams, ...tags];
}

const join = async sources => {
  const parts = [];
  for (const [i, source] of sources.entries()) {
    // Every part to the same size, rate and sound, so they can be set end to end
    const input = `in.${extOf(source.name)}`;
    const picture = 'scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p';
    const [data] = await exec(
      [[input, source.blob]],
      ['-i', input, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', picture, '-map', '0:v:0', '-map', '0:a:0?', '-map', '1:a', '-shortest',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-disposition:a:0', 'default', `part${i}.ts`],
      [`part${i}.ts`]
    );
    if (!data) throw new EngineError(`The converter couldn’t read ${source.name}`);
    parts.push([`part${i}.ts`, new Blob([data])]);
  }
  const [data] = await exec(
    [...parts, ['list.txt', new Blob([parts.map(([name]) => `file '${name}'`).join('\n')])]],
    ['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-bsf:a', 'aac_adtstoasc', 'out.mp4'],
    ['out.mp4']
  );
  if (!data) throw new EngineError('Those videos couldn’t be joined');
  return blobOf(data, 'mp4');
};

// One converter, one job at a time
let queue = Promise.resolve();
export function runMedia(item, sources, options, onNote) {
  const job = queue.then(() => work(item, sources, options, onNote));
  queue = job.catch(() => {});
  return job;
}

// For a browser whose canvas can't write WebP (Safari)
export function webpFrom(png, quality, onNote) {
  const job = queue.then(() => {
    report = onNote ?? (() => {});
    return one({ name: 'picture.png', blob: png }, ['-c:v', 'libwebp', '-quality', String(Math.round(quality * 100))], 'webp');
  });
  queue = job.catch(() => {});
  return job;
}

async function work(item, sources, options, onNote) {
  report = onNote ?? (() => {});
  const source = sources[0];
  const ext = extOf(source.name);
  const audio = /^(wav|mp3|m4a|aac|aiff?|flac|ogg|opus)$/.test(ext);
  const keep = audio ? args.AUDIO_CODECS[ext === 'aif' ? 'aiff' : ext] : args.keepVideo(ext);

  if (item.id === 'join') return [{ blob: await join(sources) }];
  if (item.id === 'compress') {
    return Promise.all(
      sources.map(async file => {
        const webm = extOf(file.name) === 'webm';
        const command = webm
          ? ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '5', '-b:v', '400k', '-c:a', 'libvorbis']
          : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32', '-c:a', 'aac', '-b:a', '96k'];
        const made = await one(file, command, extOf(file.name));
        // Never hand back something bigger than what came in
        return { blob: made.size < file.blob.size ? made : file.blob };
      })
    );
  }
  if (item.id === 'trim') return [{ blob: await one(source, [...args.trimArgs(options.start, options.end), ...keep], ext) }];
  if (item.id === 'split-video') {
    return [
      { blob: await one(source, ['-t', String(options.at), ...keep], ext) },
      { blob: await one(source, ['-ss', String(options.at), ...keep], ext) },
    ];
  }
  if (item.id === 'speed') {
    const filter = ['-filter:v', `setpts=PTS/${options.speed}`, '-filter:a', args.tempo(options.speed)];
    return [{ blob: await one(source, [...filter, ...keep], ext) }];
  }
  if (item.id === 'frames') {
    const out = [];
    for (let i = 0; i < options.count; i++) {
      const at = ((i + 0.5) / options.count) * options.duration;
      const input = `in.${ext}`;
      const [data] = await exec([[input, source.blob]], ['-ss', at.toFixed(2), '-i', input, '-frames:v', '1', 'out.png'], ['out.png']);
      if (!data) throw new EngineError(`Couldn’t take a frame from ${source.name}`);
      out.push({ blob: blobOf(data, 'png'), name: `${base(source.name)} frame ${i + 1}.png` });
    }
    return out;
  }
  if (item.id === 'v-crop') return [{ blob: await one(source, ['-vf', args.cropFilter(options.box), ...keep], ext) }];
  if (item.id === 'v-redact') return [{ blob: await one(source, ['-vf', args.redactFilter(options.boxes), ...keep], ext) }];
  if (item.id === 'subtitles') {
    return Promise.all(
      sources.map(async file => {
        const blob = await one(file, ['-map', '0:s:0'], 'srt', `${file.name} has no subtitle track`);
        return { blob, words: await blob.text() };
      })
    );
  }
  if (item.id === 'bleep') {
    const command = ['-filter_complex', args.bleepFilter(options.from, options.to, options.duration), '-map', '[a]', ...keep];
    return [{ blob: await one(source, command, ext) }];
  }
  if (item.id === 'volume') return [{ blob: await one(source, ['-vn', '-af', `volume=${options.gain}`, ...keep], ext) }];
  if (item.id === 'channels') return [{ blob: await one(source, ['-vn', '-ac', String(options.channels), ...keep], ext) }];
  if (item.id === 'visualizer') {
    return Promise.all(
      sources.map(async file => ({
        blob: await one(file, ['-filter_complex', '[0:a]showwaves=s=640x360:mode=cline:rate=30:colors=0x8b7cf6,format=yuv420p[v]', '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest'], 'mp4'),
        name: `${base(file.name)} visualizer.mp4`,
      }))
    );
  }
  if (item.id === 'strip' || item.id === 'tags') {
    const tags = { title: options.values?.Title, comment: options.values?.Description, artist: options.values?.Artist, copyright: options.values?.Copyright, keywords: options.values?.Keywords };
    const set = item.id === 'strip' ? ['-map_metadata', '-1'] : Object.entries(tags).flatMap(([key, value]) => (value ? ['-metadata', `${key}=${value}`] : []));
    return [{ blob: await one(source, ['-map', '0', ...set, '-c', 'copy'], ext) }];
  }
  // A conversion
  return Promise.all(
    sources.map(async file => {
      const command = args.AUDIO_CODECS[item.ext] ? ['-vn', ...args.AUDIO_CODECS[item.ext]] : args.videoArgs(item.id);
      return { blob: await one(file, command, item.ext) };
    })
  );
}

// What "Try it" can really do. Everything heavy is imported only when first used.
import { EngineError } from './errors';

export { EngineError };
export const MAX_BYTES = 50_000_000;
const MAX_MEDIA_BYTES = 100_000_000;
const MEDIA = /\.(mp4|m4v|mov|webm|mkv|avi|wav|mp3|m4a|aac|aiff?|flac|ogg|opus)$/i;

const IMAGE_CONVERT = new Set(['png', 'pdf', 'jpg', 'avif', 'tiff', 'bmp', 'webp', 'gif', 'ico', 'tga']);
const IMAGE_TOOLS = new Set(['compress', 'resize', 'grayscale', 'frame', 'collage']);
const PDF_TOOLS = new Set(['compress', 'merge']);
const DOCUMENT = /\.(pdf|docx|txt|md|html?|csv|tsv|xlsx|xls|ods|numbers)$/i;
const SUBTITLE = /\.(srt|vtt|ass|ssa|smi|lrc)$/i;
const DATA = /\.(json|xml|plist|vcf|csv|tsv|xlsx|xls|ods|numbers)$/i;
const DATA_OUT = new Set(['json', 'csv', 'xml', 'plist', 'vcf']);

// Needs macOS itself, Apple's on-device models, or a codec browsers don't have
const MAC_ONLY = new Set(['airdrop', 'terminal', 'alt-text', 'summarize', 'transcribe', 'rename', 'add-bg', 'to-heic', 'to-icns', 'to-jp2', 'to-exr', 'to-pages', 'to-amr', 'to-amr-wb', 'to-ape',
  // The browser build of the HEVC encoder never finishes
  'to-hevc']);
export const macOnly = (item, kind) => MAC_ONLY.has(item.id) || (kind === 'image' && item.id === 'to-text');

export function canRun(item, kind) {
  if (item.id === 'zip' || item.id === 'make-qr' || item.id === 'extract') return true;
  if (kind === 'data' || kind === 'subtitle') return item.kind === 'convert';
  if (kind === 'table' || kind === 'sheet') return item.kind === 'convert' && !MAC_ONLY.has(item.id);
  if (kind === 'video') return item.kind === 'convert' || item.id === 'compress' || item.id === 'join';
  if (kind === 'audio') return item.kind === 'convert' ? !MAC_ONLY.has(item.id) : item.id === 'visualizer';
  if (kind === 'pdf') return item.kind === 'convert' || PDF_TOOLS.has(item.id);
  if (kind === 'document') return item.kind === 'convert' && !MAC_ONLY.has(item.id);
  if (kind !== 'image') return false;
  return item.kind === 'convert' ? IMAGE_CONVERT.has(item.ext) : IMAGE_TOOLS.has(item.id);
}

// sources: [{ name, blob }]. Returns [{ blob, name?, words? }]: name when the engine decides how many
// outputs there are, words for formats a browser can't draw
export async function runReal(item, sources, options = {}) {
  const limit = source => (MEDIA.test(source.name) ? MAX_MEDIA_BYTES : MAX_BYTES);
  const big = sources.find(source => source.blob.size > limit(source));
  if (big) throw new EngineError(`${big.name} is over ${limit(big) / 1e6} MB, too big for the browser demo`);
  if (item.id === 'zip') {
    const { zipFiles } = await import('./zip');
    return [{ blob: await zipFiles(sources) }];
  }
  if (item.id === 'make-qr') {
    const { makeQr } = await import('./qr');
    return Promise.all(sources.map(async source => ({ blob: await makeQr(source) })));
  }
  if (item.id === 'extract') {
    const { extractArchives } = await import('./tables');
    return extractArchives(sources);
  }
  if (item.kind === 'convert' && sources.every(source => SUBTITLE.test(source.name) || (DATA_OUT.has(item.ext) && DATA.test(source.name)))) {
    const { convertData } = await import('./tables');
    return convertData(item.ext, sources);
  }
  if (item.id !== 'edit' && sources.every(source => MEDIA.test(source.name))) {
    const { runMedia } = await import('./media');
    return runMedia(item, sources, options, options.onNote);
  }
  if (item.id !== 'edit' && sources.every(source => DOCUMENT.test(source.name))) {
    const { runDocuments } = await import('./documents');
    return runDocuments(item, sources, options);
  }
  if (item.id === 'tags') {
    const { writeMetadata } = await import('./metadata');
    return [{ blob: await writeMetadata(sources[0], options) }];
  }
  const { runImage } = await import('./image');
  // Redrawing the pixels leaves every tag behind
  const blobs = await runImage(item, sources, item.id === 'strip' ? { edit: {} } : options);
  return blobs.map(blob => ({ blob }));
}

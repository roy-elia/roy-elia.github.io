// What "Try it" can really do. Everything heavy is imported only when first used.
import { EngineError } from './errors';

export { EngineError };
export const MAX_BYTES = 50_000_000;

const IMAGE_CONVERT = new Set(['png', 'pdf', 'jpg', 'avif', 'tiff', 'bmp', 'webp', 'gif', 'ico', 'tga']);
const IMAGE_TOOLS = new Set(['compress', 'resize', 'grayscale', 'frame', 'collage']);
const PDF_TOOLS = new Set(['compress', 'merge']);
const DOCUMENT = /\.(pdf|docx|txt|md|html?)$/i;

// Needs macOS itself, Apple's on-device models, or a codec browsers don't have
const MAC_ONLY = new Set(['airdrop', 'terminal', 'alt-text', 'summarize', 'transcribe', 'rename', 'add-bg', 'to-heic', 'to-icns', 'to-jp2', 'to-exr', 'to-pages']);
export const macOnly = (item, kind) => MAC_ONLY.has(item.id) || (kind === 'image' && item.id === 'to-text');

export function canRun(item, kind) {
  if (item.id === 'zip') return true;
  if (kind === 'pdf') return item.kind === 'convert' || PDF_TOOLS.has(item.id);
  if (kind === 'document') return item.kind === 'convert' && !MAC_ONLY.has(item.id);
  if (kind !== 'image') return false;
  return item.kind === 'convert' ? IMAGE_CONVERT.has(item.ext) : IMAGE_TOOLS.has(item.id);
}

// sources: [{ name, blob }]. Returns [{ blob, name?, words? }]: name when the engine decides how many
// outputs there are, words for formats a browser can't draw
export async function runReal(item, sources, options = {}) {
  const big = sources.find(source => source.blob.size > MAX_BYTES);
  if (big) throw new EngineError(`${big.name} is over 50 MB, too big for the browser demo`);
  if (item.id === 'zip') {
    const { zipFiles } = await import('./zip');
    return [{ blob: await zipFiles(sources) }];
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

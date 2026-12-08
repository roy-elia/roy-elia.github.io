// Routes PDF, Word and text files to their conversions
import { EngineError } from './errors';
import * as text from './text';

const TYPES = {
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  rtf: 'application/rtf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  epub: 'application/epub+zip',
};
const title = name => name.replace(/\.[^.]+$/, '');
const extOf = name => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

async function blocksOf(source) {
  const ext = extOf(source.name);
  if (ext === 'pdf') return (await import('./pdf')).readPdf(source);
  if (ext === 'docx') return text.readDocx(new Uint8Array(await source.blob.arrayBuffer()));
  if (['csv', 'tsv', 'xlsx', 'xls', 'ods', 'numbers'].includes(ext)) {
    const { sheetsOf } = await import('./tables');
    const { tableBlocks } = await import('./data');
    const sheets = await sheetsOf(source);
    return sheets.flatMap(sheet => tableBlocks(sheet.rows, sheets.length > 1 ? sheet.name : null));
  }
  const read = { txt: text.readText, md: text.readMarkdown, html: text.readHtml, htm: text.readHtml }[ext];
  if (!read) throw new EngineError(`The browser demo can’t read ${ext.toUpperCase()}`);
  return read(await source.blob.text());
}

// `words` is the text inside, for Quick Look to show where a browser can't draw the format
async function convert(source, ext) {
  const blocks = await blocksOf(source);
  if (!blocks.length) throw new EngineError(`${source.name} has no text to convert`);
  const words = text.toText(blocks);
  if (ext === 'pdf') return { blob: await (await import('./pdf')).writePdf(blocks) };
  const write = {
    txt: () => words,
    md: () => text.toMarkdown(blocks),
    html: () => text.toHtml(blocks, title(source.name)),
    rtf: () => text.toRtf(blocks),
    docx: () => text.toDocx(blocks),
    epub: () => text.toEpub(blocks, title(source.name)),
  }[ext];
  return { blob: new Blob([write()], { type: TYPES[ext] }), words };
}

export async function runDocuments(item, sources, options) {
  const pdf = () => import('./pdf');
  const one = sources[0];
  const isPdf = extOf(one.name) === 'pdf';
  if (item.id === 'organize') return [{ blob: await (await pdf()).organizePdf(one, options.order) }];
  if (item.id === 'split-pdf') {
    const out = [];
    for (const [i, source] of sources.entries())
      for (const blob of await (await pdf()).splitPdf(source, options.groups[i])) out.push({ blob });
    return out;
  }
  if (item.id === 'merge') return [{ blob: await (await pdf()).mergePdfs(sources) }];
  if (item.id === 'compress') return Promise.all(sources.map(async source => ({ blob: await (await pdf()).compressPdf(source) })));
  if (item.id === 'strip' || item.id === 'tags') {
    const strip = item.id === 'strip';
    if (isPdf) return [{ blob: await (await pdf()).writePdfProps(one, { strip, values: options.values }) }];
    if (extOf(one.name) !== 'docx') throw new EngineError('Only PDF, Word and JPEG files carry tags this demo can edit');
    const data = text.writeDocxProps(new Uint8Array(await one.blob.arrayBuffer()), strip ? null : options.values);
    return [{ blob: new Blob([data], { type: TYPES.docx }) }];
  }
  const out = [];
  for (const source of sources) {
    if (item.id === 'to-png' || item.id === 'to-jpeg' || item.id === 'to-tiff') out.push(...(await (await pdf()).pageImages(source, item.ext)));
    else if (item.id === 'to-cbz') out.push({ blob: await (await pdf()).comicBook(source) });
    else if (item.id === 'to-epub-pages') {
      const pictures = await (await pdf()).pagePictures(source);
      out.push({ blob: new Blob([text.toEpub([], title(source.name), pictures)], { type: TYPES.epub }) });
    } else out.push(await convert(source, item.ext));
  }
  return out;
}

export async function readTags(source) {
  if (extOf(source.name) === 'pdf') return (await import('./pdf')).readPdfProps(source.blob);
  if (extOf(source.name) === 'docx') return text.readDocxProps(new Uint8Array(await source.blob.arrayBuffer()));
  return [];
}

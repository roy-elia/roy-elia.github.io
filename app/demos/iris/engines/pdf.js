// PDF work: pdf-lib edits pages, pdf.js draws them and reads their text
import { zipSync } from 'fflate';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { encodeTiff } from './encode';
import { EngineError } from './errors';

const bytes = async blob => new Uint8Array(await blob.arrayBuffer());
const pdfBlob = data => new Blob([data], { type: 'application/pdf' });
const base = name => name.replace(/\.[^.]+$/, '');

async function load(source) {
  try {
    return await PDFDocument.load(await bytes(source.blob), { updateMetadata: false });
  } catch {
    throw new EngineError(`${source.name} is locked or isn’t a readable PDF`);
  }
}

export const countPages = async blob => (await load({ blob, name: 'That file' })).getPageCount();

async function open(source) {
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  try {
    const task = pdfjs.getDocument({ data: await bytes(source.blob) });
    return { doc: await task.promise, task };
  } catch {
    throw new EngineError(`${source.name} is locked or isn’t a readable PDF`);
  }
}

const MAX_PAGES = 40;

async function eachPage(source, work) {
  const { doc, task } = await open(source);
  if (doc.numPages > MAX_PAGES) throw new EngineError(`The browser demo stops at ${MAX_PAGES} pages`);
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) out.push(await work(await doc.getPage(n), n));
  await task.destroy();
  return out;
}

async function draw(page) {
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return canvas;
}

const encode = (canvas, type) => new Promise(resolve => canvas.toBlob(resolve, type, 0.92));

// The first pages as pictures, handed over one by one as they are drawn; stops when nobody `wanted` them any more
export async function drawPages(source, count, onPage, wanted) {
  const { doc, task } = await open(source);
  for (let n = 1; n <= Math.min(doc.numPages, count) && wanted(); n++) {
    onPage(await encode(await draw(await doc.getPage(n)), 'image/png'));
  }
  await task.destroy();
}

// One picture per page, named "report p2.png" (just "report.png" for a single page)
export async function pageImages(source, ext) {
  const pictures = await eachPage(source, async page => {
    const canvas = await draw(page);
    if (ext === 'tiff') {
      const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return new Blob([encodeTiff(image)], { type: 'image/tiff' });
    }
    return encode(canvas, ext === 'jpg' ? 'image/jpeg' : 'image/png');
  });
  return pictures.map((blob, i) => ({ blob, name: `${base(source.name)}${pictures.length > 1 ? ` p${i + 1}` : ''}.${ext}` }));
}

export async function comicBook(source) {
  const pages = await pageImages(source, 'png');
  const entries = {};
  for (const [i, page] of pages.entries()) entries[`page-${String(i + 1).padStart(3, '0')}.png`] = [await bytes(page.blob), { level: 0 }];
  return new Blob([zipSync(entries)], { type: 'application/vnd.comicbook+zip' });
}

export const pagePictures = async source => Promise.all((await pageImages(source, 'png')).map(page => bytes(page.blob)));

// The text of every page, with larger type read as headings
export async function readPdf(source) {
  const lines = (
    await eachPage(source, async page => {
      const { items } = await page.getTextContent();
      const out = [];
      let line = { text: '', size: 0 };
      for (const item of items) {
        line.text += item.str;
        line.size = Math.max(line.size, item.height);
        if (item.hasEOL) {
          out.push(line);
          line = { text: '', size: 0 };
        }
      }
      out.push(line);
      return out;
    })
  )
    .flat()
    .filter(line => line.text.trim());
  if (!lines.length) throw new EngineError(`${source.name} has no selectable text. The Mac app can read scans with OCR`);
  const body = lines.map(l => l.size).sort((a, b) => a - b)[Math.floor(lines.length / 2)];
  return lines.map(l => ({ type: l.size > body * 1.3 ? 'h1' : 'p', text: l.text.trim() }));
}

// Plain typesetting of blocks onto US Letter pages
export async function writePdf(blocks) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [width, height, margin] = [612, 792, 64];
  let page = doc.addPage([width, height]);
  let y = height - margin;
  for (const block of blocks) {
    const size = { h1: 22, h2: 16 }[block.type] ?? 11;
    const font = block.type[0] === 'h' ? bold : regular;
    const text = `${block.type === 'li' ? '• ' : ''}${block.text}`.replace(/\t/g, '    ');
    try {
      font.encodeText(text.replace(/\n/g, ' '));
    } catch {
      throw new EngineError('This demo’s PDF writer handles Latin text only. The Mac app handles any script');
    }
    const lines = text.split('\n').flatMap(part => wrap(part, font, size, width - margin * 2));
    for (const line of lines) {
      if (y - size < margin) {
        page = doc.addPage([width, height]);
        y = height - margin;
      }
      y -= size * 1.35;
      page.drawText(line, { x: margin, y, size, font });
    }
    y -= size * 0.6;
  }
  return pdfBlob(await doc.save());
}

function wrap(text, font, size, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    let rest = word;
    const last = lines[lines.length - 1];
    const joined = last ? `${last} ${rest}` : rest;
    if (font.widthOfTextAtSize(joined, size) <= max) {
      lines[lines.length - 1] = joined;
      continue;
    }
    if (last) lines.push('');
    // A word wider than the line is cut
    while (font.widthOfTextAtSize(rest, size) > max) {
      let cut = rest.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > max) cut--;
      lines[lines.length - 1] = rest.slice(0, cut);
      lines.push('');
      rest = rest.slice(cut);
    }
    lines[lines.length - 1] = rest;
  }
  return lines;
}

async function pick(from, indices) {
  const out = await PDFDocument.create();
  for (const page of await out.copyPages(from, indices)) out.addPage(page);
  return pdfBlob(await out.save());
}

export async function mergePdfs(sources) {
  const out = await PDFDocument.create();
  for (const source of sources) {
    const from = await load(source);
    for (const page of await out.copyPages(from, from.getPageIndices())) out.addPage(page);
  }
  return pdfBlob(await out.save());
}

// order: page indices in their new order
export const organizePdf = async (source, order) => pick(await load(source), order);

// groups: [[first, last]] in 1-based page numbers, one output each
export async function splitPdf(source, groups) {
  const from = await load(source);
  return Promise.all(groups.map(([a, z]) => pick(from, Array.from({ length: z - a + 1 }, (_, i) => a - 1 + i))));
}

// Rewrites the file's structure compactly; nothing on the pages changes
export async function compressPdf(source) {
  const data = await (await load(source)).save({ useObjectStreams: true });
  return data.length < source.blob.size ? pdfBlob(data) : source.blob;
}

const FIELDS = { Title: 'Title', Description: 'Subject', Artist: 'Author', Keywords: 'Keywords' };

export async function readPdfProps(blob) {
  const doc = await load({ blob, name: 'That file' });
  const date = doc.getCreationDate();
  return [
    ['Pages', String(doc.getPageCount())],
    ...['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'].map(key => [key, doc[`get${key}`]()]),
    ['Created', date && date.toISOString().slice(0, 19).replace('T', ' ')],
  ].filter(([, value]) => value);
}

// strip: no information dictionary and no XMP; otherwise the edited fields are set
export async function writePdfProps(source, { strip, values }) {
  const doc = await load(source);
  if (strip) {
    delete doc.context.trailerInfo.Info;
    doc.catalog.delete(PDFName.of('Metadata'));
  } else {
    for (const [field, key] of Object.entries(FIELDS))
      if (values[field]) doc[`set${key}`](key === 'Keywords' ? [values[field]] : values[field]);
  }
  return pdfBlob(await doc.save());
}

// Documents as a list of blocks ({ type: 'h1' | 'h2' | 'li' | 'p', text }), read from and written to
// the text formats. Layout beyond headings, lists and paragraphs is not carried over.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { EngineError } from './errors';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, code) => {
    if (code[0] === '#') return String.fromCodePoint(code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
    return ENTITIES[code] ?? all;
  });
const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clean = blocks => blocks.map(b => ({ ...b, text: b.text.trim() })).filter(b => b.text);

export function readDocx(data) {
  let xml;
  try {
    xml = strFromU8(unzipSync(data)['word/document.xml']);
  } catch {
    throw new EngineError('That file doesn’t open as a Word document');
  }
  return clean(
    [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => {
      const style = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? '';
      const text = [...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br)\b/g)]
        .map(m => (m[2] === 'tab' ? '\t' : m[2] === 'br' ? '\n' : decode(m[1])))
        .join('');
      const type = /^(Title|Heading1)$/i.test(style) ? 'h1' : /^Heading/i.test(style) ? 'h2' : /<w:numPr>/.test(p) ? 'li' : 'p';
      return { type, text };
    })
  );
}

export function readMarkdown(source) {
  return clean(
    source.split(/\r?\n/).map(line => {
      const heading = /^(#{1,6})\s+(.*)/.exec(line);
      if (heading) return { type: heading[1].length === 1 ? 'h1' : 'h2', text: heading[2] };
      const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)/.exec(line);
      return item ? { type: 'li', text: item[1] } : { type: 'p', text: line };
    })
  );
}

export const readText = source => clean(source.split(/\r?\n/).map(text => ({ type: 'p', text })));

export function readHtml(source) {
  const body = source.replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '');
  const marked = body
    .replace(/<(h1|h2|h3|li|p)\b[^>]*>/gi, (all, tag) => `\n\uE000${tag.toLowerCase()}\uE000`)
    .replace(/<\/(h[1-6]|li|p|div|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return clean(
    marked.split('\n').map(line => {
      const [, tag, rest] = /^\s*\uE000(\w+)\uE000([\s\S]*)/.exec(line) ?? [null, 'p', line];
      return { type: tag === 'h3' ? 'h2' : tag, text: decode(rest) };
    })
  );
}

export const toText = blocks => `${blocks.map(b => (b.type === 'li' ? `• ${b.text}` : b.text)).join('\n\n')}\n`;
export const toMarkdown = blocks =>
  `${blocks.map(b => `${{ h1: '# ', h2: '## ', li: '- ', p: '' }[b.type]}${b.text}`).join('\n\n')}\n`;

const htmlBody = blocks =>
  blocks
    .map(b => `<${b.type}>${escape(b.text).replace(/\n/g, '<br/>')}</${b.type}>`)
    .join('\n')
    .replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>\n$1</ul>\n');
export const toHtml = (blocks, title) =>
  `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title></head>\n<body>\n${htmlBody(blocks)}\n</body></html>\n`;

export function toRtf(blocks) {
  const safe = text =>
    text
      .replace(/[\\{}]/g, c => `\\${c}`)
      .replace(/\n/g, '\\line ')
      .replace(/[^\x20-\x7e]/g, c => (c === '\t' ? '\\tab ' : `\\u${(c.charCodeAt(0) << 16) >> 16}?`));
  const size = { h1: 36, h2: 28, li: 24, p: 24 };
  const body = blocks
    .map(b => `{\\fs${size[b.type]}${b.type[0] === 'h' ? '\\b' : ''} ${b.type === 'li' ? '\\u8226? ' : ''}${safe(b.text)}\\par}`)
    .join('\n');
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\n${body}\n}`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const zipped = files => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, typeof text === 'string' ? strToU8(text) : text])));

export function toDocx(blocks) {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const run = (text, props) =>
    `<w:r>${props}${text
      .split('\n')
      .map(line => `<w:t xml:space="preserve">${escape(line)}</w:t>`)
      .join('<w:br/>')}</w:r>`;
  const size = { h1: 36, h2: 28 };
  const body = blocks
    .map(b => {
      const props = size[b.type] ? `<w:rPr><w:b/><w:sz w:val="${size[b.type]}"/></w:rPr>` : '';
      const style = size[b.type] ? `<w:pPr><w:pStyle w:val="Heading${b.type[1]}"/></w:pPr>` : '';
      return `<w:p>${style}${run(b.type === 'li' ? `• ${b.text}` : b.text, props)}</w:p>`;
    })
    .join('');
  return zipped({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `${XML}<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`,
  });
}

// An EPUB 3 with one chapter. `pictures` (PNG bytes) makes a fixed-picture book instead
export function toEpub(blocks, title, pictures = null) {
  const content = pictures
    ? pictures.map((_, i) => `<div><img src="page-${i + 1}.png" alt="Page ${i + 1}" style="width:100%"/></div>`).join('')
    : htmlBody(blocks);
  const xhtml = body =>
    `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escape(title)}</title></head><body>${body}</body></html>`;
  const images = (pictures ?? []).map((_, i) => `<item id="p${i + 1}" href="page-${i + 1}.png" media-type="image/png"/>`).join('');
  const files = {
    // The mimetype entry must come first and stay uncompressed
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`${XML}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    'book.opf': strToU8(`${XML}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">iris-demo</dc:identifier><dc:title>${escape(title)}</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="c" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${images}</manifest><spine><itemref idref="c"/></spine></package>`),
    'chapter.xhtml': strToU8(xhtml(content)),
    'nav.xhtml': strToU8(xhtml(`<nav epub:type="toc"><ol><li><a href="chapter.xhtml">${escape(title)}</a></li></ol></nav>`)),
  };
  (pictures ?? []).forEach((picture, i) => (files[`page-${i + 1}.png`] = picture));
  return zipSync(files);
}

// Word's document properties: read them, replace them, or drop them
export function readDocxProps(data) {
  const entry = unzipSync(data)['docProps/core.xml'];
  const xml = entry ? strFromU8(entry) : '';
  return [...xml.matchAll(/<(\w+):(\w+)[^>]*>([^<]+)<\/\1:\2>/g)].map(m => [m[2], decode(m[3])]);
}

export function writeDocxProps(data, values) {
  const files = unzipSync(data);
  for (const name of ['docProps/core.xml', 'docProps/app.xml', 'docProps/meta.xml', 'docProps/custom.xml'])
    if (files[name]) delete files[name];
  const tags = { Title: 'dc:title', Description: 'dc:description', Artist: 'dc:creator', Copyright: 'dc:rights', Keywords: 'cp:keywords' };
  const set = Object.entries(tags).filter(([key]) => values?.[key]);
  // The package's own lists must name only what is there
  const patch = (name, edit) => files[name] && (files[name] = strToU8(edit(strFromU8(files[name]))));
  patch('_rels/.rels', xml => xml.replace(/<Relationship [^>]*Target="docProps\/[^"]*"[^>]*\/>/g, ''));
  patch('[Content_Types].xml', xml => xml.replace(/<Override [^>]*PartName="\/docProps\/[^"]*"[^>]*\/>/g, ''));
  if (set.length) {
    files['docProps/core.xml'] = strToU8(
      `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">${set.map(([key, tag]) => `<${tag}>${escape(values[key])}</${tag}>`).join('')}</cp:coreProperties>`
    );
    patch('_rels/.rels', xml => xml.replace('</Relationships>', '<Relationship Id="rIdProps" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'));
    patch('[Content_Types].xml', xml => xml.replace('</Types>', '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'));
  }
  return zipSync(files);
}

// The wheel's segments, paging, geometry and output names, taken from the real app
// (roy-elia/iris: Sources/FileDropUtility/Wheel/WheelModel.swift, WheelPaging.swift,
// RadialWheel.swift and Sources/DropCore/WheelHitTest.swift). Pure, so it is unit tested.

// The wheel is designed at a 252pt diameter and scaled from there
export const DESIGN = 252;
// Petal inner radius, outer inset and gap, in design points (up to 10 petals)
export const INNER = 50;
export const OUTER = DESIGN / 2 - 8;
export const GAP = 7;
export const CORNER = 15;
// The lit petal swells this far past the rim, widens this many degrees a side, and leans at
// most this far toward the pointer
export const SWELL = 12;
export const WIDEN = 2;
export const LEAN = 7;
// The centre well's side
export const WELL = 84;
export const PER_PAGE = 8;

// Shift opens Convert, Command opens Tools, Control opens Actions in the Mac app; the demo reads each computer's own
// keys from keymap.js (Shift, Ctrl and Alt on a PC)
export const KINDS = [
  { id: 'convert', title: 'Convert', key: 'Shift', symbol: '⇧' },
  { id: 'tools', title: 'Tools', key: 'Meta', symbol: '⌘' },
  { id: 'actions', title: 'Actions', key: 'Control', symbol: '⌃' },
];

// Segment titles by how often they're needed, most common first (WheelPaging.priority)
const PRIORITY = [
  'png',
  'pdf',
  'jpeg',
  'heic',
  'webp',
  'gif',
  'tiff',
  'avif',
  'mp4',
  'hevc',
  '720p',
  'mov',
  'webm',
  'mp3',
  'm4a',
  'wav',
  'aac',
  'flac',
  'ogg',
  'opus',
  'docx',
  'rtf',
  'txt',
  'markdown',
  'html',
  'epub',
  'compress',
  'trim',
  'split',
  'join',
  'speed',
  'crop',
  'subtitles',
  'metadata',
  'resize',
  'annotate',
  'redact',
  'add bg',
  'adjust',
  // Actions: the one the tour asks for stays on the first page
  'zip',
];
const RANK = new Map(PRIORITY.map((title, i) => [title, i]));

// Splits segments into as few pages as fit PER_PAGE, evenly sized (9 is 5 + 4, never 8 + 1: a wheel with one
// petal reads as broken): the most-needed first, in the wheel's own order; the rest follow, also in order
export function pages(items) {
  if (items.length <= PER_PAGE) return [items];
  const count = Math.ceil(items.length / PER_PAGE);
  const size = Math.ceil(items.length / count);
  const rank = item => RANK.get(item.title.toLowerCase()) ?? Infinity;
  const ranked = items
    .map((item, i) => i)
    .sort((a, b) => rank(items[a]) - rank(items[b]) || a - b);
  const first = new Set(ranked.slice(0, size));
  const out = [items.filter((_, i) => first.has(i))];
  const rest = items.filter((_, i) => !first.has(i));
  for (let i = 0; i < rest.length; i += size) out.push(rest.slice(i, i + size));
  return out;
}

const convert = (title, ext) => ({
  id: `to-${title.toLowerCase()}`,
  title,
  ext,
  kind: 'convert',
});
const tool = (title, icon, extra = {}) => ({
  id: title.toLowerCase().replace(/\s+/g, '-'),
  title,
  icon,
  kind: 'tool',
  ...extra,
});

// Convert: image formats, PDF second, OCR text last
const IMAGE_CONVERT = [
  convert('PNG', 'png'),
  { ...convert('PDF', 'pdf'), op: 'Images to PDF' },
  convert('JPEG', 'jpg'),
  convert('HEIC', 'heic'),
  convert('AVIF', 'avif'),
  convert('TIFF', 'tiff'),
  convert('BMP', 'bmp'),
  convert('WebP', 'webp'),
  convert('GIF', 'gif'),
  convert('ICO', 'ico'),
  convert('ICNS', 'icns'),
  convert('JP2', 'jp2'),
  convert('TGA', 'tga'),
  convert('EXR', 'exr'),
  { ...convert('Text', 'txt'), op: 'Read text (OCR)' },
];

const VIDEO_CONVERT = [
  convert('MP4', 'mp4'),
  convert('HEVC', 'mp4'),
  convert('720p', 'mp4'),
  convert('MOV', 'mov'),
  convert('M4V', 'm4v'),
  convert('MKV', 'mkv'),
  convert('AVI', 'avi'),
  convert('WebM', 'webm'),
  convert('GIF', 'gif'),
  convert('MP3', 'mp3'),
  convert('M4A', 'm4a'),
  convert('WAV', 'wav'),
  convert('FLAC', 'flac'),
];

const PDF_CONVERT = [
  convert('PNG', 'png'),
  convert('JPEG', 'jpg'),
  convert('TIFF', 'tiff'),
  convert('CBZ', 'cbz'),
  convert('DOCX', 'docx'),
  convert('RTF', 'rtf'),
  convert('TXT', 'txt'),
  convert('Markdown', 'md'),
  convert('HTML', 'html'),
  convert('EPUB', 'epub'),
  { ...convert('EPUB Pages', 'epub'), id: 'to-epub-pages' },
];

// Tools that write a file have an output (named like the app's Processor: "name suffix.ext");
// Metadata opens the Metadata window; the rest name the demo's stand-in for the app's
// editor window, sheet or action in `opens`
const metadata = tool('Metadata', 'tag', { window: 'metadata' });

// Sound: the app's audio formats and editors
const AUDIO_CONVERT = [
  convert('MP3', 'mp3'),
  convert('WAV', 'wav'),
  convert('M4A', 'm4a'),
  convert('AAC', 'aac'),
  convert('FLAC', 'flac'),
  convert('AIFF', 'aiff'),
  convert('OGG', 'ogg'),
  convert('Opus', 'opus'),
  convert('AMR', 'amr'),
  convert('AMR-WB', 'awb'),
  convert('APE', 'ape'),
];
const AUDIO_TOOLS = [
  tool('Trim', 'scissors', { single: true, opens: 'trim' }),
  tool('Bleep', 'eyeSlash', { single: true, opens: 'bleep' }),
  tool('Volume', 'sliders', { single: true, opens: 'volume' }),
  tool('Channels', 'split', { single: true, opens: 'channels' }),
  tool('Visualizer', 'speed', { suffix: ' visualizer', ext: 'mp4', op: 'Visualizer' }),
  metadata,
  tool('Transcribe', 'captions', { ext: 'txt', op: 'Transcribe' }),
  tool('Summarize', 'sparkle', { opens: 'summarize' }),
];

// Word and text files: the app's document formats; its page tools are for PDFs
const DOCUMENT_CONVERT = [
  convert('PDF', 'pdf'),
  convert('DOCX', 'docx'),
  convert('RTF', 'rtf'),
  convert('TXT', 'txt'),
  convert('Markdown', 'md'),
  convert('HTML', 'html'),
  convert('EPUB', 'epub'),
  convert('Pages', 'pages'),
];
const pdfsOnly = (title, icon) => tool(title, icon, { disabled: 'PDFs only' });
const DOCUMENT_TOOLS = [
  pdfsOnly('Organize', 'grid'),
  pdfsOnly('Split', 'split'),
  pdfsOnly('Compress', 'compress'),
  pdfsOnly('Merge', 'stack'),
  metadata,
  tool('Summarize', 'sparkle', { opens: 'summarize' }),
  tool('Rename', 'cursor', { opens: 'rename' }),
];
const IMAGE_TOOLS = [
  tool('Compress', 'compress', { suffix: ' compressed', op: 'Compress' }),
  metadata,
  tool('Annotate', 'pencil', { single: true, opens: 'annotate' }),
  tool('Redact', 'eyeSlash', { single: true, opens: 'redact' }),
  tool('Crop', 'crop', { opens: 'crop' }),
  tool('Add BG', 'personCrop', { suffix: ' no-bg', ext: 'png', op: 'Remove background' }),
  tool('Frame', 'frame', { suffix: ' framed', ext: 'png', op: 'Frame image' }),
  tool('Collage', 'grid', {
    atLeast: 2,
    needs: 'Two or more images',
    suffix: ' collage',
    ext: 'png',
    op: 'Collage',
    merges: 'Collage.png',
  }),
  tool('QR Code', 'qr', { opens: 'qr' }),
  tool('Resize', 'resize', { suffix: ' resized', op: 'Resize' }),
  tool('Grayscale', 'halfCircle', { suffix: ' grayscale', op: 'Grayscale' }),
  tool('Adjust', 'sliders', { single: true, opens: 'adjust' }),
  tool('Alt Text', 'altText', { opens: 'alt-text' }),
  tool('Rename', 'cursor', { opens: 'rename' }),
];

const VIDEO_TOOLS = [
  tool('Compress', 'compress', { suffix: ' compressed', op: 'Compress' }),
  tool('Trim', 'scissors', { single: true, opens: 'trim' }),
  tool('Split', 'split', { single: true, opens: 'split-video' }),
  tool('Join', 'stack', {
    atLeast: 2,
    needs: 'Two or more videos',
    ext: 'mp4',
    op: 'Join',
    merges: 'Joined.mp4',
  }),
  tool('Speed', 'speed', { single: true, opens: 'speed' }),
  tool('Frames', 'photo', { single: true, opens: 'frames' }),
  tool('Crop', 'crop', { opens: 'crop' }),
  tool('Redact', 'eyeSlash', { single: true, opens: 'redact' }),
  tool('Subtitles', 'captions', { opens: 'subtitles' }),
  metadata,
  tool('Transcribe', 'captions', { ext: 'txt', op: 'Transcribe' }),
  tool('Summarize', 'sparkle', { opens: 'summarize' }),
];

const PDF_TOOLS = [
  tool('Organize', 'grid', { single: true, opens: 'organize' }),
  tool('Split', 'split', { opens: 'split-pdf' }),
  tool('Compress', 'compress', { suffix: ' compressed', op: 'Compress' }),
  tool('Merge', 'stack', {
    atLeast: 2,
    needs: 'Two or more PDFs',
    ext: 'pdf',
    op: 'Merge',
    merges: 'Merged.pdf',
  }),
  metadata,
  tool('Summarize', 'sparkle', { opens: 'summarize' }),
  tool('Rename', 'cursor', { opens: 'rename' }),
];

const ACTIONS = [
  tool('AirDrop', 'airdrop', { opens: 'airdrop' }),
  tool('Share', 'share', { opens: 'share' }),
  tool('Float', 'paperclip', { opens: 'float' }),
  tool('Copy', 'copy', { opens: 'copy' }),
  tool('Move', 'folder', { opens: 'move' }),
  tool('Copy Path', 'path', { opens: 'copy-path' }),
  tool('Zip', 'zip', { ext: 'zip', op: 'Zip', merges: 'Archive.zip' }),
  tool('Terminal', 'terminal', { opens: 'terminal' }),
  tool('QR Code', 'qr', { disabled: 'Text and links only' }),
];

// Spreadsheets and CSV tables also convert to data; a table is one sheet of text
const TABLE_CONVERT = [...DOCUMENT_CONVERT, convert('JSON', 'json'), convert('vCard', 'vcf')];
const SHEET_CONVERT = [
  convert('PDF', 'pdf'),
  convert('CSV', 'csv'),
  convert('JSON', 'json'),
  convert('HTML', 'html'),
  convert('Markdown', 'md'),
  convert('TXT', 'txt'),
  convert('DOCX', 'docx'),
  convert('RTF', 'rtf'),
];
// What each data format can become (DataFormat.outputs in the app)
const DATA_OUTPUTS = {
  json: [convert('CSV', 'csv'), convert('XML', 'xml'), convert('Plist', 'plist')],
  xml: [convert('JSON', 'json')],
  plist: [convert('JSON', 'json')],
  vcf: [convert('CSV', 'csv')],
};
const SUBTITLE_CONVERT = ['SRT', 'VTT', 'ASS', 'SSA', 'SAMI', 'LRC'].map(title =>
  convert(title, title === 'SAMI' ? 'smi' : title.toLowerCase())
);
const MAKE_QR = tool('QR Code', 'qr', { id: 'make-qr', suffix: ' qr', ext: 'png', op: 'Make QR code' });
// The engine names what comes out of the archive
const EXTRACT = tool('Extract', 'zip', { ext: 'files', op: 'Extract' });
const QR_SOURCE = /\.(txt|md|url|webloc|inetloc)$/i;

const IMAGE_EXT = new Set([
  'heic',
  'heif',
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'tif',
  'tiff',
  'avif',
  'bmp',
]);
const VIDEO_EXT = new Set(['mov', 'mp4', 'm4v', 'webm', 'mkv', 'avi']);
const AUDIO_EXT = new Set(['wav', 'mp3', 'm4a', 'aac', 'aif', 'aiff', 'flac', 'ogg', 'opus']);
const DOCUMENT_EXT = new Set(['docx', 'txt', 'md', 'html', 'htm']);
const MORE_KINDS = {
  table: ['csv', 'tsv'],
  sheet: ['xlsx', 'xls', 'ods', 'numbers'],
  data: ['json', 'xml', 'plist', 'vcf'],
  subtitle: ['srt', 'vtt', 'ass', 'ssa', 'smi', 'lrc'],
  archive: ['zip', 'tar', 'gz', 'tgz', '7z', 'rar'],
  link: ['url', 'webloc', 'inetloc'],
};

export function splitName(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot + 1)] : [name, ''];
}

// What a file is, from its extension: only the name of a dropped file is ever looked at
export function fileKind(name) {
  const ext = splitName(name)[1].toLowerCase();
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  if (DOCUMENT_EXT.has(ext)) return 'document';
  return Object.keys(MORE_KINDS).find(kind => MORE_KINDS[kind].includes(ext)) ?? 'other';
}

// Every segment for a wheel kind and a file kind, for `count` files. Files the app has no
// conversions for get the Actions wheel's segments on every wheel.
export function itemsFor(wheel, kind, count = 1, names = []) {
  let items;
  // Text and links become a QR code from the Actions wheel
  const makesQr = names.length > 0 && names.every(name => QR_SOURCE.test(name));
  const actions = makesQr ? ACTIONS.map(item => (item.title === 'QR Code' ? MAKE_QR : item)) : ACTIONS;
  const data = kind === 'data' && wheel === 'convert' ? dataOutputs(names) : [];
  if (wheel !== 'actions' && kind === 'archive') items = [EXTRACT];
  else if (wheel !== 'actions' && kind === 'link') items = [MAKE_QR];
  else if (data.length) items = data;
  else if (kind === 'subtitle' && wheel === 'convert') items = SUBTITLE_CONVERT;
  else if (wheel === 'actions' || ['other', 'data', 'subtitle', 'archive', 'link'].includes(kind)) items = actions;
  else {
    const table = {
      image: { convert: IMAGE_CONVERT, tools: IMAGE_TOOLS },
      video: { convert: VIDEO_CONVERT, tools: VIDEO_TOOLS },
      pdf: { convert: PDF_CONVERT, tools: PDF_TOOLS },
      document: { convert: DOCUMENT_CONVERT, tools: DOCUMENT_TOOLS },
      audio: { convert: AUDIO_CONVERT, tools: AUDIO_TOOLS },
      table: { convert: TABLE_CONVERT, tools: DOCUMENT_TOOLS },
      sheet: { convert: SHEET_CONVERT, tools: DOCUMENT_TOOLS },
    };
    items = table[kind][wheel];
  }
  // The same reasons the app greys a segment out for
  return items.map(item => {
    if (item.atLeast && count < item.atLeast) return { ...item, disabled: item.needs };
    if ((item.single || item.window) && count > 1)
      return { ...item, disabled: `One file at a time` };
    return item;
  });
}

// The outputs every selected data file has
function dataOutputs(names) {
  const each = names.map(name => DATA_OUTPUTS[splitName(name)[1].toLowerCase()] ?? []);
  return (each[0] ?? []).filter(item => each.every(list => list.some(other => other.ext === item.ext)));
}

// The kind shared by every file in a selection, or 'other' for a mix
export function selectionKind(names) {
  const kinds = new Set(names.map(fileKind));
  return kinds.size === 1 ? [...kinds][0] : 'other';
}

function unique(desired, taken) {
  const used = new Set(taken);
  if (!used.has(desired)) return desired;
  const [dBase, dExt] = splitName(desired);
  for (let n = 1; ; n++) {
    const candidate = dExt ? `${dBase} (${n}).${dExt}` : `${dBase} (${n})`;
    if (!used.has(candidate)) return candidate;
  }
}

// The file an item writes for `name`, or null when the item opens a window instead.
// Never overwrites: a taken name gets " (1)", " (2)" ... like the app's OutputNamer.
export function outputName(item, name, taken = []) {
  const [base, ext] = splitName(name);
  let desired;
  if (item.kind === 'convert') desired = `${base}.${item.ext}`;
  else if (item.suffix != null || item.ext)
    desired = `${base}${item.suffix ?? ''}.${item.ext ?? ext}`;
  else return null;
  return unique(desired, taken);
}

// Every file an item writes for a selection: one per file, or a single file for the
// segments that merge (Zip, Merge, Join, Collage) when there's more than one
export function outputNames(item, names, taken = []) {
  if (item.merges && names.length > 1) return [unique(item.merges, taken)];
  const out = [];
  for (const name of names) {
    const next = outputName(item, name, [...taken, ...out]);
    if (next == null) return [];
    out.push(next);
  }
  return out;
}

// The Metadata window's outputs: Strip All Metadata and Save Copy
export const strippedName = (name, taken = []) => {
  const [base, ext] = splitName(name);
  return unique(`${base} no-metadata.${ext}`, taken);
};
export const metadataCopyName = (name, taken = []) => {
  const [base, ext] = splitName(name);
  return unique(`${base} metadata.${ext}`, taken);
};

// Finder's name for a pasted duplicate: "name copy.ext", then "name copy 2.ext" ...
export function copyName(name, taken = []) {
  const [base, ext] = splitName(name);
  const used = new Set(taken);
  for (let n = 1; ; n++) {
    const candidate = `${base} copy${n > 1 ? ` ${n}` : ''}${ext ? `.${ext}` : ''}`;
    if (!used.has(candidate)) return candidate;
  }
}

// What the progress capsule and toast call the operation
export function operationName(item) {
  if (item.op) return item.op;
  if (item.kind === 'convert') return `Convert to ${item.title}`;
  return item.title;
}

// The segment under a point given relative to the wheel's centre in y-down design
// points, or null over the centre hole or outside the wheel. Segment 0 is centred at the
// top and the rest follow clockwise; a little slack past the rim still counts.
export function segmentAt(
  dx,
  dy,
  count,
  { outer = DESIGN / 2, innerRatio = INNER / 126, rimSlack = 1.12 } = {}
) {
  if (count <= 0) return null;
  const distance = Math.hypot(dx, dy);
  if (distance < outer * innerRatio || distance > outer * rimSlack) return null;
  const step = 360 / count;
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
  let fromFirst = (degrees + 90 + step / 2) % 360;
  if (fromFirst < 0) fromFirst += 360;
  return Math.min(Math.floor(fromFirst / step), count - 1);
}

// Angle (degrees, y-down) where segment `index` of `count` starts
export const startAngle = (index, count) => -90 - 360 / count / 2 + (360 / count) * index;

// A petal's outline: an annular sector with evenly rounded corners (RadialWheel's
// PetalShape). The corner circles sit on the sector shrunk by the corner radius on every
// side; the outline runs round them.
export function petalPath(
  index,
  count,
  { inner = INNER, outer = OUTER, gap = GAP, corner = CORNER, widen = 0 } = {}
) {
  const step = 360 / count + widen * 2;
  const a0 = ((startAngle(index, count) - widen) * Math.PI) / 180;
  const a1 = a0 + (step * Math.PI) / 180;
  const span = a1 - a0;
  const angularLimit = span < 2 ? ((span * inner - gap) / (2 - span)) * 0.9 : Infinity;
  const r = Math.max(0.01, Math.min(corner, (outer - inner) / 2 - 0.5, angularLimit));
  const o = outer - r;
  const i = inner + r;
  const edge = gap / 2 + r;
  const at = (radius, angle) => ({
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
  });
  const add = (p, q, k = 1) => ({ x: p.x + q.x * k, y: p.y + q.y * k });
  const unit = angle => ({ x: Math.cos(angle), y: Math.sin(angle) });
  const f = n => n.toFixed(2);
  const P = p => `${f(p.x)} ${f(p.y)}`;
  // Corner centres, clockwise from the outer start
  const p1 = at(o, a0 + edge / o);
  const p2 = at(o, a1 - edge / o);
  const p3 = at(i, a1 - edge / i);
  const p4 = at(i, a0 + edge / i);
  // Outward normals of the two straight sides
  const normal = (from, to, sign) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: (-dy / len) * sign, y: (dx / len) * sign };
  };
  const n2 = normal(p2, p3, -1);
  const n4 = normal(p4, p1, -1);
  const arc = (radius, to, sweep) => `A ${f(radius)} ${f(radius)} 0 0 ${sweep} ${P(to)}`;
  return [
    `M ${P(add(p1, unit(a0 + edge / o), r))}`,
    arc(outer, add(p2, unit(a1 - edge / o), r), 1),
    arc(r, add(p2, n2, r), 1),
    `L ${P(add(p3, n2, r))}`,
    arc(r, add(p3, unit(a1 - edge / i), -r), 1),
    arc(inner, add(p4, unit(a0 + edge / i), -r), 0),
    arc(r, add(p4, n4, r), 1),
    `L ${P(add(p1, n4, r))}`,
    arc(r, add(p1, unit(a0 + edge / o), r), 1),
    'Z',
  ].join(' ');
}

// Where a petal's label sits: the middle of the petal, on its centre line
export function labelPoint(index, count, { inner = INNER, outer = OUTER } = {}) {
  const mid = ((startAngle(index, count) + 180 / count) * Math.PI) / 180;
  const radius = (inner + outer) / 2;
  return { x: Math.cos(mid) * radius, y: Math.sin(mid) * radius, angle: mid };
}

// The lit petal leans a few points toward the pointer, like it's being pulled
export function lean(pointer, anchor, limit = LEAN) {
  if (!pointer) return { x: 0, y: 0 };
  const dx = (pointer.x - anchor.x) * 0.14;
  const dy = (pointer.y - anchor.y) * 0.14;
  const length = Math.hypot(dx, dy);
  if (length <= limit) return { x: dx, y: dy };
  return { x: (dx / length) * limit, y: (dy / length) * limit };
}

// Like ByteCountFormatter's file style, which the wheel's centre uses
export function formatSize(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} bytes`;
}
